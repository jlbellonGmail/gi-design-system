// Public contracts of the GI Shell (DESIGN-04). A module or extension declares what it contributes; the Shell composes
// only what the backend says is available to the session, and the backend authorizes every operation again.

/** Contract version a module or extension is written against. A different major is refused. */
export const SHELL_CONTRACT_VERSION = '1.1';

export const SHELL_LOCALES = ['es', 'en'] as const;
export type ShellLocale = (typeof SHELL_LOCALES)[number];
export type LocalizedText = Readonly<Record<ShellLocale, string>>;

/** What a mounted module or extension hands back to the Shell. `dispose` must remove everything it created. */
export interface ModuleInstance {
  setLocale?(locale: ShellLocale): void;
  dispose(): void;
}

export interface ModuleContext {
  /** Empty element owned by the module until it is disposed. */
  host: HTMLElement;
  locale: ShellLocale;
  /** Path below the module's own route (`/m/<id>`), "" at its root. */
  subpath: string;
  search: URLSearchParams;
  /** Aborted when the module must stop: navigation, tenant change or end of session. */
  signal: AbortSignal;
  /** Base of the module's own API behind the Shell, e.g. `/api/modules/countries`. */
  apiBase: string;
  /**
   * fetch bound to the session context. Only same-origin paths under `apiBase`. A session that ended or a context
   * that changed is handled by the Shell and surfaces to the module as an AbortError.
   */
  fetch: typeof fetch;
  /** Replaces the query string of the current route (shareable filters), without a navigation. */
  replaceSearch(search: URLSearchParams): void;
}

export interface ModuleView {
  mount(context: ModuleContext): ModuleInstance | Promise<ModuleInstance>;
}

export interface ModuleShortcut {
  /** Path below the module route; "" is the module itself. May carry a query string. */
  path: string;
  title: LocalizedText;
}

export interface ShellModule {
  id: string;
  contract: string;
  version: string;
  title: LocalizedText;
  description: LocalizedText;
  /** Lucide icon name. */
  icon: string;
  order?: number;
  shortcuts?: readonly ModuleShortcut[];
  /** Loads the code on first use. A rejection leaves the Shell operating and offers a retry. */
  load(): Promise<ModuleView>;
}

export const MODULE_PLATFORMS = ['web', 'android', 'ios'] as const;
export type ModulePlatform = (typeof MODULE_PLATFORMS)[number];

/**
 * What a module declares to the catalog (DESIGN-05): data only; its code is built into each platform. It declares no
 * route: the Shell serves it at `/m/<id>`, and the path of a shortcut is relative to that.
 */
export interface ModuleManifest extends Omit<ShellModule, 'load'> {
  platforms: readonly ModulePlatform[];
  dependencies: readonly { id: string; minVersion: string }[];
  /** What can be done with the module and which tenant roles may do it. */
  actions: readonly { id: string; roles: '*' | readonly string[] }[];
  /** State of a module nobody has switched yet; a new module is off. */
  defaultEnabled?: boolean;
}

/** Places where optional extensions plug in. DESIGN-10 (favorites) and DESIGN-11 (notifications) fill the last two. */
export const EXTENSION_SLOTS = ['header', 'home', 'favorites', 'notifications'] as const;
export type ExtensionSlot = (typeof EXTENSION_SLOTS)[number];

export interface ExtensionContext {
  host: HTMLElement;
  locale: ShellLocale;
  signal: AbortSignal;
}

export interface ShellExtension {
  id: string;
  contract: string;
  slot: ExtensionSlot;
  mount(context: ExtensionContext): ModuleInstance | Promise<ModuleInstance>;
}

export interface TenantSummary {
  tenantId: string;
  name: string;
  role: string;
}

/** What the Shell server says about the session (`GET /api/shell/context`). It never carries a provider token. */
export interface SessionContext {
  user: { email: string };
  tenant: TenantSummary;
  tenants: readonly TenantSummary[];
  /** Ids of the modules available to this user in this tenant. */
  modules: readonly string[];
  /** Changes with every sign-in and tenant change; data requests carry it and a stale one is refused. */
  contextId: string;
  expiresAt: number;
  /** A GI superadmin may switch modules on and off. The server decides it again on every request. */
  superadmin?: boolean;
  /** Where identity and reference data come from, so the page can say when they are examples. */
  sources: { identity: 'fixtures' | 'branding'; reference: 'fixtures' | 'http' };
}
