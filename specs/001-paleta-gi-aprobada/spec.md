# 001 — Paleta GI aprobada

Status: implemented

## Contexto y objetivo

José Luis aprobó el 10/12/2026 la identidad visual de DESIGN-02 (registro: `docs/design/DESIGN-02-APROBACION.md`). La marca `gi` usaba una paleta provisional que bloqueaba la release (G12). Objetivo: incorporar los seis primitivos aprobados exactamente y derivar el resto con accesibilidad verificada, sin cambiar la arquitectura de E1–E5.

Usuarios: equipos que consumen `@gi/tokens` y el Theme Engine; tenants de marca blanca.

## Requisitos funcionales

- RF-1. THE SYSTEM SHALL contener los seis primitivos con sus valores exactos: Crimson #C8102E, Graphite #18212B, Slate #526071, Cloud #F7F8FA, White #FFFFFF y Silver #E0E5EB.
- RF-2. THE SYSTEM SHALL asignar cada primitivo al rol aprobado:
  - Crimson: acción principal.
  - Graphite: texto principal.
  - Slate: texto secundario.
  - Cloud: fondo general.
  - White: superficies.
  - Silver: separadores decorativos.
- RF-3. THE SYSTEM SHALL generar toda variante no primitiva de forma determinista y reproducible a partir de los primitivos, sin alterarlos.
- RF-4. THE SYSTEM SHALL cumplir los pares de contraste WCAG 2.2 AA declarados en los cuatro contextos de color de `gi` (claro, oscuro, alto contraste claro y alto contraste oscuro).
- RF-5. WHILE un tenant de marca blanca tenga marca propia, THE SYSTEM SHALL conservar su acción principal y su aislamiento.
- RF-6. THE SYSTEM SHALL aplicar en interfaz las tipografías e iconos aprobados:
  - Inter en controles y datos.
  - Geist en lectura.
  - Noto según la escritura.
  - Lucide como iconos.
- RF-7. THE SYSTEM SHALL marcar la marca `gi` como `approved`. G12 solo puede quedar pendiente de la aprobación humana final y de condiciones reales no satisfechas.
- RF-8. IF la demo del piloto se ejecuta en cualquiera de los tres navegadores, THEN THE SYSTEM SHALL entregar las respuestas de la API de desarrollo completas, sin cortes de conexión. Este requisito surgió al validar RF-4 y RF-6 en WebKit.

## Requisitos no funcionales

Build reproducible byte a byte. Conformidad DTCG 2025.10 sin regresión (G01). Cero dependencias nuevas.

## Casos límite

- Silver no alcanza 3:1 sobre blanco, así que solo sirve como separador decorativo, exento por WCAG 1.4.11. Los bordes interactivos usan un neutro derivado.
- Crimson con texto blanco da 5,88:1 y no llega al 7:1 del alto contraste. En alto contraste se usa una variante derivada más oscura.
- Danger (#C4161C) es parecido a Crimson. Se distinguen por tratamiento (DESIGN-03 §9); la semántica de estado no se modifica.

## No objetivos

- Cambiar la semántica de estado, foco o datos.
- Rediseñar componentes o arquitectura.
- Publicar una release.
- Fusionar el PR.

## Criterios de aceptación

- RF-1 a RF-7 verificados por pruebas ejecutadas: `packages/theme-build/test/palette.test.ts` y la prueba E2E de tipografía.
- Gates G01–G12 en el commit final, sin regresiones.
- Revisión independiente aislada.
