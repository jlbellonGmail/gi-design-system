# 003 — Tareas

- [x] **T1. Contratos `@gi/shell`.** RF-10, RF-14, RF-17
  - Done when: `node --conditions=gi-source --test "packages/shell/test/*.test.ts"` pasa y el typecheck pasa.
- [x] **T2. BFF: sesión, tenants, autorización y proxys.** RF-1 a RF-7
  - Done when: las pruebas de `apps/shell/test/` pasan.
- [x] **T3. Portal web y módulo Países.** RF-8 a RF-16, RNF-2, RNF-3
  - Done when: `npm run build:shell` construye desde paquetes instalados.
- [x] **T4. Pruebas de navegador.** RF-8 a RF-16, RNF-1
  - Done when: `npx playwright test apps/shell` pasa en tres navegadores.
- [ ] **T5. Demo, CI, licencias y documentación.** RNF-3, RNF-4
  - Done when: `demo:shell` inicia y detiene sin residuos, G11 incluye el Shell y el CI queda en verde.
