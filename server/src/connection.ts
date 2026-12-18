import { existsSync, readFileSync } from 'node:fs';
import { config } from './config.js';
import { AppError, badRequest } from './errors.js';
import type {
  ConnectionDefaults,
  ConnectionInput,
  ConnectionTarget,
  DiscoveredInfo,
  RequestContext,
  ServerInfo,
  SessionData,
} from './types.js';

export interface ParsedLdapUrl {
  url: string;
  host: string;
  port: number;
  tls: boolean;
}

const SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//;

function defaultConnectionHost(): string {
  try {
    const raw = config.defaultConnection.url.trim();
    const withScheme = SCHEME_RE.test(raw) ? raw : `ldap://${raw}`;
    return new URL(withScheme).hostname.replace(/^\[|\]$/g, '').toLowerCase();
  } catch {
    return '';
  }
}

function hostAllowed(host: string): boolean {
  const list = config.ldapAllowedHosts;
  if (!list) return true;
  const target = host.toLowerCase();
  // The configured default connection is always permitted, even when an
  // allowlist is used to restrict manually entered targets.
  if (target === defaultConnectionHost()) return true;
  return list.some((pattern) => {
    if (pattern.startsWith('*.')) {
      const suffix = pattern.slice(1);
      return target.endsWith(suffix) && target.length > suffix.length;
    }
    return target === pattern;
  });
}

/**
 * Parse and normalize an LDAP URL. Accepts ldap://, ldaps:// or a bare host[:port]
 * (normalized to ldap://). Rejects paths, queries and embedded credentials.
 */
export function parseLdapUrl(raw: unknown, options: { checkAllowlist?: boolean } = {}): ParsedLdapUrl {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw badRequest('请输入 LDAP 服务器地址，例如 ldap://ldap.example.com:389', 'INVALID_LDAP_URL');
  }
  const input = raw.trim();
  if (input.length > 512) throw badRequest('LDAP 服务器地址过长', 'INVALID_LDAP_URL');
  if (/[\u0000-\u001f\u007f]/.test(input)) {
    throw badRequest('LDAP 地址不能包含控制字符或换行', 'INVALID_LDAP_URL');
  }
  const candidate = SCHEME_RE.test(input) ? input : `ldap://${input}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw badRequest('LDAP 服务器地址格式不正确，应为 ldap://host:port 或 ldaps://host:port', 'INVALID_LDAP_URL');
  }
  if (parsed.protocol !== 'ldap:' && parsed.protocol !== 'ldaps:') {
    throw badRequest('仅支持 ldap:// 与 ldaps:// 协议', 'INVALID_LDAP_URL');
  }
  if (parsed.username || parsed.password) {
    throw badRequest('LDAP 地址中不能包含用户名或密码，请填写在管理员 DN 与密码字段中', 'INVALID_LDAP_URL');
  }
  if ((parsed.pathname && parsed.pathname !== '/') || parsed.search || parsed.hash) {
    throw badRequest('LDAP 地址中不能包含路径、查询参数或片段', 'INVALID_LDAP_URL');
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) throw badRequest('LDAP 地址缺少主机名', 'INVALID_LDAP_URL');
  if (options.checkAllowlist !== false && !hostAllowed(host)) {
    throw new AppError(
      403,
      'LDAP_HOST_NOT_ALLOWED',
      `目标主机 ${host} 不在允许连接的范围内，请联系管理员检查 LDAP_ALLOWED_HOSTS 配置`,
    );
  }
  const defaultPort = parsed.protocol === 'ldaps:' ? 636 : 389;
  const port = parsed.port ? Number(parsed.port) : defaultPort;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw badRequest('LDAP 端口必须在 1–65535 之间', 'INVALID_LDAP_URL');
  }
  const url = `${parsed.protocol}//${parsed.hostname}:${port}`;
  return { url, host, port, tls: parsed.protocol === 'ldaps:' };
}

