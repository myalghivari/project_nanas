import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { AlertTriangle, Lock, Navigation, Plus, Trash2 } from 'lucide-react';
import { ApiError, apiRequest } from '../lib/api.ts';
import { formatDuration } from '../lib/format.ts';
import type {
  Distribution,
  GeoPoint,
  PhysicalCondition,
  Product,
  RipenessLevel,
  RouteCandidateInput,
  SubscriptionPlan,
  UsageQuota,
} from '../types.ts';
import { PlaceSearchInput } from './PlaceSearchInput.tsx';

interface RouteOptimizerProps {
  products: Product[];
  plan: SubscriptionPlan;
  quota: UsageQuota;
  onOptimized: (dist: Distribution, nextQuota: UsageQuota) => void;
  onGoUpgrade: () => void;
}

type PickTarget = 'origin' | 'destination' | { waypointIndex: number } | null;

function RoutePolylinesOverlay({
  routes,
  selectedIndex,
}: {
  routes: google.maps.routes.Route[];
  selectedIndex: number;
}) {
  const map = useMap();
  const coreLib = useMapsLibrary('core');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);

  useEffect(() => {
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    if (!map || routes.length === 0) return;

    const bounds = coreLib ? new coreLib.LatLngBounds() : null;

    routes.forEach((route, idx) => {
      const isSelected = idx === selectedIndex;
      const lines = route.createPolylines();
      lines.forEach((line) => {
        line.setOptions({
          strokeColor: isSelected ? '#134E36' : '#94A3B8',
          strokeOpacity: isSelected ? 0.95 : 0.65,
          strokeWeight: isSelected ? 6 : 4,
          zIndex: isSelected ? 20 : 10,
        });
        line.setMap(map);
        polylinesRef.current.push(line);
      });
      if (bounds && route.path) {
        route.path.forEach((pt) => bounds.extend(pt));
      }
    });

    if (bounds && !bounds.isEmpty()) {
      map.fitBounds(bounds, 56);
    }

    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [map, coreLib, routes, selectedIndex]);

  return null;
}

