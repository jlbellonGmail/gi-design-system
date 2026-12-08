# GI-DESIGN-SYSTEM

## Contexto

Leer README.md, docs/design/BASELINE.md y docs/design/DESIGN-03.md. DESIGN-03 es una propuesta pendiente de aprobación humana, no una implementación publicada.

## Reglas del proyecto

- Preservar las decisiones aprobadas de DESIGN-02: GI Crimson, Inter UI/datos, Geist Sans lectura, Noto internacional, Lucide y accesibilidad.
- No atribuir a la paleta aprobada los valores ilustrativos de los ejemplos. Recuperar la tabla exacta antes de la primera release.
- Cero costos adicionales de licenciamiento; no introducir dependencias premium obligatorias. Verificar licencia de las versiones efectivamente distribuidas.
- Validar aislamiento multi-tenant y accesibilidad en comportamientos observables.
- Mantener separadas las decisiones aprobadas, propuestas, ejemplos y resultados ejecutados.
- No inventar comandos ni evidencias de AI-NATIVE. Su adopción requiere verificaciones oficiales y un lock generado por el bootstrap.
- Máxima rigurosidad en las garantías, mínima burocracia en la ejecución.

## Verificación de esta etapa

`node scripts/validate-design.mjs`

Este comando valida los ejemplos y la integridad documental. No prueba un Theme Engine productivo ni certifica conformidad DTCG/WCAG.
