import 'dotenv/config';
import path from 'node:path';

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

function hostAllowlist(raw: string | undefined): string[] | null {
  if (!raw) return null;
  const list = raw
    .split(',')
    .map((item) => item.trim().toLowerCase().replace(/^\[|\]$/g, ''))
    .filter(Boolean);
  if (list.length === 0 || list.includes('*')) return null;
  return list;
}

const baseDn = (process.env.LDAP_BASE_DN || '').trim();

/**
 * Default connection shown on the login page and used when the login request
 * omits `connection` (backward-compatible scripts). The console itself can
 * connect to any LDAP target submitted at login time.
 */
export const config = {
  appName: 'Lumen',
  appVersion: '1.2.4',
  port: envInt('PORT', 18080),
  host: process.env.HOST || '0.0.0.0',

  // No LDAP connection information is baked into the application. Every field
  // below is optional: when unset, the login page starts blank and the operator
  // enters a target manually (or the deployment supplies env values).
  defaultConnection: {
    name: (process.env.LDAP_CONNECTION_NAME || process.env.LDAP_ORGANIZATION || '').trim(),
    url: (process.env.LDAP_URL || '').trim(),
    baseDn,
    adminDn: (process.env.LDAP_ADMIN_DN || (baseDn ? `cn=admin,${baseDn}` : '')).trim(),
    usersBaseDn: (process.env.LDAP_USERS_BASE_DN || (baseDn ? `ou=users,${baseDn}` : '')).trim(),
    groupsBaseDn: (process.env.LDAP_GROUPS_BASE_DN || (baseDn ? `ou=groups,${baseDn}` : '')).trim(),
    servicesBaseDn: (process.env.LDAP_SERVICES_BASE_DN || (baseDn ? `ou=services,${baseDn}` : '')).trim(),
    tlsCaPath: (process.env.LDAP_TLS_CA || '').trim(),
    organization: (process.env.LDAP_ORGANIZATION || '').trim(),
    product: (process.env.LDAP_PRODUCT || '').trim(),
    version: (process.env.LDAP_VERSION || '').trim(),
  },
  adminDisplayName: process.env.LDAP_ADMIN_NAME || '目录管理员',
  ldapAllowedHosts: hostAllowlist(process.env.LDAP_ALLOWED_HOSTS),
  ldapSkipWriteCheck: process.env.LDAP_SKIP_WRITE_CHECK === 'true',
  ldapTimeoutMs: envInt('LDAP_TIMEOUT_MS', 8000),

  // Delegated LDAP administration: members of this group (under the resolved
  // groups container) are granted write access by the directory ACL and are
  // recognised as console administrators at login. Set to empty to disable.
  ldapAdminGroup: (process.env.LDAP_ADMIN_GROUP ?? 'ldap-admins').trim(),

  // Limited service account used only for self-service user lookup and
  // password-policy metadata updates (never for directory administration).
  serviceDn: (process.env.LDAP_SERVICE_DN || '').trim(),
  servicePassword: process.env.LDAP_SERVICE_PASSWORD || '',

  // Password policy defaults (6 months / 8 chars minimum).
  passwordMaxAgeDays: Math.max(1, envInt('PASSWORD_MAX_AGE_DAYS', 180)),
  passwordMinLength: Math.max(8, envInt('PASSWORD_MIN_LENGTH', 8)),
  passwordSweepMinutes: Math.max(1, envInt('PASSWORD_SWEEP_MINUTES', 5)),

  sessionTtlMs: Math.max(1, envInt('SESSION_TTL_HOURS', 8)) * 60 * 60 * 1000,
  cookieName: 'lumen_sid',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  auditFile: path.resolve(process.env.AUDIT_FILE || path.resolve(process.cwd(), 'data/audit.jsonl')),
  auditMaxBytes: Math.max(64 * 1024, envInt('AUDIT_MAX_BYTES', 4 * 1024 * 1024)),
  webDist: path.resolve(process.env.WEB_DIST || path.resolve(process.cwd(), '../web/dist')),
  loginMaxAttempts: envInt('LOGIN_MAX_ATTEMPTS', 6),
  loginWindowMs: envInt('LOGIN_WINDOW_MINUTES', 10) * 60 * 1000,
};
