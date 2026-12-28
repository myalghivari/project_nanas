import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
} from '@vis.gl/react-google-maps';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CreditCard,
  Download,
  LayoutDashboard,
  LogOut,
  MapPinned,
  Menu,
  Package,
  Printer,
  Settings,
  Tags,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { exportToCsv, formatDateTime, formatRupiah } from '../lib/format.ts';
import type {
  ActivityLog,
  AppSettings,
  AuthSessionPayload,
  Distribution,
  DistributionStatus,
  PaymentRecord,
  Product,
  SubscriptionPlan,
} from '../types.ts';

type AdminTab =
  | 'overview'
  | 'users'
  | 'products'
  | 'distributions'
  | 'monitoring'
  | 'plans'
  | 'payments'
  | 'settings';

interface AdminUserRow {
  id: string;
  fullName: string;
  email: string;
  role: 'admin' | 'customer';
  companyName: string;
  status: 'active' | 'suspended';
  planId: number;
  planName: string;
  shipmentsUsed: number;
  monthlyQuota: number | null;
  createdAt: string;
}

interface AdminOverview {
  stats: {
    totalUsers: number;
    activeUsers: number;
    premiumUsers: number;
    totalTransactions: number;
    pendingPayments: number;
    totalDistributions: number;
    totalProducts: number;
    totalRevenue: number;
  };
  planDistribution: { name: string; count: number }[];
  recentLogs: ActivityLog[];
  recentDistributions: Distribution[];
}

interface AdminDashboardProps {
  session: AuthSessionPayload;
  onLogout: () => void;
}

