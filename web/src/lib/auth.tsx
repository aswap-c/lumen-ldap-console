import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, ApiError, setCsrfToken, UNAUTHORIZED_EVENT } from './api';
import type {
  LoginData,
  LoginRequest,
  ServerInfo,
  SessionData,
  SessionDefaults,
  SessionPasswordRequest,
  SessionUser,
  UserLoginRequest,
} from './types';

interface AuthContextValue {
  status: 'loading' | 'ready';
  authed: boolean;
  user: SessionUser | null;
  server: ServerInfo | null;
  /** Prefill values for the manual-connection login form (never contains secrets). */
  defaults: SessionDefaults | null;
  /** Logs in to the default connection or a manually supplied one; resolves to the session server. */
  login: (input: LoginRequest) => Promise<ServerInfo>;
  /** Self-service sign-in with username (uid or full DN) + password; limited session for non-admins. */
  loginUser: (input: UserLoginRequest) => Promise<SessionUser>;
  /** Change the signed-in account's own password (allowed while a forced change is pending). */
  changePassword: (input: SessionPasswordRequest) => Promise<SessionUser>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function clearLocalAuth(
  setAuthed: (v: boolean) => void,
  setUser: (u: SessionUser | null) => void,
): void {
  setCsrfToken(null);
  setAuthed(false);
  setUser(null);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<'loading' | 'ready'>('loading');
  const [authed, setAuthed] = useState(false);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [server, setServer] = useState<ServerInfo | null>(null);
  const [defaults, setDefaults] = useState<SessionDefaults | null>(null);

  const applySession = useCallback((data: SessionData | null) => {
    const isAuthed = Boolean(data?.authenticated && data.user);
    setAuthed(isAuthed);
    setUser(isAuthed ? (data?.user ?? null) : null);
    setServer(data?.server ?? null);
    setCsrfToken(isAuthed ? (data?.csrfToken ?? null) : null);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const data = await api.get<SessionData>('/auth/session', { skipAuthEvent: true });
        if (!alive) return;
        applySession(data);
        setDefaults(data.defaults ?? null);
      } catch {
        if (!alive) return;
        clearLocalAuth(setAuthed, setUser);
        setServer(null);
        setDefaults(null);
      } finally {
        if (alive) setStatus('ready');
      }
    })();
    return () => {
      alive = false;
    };
  }, [applySession]);

  useEffect(() => {
    const onUnauthorized = () => {
      clearLocalAuth(setAuthed, setUser);
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  const login = useCallback(
    async (input: LoginRequest): Promise<ServerInfo> => {
      const data = await api.post<LoginData>('/auth/login', input, { skipAuthEvent: true });
      if (!data.server) {
        throw new ApiError(502, 'BAD_RESPONSE', '登录成功但未返回连接信息，请重试。');
      }
      applySession({
        authenticated: Boolean(data.authenticated),
        user: data.user,
        csrfToken: data.csrfToken,
        server: data.server,
      });
      return data.server;
    },
    [applySession],
  );

  const loginUser = useCallback(
    async (input: UserLoginRequest): Promise<SessionUser> => {
      const data = await api.post<LoginData>('/auth/user-login', input, { skipAuthEvent: true });
      if (!data.server) {
        throw new ApiError(502, 'BAD_RESPONSE', '登录成功但未返回连接信息，请重试。');
      }
      applySession({
        authenticated: Boolean(data.authenticated),
        user: data.user,
        csrfToken: data.csrfToken,
        server: data.server,
      });
      return data.user;
    },
    [applySession],
  );

  const changePassword = useCallback(
    async (input: SessionPasswordRequest): Promise<SessionUser> => {
      const data = await api.post<LoginData>('/auth/change-password', input, { skipAuthEvent: true });
      applySession({
        authenticated: Boolean(data.authenticated),
        user: data.user,
        csrfToken: data.csrfToken,
        server: data.server,
      });
      return data.user;
    },
    [applySession],
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout', undefined, { skipAuthEvent: true });
    } catch {
      /* Even if the request fails, clear local state — the cookie may already be gone. */
    }
    clearLocalAuth(setAuthed, setUser);
    // Refresh the anonymous session so the login page always sees the default
    // connection's prefill (`defaults`) rather than the previous session's target.
    try {
      const data = await api.get<SessionData>('/auth/session', { skipAuthEvent: true });
      setServer(data.server ?? null);
      setDefaults(data.defaults ?? null);
    } catch {
      /* keep the previous defaults; the login form still works with saved connections */
    }
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const data = await api.get<SessionData>('/auth/session', { skipAuthEvent: true });
      applySession(data);
      if (data.defaults) setDefaults(data.defaults);
    } catch {
      /* keep current state */
    }
  }, [applySession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      authed,
      user,
      server,
      defaults,
      login,
      loginUser,
      changePassword,
      logout,
      refreshSession,
    }),
    [status, authed, user, server, defaults, login, loginUser, changePassword, logout, refreshSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
