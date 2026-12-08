# DESIGN-03 — Arquitectura de Design Tokens y Theme Engine

Fecha: 8 de diciembre de 2026. Revisión: 0.2. Estado: arquitectura aprobada por José Luis, con las correcciones obligatorias registradas en esta revisión. Implementación y conformidad aún no acreditadas.

## 1. Decisión recomendada

GI tendrá una fuente canónica de tokens en JSON DTCG 2025.10, un compilador que genera artefactos por plataforma y un Theme Engine pequeño que selecciona temas ya validados. Los componentes consumirán roles semánticos estables. Una marca podrá cambiar su identidad sin duplicar componentes ni debilitar las garantías de accesibilidad.

Recomendación tecnológica: JSON Schema con Ajv para contratos GI, TypeScript para las interfaces del motor y CSS Custom Properties para web. Style Dictionary queda como candidato a transformador, sujeto a demostrar conformidad completa de la solución con DTCG 2025.10. GI aplicará políticas de marca y accesibilidad sin recortar el estándar. El trabajo de transformación se realizará al compilar o al guardar una marca, evitando resolver el grafo durante cada render.

La documentación de Style Dictionary advierte soporte incompleto de DTCG 2025.10. Por orden de José Luis, esa limitación no se traslada al contrato de GI: se exige soporte completo de Format, Color y Resolver 2025.10, con todas sus obligaciones normativas aplicables. El proveedor sólo se confirma después de demostrarlo con una matriz de conformidad. Se prioriza reutilización open source; una integración o complemento deberá cerrar las brechas y probarse, o se elegirá otra solución. No se publicará GI como compatible completo mientras exista una obligación sin implementar o verificar. [S1–S4]

El núcleo será independiente de React, Vue, Angular, Tailwind, Supabase y cualquier editor visual. Los adaptadores se incorporarán cuando exista un consumidor real. La primera implementación verificable será web; móvil y desktop compartirán contratos, pero tendrán validación propia.

## 2. Definiciones preservadas y trazabilidad

| Tema | Definición que se preserva |
| --- | --- |
| Identidad | Enterprise Minimalism; claridad, delicadeza visual y consistencia empresarial. |
| Marca GI | Paleta GI Crimson aprobada en DESIGN-02. |
| Tipografía | Inter Variable para operación y datos; Geist Sans para lectura de párrafos. |
| Internacional | Noto por escritura como respaldo, junto con fuentes de sistema. |
| Iconografía | Lucide; nombres semánticos y uso accesible. |
| Personalización | Marca blanca por tenant; experiencia coherente entre módulos. |
| Temas | Claro, oscuro y alto contraste; alto contraste se modela como eje independiente. |
| Accesibilidad | Objetivo WCAG 2.2 AA; medidas adicionales de GI identificadas como política propia. |
| Plataformas | Web, Android, iOS, desktop y canales conversacionales según sus capacidades. |
| Licencias | Cero costos adicionales; uso comercial y marca blanca compatibles; sin funciones premium necesarias. |

José Luis aclaró que el documento estratégico referido como DESIGN-00 y las definiciones de colores están en el chat DESIGN-01: Diseño UI UX transversal. Ésa es la fuente a recuperar; DESIGN-02 contiene la aprobación posterior de GI Crimson y las decisiones tipográficas. La búsqueda automática recuperó fragmentos estratégicos, pero todavía no el texto íntegro ni la tabla exacta Crimson. Esto es una limitación de recuperación de esta sesión, no una afirmación de que falten en el chat. El #C8102E de la propuesta inicial no se adopta por inferencia como el Crimson final. La arquitectura queda aprobada; publicar la primera paleta estable requiere verificar sus valores originales.

## 3. Referentes internacionales y decisiones de GI

Comparación cualitativa para las necesidades de GI; no es un ranking universal ni un benchmark de rendimiento.

| Referente | Patrón aprovechable | Aplicación propuesta en GI |
| --- | --- | --- |
| DTCG | Formato interoperable y resolución por contextos. | Fuente de intercambio versionada; contexto separado del token. |
| Microsoft Fluent 2 | Valores globales y alias con significado; soporte de temas. | Separar referencias de roles semánticos. [S5] |
| IBM Carbon | Roles estables con valores por tema; superficies contextuales. | Componentes que conservan sus nombres al cambiar de tema; tres niveles de superficie antes de introducir un motor de capas. [S6] |
| Material 3 / Color Utilities | Generación de esquemas desde un color y bibliotecas reutilizables. | Candidato opcional para sugerir paletas; sus salidas deben pasar las reglas GI. [S7] |
| CSS estándar | Variables heredables y mecanismos de preferencias. | Cambio por scope sin un proveedor JavaScript obligatorio por componente. [S8–S9] |

GI adopta los patrones. La identidad de los referentes no sustituye la identidad aprobada. Los estados financieros o de validación se mantienen separados del color principal de marca.

## 4. Alternativas tecnológicas y licencias

| Alternativa | Licencia / condición observada | Evaluación y decisión |
| --- | --- | --- |
| Style Dictionary | Apache-2.0. | Candidato para transformaciones y salidas multiplataforma. Soporte 2025.10 parcial documentado: su adopción exige cerrar y verificar todas las brechas normativas en la solución completa. [S4, S10] |
| Terrazzo | MIT. | Alternativa orientada a DTCG y generación. Evaluarla contra la misma matriz completa; no se presume conformidad ni se suman compiladores sin necesidad. [S11] |
| @tokens-studio/sd-transforms | MIT para ese paquete. | Sólo si una importación real lo necesita. Su licencia no prueba que todas las funciones del producto Tokens Studio sean gratuitas. [S12] |
| Material Color Utilities | Apache-2.0. | Opcional, fuera del runtime inicial. GI Crimson existente no se regenera con otro algoritmo. [S7] |
| CSS Custom Properties + JS mínimo | Estándares de plataforma; código GI. | Recomendado para web, sin una librería de theming obligatoria. |
| Motor completo propio | Código GI. | Evitar duplicar parsers, formatos y mantenimiento. Reutilizar primero; los complementos necesarios para DTCG completo deberán tener pruebas y mantenimiento definidos. |
| Tema ligado a framework o CSS-in-JS | Depende de la librería. | Puede ser un adaptador consumidor; no será fuente canónica ni requisito transversal. |
| Editor o sincronización comercial | Funciones y planes variables. | Fuera de la cadena obligatoria. JSON + Git deben permitir todo el flujo. |

