import React, { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import { AdminAuthGate } from './components/auth/AdminAuthGate';
import { AdminPanel } from './components/admin/AdminPanel';
import { AuthModal, type AuthMode } from './components/auth/AuthModal';
import { PanelSso } from './components/auth/PanelSso';
import { EmbedPlayer } from './components/storefront/EmbedPlayer';
import { LandingView } from './components/landing/LandingView';
import { MerchantDashboard } from './components/dashboard/MerchantDashboard';
import { DEFAULT_PLATFORM_CONFIG, getPlatformConfig } from './services/adminService';
import {
  auth,
  bootstrapDedicatedAdmin,
  claimDedicatedAdminRole,
  isDedicatedAdminEmail,
  isProfileAdmin,
  registerWithEmail,
  signInWithEmail,
  signInWithGoogle,
  signOutMerchant,
  upsertUserProfile,
} from './services/firebase';
import type { PlatformConfig, UserProfile } from './types';

const isAdminRouteRequested = (): boolean => {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  const params = new URLSearchParams(window.location.search);
  return path === '/admin' || params.get('admin') === '1';
};

function App() {
  const embedStoreId =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('embed')
      : null;

  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [platformConfig, setPlatformConfig] = useState<PlatformConfig>(DEFAULT_PLATFORM_CONFIG);
  const [viewMode, setViewMode] = useState<'landing' | 'dashboard' | 'admin'>(() =>
    isAdminRouteRequested() ? 'admin' : 'landing'
  );
  const [authModalMode, setAuthModalMode] = useState<AuthMode | null>(null);

  const skipAuthListenerRef = useRef(false);

  useEffect(() => {
    if (embedStoreId) {
      setAuthReady(true);
      return;
    }

    void getPlatformConfig().then((cfg) => setPlatformConfig(cfg));

    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (skipAuthListenerRef.current) return;
      // Only the dedicated admin keeps the verification gate. Merchants pass
      // through unverified — the dashboard shows a dismissible verify banner,
      // and blocking on the firebaseapp.com action link locked them out.
      if (
        firebaseUser &&
        !firebaseUser.emailVerified &&
        isDedicatedAdminEmail(firebaseUser.email)
      ) {
        await signOutMerchant();
        setUser(null);
        setProfile(null);
        setAuthModalMode('login');
        setAuthReady(true);
        return;
      }
      setUser(firebaseUser);
      if (firebaseUser) {
        try {
          const p = isDedicatedAdminEmail(firebaseUser.email)
            ? await claimDedicatedAdminRole(firebaseUser)
            : await upsertUserProfile(firebaseUser);
          setProfile(p);
          setViewMode((prev) => {
            if (isDedicatedAdminEmail(firebaseUser.email) || p.role === 'admin') {
              return prev === 'dashboard' && !isDedicatedAdminEmail(firebaseUser.email)
                ? 'dashboard'
                : 'admin';
            }
            if (prev === 'admin' || isAdminRouteRequested()) return 'admin';
            return 'dashboard';
          });
        } catch (err) {
          console.error('Failed to load profile:', err);
          setProfile(null);
        }
      } else {
        setProfile(null);
        setViewMode((prev) => (prev === 'admin' || isAdminRouteRequested() ? 'admin' : 'landing'));
      }
      setAuthReady(true);
    });

    return () => unsub();
  }, [embedStoreId]);

  if (embedStoreId) {
    return <EmbedPlayer storeId={embedStoreId} />;
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center gap-2.5 text-slate-600 text-sm">
        <Loader2 className="animate-spin text-blue-700" size={20} />
        <span>جاري تهيئة المنصة...</span>
      </div>
    );
  }

  const userIsAdmin = isProfileAdmin(profile);

  const finalizeMerchantSignIn = async (signedUser: User, fallbackName?: string) => {
    const p = isDedicatedAdminEmail(signedUser.email)
      ? await claimDedicatedAdminRole(signedUser)
      : await upsertUserProfile(signedUser, fallbackName);
    setUser(signedUser);
    setProfile(p);
    setAuthModalMode(null);
    if (isDedicatedAdminEmail(signedUser.email)) {
      setViewMode('admin');
      if (typeof window !== 'undefined') window.history.replaceState({}, '', '/admin');
    } else {
      setViewMode('dashboard');
      if (typeof window !== 'undefined' && isAdminRouteRequested()) {
        window.history.replaceState({}, '', '/');
      }
    }
  };

  const handleGoogleSignIn = async () => {
    skipAuthListenerRef.current = true;
    try {
      const signedUser = await signInWithGoogle();
      await finalizeMerchantSignIn(signedUser);
    } finally {
      skipAuthListenerRef.current = false;
    }
  };

  const handleEmailSignIn = async (email: string, password: string) => {
    skipAuthListenerRef.current = true;
    try {
      const signedUser = await signInWithEmail(email, password);
      await finalizeMerchantSignIn(signedUser);
    } finally {
      skipAuthListenerRef.current = false;
    }
  };

  const handleEmailRegister = async (name: string, email: string, password: string) => {
    skipAuthListenerRef.current = true;
    try {
      const signedUser = await registerWithEmail(name, email, password);
      await finalizeMerchantSignIn(signedUser);
    } finally {
      skipAuthListenerRef.current = false;
    }
  };

  const handleAdminBootstrap = async (password: string) => {
    skipAuthListenerRef.current = true;
    try {
      const { user: adminUser, profile: adminProfile } = await bootstrapDedicatedAdmin(password);
      setUser(adminUser);
      setProfile(adminProfile);
      setAuthModalMode(null);
      setViewMode('admin');
      if (typeof window !== 'undefined') window.history.replaceState({}, '', '/admin');
    } finally {
      skipAuthListenerRef.current = false;
    }
  };

  const handleAdminLogin = async (email: string, password: string) => {
    skipAuthListenerRef.current = true;
    try {
      const signedUser = await signInWithEmail(email, password);
      const p = isDedicatedAdminEmail(signedUser.email)
        ? await claimDedicatedAdminRole(signedUser)
        : await upsertUserProfile(signedUser);

      if (p.role !== 'admin') {
        await signOutMerchant();
        setUser(null);
        setProfile(null);
        throw new Error('هذا الحساب لا يملك صلاحية الإدارة العامة.');
      }

      setUser(signedUser);
      setProfile(p);
      setAuthModalMode(null);
      setViewMode('admin');
      if (typeof window !== 'undefined') window.history.replaceState({}, '', '/admin');
    } finally {
      skipAuthListenerRef.current = false;
    }
  };

  const handleGoHome = () => {
    setViewMode('landing');
    setAuthModalMode(null);
    if (typeof window !== 'undefined' && isAdminRouteRequested()) {
      window.history.replaceState({}, '', '/');
    }
  };

  const handleOpenDashboard = () => {
    setViewMode('dashboard');
    if (typeof window !== 'undefined' && isAdminRouteRequested()) {
      window.history.replaceState({}, '', '/');
    }
  };

  const handleOpenAdmin = () => {
    setAuthModalMode(null);
    setViewMode('admin');
    if (typeof window !== 'undefined' && !isAdminRouteRequested()) {
      window.history.replaceState({}, '', '/admin');
    }
  };

  const handleSignOut = async () => {
    await signOutMerchant();
    setUser(null);
    setProfile(null);
    handleGoHome();
  };

  // Dedicated General Admin Route (/admin, /?admin=1, or 5 taps on logo)
  if (viewMode === 'admin') {
    if (!user || !profile || !userIsAdmin) {
      return (
        <AdminAuthGate
          platformName={platformConfig.platformName}
          currentMerchantEmail={user && !userIsAdmin ? profile?.email || user.email : null}
          onAdminLogin={handleAdminLogin}
          onAdminBootstrap={handleAdminBootstrap}
          onBack={user && !userIsAdmin ? handleOpenDashboard : handleGoHome}
        />
      );
    }

    return (
      <AdminPanel
        profile={profile}
        platformConfig={platformConfig}
        onPlatformConfigSaved={setPlatformConfig}
        onOpenMerchantDashboard={handleOpenDashboard}
        onGoHome={handleGoHome}
        onSignOut={handleSignOut}
      />
    );
  }

  if (viewMode === 'dashboard' && user && profile) {
    return (
      <MerchantDashboard
        profile={profile}
        isAdmin={userIsAdmin}
        emailVerified={user.emailVerified}
        platformName={platformConfig.platformName}
        onOpenAdminPanel={handleOpenAdmin}
        onGoHome={handleGoHome}
        onSignOut={handleSignOut}
      />
    );
  }

  // Panel (رَي) → Madar SSO landing: bypass the normal landing view entirely.
  const isPanelSso =
    typeof window !== 'undefined' &&
    /(\/auth\/sso|\/madar\/auth\/sso)$/.test(window.location.pathname.replace(/\/+$/, '').toLowerCase());
  if (isPanelSso) {
    return (
      <>
        <PanelSso user={user} authReady={authReady} onOpenAuth={(mode) => setAuthModalMode(mode)} />
        {authModalMode && !user && (
          <AuthModal
            variant="modal"
            initialMode={authModalMode}
            platformName={platformConfig?.platformName || 'مدار'}
            allowRegistrations={platformConfig?.allowRegistrations ?? true}
            onClose={() => setAuthModalMode(null)}
            onSecretAdminTrigger={() => {}}
            onEmailSignIn={handleEmailSignIn}
            onEmailRegister={handleEmailRegister}
            onGoogleSignIn={handleGoogleSignIn}
          />
        )}
      </>
    );
  }

  return (
    <>
      <LandingView
        user={user}
        isAdmin={userIsAdmin}
        authLoading={!authReady}
        platformConfig={platformConfig}
        onOpenAuth={(mode) => setAuthModalMode(mode)}
        onOpenDashboard={handleOpenDashboard}
        onOpenAdminPanel={handleOpenAdmin}
      />

      {authModalMode && !user && (
        <AuthModal
          variant="modal"
          initialMode={authModalMode}
          platformName={platformConfig.platformName}
          allowRegistrations={platformConfig.allowRegistrations}
          onClose={() => setAuthModalMode(null)}
          onSecretAdminTrigger={handleOpenAdmin}
          onEmailSignIn={handleEmailSignIn}
          onEmailRegister={handleEmailRegister}
          onGoogleSignIn={handleGoogleSignIn}
        />
      )}
    </>
  );
}

export default App;
