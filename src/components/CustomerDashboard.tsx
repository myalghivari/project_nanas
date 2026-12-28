import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  CreditCard,
  Download,
  History,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Package,
  Plus,
  Printer,
  Route,
  Trash2,
  UserCircle,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { exportToCsv, formatDate, formatDateTime, formatDuration, formatRupiah } from '../lib/format.ts';
import type {
  AuthSessionPayload,
  Distribution,
  DistributionStatus,
  PaymentRecord,
  PhysicalCondition,
  Product,
  RipenessLevel,
  SubscriptionPlan,
  UsageQuota,
} from '../types.ts';
import { RouteOptimizer } from './RouteOptimizer.tsx';

type CustomerTab =
  | 'overview'
  | 'optimize'
  | 'products'
  | 'history'
  | 'analytics'
  | 'subscription'
  | 'profile';

interface DashboardData {
  stats: {
    totalShipments: number;
    totalProductsCount: number;
    totalProductQty: number;
    deliveredCount: number;
    atRiskCount: number;
    avgDurationMinutes: number;
    avgRemainingFreshnessHours: number;
  };
  chartData: { date: string; shipments: number; avgFreshness: number; totalDistKm: number }[];
  recentDistributions: Distribution[];
  myPayments: PaymentRecord[];
  quota: UsageQuota;
  plan: SubscriptionPlan;
}

interface CustomerDashboardProps {
  session: AuthSessionPayload;
  onSessionUpdate: (s: AuthSessionPayload) => void;
  onLogout: () => void;
}

