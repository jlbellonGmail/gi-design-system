// Color Module 2025.10. Titles carry normative statement ids (see contracts/dtcg-conformance-matrix.json).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COLOR_SPACES, contrastRatio, toHex, toSrgb, type ColorValue } from '../src/color.ts';
import { errors, srgb, valueOf } from './helpers.ts';

const SAMPLES: Record<string, number[]> = {
  srgb: [1, 0, 1], 'srgb-linear': [1, 0, 1], hsl: [300, 100, 50], hwb: [300, 0, 0], lab: [60.17, 93.55, -60.5],
  lch: [60.17, 111.4, 327.11], oklab: [0.7017, 0.2746, -0.1693], oklch: [0.7017, 0.3225, 328.36], 'display-p3': [0.9175, 0.2, 0.9175],
  'a98-rgb': [0.858, 0, 0.858], 'prophoto-rgb': [0.75, 0.3, 0.8], rec2020: [0.79, 0.2, 0.8], 'xyz-d65': [0.5929, 0.2848, 0.9696], 'xyz-d50': [0.5701, 0.2848, 0.7318],
};

test('[COL.x4-1-format.1] color tokens use $type "color" and the object value form', () => {
  assert.deepEqual(errors({ c: { $type: 'color', $value: srgb(1, 0, 0) } }), []);
  assert.deepEqual(errors({ c: { $type: 'color', $value: { colorSpace: 'srgb', components: [1, 0, 0], name: 'red' } } }), ['INVALID_VALUE']);
});

test('[COL.x4-1-format.2][COL.x4-1-1-1-using-the-none-keyword.1][COL.x4-2-supported-color-spaces.1] all 14 color spaces with their component ranges; "none" allowed', () => {
  assert.deepEqual(Object.keys(SAMPLES).sort(), Object.keys(COLOR_SPACES).sort());
  for (const [space, components] of Object.entries(SAMPLES)) assert.deepEqual(errors({ c: { $type: 'color', $value: { colorSpace: space, components } } }), [], space);
  assert.deepEqual(errors({ c: { $type: 'color', $value: { colorSpace: 'hsl', components: ['none', 0, 50] } } }), []);
  const bad: [string, unknown[]][] = [['hsl', [360, 50, 50]], ['oklch', [0.5, 0.1, 360]], ['srgb', [1.01, 0, 0]], ['lab', [101, 0, 0]], ['oklch', [0.5, -0.1, 10]], ['srgb', [1, 0]], ['srgb', [1, 0, 'zero']], ['cmyk', [0, 0, 0]]];
  for (const [space, components] of bad) assert.deepEqual(errors({ c: { $type: 'color', $value: { colorSpace: space, components } } }), ['INVALID_VALUE'], `${space} ${components}`);
});

test('[COL.x4-1-format.3] alpha defaults to 1 and must be within [0, 1]', () => {
  assert.equal(toSrgb(srgb(1, 0, 0) as ColorValue).alpha, 1);
  assert.equal(toSrgb(srgb(1, 0, 0, { alpha: 0.5 }) as ColorValue).alpha, 0.5);
  assert.deepEqual(errors({ c: { $type: 'color', $value: srgb(1, 0, 0, { alpha: 1.2 }) } }), ['INVALID_VALUE']);
});

test('[COL.x4-1-format.4] hex fallback must be 6-digit CSS hex', () => {
  assert.deepEqual(errors({ c: { $type: 'color', $value: srgb(1, 0, 0, { hex: '#ff0000' }) } }), []);
  for (const hex of ['#f00', '#ff000080', 'ff0000', '#gg0000']) assert.deepEqual(errors({ c: { $type: 'color', $value: srgb(1, 0, 0, { hex }) } }), ['INVALID_VALUE'], hex);
});

test('[COL.x4-1-1-the-none-keyword.1] "none" is kept as authored and treated as a missing (zero) component when converting', () => {
  const t = valueOf({ c: { $type: 'color', $value: { colorSpace: 'hsl', components: ['none', 0, 50] } } }, 'c');
  assert.deepEqual((t.value as ColorValue).components, ['none', 0, 50]);
  assert.equal(toHex(t.value as ColorValue), '#808080');
});

test('conversion to sRGB matches CSS Color 4 references and gamut-maps out-of-gamut colors', () => {
  assert.equal(toHex({ colorSpace: 'hsl', components: [300, 100, 50] }), '#ff00ff');
  assert.equal(toHex({ colorSpace: 'oklch', components: [0.627955, 0.257683, 29.2339] }), '#ff0000');
  // P3 red is outside sRGB: CSS Color 4 gamut mapping reduces chroma, keeping it red and in range.
  const p3 = toSrgb({ colorSpace: 'display-p3', components: [1, 0, 0] });
  assert.ok(p3.r > 0.99 && p3.g < 0.06 && p3.b < 0.06, JSON.stringify(p3));
  const { r, g, b } = toSrgb({ colorSpace: 'rec2020', components: [0, 1, 0] });
  for (const v of [r, g, b]) assert.ok(v >= 0 && v <= 1);
});

test('contrast is computed on the final sRGB pair, unrounded, with alpha composited on the opaque background', () => {
  const white = srgb(1, 1, 1) as ColorValue;
  assert.ok(Math.abs(contrastRatio(srgb(0, 0, 0) as ColorValue, white) - 21) < 1e-9);
  const ratio = contrastRatio(srgb(0, 0, 0, { alpha: 0.5 }) as ColorValue, white);
  assert.ok(Math.abs(ratio - contrastRatio(srgb(0.5, 0.5, 0.5) as ColorValue, white)) < 1e-9);
  assert.throws(() => contrastRatio(white, srgb(0, 0, 0, { alpha: 0.5 }) as ColorValue));
});
