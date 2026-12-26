# 004 — Tareas

- [x] **T1. Hallazgos bajos de DESIGN-04.** RF-12, RF-13, RF-14, RF-15, RF-16, RF-17
  - Done when: cada hallazgo tiene una prueba que falla antes del cambio y pasa después.
- [x] **T2. Manifiesto y resolución en `@gi/shell`.** RF-1, RF-2, RF-3, RNF-4
  - Done when: `node --conditions=gi-source --test "packages/shell/test/*.test.ts"` y el typecheck pasan.
- [x] **T3. Estado, auditoría, superadmin y autorización en el servidor.** RF-4, RF-5, RF-6, RF-7, RF-8, RF-9, RF-10, RNF-2, RNF-3
  - Done when: las pruebas de `apps/shell/test/` pasan, incluidas las de aislamiento y concurrencia.
- [x] **T4. Pantalla de administración y composición desde el catálogo.** RF-6, RF-7, RF-11, RNF-1
  - Done when: las pruebas de navegador dirigidas activan y desactivan un módulo en dos tenants.
- [x] **T5. Documentación y CI.** RNF-3
  - Done when: DESIGN-05.md y ROADMAP están al día y el CI de la rama queda en verde.
- [x] **T6. Hallazgos bajos de la revisión final, pedidos antes del merge (26/12/2026).** RF-1, RF-4, RF-6, RF-11, RNF-1
  - Done when: cada corrección tiene una prueba dirigida (el comentario sobre el correo es solo texto) y el CI de la rama queda en verde. La revisión independiente del cambio final no es un criterio de la tarea: es el gate del PR y queda en `reviews.jsonl`.
