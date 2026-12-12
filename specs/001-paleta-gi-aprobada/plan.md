# 001 — Plan

- **RF-1, RF-3: primitivos y derivación.** `scripts/palette/gi-palette.mjs` escribe dos cosas:
  - `ref.color.gi.*` con los seis valores exactos, más la escala `neutral` anclada por alias: 0=White, 50=Cloud, 200=Silver, 600=Slate, 900=Graphite.
  - `themes/gi/brand.tokens.json`, con `brand.600` igual a Crimson.

  Pasos derivados:
  - Neutros: conservan la luminosidad OKLCH de los pasos que reemplazan, con pares ya probados, y toman tono y croma interpolados entre las anclas.
  - Marca: sale de gi-seed-v1 desde Crimson.

  Un modo `--check`, cubierto por prueba, garantiza la reproducibilidad. Descartado: editar los hex a mano, porque no es reproducible ni auditable. También descartado: generar 50–950 sin anclar los primitivos, porque los alteraría.
- **RF-2: roles.** Se reutilizan los mapeos `sys`; solo `border.default` en claro pasa a `neutral.200`, que es Silver. En oscuro, la marca `gi` usa Crimson con texto blanco (`ref.color.role.dark`). Descartado: Crimson 400 con texto oscuro (anterior), porque la identidad aprobada es Crimson.
- **RF-4.** Gate de contraste del build en los cuatro contextos; la prueba exige 0 pares fallidos.
- **RF-5.** Los primitivos están en `ref`, que no se publica; la API pública no cambia (G09). La prueba verifica que las marcas ficticias conservan su acción.
- **RF-6.** La prueba E2E verifica la fuente computada, que la fuente esté cargada y los SVG Lucide.
- **RF-7.** El estado `approved` sale del archivo de marca, pasa al manifiesto e índice, y lo lee G12.
- **RF-8.** Servidor de desarrollo:
  - keep-alive de 120 s en el servidor y en la API hija.
  - Pool keep-alive de 60 s en el proxy.
  - Cuerpo completo con `content-length`.
  - Descartado: `Connection: close`, porque en Windows trunca respuestas grandes.
- **Riesgos.** Cambia el valor de 1292 declaraciones CSS: la versión 0.1.0 no está publicada y se reescribe su línea base de G09. Rollback: revertir el commit.
