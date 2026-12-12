# Roadmap y seguimiento

Fuente única del estado del proyecto. Las seis etapas E0–E5 provienen de la sección 17 de [DESIGN-03](design/DESIGN-03.md), con su numeración original y sin cambios de alcance. Actualizado: 12/12/2026.

Estados: **Hecha** (la salida verificable de DESIGN-03 tiene evidencia ejecutada), **Parcial** (lo implementado tiene evidencia y falta una parte del alcance), **Bloqueada** (falta un acceso, un entorno o una decisión externa). Ninguna etapa se declara cerrada mientras tenga integración o validación pendiente.

## Resumen

| Dato | Valor |
| --- | --- |
| Etapa actual | **Etapa 6 de 6 — E5 nativo**, con E3 y E4 parciales. PR #1 fusionado en `develop` el 12/12/2026; no implica release ni verificación de los pendientes. |
| Hechas | E0, E1 y E2 (3 de 6). |
| Parciales | E3 (falta el backend GI existente), E4 (falta un módulo GI real y una versión previa publicada), E5 (falta validar iOS/SwiftUI en un Mac). |
| Próximo paso | Conciliar el estado y la evidencia tras la fusión del PR #1; avanzar con E3/E4 y planificar Shell y grilla común. Las revisiones formales, con su veredicto y la revisión cubierta, están en `specs/002-implementacion-e1-e5/reviews.jsonl`. |
| Bloqueos reales | Acceso a un módulo GI y al backend GI (Supabase de GI en la nube); un Mac autorizado; un release de AI-NATIVE que admita `develop` como rama de integración. |
| Último commit de referencia | Se consulta con `git log -1`; no se copia aquí para no desactualizarlo. |

## Tres planos que no se mezclan

| Plano | Qué es | Estado |
| --- | --- | --- |
| Arquitectura aprobada | DESIGN-03 rev. 0.2, aprobada por José Luis con tres correcciones: DTCG 2025.10 completo, ubicación definitiva en D:\Proyectos\gi-design-system y fuente estratégica DESIGN-01. La identidad visual (DESIGN-02) se aprobó el 10/12/2026 ([registro](design/DESIGN-02-APROBACION.md)). | Aprobada. |
| Preparación operativa | Repositorio privado, respaldo, AI-NATIVE v4.0.2 con perfil `static-site`, validación documental. Evidencia en [ESTADO-ENTREGA](design/ESTADO-ENTREGA.md). | Completada. |
| Implementación | Tokens, resolver, motor, branding, piloto y adaptadores. | PR #1 fusionado en `develop`. Las integraciones y validaciones pendientes no quedan acreditadas por la fusión. |

Los controles de AI-NATIVE acreditan la plataforma adoptada y la integridad de la adopción; no prueban el Theme Engine, DTCG ni WCAG. `validate-design.mjs` valida ejemplos e integridad documental.

## Etapas

| n | Etapa | Salida verificable (DESIGN-03 §17) | Estado | Qué falta |
| --- | --- | --- | --- | --- |
| 1 | E0 — esta etapa | Propuesta revisable y estado real, sin publicar un motor ficticio. | Hecha | — |
| 2 | E1 — contrato y build | Matriz normativa completa en PASS + build reproducible + cuatro temas GI accesibles. | Hecha | — |
| 3 | E2 — motor web | Dos marcas simultáneas, cuatro contextos de color y pruebas de aislamiento/cambio/fallo. | Hecha | — |
| 4 | E3 — branding | Aislamiento por tenant y publicación accesible, atómica y auditable, en backend existente. | Parcial | Probado sobre Supabase **local** (Auth, PostgreSQL con RLS por membresía y Storage) y PostgreSQL 16. Falta conectarlo al backend GI existente: no hay acceso autorizado a su proyecto. |
| 5 | E4 — consumidor piloto | Consumo del paquete real, accesibilidad y compatibilidad con versión previa, en un módulo GI. | Parcial | Piloto independiente completo (paquetes instalados, axe en tres navegadores, cinco idiomas, catálogo GI-COMMON-REFERENCE). Faltan un módulo GI real y una versión previa publicada (G09). |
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
- G10 (Chromium, Windows): motor ≈4,3 KiB gzip (presupuesto 8 KiB); p95 del cambio precargado con 1.000 nodos por debajo de 50 ms (valor de cada corrida en `acceptance/evidence/g10-performance.json`).

### E3

