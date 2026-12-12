// G08 native golden values. The oracle starts from the canonical resolved DTCG values (G01-verified resolver) and applies
// the documented unit rules (contracts/capabilities.json) with its own code — it does not call the native emitter.
// It generates one harness per language that reads every emitted constant by name and compares it with the oracle.
// Tolerances: colors exact (ARGB 8 bits per channel); floating values |Δ| ≤ 1e-3 (Float32 on Kotlin).
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

export const TOLERANCE = 1e-3;
const WEIGHTS = { thin: 100, hairline: 100, 'extra-light': 200, 'ultra-light': 200, light: 300, normal: 400, regular: 400, book: 400, medium: 500, 'semi-bold': 600, 'demi-bold': 600, bold: 700, 'extra-bold': 800, 'ultra-bold': 800, black: 900, heavy: 900, 'extra-black': 950, 'ultra-black': 950 };
const CONTEXTS = [['light', 'standard', 'light'], ['light', 'high', 'lightHigh'], ['dark', 'standard', 'dark'], ['dark', 'high', 'darkHigh']];
const key = (o = {}) => [o.scheme ?? 'light', o.contrast ?? 'standard', o.density ?? 'comfortable', o.script ?? 'latn', o.motion ?? 'standard'].join('/');

const camel = (path) => path.flatMap((s) => s.split('-')).map((w, i) => (i === 0 ? w : w.charAt(0).toUpperCase() + w.slice(1))).join('');
const points = (d) => (d.unit === 'rem' ? d.value * 16 : d.value);
const millis = (d) => (d.unit === 's' ? d.value * 1000 : d.value);
function argb(c, toHex) {
  const hex = c.colorSpace === 'srgb' && c.hex ? c.hex : toHex(c);
  const a = Math.round((c.alpha ?? 1) * 255);
  return ((a << 24) >>> 0) + parseInt(hex.slice(1, 7), 16);
}

