// The module catalog of the server (DESIGN-05): which modules exist, who gets them and who may switch them. The rules
// are those of @gi/shell, from the installed package (built JavaScript: `npm run build:shell` after changing them).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createCatalog, resolveModules } from '@gi/shell/rules';
import { createMemoryStore } from './module-store.mjs';

export const CATALOG_FILE = fileURLToPath(new URL('../catalog.json', import.meta.url));
export const loadManifests = (file = CATALOG_FILE) => JSON.parse(readFileSync(file, 'utf8')).modules;

const AUDIT_LIMIT = 200;
const own = (o, key) => (o && Object.hasOwn(o, key) ? o[key] : undefined);

export function createModuleService({ manifests = loadManifests(), store = createMemoryStore(), platform = 'web' } = {}) {
  const catalog = createCatalog(manifests);
  const byId = new Map(catalog.modules.map((m) => [m.id, m]));
  const resolve = (audience, switches = store.read().switches) => resolveModules(catalog, switches, { platform, ...audience });
  return {
    catalog,
    /** module id → allowed actions, for one tenant and role. */
    granted: (tenantId, role) => new Map([...resolve({ tenantId, role })].filter(([, a]) => a.available).map(([id, a]) => [id, a.actions])),
    has: (moduleId) => byId.has(moduleId),
    view(tenantId) {
      const { revision, switches } = store.read();
      const inTenant = tenantId ? resolve({ tenantId }, switches) : undefined;
      return {
        revision,
        tenantId: tenantId ?? null,
        modules: catalog.modules.map((m) => ({
          id: m.id, version: m.version, title: m.title, description: m.description, platforms: m.platforms, dependencies: m.dependencies, actions: m.actions,
          global: own(switches.global, m.id) ?? m.defaultEnabled ?? false,
          tenant: tenantId ? (own(own(switches.tenants, tenantId), m.id) ?? m.defaultEnabled ?? false) : null,
          availability: inTenant?.get(m.id) ?? null,
        })),
        rejected: catalog.rejected,
      };
    },
    set({ revision, moduleId, tenantId, enabled, actor }) {
      store.set({ revision, moduleId, tenantId, enabled, actor, fallback: byId.get(moduleId).defaultEnabled ?? false });
    },
    audit: () => store.read().audit.slice(-AUDIT_LIMIT).reverse(),
    /** Tenants something was switched for, so they can be picked again. */
    switchedTenants: () => Object.keys(store.read().switches.tenants),
  };
}