export function normalizeTlsCaPem(raw: string | undefined | null): string {
  const pem = typeof raw === 'string' ? raw.trim() : '';
  if (!pem) return '';
  if (pem.includes('\0')) {
    throw badRequest('TLS CA 证书包含非法字符', 'INVALID_CA_CERT');
  }
  if (pem.length > 16384) {
    throw badRequest('TLS CA 证书内容过长（上限 16KB）', 'INVALID_CA_CERT');
  }
  if (!pem.includes('-----BEGIN CERTIFICATE-----') || !pem.includes('-----END CERTIFICATE-----')) {
    throw badRequest('TLS CA 证书需为 PEM 格式（-----BEGIN CERTIFICATE----- 开头）', 'INVALID_CA_CERT');
  }
  return pem;
}

function emptyTarget(): ConnectionTarget {
  return {
    name: '',
    url: '',
    baseDn: '',
    adminDn: '',
    usersBaseDn: '',
    groupsBaseDn: '',
    servicesBaseDn: '',
    baseDnLower: '',
    usersBaseDnLower: '',
    groupsBaseDnLower: '',
    servicesBaseDnLower: '',
    host: '',
    port: 389,
    tls: false,
    tlsCaPem: '',
    isDefault: false,
  };
}

let cachedDefaultTarget: ConnectionTarget | null = null;

/** Default LDAP target built from LDAP_* environment variables. */
export function buildDefaultTarget(): ConnectionTarget {
  if (cachedDefaultTarget) return cachedDefaultTarget;
  const d = config.defaultConnection;
  let parsed: ParsedLdapUrl | null = null;
  if (d.url) {
    try {
      parsed = parseLdapUrl(d.url, { checkAllowlist: false });
    } catch {
      parsed = null;
    }
  }
  let caPem = '';
  if (parsed?.tls && d.tlsCaPath && existsSync(d.tlsCaPath)) {
    try {
      caPem = readFileSync(d.tlsCaPath, 'utf8').trim();
    } catch {
      caPem = '';
    }
  }
  const baseDn = d.baseDn;
  const usersBaseDn = d.usersBaseDn || (baseDn ? `ou=users,${baseDn}` : '');
  const groupsBaseDn = d.groupsBaseDn || (baseDn ? `ou=groups,${baseDn}` : '');
  const servicesBaseDn = d.servicesBaseDn || (baseDn ? `ou=services,${baseDn}` : '');
  cachedDefaultTarget = {
    name: d.name || d.organization || parsed?.host || '',
    url: parsed?.url ?? '',
    baseDn,
    adminDn: d.adminDn || (baseDn ? `cn=admin,${baseDn}` : ''),
    usersBaseDn,
    groupsBaseDn,
    servicesBaseDn,
    baseDnLower: baseDn.toLowerCase(),
    usersBaseDnLower: usersBaseDn.toLowerCase(),
    groupsBaseDnLower: groupsBaseDn.toLowerCase(),
    servicesBaseDnLower: servicesBaseDn.toLowerCase(),
    host: parsed?.host ?? '',
    port: parsed?.port ?? 389,
    tls: parsed?.tls ?? false,
    tlsCaPem: caPem,
    isDefault: Boolean(parsed),
    autoProvision: true,
  };
  return cachedDefaultTarget;
}

export function defaultDiscovered(): DiscoveredInfo {
  const d = config.defaultConnection;
  return {
    organization: d.organization || d.name || '',
    product: d.product || '',
    version: d.version || '',
    protocol: 'LDAPv3',
  };
}

export function connectionLabel(target: Pick<ConnectionTarget, 'name' | 'url'>): string {
  const name = (target.name || '').trim();
  const url = (target.url || '').trim();
  if (name && url) return `${name} · ${url}`;
  return name || url || 'LDAP 目录';
}

export function getConnectionDefaults(): ConnectionDefaults {
  const t = buildDefaultTarget();
  return {
    name: t.name,
    url: t.url,
    baseDn: t.baseDn,
    adminDn: t.adminDn,
    usersBaseDn: t.usersBaseDn,
    groupsBaseDn: t.groupsBaseDn,
    servicesBaseDn: t.servicesBaseDn,
    autoProvision: true,
  };
}

