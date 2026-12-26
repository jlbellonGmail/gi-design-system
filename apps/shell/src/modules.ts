// The modules and optional extensions built into this Shell. What a module is comes from its manifest in the catalog
// (DESIGN-05); this only adds how its code is loaded. Which of them a session gets is decided by the server.
import { type ModuleManifest, type ShellExtension, type ShellModule, type ModuleView } from '@gi/shell';
import catalog from '../catalog.json' with { type: 'json' };

const LOADERS: Record<string, () => Promise<ModuleView>> = {
  countries: () => import('./modules/countries.ts').then((m) => m.view),
};

export const MODULES: readonly ShellModule[] = (catalog.modules as unknown as ModuleManifest[])
  .flatMap((m) => (LOADERS[m.id] ? [{ ...m, load: LOADERS[m.id]! }] : []));

/** None yet: favorites (DESIGN-10) and notifications (DESIGN-11) plug in here. The Shell works without them. */
export const EXTENSIONS: readonly ShellExtension[] = [];
