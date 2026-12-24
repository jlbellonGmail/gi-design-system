# 001 — Tareas

- [x] **T1. Registrar la aprobación y derivar la paleta.** RF-1, RF-3
  - Done when: `npm run palette:gi` informa que los archivos coinciden con la derivación, y la prueba de primitivos pasa.
- [x] **T2. Asignar roles, incluidos oscuro y alto contraste.** RF-2, RF-4
  - Done when: el build de tokens pasa el gate de contraste en los cuatro contextos y `palette.test.ts` verifica cada rol.
- [x] **T3. Conservar la marca blanca y el estado de G12.** RF-5, RF-7
  - Done when: las marcas ficticias conservan su acción principal, `index.gi.status` es `approved` y G12 solo bloquea por aprobación humana.
- [x] **T4. Verificar tipografía e iconos en el navegador.** RF-6
  - Done when: la prueba E2E de tipografía pasa en Chromium, Firefox y WebKit.
- [x] **T5. Corregir la API de desarrollo bajo WebKit.** RF-8
  - Done when: el flujo de branding pasa en los tres navegadores y la suite completa pasa sin fallas.
