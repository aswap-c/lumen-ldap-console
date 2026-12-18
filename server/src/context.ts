import { AsyncLocalStorage } from 'node:async_hooks';
import { buildDefaultTarget, connectionLabel, defaultDiscovered } from './connection.js';
import type { ConnectionTarget, DiscoveredInfo, RequestContext } from './types.js';

const storage = new AsyncLocalStorage<RequestContext>();

/** Run a synchronous or async operation inside an LDAP request context. */
export function runWithContext<T>(context: RequestContext, fn: () => T): T {
  return storage.run(context, fn);
}

export function currentContext(): RequestContext | undefined {
  return storage.getStore();
}

/** Current request LDAP target (falls back to the default target outside a request). */
export function getTarget(): ConnectionTarget {
  return storage.getStore()?.target ?? buildDefaultTarget();
}

/** Current request discovered directory metadata (falls back to default hints). */
export function getDiscovered(): DiscoveredInfo {
  return storage.getStore()?.discovered ?? defaultDiscovered();
}

/** Password of the currently bound admin account, if any. */
export function getContextPassword(): string | undefined {
  return storage.getStore()?.password;
}

/** Label describing the current LDAP connection (used by audit records). */
export function getConnectionLabel(): string {
  return storage.getStore()?.connectionLabel ?? connectionLabel(buildDefaultTarget());
}

/** Authenticated actor of the current request, for audit attribution. */
export function getContextActor(): { dn: string; name: string } | null {
  const store = storage.getStore();
  if (!store?.actorDn) return null;
  return { dn: store.actorDn, name: store.actorName ?? '' };
}

/** Mutate the active context after login resolves/discovered the final target. */
export function updateContext(patch: Partial<RequestContext>): void {
  const store = storage.getStore();
  if (!store) return;
  Object.assign(store, patch);
}