Ajv tiene licencia MIT; Playwright, Apache-2.0; axe-core, MPL-2.0. Este último se limita inicialmente a herramientas de prueba, manteniendo avisos y obligaciones aplicables a modificaciones del software. Inter, Geist y las fuentes Noto elegidas se registrarán con OFL-1.1; Lucide publica ISC e incluye avisos de elementos derivados de Feather. [S13–S19]

El gate verifica licencias de versiones y archivos efectivamente distribuidos, también dependencias transitivas. Conservar LICENSE/NOTICE/OFL y nombres reservados cuando correspondan. La marca blanca cambia la identidad visible del producto; los avisos de terceros permanecen en la distribución y en su sección legal. No se impone publicar el código propietario de GI por adoptar esta arquitectura.

No se contratará hosting, un registro, CI ni un servicio de diseño para hacer funcionar el flujo. Se usarán capacidades existentes o ejecución local. Licenciamiento adicional cero no equivale a consumo ilimitado gratuito de infraestructura: si una opción exige un plan adicional, no se adopta.

## 5. Tres niveles de tokens

| Nivel | Ejemplo | Responsabilidad | Consumidores |
| --- | --- | --- | --- |
| ref | ref.color.brand.600 | Valor de referencia: paleta, escala, familia, duración. | Roles sys; código interno del sistema. |
| sys | sys.color.action.primary.background | Intención estable e independiente de marca/plataforma. | Aplicaciones y componentes. |
| comp | comp.button.primary.background | Contrato particular de un componente cuando agrega una decisión propia. | Implementación del componente. |

Dependencia permitida: comp hacia sys; sys hacia ref u otro sys sin ciclos. ref no referencia sys ni comp. Las aplicaciones consumen sys; el paquete de componentes puede consumir comp. No se crean cientos de tokens comp que sólo dupliquen sys sin necesidad.

Nombres en inglés, segmentos kebab-case y rutas con puntos. Ejemplo: sys.color.text.primary; salida CSS --gi-sys-color-text-primary. El nombre no incluye light, dark, tenant, un hexadecimal ni un nombre de empresa. La escala ref sí puede usar números. Colisiones después de transformar nombres, incluso en Swift/Kotlin, bloquean el build.

| Familia | Roles iniciales propuestos |
| --- | --- |
| color | surface.canvas/default/raised, text.primary/secondary/inverse, border.default/interactive, action.primary.*, status.success/warning/danger/info.*, focus.ring, selection.*, overlay.scrim, data.categorical/sequential/diverging. |
| typography | family.ui/reading/international; body.*, heading.*, label.*, data.*. |
| spacing y sizing | spacing.*, control.height, control.padding.*, icon.size, target.minimum, layout.gutter. |
| shape | radius.*, border.width.*; sombras y elevación con salidas específicas. |
| motion | duration.*, easing.*, transition.*; modo reducido con reglas de comportamiento. |
| layout | anchos máximos y breakpoints donde haya un uso real; z-index por roles cerrados. |

Breakpoints no se interpolan mediante var() en media queries convencionales: se generan constantes o consultas CSS en build. Logos, traducciones, monedas, zonas horarias y reglas de negocio no son tokens. Los activos de marca van en un manifiesto de activos.

## 6. Convenciones GI v1 sobre DTCG 2025.10 completo

DTCG 2025.10 es un informe final de Community Group; no debe presentarse como una W3C Recommendation. GI fija esa edición para intercambio y usa JSON estricto, tokens tipados y alias explícitos. Las dimensiones y los colores utilizan sus representaciones estructuradas. [S1–S3]

Se retira el perfil técnico reducido propuesto en la revisión 0.1. La solución debe procesar los tipos, estructuras y comportamientos obligatorios de Format, Color y Resolver 2025.10: tipos e herencia, grupos y extensiones, referencias y subpropiedades cuando la especificación las exige, reglas de resolución, espacios de color, contextos, orden y diagnósticos. La matriz de conformidad se deriva de los textos normativos, sin sustituirlos por esta enumeración resumida. Las funciones que el estándar define como opcionales se identifican como tales y se declara su soporte; no se presenta una obligación como opcional para eludirla.

Las convenciones GI v1 describen nombres, ownership, roles, personalización, accesibilidad y versionado del producto. No son una variante ni un recorte de DTCG. Un documento DTCG válido puede ser leído por el procesador aunque no cumpla las convenciones de autoría GI; al incorporarlo al catálogo oficial, se aplican las reglas de gobierno por separado. La falta de capacidad de un destino, como un espacio de color no disponible en una plataforma, se resuelve en su adaptador mediante conversión/fallback declarado y probado, conservando la fuente canónica sin degradarla silenciosamente.

Antes de E1 terminado, contracts/dtcg-conformance-matrix.json vinculará cada requisito normativo de los tres módulos con casos válidos, inválidos, resultado esperado y evidencia. Ninguna obligación aplicable puede quedar omitida, pendiente o marcada PASS sin ejecución. La validación sintáctica con Ajv no reemplaza pruebas de resolución, semántica, color ni conformidad. Esta revisión fija un requisito de implementación; no afirma que ya exista soporte completo ni una certificación oficial.

Los metadatos GI se ubican en $extensions, bajo una clave propia. Se propone org.gi.design como identificador del esquema interno, sin afirmar titularidad de ese dominio. Los campos describen ownership, exposición pública, personalización y deprecación; su validación pertenece a GI.

Ejemplo autocontenido: ref.color.brand.600 es un rojo ilustrativo #B01030, NO la paleta aprobada. El hexadecimal se representa mediante componentes normalizados; los usos de marca reales se cargarán desde DESIGN-02.

```json
{
  "ref": {
    "color": {
      "brand": {
        "600": {
          "$type": "color",
          "$description": "Rojo ilustrativo; no es el Crimson aprobado",
          "$value": { "colorSpace": "srgb", "components": [0.6901960784313725, 0.06274509803921569, 0.18823529411764706], "alpha": 1 }
        }
      },
      "white": { "$type": "color", "$value": { "colorSpace": "srgb", "components": [1, 1, 1], "alpha": 1 } }
    },
    "font": {
      "ui": { "$type": "fontFamily", "$value": ["Inter", "Noto Sans", "sans-serif"] },
      "reading": { "$type": "fontFamily", "$value": ["Geist", "Noto Sans", "sans-serif"] }
    },
    "space": { "4": { "$type": "dimension", "$value": { "value": 1, "unit": "rem" } } }
  },
  "sys": {
    "color": {
      "action": {
        "primary": {
          "background": { "$type": "color", "$value": "{ref.color.brand.600}" },
          "foreground": { "$type": "color", "$value": "{ref.color.white}" }
        }
      }
    },
    "font": {
      "ui": { "$type": "fontFamily", "$value": "{ref.font.ui}" },
      "reading": { "$type": "fontFamily", "$value": "{ref.font.reading}" }
    }
  },
  "comp": {
    "button": {
      "primary": {
        "background": { "$type": "color", "$value": "{sys.color.action.primary.background}" },
        "foreground": { "$type": "color", "$value": "{sys.color.action.primary.foreground}" }
      }
    }
  }
}
```

