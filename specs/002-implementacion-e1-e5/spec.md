# 002 — Implementación E1–E5 (alcance del PR #1 y su evolución hasta la candidata v0.1.0)

Status: implemented — G05, G06 and G07 accepted on CI Linux by human decision (12/12/2026); the local workstation results stay FAIL where they failed and are recorded. Pending: formal independent review of the candidate and final human approval; see «Estado vigente de la candidata».

## Contexto y objetivo

DESIGN-03 rev. 0.2 (aprobada con correcciones) define seis etapas E0–E5 (§17). José Luis autorizó ejecutarlas de punta a punta en la rama `milestone/e1-e5-implementacion`, con aprobación humana solo al final, y luego pidió completar la integración real que faltaba: Supabase Auth, PostgreSQL y Storage, logos por tenant, una demo traducida y comprensible, el consumo real de GI-COMMON-REFERENCE, Android con Compose en un emulador local y la preparación de iOS.

Esta spec cubre **todo el cambio del PR #1 contra `develop`**: tokens, build, motor, branding, piloto y adaptadores nativos. La spec 001 (paleta aprobada) es un incremento ya revisado dentro de este alcance y no se repite aquí.

Restricciones del mandato:
- Cero costos de licenciamiento y ningún servicio pago.
- Repositorio privado; datos ficticios e identificados como tales.
- Sin despliegue en producción, sin configuración de clientes reales, sin release ni fusión antes de la aprobación humana final.
- Sin modificar archivos administrados de AI-NATIVE ni deshabilitar sus gates.

## Requisitos funcionales

### E1 — contrato y build
- RF-1. THE SYSTEM SHALL procesar tokens DTCG 2025.10 (Format, Color y Resolver) cumpliendo cada obligación normativa aplicable, con evidencia por enunciado (G01).
- RF-2. THE SYSTEM SHALL compilar por capas (foundation → brand → scheme → density → script → contrast → motion) respetando el ownership declarado, sin ciclos ni colisiones, de forma reproducible byte a byte (G02, G03).
- RF-3. IF un par de contraste declarado falla en cualquiera de los cuatro contextos de color, THEN THE SYSTEM SHALL bloquear la publicación (G04).
- RF-4. THE SYSTEM SHALL conservar los seis primitivos aprobados de la paleta GI y la acción principal Crimson con texto blanco; los bordes de controles SHALL alcanzar 3:1 contra las superficies (WCAG 1.4.11) sin alterar el primitivo.

### E2 — motor web
- RF-5. THE SYSTEM SHALL aplicar temas por scope verificando sha256 de cada artefacto, con dos marcas simultáneas aisladas, fallback a la última revisión válida del tenant o al bundle GI y SSR sin estado compartido (G05, G07).
- RF-6. THE SYSTEM SHALL resolver preferencias con precedencia usuario → sistema operativo → default del tenant, y una solicitud de movimiento reducido del sistema SHALL prevalecer siempre.

### E3 — branding
- RF-7. THE SYSTEM SHALL ofrecer borrador, vista previa sin publicar, publicación atómica de revisiones inmutables, rollback por puntero y auditoría append-only (G12 técnico).
- RF-8. WHILE el backend sea Supabase, THE SYSTEM SHALL autenticar con sesiones reales de Supabase Auth verificadas por Auth en cada solicitud, y la base SHALL decidir el acceso por tenant de sesión y membresía del usuario aunque el servicio reciba un actor falsificado.
- RF-9. THE SYSTEM SHALL aceptar logos por tenant solo como SVG o PNG de hasta 256 KiB, validados con un parser XML estricto y listas blancas (el SVG es inerte únicamente como imagen: su incrustación en línea no está admitida), direccionados por sha256, legibles y utilizables únicamente por su tenant; en Supabase SHALL guardarse en un bucket privado con políticas por membresía.
- RF-10. WHEN un consumidor carga un logo publicado, THE SYSTEM SHALL re-calcular su sha256 contra el manifiesto antes de mostrarlo y servirlo con su tipo, `nosniff` y una CSP que lo aísle.

### E3 bis — variante GI core sobre Supabase `gi-dev` (autorizada por José Luis el 13/12/2026)
- RF-19. WHILE el backend sea el proyecto de desarrollo `gi-dev` de GI (migraciones `packages/branding/migrations/gi-core/001–012`), THE SYSTEM SHALL leer membresías y roles de `core` sin cambiar su esquema, y SHALL tomar la identidad de la base solo de un token de acceso que Supabase Auth acepta (sesión viva, vigencia y audiencia), nunca de claims que fije quien llama.
- RF-20. THE SYSTEM SHALL conectar la API con un rol sin privilegios propios, acotado al esquema `gi_branding` (que PostgREST no expone), y SHALL atar el actor de cada escritura (`created_by`, `updated_by`, auditoría) y cada logo a la identidad y al tenant verificados; ante una falla de Auth no hay identidad (falla cerrada).
- RF-21. THE SYSTEM SHALL servir, activar o restaurar una revisión publicada solo si, al recompilarla desde su spec guardada, pasa todos los gates y da el manifiesto y los artefactos guardados byte a byte.
- Límites: la API de branding es un **servicio de desarrollo** (`x-gi-service: …; stage=development`) hasta DESIGN-04 a 06; solo tenants ficticios en `gi-dev`; el riesgo residual está enumerado en el ROADMAP («Identidad verificable») y su aceptación es una decisión humana pendiente.

