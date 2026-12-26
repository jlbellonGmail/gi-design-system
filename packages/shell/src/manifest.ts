// Module manifests and availability (DESIGN-05). Pure rules shared by the server, which decides, and the page, which
// only shows what the server granted.
import { isCompatible } from './compose.ts';
import { MODULE_PLATFORMS, SHELL_LOCALES, type ModuleManifest, type ModulePlatform } from './contracts.ts';

const ID = /^[a-z][a-z0-9-]{0,39}$/;
const VERSION = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;
const isText = (v: unknown) => typeof v === 'object' && v !== null && SHELL_LOCALES.every((l) => typeof (v as Record<string, unknown>)[l] === 'string');
const isId = (v: unknown): v is string => typeof v === 'string' && ID.test(v);
const list = (v: unknown): v is unknown[] => Array.isArray(v);
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (typeof v === 'object' && v !== null ? (v as Obj) : {});

function isManifest(value: unknown): value is ModuleManifest {
  const m = obj(value);
  return isId(m.id) && typeof m.version === 'string' && VERSION.test(m.version) && isText(m.title) && isText(m.description)
    && typeof m.icon === 'string'
    && (m.order === undefined || Number.isFinite(m.order)) && (m.defaultEnabled === undefined || typeof m.defaultEnabled === 'boolean')
    && list(m.platforms) && m.platforms.length > 0 && m.platforms.every((p) => (MODULE_PLATFORMS as readonly unknown[]).includes(p))
    && list(m.dependencies) && m.dependencies.every((d) => { const { id, minVersion } = obj(d); return isId(id) && typeof minVersion === 'string' && VERSION.test(minVersion); })
    && list(m.actions) && m.actions.length > 0
    && m.actions.every((a) => { const { id, roles } = obj(a); return isId(id) && (roles === '*' || (list(roles) && roles.every((r) => typeof r === 'string'))); })
    && (m.shortcuts === undefined || (list(m.shortcuts) && m.shortcuts.every((s) => typeof obj(s).path === 'string' && isText(obj(s).title))));
}

export interface RejectedManifest { id: string; reason: 'invalid' | 'incompatible' | 'duplicate' | 'cycle' }
export interface Catalog { readonly modules: readonly ModuleManifest[]; readonly rejected: readonly RejectedManifest[] }

/** A bad manifest is left out and reported; the rest of the catalog keeps working. */
export function createCatalog(candidates: readonly unknown[]): Catalog {
  const accepted = new Map<string, ModuleManifest>();
  const rejected: RejectedManifest[] = [];
  for (const m of candidates) {
    const id = String(obj(m).id ?? '?');
    if (!isManifest(m)) rejected.push({ id, reason: 'invalid' });
    else if (!isCompatible(m.contract)) rejected.push({ id, reason: 'incompatible' });
    else if (accepted.has(id)) rejected.push({ id, reason: 'duplicate' });
    else accepted.set(id, m);
  }
  // Members of a dependency cycle: a module that reaches itself.
  const reaches = (from: string, target: string, seen = new Set<string>()): boolean => (accepted.get(from)?.dependencies ?? [])
    .some((d) => d.id === target || (!seen.has(d.id) && (seen.add(d.id), reaches(d.id, target, seen))));
  const cyclic = [...accepted.keys()].filter((id) => reaches(id, id));
  for (const id of cyclic) { accepted.delete(id); rejected.push({ id, reason: 'cycle' }); }
  return { modules: [...accepted.values()], rejected };
}

/** Same major and not older than required. */
export function satisfies(version: string, minVersion: string): boolean {
  const [a, b] = [version, minVersion].map((v) => v.split('.').map(Number));
  if (a![0] !== b![0]) return false;
  return a![1]! !== b![1]! ? a![1]! > b![1]! : a![2]! >= b![2]!;
}

/** What has been switched on or off. A module without an entry follows its manifest's `defaultEnabled`. */
export interface ModuleSwitches {
  global: Readonly<Record<string, boolean>>;
  tenants: Readonly<Record<string, Readonly<Record<string, boolean>>>>;
}

export type Unavailability = 'disabled-global' | 'disabled-tenant' | 'platform' | 'role' | 'dependency';
export type Availability = { available: true; actions: string[] } | { available: false; reason: Unavailability };

export interface Audience {
  tenantId: string;
  platform: ModulePlatform;
  /** Without a role the question is about the tenant itself, as its administration asks it. */
  role?: string;
}

const own = <T>(o: Readonly<Record<string, T>> | undefined, key: string) => (o && Object.hasOwn(o, key) ? o[key] : undefined);

/** Availability of every module of the catalog for one audience. A dependency must be available to that audience. */
export function resolveModules(catalog: Catalog, switches: ModuleSwitches, { tenantId, platform, role }: Audience): Map<string, Availability> {
  const byId = new Map(catalog.modules.map((m) => [m.id, m]));
  const out = new Map<string, Availability>();
  const resolve = (m: ModuleManifest): Availability => {
    const known = out.get(m.id);
    if (known) return known;
    const actions = m.actions.filter((a) => role === undefined || a.roles === '*' || a.roles.includes(role)).map((a) => a.id);
    const no = (reason: Unavailability): Availability => ({ available: false, reason });
    const result = !(own(switches.global, m.id) ?? m.defaultEnabled ?? false) ? no('disabled-global')
      : !(own(own(switches.tenants, tenantId), m.id) ?? m.defaultEnabled ?? false) ? no('disabled-tenant')
      : !m.platforms.includes(platform) ? no('platform')
      : !actions.length ? no('role')
      : m.dependencies.every((d) => { const x = byId.get(d.id); return x !== undefined && satisfies(x.version, d.minVersion) && resolve(x).available; }) ? { available: true as const, actions }
      : no('dependency');
    out.set(m.id, result);
    return result;
  };
  for (const m of catalog.modules) resolve(m);
  return out;
}