El fallback internacional de este fragmento sólo ilustra Latin. La selección de familias por escritura se define en el apartado 11.

## 7. Contexto, precedencia y resolución

Se separan dos operaciones: primero determinar preferencias efectivas, luego componer y resolver valores. El orden de una cascada CSS no sustituye estas políticas.

### Preferencias efectivas

| Eje | Valores | Política |
| --- | --- | --- |
| scheme | light, dark | Elección explícita del usuario; si es system, SO; si no hay preferencia, default del tenant; último fallback GI light. |
| contrast | standard, high | Usuario high o SO que solicita más contraste activa high. Un default del tenant sólo actúa cuando no hay decisión superior. |
| motion | standard, reduced | Una solicitud reduced del usuario o del SO prevalece; la marca no puede anularla. |
| density | comfortable, compact | Usuario sobre default tenant; la plataforma táctil conserva sus mínimos de interacción. |
| locale/direction | locale canónico, ltr/rtl | Servicio de internacionalización y contexto de contenido; no son colores ni temas de marca. |
| brand | GI o revisión publicada del tenant | Selección autorizada por contexto de aplicación, independiente de la preferencia visual del usuario. |

Forced colors es una capacidad del sistema, distinta del tema high de GI. Cuando está activa, se respeta la paleta de sistema y se conservan bordes y foco visibles. Un tenant no puede desactivarla. [S9]

### Orden de composición propuesto

| Orden | Capa | Puede modificar |
| --- | --- | --- |
| 1 | foundation | Referencias GI, defaults semánticos y bindings de componentes. |
| 2 | brand-ref | Referencias de marca autorizadas y activos separados. |
| 3 | scheme | Roles semánticos light/dark que referencian las referencias finales. |
| 4 | brand-role | Ajustes publicados de roles de marca para ese scheme; no estados de negocio. |
| 5 | density | Tamaños y espacios autorizados; no fuentes ni colores. |
| 6 | script | Familias y métricas necesarias para la escritura; preserva tamaño accesible. |
| 7 | contrast | Overrides protegidos, incluyendo colores interactivos si la marca no alcanza el contraste. |
| 8 | motion | Duraciones y comportamiento reducido protegido. |

Las últimas capas prevalecen sólo dentro de su ownership. Un intento de escribir fuera del conjunto permitido es un error, aunque una capa posterior fuera a corregirlo. Después del ordenamiento se resuelven todos los alias contra el grafo final. Así, un botón apunta al color accesible finalmente elegido, sin quedar ligado al valor anterior.

El resolver DTCG describe fuentes y modificadores; GI agrega límites de personalización y validación. Cada manifiesto se genera por revisión de marca. No se crea un modifier con todos los tenants del sistema. Las referencias externas admitidas por el estándar se gestionan mediante una política de procedencia y un catálogo/cache de recursos autorizados; el build publicado no depende de descargas flotantes. Se preservan las reglas normativas de referencias y se bloquea acceso a recursos no autorizados con un diagnóstico de seguridad, separado de la validez DTCG. El orden es explícito y reproducible. [S2]

Ejemplo de estructura DTCG Resolver, con sólo foundation/scheme/contrast para mostrar el contrato. Su sintaxis y sus referencias internas se comprueban en esta entrega; la conformidad con el esquema oficial se verificará en E1. Los archivos de las demás capas se agregarán según el caso. Las rutas representan archivos futuros, no artefactos ya implementados.

```json
{
  "$schema": "https://www.designtokens.org/schemas/2025.10/resolver.json",
  "version": "2025.10",
  "name": "GI resolver ilustrativo",
  "sets": { "foundation": { "sources": [{ "$ref": "./foundation.tokens.json" }] } },
  "modifiers": {
    "scheme": {
      "contexts": {
        "light": [{ "$ref": "./schemes/light.tokens.json" }],
        "dark": [{ "$ref": "./schemes/dark.tokens.json" }]
      },
      "default": "light"
    },
    "contrast": {
      "contexts": {
        "standard": [],
        "high": [{ "$ref": "./contrast/high.tokens.json" }]
      },
      "default": "standard"
    }
  },
  "resolutionOrder": [{ "$ref": "#/sets/foundation" }, { "$ref": "#/modifiers/scheme" }, { "$ref": "#/modifiers/contrast" }]
}
```

Este ejemplo pequeño no limita el soporte del resolver. El procesador seleccionado debe cubrir las obligaciones completas de DTCG Resolver 2025.10, aunque los temas GI iniciales no utilicen todas sus posibilidades. Si Style Dictionary forma parte de la solución, su adaptador recibirá el grafo normalizado sin perder semántica ni modificar los documentos fuente; la matriz probará todo el recorrido, no sólo una herramienta aislada.

Un mismo resultado deberá producir igual hash sin importar sistema operativo, orden de lectura de archivos o fecha. Ordenar claves al serializar; fijar redondeo y conversión de color; excluir timestamps de los artefactos funcionales y conservarlos en la evidencia.

## 8. Contratos públicos propuestos

Los nombres y formas siguientes son contratos de diseño para implementar. Todavía no son una API publicada ni código compilado.

