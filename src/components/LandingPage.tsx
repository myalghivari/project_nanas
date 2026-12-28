import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Check,
  Clock,
  Route,
  ShieldAlert,
  ThermometerSnowflake,
  TrendingUp,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { formatRupiah } from '../lib/format.ts';
import type { SubscriptionPlan } from '../types.ts';
import { ImageWithFallback } from './ImageWithFallback.tsx';

interface LandingPageProps {
  onOpenAuth: (mode: 'login' | 'register') => void;
}

const FEATURES = [
  {
    number: '01',
    title: 'Route Optimization',
    desc: 'Hitung jalur distribusi tercepat melalui Google Routes API dengan mempertimbangkan jarak, waktu tempuh, dan batas kesegaran buah.',
    icon: Route,
  },
  {
    number: '02',
    title: 'Freshness Prediction',
    desc: 'Estimasi sisa masa kesegaran nanas saat tiba di gudang atau ritel berdasarkan usia pascapanen dan suhu perjalanan.',
    icon: Clock,
  },
  {
    number: '03',
    title: 'Ripeness Analysis',
    desc: 'Evaluasi tingkat kematangan dan kondisi fisik setiap batch panen agar pengiriman jarak jauh tidak memilih buah terlalu matang.',
    icon: ThermometerSnowflake,
  },
  {
    number: '04',
    title: 'Smart Delivery Priority',
    desc: 'Klasifikasi prioritas pengiriman otomatis (Rendah hingga Kritis) supaya batch rentan segera diberangkatkan terlebih dahulu.',
    icon: TrendingUp,
  },
  {
    number: '05',
    title: 'Quality Risk Prediction',
    desc: 'Identifikasi risiko penurunan mutu sebelum armada berangkat sehingga distributor dapat menyiapkan pendinginan atau rute alternatif.',
    icon: ShieldAlert,
  },
  {
    number: '06',
    title: 'Distribution Analytics',
    desc: 'Pantau volume distribusi, efisiensi jarak, ketepatan waktu, dan tren estimasi kesegaran dalam satu laporan terpadu.',
    icon: BarChart3,
  },
];

const WORKFLOW_STEPS = [
  { step: '01', title: 'Input data buah', desc: 'Catat jumlah, waktu panen, tingkat kematangan, kondisi fisik, dan suhu simpan.' },
  { step: '02', title: 'Tentukan lokasi', desc: 'Pilih kebun asal, titik singgah (opsional), dan gudang tujuan di peta Google Maps.' },
  { step: '03', title: 'Analisis AI', desc: 'Sistem menilai kecocokan waktu perjalanan terhadap perkiraan sisa masa kesegaran.' },
  { step: '04', title: 'Optimasi rute', desc: 'Bandingkan kandidat jalur cepat vs jalur terpendek untuk menekan risiko mutu.' },
  { step: '05', title: 'Rekomendasi siap', desc: 'Terima rute terpilih, prioritas pengiriman, dan langkah penanganan lapangan.' },
];

