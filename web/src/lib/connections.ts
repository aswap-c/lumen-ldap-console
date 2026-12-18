import type { ServerInfo } from './types';

/* ------------------------------------------------------------------ */
/*  Locally saved connections (never contains passwords)                */
/* ------------------------------------------------------------------ */

export const SAVED_CONNECTIONS_KEY = 'lumen-connections-v2';
/** Pre-v1.2 key: removed on read so old saved connection details do not linger. */
const LEGACY_SAVED_CONNECTIONS_KEY = 'lumen-connections';
export const MAX_SAVED_CONNECTIONS = 8;

export interface SavedConnection {
  id: string;
  name: string;
  url: string;
  baseDn: string;
  adminDn: string;
  usersBaseDn?: string;
  groupsBaseDn?: string;
  servicesBaseDn?: string;
  tlsCaPem?: string;
  autoProvision?: boolean;
  lastUsedAt: string;
}

export type SavedConnectionInput = Omit<SavedConnection, 'id' | 'lastUsedAt'> & {
  lastUsedAt?: string;
};

/** Stable identity for upserting: ldapUrl + baseDn + adminDn. */
export function savedConnectionKey(profile: {
  url: string;
  baseDn: string;
  adminDn: string;
}): string {
  return [
    normalizeLdapUrl(profile.url),
    profile.baseDn.trim().toLowerCase(),
    profile.adminDn.trim().toLowerCase(),
  ].join('|');
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/**
 * Reads saved connections defensively. Invalid records are dropped instead of
 * breaking the login page; only the first 8 valid entries are kept, most recent first.
 * The legacy pre-v1.2 key is deleted so previously saved connection details are cleared.
 */
export function readSavedConnections(): SavedConnection[] {
  if (typeof window === 'undefined') return [];
  try {
    window.localStorage.removeItem(LEGACY_SAVED_CONNECTIONS_KEY);
  } catch {
    /* storage unavailable: nothing to clear */
  }
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(SAVED_CONNECTIONS_KEY);
  } catch {
    return [];
  }
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const list: SavedConnection[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const url = asText(rec.url).trim();
    const adminDn = asText(rec.adminDn).trim();
    if (!url || !adminDn) continue;
    const baseDn = asText(rec.baseDn).trim();
    const name = asText(rec.name).trim() || hostFromUrl(url) || 'LDAP 连接';
    const auto = typeof rec.autoProvision === 'boolean' ? rec.autoProvision : undefined;
    const tlsCaPem = asText(rec.tlsCaPem).trim();
    const id = asText(rec.id).trim() || `conn_${list.length}_${hashText(url + adminDn)}`;
    list.push({
      id,
      name,
      url,
      baseDn,
      adminDn,
      usersBaseDn: asText(rec.usersBaseDn).trim() || undefined,
      groupsBaseDn: asText(rec.groupsBaseDn).trim() || undefined,
      servicesBaseDn: asText(rec.servicesBaseDn).trim() || undefined,
      tlsCaPem: tlsCaPem || undefined,
      autoProvision: auto,
      lastUsedAt: asText(rec.lastUsedAt) || new Date(0).toISOString(),
    });
    if (list.length >= MAX_SAVED_CONNECTIONS) break;
  }
  return list;
}

/** Persists the list (no-op when storage is unavailable / full). */
export function writeSavedConnections(list: SavedConnection[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      SAVED_CONNECTIONS_KEY,
      JSON.stringify(list.slice(0, MAX_SAVED_CONNECTIONS)),
    );
  } catch {
    /* Private mode or quota exceeded: saved connections are a convenience only. */
  }
}

export function removeSavedConnection(list: SavedConnection[], id: string): SavedConnection[] {
  return list.filter((profile) => profile.id !== id);
}

/**
 * Upserts a profile by `ldapUrl + baseDn + adminDn`, moves it to the front and
 * trims to `MAX_SAVED_CONNECTIONS`. Never receives a password.
 */
