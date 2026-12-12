// DTCG Color Module 2025.10: the 14 color spaces, their component ranges, and conversion to sRGB.
import Color from 'colorjs.io';
import { isObject, type JsonValue } from './pointer.ts';

type Range = readonly [min: number, max: number, maxExclusive?: boolean];
const UNIT: Range = [0, 1];
const HUE: Range = [0, 360, true];
const PCT: Range = [0, 100];
const ANY: Range = [-Infinity, Infinity];

/** Component ranges from Color Module §4.2 (brackets include, parentheses exclude the extrema). */
export const COLOR_SPACES: Readonly<Record<string, { ranges: readonly Range[]; colorjs: string }>> = {
  srgb: { ranges: [UNIT, UNIT, UNIT], colorjs: 'srgb' },
  'srgb-linear': { ranges: [UNIT, UNIT, UNIT], colorjs: 'srgb-linear' },
  hsl: { ranges: [HUE, PCT, PCT], colorjs: 'hsl' },
  hwb: { ranges: [HUE, PCT, PCT], colorjs: 'hwb' },
  lab: { ranges: [PCT, ANY, ANY], colorjs: 'lab' },
  lch: { ranges: [PCT, [0, Infinity], HUE], colorjs: 'lch' },
  oklab: { ranges: [UNIT, ANY, ANY], colorjs: 'oklab' },
  oklch: { ranges: [UNIT, [0, Infinity], HUE], colorjs: 'oklch' },
  'display-p3': { ranges: [UNIT, UNIT, UNIT], colorjs: 'p3' },
  'a98-rgb': { ranges: [UNIT, UNIT, UNIT], colorjs: 'a98rgb' },
  'prophoto-rgb': { ranges: [UNIT, UNIT, UNIT], colorjs: 'prophoto' },
  rec2020: { ranges: [UNIT, UNIT, UNIT], colorjs: 'rec2020' },
  'xyz-d65': { ranges: [UNIT, UNIT, UNIT], colorjs: 'xyz-d65' },
  'xyz-d50': { ranges: [UNIT, UNIT, UNIT], colorjs: 'xyz-d50' },
};

export interface ColorValue {
  colorSpace: string;
  components: (number | 'none')[];
  alpha?: number;
  hex?: string;
}

const HEX6 = /^#[0-9a-fA-F]{6}$/;
const COLOR_KEYS = new Set(['colorSpace', 'components', 'alpha', 'hex']);

/** Returns a list of problems; empty when the value is a valid color. */
export function colorProblems(value: JsonValue): string[] {
  if (!isObject(value)) return ['color value must be an object with colorSpace and components'];
  const problems: string[] = [];
  for (const k of Object.keys(value)) if (!COLOR_KEYS.has(k)) problems.push(`unknown color property "${k}"`);
  const space = value.colorSpace;
  const def = typeof space === 'string' ? COLOR_SPACES[space] : undefined;
  if (!def) problems.push(`unsupported colorSpace ${JSON.stringify(space)}`);
  const comps = value.components;
  if (!Array.isArray(comps)) problems.push('components must be an array');
  else if (def) {
    if (comps.length !== def.ranges.length) problems.push(`${space} requires ${def.ranges.length} components`);
    comps.forEach((c, i) => {
      if (c === 'none') return;
      if (typeof c !== 'number' || !Number.isFinite(c)) { problems.push(`component ${i} must be a number or "none"`); return; }
      const r = def.ranges[i];
      if (!r) return;
      const [min, max, exclusive] = r;
      if (c < min || c > max || (exclusive && c === max)) problems.push(`component ${i} (${c}) is outside ${exclusive ? `[${min}, ${max})` : `[${min}, ${max}]`} for ${space}`);
    });
  }
  if ('alpha' in value && (typeof value.alpha !== 'number' || value.alpha < 0 || value.alpha > 1)) problems.push('alpha must be a number in [0, 1]');
  if ('hex' in value && (typeof value.hex !== 'string' || !HEX6.test(value.hex))) problems.push('hex must use 6-digit CSS hex notation (#rrggbb)');
  return problems;
}

/** Alpha defaults to 1 when omitted (Color Module §4.1). */
export const alphaOf = (c: ColorValue): number => c.alpha ?? 1;

/**
 * Converts any DTCG color to sRGB, mapping out-of-gamut colors with the CSS Color 4 gamut-mapping algorithm.
 * A missing ("none") component behaves as zero when converting, as CSS Color 4 specifies.
 */
export function toSrgb(c: ColorValue): { r: number; g: number; b: number; alpha: number } {
  const def = COLOR_SPACES[c.colorSpace];
  if (!def) throw new Error(`unsupported colorSpace ${c.colorSpace}`);
  const coords = c.components.map((v) => (v === 'none' ? 0 : v)) as [number, number, number];
  const srgb = new Color(def.colorjs, coords, alphaOf(c)).to('srgb').toGamut({ method: 'css' });
  const [r, g, b] = srgb.coords.map((v) => Math.min(1, Math.max(0, typeof v === "number" && Number.isFinite(v) ? v : 0)));
  return { r, g, b, alpha: alphaOf(c) };
}

const hex2 = (v: number): string => Math.round(v * 255).toString(16).padStart(2, '0');

/** 6-digit hex of the sRGB conversion (alpha is reported separately, as the Color Module requires for hex). */
export function toHex(c: ColorValue): string {
  const { r, g, b } = toSrgb(c);
  return `#${hex2(r)}${hex2(g)}${hex2(b)}`;
}

/** WCAG 2.x relative luminance of an sRGB triple. */
export function luminance({ r, g, b }: { r: number; g: number; b: number }): number {
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** Source-over composition of a translucent sRGB color on an opaque backdrop. */
export function composite(fg: { r: number; g: number; b: number; alpha: number }, bg: { r: number; g: number; b: number }) {
  const a = fg.alpha;
  return { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a) };
}

/**
 * WCAG 2.x contrast ratio of the final rendered pair: both colors are converted to sRGB (gamut-mapped),
 * the background must be opaque, and a translucent foreground is composited on it first. Not rounded.
 */
export function contrastRatio(foreground: ColorValue, background: ColorValue): number {
  const bg = toSrgb(background);
  if (bg.alpha !== 1) throw new Error('contrast background must be opaque; composite it on its surface first');
  const fg = composite(toSrgb(foreground), bg);
  const [l1, l2] = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
  return (l1 + 0.05) / (l2 + 0.05);
}
