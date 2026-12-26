# 003 — DESIGN-04: GI Shell web

Status: implementing

## Contexto y objetivo

Portal web común del ecosistema GI sobre la base v0.1.0, con la pantalla de Países de GI-COMMON-REFERENCE integrada como primer módulo. Arquitectura y contratos: [DESIGN-04](../../docs/design/DESIGN-04.md).

Usuarios: personas de un tenant GI que entran al portal; equipos que publican módulos.

## Requisitos funcionales

Sesión y autorización (backend)

- RF-1. WHEN una persona envía credenciales válidas, THE SYSTEM SHALL abrir una sesión de servidor identificada solo por una cookie `HttpOnly` y `SameSite=Strict`, sin entregar al navegador el token del proveedor de identidad.
- RF-2. WHEN la persona cierra sesión, THE SYSTEM SHALL cerrarla en el proveedor y en el servidor; IF el proveedor no confirma el cierre, THEN THE SYSTEM SHALL conservar la sesión y permitir reintentar.
- RF-3. WHILE una sesión está inactiva más que el límite o superó su vida máxima, THE SYSTEM SHALL rechazar toda operación protegida y el navegador SHALL mostrar «sesión vencida» sin datos anteriores.
- RF-4. THE SYSTEM SHALL comprobar en el servidor, en cada operación protegida, sesión, pertenencia vigente al tenant activo y disponibilidad del módulo para ese tenant y rol.
- RF-5. IF una petición nombra un tenant distinto del activo (tema) o un contexto de sesión anterior (datos), THEN THE SYSTEM SHALL rechazarla sin datos.
- RF-6. IF una petición de cambio de estado no es JSON de mismo origen, o el `Host` no está permitido, THEN THE SYSTEM SHALL rechazarla.
- RF-7. WHILE se superan los intentos de inicio de sesión permitidos, THE SYSTEM SHALL responder 429.

Portal

- RF-8. THE SYSTEM SHALL ofrecer selector de los tenants autorizados (el cambio se hace solo al confirmarlo con su botón; si falla, se informa y se conserva el anterior), cabecera con la marca del tenant activo, página de inicio con accesos directos, navegación y rutas.
- RF-9. WHEN cambia el tenant o se cierra la sesión, THE SYSTEM SHALL cancelar las peticiones en curso, desmontar el módulo y borrar su contenido, logo y tema antes de mostrar el estado nuevo.
- RF-10. WHEN se abre directamente una ruta protegida sin sesión, THE SYSTEM SHALL pedir inicio de sesión y volver a esa ruta interna después; IF el módulo no está disponible para el tenant, THEN THE SYSTEM SHALL informarlo sin cargarlo.
- RF-11. THE SYSTEM SHALL aplicar la marca publicada del tenant con `@gi/theme-engine`, y el tema GI cuando no hay marca o no puede cargarse, informándolo.
- RF-12. THE SYSTEM SHALL ofrecer idioma (`es`, `en`), tema (sistema, claro, oscuro), contraste, movimiento y densidad, y recordarlos sin guardar datos personales.
- RF-13. THE SYSTEM SHALL mostrar estados de carga, error con reintento, sesión vencida y ausencia de módulos.
- RF-14. IF un módulo o una extensión opcional falta o falla, THEN THE SYSTEM SHALL conservar operativo el resto del portal.
- RF-15. THE SYSTEM SHALL montar la pantalla de Países con el contrato, la fuente, las columnas, la búsqueda y la tabla del consumidor, con filtros, estados y solo lectura.
- RF-16. THE SYSTEM SHALL identificar en la interfaz cuándo los datos o la identidad son de ejemplo.

Contratos

- RF-17. THE SYSTEM SHALL publicar `@gi/shell` con los contratos de módulo, contexto, navegación y extensión versionados, y rechazar un módulo incompatible o duplicado sin detener el portal.

## Requisitos no funcionales

- RNF-1. WCAG 2.2 AA (axe) en claro, oscuro y alto contraste; teclado y foco visible; reflow a 320 px.
- RNF-2. CSS del Shell solo con tokens: sin colores literales.
- RNF-3. Tipografías y Lucide aprobados, servidos localmente; cero licencias pagas.
- RNF-4. Sin secretos en el repositorio, en registros ni en evidencias.
- RNF-5. No cambia los paquetes publicados en v0.1.0, ni `gi-dev`, ni producción, ni repositorios hermanos.

## No objetivos

- Habilitación de módulos por superadmin, catálogo y dependencias (DESIGN-05).
- Grupos, niveles, colapso y variantes de menú (DESIGN-06).
- DataGrid (07), formularios (08), favoritos (10), notificaciones (11), panel de marca (12).
- Despliegue productivo.

## Criterios de aceptación

- RF-1 a RF-7: pruebas del servidor en `apps/shell/test/`.
- RF-8 a RF-16 y RNF-1: pruebas de navegador en `apps/shell/e2e/` en Chromium, Firefox y WebKit. El entorno oficial de aceptación es el CI Linux (decisión humana del 25/12/2026 para este hito).
- RF-17: pruebas de `packages/shell/test/`.
- RNF-2: prueba estática. RNF-3: gate G11 incluyendo el bundle del Shell.
- Demo reproducible: `npm run demo:shell` y `npm run demo:shell:stop`.
- Revisión independiente.
