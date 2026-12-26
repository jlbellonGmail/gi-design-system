# DESIGN-04 — GI Shell web

Portal común del ecosistema GI sobre la base v0.1.0. Requisitos y criterios verificables: [spec 003](../../specs/003-design-04-shell/spec.md). Estado y pendientes: [ROADMAP](../ROADMAP.md).

## 1. Decisiones

| Decisión | Motivo | Descartado |
| --- | --- | --- |
| BFF propio (`apps/shell/server`): la sesión y el tenant activo viven en el servidor; el navegador solo tiene una cookie opaca `HttpOnly`. | El token del proveedor no llega a la página y el tenant no lo decide el cliente. | SPA que habla directo con el servicio de branding. |
| Proveedor de identidad intercambiable: `fixtures` o `branding` (servicio E3 por HTTP, sin cambiarlo). | Demo y CI sin Supabase; la identidad real reutiliza Auth, membresías y marcas de E3. | Un segundo acceso directo a Supabase. |
| SPA sin framework, rutas con History API. | Igual que el piloto y el consumidor; sin dependencias nuevas de runtime. | Framework de UI. |
| Países integrado como módulo con una copia verificada de los módulos de dominio del consumidor. | La pantalla real (contrato, fuente, columnas, búsqueda, tabla y textos) sin tocar el repositorio hermano. | `iframe` (su CSP lo prohíbe, duplica cabecera y sesión), enlace al checkout hermano, modificar el consumidor. |
| Contratos en `@gi/shell` (0.1.0, contrato `1.0`), consumido como paquete instalado. | Mismo modelo de distribución que el resto de GI. | Contratos dentro de la aplicación. |

## 2. Composición

```
navegador ── cookie gi_shell ──► Shell (BFF) ──► proveedor: fixtures | servicio de branding ──► Supabase
   │                                 └────────► referencia: ejemplo | API de GI-COMMON-REFERENCE (solo lectura)
   ├─ @gi/theme-engine + @gi/tokens + @gi/components
   ├─ @gi/shell (contratos, registro, rutas, extensiones)
   └─ módulos (chunk propio, cargado al usarse) · extensiones opcionales (ninguna todavía)
```

## 3. Contratos públicos

### 3.1 `@gi/shell`

| Contrato | Contenido |
| --- | --- |
| `ShellModule` | `id`, `contract`, `version`, `title`, `description`, `icon` (Lucide), `order`, `shortcuts`, `load()`. |
| `ModuleView.mount(ModuleContext)` | `host`, `locale`, `subpath`, `search`, `signal`, `apiBase`, `fetch`, `replaceSearch`. Devuelve `ModuleInstance` (`dispose`, `setLocale?`). |
| `ShellExtension` | `id`, `contract`, `slot` (`header`, `home`, `favorites`, `notifications`), `mount`. |
| `SessionContext` | `user`, `tenant`, `tenants`, `modules`, `contextId`, `expiresAt`, `sources`. Nunca un token. |
| `createRegistry`, `navigation`, `matchRoute`, `moduleHref`, `safeReturnPath`, `mountExtensions` | Composición sin DOM propio. |

Reglas: un módulo inválido, duplicado o de otra versión mayor de contrato se deja fuera y se informa; el portal sigue. Una extensión que falla se retira sola. `ModuleContext.fetch` solo alcanza `apiBase`, lleva el contexto y nunca entrega una respuesta de un contexto anterior. `dispose` debe quitar todo lo creado. Cambio incompatible: versión mayor de `SHELL_CONTRACT_VERSION`.

### 3.2 HTTP del Shell

| Ruta | Exige |
| --- | --- |
| `POST /api/shell/login` · `logout` · `tenant` | JSON de mismo origen; `login` con límite de intentos; `tenant` pertenencia. |
| `GET /api/shell/context` (`x-gi-peek: 1` no cuenta como actividad) | Sesión. |
| `GET /api/shell/themes/<tenant>/(active \| r<n>/<archivo>)` | Sesión y `<tenant>` igual al activo. |
| `GET /api/modules/<id>/…` | Sesión, `x-gi-context` vigente (si no, 409), pertenencia releída del proveedor, módulo disponible para tenant y rol, ruta en lista blanca. |

Errores: 401 sin sesión, 403 sin permiso, 409 contexto anterior, 429 límite, 502/503 servicio caído (la sesión se conserva), 500 con referencia y sin detalle.

## 4. Seguridad

