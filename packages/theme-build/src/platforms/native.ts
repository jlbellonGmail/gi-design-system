// Native emitters (Kotlin for Android/Compose, Swift for iOS/SwiftUI). They produce plain data with no UI
// framework dependency, so the files compile with kotlinc/swiftc alone; the adapters wrap them in Compose/SwiftUI.
// Mappings and losses are declared in contracts/capabilities.json.
import { FONT_WEIGHTS, type ColorValue, type JsonObject, type JsonValue, type ResolvedToken } from '@gi/dtcg';
import type { CompileResult } from '../compile.ts';
import { codeName } from '../naming.ts';
import { num, quantize } from '../values.ts';
import { isTextSize, toMillis, toPoints } from './units.ts';

type Lang = 'kotlin' | 'swift';
const COLOR_CONTEXTS = [['light', 'standard', 'light'], ['light', 'high', 'lightHigh'], ['dark', 'standard', 'dark'], ['dark', 'high', 'darkHigh']] as const;

const f = (n: number, lang: Lang) => { const s = num(n); const d = s.includes('.') ? s : `${s}.0`; return lang === 'kotlin' ? `${d}f` : d; };
const str = (s: string) => JSON.stringify(s);
const list = (xs: string[], lang: Lang) => (lang === 'kotlin' ? `listOf(${xs.join(', ')})` : `[${xs.join(', ')}]`);

function color(v: JsonValue, lang: Lang): string {
  const q = quantize(v as unknown as ColorValue);
  const a = Math.round(q.alpha * 255);
  const argb = ((a << 24) >>> 0) + (q.r << 16) + (q.g << 8) + q.b;
  return lang === 'kotlin' ? `0x${argb.toString(16).toUpperCase().padStart(8, '0')}L` : `GiColor(argb: 0x${argb.toString(16).toUpperCase().padStart(8, '0')})`;
}

const weight = (v: JsonValue) => (typeof v === 'string' ? FONT_WEIGHTS[v]! : (v as number));

function typography(v: JsonObject, lang: Lang): string {
  const size = toPoints(v.fontSize!);
  const lh = v.lineHeight as number;
  const fam = list((Array.isArray(v.fontFamily) ? (v.fontFamily as string[]) : [v.fontFamily as string]).map(str), lang);
  // lineHeight is a multiplier of fontSize (DTCG §9.8): native line height = fontSize × lineHeight.
  const args = [`fontFamily: ${fam}`, `fontSize: ${f(size, lang)}`, `fontWeight: ${weight(v.fontWeight!)}`, `lineHeight: ${f(size * lh, lang)}`, `letterSpacing: ${f(toPoints(v.letterSpacing!), lang)}`];
  return lang === 'kotlin' ? `GiTextStyle(${args.map((a) => a.replace(': ', ' = ')).join(', ')})` : `GiTextStyle(${args.join(', ')})`;
}

/** Emits a value literal, or undefined when the type has no native mapping in this adapter. */
export function literal(t: ResolvedToken, lang: Lang): { type: string; value: string } | undefined {
  const v = t.value;
  const K = lang === 'kotlin';
  switch (t.type) {
    case 'color': return { type: K ? 'Long' : 'GiColor', value: color(v, lang) };
    case 'dimension': return { type: K ? 'Float' : 'Double', value: f(toPoints(v), lang) };
    case 'duration': return { type: K ? 'Long' : 'Double', value: K ? `${Math.round(toMillis(v))}L` : f(toMillis(v), lang) };
    case 'number': return { type: K ? 'Float' : 'Double', value: f(v as number, lang) };
    case 'fontWeight': return { type: 'Int', value: String(weight(v)) };
    case 'fontFamily': return { type: K ? 'List<String>' : '[String]', value: list((Array.isArray(v) ? (v as string[]) : [v as string]).map(str), lang) };
    case 'cubicBezier': return { type: K ? 'List<Float>' : '[Double]', value: list((v as number[]).map((n) => f(n, lang)), lang) };
    case 'typography': return { type: 'GiTextStyle', value: typography(v as JsonObject, lang) };
    case 'border': {
      const b = v as JsonObject;
      const style = typeof b.style === 'string' ? b.style : 'dashed';
      return { type: 'GiBorder', value: K ? `GiBorder(width = ${f(toPoints(b.width!), lang)}, color = ${color(b.color!, lang)}, style = ${str(style)})` : `GiBorder(width: ${f(toPoints(b.width!), lang)}, color: ${color(b.color!, lang)}, style: ${str(style)})` };
    }
    case 'shadow': {
      // Native elevation takes one layer: the first (largest-offset designs put the key shadow first). Other layers are a declared loss.
      const s = (Array.isArray(v) ? (v as JsonObject[]) : [v as JsonObject])[0]!;
      const a = [['offsetX', toPoints(s.offsetX!)], ['offsetY', toPoints(s.offsetY!)], ['blur', toPoints(s.blur!)], ['spread', toPoints(s.spread!)]].map(([k, n]) => (K ? `${k} = ${f(n as number, lang)}` : `${k}: ${f(n as number, lang)}`));
      return { type: 'GiShadow', value: K ? `GiShadow(${a.join(', ')}, color = ${color(s.color!, lang)})` : `GiShadow(${a.join(', ')}, color: ${color(s.color!, lang)})` };
    }
    case 'transition': {
      const tr = v as JsonObject;
      const e = list((tr.timingFunction as number[]).map((n) => f(n, lang)), lang);
      return { type: 'GiTransition', value: K ? `GiTransition(durationMs = ${Math.round(toMillis(tr.duration!))}L, delayMs = ${Math.round(toMillis(tr.delay!))}L, easing = ${e})` : `GiTransition(durationMs: ${f(toMillis(tr.duration!), lang)}, delayMs: ${f(toMillis(tr.delay!), lang)}, easing: ${e})` };
    }
    default: return undefined; // strokeStyle (standalone) and gradient: not mapped natively (capabilities.json).
  }
}

