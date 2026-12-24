// The modules and optional extensions built into this Shell. DESIGN-05 replaces this static list with a catalog.
import { SHELL_CONTRACT_VERSION, type ShellExtension, type ShellModule } from '@gi/shell';

export const MODULES: readonly ShellModule[] = [
  {
    id: 'countries',
    contract: SHELL_CONTRACT_VERSION,
    version: '0.1.0',
    title: { es: 'Países', en: 'Countries' },
    description: { es: 'Catálogo global de países de GI. Solo consulta.', en: 'GI global country catalog. Read only.' },
    icon: 'globe',
    shortcuts: [
      { path: '', title: { es: 'Países activos', en: 'Active countries' } },
      { path: '?status=all', title: { es: 'Todos los países', en: 'All countries' } },
    ],
    load: () => import('./modules/countries.ts').then((m) => m.view),
  },
];

/** None yet: favorites (DESIGN-10) and notifications (DESIGN-11) plug in here. The Shell works without them. */
export const EXTENSIONS: readonly ShellExtension[] = [];