- `@gi/branding`: ThemeSpecV1 validada, generador `gi-seed-v1`, borrador, preview sin publicar, publicación atómica de revisiones inmutables, rollback por puntero y auditoría append-only. RLS FORCE e inmutabilidad en PGlite y PostgreSQL 16 (concurrencia real con seis conexiones: job `postgres`).
- **Supabase real, local** (`supabase@3.5.0`, MIT; stack en puertos 554xx, sin cuenta ni servicio pago):
  - Auth: sesión por contraseña, token verificado por Auth en cada solicitud, cookie HttpOnly.
  - PostgreSQL: el servicio corre como `authenticated` con los claims del usuario; las políticas exigen tenant de sesión **y** membresía (`gi_tenant_member`), y escritura solo para `branding-admin`. La prueba falsifica el actor ante el servicio y la base igual rechaza. PostgREST anónimo y autenticado no lee el esquema de branding.
  - Storage: bucket privado `gi-tenant-assets`, una carpeta por tenant, lectura por membresía y escritura por `branding-admin`; la URL pública no sirve logos.
  - `packages/branding/test/supabase.ci.ts`: 3/3 local y en el job `supabase` del CI. Usuarios ficticios (`*.example`) con contraseñas aleatorias que no se versionan.
- **Logos por tenant**: SVG o PNG inertes de hasta 256 KiB (lista blanca de elementos y atributos; sin scripts, eventos, entidades, `data:` ni referencias externas; PNG validado por chunks), direccionados por sha256, tabla `theme_asset` inmutable con RLS, manifiesto con `assets` (esquema y motor en paridad), servidos con su tipo, `nosniff` y CSP `sandbox`. Pruebas de servicio, PGlite, Supabase y navegador.
- Falta: conectar al backend GI existente (proyecto Supabase de GI). Sus credenciales son privadas y no se usaron.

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
- Falta: integrar en un módulo GI real (sin acceso autorizado) y probar un consumidor de una versión previa (no existe ninguna publicada).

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

Resultado de cierre del candidato `1e2babb`, registrado en `acceptance/evidence/gates.json` (Windows 11, Node 26.12.1, árbol limpio): 372 pruebas de Node en PASS; navegadores, 126 pruebas: 117 PASS, 7 omitidas y 2 fallas.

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

- `develop` existe desde `origin/main` (480514d) y el PR #1 apunta a `develop`. El CI corre en `main`, `develop`, `milestone/**`, `feature/**` y `maintenance/**`.
- Conflicto con AI-NATIVE: el perfil `static-site` de v4.0.2 declara `gitModel.integrationBranch: "main"`. Las `overrides` del lock solo alcanzan `core/{agents,models,security-policy}` y ningún release estable (v3.4.3, v4.0.1, v4.0.2) admite `develop`. No se editaron archivos administrados.
- Efecto comprobado: las ramas de trabajo cumplen `branchNamePattern`; `l3 --base origin/develop --require-base` pasa; solo el preflight fallaría con `develop` como rama actual.
- Resolución soportada pendiente: un release estable de AI-NATIVE con perfil o override de rama de integración, adoptado con `ai-native upgrade`. Documentarlo aquí no cambia el gate.
- Protección de rama: GitHub responde 403 en repos privados sin plan pago; no se contrata. El gate humano depende del procedimiento.

## Pendientes reales

| Pendiente | Etapa | Nota |
| --- | --- | --- |
| Backend GI existente | E3 | Conectar el adaptador Supabase al proyecto de GI. Requiere acceso autorizado; el código y las migraciones ya están probados en local. |
| Módulo GI real para el piloto | E4 | Requiere elegir el módulo y acceso a su repositorio. |
| Consumidor de una versión previa | E4 (G09) | Se podrá probar con la primera versión publicada. |
| Mac autorizado | E5 (G08) | Para `swift test` en macOS, SwiftUI y el simulador iOS. |
| Release de AI-NATIVE con `develop` | — | Ver «Modelo de ramas». |
| Texto íntegro de DESIGN-01 | — | Fuente estratégica original (AGENTS.md). La paleta ya no depende de él. |
| Style Dictionary | — | No se adoptó: 99/220 en Format y sin Resolver. La matriz completa la cubre `@gi/dtcg`. |
| Perfil Node de AI-NATIVE | Decisión | En v4.0.2 ningún perfil declara `productTestCommand` para Node/TypeScript; el control `product` del L3 da NOT_APPLICABLE y las pruebas corren en el CI propio. |
| Registro HITL formal de la adopción | — | La aprobación humana fue una autorización explícita, no un evento de AI-NATIVE. |
| Licencias | Continuo | G11 verifica las versiones distribuidas. Herramientas de desarrollo nuevas: supabase 3.5.0 (MIT), Gradle 8.11.1 (Apache-2.0), Temurin 21 (GPLv2+CE), AGP/Compose/AndroidX (Apache-2.0); ninguna se distribuye con los paquetes. |
| Pausas del loopback local (Windows) | Entorno | Bajo carga, el loopback de esta estación se detiene en escalones de unos 10 s (hasta 80 s), y un servidor de control ajeno se detiene a la vez. Hay filtrado de red local activo (Norton Firewall y VPN); la causa no está confirmada y no se modifica software de seguridad del usuario. Deja 1 a 9 fallas por timeout según la corrida. No se agregan reintentos que lo oculten; CI (Linux) no lo presenta. Por decisión humana del 12/12/2026 las pruebas web se aceptan en CI Linux; los FAIL locales se conservan y la causa sigue sin resolver en la estación. |
| Lectura del veredicto en AI-NATIVE v4.0.2 | Informar a AI-NATIVE | Defecto: `sdd review record` toma como veredicto la primera palabra que sigue a la primera línea `VERDICT:`, aunque la frase la niegue. Reproducción observada el 11/12/2026: una respuesta del revisor que pedía cambios y empezaba con «VERDICT: APPROVED no se puede emitir…» quedó registrada y atestada como APPROVED. Esperado: aceptar solo una línea exacta (`VERDICT: APPROVED`, `VERDICT: CHANGES_REQUESTED` o `VERDICT: BLOCKED`, sin texto adicional) y rechazar el registro si no la hay. Mitigación en este repo, sin modificar AI-NATIVE: el registro falso no se versionó (se retiró antes de cualquier commit, con copia como constancia); antes de cada `record` se comprueba que la primera línea del revisor sea exactamente una de esas tres, y después, que el veredicto registrado coincida con ella. |
| AI-NATIVE v4.1.0 | — | Solo como release estable verificada. |