const doc = (t: ResolvedToken, indent: string, unit?: string) => {
  const parts = [t.description, unit].filter(Boolean);
  return parts.length ? `${indent}/** ${parts.join(' — ').replace(/\*\//g, '* /')} */\n` : '';
};
const unitOf = (t: ResolvedToken, lang: Lang) => (t.type === 'dimension' ? (isTextSize(t.path) ? (lang === 'kotlin' ? 'sp' : 'pt, escalar con Dynamic Type') : lang === 'kotlin' ? 'dp' : 'pt') : undefined);

const SUPPORT_KOTLIN = `data class GiTextStyle(val fontFamily: List<String>, val fontSize: Float, val fontWeight: Int, val lineHeight: Float, val letterSpacing: Float)
data class GiBorder(val width: Float, val color: Long, val style: String)
data class GiShadow(val offsetX: Float, val offsetY: Float, val blur: Float, val spread: Float, val color: Long)
data class GiTransition(val durationMs: Long, val delayMs: Long, val easing: List<Float>)
`;
const SUPPORT_SWIFT = `public struct GiColor: Equatable, Sendable { public let argb: UInt32; public init(argb: UInt32) { self.argb = argb }
  public var alpha: Double { Double((argb >> 24) & 0xFF) / 255 }
  public var red: Double { Double((argb >> 16) & 0xFF) / 255 }
  public var green: Double { Double((argb >> 8) & 0xFF) / 255 }
  public var blue: Double { Double(argb & 0xFF) / 255 } }
public struct GiTextStyle: Equatable, Sendable { public let fontFamily: [String]; public let fontSize: Double; public let fontWeight: Int; public let lineHeight: Double; public let letterSpacing: Double }
public struct GiBorder: Equatable, Sendable { public let width: Double; public let color: GiColor; public let style: String }
public struct GiShadow: Equatable, Sendable { public let offsetX: Double; public let offsetY: Double; public let blur: Double; public let spread: Double; public let color: GiColor }
public struct GiTransition: Equatable, Sendable { public let durationMs: Double; public let delayMs: Double; public let easing: [Double] }
`;

/**
 * Support types shared by every tenant file of one platform (GiTypes.kt / GiTypes.swift). They are emitted once so an
 * app can link several brands in the same module without redeclarations.
 */
export function emitNativeSupport(lang: Lang, options: { packageName?: string } = {}): string {
  const header = '// GI native support types. Generado; no editar.\n';
  return lang === 'kotlin' ? `${header}package ${options.packageName}\n\n${SUPPORT_KOTLIN}` : `${header}\n${SUPPORT_SWIFT}`;
}

/**
 * Kotlin or Swift source for one compiled theme (support types live in emitNativeSupport): a color-role class instantiated per color
 * context, and objects for the non-color tokens at defaults plus the compact-density and reduced-motion deltas.
 */
