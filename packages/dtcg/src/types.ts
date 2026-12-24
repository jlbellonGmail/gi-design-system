// DTCG Format Module 2025.10 §8–9: the 13 token types and their value rules.
import { colorProblems } from './color.ts';
import { isObject, type JsonValue } from './pointer.ts';

export const TOKEN_TYPES = [
  'color', 'dimension', 'fontFamily', 'fontWeight', 'duration', 'cubicBezier', 'number',
  'strokeStyle', 'border', 'transition', 'shadow', 'gradient', 'typography',
] as const;
export type TokenType = (typeof TOKEN_TYPES)[number];
export const isTokenType = (t: unknown): t is TokenType => typeof t === 'string' && (TOKEN_TYPES as readonly string[]).includes(t);

export const FONT_WEIGHTS: Readonly<Record<string, number>> = {
  thin: 100, hairline: 100, 'extra-light': 200, 'ultra-light': 200, light: 300, normal: 400, regular: 400, book: 400,
  medium: 500, 'semi-bold': 600, 'demi-bold': 600, bold: 700, 'extra-bold': 800, 'ultra-bold': 800, black: 900, heavy: 900,
  'extra-black': 950, 'ultra-black': 950,
};
export const STROKE_STYLES = ['solid', 'dashed', 'dotted', 'double', 'groove', 'ridge', 'outset', 'inset'] as const;
export const LINE_CAPS = ['round', 'butt', 'square'] as const;

/**
 * Composite sub-values that may be a curly-brace alias, and the token type the alias must have (§9).
 * Curly-brace aliases are not allowed anywhere else inside a value; JSON Pointer $ref is allowed at any depth.
 */
export const COMPOSITE_FIELDS: Readonly<Record<string, Readonly<Record<string, TokenType>>>> = {
  border: { color: 'color', width: 'dimension', style: 'strokeStyle' },
  transition: { duration: 'duration', delay: 'duration', timingFunction: 'cubicBezier' },
  shadow: { color: 'color', offsetX: 'dimension', offsetY: 'dimension', blur: 'dimension', spread: 'dimension' },
  typography: { fontFamily: 'fontFamily', fontSize: 'dimension', fontWeight: 'fontWeight', letterSpacing: 'dimension', lineHeight: 'number' },
  gradientStop: { color: 'color', position: 'number' },
};
const OPTIONAL_FIELDS: Readonly<Record<string, readonly string[]>> = { shadow: ['inset'] };

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function unitValue(value: JsonValue, units: readonly string[], what: string): string[] {
  if (!isObject(value)) return [`${what} must be an object {value, unit}`];
  const p: string[] = [];
  for (const k of Object.keys(value)) if (k !== 'value' && k !== 'unit') p.push(`unknown ${what} property "${k}"`);
  if (!num(value.value)) p.push(`${what}.value must be a number`);
  if (typeof value.unit !== 'string' || !units.includes(value.unit)) p.push(`${what}.unit must be one of ${units.join(', ')}`);
  return p;
}

function fields(type: string, value: JsonValue): string[] {
  if (!isObject(value)) return [`${type} value must be an object`];
  const spec = COMPOSITE_FIELDS[type];
  const allowed = new Set([...Object.keys(spec), ...(OPTIONAL_FIELDS[type] ?? [])]);
  const p: string[] = [];
  for (const k of Object.keys(value)) if (!allowed.has(k)) p.push(`unknown ${type} property "${k}"`);
  for (const [k, t] of Object.entries(spec)) {
    if (!(k in value)) { p.push(`${type}.${k} is required`); continue; }
    p.push(...problems(t, value[k]).map((m) => `${type}.${k}: ${m}`));
  }
  return p;
}

/** Problems of a fully resolved (reference-free) value for the given type; empty when valid. */
export function problems(type: TokenType, value: JsonValue): string[] {
  switch (type) {
    case 'color': return colorProblems(value);
    case 'dimension': return unitValue(value, ['px', 'rem'], 'dimension');
    case 'duration': return unitValue(value, ['ms', 's'], 'duration');
    case 'number': return num(value) ? [] : ['number value must be a JSON number'];
    case 'fontFamily':
      if (typeof value === 'string') return value.length ? [] : ['font family name must not be empty'];
      if (Array.isArray(value) && value.length > 0 && value.every((f) => typeof f === 'string' && f.length > 0)) return [];
      return ['fontFamily must be a string or a non-empty array of strings'];
    case 'fontWeight':
      if (num(value)) return value >= 1 && value <= 1000 ? [] : ['fontWeight number must be in [1, 1000]'];
      return typeof value === 'string' && Object.hasOwn(FONT_WEIGHTS, value) ? [] : [`fontWeight ${JSON.stringify(value)} is not a pre-defined value (case-sensitive)`];
    case 'cubicBezier':
      if (!Array.isArray(value) || value.length !== 4 || !value.every(num)) return ['cubicBezier must be an array of four numbers'];
      return [value[0], value[2]].every((x) => (x as number) >= 0 && (x as number) <= 1) ? [] : ['cubicBezier x coordinates must be in [0, 1]'];
    case 'strokeStyle':
      if (typeof value === 'string') return (STROKE_STYLES as readonly string[]).includes(value) ? [] : [`strokeStyle "${value}" is not a pre-defined value`];
      if (!isObject(value)) return ['strokeStyle must be a pre-defined string or an object {dashArray, lineCap}'];
      {
        const p: string[] = [];
        for (const k of Object.keys(value)) if (k !== 'dashArray' && k !== 'lineCap') p.push(`unknown strokeStyle property "${k}"`);
        if (!Array.isArray(value.dashArray) || value.dashArray.length === 0) p.push('strokeStyle.dashArray must be a non-empty array of dimensions');
        else value.dashArray.forEach((d, i) => p.push(...problems('dimension', d).map((m) => `dashArray[${i}]: ${m}`)));
        if (typeof value.lineCap !== 'string' || !(LINE_CAPS as readonly string[]).includes(value.lineCap)) p.push('strokeStyle.lineCap must be round, butt or square');
        return p;
      }
    case 'border': return fields('border', value);
    case 'transition': return fields('transition', value);
    case 'typography': return fields('typography', value);
    case 'shadow': {
      const p: string[] = [];
      const check = (s: JsonValue, where: string) => {
        p.push(...fields('shadow', s).map((m) => `${where}${m}`));
        if (isObject(s) && 'inset' in s && typeof s.inset !== 'boolean') p.push(`${where}shadow.inset must be a boolean`);
      };
      if (Array.isArray(value)) { if (!value.length) p.push('shadow array must not be empty'); value.forEach((s, i) => check(s, `[${i}] `)); } else check(value, '');
      return p;
    }
    case 'gradient': {
      if (!Array.isArray(value) || value.length === 0) return ['gradient must be a non-empty array of stops'];
      return value.flatMap((s, i) => fields('gradientStop', s).map((m) => `[${i}] ${m}`));
    }
  }
}

/** Normalizations the spec mandates for interpretation: gradient positions are clamped to [0, 1]. */
export function normalize(type: TokenType, value: JsonValue): JsonValue {
  if (type === 'gradient' && Array.isArray(value)) {
    return value.map((s) => (isObject(s) && num(s.position) ? { ...s, position: Math.min(1, Math.max(0, s.position)) } : s));
  }
  return value;
}
