# Roadmap y seguimiento

Fuente única del estado del proyecto. Las seis etapas E0–E5 provienen de la sección 17 de [DESIGN-03](design/DESIGN-03.md), sin cambios de alcance. Actualizado: 10/12/2026.

## Resumen

| Dato | Valor |
| --- | --- |
| Etapa actual | **Etapa 6 de 6 — cierre**. E1 y E2 terminaron. E3, E4 y E5 tienen la parte técnica ejecutable completa y dependen de accesos o decisiones externas (Supabase, una aplicación GI real, emulador Android y macOS). |
| Terminadas | E0, E1 y E2 (3 de 6). E1 cerró con la paleta GI aprobada el 10/12/2026 ([DESIGN-02-APROBACION](design/DESIGN-02-APROBACION.md)). |
| Pendientes | E3 (backend Supabase), E4 (aplicación GI real), E5 (emulador Android, Compose, macOS). |
| Paso actual | Ejecución autónoma E1–E5 en la rama `milestone/e1-e5-implementacion`; cierre con PR a `main` sin fusionar. |
| Próximo paso | Aprobación humana final del PR #1 (sin fusionar antes). |
| Bloqueos | Ninguno técnico dentro del alcance. La release requiere la aprobación humana final y el texto íntegro de DESIGN-01 sigue sin recuperarse (no bloquea la paleta). |
| Último commit de referencia | Se consulta con `git log -1`; no se copia aquí para no desactualizarlo. |

## Tres planos que no se mezclan

| Plano | Qué es | Estado |
| --- | --- | --- |
| Arquitectura aprobada | DESIGN-03 rev. 0.2, aprobada por José Luis con tres correcciones: DTCG 2025.10 completo, ubicación definitiva en D:\Proyectos\gi-design-system y fuente estratégica DESIGN-01. No aprueba valores ilustrativos de color ni declara terminado ningún adaptador. | Aprobada. |
| Preparación operativa | Repositorio privado en GitHub, copia de respaldo, AI-NATIVE v4.0.2 con perfil `static-site`, validación documental. Detalle y evidencia en [ESTADO-ENTREGA](design/ESTADO-ENTREGA.md). | Completada. |
| Implementación | Tokens, resolver, motor de temas, adaptadores, branding y consumidores. | En curso en `milestone/e1-e5-implementacion`; nada fusionado en `main`. |

Los controles de AI-NATIVE acreditan la plataforma adoptada y la integridad de la adopción. No son pruebas del Theme Engine, de DTCG ni de WCAG. `validate-design.mjs` valida ejemplos e integridad documental, nada más.

## Etapas

| n | Etapa | Alcance (DESIGN-03 §17) | Salida verificable | Estado |
| --- | --- | --- | --- | --- |
| 1 | E0 — esta etapa | Baseline, investigación, arquitectura, repo y adopción verificable donde el entorno lo permita. | Propuesta revisable y estado real, sin publicar un motor ficticio. | Terminada |
| 2 | E1 — contrato y build | Conformidad completa DTCG 2025.10, tabla Crimson recuperada, esquemas GI, ownership, resolver completo y CSS/JSON. | Matriz normativa completa en PASS + build reproducible + cuatro temas GI accesibles. | Terminada |
| 3 | E2 — motor web | Runtime, SSR, preferencias, scopes, cache y fallback. | Dos marcas simultáneas, cuatro contextos de color y pruebas de aislamiento/cambio/fallo. | Terminada |
| 4 | E3 — branding | Borrador, preview, revisión publicada y rollback en backend existente. | Aislamiento por tenant y publicación accesible, atómica y auditable. | Bloqueada: adaptador local completo, falta la integración con el backend existente |
| 5 | E4 — consumidor piloto | Botón, campo, tabla ARS/USD y diálogo en un módulo GI. | Consumo del paquete real, accesibilidad y compatibilidad con versión previa. | Bloqueada: piloto independiente completo, falta un módulo GI real donde integrarlo |
| 6 | E5 — nativo | Un adaptador y consumidor por plataforma requerida. | Build/test en su entorno y declaración honesta de capacidades. | Bloqueada: Kotlin (JVM y classpath Android) y Swift (Linux) verificados; faltan dispositivo Android, Compose y macOS para SwiftUI/iOS |