export function LandingPage({ onOpenAuth }: LandingPageProps) {
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [contact, setContact] = useState({
    contactEmail: 'halo@rantaisegar.id',
    contactPhone: '+62 812-3456-7890',
    contactAddress: 'Jl. Agribisnis Nusantara No. 18, Subang, Jawa Barat',
  });

  useEffect(() => {
    apiRequest<{ plans: SubscriptionPlan[] }>('/api/public/plans')
      .then((res) => setPlans(res.plans))
      .catch(() => {});
    apiRequest<{ contactEmail: string; contactPhone: string; contactAddress: string }>(
      '/api/public/settings',
    )
      .then((res) => setContact(res))
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-[#F6F8F6] text-slate-900">
      {/* Top Bar Contract: [Brand] — [4 nav links] — [1 primary action] */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#beranda"
            className="text-lg font-bold tracking-tight text-[#0D2B1E] whitespace-nowrap shrink-0"
          >
            RantaiSegar AI
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#beranda" className="hover:text-[#134E36] transition-colors whitespace-nowrap shrink-0">
              Beranda
            </a>
            <a href="#fitur" className="hover:text-[#134E36] transition-colors whitespace-nowrap shrink-0">
              Fitur
            </a>
            <a href="#harga" className="hover:text-[#134E36] transition-colors whitespace-nowrap shrink-0">
              Harga
            </a>
            <a href="#tentang" className="hover:text-[#134E36] transition-colors whitespace-nowrap shrink-0">
              Tentang Kami
            </a>
          </nav>

          <button
            type="button"
            onClick={() => onOpenAuth('login')}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#134E36] rounded-lg hover:bg-[#196446] transition-colors whitespace-nowrap shrink-0"
          >
            Masuk / Daftar
          </button>
        </div>
      </header>

      {/* Hero Section */}
      <section id="beranda" className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-semibold text-[#1F7A52] tracking-wide mb-3">
              Smart Route, Fresh Produce · Fokus Komoditas Nanas
            </p>
            <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-[#0D2B1E] leading-[1.12] [text-wrap:balance]">
              Distribusi Cerdas, Kesegaran Terjaga.
            </h1>
            <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
              Optimalkan distribusi buah dan sayuran dengan teknologi AI yang mempertimbangkan rute,
              kondisi, tingkat kematangan, dan estimasi masa kesegaran produk.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="px-6 py-3 rounded-lg bg-[#134E36] text-white text-sm font-semibold hover:bg-[#196446] transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                Mulai Sekarang
                <ArrowRight className="w-4 h-4" />
              </button>
              <a
                href="#fitur"
                className="px-6 py-3 rounded-lg border border-slate-300 text-slate-800 text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                Lihat Fitur
              </a>
            </div>
            <div className="mt-8 pt-6 border-t border-slate-200 flex flex-wrap gap-x-8 gap-y-2 text-sm text-slate-600">
              <span>Google Routes API</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span>Estimasi AI Berbasis Kondisi</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span>Paket Free Rp0/bulan</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[320px] rounded-xl overflow-hidden border border-slate-200 bg-[#0D2B1E]">
              <ImageWithFallback
                src="/src/assets/images/hero_pineapple_logistics_1798468716401.jpg"
                alt="Perkebunan nanas modern dan truk logistik berpendingin RantaiSegar AI"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#081C14]/85 via-[#081C14]/40 to-transparent p-6 text-white">
                <p className="text-xs font-medium text-[#F5C557]">Optimasi Rute Berbasis Kesegaran</p>
                <p className="text-sm font-semibold mt-1">
                  Membandingkan durasi rute Google Maps dengan sisa umur simpan setiap batch nanas.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* About Section */}
      <section id="tentang" className="max-w-7xl mx-auto px-6 py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-5">
            <div className="rounded-xl overflow-hidden border border-slate-200 aspect-[4/3]">
              <ImageWithFallback
                src="/src/assets/images/pineapple_ripeness_grades_1798468714038.jpg"
                alt="Tahapan tingkat kematangan buah nanas dari hijau matang hingga kuning keemasan"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
          <div className="lg:col-span-7">
            <h2 className="text-3xl font-bold tracking-tight text-[#0D2B1E] [text-wrap:balance]">
              Bukan sekadar mencari jarak terpendek, melainkan menjaga kualitas tiba di tujuan.
            </h2>
            <p className="mt-4 text-base text-slate-600 leading-relaxed">
              Dalam distribusi nanas dan hasil hortikultura tropis, perbedaan dua jam perjalanan atau
              suhu ruang penyimpanan dapat menurunkan nilai jual secara signifikan. RantaiSegar AI
              membantu petani, pemasok, dan distributor memilih jalur yang paling sesuai antara
              waktu tempuh nyata dan estimasi masa kesegaran produk.
            </p>
            <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-6 border-t border-slate-200 pt-6">
              <div>
                <p className="text-2xl font-bold text-[#134E36] tabular-nums">5 Langkah</p>
                <p className="text-sm text-slate-600 mt-1">Alur perencanaan rute hingga laporan analitik</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-[#134E36] tabular-nums">Multi-Stop</p>
                <p className="text-sm text-slate-600 mt-1">Dukungan beberapa tujuan pada paket Premium</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-[#134E36] tabular-nums">RBAC</p>
                <p className="text-sm text-slate-600 mt-1">Akses terpisah Customer dan Administrator</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features Asymmetric Grid */}
      <section id="fitur" className="bg-white border-y border-slate-200 py-20">
        <div className="max-w-7xl mx-auto px-6">
          <div className="max-w-2xl mb-12">
            <h2 className="text-3xl font-bold tracking-tight text-[#0D2B1E]">Fitur Unggulan</h2>
            <p className="mt-3 text-base text-slate-600">
              Enam modul inti yang dirancang untuk menekan risiko kerusakan pascapanen sejak dari kebun.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.number}
                  className="p-6 rounded-xl border border-slate-200 bg-[#F6F8F6]/60 hover:bg-white transition-colors"
                >
                  <div className="flex items-center justify-between mb-4">
                    <span className="font-mono text-xs font-semibold text-[#1F7A52] tabular-nums">
                      {feat.number}
                    </span>
                    <Icon className="w-5 h-5 text-[#134E36]" />
                  </div>
                  <h3 className="text-lg font-semibold text-slate-900">{feat.title}</h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">{feat.desc}</p>
                </div>
              );
            })}
          </div>

          <div className="mt-10 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-xl overflow-hidden border border-slate-200 aspect-[16/9] relative">
              <ImageWithFallback
                src="/src/assets/images/fresh_harvest_crate_1798468713866.jpg"
                alt="Pengemasan panen nanas segar dalam peti berventilasi"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#081C14]/85 via-[#081C14]/35 to-transparent p-5 text-white">
                <p className="text-sm font-semibold">Pencatatan Batch Pascapanen Terstruktur</p>
                <p className="text-xs text-white/80 mt-0.5">Riwayat kematangan, suhu simpan, dan estimasi umur simpan.</p>
              </div>
            </div>
            <div className="rounded-xl overflow-hidden border border-slate-200 aspect-[16/9] relative">
              <ImageWithFallback
                src="/src/assets/images/cold_chain_warehouse_1798468717186.jpg"
                alt="Pusat distribusi rantai dingin buah nanas"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#081C14]/85 via-[#081C14]/35 to-transparent p-5 text-white">
                <p className="text-sm font-semibold">Monitoring Rute Terpusat untuk Tim Operasional</p>
                <p className="text-xs text-white/80 mt-0.5">Awasi status seluruh pengiriman dari gudang pusat.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="max-w-7xl mx-auto px-6 py-20">
        <div className="max-w-2xl mb-12">
          <h2 className="text-3xl font-bold tracking-tight text-[#0D2B1E]">Cara Kerja</h2>
          <p className="mt-3 text-base text-slate-600">
            Lima tahap terukur dari pencatatan panen hingga eksekusi rute pengiriman.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-6">
          {WORKFLOW_STEPS.map((s) => (
            <div key={s.step} className="pt-4 border-t border-slate-300">
              <span className="font-mono text-sm font-semibold text-[#D99B16] tabular-nums">{s.step}.</span>
              <h3 className="mt-2 text-base font-semibold text-slate-900">{s.title}</h3>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Pricing Plans */}
      <section id="harga" className="bg-white border-y border-slate-200 py-20">
        <div className="max-w-7xl mx-auto px-6">
          <div className="max-w-2xl mb-12">
            <h2 className="text-3xl font-bold tracking-tight text-[#0D2B1E]">Paket Berlangganan</h2>
            <p className="mt-3 text-base text-slate-600">
              Mulai gratis dan tingkatkan kapasitas optimasi sesuai skala distribusi Anda. Pemeriksaan kuota dan hak akses dilakukan langsung di server.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            {plans.map((plan) => {
              const highlighted = plan.slug === 'business';
              return (
                <div
                  key={plan.id}
                  className={`rounded-xl p-7 flex flex-col border ${
                    highlighted
                      ? 'border-[#134E36] bg-[#0D2B1E] text-white'
                      : 'border-slate-200 bg-[#F6F8F6]/60 text-slate-900'
                  }`}
                >
                  <div>
                    <h3 className="text-lg font-bold">{plan.name}</h3>
                    <p className={`text-sm mt-1.5 ${highlighted ? 'text-white/75' : 'text-slate-600'}`}>
                      {plan.description}
                    </p>
                    <div className="mt-6 flex items-baseline gap-1">
                      <span className="text-3xl font-bold tabular-nums">
                        {formatRupiah(plan.priceMonthly)}
                      </span>
                      <span className={`text-sm ${highlighted ? 'text-white/70' : 'text-slate-500'}`}>
                        /bulan
                      </span>
                    </div>
                  </div>

                  <ul className="mt-6 space-y-3 text-sm flex-1">
                    <li className="flex items-start gap-2.5">
                      <Check className={`w-4 h-4 shrink-0 mt-0.5 ${highlighted ? 'text-[#F5C557]' : 'text-[#1F7A52]'}`} />
                      <span>
                        {plan.monthlyShipmentQuota === null
                          ? 'Pengiriman tanpa batas per bulan'
                          : `Maksimal ${plan.monthlyShipmentQuota} pengiriman/bulan`}
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Check className={`w-4 h-4 shrink-0 mt-0.5 ${highlighted ? 'text-[#F5C557]' : 'text-[#1F7A52]'}`} />
                      <span>Riwayat distribusi {plan.historyRetentionDays} hari</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Check className={`w-4 h-4 shrink-0 mt-0.5 ${highlighted ? 'text-[#F5C557]' : 'text-[#1F7A52]'}`} />
                      <span>
                        {plan.allowsMultiStop ? 'Optimasi banyak tujuan (multi-stop)' : 'Optimasi rute dasar (1 tujuan)'}
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Check className={`w-4 h-4 shrink-0 mt-0.5 ${highlighted ? 'text-[#F5C557]' : 'text-[#1F7A52]'}`} />
                      <span>
                        {plan.allowsAdvancedAi
                          ? 'Freshness & Quality Risk AI lanjutan'
                          : 'Estimasi kesegaran dasar'}
                      </span>
                    </li>
                    {plan.allowsExport && (
                      <li className="flex items-start gap-2.5">
                        <Check className={`w-4 h-4 shrink-0 mt-0.5 ${highlighted ? 'text-[#F5C557]' : 'text-[#1F7A52]'}`} />
                        <span>Ekspor laporan CSV/Excel & Cetak PDF</span>
                      </li>
                    )}
                    {plan.allowsMultiUser && (
                      <li className="flex items-start gap-2.5">
                        <Check className={`w-4 h-4 shrink-0 mt-0.5 ${highlighted ? 'text-[#F5C557]' : 'text-[#1F7A52]'}`} />
                        <span>Multi-user, multi-gudang & dukungan prioritas</span>
                      </li>
                    )}
                  </ul>

                  <button
                    type="button"
                    onClick={() => onOpenAuth('register')}
                    className={`mt-8 w-full py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors ${
                      highlighted
                        ? 'bg-[#D99B16] text-[#081C14] hover:bg-[#E5AA28]'
                        : 'bg-[#134E36] text-white hover:bg-[#196446]'
                    }`}
                  >
                    Pilih Paket {plan.name}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#0D2B1E] text-white/80">
        <div className="max-w-7xl mx-auto px-6 py-14 grid grid-cols-1 md:grid-cols-3 gap-10">
          <div>
            <p className="text-lg font-bold text-white tracking-tight">RantaiSegar AI</p>
            <p className="text-sm text-[#F5C557] mt-1">Smart Route, Fresh Produce</p>
            <p className="text-sm text-white/70 mt-3 leading-relaxed">
              Platform optimasi distribusi buah dan sayuran berbasis AI. Hasil estimasi kesegaran bersifat rekomendasi operasional, bukan jaminan absolut.
            </p>
          </div>
          <div>
            <p className="text-sm font-semibold text-white mb-3">Navigasi</p>
            <div className="flex flex-col gap-2 text-sm">
              <a href="#beranda" className="hover:text-white transition-colors w-fit">Beranda</a>
              <a href="#fitur" className="hover:text-white transition-colors w-fit">Fitur Unggulan</a>
              <a href="#harga" className="hover:text-white transition-colors w-fit">Harga Paket</a>
              <a href="#tentang" className="hover:text-white transition-colors w-fit">Tentang Kami</a>
            </div>
          </div>
          <div>
            <p className="text-sm font-semibold text-white mb-3">Kontak</p>
            <div className="space-y-1.5 text-sm text-white/75">
              <p>{contact.contactEmail}</p>
              <p className="tabular-nums">{contact.contactPhone}</p>
              <p>{contact.contactAddress}</p>
            </div>
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="max-w-7xl mx-auto px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-white/60">
            <span>© {new Date().getFullYear()} RantaiSegar AI. Seluruh hak cipta dilindungi.</span>
            <span>Skema MySQL referensi tersedia di database/rantai_segar_ai.sql</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
