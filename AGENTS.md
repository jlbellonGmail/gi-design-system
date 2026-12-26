# GI-DESIGN-SYSTEM

## Contexto

Leer README.md, docs/design/BASELINE.md y docs/design/DESIGN-03.md. DESIGN-03 revisión 0.2 tiene aprobación humana con correcciones obligatorias; no es una implementación publicada.

## Reglas del proyecto

- Preservar las decisiones aprobadas de DESIGN-02: GI Crimson, Inter UI/datos, Geist Sans lectura, Noto internacional, Lucide y accesibilidad.
- Paleta GI aprobada el 10/12/2026: docs/design/DESIGN-02-APROBACION.md. Los seis primitivos no se modifican; toda variante derivada sale de scripts/palette/gi-palette.mjs y debe pasar los pares de contraste. No atribuir a la paleta aprobada los valores ilustrativos de los ejemplos.
- Recuperar la fuente estratégica original desde DESIGN-01, tal como indicó José Luis; la recuperación parcial no demuestra ausencia en ese chat.
- DTCG 2025.10 debe estar completo: matriz normativa de Format, Color y Resolver con todas las obligaciones aplicables probadas. Las convenciones GI no recortan el estándar. Style Dictionary es un candidato condicionado a cerrar sus brechas.
- El repositorio definitivo está en D:\Proyectos\gi-design-system, con remoto privado jlbellonGmail/gi-design-system. No cambiar ese destino por conveniencia. C:\workspace\gi-design-system es solo un respaldo; no publicar cambios en él.
- Cero costos adicionales de licenciamiento; no introducir dependencias premium obligatorias. Verificar licencia de las versiones efectivamente distribuidas.
- Validar aislamiento multi-tenant y accesibilidad en comportamientos observables.
- Mantener separadas las decisiones aprobadas, propuestas, ejemplos y resultados ejecutados.
- No inventar comandos ni evidencias de AI-NATIVE. Está adoptado en v4.0.2 con el perfil static-site; `ai-native.lock.json` y `.ai-native/` los gestiona el bootstrap y no se editan a mano. Las actualizaciones se hacen con `ai-native upgrade` y solo a releases estables verificadas.
- Seguimiento: docs/ROADMAP.md es la única fuente del estado de etapas (E0–E5) y pendientes; actualizarlo ahí y no duplicarlo en otros archivos. Cada ejecución informa al abrir y al cerrar: «Etapa n de 6 — nombre | paso actual | resultado | siguiente paso». Usar «paso k de M» solo si existe un plan concreto para esa ejecución.
- Máxima rigurosidad en las garantías, mínima burocracia en la ejecución.

## Verificación de esta etapa

`node scripts/validate-design.mjs`

Controles de AI-NATIVE: `node .ai-native/ai-native.mjs status --check` y `node .ai-native/ai-native.mjs l3 --base origin/main --require-base --cache ~/.ai-native/cache`.

Ruta canónica en la estación Windows: AI-NATIVE guarda la release activa según cómo esté escrita la ruta del proyecto (mayúsculas incluidas), y git devuelve la grafía del disco (`D:\proyectos`). Agregar `--project D:/Proyectos/gi-design-system` a ambos controles; sin eso pueden dar `NEEDS_SYNC` aunque el repositorio esté bien.

Este comando valida los ejemplos y la integridad documental. No prueba un Theme Engine productivo ni certifica conformidad DTCG/WCAG.