Para cerrar E1/E2 no hace falta desarrollar todos los componentes, un editor visual ni todas las plataformas. Sí hace falta que cada garantía declarada tenga evidencia del alcance implementado.

### Evidencia de E0

- Repositorio privado `jlbellonGmail/gi-design-system`, rama `main`, publicado y verificado.
- AI-NATIVE v4.0.2: checksums, atestación, revocaciones, verificador oficial y gate L3 en PASS. Detalle en [ESTADO-ENTREGA](design/ESTADO-ENTREGA.md).
- `node scripts/validate-design.mjs`: 10 PASS, con el alcance de [VERIFICACION.json](design/VERIFICACION.json).

### Evidencia de E1

- `@gi/dtcg`: procesador propio DTCG 2025.10. Suite oficial: Format 220/220 y Resolver 30/30. Herramientas evaluadas antes de decidir: Terrazzo 2.11.0 (190/220, 22/30) y Style Dictionary 5.8.0 (99/220, sin Resolver).
- G01 (`node scripts/conformance/run.mjs`): 173 enunciados extraídos de las especificaciones vendorizadas. Resultado: 153 PASS con pruebas ejecutadas, 3 MAY no soportados con motivo, 4 no aplicables con motivo (ningún MUST) y 13 informativos. Evidencia en `acceptance/evidence/g01-dtcg-conformance.json`.
- `@gi/theme-build`: ownership por capa, convenciones, colisiones (CSS/Kotlin/Swift), independencia de ejes contra las 64 permutaciones, contraste sobre el sRGB emitido y manifiesto con SRI.
- `@gi/tokens`: tres marcas (`gi` aprobada; `fixture-teal` y `fixture-sun` ficticias) × cuatro contextos de color en PASS de contraste; dos builds limpios byte a byte iguales.
- Paleta GI aprobada:
  - Los seis primitivos están exactos en `ref.color.gi` y anclan la escala neutral y `brand.600`.
  - Las variantes derivadas se generan de forma reproducible con `scripts/palette/gi-palette.mjs`.
  - La acción principal es Crimson con texto blanco (5,88:1) en claro y en oscuro.
  - Los 168 pares de contraste de `gi` pasan.
  - G09: 0 cambios incompatibles y 1292 cambios de valor; la línea base de 0.1.0 se reescribió porque esa versión no está publicada.
  - Prueba en navegador de tipografía (Inter cargada en controles y datos; Geist en lectura) e íconos Lucide.

### Evidencia de E2

- `@gi/theme-engine` (sin dependencias): artefactos verificados por sha256, hojas construibles con conteo de referencias, commit atómico de atributos, la última solicitud gana, fallback a la última revisión válida del tenant o al bundle GI (nunca el CSS de otro tenant), espejo para portales, shadow roots, preferencias (usuario, SO y default del tenant) y SSR puro.
- Playwright en Chromium, Firefox y WebKit (por navegador: 16 pruebas del motor y 3 de SSR y G10; el piloto suma 15 más). Cubre dos marcas simultáneas y anidadas, cuatro contextos de color contra el oráculo JSON, 30 cambios rápidos de tenant, integridad, cancelación, fallas de red, dispose sin fugas, CSP estricta, preferencias del SO y fallback sin JS por media queries.
- SSR: 90 respuestas concurrentes de tres tenants sin cruces; hidratación con el mismo contexto y sin errores de consola.
- G10 (Chromium 159, Windows, 12 núcleos): motor ≈4,2 KiB gzip (4.218–4.265 B según la versión; presupuesto 8 KiB); CSS por contexto ≈2,5 KiB gzip (presupuesto 20 KiB); cambio precargado con 1.000 nodos, p95 hasta el siguiente frame entre 36,8 y 40,1 ms según la corrida y la carga de la máquina (presupuesto 50 ms; el valor de cada corrida queda en la evidencia) (presupuesto 50 ms). Evidencia en `acceptance/evidence/g10-performance.json`.

### Evidencia de E3

