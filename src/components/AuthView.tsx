import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, KeyRound, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type { AuthSessionPayload } from '../types.ts';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset' | 'setup-admin';

interface AuthViewProps {
  initialMode?: 'login' | 'register';
  onSuccess: (session: AuthSessionPayload) => void;
  onBack: () => void;
}

export function AuthView({ initialMode = 'login', onSuccess, onBack }: AuthViewProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [adminClaimed, setAdminClaimed] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [demoResetCode, setDemoResetCode] = useState('');

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [phone, setPhone] = useState('');
  const [resetCode, setResetCode] = useState('');

  useEffect(() => {
    apiRequest<{ adminClaimed: boolean }>('/api/auth/status')
      .then((res) => setAdminClaimed(res.adminClaimed))
      .catch(() => {
        // Ignore status check error
      });
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const session = await apiRequest<AuthSessionPayload>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        onSuccess(session);
      } else if (mode === 'register') {
        const session = await apiRequest<AuthSessionPayload>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ fullName, email, password, companyName, phone }),
        });
        onSuccess(session);
      } else if (mode === 'setup-admin') {
        const session = await apiRequest<AuthSessionPayload>('/api/auth/setup-admin', {
          method: 'POST',
          body: JSON.stringify({ fullName, email, password, companyName }),
        });
        onSuccess(session);
      } else if (mode === 'forgot') {
        const res = await apiRequest<{ message: string; demoResetCode?: string }>(
          '/api/auth/forgot-password',
          { method: 'POST', body: JSON.stringify({ email }) },
        );
        setNotice(res.message);
        if (res.demoResetCode) {
          setDemoResetCode(res.demoResetCode);
          setResetCode(res.demoResetCode);
        }
        setMode('reset');
      } else if (mode === 'reset') {
        const res = await apiRequest<{ message: string }>('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ email, code: resetCode, newPassword: password }),
        });
        setNotice(res.message);
        setPassword('');
        setMode('login');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan. Silakan coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8F6] flex flex-col">
      <div className="border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-[#134E36] transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Kembali ke Beranda
          </button>
          <span className="text-lg font-bold tracking-tight text-[#0D2B1E] whitespace-nowrap shrink-0">
            RantaiSegar AI
          </span>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8">
          <div className="mb-6">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {mode === 'login' && 'Masuk ke Akun Anda'}
              {mode === 'register' && 'Daftar Akun Distributor'}
              {mode === 'forgot' && 'Pemulihan Password'}
              {mode === 'reset' && 'Atur Password Baru'}
              {mode === 'setup-admin' && 'Inisialisasi Administrator'}
            </h1>
            <p className="text-sm text-slate-600 mt-1.5">
              {mode === 'login' && 'Kelola data panen, optimasi rute, dan analitik kesegaran.'}
              {mode === 'register' && 'Mulai dengan paket Free (5 pengiriman/bulan) tanpa biaya.'}
              {mode === 'forgot' && 'Masukkan email terdaftar untuk membuat kode pemulihan 15 menit.'}
              {mode === 'reset' && 'Masukkan kode pemulihan dan password baru minimal 8 karakter.'}
              {mode === 'setup-admin' && 'Buat akun administrator utama pertama. Form ini otomatis terkunci setelah selesai.'}
            </p>
          </div>

          {!adminClaimed && mode !== 'setup-admin' && (
            <div className="mb-5 p-3.5 rounded-lg bg-[#FBF3DF] border border-[#D99B16]/30 text-sm text-slate-800 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#B07A0E] shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-slate-900">Administrator belum dikonfigurasi</p>
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setNotice('');
                    setMode('setup-admin');
                  }}
                  className="text-xs font-semibold text-[#134E36] underline mt-0.5 hover:text-[#1F7A52]"
                >
                  Siapkan akun Admin utama sekarang
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
              {error}
            </div>
          )}
          {notice && (
            <div className="mb-4 p-3 rounded-lg bg-[#E3F2EB] border border-[#1F7A52]/25 text-sm text-[#0D2B1E]">
              <p>{notice}</p>
              {demoResetCode && (
                <p className="mt-1 font-mono text-xs tabular-nums">
                  Kode pemulihan (Preview): <strong>{demoResetCode}</strong>
                </p>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {(mode === 'register' || mode === 'setup-admin') && (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Nama Lengkap</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Contoh: Budi Santoso"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#134E36]/20 focus:border-[#134E36]"
                />
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Alamat Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@perusahaan.id"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#134E36]/20 focus:border-[#134E36]"
              />
            </div>

            {mode === 'reset' && (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Kode Pemulihan</label>
                <input
                  type="text"
                  required
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value)}
                  placeholder="6 digit kode"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#134E36]/20 focus:border-[#134E36]"
                />
              </div>
            )}

            {mode !== 'forgot' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-sm font-medium text-slate-700">
                    {mode === 'reset' ? 'Password Baru' : 'Password'}
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setError('');
                        setNotice('');
                        setMode('forgot');
                      }}
                      className="text-xs font-medium text-[#134E36] hover:underline"
                    >
                      Lupa password?
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  required
                  minLength={mode === 'login' ? 1 : 8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'login' ? 'Masukkan password' : 'Minimal 8 karakter'}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#134E36]/20 focus:border-[#134E36]"
                />
              </div>
            )}

            {(mode === 'register' || mode === 'setup-admin') && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Usaha / Kebun</label>
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="CV Agro Subang"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#134E36]/20 focus:border-[#134E36]"
                  />
                </div>
                {mode === 'register' && (
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">No. Telepon</label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="0812..."
                      className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#134E36]/20 focus:border-[#134E36]"
                    />
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-10 rounded-lg bg-[#134E36] text-white text-sm font-semibold hover:bg-[#196446] transition-colors disabled:opacity-60 inline-flex items-center justify-center gap-2"
            >
              {mode === 'reset' && <KeyRound className="w-4 h-4" />}
              {loading
                ? 'Memproses...'
                : mode === 'login'
                  ? 'Masuk'
                  : mode === 'register'
                    ? 'Daftar Sekarang'
                    : mode === 'setup-admin'
                      ? 'Aktifkan Akun Admin'
                      : mode === 'forgot'
                        ? 'Kirim Kode Pemulihan'
                        : 'Simpan Password Baru'}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-200 text-center text-sm text-slate-600">
            {mode === 'login' && (
              <>
                Belum memiliki akun?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setNotice('');
                    setMode('register');
                  }}
                  className="font-semibold text-[#134E36] hover:underline"
                >
                  Daftar Sekarang
                </button>
              </>
            )}
            {(mode === 'register' || mode === 'forgot' || mode === 'reset' || mode === 'setup-admin') && (
              <>
                Sudah memiliki akun?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setNotice('');
                    setMode('login');
                  }}
                  className="font-semibold text-[#134E36] hover:underline"
                >
                  Masuk ke Akun
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