export function emitNative(result: CompileResult, lang: Lang, options: { packageName?: string; typeName: string }): string {
  const m = result.manifest!;
  const K = lang === 'kotlin';
  const decl = (t: ResolvedToken, indent: string) => {
    const l = literal(t, lang)!;
    return `${doc(t, indent, unitOf(t, lang))}${indent}${K ? 'val' : 'public let'} ${codeName(t.path)}: ${l.type}`;
  };
  const light = result.tokens.get('light/standard')!;
  const colorIds = new Set<string>();
  for (const [s, c] of COLOR_CONTEXTS) for (const t of result.tokens.get(`${s}/${c}`)!.values()) if (literal(t, lang) && literal(light.get(t.id)!, lang)!.value !== literal(t, lang)!.value) colorIds.add(t.id);
  const roles = [...light.values()].filter((t) => colorIds.has(t.id));
  const fixed = [...light.values()].filter((t) => !colorIds.has(t.id) && literal(t, lang));
  const key = (over: Record<string, string>) => ['scheme', 'contrast', 'density', 'script', 'motion'].map((a) => over[a] ?? (a === 'scheme' ? 'light' : a === 'contrast' ? 'standard' : a === 'density' ? 'comfortable' : a === 'script' ? 'latn' : 'standard')).join('/');
  const deltaOf = (over: Record<string, string>) => {
    const other = result.resolved.get(key(over))!;
    return fixed.filter((t) => literal(other.get(t.id)!, lang)!.value !== literal(t, lang)!.value).map((t) => other.get(t.id)!);
  };
  const header = `// GI theme ${m.tenantId} r${m.brandRevision} · tokens ${m.tokenVersion} · ${m.status}. Generado; no editar.\n`;
  const T = options.typeName;
  const val = (t: ResolvedToken, indent: string) => `${doc(t, indent, unitOf(t, lang))}${indent}${K ? 'val' : 'public static let'} ${codeName(t.path)}: ${literal(t, lang)!.type} = ${literal(t, lang)!.value}`;
  if (K) {
    return `${header}@file:Suppress("unused")\n\npackage ${options.packageName}\n
/** Roles de color de ${m.tenantId}; una instancia por contexto scheme × contrast. */
data class ${T}Colors(
${roles.map((t) => decl(t, '    ')).join(',\n')}
)

object ${T} {
    const val TENANT_ID: String = ${str(m.tenantId)}
    const val BRAND_REVISION: Int = ${m.brandRevision}
    const val STATUS: String = ${str(m.status)}
${COLOR_CONTEXTS.map(([s, c, name]) => `    val ${name}: ${T}Colors = ${T}Colors(${roles.map((t) => `${codeName(t.path)} = ${literal(result.tokens.get(`${s}/${c}`)!.get(t.id)!, lang)!.value}`).join(', ')})`).join('\n')}

    /** Tokens no cromáticos en los valores por defecto (comfortable, latn, motion standard). */
    object Base {
${fixed.map((t) => val(t, '        ')).join('\n')}
    }

    /** Diferencias de densidad compacta. */
    object Compact {
${deltaOf({ density: 'compact' }).map((t) => val(t, '        ')).join('\n')}
    }

    /** Diferencias de movimiento reducido. */
    object ReducedMotion {
${deltaOf({ motion: 'reduced' }).map((t) => val(t, '        ')).join('\n')}
    }
}
`;
  }
  return `${header}
/// Roles de color de ${m.tenantId}; una instancia por contexto scheme × contrast.
public struct ${T}Colors: Equatable, Sendable {
${roles.map((t) => decl(t, '    ')).join('\n')}
}

public enum ${T} {
    public static let tenantId = ${str(m.tenantId)}
    public static let brandRevision = ${m.brandRevision}
    public static let status = ${str(m.status)}
${COLOR_CONTEXTS.map(([s, c, name]) => `    public static let ${name} = ${T}Colors(${roles.map((t) => `${codeName(t.path)}: ${literal(result.tokens.get(`${s}/${c}`)!.get(t.id)!, lang)!.value}`).join(', ')})`).join('\n')}

    /// Tokens no cromáticos en los valores por defecto (comfortable, latn, motion standard).
    public enum Base {
${fixed.map((t) => val(t, '        ')).join('\n')}
    }

    /// Diferencias de densidad compacta.
    public enum Compact {
${deltaOf({ density: 'compact' }).map((t) => val(t, '        ')).join('\n')}
    }

    /// Diferencias de movimiento reducido.
    public enum ReducedMotion {
${deltaOf({ motion: 'reduced' }).map((t) => val(t, '        ')).join('\n')}
    }
}
`;
}
