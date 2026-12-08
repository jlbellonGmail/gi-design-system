# Estado de entrega — 8/12/2026

Arquitectura DESIGN-03 aprobada por José Luis, con estas condiciones: DTCG 2025.10 completo, cero licencias adicionales, fuente estratégica DESIGN-01 y ningún valor inventado de GI Crimson ni resultado de prueba no ejecutado. La implementación (Theme Engine, tokens y paquetes) no comenzó.

Este documento registra acciones ejecutadas y comprobadas. Las propuestas y los ejemplos siguen en [DESIGN-03](DESIGN-03.md).

## Repositorio

| Elemento | Estado comprobado |
| --- | --- |
| Ubicación definitiva | D:\Proyectos\gi-design-system. Es el repositorio de trabajo; se resolvió el bloqueo de escritura de la sesión anterior. |
| GitHub | https://github.com/jlbellonGmail/gi-design-system, creado en esta ejecución. `gh repo view` devuelve `visibility: PRIVATE` e `isPrivate: true`. |
| Rama | `main`, con seguimiento de `origin/main`. |
| Remotos | `origin` apunta a GitHub. `workspace-backup` apunta a C:\workspace\gi-design-system solo para fetch; su URL de push está anulada a propósito. |
| Copia provisional | C:\workspace\gi-design-system se conserva como respaldo, con los mismos tres commits iniciales. No se publicaron cambios en ella. |
| Protección de rama | No disponible: la API responde HTTP 403 y exige GitHub Pro en repositorios privados. No se contrató para respetar la regla de cero licencias. |

## AI-NATIVE

| Elemento | Resultado |
| --- | --- |
| Plataforma | v4.0.2, última release estable: no es draft ni prerelease y es inmutable. Commit d08531e149e11100200400206da55436694e8ea7, digest sha256:959dfe18a890a4bc0bcf0812371ba244ed185166bc6560154234de63fc59a399. |
| Perfil | `static-site`, el perfil oficial para consumidores solo de documentación. Declara `productTestCommand: null`, por lo que los controles propios del repositorio se ejecutan aparte. |
| CLI | Actualizado de v4.0.1 a v4.0.2 con `ai-native self-update`. El sha256 del CLI instalado coincide con el asset atestado (2a0eb42a…). |
| Checksums | `SHA256SUMS`: 6 de 6 archivos OK. |
| Atestación | `gh attestation verify --signer-workflow …/release.yml` terminó con código 0 para el bundle y el CLI. El firmante es `release.yml@refs/tags/v4.0.2`, ejecutado en un runner hospedado por GitHub. |
| Revocaciones | `revocations-1.json` y `cli-revocations-1.json` publicados sin entradas. `init` informó `REVOCATION: CHECKED`. |
| Verificador oficial | `node scripts/verify-release.mjs v4.0.2 --expect-commit d08531e…`, ejecutado desde un clon limpio del tag: 33 PASS. |
| Adopción | `ai-native init --profile static-site`: READY, DRIFT CLEAN, ATTESTATION PASS, LOCK VALID. Se escribieron y prepararon para commit 50 archivos: lock, launcher, journal y adaptadores claude/codex/opencode. `AGENTS.md` no fue modificado. |
| Incidente | El primer `init` falló cerrado con `ATTESTATION_FAILED: public good verifier is not available (initialization may have failed)` y no cambió el repositorio. La verificación directa pasó 3 de 3 veces y el segundo `init` pasó. No se relajó ningún control. |

## Controles ejecutados

| Control | Resultado |
| --- | --- |
| `node .ai-native/ai-native.mjs status --check` | PASS |
| `node .ai-native/ai-native.mjs doctor` | PASS |
| `ai-native init` (reverificación) | READY, ALREADY_ADOPTED, sin cambios. |
| `node .ai-native/ai-native.mjs l3 --base origin/main --require-base --cache <cache>` | PASS: lock, bootstrap, circuit (FULL, riesgo HIGH), constitution, human-gate, adoption (48 archivos intactos) y tracking (50). NOT_APPLICABLE: integrity (sin STATUS.md), p45, architecture y product (el perfil no declara comando). |
| `node scripts/validate-design.mjs` | 10 PASS, con el alcance documental indicado en VERIFICACION.json. |
| Revisión de credenciales | No se encontraron tokens, claves ni rutas locales en el historial ni en los archivos generados. |

El gate humano resultó `required` para la adopción. Lo cubre la autorización explícita de José Luis en esta ejecución para adoptar AI-NATIVE y publicar sin confirmaciones intermedias. Esa autorización no quedó registrada como evento HITL de AI-NATIVE, porque no se ejecutó una unidad SDD.

## Pendientes reales

- Recuperar la tabla exacta GI Crimson y el texto íntegro de DESIGN-01. Ningún valor ilustrativo los sustituye.
- E1: matriz normativa completa de DTCG 2025.10 (Format, Color y Resolver), esquemas GI y build reproducible. Style Dictionary sigue condicionado.
- Theme Engine y paquetes (E1–E5): sin implementar.
- Independent Review: no realizada.
- CI: no se configuró el workflow reusable `l3-consumer.yml`. Sin protección de rama, el gate humano depende del procedimiento.
- Al crear paquetes JS, revisar si `static-site` sigue siendo el perfil adecuado y declarar los comandos de producto.
- Licencias: AI-NATIVE es propietario, con todos los derechos reservados, y pertenece al mismo titular; no implica costo. Los adaptadores generados traen modelos por defecto para herramientas de desarrollo (opencode `opencode-go/kimi-k2.7-code`, Codex `gpt-5.5`). No son dependencias del producto, pero conviene confirmar que no impongan un servicio pago.
- AI-NATIVE v4.1.0 (PR #190) sigue abierto y en draft. No se adopta hasta que se publique como estable.
- La copia D:\Proyectos\ai-native tiene cambios locales que no se tocaron.

## Límites de la validación

Los 10 PASS de `validate-design.mjs` corresponden a documentación y ejemplos. No se ejecutaron Style Dictionary, el esquema oficial DTCG, TypeScript, pruebas de navegador, compiladores nativos, RLS ni un Theme Engine. Los gates G01–G12 son requisitos futuros. Los PASS de AI-NATIVE acreditan la plataforma adoptada y la integridad de la adopción, no la conformidad del producto.
