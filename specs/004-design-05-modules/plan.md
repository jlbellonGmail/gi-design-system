# 004 — Plan

- **Manifiesto y reglas (RF-1 a RF-3, RNF-4): `@gi/shell`.** Tipos y funciones puras: validar manifiestos, detectar ciclos y resolver disponibilidad con su motivo. Contrato 1.1, aditivo. Una sola implementación para servidor y página. Descartado: duplicar las reglas en cada lado.
- **Catálogo (RF-1):** datos en `apps/shell/catalog.json`, leídos por el servidor; el código de cada módulo sigue registrado en `src/modules.ts` por identificador.
- **Estado y auditoría (RF-6 a RF-10): `apps/shell/server/module-store.mjs`.** Documento con revisión, habilitaciones y auditoría de solo agregado; escritura atómica (archivo temporal y renombrado); concurrencia optimista por revisión. En memoria para pruebas. Ruta: `.cache/shell-state/modules-<identidad>.json` (`GI_SHELL_MODULES_STATE`), fuera de `.cache/shell`, que `demo:shell:stop` borra. Descartado: Supabase (requiere migraciones y queda fuera de los límites de esta etapa).
- **Superadmin (RF-4):** el servidor lo decide por el correo que devuelve el proveedor, en cada petición. El navegador solo recibe un indicador para mostrar la pantalla.
- **Autorización (RF-5):** cada ruta de módulo declara su acción; la lista blanca de Reference pasa a asociar ruta y acción.
- **API:** `GET /api/shell/admin/modules`, `POST /api/shell/admin/modules`, `GET /api/shell/admin/audit`. Mismo control de origen y JSON que el resto de los POST.
- **Pantalla (RF-11): `/admin/modules`,** parte del Shell y no un módulo: no puede deshabilitarse a sí misma.
- **Pruebas de navegador:** cada archivo que cambia habilitaciones levanta su propio servidor en un puerto efímero, con estado en memoria, para no afectar a las demás.
- **Riesgos.** Un superadmin mal configurado habilita módulos en todos los tenants: lista vacía por defecto, decisión en servidor y auditoría. Archivo local de un solo proceso: no sirve para varias instancias. Sin migración de datos.
- **Rollback:** revertir el PR; el archivo de estado es descartable.
