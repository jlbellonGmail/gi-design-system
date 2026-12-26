# Changelog

## Sin publicar

- **GI Shell web (DESIGN-04):** `@gi/shell` (contratos de módulos, rutas y extensiones), portal `apps/shell` con sesión en servidor, selector de tenant, marca, idioma y accesibilidad, y el módulo de Países. Detalle en [DESIGN-04](docs/design/DESIGN-04.md).
- La preparación de fuentes de los bundles web pasa a `scripts/web/fonts.mjs`; G11 y el CI incluyen el Shell.
- **Módulos enchufables (DESIGN-05):** contrato 1.1 de `@gi/shell` (compatible con 1.0) y export `@gi/shell/rules`, catálogo con manifiestos, habilitación global y por tenant con auditoría y estado en archivo, superadmin GI por `GI_SHELL_SUPERADMINS` y pantalla `/admin/modules`. Corrige los seis hallazgos bajos de DESIGN-04. Detalle en [DESIGN-05](docs/design/DESIGN-05.md).

## v0.1.0 — 24/12/2026 (solo desarrollo)

Primera versión con tag del GI Design System, aprobada por José Luis exclusivamente para desarrollo (no para producción): cierre web de DESIGN-03 (E0–E4). El estado de cada etapa, los gates y los pendientes están en [docs/ROADMAP.md](docs/ROADMAP.md); esta nota no los repite.

### Incluye
- **Tokens y resolver (E1).** `@gi/tokens` con la paleta aprobada de DESIGN-02 y `@gi/dtcg`, que cubre la matriz normativa DTCG 2025.10 (Format, Color, Resolver).
- **Theme Engine y componentes (E2).** `@gi/theme-engine`, `@gi/theme-build` y `@gi/components`, más el piloto web con preferencias por tenant. La accesibilidad está probada en Chromium, Firefox y WebKit; forced colors solo en Chromium, porque los otros dos no lo emulan (2 omisiones declaradas).
- **Branding sobre Supabase GI (E3).**
  - Migraciones `gi-core` 001–012 desplegadas en gi-dev e integradas (PR #5).
  - Identidad tomada solo de un token que Auth verificó (008, 009).
  - Actor de cada escritura atado a esa identidad (010–012) y logos atados a su tenant.
  - Rol de la API acotado a `gi_branding`.
  - Logos SVG validados con un parser XML estricto y listas blancas (`saxes`, ISC); uso admitido solo como imagen, no incrustados en línea.
  - `storage_path` de un logo atado a su tenant y asset también en la variante local de Storage (`supabase/003`) y en el servicio.
  - El servidor de desarrollo responde 404 ante un `%` mal formado en una ruta estática.
  - La API de branding es un **servicio de desarrollo** (`x-gi-service: gi-branding-api; stage=development`) hasta DESIGN-04 a 06.
- **Primer consumidor (E4).** La pantalla de Países de GI-COMMON-REFERENCE consume los tarballs empaquetados (`pack:consumer`). Sobre `d2cf6f6` se comprobó que son idénticos byte a byte al vendor integrado en el consumidor (`acceptance/evidence/design-03-integration.json`). Las fuentes de esos paquetes no cambiaron desde entonces hasta la candidata: el `git diff` está vacío.
- **Adaptadores nativos (E5, parcial).** Kotlin/Compose y Swift en Linux. iOS/SwiftUI necesita un Mac (DESIGN-13; renumerado DESIGN-15 el 26/12/2026).

### No incluye
- iOS/SwiftUI en un Mac (G08 BLOCKED, DESIGN-13; renumerado DESIGN-15 el 26/12/2026).
- Comparación con una versión previa publicada (G09 PARTIAL, DESIGN-14).
- El control `product` de AI-NATIVE en GI-COMMON-REFERENCE: sigue en FAIL hasta adoptar ai-native#200, que espera a #190.
- La publicación de paquetes en un registro. Los paquetes son `private` y se distribuyen como tarballs con SHA256SUMS.
- Un servicio de branding productivo. El riesgo residual, pendiente de aceptación humana, está en el ROADMAP («Identidad verificable»).

### Integración
Merge commits en `develop`:
- PR #1 (`be56855`);
- PR #3 (`6dc222d`, incluye PR #2);
- PR #4 (`e52c51a`);
- PR #5 (`27a3194`, riesgo residual de E3).
- PR #7 (`d119dea`, una revisión escrita por SQL sin pasar el contraste no se sirve), traído a la candidata con el PR #8 (`579e7bf`).
