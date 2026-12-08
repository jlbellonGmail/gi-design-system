# GI Design System

Estándar transversal de identidad, componentes y experiencia de usuario para el ecosistema GI, con marca blanca multi-tenant, accesibilidad e internacionalización.

## Estado

Etapa, pendientes y próximo paso: [Roadmap](docs/ROADMAP.md), única fuente del estado. DESIGN-03 (arquitectura de Design Tokens y Theme Engine) está aprobada por José Luis con las correcciones de la revisión 0.2; no es una implementación productiva.

Decisiones recuperadas de DESIGN-02: GI Crimson; Inter Variable para operación y datos; Geist Sans para párrafos; Noto como respaldo internacional; Lucide; temas claro, oscuro y de alto contraste; objetivo WCAG 2.2 AA. Licenciamiento adicional: cero.

La tabla exacta de valores de GI Crimson debe verificarse en las fuentes originales de DESIGN-01/DESIGN-02 antes de publicar la primera paleta estable. Ningún valor ilustrativo de DESIGN-03 sustituye esa decisión.

Correcciones obligatorias: DTCG 2025.10 completo (Format, Color y Resolver); repositorio definitivo en D:\Proyectos\gi-design-system; fuente estratégica DESIGN-01.

Repositorio: D:\Proyectos\gi-design-system, publicado como privado en https://github.com/jlbellonGmail/gi-design-system (rama main). La copia anterior, C:\workspace\gi-design-system, se conserva solo como respaldo de lectura.

AI-NATIVE: plataforma v4.0.2 adoptada con el perfil oficial static-site, verificada por checksum, atestación y revocaciones. El estado detallado y los pendientes están en [Estado de entrega](docs/design/ESTADO-ENTREGA.md).

## Documentación

- [Roadmap y seguimiento](docs/ROADMAP.md)
- [Propuesta DESIGN-03](docs/design/DESIGN-03.md)
- [Prompt ejecutado](docs/design/DESIGN-03-prompt.txt)
- [Trazabilidad de decisiones anteriores](docs/design/BASELINE.md)

## Desarrollo

Repositorio inicial de documentación. La arquitectura describe paquetes futuros; aún no se publicaron paquetes ni se desplegaron temas.

Controles de esta etapa:

```
node scripts/validate-design.mjs
node .ai-native/ai-native.mjs status --check
node .ai-native/ai-native.mjs l3 --base origin/main --require-base --cache ~/.ai-native/cache
```

Principio: máxima rigurosidad en las garantías, mínima burocracia en la ejecución.
