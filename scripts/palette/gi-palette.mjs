#!/usr/bin/env node
// GI palette approved by José Luis (DESIGN-02 identity; HITL decision recorded in docs/design/DESIGN-02-APROBACION.md).
// The six primitives are written exactly as approved and never regenerated. Every other step is DERIVED here,
// deterministically, so that the semantic roles can meet WCAG 2.2 AA; the build's contrast gate decides, not this file.
//   - neutral scale: anchors White=0, Cloud=50, Silver=200, Slate=600, Graphite=900 (aliases to the primitives);
//     intermediate steps keep the lightness of the steps they replace (whose contrast pairs were already proven)
//     and take hue/chroma interpolated between the neighbouring anchors (OKLCH, gamut-mapped to sRGB).
//   - brand scale of the `gi` tenant: gi-seed-v1 from GI Crimson, with 600 = GI Crimson exactly.
// Usage: node --conditions=gi-source scripts/palette/gi-palette.mjs [--write | --check]
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Color from 'colorjs.io';
import { paletteFromSeed, TONES } from '@gi/branding';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Approved primitives (DESIGN-02). Definitive: not reinterpreted, not modified. */
export const APPROVED = Object.freeze({
  crimson: { hex: '#c8102e', name: 'GI Crimson', use: 'Identidad y acciones principales' },
  graphite: { hex: '#18212b', name: 'GI Graphite', use: 'Texto principal e identidad neutra' },
  slate: { hex: '#526071', name: 'GI Slate', use: 'Texto secundario' },
  cloud: { hex: '#f7f8fa', name: 'GI Cloud', use: 'Fondo general' },
  white: { hex: '#ffffff', name: 'GI White', use: 'Superficies de trabajo' },
  silver: { hex: '#e0e5eb', name: 'GI Silver', use: 'Separadores decorativos' },
});
export const NEUTRAL_ANCHORS = Object.freeze({ 0: 'white', 50: 'cloud', 200: 'silver', 600: 'slate', 900: 'graphite' });
// OKLCH lightness of the derived neutral steps: the lightness of the provisional steps they replace.
const DERIVED_L = { 100: 0.9519, 300: 0.835, 400: 0.7104, 500: 0.55, 700: 0.4075, 800: 0.32, 950: 0.1954 };
export const NEUTRAL_STEPS = ['0', '50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950', '1000'];

const value = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return { colorSpace: 'srgb', components: [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round((v / 255) * 1e6) / 1e6), hex: hex.toLowerCase() };
};
const oklch = (hex) => { const [l, c, h] = new Color(hex).to('oklch').coords; return { l, c, h: Number.isFinite(h) ? h : 0 }; };
const hexOf = (l, c, h) => new Color('oklch', [l, c, h]).toGamut({ space: 'srgb' }).to('srgb').toString({ format: 'hex', collapse: false }).toLowerCase();

/** Derived neutral hex values (the anchors are aliases and are not part of this map). */
export function derivedNeutrals() {
  const anchors = Object.entries(NEUTRAL_ANCHORS).map(([step, key]) => ({ step: Number(step), ...oklch(APPROVED[key].hex) })).sort((a, b) => b.l - a.l);
  const out = {};
  for (const [step, l] of Object.entries(DERIVED_L)) {
    const hi = [...anchors].reverse().find((a) => a.l >= l) ?? anchors[0];
    const lo = anchors.find((a) => a.l <= l);
    // Below Graphite there is no darker anchor: keep Graphite's hue with a slightly lower chroma.
    const [c, h] = lo ? (() => { const t = (hi.l - l) / (hi.l - lo.l || 1); return [hi.c + (lo.c - hi.c) * t, (hi.c < 0.005 ? lo.h : hi.h) + ((lo.h - (hi.c < 0.005 ? lo.h : hi.h)) * t)]; })() : [hi.c * 0.85, hi.h];
    out[step] = hexOf(l, Math.round(c * 1e5) / 1e5, Math.round(h * 1e3) / 1e3);
  }
  out['1000'] = '#000000';
  return out;
}

/** The `gi` tenant's brand scale: gi-seed-v1 from Crimson, 600 pinned to the approved value. */
export function giBrandScale() {
  const p = paletteFromSeed(APPROVED.crimson.hex);
  p['600'] = APPROVED.crimson.hex;
  return p;
}

function foundationDocument(current) {
  const doc = structuredClone(current);
  doc.$extensions['org.gi.design'] = {
    layer: 'foundation',
    status: 'approved',
    note: 'Primitivos GI aprobados (DESIGN-02, decisión HITL en docs/design/DESIGN-02-APROBACION.md) en ref.color.gi; la escala neutral los usa como anclas y deriva el resto con scripts/palette/gi-palette.mjs. Estado, foco y datos son semánticas GI derivadas, validadas por los pares de contraste.',
  };
  const gi = { $description: 'Primitivos aprobados de la identidad GI. Valores definitivos: no se reinterpretan ni se modifican.' };
  for (const [key, p] of Object.entries(APPROVED)) gi[key] = { $value: value(p.hex), $description: `${p.name} — ${p.use}` };
  const derived = derivedNeutrals();
  const neutral = {};
  for (const step of NEUTRAL_STEPS) neutral[step] = NEUTRAL_ANCHORS[step] ? { $value: `{ref.color.gi.${NEUTRAL_ANCHORS[step]}}` } : { $value: value(derived[step]) };
  const { $type, neutral: _old, gi: _gi, ...rest } = doc.ref.color;
  doc.ref.color = { $type, gi, neutral, ...rest };
  return doc;
}

function giBrandDocument() {
  const scale = giBrandScale();
  const brand = { $type: 'color' };
  for (const t of TONES) brand[t] = t === '600' ? { $value: '{ref.color.gi.crimson}' } : { $value: value(scale[t]) };
  const ref = (p) => ({ $value: `{${p}}` });
  return {
    $extensions: {
      'org.gi.design': {
        layer: 'brand-ref',
        brand: 'gi',
        status: 'approved',
        note: 'Marca GI aprobada (DESIGN-02). brand.600 es GI Crimson exacto; el resto de la escala se deriva con gi-seed-v1 desde Crimson (scripts/palette/gi-palette.mjs).',
      },
    },
    ref: {
      color: {
        brand,
        role: {
          $type: 'color',
          $description: 'Oscuro: GI Crimson con texto blanco (5,88:1), igual que en claro. Alto contraste usa las variantes derivadas de la base.',
          dark: { 'action-primary': { background: ref('ref.color.brand.600'), 'background-hover': ref('ref.color.brand.700'), 'background-pressed': ref('ref.color.brand.800'), foreground: ref('ref.color.neutral.0') } },
        },
      },
    },
  };
}

const json = (o) => `${JSON.stringify(o, null, 2)}\n`;
export function expectedFiles() {
  const foundationPath = join(root, 'tokens/ref/color.tokens.json');
  return {
    'tokens/ref/color.tokens.json': json(foundationDocument(JSON.parse(readFileSync(foundationPath, 'utf8')))),
    'themes/gi/brand.tokens.json': json(giBrandDocument()),
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const files = expectedFiles();
  const stale = Object.entries(files).filter(([p, c]) => readFileSync(join(root, p), 'utf8') !== c).map(([p]) => p);
  if (process.argv.includes('--write')) { for (const [p, c] of Object.entries(files)) writeFileSync(join(root, p), c); console.log(`written: ${Object.keys(files).join(', ')}`); }
  else if (stale.length) { console.error(`out of date (run with --write): ${stale.join(', ')}`); process.exit(1); }
  else console.log('GI palette files match the derivation');
}