### E4 — consumidor piloto
- RF-11. THE SYSTEM SHALL proveer botón (incluida una variante de acción peligrosa), campo, tabla ARS/USD y diálogo consumidos desde los paquetes instalados (npm pack), con WCAG 2.2 AA verificado con axe en los cuatro contextos de color (G06, G09).
- RF-12. THE SYSTEM SHALL identificar la acción peligrosa por texto e ícono, no solo por color, en los cuatro contextos.
- RF-13. THE SYSTEM SHALL mostrar todos los textos de interfaz de la demo en es-AR, en, ar, he y ja, con dirección y tipografía según la escritura, y cada opción «Sistema» SHALL indicar a qué resuelve.
- RF-14. THE SYSTEM SHALL hacer perceptible y explicar el movimiento del tema, y reducirlo a 0 ms cuando corresponda.
- RF-15. THE SYSTEM SHALL consumir GI-COMMON-REFERENCE solo por su API pública de solo lectura, sin leer su base ni copiar sus catálogos; los nombres SHALL provenir del catálogo en el idioma elegido o declararse ausentes, sus valores SHALL tratarse como datos (escapados), una respuesta incompleta SHALL informarse como no disponible, y la demo SHALL degradar sin él.

### E5 — nativo
- RF-16. THE SYSTEM SHALL generar adaptadores Kotlin y Swift cuyos valores coincidan con el oráculo DTCG (G08), con un control negativo que demuestre que la comparación no es vacía.
- RF-17. THE SYSTEM SHALL proveer un binding Jetpack Compose sobre los tokens Kotlin generados, probado con pruebas instrumentadas en un emulador local.
- RF-18. THE SYSTEM SHALL preparar un binding SwiftUI sobre los tokens Swift generados y declarar su validación iOS como bloqueada mientras no exista un Mac autorizado.

## Requisitos no funcionales

- Licencias libres y verificadas para cada versión distribuida (G11); ningún servicio pago.
- Presupuestos de rendimiento del motor (G10).
- API pública sin cambios incompatibles respecto de la línea base 0.1.0 (G09).
- Evidencia de gates reproducible; un modo aislado verifica sin modificar la evidencia versionada.

## Casos límite

- Crimson sobre Graphite mide 2,76:1 en oscuro: el control se delimita con su token de borde (brand.400, 6,01:1), sin cambiar el relleno aprobado.
- GI-COMMON-REFERENCE no traduce todos los nombres (por ejemplo ja): se informa la ausencia; no se inventa.
- Un SVG con script, entidades, `foreignObject`, enlaces externos o `data:` se rechaza; un blob alterado en Storage se rechaza al re-hashear.
- Windows: pausas de ~10 s del loopback local bajo carga (ambientales, documentadas); antivirus con inspección TLS local.

## No objetivos

- Operar en producción, con clientes reales o con datos reales: el proyecto Supabase en la nube `gi-dev` y el módulo Países de GI-COMMON-REFERENCE se usan solo en desarrollo, con tenants ficticios y bajo la autorización del 13/12/2026 (RF-19 a RF-21). El despliegue productivo es DESIGN-04 a 06.
- Publicar una release, fusionar el PR o desplegar.
- Validar SwiftUI/iOS sin un Mac autorizado.
- Cambiar el modelo de ramas del perfil `static-site` de AI-NATIVE (requiere un release de AI-NATIVE).

## Criterios de aceptación

- `node scripts/gates/run.mjs` en un commit con árbol limpio: G01–G06, G10 y G11 en PASS; G07 en PASS; G08 BLOCKED solo por iOS/SwiftUI; G09 PARTIAL solo por no existir una versión previa publicada; G12 BLOCKED solo por la aprobación humana final.
- `packages/branding/test/supabase.ci.ts`, `gi-core.ci.ts` (réplica descartable) y `postgres-real.ci.ts` en PASS (CI jobs `supabase` y `postgres`); la corrida 10/10 sobre `gi-dev` queda como evidencia propia (`acceptance/evidence/e3-gi-core-gi-dev.json`).
- CI del PR en verde en los cinco jobs.
- Revisión independiente aislada del alcance completo contra la base de su PR: `develop` para el PR #1; `origin/main` para la candidata v0.1.0 (PR #6), cuyo alcance incluye todo lo integrado en `develop`.

### Decisión humana sobre el entorno de las pruebas web (12/12/2026)