export function buildServerInfo(target: ConnectionTarget, discovered: DiscoveredInfo): ServerInfo {
  const product = discovered.product || 'LDAP';
  return {
    connectionName: target.name || discovered.organization || target.host,
    baseDn: target.baseDn,
    organization: discovered.organization || target.name || target.host,
    adminDn: target.adminDn,
    usersBaseDn: target.usersBaseDn,
    groupsBaseDn: target.groupsBaseDn,
    servicesBaseDn: target.servicesBaseDn,
    host: target.host,
    port: target.port,
    ldapUrl: target.url,
    ldapsUrl: target.tls ? target.url : null,
    name: product,
    product,
    version: discovered.version || '',
    protocol: discovered.protocol || 'LDAPv3',
    tls: target.tls,
    tlsCaConfigured: Boolean(target.tlsCaPem),
    default: target.isDefault,
    ldapAdminGroup: config.ldapAdminGroup || null,
    passwordMaxAgeDays: config.passwordMaxAgeDays,
    passwordMinLength: config.passwordMinLength,
  };
}

export function defaultRequestContext(): RequestContext {
  const target = buildDefaultTarget();
  return {
    target,
    discovered: defaultDiscovered(),
    password: undefined,
    connectionLabel: connectionLabel(target),
  };
}

export function contextFromSession(session: SessionData): RequestContext {
  return {
    target: session.target,
    discovered: session.discovered,
    password: session.password,
    connectionLabel: connectionLabel(session.target),
    actorDn: session.dn,
    actorName: session.name,
  };
}

/**
 * Best-effort context built from the raw login connection input before the
 * target has been validated/discovered. Used for logging failures and for
 * placeholder values while `loginToDirectory` resolves the final target.
 */
export function initialLoginContext(connection: ConnectionInput | undefined, password: string): RequestContext {
  const baseTarget = buildDefaultTarget();
  if (connection === undefined) {
    return {
      target: { ...baseTarget },
      discovered: defaultDiscovered(),
      password,
      connectionLabel: connectionLabel(baseTarget),
    };
  }
  const rawUrl = (connection.url ?? '').trim() || baseTarget.url;
  let parsed: ParsedLdapUrl | null = null;
  try {
    parsed = parseLdapUrl(rawUrl, { checkAllowlist: false });
  } catch {
    parsed = null;
  }
  // Never echo an unparsed/raw URL into logs or audit: it may contain credentials,
  // tokens in a path/query, or other secrets. Only a validated, normalized URL is kept.
  const name = (connection.name ?? '').trim() || parsed?.host || 'LDAP 目录';
  const baseDn = (connection.baseDn ?? '').trim();
  const usersBaseDn = (connection.usersBaseDn ?? '').trim() || (baseDn ? `ou=users,${baseDn}` : '');
  const groupsBaseDn = (connection.groupsBaseDn ?? '').trim() || (baseDn ? `ou=groups,${baseDn}` : '');
  const servicesBaseDn = (connection.servicesBaseDn ?? '').trim() || (baseDn ? `ou=services,${baseDn}` : '');
  const target: ConnectionTarget = {
    ...emptyTarget(),
    name,
    url: parsed?.url ?? '',
    baseDn,
    usersBaseDn,
    groupsBaseDn,
    servicesBaseDn,
    baseDnLower: baseDn.toLowerCase(),
    usersBaseDnLower: usersBaseDn.toLowerCase(),
    groupsBaseDnLower: groupsBaseDn.toLowerCase(),
    servicesBaseDnLower: servicesBaseDn.toLowerCase(),
    host: parsed?.host ?? '',
    port: parsed?.port ?? 389,
    tls: parsed?.tls ?? false,
    tlsCaPem: (connection.tlsCaPem ?? '').trim(),
    isDefault: false,
    autoProvision: connection.autoProvision !== false,
  };
  return {
    target,
    discovered: {
      organization: name,
      product: parsed?.url === baseTarget.url ? config.defaultConnection.product : 'LDAP',
      version: parsed?.url === baseTarget.url ? config.defaultConnection.version : '',
      protocol: 'LDAPv3',
    },
    password,
    connectionLabel: connectionLabel(target),
  };
}
