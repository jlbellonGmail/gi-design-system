//NUEVO — Validación documental; no es un compilador DTCG ni un Theme Engine.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const document = readFileSync(resolve(root, 'docs/design/DESIGN-03.md'), 'utf8');
const checks = [];
const check = (name, fn) => { fn(); checks.push({ name, status: 'PASS' }); };
const jsonBlocks = [...document.matchAll(/```json\r?\n([\s\S]*?)\r?\n```/g)].map(m => JSON.parse(m[1]));

check('Dos ejemplos JSON con sintaxis estricta', () => assert.equal(jsonBlocks.length, 2));
const [tokens, resolver] = jsonBlocks;
const flat = new Map();
function visit(value, path = []) {
  if ('$value' in value) {
    assert.equal(typeof value.$type, 'string');
    flat.set(path.join('.'), value);
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    if (!key.startsWith('$')) visit(child, [...path, key]);
  }
}
check('Tokens del ejemplo tipados y nombres no ambiguos', () => {
  visit(tokens);
  assert.equal(flat.size, 11);
  const names = [...flat.keys()].map(k => k.replaceAll('.', '-'));
  assert.equal(new Set(names).size, names.length);
});

function valueAt(path, active = new Set()) {
  assert.ok(!active.has(path), `Ciclo: ${path}`);
  const token = flat.get(path);
  assert.ok(token, `Alias faltante: ${path}`);
  const alias = typeof token.$value === 'string' && /^\{(.+)\}$/.exec(token.$value);
  if (!alias) return token.$value;
  const target = flat.get(alias[1]);
  assert.ok(target, `Alias faltante: ${alias[1]}`);
  assert.equal(token.$type, target.$type);
  return valueAt(alias[1], new Set([...active, path]));
}
check('Alias del ejemplo completos, acíclicos y compatibles', () => {
  for (const path of flat.keys()) valueAt(path);
  assert.deepEqual(valueAt('comp.button.primary.background'), tokens.ref.color.brand['600'].$value);
});
check('Dirección de dependencias por niveles', () => {
  const ranks = { ref: 0, sys: 1, comp: 2 };
  for (const [path, token] of flat) {
    const alias = typeof token.$value === 'string' && /^\{(.+)\}$/.exec(token.$value);
    if (alias) assert.ok(ranks[alias[1].split('.')[0]] <= ranks[path.split('.')[0]]);
  }
});

function luminance(color) {
  assert.equal(color.colorSpace, 'srgb');
  assert.equal(color.alpha, 1);
  assert.equal(color.components.length, 3);
  return color.components.map(v => {
    assert.ok(v >= 0 && v <= 1);
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
}
const bg = luminance(valueAt('comp.button.primary.background'));
const fg = luminance(valueAt('comp.button.primary.foreground'));
const ratio = (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05);
check('Contraste de la única pareja ilustrativa >= 4.5:1', () => assert.ok(ratio >= 4.5));

check('Resolver: versión, defaults y referencias internas declaradas', () => {
  assert.equal(resolver.version, '2025.10');
  for (const item of resolver.resolutionOrder) {
    const [, collection, name] = item.$ref.split('/');
    assert.ok(resolver[collection]?.[name]);
  }
  for (const modifier of Object.values(resolver.modifiers)) {
    assert.ok(Object.keys(modifier.contexts).length >= 2);
    assert.ok(modifier.default in modifier.contexts);
  }
});
check('Referencias del resolver confinadas a rutas relativas', () => {
  for (const match of JSON.stringify(resolver).matchAll(/"\$ref":"([^"]+)"/g)) {
    const ref = match[1];
    assert.ok(ref.startsWith('#/') || (ref.startsWith('./') && !ref.includes('..')));
  }
});
check('12 gates de diseño identificados una vez en la tabla', () => {
  const gates = [...document.matchAll(/^\| (G\d{2}) /gm)].map(m => m[1]);
  assert.equal(gates.length, 12);
  assert.equal(new Set(gates).size, 12);
});
check('24 fuentes declaradas, IDs de cita existentes', () => {
  for (let i = 1; i <= 24; i++) assert.ok(document.includes(`- S${i}: [`));
  for (const m of document.matchAll(/\[S(\d+)(?:[–-]S(\d+))?\]/g)) {
    assert.ok(Number(m[1]) >= 1 && Number(m[1]) <= 24);
    if (m[2]) assert.ok(Number(m[2]) <= 24);
  }
});
check('Links locales del README resolubles', () => {
  const readme = readFileSync(resolve(root, 'README.md'), 'utf8');
  for (const m of readme.matchAll(/\]\(([^)]+)\)/g)) {
    if (!m[1].includes('://')) assert.ok(existsSync(resolve(root, m[1])), m[1]);
  }
});

console.log(JSON.stringify({
  scope: 'documentacion-y-ejemplos', checks,
  illustrativeContrastRatio: ratio,
  caveats: [
    'No valida la paleta Crimson aprobada.',
    'No ejecuta Style Dictionary, JSON Schema oficial, TypeScript, browser ni compiladores nativos.',
    'No comprueba existencia de las fuentes futuras del resolver ni los gates de un motor implementado.',
    'No constituye certificacion DTCG, WCAG o Independent Review.'
  ]
}, null, 2));
