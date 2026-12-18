import { useEffect } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useSearchParams,
} from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth';
import { safeFromPath } from './lib/nav';
import { ThemeProvider } from './lib/theme';
import { ToastProvider } from './lib/toast';
import { AppShell } from './components/AppShell';
import { LogoMark } from './components/Logo';
import { AccountPage } from './pages/AccountPage';
import { AuditPage } from './pages/AuditPage';
import { GroupsPage } from './pages/GroupsPage';
import { LoginPage } from './pages/LoginPage';
import { OrganizationPage } from './pages/OrganizationPage';
import { OverviewPage } from './pages/OverviewPage';
import { ServicesPage } from './pages/ServicesPage';
import { SettingsPage } from './pages/SettingsPage';
import { UsersPage } from './pages/UsersPage';

/** Branded loading screen shown while the session is being probed. */
function BootSplash() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-bg">
      <div className="flex items-center gap-3">
        <LogoMark size={42} />
        <div>
          <p className="font-display text-[23px] font-bold leading-none tracking-[-0.04em] text-ink">Lumen</p>
          <p className="mt-1.5 text-[8.5px] font-semibold uppercase tracking-[0.26em] text-muted">LDAP Console</p>
        </div>
      </div>
      <div className="flex items-center gap-2 text-[12px] text-muted" role="status" aria-live="polite">
        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-line border-t-primary" aria-hidden="true" />
        正在校验会话…
      </div>
    </div>
  );
}

/** Resets window scroll when navigating between pages (not for query-only changes). */
function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function needsSelfService(user: ReturnType<typeof useAuth>['user']): boolean {
  return Boolean(user && (user.mustChangePassword || user.passwordExpired || !user.canAdmin));
}

function RequireAuth() {
  const { status, authed, user } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <BootSplash />;
  if (!authed) {
    const from = `${location.pathname}${location.search}`;
    const target = from && from !== '/' ? `/login?from=${encodeURIComponent(from)}` : '/login';
    return <Navigate to={target} replace />;
  }
  // Forced password change and self-service-only accounts live on /account.
  if (needsSelfService(user)) return <Navigate to="/account" replace />;
  return <AppShell />;
}

function LoginRoute() {
  const { status, authed, user } = useAuth();
  const [searchParams] = useSearchParams();
  if (status === 'loading') return <BootSplash />;
  if (authed) {
    if (needsSelfService(user)) return <Navigate to="/account" replace />;
    return <Navigate to={safeFromPath(searchParams.get('from'))} replace />;
  }
  return <LoginPage />;
}

export default function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <ScrollToTop />
            <Routes>
              <Route path="/login" element={<LoginRoute />} />
              <Route path="/account" element={<AccountPage />} />
              <Route element={<RequireAuth />}>
                <Route path="/" element={<OverviewPage />} />
                <Route path="/users" element={<UsersPage />} />
                <Route path="/groups" element={<GroupsPage />} />
                <Route path="/services" element={<ServicesPage />} />
                <Route path="/organization" element={<OrganizationPage />} />
                <Route path="/audit" element={<AuditPage />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Route>
              {/* Unknown routes fall back to the overview (or login when unauthenticated). */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}