```typescript
//NUEVO — Interfaces propuestas; toda entrada JSON requiere validación en runtime.
type Scheme = 'light' | 'dark';
type Contrast = 'standard' | 'high';
type Motion = 'standard' | 'reduced';
type Density = 'comfortable' | 'compact';

interface ThemeContext {
  tenantId: string;
  brandRevision: number;
  scheme: Scheme;
  contrast: Contrast;
  motion: Motion;
  density: Density;
  script: string; // código de escritura validado por el adaptador i18n
}

interface ThemeSpecV1 {
  schemaVersion: 1;
  tenantId: string;
  revision: number;
  baseTokenVersion: string; // versión exacta, sin rangos flotantes
  brand: {
    seedSrgb?: string; // #RRGGBB; propuesta de generación, no garantía de contraste
    paletteId?: string; // paleta registrada y validada
    radiusPreset: 'subtle' | 'rounded';
    fontPreset: 'gi'; // v1 conserva Inter/Geist/Noto; ampliable por esquema
    logoLightAssetId?: string;
    logoDarkAssetId?: string;
  };
  defaults: { scheme: Scheme; contrast: Contrast; density: Density };
}

interface ThemeArtifact {
  path: string; // ruta relativa validada, generada por el build
  mediaType: 'text/css' | 'application/json';
  sha256: string;
  bytes: number;
}

interface ThemeManifestV1 {
  schemaVersion: 1;
  tenantId: string;
  brandRevision: number;
  tokenVersion: string;
  tokenContractMajor: number;
  engineRange: string;
  profileVersion: string;
  contentHash: string;
  artifacts: Record<string, ThemeArtifact>;
}

type ThemeErrorCode =
  | 'INVALID_SPEC' | 'UNKNOWN_CONTEXT' | 'UNKNOWN_TOKEN'
  | 'OVERRIDE_FORBIDDEN' | 'ALIAS_CYCLE' | 'ALIAS_MISSING'
  | 'UNSUPPORTED_CAPABILITY' | 'CONTRAST_FAILED'
  | 'VERSION_INCOMPATIBLE' | 'ARTIFACT_UNAVAILABLE'
  | 'INTEGRITY_MISMATCH' | 'REVISION_CONFLICT';

interface ThemeError {
  code: ThemeErrorCode;
  path?: string;
  messageKey: string; // traducido por el consumidor
}

interface ThemeEngine {
  load(manifest: ThemeManifestV1, signal?: AbortSignal): Promise<void>;
  setContext(context: ThemeContext): Promise<void>;
  getContext(): Readonly<ThemeContext>;
  subscribe(listener: (context: Readonly<ThemeContext>) => void): () => void;
  dispose(): void;
}
```

JSON Schema 2020-12 cerrará additionalProperties, límites y formatos. tenantId proviene del contexto autorizado y se coteja con el manifiesto; revision es entero positivo; versión exacta para baseTokenVersion. Se exige exactamente seedSrgb o paletteId; el esquema y las reglas de negocio lo comprobarán. La marca GI utiliza paletteId con su tabla aprobada. IDs de activos sólo pueden resolver recursos propios del tenant o compartidos autorizados.

setContext sólo acepta valores presentes en el manifiesto y compromete el cambio al completar su carga. Un fallo conserva íntegro el tema previo. Cancela peticiones obsoletas al cambiar de tenant; gana la última solicitud vigente. subscribe devuelve unsubscribe; dispose cancela fetches y listeners. No hay un singleton compartido entre requests SSR.

load verifica forma, compatibilidad y procedencia. Los hashes detectan diferencias de bytes; no autentican por sí solos un manifiesto. La confianza proviene del origen autorizado y del proceso de publicación; para CSS mediante link se utiliza SRI cuando corresponda. El engine no acepta CSS de un usuario ni nombres de archivos arbitrarios.

## 9. Marca blanca multi-tenant y publicación dinámica

Cada tenant configura semilla o paleta registrada, radios predefinidos, logos y defaults. Se comienza con una superficie acotada de personalización; no se permiten reglas CSS libres, HTML, scripts ni fuentes remotas arbitrarias. Si un futuro contrato requiere otra tipografía, se agrega como activo licenciado, con métricas y pruebas de escritura y layout.

El color semilla genera una propuesta, con algoritmo y versión fijados. Nunca promete accesibilidad automática. Se evalúan todas las parejas requeridas, estados y contextos antes de publicar. Si no alcanza el contraste, el editor devuelve errores o una alternativa explícita para revisar; no publica silenciosamente otra identidad. El modo high puede utilizar la paleta segura de GI, con menor fidelidad de marca por política conocida.

Los estados danger/success/warning/info conservan su semántica y se distinguen con texto/iconos además de color. Crimson como acción principal y danger como error deben poder diferenciarse por tratamiento y contexto. En gráficos se prueban paletas y se agregan etiquetas, patrones o símbolos; no basta medir contraste de dos colores.

Flujo: borrador → validación/preview → compilación → artefactos inmutables → actualización atómica de la revisión publicada. El editor o API ofrece preview antes de activar. La aprobación cotidiana puede hacerla el administrador autorizado del tenant sin pedir intervención a José Luis; la aceptación de esta arquitectura y los cambios críticos de contratos sí pasan por HITL.

Persistencia propuesta: theme_revision(tenant_id, revision, schema_version, token_version, spec_json, manifest_hash, status, created_by, created_at) y tenant_theme_pointer(tenant_id, active_revision, previous_revision, updated_at). Es un modelo lógico, no una migración SQL ejecutada. La revisión anterior permite rollback por puntero, sin regenerar paquetes.

La creación y activación exigen rol administrador de branding y revisión esperada para evitar sobrescrituras concurrentes. Validar tenant_id tanto al leer como al escribir. Si se usa Supabase: RLS y storage con rutas/autorización por tenant; la clave service-role nunca viaja al cliente. No se necesita un nuevo microservicio: se integra al backend existente o inicialmente al flujo de build.

## 10. Runtime web, SSR y rendimiento

CSS precompilado declara valores en el scope de una raíz GI. El cambio efectivo se hace seleccionando un bundle compatible y atributos de contexto. El motor pequeño maneja preferencias, carga, persistencia y eventos; CSS hace la aplicación visual. Los componentes no recalculan paletas ni reciben un objeto enorme en cada render.

Se propone emitir valores finales literales para las variables públicas en cada scope. Esto simplifica coherencia nativa y evita un error de herencia: una variable definida como alias en un ancestro puede quedar calculada allí y no recomputarse al cambiar una referencia en un descendiente. Si un adaptador conserva var() entre tokens, redeclara todo el cierre de dependencias dentro del mismo scope y lo verifica con una prueba de dos marcas anidadas.

Scopes independientes permiten mostrar previews de dos tenants. Los portales, overlays y modales se montan en el contenedor del scope correcto. Shadow DOM recibe variables por el host; iframe recibe un bootstrap validado propio. No se presupone que el tema atraviese esos límites automáticamente.

SSR obtiene tenant y revisión de la sesión/host autorizado, decide el contexto inicial con las preferencias disponibles y genera HTML y CSS coherentes. Un bootstrap mínimo y compatible con CSP puede usar la preferencia local o del SO antes del primer contenido visible. Si el servidor desconoce el SO, no se promete una ausencia absoluta de cambio de tema: se prueba el fallback y la sincronización temprana. Sin JS hay un tema base funcional y reglas de media query donde correspondan. La hidratación usa el mismo snapshot inicial.

