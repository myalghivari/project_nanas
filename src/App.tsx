import { useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { X } from 'lucide-react';
import { apiRequest, setAuthToken } from './lib/api.ts';
import type { AuthSessionPayload } from './types.ts';
import { LandingPage } from './components/LandingPage.tsx';
import { AuthView } from './components/AuthView.tsx';
import { CustomerDashboard } from './components/CustomerDashboard.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';

export default function App() {
  const [session, setSession] = useState<AuthSessionPayload | null>(null);
  const [authView, setAuthView] = useState<'login' | 'register' | null>(null);
  const [quotaBanner, setQuotaBanner] = useState(false);

  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

  useEffect(() => {
    const onQuotaExceeded = () => setQuotaBanner(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const handleAuthSuccess = (nextSession: AuthSessionPayload) => {
    setAuthToken(nextSession.token);
    setSession(nextSession);
    setAuthView(null);
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session regardless
    }
    setAuthToken(null);
    setSession(null);
    setAuthView(null);
  };

  const content = session ? (
    session.user.role === 'admin' ? (
      <AdminDashboard session={session} onLogout={() => void handleLogout()} />
    ) : (
      <CustomerDashboard
        session={session}
        onSessionUpdate={setSession}
        onLogout={() => void handleLogout()}
      />
    )
  ) : authView ? (
    <AuthView
      initialMode={authView}
      onSuccess={handleAuthSuccess}
      onBack={() => setAuthView(null)}
    />
  ) : (
    <LandingPage onOpenAuth={(mode) => setAuthView(mode)} />
  );

  return (
    <APIProvider apiKey={mapsApiKey} language="id" region="ID">
      {quotaBanner && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm flex items-center justify-center gap-4">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
          <button
            type="button"
            onClick={() => setQuotaBanner(false)}
            className="text-amber-900 hover:text-amber-700 shrink-0"
            aria-label="Tutup pemberitahuan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {content}
    </APIProvider>
  );
}