- Sesiones en memoria con inactividad (30 min, `GI_SHELL_IDLE_SECONDS`; un valor que no sea un número positivo impide arrancar) y vida máxima (la del proveedor, tope 8 h). Al vencer, se cierra también la sesión del proveedor.
- `HttpOnly`, `SameSite=Strict`; con `GI_SHELL_SECURE_COOKIES=1` la cookie es `__Host-`, `Secure`, y se envía HSTS.
- CSP sin código ni estilos en línea; temas servidos además con `sandbox`; `Host` distinto de loopback rechazado (421) salvo `GI_SHELL_ALLOWED_HOSTS`.
- Al cambiar de tenant o cerrar sesión: se abortan las peticiones, se desmonta el módulo y se descartan motor de temas, logo y contenido antes de pintar el estado nuevo. Las respuestas protegidas son `no-store`.
- Lo que guarda el navegador: preferencias de interfaz (`gi-shell:prefs:v1`), sin datos personales ni de tenant.

### Riesgos de branding (E3) que afectan al Shell

| Riesgo residual | Efecto en el Shell | Estado |
| --- | --- | --- |
| 1. Contraseña del rol de API | El Shell no la tiene ni la usa. | Sin cambio; custodia del despliegue productivo pendiente. |
| 2. Costo de llamadas a Auth con tokens falsificados | El Shell no reenvía tokens del cliente y limita los intentos de acceso. No protege a quien ya tiene la contraseña de la API. | Mitigado solo para el camino del Shell. |
| 3. Redirecciones de `pgsql-http` | No cambia. El Shell no sigue redirecciones de sus propios proveedores. | Decisión humana antes de producción. |
| 4. Sin Auth no hay identidad | El Shell responde 503 y conserva la sesión. | Falla cerrada. |
| 5. Cookie sin `Secure` | La cookie del Shell admite `Secure` y `__Host-`; la demo local usa HTTP en 127.0.0.1. La cookie del servicio de branding queda entre servidores. | Activar con HTTPS. |

### Límites conocidos

Su seguimiento y el de los demás pendientes está solo en [ROADMAP](../ROADMAP.md).

- Es un servidor de desarrollo (`x-gi-service: gi-shell; stage=development`): sin TLS, sesiones en memoria de un solo proceso y límite de intentos en memoria, por dirección y correo. Detrás de un proxy hay que definir la IP de cliente.
- Con identidad `branding`, cada petición protegida consulta la sesión en el servicio (revocación inmediata a cambio de latencia y carga).
- La pertenencia se revalida por petición; lo ya pintado permanece hasta la siguiente comprobación (15 s o al volver a la pestaña).

## 5. Límites con las etapas siguientes

| Etapa | Qué deja DESIGN-04 | Qué no hace |
| --- | --- | --- |
| DESIGN-05 Módulos | `ShellModule`, `createRegistry` y `availability(tenantId, role)` en el servidor. | Catálogo, superadmin, dependencias, compatibilidad por plataforma, auditoría. La lista de módulos es estática (resuelto después en [DESIGN-05](DESIGN-05.md)). |
| DESIGN-06 Menú | `navigation()` devuelve `id`, `href`, `label`, `icon`. | Grupos, niveles, colapso, variantes. El menú es una fila que se ajusta. |
| DESIGN-07 DataGrid | El módulo conserva fuente, columnas y lookups; solo cambia el renderizador. | Grilla. |
| DESIGN-10/11 | Slots `favorites` y `notifications`. | Funciones. |
| DESIGN-12 | El Shell consume las marcas publicadas por E3. | Panel de administración de marca. |

## 6. Datos reales y de ejemplo

| Fuente | Por defecto | Opción real |
| --- | --- | --- |
| Identidad, tenants y marcas | Usuarios ficticios y las marcas `fixture-*` compiladas. | `--identity branding`: servicio E3 (Supabase local; `gi-dev` solo si se nombra). |
| Países | 7 registros de ejemplo (`apps/shell/fixtures/reference.json`). | `--reference real`: API de GI-COMMON-REFERENCE. |

La página lo dice en una franja mientras usa datos de ejemplo. Las dos opciones reales se ejecutaron en local el 24/12/2026 sobre el commit `2ef316d`; no se repitieron tras las correcciones posteriores ([evidencia](../../acceptance/evidence/design-04-real-local.json)); alcance y bloqueos, en [ROADMAP](../ROADMAP.md).

## 7. Integración de Países

`apps/shell/vendor/gi-common-reference/` copia sin cambios los módulos de dominio desde un commit (`PROVENANCE.json`, con sha256; `npm run vendor:countries` actualiza). `apps/shell/src/modules/countries.ts` los compone dentro del Shell: la composición de la página es nueva, porque la original administra su propia sesión, marca e idioma. La copia se retira cuando GI-COMMON-REFERENCE publique su pantalla como módulo (`ModuleView`).
