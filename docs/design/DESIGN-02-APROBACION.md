# Aprobación humana de la identidad visual DESIGN-02

| Dato | Valor |
| --- | --- |
| Decisión | Aprobación formal (HITL) de la identidad visual definida en DESIGN-02. |
| Aprobó | José Luis Bellon. |
| Fecha | 10/12/2026. |
| Fuente | Instrucción «GI-DESIGN-SYSTEM — DESIGN-03 — Cierre y consolidación», sección 1, transcrita abajo sin cambios de valores. |
| Alcance | Aprueba la identidad visual. No aprueba el PR #1 ni una release: eso sigue requiriendo la aprobación humana final. |

## Paleta oficial GI

| Token primitivo | HEX | Aplicación | Token en el catálogo |
| --- | --- | --- | --- |
| GI Crimson | #C8102E | Identidad y acciones principales | `ref.color.gi.crimson` |
| GI Graphite | #18212B | Texto principal e identidad neutra | `ref.color.gi.graphite` |
| GI Slate | #526071 | Texto secundario | `ref.color.gi.slate` |
| GI Cloud | #F7F8FA | Fondo general | `ref.color.gi.cloud` |
| GI White | #FFFFFF | Superficies de trabajo | `ref.color.gi.white` |
| GI Silver | #E0E5EB | Separadores decorativos | `ref.color.gi.silver` |

Los valores son definitivos: no se reinterpretan ni se modifican. El rojo se usa con moderación, priorizando superficies neutras, limpias y elegantes.

También quedan aprobados:
- Inter Variable para interfaces operativas, formularios, controles, grillas y datos.
- Geist Sans para párrafos, contenidos descriptivos y lectura prolongada.
- Noto como fallback tipográfico internacional según escritura.
- Lucide como iconografía oficial.
- Enterprise Minimalism como lenguaje visual.
- Los temas Light, Dark y High Contrast.
- La marca blanca multi-tenant.
- El resto de las definiciones de DESIGN-02.

## Cómo se aplica (implementación, no parte de la decisión)

- **Primitivos.** Los seis valores están exactos en `tokens/ref/color.tokens.json` (`ref.color.gi`). La escala neutral los usa como anclas por alias: White=0, Cloud=50, Silver=200, Slate=600 y Graphite=900. La marca `gi` fija `brand.600` en Crimson.
- **Roles semánticos:**
  - Acción principal: Crimson con texto blanco (5,88:1) en claro y en oscuro.
  - Texto principal: Graphite.
  - Texto secundario: Slate.
  - Fondo general: Cloud.
  - Superficies: White.
  - Separador decorativo: Silver.
  - Modo oscuro: superficie Graphite. Ahí el fondo Crimson del botón primario queda a 2,76:1 contra Graphite (3,10:1 contra el fondo general oscuro). WCAG 1.4.11 no exige ese contraste cuando la etiqueta de texto identifica el control (texto blanco 5,88:1), y el foco tiene su propio anillo, que sí se mide. Por eso `contracts/contrast-pairs.json` no declara el par. Si se quisiera 3:1 contra la superficie, el botón oscuro necesitaría un fondo derivado distinto de Crimson: es una decisión de identidad, no técnica.
- **Variantes derivadas.** El resto de los pasos se deriva en `scripts/palette/gi-palette.mjs`: la escala neutral se interpola en OKLCH entre las anclas y la de marca sale de gi-seed-v1 desde Crimson. De ahí salen hover, pressed, alto contraste, selección y los neutros intermedios. Ninguna es un primitivo aprobado; el gate de contraste del build las valida en los cuatro contextos de color.
- **Semántica de estado.** Danger, success, warning e info no forman parte de esta paleta y no se modificaron. Danger (#C4161C) es cercano a Crimson. DESIGN-03 §9 exige distinguirlos por tratamiento y contexto (texto e ícono además del color).