- `@gi/branding`: ThemeSpecV1 validada con Ajv; generador de paleta `gi-seed-v1` determinista y versionado; borrador, preview (compila sin publicar), publicación atómica de una revisión inmutable con activación compare-and-set, rollback por puntero sin regenerar y auditoría append-only.
- Migración `001_theme_branding.sql`: RLS con FORCE en las cinco tablas, rol de aplicación sin bypass, triggers de inmutabilidad. Probada con PGlite 0.6.0 (Postgres en proceso, Apache-2.0).
- Pruebas (13 en el repositorio en memoria y en PGlite): ciclo completo con rollback a los mismos bytes; publicaciones concurrentes con la misma revisión esperada (gana exactamente una); una revisión que falla contraste no se publica ni altera la activa; A no lee ni activa nada de B; RLS directo en SQL (lecturas, escrituras cruzadas, sesión sin tenant, inmutabilidad); logos e ID `gi` rechazados. PGlite usa una sola conexión y serializa las transacciones: ahí la carrera se resuelve en la comprobación del puntero.
- Concurrencia real: `packages/branding/test/postgres-real.ci.ts` publica en paralelo desde seis conexiones de PostgreSQL 16 (job `postgres` del CI, READ COMMITTED). Ejercita la violación de unicidad (SQLSTATE 23505) de la revisión y del puntero, y RLS en un servidor real. Localmente queda omitida sin `GI_PG_URL`.
- Alcance de RLS: aísla tenants frente a errores del servicio. El tenant sale de `app.tenant_id`, que la propia sesión fija; no protege contra quien ejecute SQL arbitrario como `gi_branding_app`. Con un backend real, el tenant debe salir del token (`auth.jwt()`), lo cual está pendiente.
- Logos: `ThemeSpecV1` admite `logoLightAssetId`/`logoDarkAssetId`, pero el servicio los rechaza hasta que exista almacenamiento de assets por tenant con verificación de propiedad. El ID `gi` está reservado para el bundle base.
- Pendiente: integración con el backend GI existente (Supabase o el que corresponda) y su autenticación real. No hay un backend de desarrollo autorizado; la política RLS para `auth.jwt()` está documentada en la migración y no se probó.

### Evidencia de E4

- `apps/pilot` instala `@gi/tokens`, `@gi/theme-engine` y `@gi/components` desde tarballs de `npm pack` (el build falla si encuentra enlaces de workspace) y se empaqueta con esbuild. Datos de negocio ficticios.
- `@gi/components`: botón (primario, secundario, ícono, deshabilitado), campo con error enlazado por `aria-describedby`, tabla ARS/USD con `Intl` es-AR y cifras tabulares, diálogo nativo con retorno de foco. Solo consume variables `sys`/`comp` publicadas (prueba G02).
- Fuentes OFL servidas localmente (Inter, Geist, Noto Sans Arabic/Hebrew/JP 5.3.0) e íconos Lucide (lucide-static 1.78.0, ISC). Versiones con al menos dos semanas de publicadas.
- Administración de marca contra la API de desarrollo (PGlite + RLS, sesión simulada): borrador, preview en scope aislado, publicación, segunda revisión y rollback.
- Playwright + axe-core (WCAG 2.2 AA) en Chromium, Firefox y WebKit, local (Windows) y en CI (Ubuntu). Cubre las tres marcas en los cuatro contextos de color y el diálogo abierto; foco visible por teclado; error de campo; trampa y retorno de foco; reflow a 320 px; espaciado de texto (WCAG 1.4.12); RTL árabe y japonés; motion; forced-colors (solo se emula en Chromium); dos marcas a la vez; persistencia de preferencias; publicación y rollback; rechazo por contraste; aislamiento de API entre tenants. axe evalúa el estado estable, después de las transiciones de color.
- G09 (PARTIAL): `scripts/gates/api-diff.mjs` compara el build con `contracts/baseline/api.json` (162 nombres de token, 3492 declaraciones CSS de 15 artefactos y exports de runtime). Una eliminación o un cambio de tipo es breaking salvo con versión mayor. No existe una versión previa publicada: la línea base es 0.1.0 y la compatibilidad con una versión anterior real queda por probar en la primera actualización.
- Servidor de desarrollo:
  - La API de branding corre en un proceso hijo. Compilar las 64 permutaciones y cargar PGlite bloqueaban los estáticos hasta 4,3 s; ahora el pico medido es 0,7 s.
  - El proxy usa un pool keep-alive (60 s) por debajo del keepAliveTimeout del hijo (120 s), y el servidor principal también mantiene 120 s. Con los 5 s por defecto de Node, WebKit reutilizaba un socket que se estaba cerrando y fallaba («Load failed»). Con `Connection: close`, Windows truncaba las respuestas grandes.
  - Las esperas de las pruebas posteriores a una compilación son de 30 s y la de cada cambio de preferencia, de 15 s: verifican corrección; la latencia se mide en G10.
  - Estación local (Windows 11), 10/12/2026: bajo la carga de la suite de navegadores, el loopback TCP de la máquina se detiene unos 10 s (a veces 20 o 30 s). Un servidor HTTP de control de una línea, ajeno al proyecto y en otro puerto, se detuvo en los mismos instantes; sin carga, 150 s sin detenciones. Causa: el entorno, no el código. Algunas corridas locales de G05–G07 fallan por eso; no se agregan reintentos que lo oculten. CI (Linux) no lo presenta.