/** Expected native fields of one token: [suffix, kind, value]. Undefined when the type has no native mapping. */
function expected(t, toHex) {
  const v = t.value;
  switch (t.type) {
    case 'color': return [['', 'color', argb(v, toHex)]];
    case 'dimension': return [['', 'float', points(v)]];
    case 'duration': return [['', 'ms', millis(v)]];
    case 'number': return [['', 'float', v]];
    case 'fontWeight': return [['', 'int', typeof v === 'number' ? v : WEIGHTS[v]]];
    case 'fontFamily': return [['', 'strings', Array.isArray(v) ? v : [v]]];
    case 'cubicBezier': return [['', 'floats', v]];
    case 'typography': {
      const size = points(v.fontSize);
      return [['.fontFamily', 'strings', Array.isArray(v.fontFamily) ? v.fontFamily : [v.fontFamily]], ['.fontSize', 'float', size], ['.fontWeight', 'int', typeof v.fontWeight === 'number' ? v.fontWeight : WEIGHTS[v.fontWeight]], ['.lineHeight', 'float', size * v.lineHeight], ['.letterSpacing', 'float', points(v.letterSpacing)]];
    }
    case 'border': return [['.width', 'float', points(v.width)], ['.color', 'color', argb(v.color, toHex)], ['.style', 'string', typeof v.style === 'string' ? v.style : 'dashed']];
    case 'shadow': {
      const s = Array.isArray(v) ? v[0] : v;
      return [['.offsetX', 'float', points(s.offsetX)], ['.offsetY', 'float', points(s.offsetY)], ['.blur', 'float', points(s.blur)], ['.spread', 'float', points(s.spread)], ['.color', 'color', argb(s.color, toHex)]];
    }
    case 'transition': return [['.durationMs', 'ms', millis(v.duration)], ['.delayMs', 'ms', millis(v.delay)], ['.easing', 'floats', v.timingFunction]];
    default: return undefined;
  }
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Checks for every tenant: { type, tenant, checks: [{ expr, kind, value }] }, plus declared losses. */
export async function goldenChecks(root) {
  const build = await import(pathToFileURL(join(root, 'packages/theme-build/dist/index.js')).href);
  const { toHex } = await import(pathToFileURL(join(root, 'packages/dtcg/dist/index.js')).href);
  const toHexColor = (c) => toHex(c);
  const catalog = build.loadCatalogFromRepo(root);
  const out = [];
  const losses = new Set();
  for (const [tenantId, brand] of Object.entries(catalog.brands).sort(([a], [b]) => (a < b ? -1 : 1))) {
    const r = await build.compileTheme({ catalog, tenantId, revision: 1, brand: catalog.files[brand.path], status: brand.status });
    if (!r.ok) throw new Error(`${tenantId} does not compile`);
    const type = tenantId === 'gi' ? 'GiTheme' : `Gi${tenantId.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join('')}Theme`;
    const at = (o) => r.resolved.get(key(o));
    const def = at();
    const checks = [];
    for (const t of def.values()) {
      const base = expected(t, toHexColor);
      if (!base) { losses.add(`${t.type}: ${t.id}`); continue; }
      const name = camel(t.path);
      const perContext = CONTEXTS.map(([scheme, contrast]) => expected(at({ scheme, contrast }).get(t.id), toHexColor));
      if (perContext.some((e) => !same(e, base))) {
        CONTEXTS.forEach(([, , obj], i) => { for (const [sfx, kind, value] of perContext[i]) checks.push({ expr: `${type}.${obj}.${name}${sfx}`, kind, value }); });
      } else {
        for (const [sfx, kind, value] of base) checks.push({ expr: `${type}.Base.${name}${sfx}`, kind, value });
      }
      for (const [obj, over] of [['Compact', { density: 'compact' }], ['ReducedMotion', { motion: 'reduced' }]]) {
        const e = expected(at(over).get(t.id), toHexColor);
        if (!same(e, base)) for (const [sfx, kind, value] of e) checks.push({ expr: `${type}.${obj}.${name}${sfx}`, kind, value });
      }
    }
    // Identity constants.
    checks.push({ expr: `${type}.TENANT_ID|${type}.tenantId`, kind: 'string', value: tenantId });
    out.push({ type, tenant: tenantId, checks });
  }
  return { tenants: out, losses: [...losses].sort() };
}

const chunk = (xs, n) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
const kStr = (s) => JSON.stringify(s).replace(/\$/g, '\\$');
const num = (n) => (Number.isInteger(n) ? `${n}.0` : String(n));

export function kotlinHarness(golden) {
  const all = golden.tenants.flatMap((t) => t.checks);
  const call = ({ expr, kind, value }) => {
    const e = expr.split('|')[0];
    switch (kind) {
      case 'color': return `c(${kStr(e)}, ${e}, 0x${value.toString(16).toUpperCase().padStart(8, '0')}L)`;
      case 'float': return `f(${kStr(e)}, ${e}, ${num(value)})`;
      case 'ms': return `c(${kStr(e)}, ${e}, ${Math.round(value)}L)`;
      case 'int': return `i(${kStr(e)}, ${e}, ${value})`;
      case 'string': return `s(${kStr(e)}, ${e}, ${kStr(value)})`;
      case 'strings': return `s(${kStr(e)}, ${e}, listOf(${value.map(kStr).join(', ')}))`;
      case 'floats': return `fl(${kStr(e)}, ${e}, listOf(${value.map(num).join(', ')}))`;
    }
  };
  const groups = chunk(all, 150);
  return `// Generado por scripts/native/golden.mjs; no editar.
import org.gi.design.tokens.*
import kotlin.math.abs
import kotlin.system.exitProcess

var checks = 0
val failures = mutableListOf<String>()
const val TOL = ${TOLERANCE}
fun c(n: String, a: Long, e: Long) { checks++; if (a != e) failures += "$n: 0x\${a.toString(16)} != 0x\${e.toString(16)}" }
fun f(n: String, a: Float, e: Double) { checks++; if (abs(a - e) > TOL) failures += "$n: $a != $e" }
fun i(n: String, a: Int, e: Int) { checks++; if (a != e) failures += "$n: $a != $e" }
fun s(n: String, a: Any, e: Any) { checks++; if (a != e) failures += "$n: $a != $e" }
fun fl(n: String, a: List<Float>, e: List<Double>) { checks++; if (a.size != e.size || a.zip(e).any { (x, y) -> abs(x - y) > TOL }) failures += "$n: $a != $e" }

${groups.map((g, i) => `fun group${i}() {\n${g.map((x) => `    ${call(x)}`).join('\n')}\n}`).join('\n\n')}

fun main() {
${groups.map((_, i) => `    group${i}()`).join('\n')}
    println("kotlin golden: checks=$checks failures=\${failures.size}")
    failures.take(40).forEach { println("  FAIL $it") }
    if (failures.isNotEmpty() || checks != ${all.length}) exitProcess(1)
}
`;
}

export function swiftHarness(golden) {
  const all = golden.tenants.flatMap((t) => t.checks);
  const call = ({ expr, kind, value }) => {
    const e = expr.split('|').at(-1);
    const s = JSON.stringify(e);
    switch (kind) {
      case 'color': return `c(${s}, ${e}, 0x${value.toString(16).toUpperCase().padStart(8, '0')})`;
      case 'float': case 'ms': return `f(${s}, ${e}, ${num(value)})`;
      case 'int': return `i(${s}, ${e}, ${value})`;
      case 'string': return `s(${s}, ${e}, ${JSON.stringify(value)})`;
      case 'strings': return `s(${s}, ${e}, [${value.map((x) => JSON.stringify(x)).join(', ')}])`;
      case 'floats': return `fl(${s}, ${e}, [${value.map(num).join(', ')}])`;
    }
  };
  const groups = chunk(all, 150);
  return `// Generado por scripts/native/golden.mjs; no editar.
#if canImport(Glibc)
import Glibc
#elseif canImport(Darwin)
import Darwin
#endif

nonisolated(unsafe) var checks = 0
nonisolated(unsafe) var failures: [String] = []
let tol = ${TOLERANCE}
func c(_ n: String, _ a: GiColor, _ e: UInt32) { checks += 1; if a.argb != e { failures.append("\\(n): \\(String(a.argb, radix: 16)) != \\(String(e, radix: 16))") } }
func f(_ n: String, _ a: Double, _ e: Double) { checks += 1; if abs(a - e) > tol { failures.append("\\(n): \\(a) != \\(e)") } }
func i(_ n: String, _ a: Int, _ e: Int) { checks += 1; if a != e { failures.append("\\(n): \\(a) != \\(e)") } }
func s<T: Equatable>(_ n: String, _ a: T, _ e: T) { checks += 1; if a != e { failures.append("\\(n): \\(a) != \\(e)") } }
func fl(_ n: String, _ a: [Double], _ e: [Double]) { checks += 1; if a.count != e.count || zip(a, e).contains(where: { abs($0 - $1) > tol }) { failures.append("\\(n): \\(a) != \\(e)") } }

${groups.map((g, i) => `func group${i}() {\n${g.map((x) => `    ${call(x)}`).join('\n')}\n}`).join('\n\n')}

${groups.map((_, i) => `group${i}()`).join('\n')}
print("swift golden: checks=\\(checks) failures=\\(failures.count)")
for x in failures.prefix(40) { print("  FAIL \\(x)") }
if !failures.isEmpty || checks != ${all.length} { exit(1) }
`;
}