## Visión posterior a DESIGN-03: Shell, grilla y formularios

Requisitos expresados por José Luis el 12/12/2026. Son alcance futuro: no alteran ni declaran terminadas las etapas E0–E5.

1. **Cierre verificable de DESIGN-03:** conciliar el estado posterior al PR #1; completar integración del branding con el backend GI y un consumidor GI real. Se difieren iOS/SwiftUI hasta disponer de macOS y la comparación con una versión anterior hasta que exista. Mantener visibles G08/G09 como pendientes, sin acreditarlos.
2. **Shell y módulos enchufables:** definir contratos para módulos visuales y servicios independientes; catálogo y habilitación global por GI, habilitación por tenant y permisos por usuario. El menú y las rutas reflejan las habilitaciones; el servidor también las verifica. Desactivar conserva los datos. Un módulo puede consumir servicios de otro sin obligar a habilitar su pantalla. Referencia visual: https://example.workwithplus.com/LiveDemo_Murray/com.demo.home.
3. **GI DataGrid:** núcleo transversal reutilizable por las interfaces GI, con investigación y prueba funcional propia. Alcance solicitado: búsqueda, filtros simples y avanzados, guardar y personalizar filtros, elegir/ocultar/reordenar/redimensionar/fijar columnas, ordenar y agrupar. Evaluar paginación, totalizadores, formatos condicionales, exportación, accesibilidad, teclado, móvil, internacionalización y grandes volúmenes. Referencia: https://example.workwithplus.com/LiveDemo_Murray/com.demo.personww?3.
4. **Formularios dinámicos GI:** núcleo transversal reutilizable para interfaces de consulta y edición; definición declarativa de campos y reglas, validaciones, estados y mensajes, permisos, accesibilidad, internacionalización, marca blanca y adaptación a dispositivos. Su alcance y tecnología se investigarán y probarán; las reglas de negocio y la autorización se verifican también en el servidor. Los módulos consumirán versiones compatibles de este núcleo sin duplicar sus servicios. Se requiere software abierto compatible con uso comercial o desarrollo propio, sin licencias adicionales.
5. **Primer consumidor:** pantalla real de GI-COMMON-REFERENCE usando el Shell y la grilla. Sus catálogos son de consulta: sin agregar, editar ni borrar; filtros y personalización siguen disponibles. Revisar contratos reales para conocer qué operaciones se pueden realizar en el servidor y ampliar solo cuando corresponda.
6. **Costos y evidencia:** cero licencias adicionales, software abierto con licencia compatible o desarrollo propio. Evaluar cada funcionalidad por separado; ninguna característica paga se presupone gratuita. Pruebas y revisión según AI-NATIVE, CI Linux para web conforme a la decisión registrada y verificaciones de plataforma pertinentes antes de publicar.

Prioridad sugerida: cerrar el incremento actual y realizar la integración real; diseñar Shell, DataGrid y formularios dinámicos como núcleos coordinados, construir una primera grilla de consulta y conectarla a GI-COMMON-REFERENCE. Los detalles, etapas y orden de entrega se concretarán en su planificación, sin prometer funciones ya implementadas.

## Reporte de ejecución

Cada ejecución abre y cierra con una línea en este formato:

```
Etapa n de 6 — nombre | paso actual | resultado | siguiente paso
```

«Paso k de M» se usa solo cuando existe un plan concreto para esa ejecución. Las etapas se actualizan en este archivo y en ningún otro.