- Pendiente: integrar el piloto en un módulo GI real. No hay acceso autorizado a un módulo GI.

### Evidencia de E5

- El emisor genera `GiTypes.kt`/`GiTypes.swift` una sola vez y un archivo por marca. Antes cada marca redeclaraba los tipos de soporte y una app con dos marcas no compilaba.
- `scripts/native/run.mjs` (G08): el oráculo parte de los valores DTCG resueltos y aplica las reglas de unidades de `contracts/capabilities.json` con código propio. Es independiente del código del emisor, no de las reglas de unidades ni de la conversión de color de `@gi/dtcg`. Genera arneses que leen cada constante por nombre: 1266 comprobaciones por lenguaje (422 por marca). Tolerancias: color ARGB exacto; flotantes ±1e-3. No detecta constantes emitidas de más.
- Kotlin 2.4.21 (checksum verificado) sobre JDK 17: 1266/1266, y el consumidor compila contra `android-31/android.jar`. Swift 6.4.3 (firma verificada) en Ubuntu 22.04 vía WSL con sysroot sin root: 1266/1266. En CI (Ubuntu 24.04, Temurin 17) el job nativo corre con `--require`: un toolchain ausente lo hace fallar.
- Control negativo en ambos lenguajes: siete valores alterados, uno de cada tipo comparado (color, float, ms, int, string, lista de strings, lista de floats), producen exactamente siete fallas.
- BLOCKED, no PASS: ejecución en dispositivo o emulador Android (sin imagen de sistema), binding Jetpack Compose (no implementado; decisión pendiente), SwiftUI/iOS (requiere macOS). Desktop usa el adaptador web; no hay un shell de escritorio declarado. `contracts/capabilities.json` declara solo lo verificado.

### Gates G01–G12

`node scripts/gates/run.mjs` borra la evidencia anterior, ejecuta todo y escribe `acceptance/evidence/gates.json` con el commit. Un gate es PASS solo si cada escenario obligatorio tiene una prueba ejecutada en PASS. Es PARTIAL si un requisito del gate no tiene prueba. Es BLOCKED si falta un runner o una aprobación. El árbol se verifica al inicio y al final: si cambia, la evidencia queda marcada como no limpia y G12 lo informa.

Resultado de cierre (Windows 11, Node 26.12.1, árbol limpio; el commit exacto está en `gates.json`): 368 pruebas de Node y 105 de navegador (101 PASS, 4 omitidas por emulación de forced-colors solo en Chromium, 0 fallas).

| Gate | Estado | Motivo cuando no es PASS |
| --- | --- | --- |
| G01–G06, G10, G11 | PASS | — |
| G07 | PARTIAL | Logos por tenant sin probar: el servicio los rechaza hasta tener almacenamiento de assets. |
| G08 | BLOCKED | Dispositivo o emulador Android, binding Compose y SwiftUI/macOS. Kotlin y Swift pasan 1266/1266 cada uno. |
| G09 | PARTIAL | No existe una versión publicada anterior para probar un consumidor previo. |
| G12 | BLOCKED | Solo por la aprobación humana final. La paleta está aprobada y la parte técnica pasa 13/13. Con el árbol modificado, G12 es FAIL. |

