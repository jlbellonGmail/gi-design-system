# 003 — Plan

Detalle de arquitectura y contratos en [DESIGN-04](../../docs/design/DESIGN-04.md); aquí solo el cómo por requisito.

- **RF-1 a RF-7: BFF propio** (`apps/shell/server`, Node sin dependencias). Sesiones en memoria; proveedor de identidad intercambiable: `fixtures` y `branding` (servicio E3 existente por HTTP). Descartado: que el navegador hable directo con el servicio de branding (token y tenant activo quedarían en manos del cliente).
- **RF-8 a RF-14: SPA sin framework** (`apps/shell/src`), rutas con History API, un `AbortController` por contexto de sesión.
- **RF-15: módulo Países** con copia verificada por sha256 de los módulos de dominio del consumidor (`apps/shell/vendor/gi-common-reference`), desde un commit fijado. Descartado: iframe (su CSP lo prohíbe y duplica cabecera y sesión), enlace al checkout hermano (CI no lo tiene) y modificar el consumidor (fuera de alcance).
- **RF-17: `packages/shell`** (`@gi/shell`), sin dependencias; el Shell lo consume empaquetado con `npm pack`, igual que los demás paquetes.
- **RNF-3:** la preparación de fuentes del piloto pasa a `scripts/web/fonts.mjs` y la usan ambos builds.
- **Riesgos.** La copia de Países puede quedar atrás del consumidor: `PROVENANCE.json` nombra el commit y `npm run vendor:countries` la actualiza. Sesiones en memoria: reiniciar el servidor las cierra; es un servidor de desarrollo.
- **Rollback:** revertir el PR; no hay migraciones ni datos.
