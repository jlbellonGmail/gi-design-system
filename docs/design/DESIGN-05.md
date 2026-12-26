# DESIGN-05 — Módulos enchufables

Estado: implementado para desarrollo, pendiente de aprobación humana. Requisitos, plan y tareas en `specs/004-design-05-modules/`. No es una aprobación para producción.

## 1. Qué es

El catálogo decide qué módulos existen; el superadmin GI, dónde están habilitados; el rol, qué puede hacer cada persona. El servidor resuelve y autoriza; la página muestra lo concedido.

## 2. Manifiesto (contrato 1.1 de `@gi/shell`, compatible con 1.0)

Cada entrada de `apps/shell/catalog.json`:

| Campo | Contenido |
| --- | --- |
| `id`, `version`, `contract` | Identificador, versión `x.y.z` y contrato del Shell. |
| `title`, `description`, `icon`, `shortcuts` | Textos `es`/`en`, ícono y accesos directos. La ruta es `/m/<id>`. |
| `platforms` | `web`, `android`, `ios`. Solo la web se ejecuta hoy. |
| `dependencies` | `{ id, minVersion }`: misma versión mayor y no anterior. |
| `actions` | `{ id, roles }`; `"*"` es cualquier rol del tenant. |
| `defaultEnabled` | Estado mientras nadie lo cambió; sin el campo, deshabilitado. |

El código se sigue incluyendo en el build: `apps/shell/src/modules.ts` asocia cada identificador con su carga. Un manifiesto inválido, incompatible, repetido o en un ciclo queda fuera y se informa.

Un módulo está disponible si está habilitado en todo GI y en la organización, declara la plataforma, el rol tiene alguna acción y sus dependencias están disponibles. Las reglas están en `@gi/shell/rules` (`createCatalog`, `resolveModules`).

## 3. Administración y autorización

- **Superadmin GI:** correos de `GI_SHELL_SUPERADMINS`, comparados en el servidor con el que verificó el proveedor de identidad. Sin la variable no hay superadmin (con datos de ejemplo, `superadmin@gi.example`). Necesita pertenecer a alguna organización para iniciar sesión.
- **API:** `GET|POST /api/shell/admin/modules` y `GET /api/shell/admin/audit`. Sin sesión, 401; sin ser superadmin, 403 sin datos; revisión desactualizada, 409.
- **Pantalla:** `/admin/modules`, parte del Shell. Lista las organizaciones conocidas; cualquier otra se puede escribir.
- **Módulos:** cada petición relee membresía, disponibilidad y acción de la ruta.

## 4. Estado y auditoría

`.cache/shell-state/modules-<identidad>.json` (`GI_SHELL_MODULES_STATE`, o `:memory:`). Revisión, habilitaciones y auditoría (quién, cuándo, módulo, alcance, antes y después). Se escribe en un temporal y se renombra antes de aplicar. Un archivo dañado detiene el arranque. `demo:shell:stop` no lo borra. Deshabilitar no borra datos ni preferencias.

## 5. Límites antes de producción

- Un solo proceso: no sirve para varias instancias. Pasar estado y auditoría a la base de datos.
- La auditoría crece sin rotación y solo el proceso la protege: quien escriba el archivo puede alterarla. La API muestra las últimas 200 entradas.
- La lista de superadmins es configuración del operador, sin alta ni baja desde el Shell ni registro de sus cambios.
- El superadmin se reconoce por el correo que entrega el proveedor. Con identidad `branding` no se probó, ni se comprobó que Supabase Auth exija verificar el correo: confirmarlo antes de poner direcciones reales en `GI_SHELL_SUPERADMINS`.
- Siguen los riesgos de DESIGN-04 §4.
- `@gi/shell/rules` se consume compilado: tras cambiarlo, `npm run build:shell`.

## 6. Verificación

`npm test` (reglas, API, aislamiento, concurrencia, persistencia) y `npx playwright test apps/shell` (activar y desactivar en dos tenants: menú, ruta directa y operación).
