# 002 — Implementación E1–E5 (alcance completo del PR #1)

Status: implemented — validation incomplete: the local browser gates (G05, G06, G07) are not green on the reference workstation; see «Estado de los criterios».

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
- RF-9. THE SYSTEM SHALL aceptar logos por tenant solo como SVG o PNG inertes de hasta 256 KiB, direccionados por sha256, legibles y utilizables únicamente por su tenant; en Supabase SHALL guardarse en un bucket privado con políticas por membresía.
- RF-10. WHEN un consumidor carga un logo publicado, THE SYSTEM SHALL re-calcular su sha256 contra el manifiesto antes de mostrarlo y servirlo con su tipo, `nosniff` y una CSP que lo aísle.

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

- Integrar en un módulo GI real o en el proyecto Supabase en la nube de GI (requiere acceso autorizado).
- Publicar una release, fusionar el PR o desplegar.
- Validar SwiftUI/iOS sin un Mac autorizado.
- Cambiar el modelo de ramas del perfil `static-site` de AI-NATIVE (requiere un release de AI-NATIVE).

## Criterios de aceptación

- `node scripts/gates/run.mjs` en un commit con árbol limpio: G01–G06, G10 y G11 en PASS; G07 en PASS; G08 BLOCKED solo por iOS/SwiftUI; G09 PARTIAL solo por no existir una versión previa publicada; G12 BLOCKED solo por la aprobación humana final.
- `packages/branding/test/supabase.ci.ts` y `postgres-real.ci.ts` en PASS (CI jobs `supabase` y `postgres`).
- CI del PR en verde en los cinco jobs.
- Revisión independiente aislada del alcance completo contra `develop`.

### Estado de los criterios (11/12/2026, sin maquillar)

- **No cumplido en local:** `node scripts/gates/run.mjs` sobre `1e2babb` dio G05 FAIL (54/55) y G07 FAIL (39/40), las dos fallas en WebKit; además, las dos corridas de `npx playwright test` en `sdd review validate` fallaron (4 y 3 pruebas). Todas las fallas son timeouts y cada corrida falla en pruebas distintas. La estación de referencia (Windows) tiene pausas de loopback medidas con una sonda ajena al código: `acceptance/evidence/environment-loopback.json` correlaciona cada falla con las pausas de esa ventana. La correlación es evidencia de causa ambiental, no un PASS: el criterio sigue abierto hasta tener una corrida local verde en una estación sin esas pausas.
- **Cumplido en CI (Linux):** el job de navegadores pasa los tres motores sin fallas sobre los commits de este PR (por ejemplo, el run 48824509457 sobre `1e2babb`: 119 PASS, 7 omitidas y 0 fallas). El resultado de CI de la revisión revisada se consulta en el PR, porque no puede estar dentro de su propio commit.
- **Cumplidos:** Node 372/372, G01–G04, G10, G11, `supabase.ci.ts` (3/3), `postgres-real.ci.ts` (job `postgres`) y G08 con iOS BLOCKED. G09 PARTIAL y G12 BLOCKED por los motivos declarados.