Persistencia de preferencia por usuario y tenant, con versión de esquema; no guardar una revisión completa de CSS en localStorage. La selección de scheme puede ser system; el contexto resuelto siempre contiene light/dark. Cambios de matchMedia se escuchan sólo cuando aplica, y se liberan al desmontar.

Un artefacto de color por marca/revisión y combinación scheme × contrast; densidad, escritura y motion se separan cuando no comparten dependencias. El generador verifica esa independencia; si hay cruces reales, recompone sólo el cierre necesario. No se generan todas las combinaciones de todos los tenants en cada build. Se genera una revisión cuando se necesita y se reutiliza por contentHash.

Cache: claves con tenant, revisión, versión de tokens, adaptador y contexto relevante. Artefactos inmutables pueden tener cache prolongada; el puntero/manifiesto mutable usa revalidación/ETag. Un manifiesto privado exige cache privada o clave que preserve autorización. Nunca cache global sólo por scheme ni retorno del último tenant visto.

Ante error de red: conservar última revisión válida del tenant actual; si no existe, usar bundle GI seguro y marca textual del tenant disponible en la sesión. Se informa el error al host sin romper el flujo. Nunca reutilizar un logo o CSS de otro tenant. Telemetría mínima: versión, revisión, código de error y duración; sin incluir datos personales en hashes públicos.

| Presupuesto inicial propuesto | Criterio |
| --- | --- |
| Motor web | ≤ 8 KiB gzip, excluyendo fonts, iconos y framework; medir build de producción. |
| CSS de tokens cargado por contexto | ≤ 20 KiB gzip para el catálogo inicial; fraccionar por familias si se excede. |
| Cambio con artefactos precargados | p95 ≤ 50 ms desde solicitud hasta siguiente frame aplicado en fixture de 1.000 nodos, equipo/browser documentados. Separar JS, estilo y pintura. |
| SSR/aislamiento | Cero respuestas cruzadas entre tenants y cero warnings de hidratación atribuibles al tema en los fixtures. |
| Fonts | Preload de la fuente crítica de UI; carga de reading y escritura según uso; medir bytes reales sin descargar todo Noto. |

Son presupuestos para aceptar la implementación, no resultados medidos. Un ajuste requiere evidencia y explicación del impacto; no se agregan servicios pagos para alcanzarlos.

## 11. Accesibilidad e internacionalización

Los tokens ayudan, pero no certifican por sí solos WCAG. Formularios, navegación, mensajes y componentes completos necesitan validación en uso.

| Aspecto | Garantía propuesta |
| --- | --- |
| Texto y UI | Evaluar parejas reales: texto normal ≥ 4,5:1, grande ≥ 3:1; información visual de controles/gráficos ≥ 3:1 donde aplica. Incluir placeholder, hover y errores. |
| Foco | Visible y no totalmente oculto; política GI de anillo de 2 px y separación adecuada, validado sobre sus superficies. La apariencia de foco 2.4.13 es AAA, no se presenta como requisito AA. |
| Alto contraste | Objetivo GI de 7:1 para texto normal y 4,5:1 para grande; no equivale a declarar toda la aplicación AAA. |
| Objetivos | AA exige 24 × 24 CSS px o excepciones aplicables; GI propone 44 × 44 como objetivo táctil propio. Compact no puede romperlo. |
| Escalado y reflow | 200% de texto; reflow a 320 CSS px y override de espaciado sin pérdida. Tablas genuinamente bidimensionales se evalúan con su excepción específica. |
| Movimiento | reduced elimina animación decorativa y respeta comportamiento funcional; evitar depender de transitionend para completar operaciones. |

Estos criterios se contrastan con WCAG 2.2 [S20]. Se calculará contraste sobre la representación final correspondiente a la prueba, después de conversión y composición de alpha, no sobre la semilla ni sobre coordenadas OKLCH sin transformar. El procesador conserva los espacios de color exigidos por DTCG; los primeros artefactos web pueden usar un fallback sRGB expresamente generado y comprobado. La prueba de contraste de ese fallback no acredita por sí sola los otros modos de salida.

En forced-colors se usan colores de sistema cuando corresponda y bordes reales: algunas sombras desaparecen. No se aplica forced-color-adjust:none global. La cobertura automatizada se complementa con una comprobación en Windows real. [S9]

Los tokens de tamaño web usan rem para texto/espaciado escalable y px sólo donde la intención lo requiere. Se prueba el cambio de tamaño raíz. Los adaptadores nativos aplican escalado del sistema a texto; no fijan una captura pixel-perfect como criterio universal.

| Área internacional | Política GI |
| --- | --- |
| locale | Referencia al catálogo canónico de GI-COMMON-REFERENCE mediante adaptador; sin dependencia de red para pintar un tema. Mantener snapshot compatible local. |
| Escrituras | Seleccionar Noto Sans Arabic, Noto Sans Hebrew, Noto Sans CJK u otra familia verificada según escritura; no asumir que Noto Sans Latin cubre todos los alfabetos. |
| Tipografía | Inter en controles/datos; Geist en párrafos Latin; fallback por escritura con métricas/line-height suficientes. Usar font-display y ajuste de métricas cuando el adaptador lo soporte. |
| RTL | Propiedades lógicas: inline/block, start/end. Sólo invertir iconos direccionales; logos y símbolos de negocio no se espejan indiscriminadamente. |
| Datos | Formato de números, fechas, monedas y zonas horarias en i18n/negocio; los tokens sólo aportan estilo. Importes con cifras tabulares si la fuente lo soporta. |
| Contenido mixto | Aislamiento bidi para IDs, cuentas e importes; lang y dir correctos por contenido. No derivar dirección únicamente del país. |
| Pruebas | es-AR, en, ar, he y ja como matriz inicial de escritura; pseudolocalización para expansión, cadenas largas y ausencia de glifos. |

Lucide se importa por iconos usados. El registro de iconos semánticos se mantiene separado del token de tamaño, color y stroke. Etiqueta accesible en botones de sólo icono y equivalentes en canales sin SVG. Las fuentes reales, pesos y cobertura se verifican cuando se incorporan los binarios.

## 12. Adaptadores multiplataforma

