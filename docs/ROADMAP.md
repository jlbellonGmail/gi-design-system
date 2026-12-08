# Roadmap y seguimiento

Fuente única del estado del proyecto. Las seis etapas E0–E5 provienen de la sección 17 de [DESIGN-03](design/DESIGN-03.md), sin cambios de alcance. Actualizado: 8/12/2026.

## Resumen

| Dato | Valor |
| --- | --- |
| Etapa actual | **Etapa 2 de 6 — E1 contrato y build** (E1 es la segunda etapa; E0 es la primera). Sin trabajo de E1 iniciado. |
| Terminadas | E0 (1 de 6). |
| Pendientes | E1, E2, E3, E4, E5. |
| Paso actual | Ninguno en curso. No hay un plan concreto de ejecución para E1, por eso no se usa «paso k de M». |
| Próximo paso | Recuperar la tabla exacta GI Crimson y el texto de DESIGN-01 (ver [Inicio de E1](#inicio-de-e1)). |
| Bloqueos | Ninguno técnico. Dependencia: acceso a los chats DESIGN-01/DESIGN-02 para recuperar las fuentes originales. |
| Último commit de referencia | Se consulta con `git log -1`; no se copia aquí para no desactualizarlo. |

## Tres planos que no se mezclan

| Plano | Qué es | Estado |
| --- | --- | --- |
| Arquitectura aprobada | DESIGN-03 rev. 0.2, aprobada por José Luis con tres correcciones: DTCG 2025.10 completo, ubicación definitiva en D:\Proyectos\gi-design-system y fuente estratégica DESIGN-01. No aprueba valores ilustrativos de color ni declara terminado ningún adaptador. | Aprobada. |
| Preparación operativa | Repositorio privado en GitHub, copia de respaldo, AI-NATIVE v4.0.2 con perfil `static-site`, validación documental. Detalle y evidencia en [ESTADO-ENTREGA](design/ESTADO-ENTREGA.md). | Completada. |
| Implementación | Tokens, resolver, motor de temas, adaptadores, branding y consumidores. | No iniciada. No existe código de producto. |

Los controles de AI-NATIVE acreditan la plataforma adoptada y la integridad de la adopción. No son pruebas del Theme Engine, de DTCG ni de WCAG. `validate-design.mjs` valida ejemplos e integridad documental, nada más.

## Etapas

| n | Etapa | Alcance (DESIGN-03 §17) | Salida verificable | Estado |
| --- | --- | --- | --- | --- |
| 1 | E0 — esta etapa | Baseline, investigación, arquitectura, repo y adopción verificable donde el entorno lo permita. | Propuesta revisable y estado real, sin publicar un motor ficticio. | Terminada |
| 2 | E1 — contrato y build | Conformidad completa DTCG 2025.10, tabla Crimson recuperada, esquemas GI, ownership, resolver completo y CSS/JSON. | Matriz normativa completa en PASS + build reproducible + cuatro temas GI accesibles. | Pendiente, actual |
| 3 | E2 — motor web | Runtime, SSR, preferencias, scopes, cache y fallback. | Dos marcas simultáneas, cuatro contextos de color y pruebas de aislamiento/cambio/fallo. | Pendiente |
| 4 | E3 — branding | Borrador, preview, revisión publicada y rollback en backend existente. | Aislamiento por tenant y publicación accesible, atómica y auditable. | Pendiente |
| 5 | E4 — consumidor piloto | Botón, campo, tabla ARS/USD y diálogo en un módulo GI. | Consumo del paquete real, accesibilidad y compatibilidad con versión previa. | Pendiente |
| 6 | E5 — nativo | Un adaptador y consumidor por plataforma requerida. | Build/test en su entorno y declaración honesta de capacidades. | Pendiente |

Para cerrar E1/E2 no hace falta desarrollar todos los componentes, un editor visual ni todas las plataformas. Sí hace falta que cada garantía declarada tenga evidencia del alcance implementado.

### Evidencia de E0

- Repositorio privado `jlbellonGmail/gi-design-system`, rama `main`, publicado y verificado.
- AI-NATIVE v4.0.2: checksums, atestación, revocaciones, verificador oficial y gate L3 en PASS. Detalle en [ESTADO-ENTREGA](design/ESTADO-ENTREGA.md).
- `node scripts/validate-design.mjs`: 10 PASS, con el alcance de [VERIFICACION.json](design/VERIFICACION.json).

## Pendientes reales

Se conservan todos; ninguno se da por resuelto sin evidencia.

| Pendiente | Etapa | Nota |
| --- | --- | --- |
| Recuperar la tabla exacta GI Crimson y el texto íntegro de DESIGN-01 | E1 | La recuperación parcial no prueba ausencia en el chat original. Ningún valor ilustrativo la sustituye. Bloquea la primera release. |
| Matriz normativa DTCG 2025.10 completa (Format, Color, Resolver) | E1 | Style Dictionary sigue condicionado a cerrar sus brechas. |
| Esquemas GI, ownership, resolver completo y build CSS/JSON | E1 | Sin implementar. |
| Theme Engine, branding, consumidor piloto y adaptadores nativos | E2–E5 | Sin implementar. |
| Integración continua | E1 | No se configuró el workflow reusable `l3-consumer.yml`. |
| Protección de rama | — | GitHub responde HTTP 403 en repos privados sin plan de pago. No se contrata (cero costos). El gate humano depende del procedimiento. |
| Independent Review | E1 en adelante | No realizada. Debe hacerla un revisor distinto del builder, con evidencia identificable. La revisión de consistencia propia no cuenta. |
| Registro HITL formal de la adopción de AI-NATIVE | — | La aprobación humana fue una autorización explícita, no un evento de AI-NATIVE. |
| Perfil de AI-NATIVE | E1 | Al crear paquetes JS, revisar si `static-site` sigue siendo adecuado y declarar comandos de producto. |
| Licencias | Continuo | Verificar la licencia de cada versión distribuida. Confirmar que los modelos por defecto de los adaptadores generados (Codex `gpt-5.5`, opencode `opencode-go/kimi-k2.7-code`) no obliguen a un servicio pago. |
| AI-NATIVE v4.1.0 | — | El PR #190 estaba abierto y en draft el 8/12/2026. Solo se adopta como release estable verificada. |
| Copia local `D:\Proyectos\ai-native` | — | Tiene cambios locales; no se tocó. |

## Inicio de E1

Primera tarea concreta: recuperar desde los chats DESIGN-01 y DESIGN-02 la tabla exacta de GI Crimson (todos los pasos y estados, incluidos hover, pressed, disabled y alto contraste) y el documento estratégico original. Guardar el resultado en `docs/design/` como fuente trazable, con su origen identificado y separada de los valores ilustrativos. Si no se encuentra, registrar la búsqueda realizada y pedir a José Luis el dato; no inventar valores.

Esa tarea desbloquea la paleta de E1. En paralelo no depende de ella la matriz normativa DTCG 2025.10.

## Reporte de ejecución

Cada ejecución abre y cierra con una línea en este formato:

```
Etapa n de 6 — nombre | paso actual | resultado | siguiente paso
```

Ejemplo de cierre: `Etapa 2 de 6 — E1 contrato y build | recuperación de fuentes | tabla Crimson recuperada | matriz DTCG`.

«Paso k de M» se usa solo cuando existe un plan concreto para esa ejecución. Sin plan, se omite. Las etapas se actualizan en este archivo y en ningún otro.
