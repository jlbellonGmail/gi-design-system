# GI Design System

Estándar transversal de identidad, componentes y experiencia de usuario para el ecosistema GI, con marca blanca multi-tenant, accesibilidad e internacionalización.

## Estado

Etapa, pendientes y próximo paso: [Roadmap](docs/ROADMAP.md), única fuente del estado. DESIGN-03 (arquitectura de Design Tokens y Theme Engine) está aprobada por José Luis con las correcciones de la revisión 0.2; no es una implementación productiva.

Decisiones recuperadas de DESIGN-02: GI Crimson; Inter Variable para operación y datos; Geist Sans para párrafos; Noto como respaldo internacional; Lucide; temas claro, oscuro y de alto contraste; objetivo WCAG 2.2 AA. Licenciamiento adicional: cero.

Paleta GI aprobada (10/12/2026): Crimson #C8102E, Graphite #18212B, Slate #526071, Cloud #F7F8FA, White #FFFFFF y Silver #E0E5EB. Ver [DESIGN-02-APROBACION](docs/design/DESIGN-02-APROBACION.md). Los valores ilustrativos de DESIGN-03 no forman parte de ella.

Correcciones obligatorias: DTCG 2025.10 completo (Format, Color y Resolver); repositorio definitivo en D:\Proyectos\gi-design-system; fuente estratégica DESIGN-01.

Repositorio: D:\Proyectos\gi-design-system, publicado como privado en https://github.com/jlbellonGmail/gi-design-system (rama main). La copia anterior, C:\workspace\gi-design-system, se conserva solo como respaldo de lectura.

AI-NATIVE: plataforma v4.0.2 adoptada con el perfil oficial static-site, verificada por checksum, atestación y revocaciones. El estado detallado y los pendientes están en [Estado de entrega](docs/design/ESTADO-ENTREGA.md).

## Documentación

- [Roadmap y seguimiento](docs/ROADMAP.md)
- [Propuesta DESIGN-03](docs/design/DESIGN-03.md)
- [Prompt ejecutado](docs/design/DESIGN-03-prompt.txt)
- [Trazabilidad de decisiones anteriores](docs/design/BASELINE.md)

## Desarrollo

El estado de cada etapa está en [docs/ROADMAP.md](docs/ROADMAP.md). No hay paquetes publicados ni temas desplegados. La marca `gi` usa la paleta aprobada y las marcas `fixture-*` son ficticias.

| Ruta | Contenido |
|---|---|
| `packages/dtcg` | Procesador DTCG 2025.10 (Format, Color, Resolver). |
| `packages/theme-build` | Catálogo, gobierno de capas, compilador de temas, emisores CSS/JSON/Kotlin/Swift. |
| `packages/tokens` | Artefactos generados por marca y manifiestos. |
| `packages/theme-engine` | Runtime web: scopes, preferencias, cache, integridad, SSR. |
| `packages/branding` | Borrador, preview, publicación, rollback y auditoría por tenant (Postgres con RLS). |
| `packages/components` | Botón, campo, tabla y diálogo de referencia. |
| `apps/pilot` | Consumidor piloto sobre los paquetes empaquetados con `npm pack`. |
| `packages/shell` | Contratos del GI Shell: módulos, manifiestos, rutas, navegación y extensiones ([DESIGN-04](docs/design/DESIGN-04.md), [DESIGN-05](docs/design/DESIGN-05.md)). |
| `apps/shell` | GI Shell web: portal con sesión, tenants, marca y el módulo de Países. |
| `scripts/gates`, `scripts/native`, `scripts/conformance` | Gates G01–G12 ejecutables. |

Requisitos: Node 26.12.1 y npm. Para G08: JDK 17 y, en Windows, WSL Ubuntu (ver `scripts/native/setup-swift-linux.sh`).

```
npm ci
npm test                      # build + pruebas Node
npm run build:pilot           # empaqueta e instala los paquetes en el piloto
npm run build:shell           # empaqueta e instala los paquetes en el GI Shell
npx playwright install chromium firefox webkit
npx playwright test           # Theme Engine, piloto y Shell en tres navegadores
node scripts/native/run.mjs   # G08 Kotlin y Swift
node scripts/gates/run.mjs    # G01–G12 con evidencia en acceptance/evidence/
```

Demo: `npm run demo` y abrir http://127.0.0.1:4173/pilot/. La administración de marca está en `/pilot/branding.html` y usa una API de desarrollo con Postgres en proceso (PGlite) y una sesión simulada.

GI Shell (requiere `npm ci`):

```
npm run demo:shell          # construye, inicia en segundo plano: http://127.0.0.1:4200/
npm run demo:shell:status
npm run demo:shell:stop     # detiene solo lo que inició
```

Por defecto usa usuarios, tenants y países de ejemplo, sin Docker ni red; el comando imprime dónde quedan el usuario y la contraseña de ejemplo. Con datos reales: `npm run demo:shell -- --reference real` (Docker y los checkouts hermanos de Reference) y `-- --identity branding` (stack Supabase local con `npx supabase start`, `npm run gi-core:deploy -- --target local` y `node scripts/gi-core/test-tenants.mjs --target local`; `--target gi-dev` solo si se nombra). `--reference real` reutiliza la API de Reference si ya responde; levantarla desde cero está bloqueado hoy (ver ROADMAP). El servicio de branding (`:4174`) no se reutiliza: si el puerto está ocupado, la demo se detiene. Fuentes y límites: [DESIGN-04](docs/design/DESIGN-04.md). Para habilitar y deshabilitar módulos, entrar como `superadmin@gi.example` (con identidad `branding`, los correos de `GI_SHELL_SUPERADMINS`): [DESIGN-05](docs/design/DESIGN-05.md).

Demo conjunta de DESIGN-03 (pantalla de Países de GI-COMMON-REFERENCE con el catálogo real y la marca publicada en Supabase gi-dev):

```
npm run demo:countries -- --web <ruta a gi-common-reference/web>   # inicia en segundo plano y abre en http://127.0.0.1:4180/countries/
npm run demo:countries:status
npm run demo:countries:stop                                         # detiene solo lo que inició; conserva los datos
```

`start` reutiliza la API de Reference (`:55480`) y el servicio de branding (`:4174`) si ya responden, e inicia lo que falte; `stop` detiene en orden inverso solo lo que inició, deja detenido (no borrado) el contenedor de Reference y nunca toca gi-dev. Requiere los checkouts hermanos `gi-common-reference` (con su `.venv`) y `gi-common-reference-prep`, el build de la pantalla (`npm ci && npm run build` en `web/`) y los secretos de `~/.gi/gi-dev/`. Usuarios de prueba ficticios: `~/.gi/gi-dev/test-users.json`.

Controles AI-NATIVE:

```
node scripts/validate-design.mjs
node .ai-native/ai-native.mjs status --check
node .ai-native/ai-native.mjs l3 --base origin/main --require-base --cache ~/.ai-native/cache
```

Principio: máxima rigurosidad en las garantías, mínima burocracia en la ejecución.
