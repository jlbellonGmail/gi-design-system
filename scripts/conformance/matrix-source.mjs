#!/usr/bin/env node
// Generates contracts/dtcg-conformance-matrix.json from the normative statements plus the classification below.
// The classification is the reviewed decision; tests are linked by the [id] tags in test titles and by the
// official suite cases attached through their features. `--check` fails when the committed matrix differs.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const statements = JSON.parse(readFileSync(join(root, 'contracts/dtcg-normative-statements.json'), 'utf8')).statements;
const suite = (m) => JSON.parse(readFileSync(join(root, 'vendor/dtcg-2025.10/test-suite', m, 'manifest.json'), 'utf8')).tests;

/** Statements whose obligation is not GI's role, or optional features GI does not offer. Each has a reason. */
const DECISIONS = {
  'FMT.x5-2-1-description.2': ['optional', 'not-supported', 'GI no incluye todavía un generador de guías de estilo; la demo E4 no lo sustituye.'],
  'FMT.x5-2-1-description.3': ['not-applicable', null, 'GI no publica una integración de IDE.'],
  'FMT.x5-2-1-description.4': ['not-applicable', null, 'GI no es una herramienta de diseño visual.'],
  'FMT.x5-2-4-deprecated.2': ['optional', 'not-supported', 'Los mensajes de deprecación se conservan tal como se escribieron; no se reescriben.'],
  'FMT.x6-8-migration-and-compatibility.3': ['not-applicable', null, 'Habilitación para implementar por partes; GI implementa el módulo completo.'],
  'FMT.x6-10-2-gui-tools.1': ['not-applicable', null, 'GI no ofrece un editor gráfico de tokens.'],
  'RES.x3-1-format.2': ['optional', 'not-supported', 'Sólo JSON estricto (RFC 8259): evita ambigüedad en artefactos versionados.'],
};

/** Notes recorded with the evidence for interpretations a reviewer should see. */
const NOTES = {
  'FMT.x6-6-2-json-pointer-support.1': 'El ejemplo 6.6.2 ({"$ref": "#/base"}) contradice §7.1.2 ("explicit full path required") y el caso oficial reference-json-pointer-missing-value. Se sigue la regla normativa: un puntero al objeto token es REF_NOT_TOKEN; se usa #/base/$value.',
  'FMT.x9-7-gradient.1': 'Una referencia como elemento del array resuelve a un único objeto y no aplana arrays: el token referido debe contener exactamente un stop.',
  'FMT.x9-6-shadow.1': 'Igual criterio que gradient: una referencia dentro del array no aplana arrays; debe resolver a una sola sombra.',
  'FMT.x6-4-extending-groups.1': '$extends acepta la sintaxis de alias "{grupo}" y un objeto {"$ref": "#/…"} (§6.4.5: mismos formatos que los alias).',
  'COL.x4-1-1-the-none-keyword.1': '"none" se conserva en el valor; al convertir se trata como componente faltante igual a cero (CSS Color 4).',
  'RES.x4-2-reference-objects.4': 'Referencias externas sólo mediante un loader autorizado; GI bloquea orígenes fuera del catálogo con RESOLVER_FORBIDDEN_SOURCE (seguridad, separado de la validez DTCG).',
};

const FEATURES = {
  color: ['COL.x4-1-format.2'], dimension: ['FMT.x8-2-dimension.1'], duration: ['FMT.x8-5-duration.1'], fontFamily: ['FMT.x8-3-font-family.1'],
  fontWeight: ['FMT.x8-4-font-weight.2'], cubicBezier: ['FMT.x8-6-cubic-bezier.1'], number: ['FMT.x8-7-number.1'], strokeStyle: ['FMT.x9-3-stroke-style.1'],
  border: ['FMT.x9-4-border.1'], transition: ['FMT.x9-5-transition.1'], shadow: ['FMT.x9-6-shadow.1'], gradient: ['FMT.x9-7-gradient.1'],
  typography: ['FMT.x9-8-typography.1'], references: ['FMT.x7-5-1-for-tool-authors.1'], 'json-pointer': ['FMT.x7-1-2-json-pointer-syntax-required-support.1'],
  extends: ['FMT.x6-4-extending-groups.1'], groups: ['FMT.x6-1-group-structure.1'], 'type-inheritance': ['FMT.x5-2-2-type.1'], metadata: ['FMT.x5-2-additional-properties.1'],
  'token-name': ['FMT.x5-1-1-character-restrictions.1'],
  sets: ['RES.x4-1-4-sets.1'], inline: ['RES.x4-1-6-1-inline-sets-and-modifiers.4'], 'resolution-order': ['RES.x6-2-ordering.1'], reference: ['RES.x4-2-reference-objects.2'],
  modifiers: ['RES.x4-1-5-1-contexts.1'], contexts: ['RES.x4-1-5-1-contexts.2'],
};
const suiteFor = new Map();
for (const m of ['format', 'resolver']) for (const t of suite(m)) for (const f of t.features) for (const id of (m === 'resolver' && f === 'metadata' ? ['RES.x4-3-extensions.2'] : FEATURES[f] ?? [])) {
  if (!suiteFor.has(id)) suiteFor.set(id, []);
  suiteFor.get(id).push(`suite:${m}:${t.id}`);
}

const level = (kw) => (kw.some((k) => k.startsWith('MUST')) ? 'MUST' : kw.some((k) => k.startsWith('SHOULD')) ? 'SHOULD' : 'MAY');
const requirements = statements.map((s) => {
  const lv = level(s.keywords);
  const [applicability, support, reason] = DECISIONS[s.id]
    ?? (/conformance\.1$/.test(s.id) ? ['definition'] : s.informative ? ['informative'] : lv === 'MUST' ? ['required'] : lv === 'SHOULD' ? ['recommended'] : ['optional', 'supported']);
  return {
    id: s.id, level: lv, applicability,
    ...(support ? { support } : {}),
    ...(reason ? { reason } : {}),
    ...(suiteFor.has(s.id) ? { suite: [...new Set(suiteFor.get(s.id))].sort() } : {}),
    ...(NOTES[s.id] ? { note: NOTES[s.id] } : {}),
  };
});

const matrix = {
  $comment: 'Generated by scripts/conformance/matrix-source.mjs. Status is never declared here: scripts/conformance/run.mjs computes it from executed tests.',
  edition: '2025.10',
  modules: ['format', 'color', 'resolver'],
  applicability: {
    required: 'MUST / MUST NOT: implemented and verified by executed tests.',
    recommended: 'SHOULD / SHOULD NOT: implemented and verified; GI treats them as obligations.',
    optional: 'MAY: support declared; "supported" requires executed tests, "not-supported" requires a reason.',
    'not-applicable': 'Statement addresses a tool role GI does not have (never a MUST).',
    definition: 'Conformance keyword definitions.',
    informative: 'Inside a note, example or informative section.',
  },
  requirements,
};
const json = `${JSON.stringify(matrix, null, 2)}\n`;
const target = join(root, 'contracts/dtcg-conformance-matrix.json');
if (process.argv.includes('--check')) {
  if (readFileSync(target, 'utf8') !== json) { console.error('FAIL contracts/dtcg-conformance-matrix.json is stale'); process.exit(1); }
  console.log('PASS conformance matrix up to date');
} else { writeFileSync(target, json); console.log(`wrote ${requirements.length} requirements`); }