CI (GitHub Actions, ubuntu-24.04) corre los cuatro jobs en cada push. Corrigió dos supuestos locales: el typecheck del piloto sin dependencias y una semilla de prueba que falla contraste.

## Pendientes reales

Se conservan todos; ninguno se da por resuelto sin evidencia.

| Pendiente | Etapa | Nota |
| --- | --- | --- |
| Texto íntegro de DESIGN-01 | — | Fuente estratégica original (AGENTS.md). La paleta ya no depende de él. |
| Style Dictionary | — | No se adoptó: 99/220 en la suite Format y sin Resolver. La matriz completa la cubre `@gi/dtcg`. |
| Runner Android y macOS | E5 | Dispositivo o emulador Android y un runner macOS (los de GitHub para repos privados consumen minutos 10×; evaluar costo antes). Decidir si se adopta Jetpack Compose. |
| Módulo GI real para el piloto | E4 | Requiere elegir el módulo y acceso a su repositorio. |
| Integración de branding con el backend existente | E3 | Requiere un backend de desarrollo autorizado, su esquema de autenticación y el almacenamiento de artefactos (Supabase Storage o equivalente). |
| Integración continua | Continuo | `.github/workflows/ci.yml` en ubuntu-24.04: Node, navegadores, nativo y PostgreSQL 16. El consolidado G01–G12 (`scripts/gates/run.mjs`) corre local; no se configuró el workflow reusable `l3-consumer.yml`. Los minutos gratuitos de repos privados son finitos. |
| Protección de rama | — | GitHub responde HTTP 403 en repos privados sin plan de pago. No se contrata (cero costos). El gate humano depende del procedimiento. |
| Independent Review | E1 en adelante | Hecha con el subagente reviewer (solo lectura). Primera ronda: CHANGES_REQUESTED con 16 hallazgos, resueltos o acotados. Segunda ronda: confirmó los 16 y encontró una regresión (una carga cancelada se aplicaba con un cambio de preferencias posterior), corregida con prueba E2E que falla sin la corrección. Tercera ronda: APPROVED, con un residual bajo (tres solicitudes encadenadas podían reactivar una carga ya reemplazada), también corregido con su prueba. La aprobación del revisor no sustituye la humana. Sin paquete `sdd review begin` con nonce; falta una segunda revisión ligada a la revisión final y la aprobación humana. |
| Registro HITL formal de la adopción de AI-NATIVE | — | La aprobación humana fue una autorización explícita, no un evento de AI-NATIVE. |
| Perfil de AI-NATIVE | Decisión | Revisado con paquetes JS. En v4.0.2, `productTestCommand` sale solo del perfil fijado, y ningún perfil cubre Node/TypeScript (`static-site`, `supabase-service`, `factory` y `testing` lo tienen en null). Las `overrides` del lock no lo admiten. El control `product` del L3 da NOT_APPLICABLE y no se toma como prueba: las pruebas de producto corren en el CI propio. Requiere un perfil Node en un release estable de AI-NATIVE. |
| Licencias | Continuo | Verificar la licencia de cada versión distribuida. Confirmar que los modelos por defecto de los adaptadores generados (Codex `gpt-5.5`, opencode `opencode-go/kimi-k2.7-code`) no obliguen a un servicio pago. |
| AI-NATIVE v4.1.0 | — | El PR #190 estaba abierto y en draft el 8/12/2026. Solo se adopta como release estable verificada. |
| Copia local `D:\Proyectos\ai-native` | — | Tiene cambios locales; no se tocó. |

## Reporte de ejecución

Cada ejecución abre y cierra con una línea en este formato:

```
Etapa n de 6 — nombre | paso actual | resultado | siguiente paso
```

Ejemplo de cierre: `Etapa 2 de 6 — E1 contrato y build | recuperación de fuentes | tabla Crimson recuperada | matriz DTCG`.

«Paso k de M» se usa solo cuando existe un plan concreto para esa ejecución. Sin plan, se omite. Las etapas se actualizan en este archivo y en ningún otro.