| Destino | Distribución propuesta | Validación antes de declarar soporte |
| --- | --- | --- |
| Web/PWA | CSS + ES modules tipados + JSON/manifiesto. React/Vue/etc. reciben wrappers opcionales. | Navegadores Chromium/Firefox/WebKit, SSR, CSP, portales y forced colors. |
| Android | Kotlin/Compose y/o recursos XML desde el grafo resuelto. | Compilar consumidor real; dimensiones a dp y texto a sp según intención, escalado y screenshots. |
| iOS | Swift/SwiftUI + assets de color cuando corresponda. | Build de consumidor en macOS, Dynamic Type, light/dark/high y snapshot. No se puede acreditar desde Windows solamente. |
| React Native | Mapas JS/TS por contexto, unidades/semántica del adaptador RN. | Android/iOS reales o emulados; lector de pantalla y escalado. |
| Desktop web | Mismo adaptador web si usa WebView/Electron/Tauri. | Capacidades del motor web, SO y ventanas; no garantiza soporte VB6. |
| Desktop nativo/legacy | Adaptador específico cuando se elija tecnología. | Pérdidas de transparencia, fuentes, zoom y colores documentadas; sólo soporte declarado. |
| HTML email / PDF | Valores finales y assets compatibles; plantilla print propia. | Motores de render reales y fidelidad de tipografía/contraste; no depender de variables CSS en email. |
| Conversacional | Roles, textos e iconos equivalentes según capacidades del canal. | Esquemas y limitaciones del canal. No prometer CSS, fonts o marca blanca completa donde no se permiten. |

Un rem no se transforma mecánicamente a sp. Se preservan roles y se define una base de escala por adaptador. Sombras, elevación, easing y pesos tienen mapeos documentados; si una capacidad requerida no existe, el adaptador informa pérdida o bloquea ese contrato. Un JSON exportado no demuestra que un componente nativo compile o sea accesible.

## 13. Estructura de archivos y paquetes

Se propone un solo repositorio gi-design-system. Los archivos de esta tabla son el destino de implementación, salvo docs/design que se crea en esta etapa.

| Ruta | Contenido |
| --- | --- |
| docs/design/ | Fuente estratégica DESIGN-01 (referida antes como DESIGN-00), DESIGN-02, DESIGN-03, baseline y decisiones; conservar aprobaciones y su historial. |
| tokens/ref/ | color, typography, spacing, sizing, shape y motion en *.tokens.json. |
| tokens/sys/ | Roles semánticos de base. |
| tokens/comp/ | Overrides de componentes justificados. |
| themes/gi/ | Paleta GI aprobada, schemes, contrast y manifiesto base. |
| themes/fixtures/ | Marcas ficticias para pruebas; nunca configuración privada de clientes. |
| resolvers/ | *.resolver.json generados o fuentes declarativas DTCG completas. |
| contracts/ | theme-spec.schema.json, theme-manifest.schema.json, gi-conventions.json, dtcg-conformance-matrix.json, ownership.json, contrast-pairs.json y capabilities.json. |
| packages/tokens/ | Distribución estática; sin dependencia del runtime. |
| packages/theme-engine/ | Selección, contratos y API portable; DOM en adaptador web. |
| adapters/ | web, android, ios y otros a medida que se implementan. |
| scripts/ | Build, validación, diff público y empaquetado. |
| tests/fixtures/ | Casos válidos/inválidos, oráculos esperados y matrices pequeñas. |
| acceptance/ | Planes y evidencia conectados a la versión adoptada de AI-NATIVE. |
| dist/ | Artefactos generados; ignorado en Git, producido por release verificable. |

Paquetes lógicos previstos: @gi/tokens y @gi/theme-engine; scope ilustrativo, no se afirma reserva en npm. Los adaptadores no usados no se publican vacíos. Se comienza con npm workspaces si se necesitan ambos paquetes; no se agrega un monorepo orchestrator por defecto.

Las revisiones privadas de tenants viven en la persistencia autorizada y su almacenamiento de artefactos, no en este Git compartido. No se distribuye un paquete npm con todos los clientes. El consumidor toma un paquete estático fijado o un bundle de release con checksum, más su manifiesto de tenant autorizado.

## 14. Versionado, distribución y compatibilidad

| Objeto | Versionado |
| --- | --- |
| Formato externo | DTCG 2025.10 fijado, independiente del release GI. |
| Convenciones y esquema GI | schemaVersion y profileVersion explícitos; profileVersion identifica convenciones propias, no un subconjunto DTCG. Rechazar mayores desconocidas del esquema GI. |
| Tokens + motor | SemVer; inicialmente release coordinada para reducir combinaciones. |
| Marca de tenant | Revisión inmutable entera y hash; referencia exacta al release de tokens. |
| Artefactos | Dirección por contenido y manifiesto con versión/capacidades del adaptador. |

MAJOR: eliminar/renombrar un token público, cambiar tipo/unidad/semántica, defaults incompatibles o elevar requisitos del consumidor. MINOR: agregar roles o capacidades compatibles; cambio visual deliberado que pueda alterar snapshots se trata al menos como MINOR y se muestra al revisor. PATCH: corrección compatible; un cambio de valor se evalúa por efecto, no se presume inocuo porque sea sólo un color.

Deprecación propuesta: conservar alias durante al menos una minor y 90 días, usando el plazo mayor; publicar tabla de migración. Una vulneración de accesibilidad o seguridad puede exigir corrección inmediata documentada. Difusión del cambio mediante release notes y PR de adopción por consumidor, sin actualizaciones flotantes en producción.

La matriz tokenContractMajor/engineRange/capabilities se valida al cargar. Versiones compatibles pueden coexistir en distintos scopes; cada scope declara su versión y no hereda accidentalmente variables de otra. Un consumidor nuevo y uno de la versión previa forman parte del gate de compatibilidad. Rollback restaura artefactos y puntero anterior; si una revisión es insegura, se marca como no utilizable y se aplica el fallback seguro.

Las salidas incluyen CSS, JSON resuelto, tipos/constantes, manifiesto, checksums y avisos de terceros. Se conserva fuente + lockfile + versión de generador + commit para reproducir. La publicación inicial puede ser un bundle en GitHub Releases sin registro adicional; el canal de distribución concreto respeta la privacidad y las capacidades existentes. Nada requiere un plan de pago nuevo.

## 15. Pruebas automatizadas y Quality Gates

Las filas son requisitos de aceptación para implementar; no se declaran ejecutadas por escribir esta propuesta.

