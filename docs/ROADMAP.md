# Roadmap y seguimiento

Fuente única del estado del proyecto. Las seis etapas E0–E5 provienen de la sección 17 de [DESIGN-03](design/DESIGN-03.md), con su numeración original y sin cambios de alcance. Actualizado: 24/12/2026.

Estados: **Hecha** (la salida verificable de DESIGN-03 tiene evidencia ejecutada), **Parcial** (lo implementado tiene evidencia y falta una parte del alcance), **Bloqueada** (falta un acceso, un entorno o una decisión externa). Ninguna etapa se declara cerrada mientras tenga integración o validación pendiente.

## Resumen

| Dato | Valor |
| --- | --- |
| Etapa actual | **DESIGN-04 — GI Shell web** (posterior a E0–E5): terminado para desarrollo. Aprobado por José Luis e integrado en `develop` el 25/12/2026 (PR #9, `e89af6e`); no está en `main` ni en una release (ver «DESIGN-04»). **Cierre web de DESIGN-03: terminado.** Integrados en `develop` con merge commit el 14/12/2026: este repositorio (PR #3, que incluye el PR #2, `6dc222d`) y el consumidor (gi-common-reference#20, `27189dc`); después, el PR #4 (`e52c51a`) y el PR #5 (`27a3194`) ([integración](../acceptance/evidence/design-03-integration.json)). Release [`v0.1.0`](https://github.com/jlbellonGmail/gi-design-system/releases/tag/v0.1.0) publicada desde `main` el 24/12/2026, solo para desarrollo. |
| Hechas | E0, E1, E2 y E3 (4 de 6). |
| Parciales | E4: solo falta el consumidor de una versión previa publicada (G09), diferido a DESIGN-14. E5: falta validar iOS/SwiftUI en un Mac, diferido a DESIGN-15. |
| Próximo paso | DESIGN-05 en curso en `feature/design-05-modules` (`specs/004-design-05-modules/`, plan aprobado por José Luis el 25/12/2026), incluidos los seis hallazgos bajos de DESIGN-04. Las revisiones formales, con su veredicto y la revisión cubierta, están en `specs/002-implementacion-e1-e5/reviews.jsonl` (las de DESIGN-04, en `specs/003-design-04-shell/reviews.jsonl`). |
| Bloqueos reales | El control `product` de AI-NATIVE en GI-COMMON-REFERENCE depende de publicar el PR de plataforma jlbellonGmail/ai-native#200 en una versión estable y adoptarla; ese PR espera a que #190 (v4.1.0) entre en `develop`, porque el check `ai-native/trusted-acceptance` lo exige. iOS (DESIGN-15) y la comparación entre releases (DESIGN-14) quedan diferidos. Ver «Modelo de ramas» para AI-NATIVE. |
| Último commit de referencia | Se consulta con `git log -1`; no se copia aquí para no desactualizarlo. |

## Tres planos que no se mezclan

| Plano | Qué es | Estado |
| --- | --- | --- |
| Arquitectura aprobada | DESIGN-03 rev. 0.2, aprobada por José Luis con tres correcciones: DTCG 2025.10 completo, ubicación definitiva en D:\Proyectos\gi-design-system y fuente estratégica DESIGN-01. La identidad visual (DESIGN-02) se aprobó el 10/12/2026 ([registro](design/DESIGN-02-APROBACION.md)). | Aprobada. |
| Preparación operativa | Repositorio privado, respaldo, AI-NATIVE v4.0.2 con perfil `static-site`, validación documental. Evidencia en [ESTADO-ENTREGA](design/ESTADO-ENTREGA.md). | Completada. |
| Implementación | Tokens, resolver, motor, branding, piloto y adaptadores. | PR #1, #3, #4 y #5 fusionados en `develop`. Las integraciones y validaciones pendientes no quedan acreditadas por la fusión. |

Los controles de AI-NATIVE acreditan la plataforma adoptada y la integridad de la adopción; no prueban el Theme Engine, DTCG ni WCAG. `validate-design.mjs` valida ejemplos e integridad documental.

## Etapas

| n | Etapa | Salida verificable (DESIGN-03 §17) | Estado | Qué falta |
| --- | --- | --- | --- | --- |
| 1 | E0 — esta etapa | Propuesta revisable y estado real, sin publicar un motor ficticio. | Hecha | — |
| 2 | E1 — contrato y build | Matriz normativa completa en PASS + build reproducible + cuatro temas GI accesibles. | Hecha | — |
| 3 | E2 — motor web | Dos marcas simultáneas, cuatro contextos de color y pruebas de aislamiento/cambio/fallo. | Hecha | — |
| 4 | E3 — branding | Aislamiento por tenant y publicación accesible, atómica y auditable, en backend existente. | Hecha | Desplegada y probada en Supabase **gi-dev** con membresías de core: 9/9 en gi-dev, en la réplica descartable y en CI Linux ([evidencia](../acceptance/evidence/e3-gi-core-gi-dev.json)); la contraseña de la API alcanza solo `gi_branding` ([exposición](../acceptance/evidence/e3-api-role-exposure.json)) y solo como el usuario de un token que Auth acepta, con su sesión viva (006 a 009). Decidido el 13/12/2026: despliegue con la sesión del CLI del operador y API como servidor de desarrollo hasta el Shell. Integrada en `develop` con el PR #3 (`6dc222d`) ([integración](../acceptance/evidence/design-03-integration.json)). |
| 5 | E4 — consumidor piloto | Consumo del paquete real, accesibilidad y compatibilidad con versión previa, en un módulo GI. | Parcial | Módulo GI real hecho: pantalla de Países de GI-COMMON-REFERENCE con el artefacto instalado, `[REAL]` 4/4 y `[SIMULADO]` 41/42 en tres navegadores (1 omisión declarada de axe en Firefox) ([evidencia](../acceptance/evidence/e4-countries-consumer.json)). Falta solo la versión previa publicada (G09), diferida a DESIGN-14. |
| 6 | E5 — nativo | Build/test en su entorno y declaración honesta de capacidades. | Parcial | Kotlin, Swift (Linux) y Compose en emulador Android verificados. iOS/SwiftUI preparado y **sin validar**: requiere un Mac autorizado. |

## Evidencia por etapa

### E0

- Repositorio privado `jlbellonGmail/gi-design-system`, publicado y verificado.
- AI-NATIVE v4.0.2: checksums, atestación, revocaciones, verificador oficial y gate L3 en PASS ([ESTADO-ENTREGA](design/ESTADO-ENTREGA.md)).
- `node scripts/validate-design.mjs`: 10 PASS, con el alcance de [VERIFICACION.json](design/VERIFICACION.json).

### E1

- `@gi/dtcg`: procesador propio DTCG 2025.10. Suite oficial: Format 220/220 y Resolver 30/30. Evaluados antes de decidir: Terrazzo 2.11.0 (190/220, 22/30) y Style Dictionary 5.8.0 (99/220, sin Resolver).
- G01: 173 enunciados de las especificaciones vendorizadas; 153 PASS con pruebas ejecutadas, 3 MAY no soportados con motivo, 4 no aplicables con motivo (ningún MUST) y 13 informativos.
- `@gi/theme-build`: ownership por capa, convenciones, colisiones (CSS/Kotlin/Swift), independencia de ejes en las 64 permutaciones, contraste sobre el sRGB emitido y manifiesto con SRI.
- Paleta GI aprobada (spec 001, revisión independiente APPROVED de ese incremento): seis primitivos exactos, variantes derivadas con `npm run palette:gi`, Crimson con texto blanco (5,88:1) en claro y oscuro.
- Borde de la acción principal (`sys.color.action.primary.border`): delimita el control con ≥ 3:1 contra las superficies (WCAG 1.4.11) sin cambiar el primitivo. En GI claro es el mismo Crimson; en oscuro, brand.400 (#ff6f70, 6,01:1 sobre Graphite), porque el relleno Crimson mide 2,76:1 contra Graphite.
- G09: la línea base 0.1.0 (no publicada) se reescribió con la paleta; la diferencia actual es aditiva (un token y un export nuevos, 0 cambios incompatibles).

### E2

- `@gi/theme-engine` (sin dependencias): artefactos verificados por sha256, hojas construibles con conteo de referencias, commit atómico, la última solicitud gana, fallback a la última revisión válida del tenant o al bundle GI, portales y shadow roots, preferencias y SSR puro. `loadAsset` re-hashea los logos contra el manifiesto.
- Playwright en Chromium, Firefox y WebKit: dos marcas simultáneas y anidadas, cuatro contextos contra el oráculo JSON, 30 cambios rápidos de tenant, integridad, cancelación, fallas de red, dispose, CSP estricta y fallback sin JS.
- G10 (Chromium, Windows): motor ≈4,5 KiB gzip (4635 B en la candidata v0.1.0; presupuesto 8 KiB); p95 del cambio precargado con 1.000 nodos por debajo de 50 ms (valor de cada corrida en `acceptance/evidence/g10-performance.json`).

### E3

- `@gi/branding`: ThemeSpecV1 validada, generador `gi-seed-v1`, borrador, preview sin publicar, publicación atómica de revisiones inmutables, rollback por puntero y auditoría append-only. RLS FORCE e inmutabilidad en PGlite y PostgreSQL 16 (concurrencia real con seis conexiones: job `postgres`).
- **Supabase real, local** (`supabase@3.5.0`, MIT; stack en puertos 554xx, sin cuenta ni servicio pago):
  - Auth: sesión por contraseña, token verificado por Auth en cada solicitud, cookie HttpOnly.
  - PostgreSQL: el servicio corre como `authenticated` con los claims del usuario; las políticas exigen tenant de sesión **y** membresía (`gi_tenant_member`), y escritura solo para `branding-admin`. La prueba falsifica el actor ante el servicio y la base igual rechaza. PostgREST anónimo y autenticado no lee el esquema de branding.
  - Storage: bucket privado `gi-tenant-assets`, una carpeta por tenant, lectura por membresía y escritura por `branding-admin`; la URL pública no sirve logos.
  - `packages/branding/test/supabase.ci.ts`: 3/3 local y en el job `supabase` del CI. Usuarios ficticios (`*.example`) con contraseñas aleatorias que no se versionan.
- **Logos por tenant**: SVG o PNG de hasta 256 KiB. El SVG lo lee `saxes` 6.0.0 (parser XML estricto, ISC) y se acepta solo si el XML está bien formado y cada elemento, atributo y regla CSS está en una lista blanca: sin scripts, eventos, entidades, CDATA, instrucciones de proceso, `data:`, referencias externas ni escapes o at-rules en CSS; PNG validado por chunks. **Uso admitido: solo como imagen** (`<img>`, imagen CSS, URL de objeto), con tipo propio, `nosniff` y CSP `sandbox`. **No se admite incrustar el SVG en el documento** (innerHTML, DOMParser hacia el documento): en línea, el `<style>` y los `id` de un logo legítimo compartirían reglas e ids con la página y el parser HTML puede leer distinto del XML; la garantía para ese uso no se da. Los SVG con metadatos de editor (`inkscape:`, `sodipodi:`, `rdf:`) se rechazan: exportar como SVG simple. La validación anterior, por expresiones regulares, aceptaba escapes CSS, `/onload=` y atributos sin comillas (hallazgo 3 de la revisión formal); direccionados por sha256, tabla `theme_asset` inmutable con RLS, manifiesto con `assets` (esquema y motor en paridad), servidos con su tipo, `nosniff` y CSP `sandbox`. Pruebas de servicio, PGlite, Supabase y navegador.
- **Backend GI existente, Supabase `gi-dev`** (variante GI core, `packages/branding/migrations/gi-core/`):
  - Membresías y roles de `core` sin cambios de esquema. El permiso `branding:manage` define al administrador de marca. `gi_branding.member_role()` y `my_memberships()` son SECURITY DEFINER de `gi_branding_core_reader`, un rol sin LOGIN que nadie puede asumir y que hereda `authenticated`, así que leen core bajo sus propias políticas. Desde la migración 008 el usuario sale solo del token de acceso, verificado por Auth: ver «Identidad verificable» abajo. Su `search_path` es `pg_catalog, pg_temp` (migración 005): la revisión independiente encontró, y una prueba confirmó, que con `search_path = ''` el esquema temporal de la sesión se busca primero para los tipos y permitía ejecutar código propio con los privilegios del dueño.
  - Las tablas de branding están en el esquema `gi_branding`, que PostgREST no expone. El bucket privado es `gi-branding-assets`.
  - La API se conecta como `gi_branding_api`, que no tiene privilegios propios y solo puede hacer `SET ROLE gi_branding_runtime` (migraciones `004_runtime_scope.sql` y `005_definer_hardening.sql`, 13/12/2026). `gi_branding_runtime` solo tiene privilegios sobre las seis tablas de `gi_branding`, bajo las mismas políticas, y sobre las dos funciones de membresía. `authenticated` conserva solo `EXECUTE` de `member_role()`, que usan las políticas de Storage. Cada migración verifica el estado resultante en la misma transacción. La conexión usa TLS estricto con la CA raíz de Supabase fijada: SHA-256 `80:70:25:AD:…:CA:FA`, vence en 2031. La huella se fijó en el primer uso y el 13/12/2026 se verificó por un segundo canal: coincide con la CA `prod-ca-2021.crt` que Supabase distribuye públicamente (`caVerification` en la evidencia).
  - Despliegue: `npm run gi-core:deploy -- --target gi-dev` (`--plan` solo informa). Para revertir: `npm run gi-core:undeploy -- --target gi-dev --test-data` o `--all` (sin flags solo simula).
  - Validación previa en una réplica descartable de las seis tablas de `core` (`test/fixtures/gi-core-replica.sql`). `scripts/gi-core/contract-check.mjs` confirma, en solo lectura, que la réplica coincide con gi-dev.
  - `packages/branding/test/gi-core.ci.ts` cubre dos tenants de prueba:
    - membresías desde core;
    - rol de API sin privilegios propios: su única membresía es `gi_branding_runtime`, por SET y sin herencia; `authenticated`, `service_role` y `gi_branding_core_reader` rechazados;
    - con claims falsificados, `gi_branding_runtime` solo alcanza `gi_branding`: core, auth, storage y `SET ROLE authenticated` rechazados; `authenticated` sin tablas de `gi_branding`;
    - tipos sombreados en `pg_temp` (`text`, `uuid`, `bool`, `jsonb` con un CHECK que lanza excepción) no alteran las funciones SECURITY DEFINER;
    - borrador, vista previa, publicación, rechazo por contraste, conflicto de revisión, rollback y auditoría;
    - RLS ante actores falsificados;
    - logos en Storage aislados;
    - PostgREST cerrado;
    - membresía, tenant, perfil o rol inactivos en core: revocación inmediata y restauración;
    - escritura cruzada directa en la base (tenant de la fila distinto del de la sesión, o tenant ajeno): rechazada por RLS.
    - identidad tomada solo de un token verificado (008), con dos tenants ficticios: el administrador de B, con la contraseña de la API y el `sub` y el `session_id` de una sesión viva del administrador de A, no obtiene nada; tampoco con su propio token válido y los claims de A, con el payload de A bajo la firma de B, con un payload inventado ni con tokens malformados (incluido un intento de inyección de encabezados). El logout termina el acceso al instante, también para un token ya verificado y guardado en caché. Siguen 006 y 007 sobre la sesión verificada: ventana (bordes de 55 y 61 min, `refreshed_at` en UTC con cualquier TimeZone), `not_after` y refresh real. Con Auth inalcanzable no hay identidad ni error (réplica local). Ni el rol de la API ni el runtime leen `auth.sessions`, llaman a `session_user_id()`, alcanzan la extensión `http` ni leen o escriben la caché o el endpoint. Endurecimiento de 009: un `http.timeout_msec = 1` fijado por quien llama no llega a la petición; una transacción de solo lectura obtiene la identidad con un token aún no verificado; la decisión sobre la respuesta de Auth es verdadera solo para un 200 con el id del token, y falsa (nunca NULL) para `{}`, `null`, `[]`, sin cuerpo, no JSON, id nulo u otro usuario, 401, sin payload, sin `role`, `role` `service_role`, otra audiencia o un token de cliente OAuth (`client_id`). Mutaciones que la prueba mata: en 008, el camino por claims abierto a cualquier rol de sesión y la verificación con Auth omitida; en 009, la comparación sin `coalesce`, el timeout sin fijar en la función y la escritura de la caché sin tolerar solo lectura. Los tipos de `pg_temp` no capturan la verificación: la prueba de dominios de 005 corre ahora con un token sin verificar (recorre la llamada a Auth, `auth_accepts()` y la caché) y cubre también `bytea`, `integer`, `timestamptz`, `interval` y `float8`; con `pg_temp` primero en `session_user_id()` o en `auth_accepts()` falla (mutaciones muertas). Funciones y operadores no se buscan nunca en `pg_temp`.
    - actor atado a la identidad (010): por el rol de la API, `created_by` (borradores, revisiones, logos), `updated_by` (puntero activo) y el `actor` de la auditoría deben nombrar al usuario del token verificado (su id o su email); el email de otro usuario, un nombre inventado o nada se rechazan, el propio se acepta. La fila de un logo debe apuntar al objeto de su propio tenant y asset. El rol de la API conserva solo `statement_timeout=8s` y el límite de 30 conexiones, que el deploy restablece (medido manualmente: tras cambiar el rol su contraseña y sus valores, el deploy los restituye). En rojo sin 010: la base aceptó como `created_by` el email del administrador de B. Mutaciones muertas: sin el trigger de la auditoría y sin el vínculo de `storage_path`. 011 (revisión de seguridad de 010): la comparación ya no es NULL para un usuario sin email (`actor_matches()`, que en 010 dejaba pasar cualquier actor; probada con 7 casos); una edición conserva el creador (otro admin del tenant puede editar un borrador, como antes, pero `created_by` no se reescribe); `session_replication_role`, que saltearía los triggers, es de superusuario y ningún rol de branding, `authenticated`, `service_role` ni `postgres` puede fijarlo (medido en local y gi-dev; la prueba lo exige para la API y runtime); el trigger corre también bajo dominios sombreados en `pg_temp`; el deploy restituye también los valores por base de datos (probado) y vuelve a aplicar la contraseña solo ante `28P01`. 012: un email vacío no coincide con un actor vacío. Mutaciones muertas de 011: la comparación de 010 sin guardas, sin la regla de edición y con `pg_temp` primero en el trigger.
  - Resultados: 10/10 en `local` y 10/10 en `gi-dev` con 008 a 012 y la verificación de revisiones (14/12/2026). En rojo antes de cada migración: sin 006, un `sub` falsificado sin sesión era administrador, veía 6 revisiones y escribía; sin 007, una sesión cuyo último token había vencido seguía valiendo; sin 008 (con 007 aplicada), el administrador de B con la contraseña de la API y solo el `sub` y el `session_id` de A obtuvo administrador de A, vio sus revisiones (9 en local, 33 en gi-dev) y escribió (transacción revertida); con 008, nada en ambos. Con 008, una respuesta 200 de Auth sin `id` dejaba la verificación en NULL y no la rechazaba (comprobado en SQL); 009 lo cierra. CI Linux: ver la evidencia. Demo conjunta con 008 sobre gi-dev: una corrida `e2e:real` 4/4; en otras cuatro fallaron 1 o 2 casos, siempre esperando el conteo del catálogo de Reference, también en CA-1, que no inicia sesión: no es atribuible a 008. Causa no demostrada: el registro de red midió peticiones a Reference de unos 10 s y una 502 del proxy, sin una sonda de control en esa ventana. Por la pantalla, login, sesión, logout y el mismo token después da 401.
  - Contraseña del rol de API: solo viaja un verificador SCRAM-SHA-256 y el archivo de secreto se escribe después de que el rol lo acepta. Una conexión remota exige TLS con la CA fijada; sin CA, la API solo acepta loopback.
  - Exposición medida en gi-dev (`scripts/gi-core/exposure.mjs`, solo lectura; [evidencia](../acceptance/evidence/e3-api-role-exposure.json)): antes de 004, la contraseña de `gi_branding_api` alcanzaba lo mismo que `authenticated`, 48 relaciones en 8 esquemas (core, crm, persons, tenants, storage, entre otros). La conexión de PostgREST (`authenticator`) alcanza eso y además `anon` y `service_role`, que saltea RLS; la afirmación previa de «misma superficie que PostgREST» era inexacta. Después de 004 y 005: 6 relaciones (tablas y vistas), todas en `gi_branding`; ejecuta tres funciones SECURITY DEFINER: las dos de membresía y `public.rls_auto_enable`, un trigger de eventos que no se puede invocar directamente; el resto de las funciones que alcanza son INVOKER de `btree_gist`; sin `CREATE` en ningún esquema. gi-dev tuvo 004 sin 005 durante aproximadamente una hora; explotarlo requería la contraseña de la API, que solo existe en `~/.gi/gi-dev/`.
  - **Identidad verificable (migraciones 006 a 009, 13/12/2026).** Hasta 005, `gi_branding_runtime` confiaba en los claims que fija la API: con su contraseña se podía actuar como cualquier usuario dentro de branding. 006 y 007 ataron la identidad a una sesión viva de Auth dentro de la vida del token, pero seguían leyendo `sub` y `session_id` de los claims, que fija quien tiene la contraseña: la revisión de seguridad lo marcó y la prueba con dos tenants lo confirmó en local y en gi-dev. Desde 008 la API entrega a la base el token de acceso (parámetro de transacción `gi_branding.access_token`) y `gi_branding.session_user_id()` toma la identidad solo de ese token, después de que Auth lo acepta (`GET /auth/v1/user`, que verifica firma ES256, vencimiento y sesión). La llamada sale de la base con la extensión gratuita `http` (pgsql-http). Encima siguen 006 y 007: sesión viva del mismo usuario, dentro de la ventana y de `not_after`. Los claims siguen llegando a las políticas de `core`: el resultado es la intersección de la identidad del token con lo que `core` deja ver al usuario de los claims, así que nunca supera lo del usuario del token (claims ajenos con un token propio dan nada, probado).
    - Cómo se acota `http`: instalada por `supabase_admin`, sus funciones quedan ejecutables por PUBLIC y el deployer no puede revocarlo. Vive sola en el esquema `gi_branding_private`, sin USAGE para nadie más que el deployer (verificado en la migración y en la prueba): ningún otro rol puede nombrarla. La URL de Auth y la clave publicable (ambas públicas) están en una tabla de ese esquema; la URL debe ser HTTPS, salvo el gateway del stack local por su red Docker. El token llega a la petición solo si son tres segmentos base64url de hasta 8 KiB (sin inyección de encabezados).
    - Costo y fallas: Auth se consulta solo para un token no vencido de una sesión viva dentro de la ventana (comprobada antes en `auth.sessions`). Un token aceptado se guarda cinco minutos en una caché del esquema privado, por SHA-256 del token, que solo escribe el deployer; la escritura es tolerante, así que una transacción de solo lectura igual obtiene la identidad (009). Un rechazo se recuerda solo en la transacción: las políticas no repiten la llamada por cada fila, pero un token nuevo, que se fabrica gratis, es otra llamada. Si Auth no responde (4 s), no hay identidad.
    - Revisión independiente de 008 (13/12/2026), CHANGES_REQUESTED, corregido en 009 y medido: (1) la respuesta 200 sin `id` daba NULL y pasaba: ahora la decide `gi_branding_private.auth_accepts()`, que devuelve verdadero o falso; (2) opciones de la petición: pgsql-http 1.6 solo expone `http.timeout_msec` y `http.keepalive` como parámetros de sesión (medido en local y en gi-dev), el primero le gana a `CURLOPT_TIMEOUT_MS` (medido), y ambos quedan fijados en la función; la verificación TLS está activa por defecto (gi-dev rechaza un host equivocado y un certificado autofirmado, medido) y se fija explícitamente; las redirecciones se siguen y no se pueden desactivar en 1.6 (medido); (3) ni `anon`, ni `authenticated`, ni `service_role` tienen privilegios en el esquema privado (medido: los privilegios por defecto de Supabase son solo de `public`); 009 los revoca de forma explícita y verifica todos los privilegios de las tablas y funciones propias del esquema; `exposure.mjs` lo mide por rol; (4) el filtro del token no depende de `standard_conforming_strings`; (5) la caché tolera solo lectura; (8) audiencia: se exige `role` y `aud` `authenticated` y se rechaza un token con `client_id` (cliente OAuth); falla cerrada, revisable si un cliente OAuth debe administrar marcas. Segunda revisión (009): APPROVED, con tres LOW atendidos: redirecciones (medido, arriba), caché previa a 009 (en gi-dev, 0 entradas vigentes de 106 al revisar: vencen en 5 min) y captura por `pg_temp` (prueba extendida).
    - Storage: sus políticas del bucket de logos llaman a `member_role()` con claims que Storage verificó con el JWT. Solo cuando el usuario de sesión es `supabase_storage_admin` (no se puede cambiar sin superusuario) la identidad sale de esos claims, con las mismas comprobaciones de 006 y 007.
    - Alternativas evaluadas (revisión de seguridad del 13/12/2026): ES256 implementado en PL/pgSQL con `numeric` (criptografía propia, lenta y sin revocación); cambiar la firma de todo gi-dev a RS256 para verificar RSA en SQL (afecta a todo el proyecto); HMAC de la API con otro secreto (atestigua a la API, no a Auth; un host comprometido forja a cualquiera); Vault o pgsodium (solo guardarían ese secreto); `pgjwt` (solo HMAC); una función con dueño `supabase_auth_admin` (`postgres` no es miembro, medido); exponer branding por PostgREST (contradice el esquema no expuesto); que el Shell inyecte la identidad (no alcanza sola). Se eligió `http` hacia Auth: gratuita, sin secreto nuevo ni criptografía propia, y verifica el token real y la revocación.
    - Revisión publicada por fuera del servicio (cerrado el 14/12/2026): la base no compila temas. Por eso, quien tenga la contraseña de la API y un token real de administrador puede insertar por SQL una revisión que no pasó el control de contraste y mover el puntero. Ahora el servicio sirve, activa o restaura una revisión solo si se cumplen tres condiciones: su spec guardada es válida para su tenant y su revisión; al recompilarla pasa todos los gates, contraste incluido, con los logos revalidados como al subirlos; y da exactamente el manifiesto y los artefactos guardados, byte a byte. Si no verifica, la API responde 404, el consumidor usa el tema base de GI y el servidor registra el motivo: una vez por veredicto determinista, y en cada petición los que no lo son. Un fallo durante la compilación de la verificación (por ejemplo, un logo que Storage no devuelve) retiene la revisión solo en esa petición, y la siguiente vuelve a verificarla. Un fallo de la base fuera de la compilación responde 500 con una referencia. Un logo que no pasa el control tampoco se cachea, así que cada lectura de esa revisión falsificada la recompila; el costo queda en el tenant de quien la falsificó. La caché es LRU de 512 filas y comparte la verificación entre peticiones paralelas. Pruebas en memoria y PGlite:
      - marca amarilla bajo un manifiesto válido (rechazada por `CONTRAST_FAILED`);
      - CSS editado bajo su manifiesto genuino;
      - manifiesto alterado con sus artefactos genuinos;
      - falsificación coherente compilada fuera de línea con un SVG con `<script>` insertado sin el control de subida;
      - fila agregada a una revisión ya verificada;
      - fallo transitorio de Storage.

      En `local` y en `gi-dev`, la marca amarilla por SQL con el token real del administrador de A, en una transacción revertida: se comprueba que no queda fila y que la revisión legítima con logo se sirve. Cinco mutaciones muertas: sin verificación, sin la comparación de manifiesto, sin la de bytes, sin revalidar logos y cacheando los fallos transitorios. Alcance: la garantía vale para quien lee a través del servicio. En la variante `gi-core` es el único camino, porque PostgREST no expone `gi_branding` (probado). La variante Supabase local de demostración concede lectura directa a `authenticated`. Consecuencia: una revisión de otro catálogo de tokens no se sirve hasta republicarla; hoy todas son 0.1.0.
    - Riesgo residual tras 010–012 y la verificación de revisiones, para decisión humana (evidencia en `e3-gi-core-gi-dev.json`). La contraseña de la API más el `sub` y el `session_id` de otra persona ya no alcanzan: hace falta un token de esa persona que Auth acepte, lo que equivale a tener su sesión. Quedan:
      1. Con la contraseña de la API se puede cambiar esa contraseña o los valores de sesión del rol (PostgreSQL lo permite; el límite de conexiones no). La API queda caída hasta el próximo deploy, que lo restituye; no da identidad ni datos. No se puede prohibir en PostgreSQL. Afecta a este diseño de despliegue: la custodia de la contraseña es del entorno de desarrollo y el despliegue productivo es DESIGN-04 a 06.
      2. Cada token falsificado contra una sesión viva ajena cuesta una llamada de la base a Auth (hasta 4 s), acotada por 30 conexiones. Solo alcanza a quien ya tiene la contraseña de la API. No es exclusivo de desarrollo.
      3. Las redirecciones de Auth se seguirían: pgsql-http 1.6 no permite desactivarlas. Solo importa con el Auth de gi-dev comprometido; el libcurl de gi-dev no está medido. No es exclusivo de desarrollo.
      4. Si Auth no responde no hay identidad (falla cerrada). Es una propiedad del diseño, no un defecto.
      5. La cookie de sesión no lleva `Secure`: los servidores de desarrollo escuchan solo en 127.0.0.1 por HTTP. Solo desarrollo; HTTPS llega con DESIGN-04 a 06.
      Cerrado el 14/12/2026: los errores de la base y de arranque ya no llegan al cliente (500 con una referencia; el detalle queda en el registro del servidor; un arranque fallido se reintenta), el 413 llega al cliente y cada respuesta se identifica con `x-gi-service: gi-branding-api; stage=development`. La rotación del 13/12/2026 sigue vigente. El logout cierra la sesión en Auth: solo un 2xx o un 403 cuentan como cerrada; ante cualquier otra respuesta la API responde 502 y conserva la cookie.
    - Auditado sin hallazgo: el event trigger `public.rls_auto_enable` de gi-dev (SECURITY DEFINER de `postgres`) solo actúa sobre tablas nuevas de `public`, descarta `pg_temp%` y usa `object_identity` ya entrecomillado; runtime no tiene CREATE en ningún esquema.
  - En gi-dev quedan dos tenants ficticios con cuatro usuarios `@e3-prueba.gi.example`. Las contraseñas están fuera del repositorio, en `~/.gi/gi-dev/`.
- Decidido por José Luis el 13/12/2026: (1) el despliegue en gi-dev usa la sesión existente del CLI de Supabase del operador. Un rol de base de datos acotado no puede aplicar estas migraciones en Supabase alojado: `storage.objects` pertenece a `supabase_storage_admin` (ni `postgres` es miembro), y 003 y 004 crean roles y otorgan membresías; solo las aplica la API de administración (`supabase db query --remote`). Ver `deployRoleAnalysis` en la evidencia; (2) la API de branding sigue como servidor de desarrollo (`scripts/gi-core/serve.mjs`) hasta su alojamiento en el Shell (DESIGN-04 a 06).
- Integración: ver [design-03-integration.json](../acceptance/evidence/design-03-integration.json) (CI run 49200112793 sobre `d2cf6f6`, revisiones cubiertas y comparación del vendor).

### E4

- `apps/pilot` instala `@gi/tokens`, `@gi/theme-engine` y `@gi/components` desde tarballs de `npm pack`. Datos de negocio ficticios.
- Componentes: botón primario, secundario, ícono, deshabilitado y **acción peligrosa** (`.gi-button--danger`: contorno con tokens de estado, identificada por texto, ícono y descripción); campo con error enlazado; tabla ARS/USD con `Intl`; diálogo con retorno de foco.
- Demo:
  - Textos de interfaz en es-AR, en, ar, he y ja (dirección y tipografía según escritura); cada opción «Sistema» indica a qué resuelve.
  - Cada control tiene una ayuda que explica su efecto.
  - Sección de movimiento con la duración real del tema (400 ms; 0 ms con movimiento reducido).
  - Catálogo **GI-COMMON-REFERENCE** consumido por su API pública de solo lectura (país y monedas en el idioma elegido; sin traducción en el catálogo se informa, no se inventa). Proxy con lista blanca: GET, tres búsquedas, solo `locale_id`. Los valores del catálogo se escapan (son datos externos) y una respuesta incompleta se informa como no disponible, nunca se muestra a medias. `npm run reference:up` levanta el servicio según su runbook (contenedor propio, roles, alembic, release PREP v1.0.0) sin modificar su repositorio. Su vida está acotada: se apaga solo a las 4 h (`--ttl <min>`, 0 = sin límite) y al terminar detiene su contenedor; `npm run reference:down` limpia lo que deje un corte forzado y `node scripts/reference/local.mjs status` lo advierte.
  - Administración de marca: login Supabase real, carga de logo y logo publicado verificado (`npm run demo:supabase`); el modo por defecto conserva PGlite con sesión simulada.
- Playwright + axe-core (WCAG 2.2 AA) en tres navegadores, local y CI: tres marcas en cuatro contextos y diálogo; teclado; reflow a 320 px; espaciado de texto; RTL y japonés; motion; forced-colors; acción peligrosa en cuatro contextos; idioma; dos marcas a la vez; preferencias; publicación y rollback; rechazo por contraste; aislamiento de API y logos.
- Pruebas omitidas, con su motivo real (el informe anterior las atribuía todas a forced-colors, y era incorrecto):
  - forced-colors: solo Chromium emula `forced-colors`; Firefox y WebKit la omiten (2).
  - G10 rendimiento: se mide una vez en el navegador de referencia (Chromium); Firefox y WebKit la omiten (2).
  - `[REF]` catálogo real: se ejecuta una vez, en Chromium, contra el servicio GI-COMMON-REFERENCE; Firefox y WebKit la omiten (2), y CI también la omite en Chromium porque no levanta el servicio (1). Con tres navegadores en paralelo, las pausas del loopback local superaban su margen. No es un escenario de gate: el consumidor (respuesta como datos, respuesta incompleta, degradación) y el proxy se prueban en los tres navegadores con la API simulada (G07).
  - Total: 6 omitidas localmente con el servicio arriba; 7 en CI.
- **Módulo GI real**: pantalla de Países de GI-COMMON-REFERENCE (`web/`, spec `008-countries-web`, rama `feature/008-countries-web`).
  - Consume `GET /v1/countries` con su contrato vigente (`status`, `region_id`, `subregion_id`, `locale_id`), además de Regions, Subregions y Locales para los filtros y nombres. Ofrece búsqueda local, idioma `es`/`en` y estados de carga, vacío y error con reintento.
  - La tabla es semántica, de solo consulta y provisional hasta DESIGN-07: GI DataGrid reemplaza solo `table.ts`; la fuente y las columnas estables se conservan.
  - El Design System se instala desde tarballs de `npm run pack:consumer`, verificados contra `SHA256SUMS` y la procedencia de un commit limpio. El build rechaza los enlaces.
  - La marca publicada del tenant de la sesión llega desde el servicio E3 sobre gi-dev, con fallback al tema GI.
  - Pruebas:
    - `[SIMULADO]` 41 PASS y 1 omitida en Chromium, Firefox y WebKit: axe WCAG 2.2 AA en datos (claro y oscuro), vacío, error y sesión; teclado y reflow a 320 px. La omisión es axe en el estado de error en Firefox: Firefox 1572 cierra el proceso de la página bajo seis reglas ARIA de axe, en Windows y Linux.
    - `[REAL]` 4/4: 249 países del release PREP v1.0.0. Además, publicar una revisión nueva y restaurarla se refleja en la pantalla, y el aislamiento con viewer de A da 403 al tema de B.
    - CI Linux `web.yml` en el consumidor: 27/27 unitarias y 41 + 1 omitida (run 49062172434, commit `27bb986`).
  - Demo conjunta: `npm run demo:countries -- --web <gi-common-reference/web>` inicia en segundo plano y devuelve `http://127.0.0.1:4180/countries/`; `npm run demo:countries:stop` detiene en orden inverso solo lo que inició, verifica procesos y puertos y conserva los datos (contenedor de Reference detenido, no borrado; gi-dev intacto).
  - No usa `GET /v1/countries/{country_id}`: la entrega usa el formulario de filtros, que es una de las dos opciones del paso 2.
- Falta: probar un consumidor de una versión previa (G09). Diferido a DESIGN-14 porque todavía no hay ninguna versión publicada.

### E5

- Emisores Kotlin/Swift con tipos de soporte compartidos. Oráculo independiente del emisor: 1278 comprobaciones por lenguaje; control negativo de siete tipos de valor.
- Kotlin 2.4.21 (JVM) y classpath Android 35: PASS. Swift 6.4.3 en Ubuntu (WSL local y CI): PASS.
- **Jetpack Compose** (`apps/android/gi-compose`; AGP 8.7.3, Kotlin 2.1.0, Compose BOM 2024.12.01): compila los `.kt` generados sin copiarlos. Tres pruebas instrumentadas en el emulador local (AVD `gi-api31`, API 31 x86_64): el botón renderiza relleno, borde y superficie de los tokens en los cuatro contextos (píxeles leídos de la pantalla), con 4,5:1 de etiqueta y 3:1 de borde; identidad aprobada; motion reducido. Toolchain: Temurin 21 (GPLv2+CE), Gradle 8.11.1 (sha256 publicado), SDK y emulador de Android. `node scripts/native/android.mjs`.
  - Windows: el antivirus local inspecciona TLS. Gradle confía en el almacén de Windows solo para descargas, y las pruebas corren con `am instrument` porque el canal gRPC/TLS de UTP se corta («Failed to receive the UTP test results» con todas las pruebas en PASS).
  - CI no corre el emulador (el job nativo valida Kotlin y Swift); la evidencia de Compose es local.
- **iOS/SwiftUI**: paquete `apps/ios` (SwiftPM, `GiSwiftUI`: mapeo, `ButtonStyle`, lectura de contraste y movimiento del sistema) y XCTest. El mapeo sin SwiftUI compila y pasa 13/13 en Linux dentro de G08. SwiftUI, XCTest en iOS y el simulador requieren macOS: **BLOCKED** sin un Mac autorizado. No se usan runners macOS de GitHub (consumen minutos pagos en repos privados).

## Gates G01–G12

`node scripts/gates/run.mjs` borra la evidencia anterior, ejecuta todo y escribe `acceptance/evidence/gates.json` con el commit. PASS solo si cada escenario obligatorio tiene una prueba ejecutada en PASS; PARTIAL si un requisito no tiene prueba; BLOCKED si falta un runner o una aprobación. Si el árbol cambia durante la corrida, la evidencia queda marcada como no limpia y G12 lo informa.

Modo que no modifica la evidencia: `node scripts/gates/isolated.mjs <comando>` ejecuta cualquier paso (por ejemplo `node scripts/gates/isolated.mjs node scripts/native/run.mjs`) con `GI_EVIDENCE_DIR` en un directorio temporal. Sirve para verificar sin cambiar la revisión que `sdd review validate` evalúa.

### Candidata v0.1.0 (`release/v0.1.0`, actualizada el 23/12/2026)

Mediciones locales sobre `4b5e042` (árbol limpio; Windows 11, Node 26.12.1; [gates.json](../acceptance/evidence/gates.json)): ese commit agrega el validador SVG con `saxes` y los registros documentales a la cabeza `b504259`, que ya incluía el PR #7. Reemplazan las de `7a5216f`, anteriores al PR #7. Se repitió la corrida completa porque el código cambió en `@gi/branding`; de la evidencia de CI se reutilizan solo los runs de commits cuyo código es el vigente (ver abajo).

- **Toolchains locales (G08).** La primera corrida dio G08 FAIL: el cache local de toolchains estaba incompleto (`kotlinc/bin` y `lib` vacíos, `jvm.cfg` ausente en el JDK y Gradle sin `lib`). Se restauraron desde sus releases oficiales con el sha256 publicado (Kotlin 2.4.21, Temurin 21.0.13.1+2, Gradle 8.11.1); la causa de la pérdida no está identificada. Con eso, G08 repite Kotlin, Swift, control negativo, classpath Android y Compose en el emulador (3 pruebas instrumentadas) en PASS, y queda **BLOCKED solo por iOS/SwiftUI**.
- **Navegadores locales.** La primera corrida de `4b5e042` falló en una prueba de G06 por timeout (forced colors, Chromium); la segunda, en tres pruebas por timeout (Firefox y WebKit) y distintas de la primera. Las tres de la segunda pasan en los tres navegadores al correrlas solas (12/12). No se corrió una sonda de control durante esas ventanas: la causa ambiental (pausas del loopback de Windows, ver «Pendientes reales») es consistente con lo ya medido, pero **no está demostrada para estas corridas**. `gates.json` conserva la corrida con fallas: G06 38/41 y G07 45/47 locales son FAIL registrados; la aceptación de G05–G07 es la del CI Linux, por decisión humana del 12/12/2026.

| Gate | Local (`4b5e042`) | CI Linux |
| --- | --- | --- |
| G01–G04, G10 (41,9 ms de p95, presupuesto 50), G11 | PASS | — |
| G05 | PASS (55/55) | PASS (55/55) |
| G06 | **FAIL 38/41**: 1 timeout; 2 omisiones de forced colors fuera de Chromium | PASS (39/41, las 2 omisiones de forced colors) |
| G07 | **FAIL 45/47**: 2 timeouts (47 pruebas: 4 nuevas del validador de logos) | PASS (53/53 sobre `05b9354`; 51/51 sobre `d90c42f`; 50/50 sobre `e3848f1`) |
| G08 | **BLOCKED: falta iOS/SwiftUI en un Mac** (DESIGN-15). Kotlin, Compose y Swift en Linux pasan. | — |
| G09 | **PARTIAL: no hay versión previa publicada para comparar** (DESIGN-14). Esta release será esa base. | — |
| G12 | BLOCKED: solo por la aprobación humana; la parte técnica pasa 19/19 y el árbol estaba limpio | — |

**CI de la candidata:** run de push 51488057759 sobre `e3848f1` (el commit con los gates locales y el validador SVG): cinco jobs en verde y Playwright 119 PASS, 7 omitidas, 0 fallas y 0 inestables ([ci-acceptance](../acceptance/evidence/ci-acceptance-51488057759.json)); y run 51491879789 sobre `d90c42f` (con la corrección de la cookie malformada y la spec): cinco jobs en verde, G05 55/55, G06 39/41, G07 51/51 ([ci-acceptance](../acceptance/evidence/ci-acceptance-51491879789.json)). y run 51535648109 sobre `05b9354` (las correcciones de cierre del 24/12/2026): cinco jobs en verde, G05 55/55, G06 39/41, G07 53/53 ([ci-acceptance](../acceptance/evidence/ci-acceptance-51535648109.json)). Los commits posteriores solo agregan documentación y evidencia; cada revisión formal valida además el run de push de su propio commit.

Fuera de este repositorio sigue pendiente **el control `product` de AI-NATIVE en GI-COMMON-REFERENCE, que sigue en FAIL**. Depende de ai-native#200, que espera a #190 (v4.1.0). La release no lo declara cumplido.

**Correcciones de cierre (24/12/2026).** La revisión formal 8a66d5d5 (APPROVED sobre `2ae74b3`) dejó tres hallazgos LOW sin corregir; se corrigieron aquí, con pruebas que fallan sin el cambio, y requieren una revisión formal nueva (ver «Pendientes reales»): (1) `scripts/dev-server.mjs` responde 404, no 500, ante un `%` mal formado en una ruta estática (`apps/pilot/test/dev-server.test.mjs`); (2) el comentario obsoleto de la migración 001 ya describe las variantes `supabase` y `gi-core` (las migraciones se registran por nombre, no por huella); (3) la variante local de Storage no ataba `theme_asset.storage_path` a su fila. **No se demostró una fuga entre tenants**: leer un objeto ajeno exige un token que Storage acepte para esa carpeta, y el servicio re-hashea el contenido contra el id del logo. Aun así faltaba defensa en profundidad: ahora el servicio rechaza una fila cuyo `storage_path` no sea `<tenant>/<asset>.<ext>` (falla sin el cambio con un almacén permisivo) y `migrations/supabase/003_asset_path_bound.sql` agrega la misma restricción que `gi-core/010` (`packages/branding/test/storage-path.test.ts`; la restricción corre en CI contra Supabase local, no la probé aquí contra Storage real). Un dato previo que ya viole la regla hace fallar la migración 003 en lugar de ignorarse.

La candidata incluye el PR #7 (`d119dea`: una revisión escrita por SQL sin pasar el contraste no se sirve), integrado en `develop` y traído a la candidata con el PR #8 (`579e7bf`), ambos el 14/12/2026. Su revisión de seguridad la hizo un agente sin nonce de `sdd review`, así que no es una revisión formal; la formal de la candidata completa es la de este PR (ver «Pendientes reales»).

### Entorno de aceptación de las pruebas web (decisión humana del 12/12/2026)

José Luis autorizó usar el CI Linux como entorno de aceptación de las pruebas web de este candidato (G05, G06 y G07), en lugar de exigir una corrida verde en la estación Windows con pausas de loopback. La decisión no aprueba el PR, la release, iOS ni los escenarios omitidos, y no cambia otros criterios. Detalle y alcance: spec 002, «Decisión humana sobre el entorno de las pruebas web».

`node scripts/gates/ci-acceptance.mjs --run <id> [--sha <rev>]` verifica el run antes de usarlo y juzga G05–G07 con los mismos criterios que el runner local (`scripts/gates/criteria.mjs`): run `push` del commit exacto, todos los jobs en verde, checkout de ese commit en cada job, comandos requeridos en el workflow de ese commit, Playwright con `retries: 0` en los tres navegadores y reporte que nombra commit y run. Un run `pull_request` (prueba un commit de merge) o un SHA distinto dan FAIL.

| Gate | CI Linux, run 48867320159 sobre `4a318a5` | Corrida local sobre `1e2babb` (se conserva) |
| --- | --- | --- |
| G05 | PASS (55/55; 7 escenarios: 6 en los tres navegadores y precedencia de preferencias en Node) | FAIL (54/55, timeout en WebKit) |
| G06 | PASS (39 PASS; forced colors solo en Chromium, 2 omisiones) | PASS |
| G07 | PASS (40/40; 10 escenarios, incluidos RLS en Node y aislamiento en los tres navegadores) | FAIL (39/40, timeout en WebKit) |

El mismo run: cinco jobs en verde, Node 372/372, Supabase 3/3, PostgreSQL 16 1/1 y Playwright 119 PASS, 7 omitidas, 0 fallas, 0 inestables. Evidencia: `acceptance/evidence/ci-acceptance-48867320159.json`. `4a318a5` difiere de `79f8e5b` solo en `reviews.jsonl`. El run del PR (48867331241, commit de merge con `develop`) falló en el intento 1 al descargar `postgres:16` de Docker Hub, antes de las pruebas; con solo los jobs fallidos reintentados, el intento 2 dejó los cinco jobs en verde.

Lo que las omisiones **no** acreditan: forced colors en Firefox y WebKit (no la emulan); G10 fuera de Chromium; y la integración con el servicio GI-COMMON-REFERENCE real (`[REF]`), que CI no levanta.

### Corrida local

Resultado histórico del candidato `1e2babb`. `acceptance/evidence/gates.json` ya no lo contiene: ahora tiene la corrida de la candidata v0.1.0 (arriba), y los FAIL de esta tabla quedan respaldados por `acceptance/evidence/environment-loopback.json` (Windows 11, Node 26.12.1, árbol limpio): 372 pruebas de Node en PASS; navegadores, 126 pruebas: 117 PASS, 7 omitidas y 2 fallas.

| Gate | Corrida local | Motivo cuando no es PASS |
| --- | --- | --- |
| G01–G04, G06, G10, G11 | PASS | — |
| G05 | FAIL (54/55) | WebKit, «preferences persist per tenant and survive reload»: timeout por pausa del loopback local (ver abajo). |
| G07 | FAIL (39/40) | WebKit, «two brands at once»: el mismo timeout, en el mismo minuto. |
| G08 | BLOCKED | Solo iOS/SwiftUI: requiere un Mac autorizado. Pasan Kotlin y Swift (1278/1278 cada uno; el control negativo detecta 7 de 7), classpath Android 35, mapeo SwiftUI en Linux (13/13) y Compose en el emulador (3/3). |
| G09 | PARTIAL | No existe una versión publicada anterior para probar un consumidor previo. |
| G12 | BLOCKED | Solo por la aprobación humana final. La parte técnica pasa 15/15. |

Las dos fallas no se declaran PASS. Evidencia de que son del entorno y no del código:

- Datos verificables: `acceptance/evidence/environment-loopback.json`, con cada falla y las pausas medidas en su ventana (sonda: `scripts/diagnostics/loopback-probe.mjs`).
- Un servidor de control trivial, ajeno al código y consultado cada 500 ms durante la corrida, registró pausas de 10 a 20 s y conexiones fallidas. Las dos pruebas corrieron entre 17:38:07 y 17:39:07 UTC, el minuto de mayor concentración de pausas. Sin carga, el mismo control dio 0 pausas en 240 consultas.
- El trace de la prueba de G05 muestra que `themes/index.json` y tres manifiestos, archivos estáticos pequeños del servidor local, tardaron unos 20 s en responder.
- Las mismas pruebas, solas en WebKit, pasaron 8 de 9 veces; la novena coincidió con otra pausa medida.
- En CI (Linux), sobre el mismo commit `1e2babb` (run 48824509457, job de navegadores): 119 PASS, 7 omitidas y 0 fallas en Chromium, Firefox y WebKit.

Las dos corridas de `npx playwright test` en la validación formal de AI-NATIVE (`sdd review validate`) también fallaron: 4 y 3 pruebas, otras distintas y todas timeouts, con 18 y 30 pausas medidas. Están registradas como FAIL.

Dos corridas anteriores sobre el mismo commit, con más carga (stack Supabase y servicio de referencia encendidos), dieron 7 y 9 fallas, todas por timeout. En una de ellas el control registró 66 pausas de más de 1 s en unos 30 minutos, que empezaron durante G01, antes de los navegadores. Sus resultados no se versionan: la evidencia registrada es la de la última corrida.

## Modelo de ramas

- `develop` existe desde `origin/main` (480514d) y el PR #1 apunta a `develop`. El CI corre en `main`, `develop`, `milestone/**`, `feature/**`, `maintenance/**` y `release/**`.
- Conflicto con AI-NATIVE: el perfil `static-site` de v4.0.2 declara `gitModel.integrationBranch: "main"`. Las `overrides` del lock solo alcanzan `core/{agents,models,security-policy}` y ningún release estable (v3.4.3, v4.0.1, v4.0.2) admite `develop`. No se editaron archivos administrados.
- Efecto comprobado: las ramas de trabajo cumplen `branchNamePattern`; `l3 --base origin/develop --require-base` pasa; solo el preflight fallaría con `develop` como rama actual.
- Resolución soportada pendiente: un release estable de AI-NATIVE con perfil o override de rama de integración, adoptado con `ai-native upgrade`. Documentarlo aquí no cambia el gate.
- Protección de rama: GitHub responde 403 en repos privados sin plan pago; no se contrata. El gate humano depende del procedimiento.

## Pendientes reales

| Pendiente | Etapa | Nota |
| --- | --- | --- |
| Consumidor de una versión previa | E4 (G09) | Diferido a DESIGN-14. La primera release quedará como base de comparación. |
| Mac autorizado | E5 (G08) | Diferido a DESIGN-15 para `swift test` en macOS, SwiftUI y el simulador iOS. |
| Release de AI-NATIVE con `develop` | — | Ver «Modelo de ramas». |
| Texto íntegro de DESIGN-01 | — | Fuente estratégica original (AGENTS.md). La paleta ya no depende de él. |
| Style Dictionary | — | No se adoptó: 99/220 en Format y sin Resolver. La matriz completa la cubre `@gi/dtcg`. |
| Perfil Node de AI-NATIVE | Decisión | En v4.0.2 ningún perfil declara `productTestCommand` para Node/TypeScript; el control `product` del L3 da NOT_APPLICABLE y las pruebas corren en el CI propio. |
| Registro HITL formal de la adopción | — | La aprobación humana fue una autorización explícita, no un evento de AI-NATIVE. |
| Licencias | Continuo | G11 verifica las versiones distribuidas. Herramientas de desarrollo nuevas: supabase 3.5.0 (MIT), Gradle 8.11.1 (Apache-2.0), Temurin 21 (GPLv2+CE), AGP/Compose/AndroidX (Apache-2.0); ninguna se distribuye con los paquetes. |
| Pausas del loopback local (Windows) | Entorno | Bajo carga, el loopback de esta estación se detiene en escalones de unos 10 s (hasta 80 s), y un servidor de control ajeno se detiene a la vez. Hay filtrado de red local activo (Norton Firewall y VPN); la causa no está confirmada y no se modifica software de seguridad del usuario. Deja 1 a 9 fallas por timeout según la corrida. No se agregan reintentos que lo oculten; CI (Linux) no lo presenta. Por decisión humana del 12/12/2026 las pruebas web se aceptan en CI Linux; los FAIL locales se conservan y la causa sigue sin resolver en la estación. |
| Lectura del veredicto en AI-NATIVE v4.0.2 | Informar a AI-NATIVE | Defecto: `sdd review record` toma como veredicto la primera palabra que sigue a la primera línea `VERDICT:`, aunque la frase la niegue. Reproducción observada el 11/12/2026: una respuesta del revisor que pedía cambios y empezaba con «VERDICT: APPROVED no se puede emitir…» quedó registrada y atestada como APPROVED. Esperado: aceptar solo una línea exacta (`VERDICT: APPROVED`, `VERDICT: CHANGES_REQUESTED` o `VERDICT: BLOCKED`, sin texto adicional) y rechazar el registro si no la hay. Mitigación en este repo, sin modificar AI-NATIVE: el registro falso no se versionó (se retiró antes de cualquier commit, con copia como constancia); antes de cada `record` se comprueba que la primera línea del revisor sea exactamente una de esas tres, y después, que el veredicto registrado coincida con ella. |
| AI-NATIVE v4.1.0 | — | Solo como release estable verificada. |
| Release con tag desde `main` | G12 (hecha) | **Publicada el 24/12/2026 como `v0.1.0` (`ff8bfe4`). Aprobada por José Luis el 24/12/2026, exclusivamente para desarrollo** (autorización explícita, no un evento de AI-NATIVE v4.0.2, que no tiene comando para ella; igual que la adopción). Autorizó fusionar el PR #6 a `main` con merge commit, crear el tag `v0.1.0` y publicar la release para desarrollo. No es una aprobación para producción. |
| Revisión independiente formal de la candidata | G12 (hecha) | Reviewer 64b6c6c9 sobre `b504259`: CHANGES_REQUESTED (cuatro hallazgos), registrado como revisión `self` porque esa corrida no tuvo recibo de runtime. Hallazgos 1 (PR #7 documentado como pendiente), 2 (mediciones locales sobre `7a5216f`) y 3 (validador SVG) atendidos en este PR; el 4 (las revisiones de seguridad de 008–012, #5 y #7 no son formales) lo cubre la nueva revisión formal. La formal 8a66d5d5 dio APPROVED sobre `2ae74b3` (tres hallazgos LOW). Las correcciones de `05b9354` cambian código tras esa aprobación y exigieron otra revisión formal. En la primera corrida sobre `50890d2` (nonce 94f06b47) el reviewer dio CHANGES_REQUESTED porque su paquete no traía corridas de validación: generé el paquete antes de correrlas, un error de orden mío. La segunda (nonce 7405f786, con las seis validaciones en PASS) dio APPROVED, pero AI-NATIVE no permite que un run nuevo borre uno adverso de la misma revisión, así que esa revisión quedó en CHANGES_REQUESTED y se repite sobre la revisión siguiente, con las validaciones corridas antes de abrirla. El estado vigente está en `reviews.jsonl` y en `sdd review status`. |
| Aceptación del riesgo residual de E3 | Decisión humana | **Aceptado por José Luis el 24/12/2026 únicamente para `gi-dev`** (servicio de desarrollo, tenants ficticios); no aplica a producción, donde los puntos 2, 3 y 5 se vuelven a decidir en DESIGN-04 a 06. Los cinco puntos: los cinco puntos de «Riesgo residual tras 010–012» (contraseña de la API, costo de llamadas a Auth, redirecciones de pgsql-http, falla cerrada sin Auth, cookie sin `Secure`) para la etapa de desarrollo y `gi-dev`. |
| Alojamiento de la API de branding y riesgos de producción | DESIGN-04 a 06 | Pendiente: la API sigue siendo un servicio de desarrollo; el Shell (DESIGN-04) la consume por HTTP sin alojarla. Antes de producción, cerrar o decidir de nuevo los puntos 2, 3 y 5 del riesgo residual (límite de tasa, redirecciones de `pgsql-http`, cookie `Secure`) y la custodia de la contraseña (punto 1). |
| Control `product` de AI-NATIVE en GI-COMMON-REFERENCE | Externo | FAIL. Depende de ai-native#200, que espera a #190 (decisiones 9 y 10). |

## DESIGN-04 — GI Shell web

Especificación y contratos en [DESIGN-04](design/DESIGN-04.md); requisitos y tareas en `specs/003-design-04-shell/`. Demo: `npm run demo:shell`.

| Pendiente | Nota |
| --- | --- |
| Integración | **Hecha.** José Luis aprobó el cierre el 25/12/2026, **solo para desarrollo**: no autoriza producción ni da por verificadas las integraciones reales pendientes. [PR #10](https://github.com/jlbellonGmail/gi-design-system/pull/10) (`main` → `develop`, release `v0.1.0`) fusionado en `e8ddea3`; [PR #9](https://github.com/jlbellonGmail/gi-design-system/pull/9) fusionado en `e89af6e`. |
| Revisión independiente | **APPROVED** sobre `eb77af5`, sin hallazgos altos ni medios, tras cinco rondas CHANGES_REQUESTED y una BLOCKED por falta de CI ([registro](../specs/003-design-04-shell/reviews.jsonl)). |
| Suite de navegador | **Decidido por José Luis el 25/12/2026:** el CI Linux es el entorno oficial de las pruebas web de este hito. Se conserva el FAIL local sobre `8336550`: 196 pasan, 1 falla (WebKit, `failing services`), con 20 pausas de loopback registradas; repetida sola, 8/8. **La causa no está demostrada.** |
| CI | Verde antes del merge sobre la mezcla de `6382b3b` con `develop` ([run 51874567409](https://github.com/jlbellonGmail/gi-design-system/actions/runs/51874567409)) y después sobre `e89af6e` ([run 51875270494](https://github.com/jlbellonGmail/gi-design-system/actions/runs/51875270494)): cinco jobs, `npm test` 425/425, Playwright 221 PASS y 7 omitidas. |
| Hallazgo bajo: mensaje de otra pestaña durante el arranque | Sexta revisión, lectura de código, sin reproducir: la organización podría quedar sin su marca hasta que cambie la sesión (`apps/shell/src/main.ts`). No bloquea. Aceptado por José Luis el 25/12/2026 como pendiente de desarrollo. **Resuelto en DESIGN-05** (`feature/design-05-modules`), con prueba; pendiente de integrar. |
| Hallazgo bajo: foco tras un reintento fallido en Países | Sexta revisión: si la consulta vuelve a fallar, el foco se pierde (`apps/shell/src/modules/countries.ts`). No bloquea. Aceptado por José Luis el 25/12/2026 como pendiente de desarrollo. **Resuelto en DESIGN-05** (`feature/design-05-modules`), con prueba; pendiente de integrar. |
| Hallazgo bajo: aviso de datos de ejemplo sin prueba propia | Sexta revisión: la prueba de navegador se satisface con el aviso de identidad. No bloquea. Aceptado por José Luis el 25/12/2026 como pendiente de desarrollo. **Resuelto en DESIGN-05** (`feature/design-05-modules`), con prueba; pendiente de integrar. |
| Hallazgo bajo: panel de preferencias abierto al salir el foco | El panel puede tapar un control enfocado (WCAG 2.2, 2.4.11) y Escape solo lo cierra con el foco dentro (`apps/shell/src/main.ts`). No bloquea. Aceptado por José Luis el 25/12/2026 como pendiente de desarrollo. **Resuelto en DESIGN-05** (`feature/design-05-modules`), con prueba; pendiente de integrar. |
| Hallazgo bajo: membresía revocada sin prueba en la ruta de temas | La ruta delega la comprobación en el proveedor y RF-4 se cumple; falta la prueba que impida que un proveedor nuevo la pierda (`apps/shell/server/app.mjs`). No bloquea. Aceptado por José Luis el 25/12/2026 como pendiente de desarrollo. **Resuelto en DESIGN-05** (`feature/design-05-modules`), con prueba; pendiente de integrar. |
| Hallazgo bajo: cuerpo demasiado grande sin respuesta 413 | Con más de 4096 bytes se corta la conexión antes de responder (`apps/shell/server/app.mjs`). No bloquea. Aceptado por José Luis el 25/12/2026 como pendiente de desarrollo. **Resuelto en DESIGN-05** (`feature/design-05-modules`), con prueba; pendiente de integrar. |
| Riesgos antes de producción | DESIGN-04 §4: TLS y cookie `Secure`, sesiones y límite de intentos en memoria, redirecciones de `pgsql-http`, custodia de la contraseña de la API. El Shell es un servicio de desarrollo. |
| Países como módulo publicado por su repositorio | Hoy se integra una copia verificada de sus módulos de dominio (`apps/shell/vendor`). |
| Identidad y datos reales en el Shell | Ejecutado en local el 24/12/2026 sobre `2ef316d`, antes de las correcciones posteriores, y no repetido (Supabase local y API de Reference, 249 países): ingreso, rechazo de tema y cambio a un tenant ajeno (403), usuario sin membresía (403) y cierre de sesión (401). Evidencia: [corrida real local](../acceptance/evidence/design-04-real-local.json) (`scripts/shell/check-real.mjs`). Sin ejecutar: `gi-dev` y la marca publicada de un tenant real en el Shell (los de prueba no tenían publicación y el tema respondió 404). |
| `--reference real` desde un entorno detenido | BLOCKED por el entorno hermano: el `.venv` de Reference no tiene instalado su paquete y el release de `gi-common-reference-prep` no declara `subdivisions`, así que la carga falla. La demo reutiliza la API si ya responde en `:55480`. No se modificaron los repositorios hermanos. |

## DESIGN-05 — Módulos enchufables

Contratos en [DESIGN-05](design/DESIGN-05.md); requisitos y tareas en `specs/004-design-05-modules/`.

| Pendiente | Nota |
| --- | --- |
| Integración | **Pendiente.** Requiere la revisión independiente, el CI en verde y la aprobación de José Luis. Solo desarrollo. |
| Decisiones de José Luis (25/12/2026) | Superadmin GI por lista del operador (`GI_SHELL_SUPERADMINS`); habilitaciones y auditoría en un archivo local. |
| Antes de producción | DESIGN-05 §5: estado en base de datos, varias instancias, protección y rotación de la auditoría, gestión de superadmins. |

## Cierre de DESIGN-03

Los PR #1 (`be56855`) y #3 (`6dc222d`) están integrados en `develop`, y el consumidor gi-common-reference#20 en el suyo (`27189dc`). E0–E3 están hechas y E4 tiene pendiente solo G09, diferido a DESIGN-14. Se liberó desde `main` como `v0.1.0`. El alcance exacto sigue en DESIGN-03 §17. Los diseños posteriores amplían el producto a partir de esa base.

| Paso | Entrega | Evidencia de aceptación | Estado |
| --- | --- | --- | --- |
| 1 de 3 | **E3 — Branding en Supabase GI.** Confirmar el proyecto `gi-dev`, las fuentes de membresía y roles, y cómo se despliega la API. Preparar las migraciones de branding y Storage privado con un rol de despliegue acotado. Validar primero en un entorno descartable. | Dos tenants de prueba. El administrador autorizado carga logo, ajusta tema, guarda borrador, previsualiza, publica y vuelve a la revisión previa. Verificar rechazo entre tenants, control de contraste y auditoría. Repetir las comprobaciones pertinentes tras aplicar en `gi-dev`. | Probado en gi-dev con dos tenants, el rol de la API acotado a branding y la identidad tomada solo de un token que Auth verificó ([E3](../acceptance/evidence/e3-gi-core-gi-dev.json)). Canal de despliegue y alojamiento de la API decididos el 13/12/2026. Integrada con el PR #3 (`6dc222d`). |
| 2 de 3 | **E4 — Primer consumidor en GI-COMMON-REFERENCE.** Integrar una pantalla real de Países a partir de `GET /v1/countries` y `GET /v1/countries/{country_id}`, con un paquete versionado o artefacto instalado del Design System. Usar `locale_id`, `status`, `region_id` y `subregion_id` según el contrato vigente. La marca y las preferencias usan el tenant activo; los datos de Países son globales. Mostrar la marca publicada de E3 y los patrones de UI del piloto. Usar una navegación mínima y un formulario de filtros o detalle de consulta. | La pantalla usa datos reales del contrato de Países, muestra la marca del tenant, permite consultar y aplica el cambio de revisión. La UI de catálogo carece de altas, ediciones y bajas. Probar teclado, acceso, formato localizado, contraste y fallo de API. El ejemplo ARS/USD del piloto conserva su evidencia propia. | Hecho: [E4](../acceptance/evidence/e4-countries-consumer.json). |
| 3 de 3 | **Integración y cierre.** Probar el recorrido completo, registrar evidencia sobre la revisión exacta, revisar el cambio y presentar el candidato para aprobación humana. | CI Linux para web, prueba de integración con Supabase GI y el consumidor real, resultados y pendientes explícitos. Documentar el estado de G12 y el alcance web antes de liberar desde `main` con un tag. | Integrado en `develop` en ambos repositorios (14/12/2026). Release `v0.1.0` y tag publicados el 24/12/2026 (G12, solo desarrollo). |

El piloto actual ya consume la API real de Reference en una prueba y usa Supabase local para branding. La entrega de E4 incorpora el diseño a una interfaz del módulo. Países usa una tabla semántica y accesible de solo consulta, con las columnas y filtros básicos necesarios para el piloto. Su representación es provisional hasta DESIGN-07. La pantalla, el consumo de la API, los identificadores de columnas y la marca se conservan al incorporar GI DataGrid. Las capacidades de configuración, persistencia de vistas y agrupación se implementan una sola vez en DESIGN-07. Los formularios y el Shell completos tienen especificaciones propias. La revisión de licencias exige software abierto compatible con uso comercial o desarrollo propio, con cero licencias adicionales.

## Diseños posteriores propuestos

Cada núcleo se diseña como paquete versionado con contrato público, puntos de extensión, pruebas y un consumidor real. Los módulos declaran capacidades y dependencias. El Shell solo compone las disponibles y el backend aplica las autorizaciones aunque la interfaz oculte el acceso. Si un núcleo opcional falta, desaparecen sus accesos y el resto conserva su comportamiento. Un cambio incompatible de contrato requiere una versión mayor y una vía de migración. Los núcleos visuales usan los tokens y componentes de GI; las reglas de negocio permanecen en sus módulos.

| Diseño | Núcleo | Funciones y primera entrega verificable |
| --- | --- | --- |
| **DESIGN-04** | **Shell** | Marco web común con inicio de sesión, sesión y selector de tenant, cabecera, página de inicio, rutas y accesos directos. Aplica marca, idioma y opciones de accesibilidad. Define dónde se integran módulos, menú, favoritos y notificaciones. Entrega: un portal que carga Países y sigue operativo sin extensiones opcionales. |
| **DESIGN-05** | **Módulos enchufables** | Catálogo, manifiesto versionado, rutas, contribuciones, dependencias, compatibilidad y disponibilidad por plataforma. El superadmin GI habilita globalmente y por tenant; el rol del usuario restringe acciones. Auditoría, desactivación y reactivación sin pérdida de datos ni preferencias. Incluye los seis hallazgos bajos de DESIGN-04 (ver «DESIGN-04»). Entrega: activar y desactivar un módulo en dos tenants y comprobar menú, rutas directas y operaciones protegidas. |
| **DESIGN-06** | **Menú y navegación** | Núcleo consumido por el Shell. Grupos, niveles, títulos, íconos, orden, opción activa, estado colapsado, accesibilidad con teclado y variantes para pantalla chica. Genera navegación a partir del catálogo permitido y localiza sus textos. Entrega: cambiar la presentación del menú desde una sola implementación y comprobar que las rutas y permisos se conservan. |
| **DESIGN-07** | **GI DataGrid** | Búsqueda global y por columna, filtros simples y avanzados, filtros guardados, orden simple y múltiple, agrupación, paginación, visibilidad, reordenamiento, tamaño y fijación de columnas. Cada usuario configura sus columnas y vistas por tenant y grilla, con restauración de valores iniciales. Contemplar totalizadores, formato condicional, estados de carga/error/vacío, teclado, RTL y grandes volúmenes. Contrato de consulta por capacidades del origen y estado portable para Exportar. Entrega: Países de solo consulta, con vistas que se restauran y se mantienen aisladas por usuario y tenant. |
| **DESIGN-08** | **Formularios dinámicos** | Campos declarativos, secciones, valores iniciales, dependencias y visibilidad condicional, validación de campo y cruzada, errores del servidor, campos de solo lectura y permisos. Componentes accesibles, focalización de errores, i18n y disposición adaptable. Entrega: formulario de filtros o detalle de Países y prueba de un formulario editable en un dominio con permisos de escritura. |
| **DESIGN-09** | **Exportar** | Servicio común consumido por la grilla para PDF, XLS y CSV. Evaluar XLSX como formato adicional en la especificación. Exporta únicamente columnas visibles y autorizadas, en su posición actual, con los filtros y el orden de filas de la grilla. Diferenciar página actual y todos los resultados filtrados para que el usuario sepa qué recibe. Aplicar los mismos permisos de lectura, formatos locales y límites de volumen. Entrega: comparar los tres formatos con una vista filtrada que tenga columnas ocultas y reordenadas. |
| **DESIGN-10** | **Favoritos** | Guardar accesos a páginas o vistas, nombrar, reordenar y quitar. Alcance por usuario y tenant. Resolver cada destino según los módulos y permisos vigentes. Entrega: se conserva el favorito al desactivar un módulo, se oculta mientras no tenga acceso y se recupera al rehabilitarlo. |
| **DESIGN-11** | **Notificaciones** | Bandeja, contador de no leídas, acciones para marcar leídas, preferencias, origen por módulo, enlaces con acceso verificado y estados del servicio. Respetar usuario, tenant y permisos de destino. Entrega: el Shell muestra eventos de módulos habilitados y abre solo destinos autorizados. |
| **DESIGN-12** | **Personalización de marca blanca** | Interfaz común para logos, colores permitidos, variantes de tema, contraste, densidad y movimiento. Distinguir la configuración por tenant de las preferencias personales. Usa el servicio E3 para borrador, vista previa, publicación, historial, restauración y auditoría. Entrega: un administrador modifica una marca y se refleja en Shell, menú, grilla y formularios del tenant. |
| **DESIGN-13** | **Referencia visual y experiencia GI Shell** | Diseñar y presentar a José Luis, para su aprobación, una referencia visual integral y profesional del Shell con Países como ejemplo; será la guía de la evolución centralizada de UI/UX de GI. Ver «DESIGN-13». Entrega: referencia presentada y aprobada o devuelta por José Luis. |

Secuencia propuesta: cerrar E3/E4 con Países. Luego diseñar Shell, módulos y menú como un conjunto de contratos y entregar su primera composición. Evolucionar esa pantalla con DataGrid y Exportar, añadir el primer caso de formularios dinámicos y después integrar favoritos, notificaciones y el panel completo de marca blanca. Los números identifican especificaciones y permiten implementar en paralelo lo que ya tenga contratos compatibles.

### DESIGN-13 — Referencia visual y experiencia GI Shell

Agregado por decisión de José Luis (26/12/2026). Sin empezar; su momento de ejecución no está definido.

La referencia contempla:

- menú lateral expandible y reducido, con íconos, grupos y búsqueda;
- cabecera con organización o tenant, avatar y preferencias;
- navegación y área de trabajo;
- login profesional, con espacios previstos para recuperación de contraseña y proveedores de identidad, sujetos a definición funcional;
- espacios previstos para favoritos, notificaciones y chatbot;
- marca blanca, accesibilidad, teclado y adaptación a móvil;
- componentes y contratos reutilizables para los módulos.

Es una referencia visual: DESIGN-13 no implementa las funciones asignadas a DESIGN-06 a DESIGN-12. Se mantienen las decisiones aprobadas (GI Crimson, Inter y Geist Sans, Noto como respaldo, accesibilidad y marca blanca) y no se agregan licencias ni componentes pagos.

**Herramientas a evaluar** (mencionadas en el PDF del video y una adicional propuesta, según José Luis). Ninguna evaluación ni adopción está hecha:

| Herramienta | Para qué se evalúa |
| --- | --- |
| Taste | Composición, jerarquía y referencias visuales. |
| Impeccable | Criterios de diseño y revisión de UI/UX. |
| Skills de Emil Kowalski | Animaciones y microinteracciones útiles. |
| Scroll Craft | Pertinencia para desplazamiento y movimiento. |
| Playwright | Recorridos, capturas y revisión visual en navegador. Hoy `@playwright/test` 1.65.2 (Apache-2.0) ya se usa en desarrollo y CI para pruebas funcionales y de accesibilidad en Chromium, Firefox y WebKit; no se usan capturas ni revisión visual. |
| Frontend Design de Anthropic | Criterios de composición y diseño. |

Antes de adoptar cada una se verifican fuente exacta, versión, licencia compatible con uso comercial y marca blanca, instrucciones, scripts, compatibilidad y costos. La evaluación es acotada y documenta cuáles conviene adoptar y por qué.

### Necesidades pendientes de especificación y asignación

Sin diseño asignado ni decisiones de implementación:

- login avanzado;
- recuperación de contraseña;
- proveedores de identidad;
- chatbot con IA.

Referencias visuales: [Shell WorkWithPlus](https://example.workwithplus.com/LiveDemo_Murray/com.demo.home) y [grilla WorkWithPlus](https://example.workwithplus.com/LiveDemo_Murray/com.demo.personww?3).

### Diseños diferidos por decisión de José Luis

| Diseño | Pendiente de DESIGN-03 | Cuándo retomarlo |
| --- | --- | --- |
| **DESIGN-14 — Compatibilidad entre versiones publicadas** | E4 / G09: probar un consumidor instalado sobre una versión publicada anterior y comparar contratos y comportamiento con el candidato. | Cuando una segunda versión candidata pueda compararse con la primera release publicada. |
| **DESIGN-15 — Validación nativa iOS** | E5 / G08: SwiftUI, XCTest y simulador en macOS. Hasta el 26/12/2026 se numeraba DESIGN-13. | Cuando se habilite el entorno Mac. La evidencia Android y Swift en Linux sigue registrada dentro de su alcance. |

G08 y G09 conservan sus resultados históricos y los pendientes diferidos.

## Reporte de ejecución

Cada ejecución abre y cierra con una línea en este formato:

```
Etapa n de 6 — nombre | paso actual | resultado | siguiente paso
```

«Paso k de M» se usa solo cuando existe un plan concreto para esa ejecución. Las etapas se actualizan en este archivo y en ningún otro.