José Luis autorizó usar el CI Linux (GitHub Actions, `.github/workflows/ci.yml`) como entorno de aceptación de las pruebas web de este candidato (G05, G06 y G07), en lugar de exigir una corrida verde en la estación Windows con pausas de loopback documentadas. Alcance exacto de la decisión:

- Cambia **dónde** se ejecutan las pruebas web que acreditan G05–G07, no **qué** se exige: los escenarios obligatorios y la regla de omisiones son los mismos del runner local (`scripts/gates/criteria.mjs`, compartido por `run.mjs` y `ci-acceptance.mjs`).
- No aprueba el PR, la release, iOS ni los escenarios omitidos. No cambia otros criterios de aceptación.
- Los resultados locales FAIL y su evidencia ambiental se conservan tal como se registraron.

Verificación de la evidencia de CI: `node scripts/gates/ci-acceptance.mjs --run <id> [--sha <rev>]`. Exige un run `push` del commit exacto (un run `pull_request` prueba un commit de merge), todos los jobs del workflow en verde, que cada job haya hecho checkout de ese commit, los comandos requeridos en el workflow de ese commit, Playwright con `retries: 0` en los tres navegadores y un reporte JSON que nombre el commit y el run; luego juzga G05–G07 con los criterios compartidos. Controles negativos comprobados: un run `pull_request` y un SHA distinto dan FAIL.

### Estado vigente de la candidata (23/12/2026)

CI Linux sobre la candidata: runs de push 51488057759 (`e3848f1`: G07 50/50) y 51491879789 (`d90c42f`: G07 51/51, con la corrección de la cookie malformada), cinco jobs en verde en ambos; G05 55/55 y G06 39/41 (2 omisiones de forced colors fuera de Chromium), con `ci-acceptance.mjs`. Local (Windows, `4b5e042`): G01–G04, G10 y G11 en PASS, G08 BLOCKED solo por iOS, G05 PASS, y G06 y G07 con timeouts registrados (FAIL) que pasan al repetir esas pruebas solas. Detalle y causa no demostrada: ROADMAP, «Candidata v0.1.0». El texto que sigue es el estado histórico del 11 y 12/12/2026 y se conserva sin cambios.

### Estado histórico de los criterios (11/12/2026, actualizado el 12/12/2026, sin maquillar)

- **Cumplido en CI (Linux), entorno de aceptación aceptado:** run 48867320159 (`push`, commit `4a318a5`, que difiere de `79f8e5b` solo en `reviews.jsonl`): cinco jobs en verde; Node 372/372, Supabase 3/3, PostgreSQL 16 1/1; Playwright 119 PASS, 7 omitidas, 0 fallas, 0 inestables. G05 PASS (55/55), G06 PASS (39 PASS y 2 omisiones de forced colors), G07 PASS (40/40). Evidencia: `acceptance/evidence/ci-acceptance-48867320159.json`. La evidencia del commit final no puede estar dentro de ese commit: se verifica con el mismo comando y queda en el registro de validaciones de la revisión formal.
- **Omisiones (7) y lo que no acreditan:**
  - forced colors en Firefox y WebKit (2): solo Chromium emula `forced-colors`. El escenario pasa en Chromium; en Firefox y WebKit **no está verificado**.
  - G10 en Firefox y WebKit (2): el presupuesto de rendimiento se mide una vez, en Chromium. No es un escenario de G05–G07.
  - `[REF]` en los tres navegadores (3): CI no levanta GI-COMMON-REFERENCE. No es un escenario de gate; el consumidor y el proxy se prueban en los tres navegadores con la API simulada. CI **no acredita** la integración con el servicio real.
- **No cumplido en local (se conserva):** `node scripts/gates/run.mjs` sobre `1e2babb` dio G05 FAIL (54/55) y G07 FAIL (39/40), las dos fallas en WebKit; además, las dos corridas de `npx playwright test` en `sdd review validate` fallaron (4 y 3 pruebas). Todas las fallas son timeouts y cada corrida falla en pruebas distintas. La estación de referencia (Windows) tiene pausas de loopback medidas con una sonda ajena al código: `acceptance/evidence/environment-loopback.json` correlaciona cada falla con las pausas de esa ventana. La correlación es evidencia de causa ambiental, no un PASS. Estos resultados no se reescriben; la decisión del 12/12/2026 traslada la aceptación de las pruebas web al CI.
- **CI del PR:** run 48867331241 (`pull_request`, commit de merge con `develop`). El intento 1 falló en el job `postgres` al descargar `postgres:16` de Docker Hub (timeout de red, antes de las pruebas); se reintentaron solo los jobs fallidos y el intento 2 dejó los cinco jobs en verde.
- **Cumplidos:** Node 372/372, G01–G04, G10, G11, `supabase.ci.ts` (3/3), `postgres-real.ci.ts` (job `postgres`) y G08 con iOS BLOCKED. G09 PARTIAL y G12 BLOCKED por los motivos declarados.