| Gate propuesto | Prueba y resultado requerido |
| --- | --- |
| G01 Contratos y conformidad DTCG completa | Matriz de todas las obligaciones aplicables de Format/Color/Resolver 2025.10, sin pendientes ni exclusiones encubiertas; casos positivos/negativos y evidencia. JSON Schema valida estructura; otras pruebas validan semántica, referencias, composición y color. Las propiedades extra prohibidas lo son por el esquema GI o por el estándar correspondiente, no por confundir ambos. |
| G02 Grafo | Cero ciclos, alias faltantes, tipos incompatibles o colisiones de nombres; comp→sys→ref; oráculo muestra valor final correcto tras override. |
| G03 Resolución | Precedencia exacta; modos no declarados se rechazan; brand no puede escribir status/focus protegido. Dos contextos con diferencias conocidas y defaults explícitos. |
| G04 Accesibilidad de tokens | Todas las parejas declaradas cumplen el umbral aplicable en cada color-contexto publicable; fallo bloquea publicación del tenant. Reporte con ratio sin redondear antes de comparar. |
| G05 Runtime | Cambio reversible/atómico, carga cancelada y fallo de integridad preservan estado; sin fugas de listeners, fuentes o variables entre scopes/tenants. |
| G06 Interfaz | Playwright + axe-core en componentes/pantallas representativos; cero violaciones aplicables sin resolver. Foco por teclado, zoom, RTL y motion en casos dedicados. No tratar axe como certificación completa. |
| G07 Aislamiento | Usuario A no lee ni activa borradores de B; SSR concurrente A/B y cache compartida no cruzan respuestas; logos y portales correctos. |
| G08 Plataformas | Compilar y ejecutar un consumidor por adaptador declarado; capabilities verificadas y golden values con tolerancias documentadas. Sin runner necesario: BLOCKED, no PASS. |
| G09 Reproducibilidad | Dos builds limpios con mismas entradas producen mismos bytes/hashes; diff de API y token values completo; instalar bundle en consumidor mínimo. |
| G10 Rendimiento | Presupuestos del apartado 10; registrar entorno, bytes y percentiles. Repetir sólo si cambia el motor, salida o fixture relevante. |
| G11 Licencias | Inventario y avisos del bundle real; ninguna dependencia o función paga obligatoria; licencia desconocida bloquea su incorporación. |
| G12 Publicación | Versión y commit correctos, artefactos coinciden con lo probado, revisión humana donde corresponda y prueba de rollback a revisión válida. |

Matriz mínima de color: GI + dos marcas ficticias contrastantes, cada una en light/dark × standard/high. Validar todas las combinaciones de color que se publican; no muestrearlas con pairwise. Para density/script/motion/plataforma, usar pruebas por eje y pairwise donde la independencia esté probada, más casos críticos combinados y negativos. Cada tenant nuevo pasa los checks de sus cuatro contextos de color antes de activarse.

Oráculos mínimos: botones primary/default/hover/pressed/disabled, campos vacíos/error/focus, tabla con importes ARS/USD, diálogo con portal, notificaciones, gráfico, párrafo largo y navegación RTL. Disabled tiene excepciones WCAG específicas; GI exige legibilidad de producto y no reutiliza esa excepción para contenido activo.

Casos adversos: brand amarilla con blanco; alpha sobre superficie incorrecta; referencia circular; override de danger por brand; cambio rápido A→B con fetch A tardío; SSR A/B concurrente; stylesheet anterior en cache; logo faltante; fuentes bloqueadas por CSP; esquema futuro; revisión concurrente; navegación sin JS; preferencia de movimiento cambiada durante sesión; tokens locales que colisionan al exportar.

### Integración con AI-NATIVE

Cada gate tendrá un comando local reproducible y la misma invocación en CI. Los futuros comandos de producto se definirán en package.json cuando exista su implementación; esta propuesta no inventa un comando /sdd nuevo ni afirma que AI-NATIVE ya conozca estos doce gates.

La evidencia incluye commit del sistema bajo prueba, base comparada, lockfiles, versiones de token/motor/tema, casos ejecutados, códigos de salida, resultados y hash de artefactos. Un agregador devuelve PASS, FAIL o BLOCKED; un prerrequisito ausente nunca se convierte en PASS. Los datos de tenant y credenciales no se adjuntan al reporte.

Para código y pruebas, unitarias verifican funciones; aceptación prueba comportamientos observables del bundle instalado y de un consumidor real. La dependencia tokens→motor→adaptador→consumidor se registra con su sentido real: el consumidor declara qué contrato consume. La suite cruzada evalúa esa relación sin convertir al catálogo base en consumidor de todos los módulos.

Con AI-NATIVE v4.0.2 se usan sus mecanismos efectivamente disponibles y se ejecutan los checks de producto explícitamente. Al adoptar v4.1.0 estable, se mapearán los planes al Native Acceptance y al manifiesto de dependencias reales. No se simula esa capacidad ni se copia código de una rama candidata al nuevo repo.

Una revisión independiente en la fase de implementación examinará contratos, aislamiento, accesibilidad y artefactos sobre el mismo commit. Debe ser realizada por un revisor distinto del builder con evidencia identificable. Esta ejecución realizó una revisión de consistencia propia; no hubo una Independent Review y no se declara como tal. El HITL final de José Luis acepta arquitectura, identidad y cambios críticos; las validaciones rutinarias se automatizan.

## 16. Repositorio e incorporación de AI-NATIVE

Sí corresponde crear ahora gi-design-system como repositorio privado independiente: es un proveedor transversal con contratos y ciclo de versiones propios. La carpeta solicitada es D:\Proyectos\gi-design-system y el remoto esperado es jlbellonGmail/gi-design-system. No guardar la implementación dentro de gi-common-reference ni del repo de la plataforma AI-NATIVE.

Orden: crear carpeta/Git → documentación y decisiones → adoptar AI-NATIVE estable verificado → primer commit/push → aprobar DESIGN-03 → implementación incremental. Un repo vacío puede adoptar la plataforma sin esperar a que termine v4.1.0.

Verificación remota del 8/12/2026: la última release estable consultada es v4.0.2, publicada el 23/11/2026; el PR #190 de v4.1.0 continúa abierto y draft. La publicación v4.0.2 referencia commit d08531e149e11100200400206da55436694e8ea7 y digest del bundle 959dfe18a890a4bc0bcf0812371ba244ed185166bc6560154234de63fc59a399. [S21–S22]