export function upsertSavedConnection(
  list: SavedConnection[],
  input: SavedConnectionInput,
): { list: SavedConnection[]; saved: SavedConnection } {
  const key = savedConnectionKey(input);
  const existing = list.find((profile) => savedConnectionKey(profile) === key);
  const saved: SavedConnection = {
    ...input,
    id: existing?.id ?? `conn_${Date.now().toString(36)}_${hashText(key + Date.now())}`,
    lastUsedAt: input.lastUsedAt ?? new Date().toISOString(),
  };
  const next = [saved, ...list.filter((profile) => profile.id !== saved.id)].slice(
    0,
    MAX_SAVED_CONNECTIONS,
  );
  writeSavedConnections(next);
  return { list: next, saved };
}

/* ------------------------------------------------------------------ */
/*  URL / display helpers                                               */
/* ------------------------------------------------------------------ */

function hashText(value: string): string {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/** Normalizes a user-entered LDAP URL for comparisons (default URL detection). */
export function normalizeLdapUrl(raw: string): string {
  const value = (raw ?? '').trim();
  if (!value) return '';
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `ldap://${value}`;
  try {
    const parsed = new URL(withScheme);
    const scheme = parsed.protocol.toLowerCase();
    const host = parsed.hostname.toLowerCase();
    const port = parsed.port || (scheme === 'ldaps:' ? '636' : '389');
    return `${scheme}//${host}:${port}`;
  } catch {
    return value.toLowerCase();
  }
}

/** Host[:port] shown under a saved-connection chip. */
export function hostFromUrl(raw: string): string {
  const value = (raw ?? '').trim();
  if (!value) return '';
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `ldap://${value}`;
  try {
    const parsed = new URL(withScheme);
    return parsed.port ? `${parsed.hostname}:${parsed.port}` : parsed.hostname;
  } catch {
    return value.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/\/.*$/, '');
  }
}

/** Whether the URL uses ldaps://. */
export function isLdapsUrl(raw: string): boolean {
  return /^ldaps:\/\//i.test((raw ?? '').trim());
}

/** Human connection name for the shell/settings: connectionName → organization → fallback. */
export function connectionDisplayName(
  server?: Pick<ServerInfo, 'connectionName' | 'organization'> | null,
  fallback = 'LDAP 目录',
): string {
  const name = (server?.connectionName ?? '').trim();
  if (name) return name;
  const org = (server?.organization ?? '').trim();
  return org || fallback;
}

/** Organization label for overview copy: organization → connectionName → fallback. */
export function organizationDisplayName(
  server?: Pick<ServerInfo, 'connectionName' | 'organization'> | null,
  fallback = '当前目录',
): string {
  const org = (server?.organization ?? '').trim();
  if (org) return org;
  const name = (server?.connectionName ?? '').trim();
  return name || fallback;
}

/** "OpenLDAP 2.6.15" / "OpenLDAP" / "LDAP" — never invents a vendor or version. */
export function productLabel(
  server?: Pick<ServerInfo, 'name' | 'product' | 'version'> | null,
  fallback = 'LDAP',
): string {
  const name = ((server?.name ?? '').trim() || (server?.product ?? '').trim() || fallback).trim();
  const version = (server?.version ?? '').trim();
  return version ? `${name} ${version}` : name;
}

/** Protocol label from RootDSE (defaults to LDAPv3). */
export function protocolLabel(server?: Pick<ServerInfo, 'protocol'> | null): string {
  return (server?.protocol ?? '').trim() || 'LDAPv3';
}

/** Container DNs for the current connection, derived without hardcoding a base DN. */
export function resolveContainers(
  server?: Pick<
    ServerInfo,
    'baseDn' | 'usersBaseDn' | 'groupsBaseDn' | 'servicesBaseDn'
  > | null,
): { users: string; groups: string; services: string } {
  const baseDn = (server?.baseDn ?? '').trim();
  const users = (server?.usersBaseDn ?? '').trim() || (baseDn ? `ou=users,${baseDn}` : 'ou=users');
  const groups =
    (server?.groupsBaseDn ?? '').trim() || (baseDn ? `ou=groups,${baseDn}` : 'ou=groups');
  const services =
    (server?.servicesBaseDn ?? '').trim() || (baseDn ? `ou=services,${baseDn}` : 'ou=services');
  return { users, groups, services };
}