export function AdminDashboard({ session, onLogout }: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [distributions, setDistributions] = useState<Distribution[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [integrations, setIntegrations] = useState({ geminiConfigured: false, mapsConfigured: false });

  const [userSearch, setUserSearch] = useState('');
  const [activeMarker, setActiveMarker] = useState<Distribution | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [ov, us, pr, ds, pl, py, st] = await Promise.all([
        apiRequest<AdminOverview>('/api/admin/overview'),
        apiRequest<{ users: AdminUserRow[] }>('/api/admin/users'),
        apiRequest<{ products: Product[] }>('/api/admin/products'),
        apiRequest<{ distributions: Distribution[] }>('/api/admin/distributions'),
        apiRequest<{ plans: SubscriptionPlan[] }>('/api/admin/plans'),
        apiRequest<{ payments: PaymentRecord[] }>('/api/admin/payments'),
        apiRequest<{ settings: AppSettings; integrations: { geminiConfigured: boolean; mapsConfigured: boolean } }>(
          '/api/admin/settings',
        ),
      ]);
      setOverview(ov);
      setUsers(us.users);
      setProducts(pr.products);
      setDistributions(ds.distributions);
      setPlans(pl.plans);
      setPayments(py.payments);
      setSettings(st.settings);
      setIntegrations(st.integrations);
    } catch (err) {
      setNotice({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Gagal memuat data administrator.',
      });
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const showToast = (type: 'ok' | 'err', msg: string) => {
    setNotice({ type, msg });
    window.setTimeout(() => setNotice(null), 4000);
  };

  const handleUserUpdate = async (userId: string, body: { status?: 'active' | 'suspended'; planId?: number }) => {
    try {
      await apiRequest(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      showToast('ok', 'Data pengguna berhasil diperbarui.');
      await loadAll();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Gagal memperbarui pengguna.');
    }
  };

  const handlePaymentStatus = async (paymentId: string, status: 'pending' | 'verified' | 'rejected') => {
    try {
      await apiRequest(`/api/admin/payments/${paymentId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showToast('ok', `Status pembayaran diubah ke ${status}.`);
      await loadAll();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Gagal memperbarui pembayaran.');
    }
  };

  const handlePlanSave = async (plan: SubscriptionPlan) => {
    try {
      await apiRequest(`/api/admin/plans/${plan.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: plan.name,
          description: plan.description,
          priceMonthly: Number(plan.priceMonthly),
          monthlyShipmentQuota: plan.monthlyShipmentQuota,
          historyRetentionDays: Number(plan.historyRetentionDays),
          allowsMultiStop: plan.allowsMultiStop,
          allowsAdvancedAi: plan.allowsAdvancedAi,
          allowsExport: plan.allowsExport,
          allowsMultiUser: plan.allowsMultiUser,
          allowsApiAccess: plan.allowsApiAccess,
          isActive: plan.isActive,
        }),
      });
      showToast('ok', `Paket ${plan.name} berhasil disimpan.`);
      await loadAll();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Gagal menyimpan paket.');
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    try {
      await apiRequest('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          siteName: settings.siteName,
          tagline: settings.tagline,
          freshnessBufferHours: Number(settings.freshnessBufferHours),
          highRiskThresholdHours: Number(settings.highRiskThresholdHours),
          contactEmail: settings.contactEmail,
          contactPhone: settings.contactPhone,
          contactAddress: settings.contactAddress,
        }),
      });
      showToast('ok', 'Pengaturan website dan kesegaran berhasil disimpan.');
      await loadAll();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    }
  };

  const handleDistStatus = async (id: string, status: DistributionStatus) => {
    try {
      await apiRequest(`/api/distributions/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showToast('ok', `Status distribusi diperbarui ke ${status}.`);
      await loadAll();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Gagal memperbarui status.');
    }
  };

  const filteredUsers = users.filter(
    (u) =>
      u.fullName.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.email.toLowerCase().includes(userSearch.toLowerCase()),
  );

  const navItems: { id: AdminTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Dashboard Admin', icon: LayoutDashboard },
    { id: 'users', label: 'Manajemen Pengguna', icon: Users },
    { id: 'products', label: 'Manajemen Produk', icon: Package },
    { id: 'distributions', label: 'Manajemen Distribusi', icon: Truck },
    { id: 'monitoring', label: 'Monitoring Rute', icon: MapPinned },
    { id: 'plans', label: 'Manajemen Paket', icon: Tags },
    { id: 'payments', label: 'Langganan & Bayar', icon: CreditCard },
    { id: 'settings', label: 'Pengaturan Sistem', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-[#F6F8F6] flex">
      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 w-64 bg-[#081C14] text-white flex flex-col transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-6 flex items-center justify-between border-b border-white/10">
          <span className="text-lg font-bold tracking-tight whitespace-nowrap shrink-0">
            RantaiSegar Admin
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
                    ? 'bg-[#D99B16] text-[#081C14]'
                    : 'text-white/75 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10">
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-white/80 hover:bg-white/10 hover:text-white"
          >
            <LogOut className="w-4 h-4" />
            Logout
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden text-slate-600"
              aria-label="Buka menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-medium text-slate-500">
              Admin / <span className="text-slate-900 font-semibold">{navItems.find((i) => i.id === tab)?.label}</span>
            </span>
          </div>
          <div className="text-right">
            <p className="text-sm font-semibold text-slate-900">{session.user.fullName}</p>
            <p className="text-xs text-slate-500">Administrator</p>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto space-y-6">
          {notice && (
            <div
              className={`p-3.5 rounded-lg text-sm border ${
                notice.type === 'ok'
                  ? 'bg-[#E3F2EB] border-[#1F7A52]/30 text-[#0D2B1E]'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {notice.msg}
            </div>
          )}

          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-2xl font-bold tracking-tight text-[#0D2B1E]">
                  Ringkasan Platform
                </h1>
                <div className="no-print flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      exportToCsv(
                        'laporan-distribusi-admin.csv',
                        ['Kode', 'Pemilik', 'Produk', 'Jarak (km)', 'Durasi (mnt)', 'Risiko', 'Status', 'Tanggal'],
                        distributions.map((d) => [
                          d.shipmentCode,
                          d.ownerName ?? '',
                          d.productName,
                          d.recommendation.distanceKm,
                          d.recommendation.estimatedDurationMinutes,
                          d.recommendation.qualityRiskLevel,
                          d.status,
                          formatDateTime(d.createdAt),
                        ]),
                      )
                    }
                    className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Ekspor Laporan CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Cetak PDF
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">Total Pengguna</p>
                  <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
                    {overview?.stats.totalUsers ?? 0}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 tabular-nums">
                    Aktif: {overview?.stats.activeUsers ?? 0} · Premium: {overview?.stats.premiumUsers ?? 0}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">Total Distribusi</p>
                  <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
                    {overview?.stats.totalDistributions ?? 0}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 tabular-nums">
                    Total produk: {overview?.stats.totalProducts ?? 0} batch
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">Pendapatan Terverifikasi</p>
                  <p className="text-2xl font-bold text-[#134E36] tabular-nums mt-1">
                    {formatRupiah(overview?.stats.totalRevenue ?? 0)}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 tabular-nums">
                    Transaksi pending: {overview?.stats.pendingPayments ?? 0}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">Total Transaksi</p>
                  <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
                    {overview?.stats.totalTransactions ?? 0}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-slate-200 rounded-xl p-6">
                  <h2 className="text-base font-bold text-slate-900 mb-4">Distribusi Pengguna per Paket</h2>
                  <div className="h-60">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={overview?.planDistribution ?? []}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Bar dataKey="count" name="Jumlah Akun" fill="#134E36" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-6">
                  <h2 className="text-base font-bold text-slate-900 mb-3">Aktivitas Terbaru</h2>
                  <div className="space-y-2.5 max-h-60 overflow-y-auto">
                    {(overview?.recentLogs ?? []).map((log) => (
                      <div key={log.id} className="pb-2.5 border-b border-slate-100 last:border-b-0 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-800">{log.userName}</span>
                          <span className="text-slate-400 font-mono">{formatDateTime(log.createdAt)}</span>
                        </div>
                        <p className="text-slate-600 mt-0.5">{log.details}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'users' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-2xl font-bold tracking-tight text-[#0D2B1E]">Manajemen Pengguna</h2>
                <input
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Cari nama atau email..."
                  className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm w-full sm:w-64"
                />
              </div>
              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Pengguna</th>
                      <th className="py-3 px-4 font-semibold">Role</th>
                      <th className="py-3 px-4 font-semibold">Paket</th>
                      <th className="py-3 px-4 font-semibold text-right">Kuota Bulan Ini</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredUsers.map((u) => (
                      <tr key={u.id}>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900">{u.fullName}</p>
                          <p className="text-xs text-slate-500">{u.email}</p>
                        </td>
                        <td className="py-3 px-4 capitalize text-xs font-medium">{u.role}</td>
                        <td className="py-3 px-4">
                          <select
                            value={u.planId}
                            onChange={(e) => void handleUserUpdate(u.id, { planId: Number(e.target.value) })}
                            className="text-xs border border-slate-300 rounded-md px-2 py-1 bg-white"
                          >
                            {plans.map((p) => (
                              <option key={p.id} value={p.id}>{p.name}</option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                          {u.shipmentsUsed}/{u.monthlyQuota === null ? '∞' : u.monthlyQuota}
                        </td>
                        <td className="py-3 px-4">
                          <select
                            value={u.status}
                            disabled={u.id === session.user.id}
                            onChange={(e) =>
                              void handleUserUpdate(u.id, { status: e.target.value as 'active' | 'suspended' })
                            }
                            className="text-xs border border-slate-300 rounded-md px-2 py-1 bg-white disabled:opacity-60"
                          >
                            <option value="active">Aktif</option>
                            <option value="suspended">Nonaktif</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'products' && (
            <div className="space-y-4">
              <h2 className="text-2xl font-bold tracking-tight text-[#0D2B1E]">Manajemen Produk</h2>
              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Pemilik</th>
                      <th className="py-3 px-4 font-semibold">Produk</th>
                      <th className="py-3 px-4 font-semibold text-right">Jumlah</th>
                      <th className="py-3 px-4 font-semibold">Kematangan</th>
                      <th className="py-3 px-4 font-semibold">Kondisi</th>
                      <th className="py-3 px-4 font-semibold text-right">Est. Segar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {products.length === 0 ? (
                      <tr><td colSpan={6} className="py-8 text-center text-slate-500">Belum ada produk terdaftar.</td></tr>
                    ) : products.map((p) => (
                      <tr key={p.id}>
                        <td className="py-3 px-4 text-xs text-slate-600">{p.ownerName}</td>
                        <td className="py-3 px-4 font-semibold text-slate-900">{p.name}</td>
                        <td className="py-3 px-4 text-right tabular-nums">{p.quantity} {p.unit}</td>
                        <td className="py-3 px-4">{p.ripenessLevel}</td>
                        <td className="py-3 px-4">{p.physicalCondition}</td>
                        <td className="py-3 px-4 text-right tabular-nums">{p.estimatedShelfLifeHours} jam</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'distributions' && (
            <div className="space-y-4">
              <h2 className="text-2xl font-bold tracking-tight text-[#0D2B1E]">Manajemen Distribusi</h2>
              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Kode</th>
                      <th className="py-3 px-4 font-semibold">Pemilik</th>
                      <th className="py-3 px-4 font-semibold">Produk</th>
                      <th className="py-3 px-4 font-semibold text-right">Jarak</th>
                      <th className="py-3 px-4 font-semibold">Risiko</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {distributions.length === 0 ? (
                      <tr><td colSpan={6} className="py-8 text-center text-slate-500">Belum ada distribusi.</td></tr>
                    ) : distributions.map((d) => (
                      <tr key={d.id}>
                        <td className="py-3 px-4 font-mono text-xs">{d.shipmentCode}</td>
                        <td className="py-3 px-4 text-xs text-slate-600">{d.ownerName}</td>
                        <td className="py-3 px-4 font-semibold text-slate-900">{d.productName}</td>
                        <td className="py-3 px-4 text-right tabular-nums">{d.recommendation.distanceKm.toFixed(1)} km</td>
                        <td className="py-3 px-4 text-xs font-semibold">{d.recommendation.qualityRiskLevel}</td>
                        <td className="py-3 px-4">
                          <select
                            value={d.status}
                            onChange={(e) => void handleDistStatus(d.id, e.target.value as DistributionStatus)}
                            className="text-xs border border-slate-300 rounded-md px-2 py-1 bg-white"
                          >
                            <option value="Direncanakan">Direncanakan</option>
                            <option value="Dalam Perjalanan">Dalam Perjalanan</option>
                            <option value="Terkirim">Terkirim</option>
                            <option value="Berisiko">Berisiko</option>
                            <option value="Dibatalkan">Dibatalkan</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'monitoring' && (
            <div className="space-y-4">
              <h2 className="text-2xl font-bold tracking-tight text-[#0D2B1E]">Monitoring Rute Aktif</h2>
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="h-[520px] w-full">
                  <GoogleMap
                    defaultCenter={{ lat: -6.5716, lng: 107.7587 }}
                    defaultZoom={8}
                    mapId="DEMO_MAP_ID"
                    gestureHandling="greedy"
                    internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                    className="w-full h-full"
                  >
                    {distributions.map((d) => (
                      <AdvancedMarker
                        key={d.id}
                        position={{ lat: d.origin.lat, lng: d.origin.lng }}
                        onClick={() => setActiveMarker(d)}
                        title={d.shipmentCode}
                      >
                        <Pin
                          background={d.recommendation.qualityRiskLevel === 'Tinggi' ? '#DC2626' : '#134E36'}
                          borderColor="#081C14"
                          glyphColor="#FFFFFF"
                        />
                      </AdvancedMarker>
                    ))}
                    {activeMarker && (
                      <InfoWindow
                        position={{ lat: activeMarker.origin.lat, lng: activeMarker.origin.lng }}
                        onCloseClick={() => setActiveMarker(null)}
                      >
                        <div className="text-xs text-slate-800 space-y-1 max-w-[220px]">
                          <p className="font-mono font-semibold">{activeMarker.shipmentCode}</p>
                          <p className="font-bold">{activeMarker.productName}</p>
                          <p>Status: {activeMarker.status}</p>
                          <p>Risiko: {activeMarker.recommendation.qualityRiskLevel}</p>
                          <p>Sisa segar: {activeMarker.recommendation.remainingFreshnessHours} jam</p>
                        </div>
                      </InfoWindow>
                    )}
                  </GoogleMap>
                </div>
              </div>
            </div>
          )}

          {tab === 'plans' && (
            <div className="space-y-4">
              <h2 className="text-2xl font-bold tracking-tight text-[#0D2B1E]">Manajemen Paket</h2>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {plans.map((p, idx) => (
                  <div key={p.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <input
                      value={p.name}
                      onChange={(e) => {
                        const copy = [...plans];
                        copy[idx] = { ...p, name: e.target.value };
                        setPlans(copy);
                      }}
                      className="w-full font-bold text-base border-b border-slate-200 pb-1 focus:outline-none"
                    />
                    <div>
                      <label className="text-xs text-slate-500 block">Harga Bulanan (Rp)</label>
                      <input
                        type="number"
                        min={0}
                        value={p.priceMonthly}
                        onChange={(e) => {
                          const copy = [...plans];
                          copy[idx] = { ...p, priceMonthly: Number(e.target.value) };
                          setPlans(copy);
                        }}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-sm tabular-nums mt-0.5"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-slate-500 block">Kuota Kirim/Bln (kosong = tanpa batas)</label>
                      <input
                        type="number"
                        min={1}
                        value={p.monthlyShipmentQuota ?? ''}
                        onChange={(e) => {
                          const copy = [...plans];
                          copy[idx] = {
                            ...p,
                            monthlyShipmentQuota: e.target.value ? Number(e.target.value) : null,
                          };
                          setPlans(copy);
                        }}
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-sm tabular-nums mt-0.5"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => void handlePlanSave(p)}
                      className="w-full py-2 rounded-lg bg-[#134E36] text-white text-xs font-semibold hover:bg-[#196446]"
                    >
                      Simpan Perubahan
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'payments' && (
            <div className="space-y-4">
              <h2 className="text-2xl font-bold tracking-tight text-[#0D2B1E]">
                Langganan & Verifikasi Pembayaran Manual
              </h2>
              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Invoice</th>
                      <th className="py-3 px-4 font-semibold">Pengguna</th>
                      <th className="py-3 px-4 font-semibold">Paket</th>
                      <th className="py-3 px-4 font-semibold text-right">Nominal</th>
                      <th className="py-3 px-4 font-semibold">Catatan</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payments.length === 0 ? (
                      <tr><td colSpan={6} className="py-8 text-center text-slate-500">Belum ada permintaan pembayaran.</td></tr>
                    ) : payments.map((pay) => (
                      <tr key={pay.id}>
                        <td className="py-3 px-4 font-mono text-xs">{pay.invoiceCode}</td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900">{pay.userName}</p>
                          <p className="text-xs text-slate-500">{pay.userEmail}</p>
                        </td>
                        <td className="py-3 px-4">{pay.planName}</td>
                        <td className="py-3 px-4 text-right tabular-nums">{formatRupiah(pay.amount)}</td>
                        <td className="py-3 px-4 text-xs text-slate-600">{pay.referenceNote || '-'}</td>
                        <td className="py-3 px-4">
                          <select
                            value={pay.status}
                            onChange={(e) =>
                              void handlePaymentStatus(
                                pay.id,
                                e.target.value as 'pending' | 'verified' | 'rejected',
                              )
                            }
                            className="text-xs border border-slate-300 rounded-md px-2 py-1 bg-white"
                          >
                            <option value="pending">Pending</option>
                            <option value="verified">Verified (Aktifkan)</option>
                            <option value="rejected">Rejected</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'settings' && settings && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <form
                onSubmit={handleSaveSettings}
                className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
              >
                <h2 className="text-lg font-bold text-slate-900">Pengaturan Website & Parameter Kesegaran</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Website</label>
                    <input
                      value={settings.siteName}
                      onChange={(e) => setSettings({ ...settings, siteName: e.target.value })}
                      className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Tagline</label>
                    <input
                      value={settings.tagline}
                      onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
                      className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Buffer Kesegaran Aman (jam)</label>
                    <input
                      type="number"
                      min={1}
                      value={settings.freshnessBufferHours}
                      onChange={(e) =>
                        setSettings({ ...settings, freshnessBufferHours: Number(e.target.value) })
                      }
                      className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Ambang Risiko Tinggi (jam)</label>
                    <input
                      type="number"
                      min={1}
                      value={settings.highRiskThresholdHours}
                      onChange={(e) =>
                        setSettings({ ...settings, highRiskThresholdHours: Number(e.target.value) })
                      }
                      className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Email Kontak</label>
                    <input
                      type="email"
                      value={settings.contactEmail}
                      onChange={(e) => setSettings({ ...settings, contactEmail: e.target.value })}
                      className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Telepon Kontak</label>
                    <input
                      value={settings.contactPhone}
                      onChange={(e) => setSettings({ ...settings, contactPhone: e.target.value })}
                      className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat Kantor</label>
                  <input
                    value={settings.contactAddress}
                    onChange={(e) => setSettings({ ...settings, contactAddress: e.target.value })}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-lg bg-[#134E36] text-white text-sm font-semibold hover:bg-[#196446]"
                >
                  Simpan Pengaturan
                </button>
              </form>

              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit">
                <h3 className="text-base font-bold text-slate-900">Integrasi Server</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Kunci API disimpan aman di environment server (bukan di database maupun browser).
                </p>
                <div className="space-y-2.5 text-sm pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Layanan AI (Gemini)</span>
                    <span className={integrations.geminiConfigured ? 'font-semibold text-[#134E36]' : 'font-semibold text-amber-700'}>
                      {integrations.geminiConfigured ? 'Tersambung' : 'Belum diatur'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Google Maps Platform</span>
                    <span className={integrations.mapsConfigured ? 'font-semibold text-[#134E36]' : 'font-semibold text-amber-700'}>
                      {integrations.mapsConfigured ? 'Tersambung' : 'Belum diatur'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