La documentación oficial exige verificación de checksum, atestación y revocaciones; no se omiten para destrabar una instalación. El CLI instalado observado es v4.0.1, diferente de la plataforma que se adopta. El init oficial elige la release estable verificada; luego el lock debe acreditar v4.0.2. Para esta etapa documental existe el perfil oficial static-site, descrito como sitio estático o consumidor sólo-docs. Al comenzar los paquetes JS se revisará el perfil de consumidor apropiado, sin afirmar que v4.0.2 ya incluya uno para librerías TypeScript. [S23–S24]

En esta sesión, Windows rechazó crear D:\Proyectos\gi-design-system por permiso de escritura. Se preparó una copia de trabajo en C:\workspace\gi-design-system, dentro de las rutas habilitadas. El CLI gh no pudo conectarse a api.github.com y su comprobación de autenticación no fue satisfactoria; eso no alcanza para concluir que la credencial del usuario sea inválida fuera de este entorno. El estado definitivo de Git, GitHub y adopción se registra en docs/design/ESTADO-ENTREGA.md al cerrar la ejecución. No se considera completada una acción sin comprobar su resultado.

## 17. Plan incremental y definición de terminado

| Entrega | Alcance | Salida verificable |
| --- | --- | --- |
| E0 — esta etapa | Baseline, investigación, arquitectura, repo y adopción verificable donde el entorno lo permita. | Propuesta revisable y estado real, sin publicar un motor ficticio. |
| E1 — contrato y build | Conformidad completa DTCG 2025.10, tabla Crimson recuperada, esquemas GI, ownership, resolver completo y CSS/JSON. | Matriz normativa completa en PASS + build reproducible + cuatro temas GI accesibles. |
| E2 — motor web | Runtime, SSR, preferencias, scopes, cache y fallback. | Dos marcas simultáneas, cuatro contextos de color y pruebas de aislamiento/cambio/fallo. |
| E3 — branding | Borrador, preview, revisión publicada y rollback en backend existente. | Aislamiento por tenant y publicación accesible, atómica y auditable. |
| E4 — consumidor piloto | Botón, campo, tabla ARS/USD y diálogo en un módulo GI. | Consumo del paquete real, accesibilidad y compatibilidad con versión previa. |
| E5 — nativo | Un adaptador y consumidor por plataforma requerida. | Build/test en su entorno y declaración honesta de capacidades. |

No es necesario desarrollar todos los componentes, un editor visual ni todas las plataformas para cerrar E1/E2. Sí es necesario que las garantías declaradas tengan evidencia del alcance implementado.

## 18. Aprobación humana y correcciones obligatorias

José Luis aprobó la arquitectura en esta conversación, con tres correcciones obligatorias: DTCG 2025.10 completo; repositorio definitivo en D:\Proyectos\gi-design-system; recuperar el documento estratégico y las definiciones originales desde DESIGN-01. Se preservan tres niveles ref/sys/comp, runtime pequeño con CSS precompilado, personalización acotada por tenant, ejes independientes, accesibilidad protegida, distribución/versionado inmutables, web primero, gates G01–G12 y AI-NATIVE estable por referencia. Style Dictionary queda sujeto a la demostración de conformidad completa de la solución.

La aprobación de arquitectura no aprueba los valores ilustrativos de color, no declara terminado un adaptador ni sustituye la aceptación del consumidor piloto. La primera release queda condicionada a verificar la tabla exacta GI Crimson en sus fuentes y a superar las pruebas implementadas, incluyendo DTCG completo. La copia C:\workspace es provisional; no reemplaza la ubicación D: ordenada. Un bloqueo de permisos de esta sesión no implica falta de autorización del usuario.

## 19. Fuentes primarias consultadas

Consulta realizada el 8 de diciembre de 2026. Las decisiones GI, presupuestos y contratos propuestos son elaboración para este proyecto; no se atribuyen como requisitos de los referentes.

- S1: [DTCG Format 2025.10](https://www.designtokens.org/tr/2025.10/format/).
- S2: [DTCG Resolver 2025.10](https://www.designtokens.org/tr/2025.10/resolver/).
- S3: [DTCG Color 2025.10](https://www.designtokens.org/tr/2025.10/color/).
- S4: [Style Dictionary — soporte DTCG y advertencia de 2025.10](https://styledictionary.com/info/dtcg/).
- S5: [Microsoft Fluent 2 — Design tokens](https://fluent2.microsoft.design/design-tokens).
- S6: [IBM Carbon — Themes](https://www.carbondesignsystem.com/building-blocks/foundations/themes/overview).
- S7: [Material Color Utilities — biblioteca y licencia](https://github.com/material-foundation/material-color-utilities).
- S8: [W3C — CSS Custom Properties](https://www.w3.org/TR/css-variables-1/).
- S9: [W3C — CSS Color Adjustment](https://www.w3.org/TR/css-color-adjust-1/).
- S10: [Style Dictionary — Apache-2.0](https://github.com/style-dictionary/style-dictionary/blob/main/LICENSE).
- S11: [Terrazzo — código y licencia MIT](https://github.com/terrazzoapp/terrazzo).
- S12: [sd-transforms — MIT](https://github.com/tokens-studio/sd-transforms/blob/main/LICENSE).
- S13: [Ajv — MIT](https://github.com/ajv-validator/ajv/blob/master/LICENSE).
- S14: [Playwright — Apache-2.0](https://github.com/microsoft/playwright/blob/main/LICENSE).
- S15: [axe-core — MPL-2.0](https://github.com/dequelabs/axe-core/blob/develop/LICENSE).
- S16: [Inter — licencia](https://github.com/rsms/inter/blob/master/LICENSE.txt).
- S17: [Geist — OFL](https://github.com/vercel/geist-font/blob/main/OFL.txt).
- S18: [Noto Latin/Greek/Cyrillic — OFL; validar cada familia distribuida](https://github.com/notofonts/latin-greek-cyrillic/blob/main/OFL.txt).
- S19: [Lucide — ISC y avisos de Feather](https://lucide.dev/license).
- S20: [W3C — WCAG 2.2](https://www.w3.org/TR/WCAG22/).
- S21: [AI-NATIVE v4.0.2 — release estable consultada](https://github.com/jlbellonGmail/ai-native/releases/tag/v4.0.2).
- S22: [AI-NATIVE v4.1.0 — PR #190 candidato](https://github.com/jlbellonGmail/ai-native/pull/190).
- S23: [AI-NATIVE v4.0.2 — instalación y garantías oficiales](https://github.com/jlbellonGmail/ai-native/blob/v4.0.2/README.md).
- S24: [Perfil oficial static-site v4.0.2](https://github.com/jlbellonGmail/ai-native/blob/v4.0.2/profiles/static-site.json).
