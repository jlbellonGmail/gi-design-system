# 004 — DESIGN-05: Módulos enchufables

Status: implementing

human_gate: required (autorización global de superadmin)

## Contexto y objetivo

El Shell (DESIGN-04) compone una lista fija de módulos y decide su disponibilidad con una función en código. DESIGN-05 la reemplaza por un catálogo con manifiestos versionados que un superadmin GI habilita globalmente y por tenant, sobre la definición de [ROADMAP](../../docs/ROADMAP.md) («Diseños posteriores», DESIGN-05) y los límites de [DESIGN-04](../../docs/design/DESIGN-04.md) §5. Incluye los seis hallazgos bajos de DESIGN-04 aceptados el 25/12/2026.

Usuarios: superadmin GI (habilita módulos); personas de un tenant (ven y usan los habilitados); equipos que publican módulos (declaran un manifiesto).

## Requisitos funcionales

Catálogo y manifiesto

- RF-1. THE SYSTEM SHALL describir cada módulo con un manifiesto versionado: identificador, versión, versión de contrato del Shell, textos en `es` y `en`, plataformas (`web`, `android`, `ios`), dependencias con versión mínima, acciones con los roles que las permiten y accesos directos. La ruta de un módulo no se declara: es `/m/<id>`, derivada del identificador (contrato de DESIGN-04), y cada acceso directo apunta dentro de ella.
- RF-2. IF un manifiesto es inválido, repite un identificador, usa otro contrato mayor o participa en un ciclo de dependencias, THEN THE SYSTEM SHALL excluirlo, informar el motivo y seguir operando.
- RF-3. THE SYSTEM SHALL considerar disponible un módulo para un tenant, rol y plataforma solo si está habilitado globalmente y en ese tenant, declara la plataforma, el rol tiene al menos una acción y todas sus dependencias están disponibles en una versión compatible.

Administración y autorización

- RF-4. THE SYSTEM SHALL permitir consultar y cambiar habilitaciones y leer la auditoría solo a una identidad que el servidor reconozca como superadmin GI; IF no lo es, THEN THE SYSTEM SHALL responder sin datos. Sin configuración explícita no hay superadmin.
- RF-5. THE SYSTEM SHALL autorizar cada operación de un módulo en el servidor según sesión, pertenencia vigente, disponibilidad del módulo y acción que el rol permite.
- RF-6. WHEN se deshabilita un módulo, THE SYSTEM SHALL rechazar su siguiente operación protegida, quitarlo del menú, del inicio y de sus rutas en la siguiente comprobación de la página, y dejar sin efecto los módulos que dependen de él sin cambiar su habilitación guardada.
- RF-7. WHEN se vuelve a habilitar, THE SYSTEM SHALL restaurar el módulo y sus dependientes con la configuración anterior; deshabilitar no borra datos ni preferencias.
- RF-8. THE SYSTEM SHALL registrar cada cambio de habilitación con quién, cuándo, módulo, alcance (global o tenant), valor anterior y nuevo, sin credenciales; el registro solo crece.
- RF-9. THE SYSTEM SHALL conservar habilitaciones y auditoría entre reinicios; IF el estado guardado está dañado, THEN THE SYSTEM SHALL negarse a arrancar.
- RF-10. IF dos cambios parten de la misma revisión del estado, THEN THE SYSTEM SHALL aplicar uno y rechazar el otro sin perder el primero.
- RF-11. THE SYSTEM SHALL ofrecer al superadmin una pantalla en el Shell con el catálogo, el estado global y por tenant, el motivo de cada indisponibilidad y la auditoría.

Hallazgos de DESIGN-04

- RF-12. WHEN otra pestaña avisa un cambio antes de que la marca esté lista, THE SYSTEM SHALL aplicar la marca del tenant.
- RF-13. WHEN un reintento en Países vuelve a fallar, THE SYSTEM SHALL dejar el foco en el control de reintento.
- RF-14. WHILE los datos de países son de ejemplo, THE SYSTEM SHALL decirlo en la página, comprobado por una prueba propia de ese texto.
- RF-15. WHEN el foco sale del panel de preferencias o se pulsa Escape en cualquier parte, THE SYSTEM SHALL cerrarlo, sin que tape un control enfocado.
- RF-16. WHEN se revoca una membresía, THE SYSTEM SHALL negar el tema de ese tenant en la siguiente petición.
- RF-17. IF el cuerpo de una petición supera el límite, THEN THE SYSTEM SHALL responder 413.

## Requisitos no funcionales

- RNF-1. WCAG 2.2 AA (axe), teclado, foco visible y reflow a 320 px en la pantalla de administración.
- RNF-2. Aislamiento: ninguna respuesta a un usuario de tenant revela otros tenants, sus habilitaciones ni la auditoría.
- RNF-3. CSS solo con tokens; cero dependencias nuevas; sin secretos en repositorio, registros ni estado guardado.
- RNF-4. El contrato de `@gi/shell` crece de forma compatible (1.x): los módulos 1.0 siguen válidos.

## No objetivos

- Menú con grupos y niveles (DESIGN-06), grilla (07), formularios (08).
- Cargar código de módulos en tiempo de ejecución o desde terceros: el código se incluye en el build.
- Persistencia en Supabase, migraciones, `gi-dev` o producción.
- Ejecución en Android o iOS: el manifiesto declara plataformas; solo la web se ejecuta.

## Supuestos (aprobados por José Luis con el plan, 25/12/2026)

- S1. Superadmin GI: con identidad `branding`, una lista de correos que define el operador (`GI_SHELL_SUPERADMINS`), vacía por defecto; con datos de ejemplo, un usuario ficticio dedicado.
- S2. Persistencia: un archivo JSON local del Shell, detrás de una interfaz de almacenamiento reemplazable. La persistencia en base de datos queda para antes de producción.
- S3. Un módulo nuevo nace deshabilitado; Países conserva su disponibilidad actual como estado inicial.

## Criterios de aceptación

- RF-1 a RF-3: pruebas de `packages/shell/test/`.
- RF-4 a RF-10, RF-16 y RF-17: pruebas de `apps/shell/test/`.
- RF-6, RF-7, RF-11 a RF-15 y RNF-1: pruebas de navegador en `apps/shell/e2e/`. Entrega: activar y desactivar un módulo en dos tenants y comprobar menú, ruta directa y operación protegida.
- El entorno oficial de las pruebas web es el CI Linux.
- Revisión independiente.