export function RouteOptimizer({
  products,
  plan,
  quota,
  onOptimized,
  onGoUpgrade,
}: RouteOptimizerProps) {
  const routesLib = useMapsLibrary('routes');

  const nowLocal = () => {
    const d = new Date();
    const off = d.getTimezoneOffset();
    return new Date(d.getTime() - off * 60000).toISOString().slice(0, 16);
  };

  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [productName, setProductName] = useState('Nanas Madu Subang Batch Baru');
  const [commodityType, setCommodityType] = useState('Nanas');
  const [quantity, setQuantity] = useState('1000');
  const [unit, setUnit] = useState('kg');
  const [harvestedAt, setHarvestedAt] = useState(nowLocal());
  const [ripenessLevel, setRipenessLevel] = useState<RipenessLevel>('Matang Optimal');
  const [physicalCondition, setPhysicalCondition] = useState<PhysicalCondition>('Prima');
  const [storageTempC, setStorageTempC] = useState('12');
  const [estimatedShelfLifeHours, setEstimatedShelfLifeHours] = useState('72');

  const [origin, setOrigin] = useState<GeoPoint | null>(null);
  const [destination, setDestination] = useState<GeoPoint | null>(null);
  const [waypoints, setWaypoints] = useState<(GeoPoint | null)[]>([]);
  const [departureAt, setDepartureAt] = useState(nowLocal());
  const [deadlineAt, setDeadlineAt] = useState('');
  const [pickTarget, setPickTarget] = useState<PickTarget>(null);

  const [mapRoutes, setMapRoutes] = useState<google.maps.routes.Route[]>([]);
  const [result, setResult] = useState<Distribution | null>(null);
  const [error, setError] = useState('');
  const [featureLocked, setFeatureLocked] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const quotaExhausted = quota.limit !== null && quota.shipmentsUsed >= quota.limit;

  const handleSelectProduct = (prodId: string) => {
    setSelectedProductId(prodId);
    const p = products.find((item) => item.id === prodId);
    if (!p) return;
    setProductName(p.name);
    setCommodityType(p.commodityType);
    setQuantity(String(p.quantity));
    setUnit(p.unit);
    setRipenessLevel(p.ripenessLevel);
    setPhysicalCondition(p.physicalCondition);
    setStorageTempC(p.storageTempC !== null ? String(p.storageTempC) : '');
    setEstimatedShelfLifeHours(String(p.estimatedShelfLifeHours));
    if (p.harvestedAt) {
      setHarvestedAt(p.harvestedAt.slice(0, 16));
    }
  };

  const handleMapClick = (ev: { detail: { latLng?: { lat: number; lng: number } | null } }) => {
    if (!pickTarget || !ev.detail.latLng) return;
    const { lat, lng } = ev.detail.latLng;
    const label = `Titik Peta (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
    const pt: GeoPoint = { address: label, lat, lng };
    if (pickTarget === 'origin') {
      setOrigin(pt);
    } else if (pickTarget === 'destination') {
      setDestination(pt);
    } else {
      setWaypoints((prev) =>
        prev.map((w, i) => (i === pickTarget.waypointIndex ? pt : w)),
      );
    }
    setPickTarget(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setFeatureLocked(false);

    if (quotaExhausted) {
      setFeatureLocked(true);
      setError(`Kuota bulan ini (${quota.limit} pengiriman) telah tercapai pada paket ${plan.name}.`);
      return;
    }

    if (!origin || !destination) {
      setError('Pilih lokasi pengambilan (asal) dan lokasi tujuan pada pencarian atau klik di peta.');
      return;
    }

    const activeWaypoints = waypoints.filter((w): w is GeoPoint => Boolean(w));
    if (activeWaypoints.length > 0 && !plan.allowsMultiStop) {
      setFeatureLocked(true);
      setError('Fitur multi-tujuan hanya tersedia pada paket Business Premium dan Enterprise.');
      return;
    }

    if (!routesLib) {
      setError('Layanan Google Maps Routes belum siap. Tunggu beberapa saat lalu coba lagi.');
      return;
    }

    setSubmitting(true);
    try {
      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: { lat: origin.lat, lng: origin.lng },
        destination: { lat: destination.lat, lng: destination.lng },
        intermediates: activeWaypoints.map((w) => ({ location: { lat: w.lat, lng: w.lng } })),
        travelMode: 'DRIVING',
        computeAlternativeRoutes: true,
        fields: ['path', 'distanceMeters', 'durationMillis', 'routeLabels', 'legs'],
      };

      const { routes } = await routesLib.Route.computeRoutes(request);
      if (!routes || routes.length === 0) {
        setError('Tidak ditemukan rute berkendara di antara titik yang dipilih.');
        return;
      }

      setMapRoutes(routes);

      const candidates: RouteCandidateInput[] = routes.slice(0, 4).map((r, i) => {
        const distanceKm = Number(((r.distanceMeters ?? 0) / 1000).toFixed(1));
        const durationMinutes = Math.max(1, Math.round((r.durationMillis ?? 60000) / 60000));
        const labels = r.routeLabels ?? [];
        const label =
          labels.includes('DEFAULT_ROUTE' as google.maps.routes.RouteLabel)
            ? `Rute Utama (Alternatif ${i + 1})`
            : `Rute Alternatif ${i + 1}`;
        return {
          label: r.description ? `${label} — ${r.description}` : label,
          distanceKm: Math.max(0.5, distanceKm),
          durationMinutes,
          summaryNotes: labels.length > 0 ? labels.join(', ') : undefined,
        };
      });

      const res = await apiRequest<{ distribution: Distribution; quota: UsageQuota }>(
        '/api/optimize-route',
        {
          method: 'POST',
          body: JSON.stringify({
            productId: selectedProductId || null,
            productName,
            commodityType,
            quantity: Number(quantity),
            unit,
            harvestedAt: new Date(harvestedAt).toISOString(),
            ripenessLevel,
            physicalCondition,
            storageTempC: storageTempC.trim() !== '' ? Number(storageTempC) : null,
            estimatedShelfLifeHours: Number(estimatedShelfLifeHours),
            origin,
            destination,
            waypoints: activeWaypoints,
            departureAt: new Date(departureAt).toISOString(),
            deadlineAt: deadlineAt ? new Date(deadlineAt).toISOString() : null,
            candidates,
          }),
        },
      );

      setResult(res.distribution);
      onOptimized(res.distribution, res.quota);
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'QUOTA_EXCEEDED' || err.code === 'FEATURE_LOCKED')) {
        setFeatureLocked(true);
      }
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('429') ||
        msg.includes('OVER_QUERY_LIMIT')
      ) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setError(msg || 'Gagal menghitung rute atau analisis AI.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#0D2B1E]">Optimasi Rute & Kesegaran</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Pilih lokasi pada peta atau pencarian alamat, lalu jalankan analisis rute berbasis sisa masa kesegaran.
          </p>
        </div>
        <div className="text-xs text-slate-600 font-mono tabular-nums whitespace-nowrap shrink-0">
          Kuota {quota.periodYm}:{' '}
          <strong className="text-[#134E36]">
            {quota.shipmentsUsed}/{quota.limit === null ? '∞' : quota.limit}
          </strong>{' '}
          pengiriman
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-sm text-red-800">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
          {featureLocked && (
            <button
              type="button"
              onClick={onGoUpgrade}
              className="px-3.5 py-2 rounded-lg bg-[#134E36] text-white text-xs font-semibold hover:bg-[#196446] whitespace-nowrap shrink-0"
            >
              Lihat Paket Premium
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Form Column */}
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
              1. Informasi Produk & Kesegaran
            </h3>

            {products.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ambil dari Data Produk Tersimpan (Opsional)
                </label>
                <select
                  value={selectedProductId}
                  onChange={(e) => handleSelectProduct(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm"
                >
                  <option value="">Input manual produk baru</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {p.quantity} {p.unit} ({p.ripenessLevel})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Produk</label>
                <input
                  required
                  type="text"
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Komoditas</label>
                <select
                  value={commodityType}
                  onChange={(e) => setCommodityType(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm"
                >
                  <option value="Nanas">Nanas</option>
                  <option value="Mangga">Mangga</option>
                  <option value="Pisang">Pisang</option>
                  <option value="Tomat">Tomat</option>
                  <option value="Sayuran Daun">Sayuran Daun</option>
                  <option value="Buah Tropis Lainnya">Buah Tropis Lainnya</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Jumlah</label>
                <input
                  required
                  type="number"
                  min={1}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Satuan</label>
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm"
                >
                  <option value="kg">kg</option>
                  <option value="krat">krat</option>
                  <option value="buah">buah</option>
                  <option value="ton">ton</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Tingkat Kematangan</label>
                <select
                  value={ripenessLevel}
                  onChange={(e) => setRipenessLevel(e.target.value as RipenessLevel)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm"
                >
                  <option value="Mentah">Mentah</option>
                  <option value="Setengah Matang">Setengah Matang</option>
                  <option value="Matang Optimal">Matang Optimal</option>
                  <option value="Terlalu Matang">Terlalu Matang</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Kondisi Fisik</label>
                <select
                  value={physicalCondition}
                  onChange={(e) => setPhysicalCondition(e.target.value as PhysicalCondition)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm"
                >
                  <option value="Prima">Prima</option>
                  <option value="Baik">Baik</option>
                  <option value="Sedikit Memar">Sedikit Memar</option>
                  <option value="Rentan Rusak">Rentan Rusak</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Masa Kesegaran (jam)
                </label>
                <input
                  required
                  type="number"
                  min={1}
                  max={720}
                  value={estimatedShelfLifeHours}
                  onChange={(e) => setEstimatedShelfLifeHours(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Suhu Simpan (°C, opsional)
                </label>
                <input
                  type="number"
                  min={-10}
                  max={50}
                  value={storageTempC}
                  onChange={(e) => setStorageTempC(e.target.value)}
                  placeholder="Contoh: 12"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tanggal & Waktu Panen
              </label>
              <input
                required
                type="datetime-local"
                value={harvestedAt}
                onChange={(e) => setHarvestedAt(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-3 pt-2">
            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
              2. Informasi Distribusi & Lokasi
            </h3>

            <PlaceSearchInput
              label="Lokasi Pengambilan (Asal)"
              placeholder="Cari kebun / gudang asal (mis. Subang)..."
              value={origin}
              onSelect={setOrigin}
              onRequestMapPick={() => setPickTarget(pickTarget === 'origin' ? null : 'origin')}
              isPickingOnMap={pickTarget === 'origin'}
            />

            {waypoints.map((wp, idx) => (
              <div key={idx} className="flex items-start gap-2">
                <div className="flex-1">
                  <PlaceSearchInput
                    label={`Titik Singgah #${idx + 1}`}
                    placeholder="Cari titik singgah tambahan..."
                    value={wp}
                    onSelect={(pt) =>
                      setWaypoints((prev) => prev.map((item, i) => (i === idx ? pt : item)))
                    }
                    onRequestMapPick={() => setPickTarget({ waypointIndex: idx })}
                    isPickingOnMap={
                      typeof pickTarget === 'object' &&
                      pickTarget !== null &&
                      pickTarget.waypointIndex === idx
                    }
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setWaypoints((prev) => prev.filter((_, i) => i !== idx))}
                  className="mt-6 p-2 text-slate-400 hover:text-red-600"
                  aria-label="Hapus titik singgah"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}

            <button
              type="button"
              onClick={() => {
                if (!plan.allowsMultiStop) {
                  setFeatureLocked(true);
                  setError('Multi-tujuan memerlukan paket Business Premium atau Enterprise.');
                  return;
                }
                setWaypoints((prev) => [...prev, null]);
              }}
              className="text-xs font-semibold text-[#134E36] hover:underline inline-flex items-center gap-1.5"
            >
              {plan.allowsMultiStop ? (
                <Plus className="w-3.5 h-3.5" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-[#B07A0E]" />
              )}
              Tambah Titik Tujuan Tambahan
              {!plan.allowsMultiStop && <span className="text-slate-500 font-normal">(Premium)</span>}
            </button>

            <PlaceSearchInput
              label="Lokasi Tujuan Akhir"
              placeholder="Cari pasar / gudang tujuan (mis. Jakarta)..."
              value={destination}
              onSelect={setDestination}
              onRequestMapPick={() =>
                setPickTarget(pickTarget === 'destination' ? null : 'destination')
              }
              isPickingOnMap={pickTarget === 'destination'}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Waktu Keberangkatan
                </label>
                <input
                  required
                  type="datetime-local"
                  value={departureAt}
                  onChange={(e) => setDepartureAt(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tenggat Kirim (Opsional)
                </label>
                <input
                  type="datetime-local"
                  value={deadlineAt}
                  onChange={(e) => setDeadlineAt(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm tabular-nums"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 rounded-lg bg-[#134E36] text-white text-sm font-semibold hover:bg-[#196446] transition-colors disabled:opacity-60 inline-flex items-center justify-center gap-2"
          >
            <Navigation className="w-4 h-4" />
            {submitting ? 'Menghitung Rute & Analisis AI...' : 'Optimalkan Rute'}
          </button>
        </form>

        {/* Interactive Google Map + Analysis Output */}
        <div className="xl:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-slate-800">
                Peta Rute Interaktif (Google Maps Platform)
              </span>
              {pickTarget ? (
                <span className="text-xs font-medium text-[#B07A0E]">
                  Mode Pilih: klik titik di peta
                </span>
              ) : (
                <span className="text-xs text-slate-500">
                  Klik &quot;Pilih di Peta&quot; atau gunakan kotak pencarian
                </span>
              )}
            </div>

            <div className="h-[460px] w-full">
              <GoogleMap
                defaultCenter={{ lat: -6.5716, lng: 107.7587 }}
                defaultZoom={9}
                mapId="DEMO_MAP_ID"
                gestureHandling="greedy"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                onClick={handleMapClick}
                className="w-full h-full"
              >
                {origin && (
                  <AdvancedMarker position={{ lat: origin.lat, lng: origin.lng }} title="Asal">
                    <Pin background="#134E36" borderColor="#081C14" glyphColor="#FFFFFF" />
                  </AdvancedMarker>
                )}
                {waypoints.map(
                  (w, idx) =>
                    w && (
                      <AdvancedMarker
                        key={`wp-${idx}`}
                        position={{ lat: w.lat, lng: w.lng }}
                        title={`Singgah ${idx + 1}`}
                      >
                        <Pin background="#D99B16" borderColor="#855C07" glyphColor="#081C14" />
                      </AdvancedMarker>
                    ),
                )}
                {destination && (
                  <AdvancedMarker
                    position={{ lat: destination.lat, lng: destination.lng }}
                    title="Tujuan Akhir"
                  >
                    <Pin background="#DC2626" borderColor="#7F1D1D" glyphColor="#FFFFFF" />
                  </AdvancedMarker>
                )}
                <RoutePolylinesOverlay
                  routes={mapRoutes}
                  selectedIndex={result?.recommendation.selectedRouteIndex ?? 0}
                />
              </GoogleMap>
            </div>
          </div>

          {result && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <p className="text-xs font-mono text-slate-500">
                    {result.shipmentCode} · {result.recommendation.analysisSource}
                  </p>
                  <h3 className="text-lg font-bold text-[#0D2B1E] mt-0.5">
                    {result.recommendation.recommendedRouteLabel}
                  </h3>
                </div>
                <div className="text-right text-xs text-slate-600">
                  <span>Prioritas: </span>
                  <strong className="text-[#0D2B1E]">
                    {result.recommendation.deliveryPriority}
                  </strong>
                  <span className="mx-2 text-slate-300">·</span>
                  <span>Risiko: </span>
                  <strong
                    className={
                      result.recommendation.qualityRiskLevel === 'Tinggi'
                        ? 'text-red-700'
                        : result.recommendation.qualityRiskLevel === 'Sedang'
                          ? 'text-amber-700'
                          : 'text-[#134E36]'
                    }
                  >
                    {result.recommendation.qualityRiskLevel}
                  </strong>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="p-3.5 rounded-lg bg-[#F6F8F6] border border-slate-200/70">
                  <p className="text-xs text-slate-500">Jarak Perjalanan</p>
                  <p className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                    {result.recommendation.distanceKm.toFixed(1)} km
                  </p>
                </div>
                <div className="p-3.5 rounded-lg bg-[#F6F8F6] border border-slate-200/70">
                  <p className="text-xs text-slate-500">Estimasi Waktu</p>
                  <p className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                    {formatDuration(result.recommendation.estimatedDurationMinutes)}
                  </p>
                </div>
                <div className="p-3.5 rounded-lg bg-[#F6F8F6] border border-slate-200/70">
                  <p className="text-xs text-slate-500">Sisa Kesegaran</p>
                  <p className="text-lg font-bold text-[#134E36] tabular-nums mt-0.5">
                    {result.recommendation.remainingFreshnessHours} jam
                  </p>
                </div>
                <div className="p-3.5 rounded-lg bg-[#F6F8F6] border border-slate-200/70">
                  <p className="text-xs text-slate-500">Status Awal</p>
                  <p className="text-lg font-bold text-slate-900 mt-0.5">{result.status}</p>
                </div>
              </div>

              <div className="space-y-3 text-sm text-slate-700">
                <div>
                  <h4 className="font-semibold text-slate-900">Alasan Rekomendasi AI</h4>
                  <p className="mt-1 leading-relaxed">{result.recommendation.aiReasoning}</p>
                </div>
                <div>
                  <h4 className="font-semibold text-slate-900">Penilaian Kematangan & Suhu</h4>
                  <p className="mt-1 leading-relaxed">{result.recommendation.ripenessAssessment}</p>
                </div>
                {result.recommendation.recommendedActions.length > 0 && (
                  <div>
                    <h4 className="font-semibold text-slate-900">Langkah Penanganan Disarankan</h4>
                    <ul className="mt-1.5 space-y-1.5 list-disc list-inside text-slate-600">
                      {result.recommendation.recommendedActions.map((act, i) => (
                        <li key={i}>{act}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <p className="text-xs text-slate-500 pt-3 border-t border-slate-100">
                Catatan: Nilai masa kesegaran dan risiko merupakan estimasi berbasis analisis AI untuk membantu pengambilan keputusan operasional, bukan jaminan mutu absolut di lapangan.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
