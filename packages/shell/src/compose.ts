// Composition: which modules are accepted, which are shown, their navigation and routes, and isolated extensions.
import {
  EXTENSION_SLOTS, SHELL_CONTRACT_VERSION, SHELL_LOCALES,
  type ExtensionContext, type ExtensionSlot, type ModuleInstance, type ShellExtension, type ShellLocale, type ShellModule,
} from './contracts.ts';

const ID = /^[a-z][a-z0-9-]{0,39}$/;
const major = (v: unknown) => (typeof v === 'string' ? /^(\d+)\.\d+$/.exec(v)?.[1] : undefined);
export const isCompatible = (contract: unknown) => major(contract) !== undefined && major(contract) === major(SHELL_CONTRACT_VERSION);

const isText = (v: unknown) => typeof v === 'object' && v !== null && SHELL_LOCALES.every((l) => typeof (v as Record<string, unknown>)[l] === 'string');

export interface Rejected { id: string; reason: 'invalid' | 'incompatible' | 'duplicate' }
export interface Registry {
  readonly modules: readonly ShellModule[];
  readonly rejected: readonly Rejected[];
  /** The accepted modules the backend granted, in navigation order. Unknown ids are ignored. */
  available(granted: readonly string[]): ShellModule[];
  get(id: string): ShellModule | undefined;
}

/** Resolved as the browser resolves it: dot segments or backslashes must not lead out of `/m/<id>`. */
const inside = (id: string, path: string) => {
  const root = moduleHref(id);
  const { pathname } = new URL(moduleHref(id, path), 'http://shell.invalid');
  return pathname === root || pathname.startsWith(`${root}/`);
};
export const isShortcuts = (id: string, v: unknown) =>
  v === undefined || (Array.isArray(v) && v.every((s) => typeof s?.path === 'string' && inside(id, s.path) && isText(s.title)));

/** A bad module is left out and reported; it never stops the Shell. */
export function createRegistry(candidates: readonly ShellModule[]): Registry {
  const accepted = new Map<string, ShellModule>();
  const rejected: Rejected[] = [];
  for (const m of candidates) {
    const id = typeof m?.id === 'string' ? m.id : '?';
    if (!ID.test(id) || !isText(m.title) || !isText(m.description) || typeof m.load !== 'function' || !isShortcuts(id, m.shortcuts)) rejected.push({ id, reason: 'invalid' });
    else if (!isCompatible(m.contract)) rejected.push({ id, reason: 'incompatible' });
    else if (accepted.has(id)) rejected.push({ id, reason: 'duplicate' });
    else accepted.set(id, m);
  }
  const modules = [...accepted.values()].sort((a, b) => (a.order ?? 100) - (b.order ?? 100) || a.id.localeCompare(b.id));
  return { modules, rejected, get: (id) => accepted.get(id), available: (granted) => modules.filter((m) => granted.includes(m.id)) };
}

export interface NavigationItem { id: string; href: string; label: string; icon: string }
/** The flat navigation of DESIGN-04. DESIGN-06 replaces the presentation; ids and hrefs stay. */
export const navigation = (modules: readonly ShellModule[], locale: ShellLocale): NavigationItem[] =>
  modules.map((m) => ({ id: m.id, href: moduleHref(m.id), label: m.title[locale], icon: m.icon }));

export const moduleHref = (id: string, path = '') => `/m/${id}${path && !path.startsWith('?') ? '/' : ''}${path}`;

export type Route =
  | { name: 'home' }
  | { name: 'module'; moduleId: string; subpath: string }
  | { name: 'not-found' };

export function matchRoute(pathname: string): Route {
  if (pathname === '/') return { name: 'home' };
  const m = /^\/m\/([a-z][a-z0-9-]{0,39})(?:\/(.*))?$/.exec(pathname);
  return m ? { name: 'module', moduleId: m[1]!, subpath: (m[2] ?? '').replace(/\/+$/, '') } : { name: 'not-found' };
}

/** An internal path to return to after signing in; anything that could leave this origin becomes "/". */
export function safeReturnPath(value: string | null | undefined): string {
  // One leading slash (no scheme, no "//host"), and no backslash, space or control character anywhere.
  return typeof value === 'string' && /^\/(?![/\\])[^\\\s\p{Cc}]*$/u.test(value) ? value : '/';
}

export interface MountedExtensions {
  readonly failed: readonly string[];
  setLocale(locale: ShellLocale): void;
  dispose(): void;
}

/**
 * Mounts the extensions of one slot, each in its own element. One that is incompatible, throws or rejects is
 * reported and its element removed; the others and the Shell continue.
 */
export async function mountExtensions(
  extensions: readonly ShellExtension[], slot: ExtensionSlot, createHost: () => ExtensionContext['host'],
  context: Omit<ExtensionContext, 'host'>, onError: (id: string, error: unknown) => void = () => {},
): Promise<MountedExtensions> {
  const failed: string[] = [];
  const mounted: { instance: ModuleInstance; host: ExtensionContext['host'] }[] = [];
  const fail = (id: string, e: unknown) => { failed.push(id); onError(id, e); };
  if (EXTENSION_SLOTS.includes(slot)) {
    for (const x of extensions.filter((e) => e?.slot === slot)) {
      if (!isCompatible(x.contract)) { fail(x.id, new Error('incompatible contract')); continue; }
      let host: ExtensionContext['host'] | undefined;
      try {
        host = createHost();
        mounted.push({ instance: await x.mount({ ...context, host }), host });
      } catch (e) { host?.remove(); fail(x.id, e); }
    }
  }
  const each = (fn: (i: ModuleInstance) => void) => { for (const m of mounted) { try { fn(m.instance); } catch (e) { onError('dispose', e); } } };
  return {
    failed,
    setLocale: (l) => each((i) => i.setLocale?.(l)),
    dispose: () => { each((i) => i.dispose()); for (const m of mounted) m.host.remove(); mounted.length = 0; },
  };
}