export function CustomerDashboard({ session, onSessionUpdate, onLogout }: CustomerDashboardProps) {
  const [tab, setTab] = useState<CustomerTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [distributions, setDistributions] = useState<Distribution[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [retentionDays, setRetentionDays] = useState(session.plan.historyRetentionDays);
  const [quota, setQuota] = useState<UsageQuota>(session.quota);
  const [plan, setPlan] = useState<SubscriptionPlan>(session.plan);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  // Product form modal state
  const [showProdForm, setShowProdForm] = useState(false);
  const [editingProdId, setEditingProdId] = useState<string | null>(null);
  const [prodForm, setProdForm] = useState({
    name: '',
    commodityType: 'Nanas',
    variety: 'Madu Subang',
    quantity: '500',
    unit: 'kg',
    harvestedAt: new Date().toISOString().slice(0, 16),
    ripenessLevel: 'Matang Optimal' as RipenessLevel,
    physicalCondition: 'Prima' as PhysicalCondition,
    storageTempC: '12',
    estimatedShelfLifeHours: '72',
    notes: '',
  });

  // Detail modal
  const [selectedDist, setSelectedDist] = useState<Distribution | null>(null);

  // Profile & password state
  const [profileForm, setProfileForm] = useState({
    fullName: session.user.fullName,
    companyName: session.user.companyName,
    phone: session.user.phone,
    address: session.user.address,
  });
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });

  // Upgrade note
  const [upgradeNote, setUpgradeNote] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [dashRes, prodRes, distRes, planRes] = await Promise.all([
        apiRequest<DashboardData>('/api/dashboard/customer'),
        apiRequest<{ products: Product[] }>('/api/products'),
        apiRequest<{ distributions: Distribution[]; retentionDays: number }>('/api/distributions'),
        apiRequest<{ plans: SubscriptionPlan[] }>('/api/public/plans'),
      ]);
      setDashboard(dashRes);
      setQuota(dashRes.quota);
      setPlan(dashRes.plan);
      setProducts(prodRes.products);
      setDistributions(distRes.distributions);
      setRetentionDays(distRes.retentionDays);
      setPlans(planRes.plans);
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Gagal memuat data dashboard.',
      });
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const showNotice = (type: 'ok' | 'err', msg: string) => {
    setFeedback({ type, msg });
    window.setTimeout(() => setFeedback(null), 4500);
  };

  const handleLoadSampleProducts = async () => {
    try {
      await apiRequest('/api/seed-sample-data', { method: 'POST' });
      showNotice('ok', '2 contoh data produk nanas (DEMO) berhasil dimuat.');
      await loadAll();
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Gagal memuat data contoh.');
    }
  };

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const body = {
        ...prodForm,
        quantity: Number(prodForm.quantity),
        storageTempC: prodForm.storageTempC.trim() !== '' ? Number(prodForm.storageTempC) : null,
        estimatedShelfLifeHours: Number(prodForm.estimatedShelfLifeHours),
        harvestedAt: new Date(prodForm.harvestedAt).toISOString(),
      };
      if (editingProdId) {
        await apiRequest(`/api/products/${editingProdId}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        });
        showNotice('ok', 'Data produk berhasil diperbarui.');
      } else {
        await apiRequest('/api/products', { method: 'POST', body: JSON.stringify(body) });
        showNotice('ok', 'Produk baru berhasil ditambahkan.');
      }
      setShowProdForm(false);
      setEditingProdId(null);
      await loadAll();
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Gagal menyimpan produk.');
    }
  };

  const handleDeleteProduct = async (id: string) => {
    try {
      await apiRequest(`/api/products/${id}`, { method: 'DELETE' });
      showNotice('ok', 'Produk berhasil dihapus.');
      await loadAll();
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Gagal menghapus produk.');
    }
  };

  const handleUpdateDistStatus = async (id: string, status: DistributionStatus) => {
    try {
      await apiRequest(`/api/distributions/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showNotice('ok', `Status pengiriman diperbarui ke ${status}.`);
      await loadAll();
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Gagal mengubah status.');
    }
  };

  const handleExportHistory = () => {
    if (!plan.allowsExport) {
      showNotice('err', 'Fitur ekspor Excel/CSV hanya tersedia pada paket Business Premium & Enterprise.');
      setTab('subscription');
      return;
    }
    exportToCsv(
      'riwayat-distribusi-rantaisegar.csv',
      ['Kode', 'Produk', 'Jumlah', 'Asal', 'Tujuan', 'Jarak (km)', 'Durasi (mnt)', 'Sisa Kesegaran (jam)', 'Risiko', 'Prioritas', 'Status', 'Tanggal'],
      distributions.map((d) => [
        d.shipmentCode,
        d.productName,
        `${d.quantity} ${d.unit}`,
        d.origin.address,
        d.destination.address,
        d.recommendation.distanceKm,
        d.recommendation.estimatedDurationMinutes,
        d.recommendation.remainingFreshnessHours,
        d.recommendation.qualityRiskLevel,
        d.recommendation.deliveryPriority,
        d.status,
        formatDateTime(d.createdAt),
      ]),
    );
  };

  const handleRequestUpgrade = async (targetPlanId: number) => {
    try {
      const res = await apiRequest<{ payment: PaymentRecord }>('/api/subscription/request-upgrade', {
        method: 'POST',
        body: JSON.stringify({
          planId: targetPlanId,
          paymentMethod: 'Transfer Bank Manual',
          referenceNote: upgradeNote,
        }),
      });
      setUpgradeNote('');
      showNotice(
        'ok',
        `Invoice ${res.payment.invoiceCode} dibuat. Menunggu verifikasi administrator.`,
      );
      await loadAll();
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Gagal membuat permintaan upgrade.');
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const updated = await apiRequest<AuthSessionPayload>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify(profileForm),
      });
      onSessionUpdate(updated);
      showNotice('ok', 'Profil berhasil disimpan.');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Gagal menyimpan profil.');
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(pwForm),
      });
      setPwForm({ currentPassword: '', newPassword: '' });
      showNotice('ok', 'Password berhasil diubah.');
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Gagal mengubah password.');
    }
  };

  const navItems: { id: CustomerTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'optimize', label: 'Optimasi Rute', icon: Route },
    { id: 'products', label: 'Data Produk', icon: Package },
    { id: 'history', label: 'Riwayat Distribusi', icon: History },
    { id: 'analytics', label: 'Analitik', icon: BarChart3 },
    { id: 'subscription', label: 'Paket Berlangganan', icon: CreditCard },
    { id: 'profile', label: 'Profil Saya', icon: UserCircle },
  ];

  return (
    <div className="min-h-screen bg-[#F6F8F6] flex">
      {/* Sidebar */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 w-64 bg-[#0D2B1E] text-white flex flex-col transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-6 flex items-center justify-between border-b border-white/10">
          <span className="text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
            RantaiSegar AI
          </span>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-white/70 hover:text-white"
            aria-label="Tutup menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#1F7A52] text-white'
                    : 'text-white/75 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="px-2">
            <p className="text-xs text-white/60">Paket Aktif</p>
            <p className="text-sm font-semibold text-[#F5C557]">{plan.name}</p>
            <p className="text-xs text-white/60 font-mono tabular-nums mt-0.5">
              Kuota {quota.shipmentsUsed}/{quota.limit === null ? '∞' : quota.limit}
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-white/80 hover:bg-white/10 hover:text-white transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Logout
          </button>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden text-slate-600 hover:text-slate-900"
              aria-label="Buka menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-medium text-slate-500 truncate">
              Portal Customer /{' '}
              <span className="text-slate-900 font-semibold">
                {navItems.find((i) => i.id === tab)?.label}
              </span>
            </span>
          </div>
          <div className="text-right shrink-0">
            <p className="text-sm font-semibold text-slate-900">{session.user.fullName}</p>
            <p className="text-xs text-slate-500">{session.user.companyName || session.user.email}</p>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto space-y-6">
          {feedback && (
            <div
              className={`p-3.5 rounded-lg text-sm border ${
                feedback.type === 'ok'
                  ? 'bg-[#E3F2EB] border-[#1F7A52]/30 text-[#0D2B1E]'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {feedback.msg}
            </div>
          )}

          {/* OVERVIEW */}
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-[#0D2B1E]">
                    Ringkasan Distribusi
                  </h1>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Pantau aktivitas pengiriman, stok panen, dan sisa kuota bulanan Anda.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('optimize')}
                  className="px-4 py-2.5 rounded-lg bg-[#134E36] text-white text-sm font-semibold hover:bg-[#196446] whitespace-nowrap shrink-0"
                >
                  Optimalkan Rute Baru
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs font-medium text-slate-500">Total Pengiriman</p>
                  <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
                    {dashboard?.stats.totalShipments ?? 0}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 tabular-nums">
                    Berhasil: {dashboard?.stats.deliveredCount ?? 0}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs font-medium text-slate-500">Total Produk Tercatat</p>
                  <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
                    {(dashboard?.stats.totalProductQty ?? 0).toLocaleString('id-ID')}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 tabular-nums">
                    {dashboard?.stats.totalProductsCount ?? 0} batch aktif
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs font-medium text-slate-500">Rata-rata Waktu Tempuh</p>
                  <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
                    {formatDuration(dashboard?.stats.avgDurationMinutes ?? 0)}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 tabular-nums">
                    Sisa segar rata-rata: {dashboard?.stats.avgRemainingFreshnessHours ?? 0} jam
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs font-medium text-slate-500">Status Paket Aktif</p>
                  <p className="text-2xl font-bold text-[#134E36] mt-1">{plan.name}</p>
                  <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                    Kuota: {quota.shipmentsUsed}/{quota.limit === null ? '∞' : quota.limit}
                  </p>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <h2 className="text-base font-bold text-slate-900 mb-4">Aktivitas Distribusi</h2>
                {dashboard && dashboard.chartData.length > 0 ? (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={dashboard.chartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Bar dataKey="shipments" name="Jumlah Pengiriman" fill="#134E36" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <div className="py-12 text-center text-sm text-slate-500">
                    Belum ada pengiriman. Klik &quot;Optimalkan Rute Baru&quot; untuk melihat grafik aktivitas Anda.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ROUTE OPTIMIZER */}
          {tab === 'optimize' && (
            <RouteOptimizer
              products={products}
              plan={plan}
              quota={quota}
              onOptimized={(_dist, nextQuota) => {
                setQuota(nextQuota);
                void loadAll();
              }}
              onGoUpgrade={() => setTab('subscription')}
            />
          )}

          {/* PRODUCTS */}
          {tab === 'products' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-[#0D2B1E]">Data Produk</h2>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Kelola batch nanas dan komoditas segar beserta riwayat kondisinya.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {products.length === 0 && (
                    <button
                      type="button"
                      onClick={handleLoadSampleProducts}
                      className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Muat Contoh Data (DEMO)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingProdId(null);
                      setShowProdForm(true);
                    }}
                    className="px-4 py-2 rounded-lg bg-[#134E36] text-white text-sm font-semibold hover:bg-[#196446] inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    Tambah Produk
                  </button>
                </div>
              </div>

              {showProdForm && (
                <form
                  onSubmit={handleSaveProduct}
                  className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                >
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <h3 className="text-base font-bold text-slate-900">
                      {editingProdId ? 'Edit Data Produk' : 'Tambah Produk Baru'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowProdForm(false)}
                      className="text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Produk</label>
                      <input
                        required
                        value={prodForm.name}
                        onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })}
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Komoditas</label>
                      <input
                        required
                        value={prodForm.commodityType}
                        onChange={(e) => setProdForm({ ...prodForm, commodityType: e.target.value })}
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Varietas</label>
                      <input
                        value={prodForm.variety}
                        onChange={(e) => setProdForm({ ...prodForm, variety: e.target.value })}
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Jumlah</label>
                      <input
                        required
                        type="number"
                        min={1}
                        value={prodForm.quantity}
                        onChange={(e) => setProdForm({ ...prodForm, quantity: e.target.value })}
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Satuan</label>
                      <select
                        value={prodForm.unit}
                        onChange={(e) => setProdForm({ ...prodForm, unit: e.target.value })}
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm"
                      >
                        <option value="kg">kg</option>
                        <option value="krat">krat</option>
                        <option value="buah">buah</option>
                        <option value="ton">ton</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Waktu Panen</label>
                      <input
                        required
                        type="datetime-local"
                        value={prodForm.harvestedAt}
                        onChange={(e) => setProdForm({ ...prodForm, harvestedAt: e.target.value })}
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Kematangan</label>
                      <select
                        value={prodForm.ripenessLevel}
                        onChange={(e) => setProdForm({ ...prodForm, ripenessLevel: e.target.value as RipenessLevel })}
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
                        value={prodForm.physicalCondition}
                        onChange={(e) =>
                          setProdForm({ ...prodForm, physicalCondition: e.target.value as PhysicalCondition })
                        }
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm"
                      >
                        <option value="Prima">Prima</option>
                        <option value="Baik">Baik</option>
                        <option value="Sedikit Memar">Sedikit Memar</option>
                        <option value="Rentan Rusak">Rentan Rusak</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Masa Kesegaran (jam)</label>
                      <input
                        required
                        type="number"
                        min={1}
                        value={prodForm.estimatedShelfLifeHours}
                        onChange={(e) => setProdForm({ ...prodForm, estimatedShelfLifeHours: e.target.value })}
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm tabular-nums"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowProdForm(false)}
                      className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-lg bg-[#134E36] text-white text-sm font-semibold"
                    >
                      Simpan Produk
                    </button>
                  </div>
                </form>
              )}

              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Produk</th>
                      <th className="py-3 px-4 font-semibold text-right">Jumlah</th>
                      <th className="py-3 px-4 font-semibold">Kematangan</th>
                      <th className="py-3 px-4 font-semibold">Kondisi</th>
                      <th className="py-3 px-4 font-semibold text-right">Est. Segar</th>
                      <th className="py-3 px-4 font-semibold">Dipanen</th>
                      <th className="py-3 px-4 font-semibold text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {products.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-slate-500">
                          Belum ada data produk. Tambahkan batch panen pertama Anda.
                        </td>
                      </tr>
                    ) : (
                      products.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4">
                            <p className="font-semibold text-slate-900">{p.name}</p>
                            <p className="text-xs text-slate-500">
                              {p.commodityType} {p.variety ? `· ${p.variety}` : ''}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums">
                            {p.quantity} {p.unit}
                          </td>
                          <td className="py-3 px-4">{p.ripenessLevel}</td>
                          <td className="py-3 px-4">{p.physicalCondition}</td>
                          <td className="py-3 px-4 text-right tabular-nums">
                            {p.estimatedShelfLifeHours} jam
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                            {formatDateTime(p.harvestedAt)}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingProdId(p.id);
                                setProdForm({
                                  name: p.name,
                                  commodityType: p.commodityType,
                                  variety: p.variety,
                                  quantity: String(p.quantity),
                                  unit: p.unit,
                                  harvestedAt: p.harvestedAt.slice(0, 16),
                                  ripenessLevel: p.ripenessLevel,
                                  physicalCondition: p.physicalCondition,
                                  storageTempC: p.storageTempC !== null ? String(p.storageTempC) : '',
                                  estimatedShelfLifeHours: String(p.estimatedShelfLifeHours),
                                  notes: p.notes,
                                });
                                setShowProdForm(true);
                              }}
                              className="text-xs font-semibold text-[#134E36] hover:underline"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteProduct(p.id)}
                              className="text-xs text-red-600 hover:underline inline-flex items-center gap-0.5"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* HISTORY */}
          {tab === 'history' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-[#0D2B1E]">Riwayat Distribusi</h2>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Menampilkan riwayat {retentionDays} hari terakhir sesuai paket {plan.name}.
                  </p>
                </div>
                <div className="no-print flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportHistory}
                    className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
                  >
                    {plan.allowsExport ? <Download className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5 text-[#B07A0E]" />}
                    Ekspor Excel/CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!plan.allowsExport) {
                        showNotice('err', 'Ekspor PDF memerlukan paket Business Premium atau Enterprise.');
                        setTab('subscription');
                        return;
                      }
                      window.print();
                    }}
                    className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Cetak PDF
                  </button>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Kode</th>
                      <th className="py-3 px-4 font-semibold">Produk</th>
                      <th className="py-3 px-4 font-semibold">Asal → Tujuan</th>
                      <th className="py-3 px-4 font-semibold text-right">Jarak</th>
                      <th className="py-3 px-4 font-semibold text-right">Sisa Segar</th>
                      <th className="py-3 px-4 font-semibold">Risiko</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold text-right">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {distributions.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-10 text-center text-slate-500">
                          Belum ada riwayat distribusi.
                        </td>
                      </tr>
                    ) : (
                      distributions.map((d) => (
                        <tr key={d.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-mono text-xs font-medium text-slate-700 whitespace-nowrap">
                            {d.shipmentCode}
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-slate-900">{d.productName}</p>
                            <p className="text-xs text-slate-500">{formatDate(d.departureAt)}</p>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 max-w-xs truncate">
                            {d.origin.address} → {d.destination.address}
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                            {d.recommendation.distanceKm.toFixed(1)} km
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                            {d.recommendation.remainingFreshnessHours} jam
                          </td>
                          <td className="py-3 px-4 text-xs font-semibold">
                            <span
                              className={
                                d.recommendation.qualityRiskLevel === 'Tinggi'
                                  ? 'text-red-700'
                                  : d.recommendation.qualityRiskLevel === 'Sedang'
                                    ? 'text-amber-700'
                                    : 'text-[#134E36]'
                              }
                            >
                              {d.recommendation.qualityRiskLevel}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <select
                              value={d.status}
                              onChange={(e) =>
                                void handleUpdateDistStatus(d.id, e.target.value as DistributionStatus)
                              }
                              className="text-xs border border-slate-300 rounded-md px-2 py-1 bg-white"
                            >
                              <option value="Direncanakan">Direncanakan</option>
                              <option value="Dalam Perjalanan">Dalam Perjalanan</option>
                              <option value="Terkirim">Terkirim</option>
                              <option value="Berisiko">Berisiko</option>
                              <option value="Dibatalkan">Dibatalkan</option>
                            </select>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => setSelectedDist(d)}
                              className="text-xs font-semibold text-[#134E36] hover:underline"
                            >
                              Lihat
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {selectedDist && (
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
                  <div className="flex items-start justify-between border-b border-slate-100 pb-3">
                    <div>
                      <p className="text-xs font-mono text-slate-500">{selectedDist.shipmentCode}</p>
                      <h3 className="text-base font-bold text-slate-900">
                        {selectedDist.productName} ({selectedDist.quantity} {selectedDist.unit})
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedDist(null)}
                      className="text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-sm text-slate-700">
                    <strong>Rute:</strong> {selectedDist.recommendation.recommendedRouteLabel} ·{' '}
                    {selectedDist.recommendation.distanceKm} km ·{' '}
                    {formatDuration(selectedDist.recommendation.estimatedDurationMinutes)}
                  </p>
                  <p className="text-sm text-slate-700">
                    <strong>Alasan AI:</strong> {selectedDist.recommendation.aiReasoning}
                  </p>
                  <p className="text-sm text-slate-700">
                    <strong>Penilaian Kematangan:</strong> {selectedDist.recommendation.ripenessAssessment}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ANALYTICS */}
          {tab === 'analytics' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-[#0D2B1E]">Analitik Distribusi</h2>
                <p className="text-sm text-slate-600 mt-0.5">
                  Pantau efisiensi jarak tempuh dan rata-rata sisa kesegaran hasil estimasi AI.
                </p>
              </div>
              {dashboard && dashboard.chartData.length > 0 ? (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-white border border-slate-200 rounded-xl p-6">
                    <h3 className="text-base font-bold text-slate-900 mb-4">Total Jarak Distribusi (km)</h3>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={dashboard.chartData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                          <YAxis tick={{ fontSize: 12 }} />
                          <Tooltip />
                          <Bar dataKey="totalDistKm" name="Jarak (km)" fill="#1F7A52" radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-6">
                    <h3 className="text-base font-bold text-slate-900 mb-4">
                      Tren Rata-rata Sisa Kesegaran (jam)
                    </h3>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={dashboard.chartData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                          <YAxis tick={{ fontSize: 12 }} />
                          <Tooltip />
                          <Line
                            type="monotone"
                            dataKey="avgFreshness"
                            name="Sisa Kesegaran (jam)"
                            stroke="#D99B16"
                            strokeWidth={2.5}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
                  Belum cukup data pengiriman untuk menampilkan grafik analitik.
                </div>
              )}
            </div>
          )}

          {/* SUBSCRIPTION */}
          {tab === 'subscription' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-[#0D2B1E]">Paket Berlangganan</h2>
                <p className="text-sm text-slate-600 mt-0.5">
                  Paket aktif: <strong>{plan.name}</strong> · Pembayaran upgrade diverifikasi secara manual oleh administrator.
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Catatan Referensi Transfer (opsional sebelum mengajukan upgrade)
                </label>
                <input
                  value={upgradeNote}
                  onChange={(e) => setUpgradeNote(e.target.value)}
                  placeholder="Contoh: Transfer BCA a.n. Budi Santoso"
                  className="w-full max-w-md h-10 px-3 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {plans.map((p) => {
                  const isCurrent = p.id === plan.id;
                  return (
                    <div
                      key={p.id}
                      className={`rounded-xl p-6 border flex flex-col ${
                        isCurrent ? 'border-[#134E36] bg-[#E3F2EB]/40' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <h3 className="text-lg font-bold text-slate-900">{p.name}</h3>
                      <p className="text-2xl font-bold text-[#134E36] tabular-nums mt-2">
                        {formatRupiah(p.priceMonthly)}
                        <span className="text-xs font-normal text-slate-500"> /bulan</span>
                      </p>
                      <p className="text-sm text-slate-600 mt-2 flex-1">{p.description}</p>
                      <div className="mt-4 pt-4 border-t border-slate-200/70 space-y-1 text-xs text-slate-700">
                        <p>Kuota: {p.monthlyShipmentQuota === null ? 'Tanpa batas' : `${p.monthlyShipmentQuota}/bulan`}</p>
                        <p>Riwayat: {p.historyRetentionDays} hari</p>
                        <p>Multi-tujuan: {p.allowsMultiStop ? 'Ya' : 'Tidak'}</p>
                        <p>Ekspor CSV/PDF: {p.allowsExport ? 'Ya' : 'Tidak'}</p>
                      </div>
                      <button
                        type="button"
                        disabled={isCurrent || p.priceMonthly === 0}
                        onClick={() => void handleRequestUpgrade(p.id)}
                        className="mt-5 w-full py-2.5 rounded-lg text-sm font-semibold bg-[#134E36] text-white hover:bg-[#196446] disabled:bg-slate-200 disabled:text-slate-500 transition-colors"
                      >
                        {isCurrent ? 'Paket Aktif' : p.priceMonthly === 0 ? 'Paket Dasar' : `Ajukan Upgrade`}
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <div className="px-5 py-3.5 border-b border-slate-200 font-semibold text-sm text-slate-900">
                  Riwayat Pembayaran & Invoice
                </div>
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">Invoice</th>
                      <th className="py-2.5 px-4 font-semibold">Paket</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Nominal</th>
                      <th className="py-2.5 px-4 font-semibold">Status</th>
                      <th className="py-2.5 px-4 font-semibold">Tanggal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {!dashboard?.myPayments.length ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-500">
                          Belum ada riwayat transaksi.
                        </td>
                      </tr>
                    ) : (
                      dashboard.myPayments.map((pay) => (
                        <tr key={pay.id}>
                          <td className="py-2.5 px-4 font-mono text-xs">{pay.invoiceCode}</td>
                          <td className="py-2.5 px-4">{pay.planName}</td>
                          <td className="py-2.5 px-4 text-right tabular-nums">{formatRupiah(pay.amount)}</td>
                          <td className="py-2.5 px-4 text-xs font-semibold capitalize">{pay.status}</td>
                          <td className="py-2.5 px-4 text-xs text-slate-500">{formatDateTime(pay.createdAt)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* PROFILE */}
          {tab === 'profile' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form
                onSubmit={handleSaveProfile}
                className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
              >
                <h2 className="text-lg font-bold text-slate-900">Edit Profil Saya</h2>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap</label>
                  <input
                    required
                    value={profileForm.fullName}
                    onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Perusahaan / Kebun</label>
                  <input
                    value={profileForm.companyName}
                    onChange={(e) => setProfileForm({ ...profileForm, companyName: e.target.value })}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">No. Telepon</label>
                  <input
                    value={profileForm.phone}
                    onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat</label>
                  <textarea
                    rows={3}
                    value={profileForm.address}
                    onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-lg bg-[#134E36] text-white text-sm font-semibold hover:bg-[#196446]"
                >
                  Simpan Profil
                </button>
              </form>

              <form
                onSubmit={handleChangePassword}
                className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit"
              >
                <h2 className="text-lg font-bold text-slate-900">Ganti Password</h2>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Password Saat Ini</label>
                  <input
                    required
                    type="password"
                    value={pwForm.currentPassword}
                    onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Password Baru</label>
                  <input
                    required
                    type="password"
                    minLength={8}
                    value={pwForm.newPassword}
                    onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-lg bg-[#134E36] text-white text-sm font-semibold hover:bg-[#196446]"
                >
                  Perbarui Password
                </button>
              </form>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
