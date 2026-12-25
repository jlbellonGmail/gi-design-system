# 003 — Tareas

- [x] **T1. Contratos `@gi/shell`.** RF-10, RF-14, RF-17
  - Done when: `node --conditions=gi-source --test "packages/shell/test/*.test.ts"` pasa y el typecheck pasa.
- [x] **T2. BFF: sesión, tenants, autorización y proxys.** RF-1, RF-2, RF-3, RF-4, RF-5, RF-6, RF-7
  - Done when: las pruebas de `apps/shell/test/` pasan.
- [x] **T3. Portal web y módulo Países.** RF-8, RF-9, RF-10, RF-11, RF-12, RF-13, RF-14, RF-15, RF-16, RNF-2, RNF-3
  - Done when: `npm run build:shell` construye desde paquetes instalados.
- [x] **T4. Pruebas de navegador.** RF-8, RF-9, RF-10, RF-11, RF-12, RF-13, RF-14, RF-15, RF-16, RNF-1
  - Done when: `npx playwright test apps/shell` pasa en tres navegadores.
  - Evidencia (25/12/2026, local, un navegador por vez con `--workers=1`): 34/34 en Chromium, Firefox y WebKit. Una corrida previa de los tres juntos superó el límite de 10 minutos con fallos en Firefox y no cuenta como resultado.
- [x] **T5. Demo, CI, licencias y documentación.** RNF-3, RNF-4, RNF-5
  - Done when: `demo:shell` inicia y detiene sin residuos, G11 incluye el Shell y el CI queda en verde.
  - Evidencia: corridas de `sdd review validate` (demo `start`/`stop`, G11) y CI de la rama, adjuntas al paquete de revisión.
  - Evidencia (25/12/2026): CI run 51860463889 sobre `89a932f` con los cinco jobs en verde; demo `start`/`status`/`stop` y G11 en PASS en las validaciones registradas.
