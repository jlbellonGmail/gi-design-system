// Value emitters. The web adapter emits literal final values (DESIGN-03 §10); colors are quantized to the
// sRGB bytes the browser will paint, and contrast is computed on those same bytes.
import { FONT_WEIGHTS, toSrgb, type ColorValue, type JsonObject, type JsonValue, type TokenType } from '@gi/dtcg';

export interface Rgba { r: number; g: number; b: number; alpha: number }

/** Final sRGB bytes after CSS Color 4 gamut mapping. Alpha is kept to 3 decimals. */
export function quantize(c: ColorValue): Rgba {
  const s = toSrgb(c);
  const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  return { r: byte(s.r), g: byte(s.g), b: byte(s.b), alpha: Math.round(s.alpha * 1000) / 1000 };
}

const h2 = (n: number) => n.toString(16).padStart(2, '0');
export const rgbaHex = ({ r, g, b }: Rgba): string => `#${h2(r)}${h2(g)}${h2(b)}`;

export function cssColor(c: ColorValue): string {
  const q = quantize(c);
  return q.alpha >= 1 ? rgbaHex(q) : `rgb(${q.r} ${q.g} ${q.b} / ${num(q.alpha)})`;
}

/** Deterministic number formatting: at most 4 decimals, no exponent, no negative zero. */
export function num(n: number): string {
  const s = Number(n.toFixed(4));
  return Object.is(s, -0) ? '0' : String(s);
}

/** fontWeight may be authored as a number or one of the spec's aliases. */
export const weight = (v: JsonValue): number => (typeof v === 'string' ? FONT_WEIGHTS[v]! : (v as number));

const dim = (v: JsonValue): string => { const d = v as { value: number; unit: string }; return `${num(d.value)}${d.unit}`; };
const dur = dim;

const GENERIC = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif', 'ui-sans-serif', 'ui-monospace', 'ui-rounded', 'math', 'emoji', 'fangsong', '-apple-system', 'BlinkMacSystemFont']);
/** Font family list; appends sans-serif when no generic family is present (declared fallback, capabilities.json). */
export function cssFontFamily(v: JsonValue): string {
  const list = Array.isArray(v) ? (v as string[]) : [v as string];
  const out = list.map((f) => (GENERIC.has(f) ? f : JSON.stringify(f)));
  if (!list.some((f) => GENERIC.has(f))) out.push('sans-serif');
  return out.join(', ');
}

/** strokeStyle objects have no CSS border-style equivalent: closest approximation is "dashed" (DTCG §9.3.3). */
export const cssStrokeStyle = (v: JsonValue): string => (typeof v === 'string' ? v : 'dashed');

const bezier = (v: JsonValue): string => `cubic-bezier(${(v as number[]).map(num).join(', ')})`;

function shadowLayer(s: JsonObject): string {
  return `${s.inset === true ? 'inset ' : ''}${dim(s.offsetX!)} ${dim(s.offsetY!)} ${dim(s.blur!)} ${dim(s.spread!)} ${cssColor(s.color as unknown as ColorValue)}`;
}

/**
 * CSS declarations for one resolved token: the main property plus sub-properties for composite tokens
 * (specialized composite support, DTCG §9.2). Keys are suffixes appended to the token's CSS name.
 */
export function cssDeclarations(type: TokenType, v: JsonValue): Record<string, string> {
  switch (type) {
    case 'color': return { '': cssColor(v as unknown as ColorValue) };
    case 'dimension': return { '': dim(v) };
    case 'duration': return { '': dur(v) };
    case 'number': return { '': num(v as number) };
    case 'fontWeight': return { '': num(weight(v)) };
    case 'fontFamily': return { '': cssFontFamily(v) };
    case 'cubicBezier': return { '': bezier(v) };
    case 'strokeStyle': return { '': cssStrokeStyle(v) };
    case 'border': {
      const b = v as JsonObject;
      const width = dim(b.width!), style = cssStrokeStyle(b.style!), color = cssColor(b.color as unknown as ColorValue);
      return { '': `${width} ${style} ${color}`, '-width': width, '-style': style, '-color': color };
    }
    case 'transition': {
      const t = v as JsonObject;
      const duration = dur(t.duration!), timing = bezier(t.timingFunction!), delay = dur(t.delay!);
      return { '': `${duration} ${timing} ${delay}`, '-duration': duration, '-timing-function': timing, '-delay': delay };
    }
    case 'shadow': return { '': (Array.isArray(v) ? (v as JsonObject[]) : [v as JsonObject]).map(shadowLayer).join(', ') };
    case 'gradient': return { '': (v as JsonObject[]).map((s) => `${cssColor(s.color as unknown as ColorValue)} ${num((s.position as number) * 100)}%`).join(', ') };
    case 'typography': {
      const t = v as JsonObject;
      // font shorthand: weight size/line-height family. lineHeight is a unitless multiplier of fontSize (§9.8).
      return {
        '': `${num(weight(t.fontWeight!))} ${dim(t.fontSize!)}/${num(t.lineHeight as number)} ${cssFontFamily(t.fontFamily!)}`,
        '-letter-spacing': dim(t.letterSpacing!),
      };
    }
  }
}
