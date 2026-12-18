import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { config } from './config.js';
import { contextFromSession } from './connection.js';
import { runWithContext } from './context.js';
import { AppError } from './errors.js';
import type { ConnectionTarget, DiscoveredInfo, SessionData } from './types.js';

const sessions = new Map<string, SessionData>();

export interface SessionPolicy {
  canAdmin: boolean;
  mustChangePassword: boolean;
  passwordExpired: boolean;
  passwordExpiresAt: string | null;
}

function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('hex');
}

export function createSession(
  ip: string,
  dn: string,
  name: string,
  initials: string,
  password: string,
  target: ConnectionTarget,
  discovered: DiscoveredInfo,
  policy: SessionPolicy = {
    canAdmin: true,
    mustChangePassword: false,
    passwordExpired: false,
    passwordExpiresAt: null,
  },
): SessionData {
  const now = Date.now();
  const session: SessionData = {
    id: randomToken(32),
    dn,
    password,
    csrf: randomToken(24),
    name,
    initials,
    createdAt: now,
    lastSeen: now,
    ip,
    target,
    discovered,
    canAdmin: policy.canAdmin,
    mustChangePassword: policy.mustChangePassword,
    passwordExpired: policy.passwordExpired,
    passwordExpiresAt: policy.passwordExpiresAt,
  };
  sessions.set(session.id, session);
  return session;
}

export function getSessionFromRequest(req: Request): SessionData | null {
  const id = req.cookies?.[config.cookieName];
  if (!id || typeof id !== 'string') return null;
  const session = sessions.get(id);
  if (!session) return null;
  const now = Date.now();
  if (now - session.lastSeen > config.sessionTtlMs) {
    sessions.delete(id);
    return null;
  }
  session.lastSeen = now;
  return session;
}

export function destroySession(id: string): void {
  sessions.delete(id);
}

/** Invalidate every active session belonging to a user (after reset/revocation). */
export function destroySessionsForDn(dn: string, keepId?: string): number {
  const target = dn.trim().toLowerCase();
  let removed = 0;
  for (const [id, session] of sessions) {
    if (id === keepId) continue;
    if (session.dn.trim().toLowerCase() === target) {
      sessions.delete(id);
      removed += 1;
    }
  }
  return removed;
}

export function setSessionCookie(res: Response, session: SessionData): void {
  res.cookie(config.cookieName, session.id, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/',
    maxAge: config.sessionTtlMs,
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(config.cookieName, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/',
  });
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const session = getSessionFromRequest(req);
  if (!session) {
    next(new AppError(401, 'UNAUTHENTICATED', '登录状态已失效，请重新登录'));
    return;
  }
  req.session = session;
  // Downstream LDAP operations and audit records run against this session's target.
  runWithContext(contextFromSession(session), () => next());
}

export function requireCsrf(req: Request, _res: Response, next: NextFunction): void {
  const session = req.session;
  if (!session) {
    next(new AppError(401, 'UNAUTHENTICATED', '登录状态已失效，请重新登录'));
    return;
  }
  const provided = req.get('x-csrf-token') ?? '';
  const expected = session.csrf;
  if (
    provided.length !== expected.length ||
    !timingSafeEqual(Buffer.from(provided, 'utf8'), Buffer.from(expected, 'utf8'))
  ) {
    next(new AppError(403, 'FORBIDDEN', '请求校验失败，请刷新页面后重试'));
    return;
  }
  next();
}

export function sessionCount(): number {
  return sessions.size;
}

// ---------------------------------------------------------------------------
// Login throttling (per IP, in-memory)
// ---------------------------------------------------------------------------

interface AttemptRecord {
  failures: number[];
}

const attempts = new Map<string, AttemptRecord>();

export function assertLoginAllowed(ip: string): void {
  const now = Date.now();
  const record = attempts.get(ip);
  if (!record) return;
  record.failures = record.failures.filter((ts) => now - ts < config.loginWindowMs);
  if (record.failures.length >= config.loginMaxAttempts) {
    const oldest = record.failures[0] ?? now;
    const waitSeconds = Math.max(1, Math.ceil((config.loginWindowMs - (now - oldest)) / 1000));
    throw new AppError(429, 'RATE_LIMITED', `登录尝试过于频繁，请在 ${waitSeconds} 秒后重试`);
  }
  if (record.failures.length === 0) attempts.delete(ip);
}

export function recordLoginFailure(ip: string): void {
  const now = Date.now();
  const record = attempts.get(ip) ?? { failures: [] };
  record.failures = record.failures.filter((ts) => now - ts < config.loginWindowMs);
  record.failures.push(now);
  attempts.set(ip, record);
}

export function clearLoginFailures(ip: string): void {
  attempts.delete(ip);
}

const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [id, session] of sessions) {
    if (now - session.lastSeen > config.sessionTtlMs) sessions.delete(id);
  }
  for (const [ip, record] of attempts) {
    record.failures = record.failures.filter((ts) => now - ts < config.loginWindowMs);
    if (record.failures.length === 0) attempts.delete(ip);
  }
}, 5 * 60 * 1000);
cleanupTimer.unref?.();
