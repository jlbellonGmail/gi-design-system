#!/usr/bin/env node
// G08 native adapters: compiles the generated Kotlin and Swift sources of every tenant together with a golden-value
// harness and runs it. A missing toolchain or runner yields BLOCKED, never PASS.
//   node scripts/native/run.mjs [--platform android|swift|all] [--require]
// Toolchains (free, Apache-2.0): GI_KOTLINC (default ~/.cache/gi-toolchains/kotlin-2.4.21/kotlinc/bin/kotlinc),
// GI_SWIFTC (default swiftc on PATH; on Windows the Ubuntu WSL toolchain ~/.cache/gi-toolchains/swift-6.4.3-*).
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { goldenChecks, kotlinHarness, swiftHarness, TOLERANCE } from './golden.mjs';
import { androidDevice } from './android.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// GI_EVIDENCE_DIR redirects the evidence of a verification run (scripts/gates/isolated.mjs); the versioned
// evidence in acceptance/evidence is written by scripts/gates/run.mjs.
const evidenceDir = process.env.GI_EVIDENCE_DIR ? resolve(process.env.GI_EVIDENCE_DIR) : join(root, 'acceptance/evidence');
const arg = process.argv.indexOf('--platform');
const platform = arg > 0 ? process.argv[arg + 1] : 'all';
const win = process.platform === 'win32';
const out = join(root, 'build', 'native');
const native = join(root, 'packages/tokens/dist/native');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'kotlin'), { recursive: true });
mkdirSync(join(out, 'swift'), { recursive: true });

const golden = await goldenChecks(root);
const total = golden.tenants.reduce((n, t) => n + t.checks.length, 0);
writeFileSync(join(out, 'kotlin', 'GoldenTest.kt'), kotlinHarness(golden));
writeFileSync(join(out, 'swift', 'main.swift'), swiftHarness(golden));
const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { encoding: 'utf8', shell: win && /\.(bat|cmd)$/i.test(cmd), maxBuffer: 1 << 26, ...opts });
const tail = (r) => `${r.stdout ?? ''}${r.stderr ?? ''}`.trim().split('\n').slice(-25).join('\n');
const results = {};

function android(src = native, tag = 'golden') {
  const kotlinc = process.env.GI_KOTLINC ?? join(homedir(), '.cache/gi-toolchains/kotlin-2.4.21/kotlinc/bin', win ? 'kotlinc.bat' : 'kotlinc');
  if (!existsSync(kotlinc)) return { status: 'BLOCKED', reason: `kotlinc not found (${kotlinc})` };
  const sources = readdirSync(join(src, 'android')).filter((f) => f.endsWith('.kt')).map((f) => join(src, 'android', f));
  const version = tail(run(kotlinc, ['-version']));
  const jar = join(out, 'kotlin', `${tag}.jar`);
  const c = run(kotlinc, [...sources, join(out, 'kotlin', 'GoldenTest.kt'), '-include-runtime', '-d', jar, '-nowarn']);
  if (c.status !== 0) return { status: 'FAIL', step: 'compile (JVM)', toolchain: version, output: tail(c) };
  // Temurin (GPLv2+CE) when installed for the Android runner; otherwise the java on PATH (CI: Temurin via setup-java).
  const temurin = join(process.env.GI_JAVA_HOME ?? join(homedir(), '.cache/gi-toolchains/jdk-21.0.13.1+2'), 'bin', win ? 'java.exe' : 'java');
  const javaBin = existsSync(temurin) ? temurin : 'java';
  const r = run(javaBin, ['-jar', jar]);
  const res = { status: r.status === 0 ? 'PASS' : 'FAIL', toolchain: version, java: tail(run(javaBin, ['-version'])).split('\n')[0], sources: sources.map((s) => s.split(/[\\/]/).pop()), output: tail(r) };
  if (tag !== 'golden') return res;
  // Android classpath: the same sources plus a consumer that maps the values to android.graphics types must compile
  // against the platform android.jar.
  const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT ?? join(homedir(), win ? 'AppData/Local/Android/Sdk' : 'Android/Sdk');
  const platforms = existsSync(join(sdk, 'platforms')) ? readdirSync(join(sdk, 'platforms')).filter((p) => /^android-\d+$/.test(p) && existsSync(join(sdk, 'platforms', p, 'android.jar'))).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1])) : [];
  if (!platforms.length) res.androidClasspath = { status: 'BLOCKED', reason: 'Android SDK platform not found' };
  else {
    const consumer = join(out, 'kotlin', 'AndroidConsumer.kt');
    writeFileSync(consumer, `// Consumidor mínimo de Android: convierte los tokens a tipos del framework.
import android.graphics.Color
import android.util.TypedValue
import android.util.DisplayMetrics
import org.gi.design.tokens.*

fun primaryColor(dark: Boolean, high: Boolean): Int { val c = if (dark) (if (high) GiTheme.darkHigh else GiTheme.dark) else (if (high) GiTheme.lightHigh else GiTheme.light); return c.sysColorActionPrimaryBackground.toInt() }
fun controlHeightPx(m: DisplayMetrics): Float = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, GiTheme.Base.sysSizeControlHeight, m)
fun bodySizePx(m: DisplayMetrics): Float = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, GiTheme.Base.sysTypographyBodyMd.fontSize, m)
fun alphaOf(argb: Long): Int = Color.alpha(argb.toInt())
`);
    const p = platforms[0];
    const ac = run(kotlinc, [...sources, consumer, '-classpath', join(sdk, 'platforms', p, 'android.jar'), '-d', join(out, 'kotlin', 'android-classes'), '-nowarn']);
    res.androidClasspath = ac.status === 0 ? { status: 'PASS', platform: p, note: 'compile only' } : { status: 'FAIL', platform: p, output: tail(ac) };
    if (ac.status !== 0) res.status = 'FAIL';
  }
  // Jetpack Compose binding (apps/android) built from these generated sources, instrumented on an emulator/device.
  res.device = process.argv.includes('--skip-device') ? { status: 'NOT_RUN', reason: '--skip-device' } : androidDevice();
  if (res.device.status === 'FAIL') res.status = 'FAIL';
  return res;
}

function swift(src = native, tag = 'golden') {
  const files = [...readdirSync(join(src, 'ios')).filter((f) => f.endsWith('.swift')).map((f) => join(src, 'ios', f)), join(out, 'swift', 'main.swift')];
  let exec;
  let sdkArgs = process.env.GI_SWIFT_SDK ?? '';
  if (!win) {
    const swiftc = process.env.GI_SWIFTC ?? 'swiftc';
    exec = (args) => run(swiftc, args);
    if (exec(['--version']).status !== 0) return { status: 'BLOCKED', reason: 'swiftc not found' };
  } else {
    const wsl = (p) => `/mnt/${p[0].toLowerCase()}${p.slice(2).replace(/\\/g, '/')}`;
    const swiftc = process.env.GI_SWIFTC ?? '$HOME/.cache/gi-toolchains/swift-6.4.3-RELEASE-ubuntu22.04/usr/bin/swiftc';
    // Sysroot built by scripts/native/setup-swift-linux.sh when the distribution C headers are not installed.
    sdkArgs = run('wsl', ['-d', 'Ubuntu', '--', 'bash', '-lc', 'test -d $HOME/.cache/gi-toolchains/sysroot-jammy && echo $HOME/.cache/gi-toolchains/sysroot-jammy'], { env: { ...process.env, MSYS_NO_PATHCONV: '1' } }).stdout.trim();
    exec = (args) => run('wsl', ['-d', 'Ubuntu', '--', 'bash', '-lc', [swiftc, ...args.map((a) => (/^[A-Za-z]:[\\/]/.test(a) ? wsl(a) : a)).map((a) => `'${a}'`)].join(' ').replace(`'${swiftc}'`, swiftc)], { env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
    if (exec(['--version']).status !== 0) return { status: 'BLOCKED', reason: 'no Swift toolchain in WSL Ubuntu' };
  }
  const version = tail(exec(['--version'])).split('\n')[0];
  const bin = join(out, 'swift', tag);
  const c = exec([...files, '-O', '-o', bin, ...(sdkArgs ? ['-sdk', sdkArgs] : [])]);
  if (c.status !== 0) return { status: 'FAIL', step: 'compile (Linux)', toolchain: version, output: tail(c) };
  const r = win ? run('wsl', ['-d', 'Ubuntu', '--', `/mnt/${bin[0].toLowerCase()}${bin.slice(2).replace(/\\/g, '/')}`], { env: { ...process.env, MSYS_NO_PATHCONV: '1' } }) : run(bin, []);
  const res = {
    status: r.status === 0 ? 'PASS' : 'FAIL', toolchain: version, host: win ? 'WSL Ubuntu 22.04 (x86_64)' : process.platform, sysroot: sdkArgs ? 'Ubuntu jammy .deb packages (scripts/native/setup-swift-linux.sh)' : 'system', output: tail(r),
    swiftui: { status: 'BLOCKED', reason: 'SwiftUI and the iOS SDK require macOS; no authorized Mac (G08)', mapping: tag === 'golden' ? swiftuiMapping(exec, sdkArgs) : undefined },
  };
  if (res.swiftui.mapping?.status === 'FAIL') res.status = 'FAIL';
  return res;
}

/** The SwiftUI binding mapping (no SwiftUI) compiled with the generated tokens and checked on this host. */
function swiftuiMapping(exec, sdkArgs) {
  const dir = join(out, 'swiftui-mapping');
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(join(native, 'ios')).filter((x) => x.endsWith('.swift'))) writeFileSync(join(dir, f), readFileSync(join(native, 'ios', f)));
  writeFileSync(join(dir, 'GiSwiftUI.swift'), readFileSync(join(root, 'apps/ios/Sources/GiSwiftUI/GiSwiftUI.swift'), 'utf8').replace('import GiTokens', '// import GiTokens: one module here'));
  writeFileSync(join(dir, 'main.swift'), readFileSync(join(root, 'scripts/native/swiftui-mapping-check.swift')));
  const bin = join(dir, 'mapping');
  const c = exec([...readdirSync(dir).filter((f) => f.endsWith('.swift')).map((f) => join(dir, f)), '-o', bin, ...(sdkArgs ? ['-sdk', sdkArgs] : [])]);
  if (c.status !== 0) return { status: 'FAIL', step: 'compile', output: tail(c) };
  const r = win ? run('wsl', ['-d', 'Ubuntu', '--', `/mnt/${bin[0].toLowerCase()}${bin.slice(2).replaceAll(String.fromCharCode(92), '/')}`], { env: { ...process.env, MSYS_NO_PATHCONV: '1' } }) : run(bin, []);
  return { status: r.status === 0 ? 'PASS' : 'FAIL', output: tail(r) };
}

// Negative control: one altered constant of each kind (color, float, ms, int, string, list of strings, list of
// floats) must produce exactly one failure each — the harness is not vacuous for any value kind it compares.
const MUTATIONS = {
  android: ['GiTheme.kt', [
    [/(val light: GiThemeColors = GiThemeColors\([^\n]*?sysColorActionPrimaryBackground = )0x[0-9A-F]{8}L/, '0xFF010203L'],
    [/(val sysSizeControlHeight: Float = )44\.0f/, '45.0f'],
    [/(val sysMotionDurationShort: Long = )150L/, '151L'],
    [/(val compButtonLabel: GiTextStyle = GiTextStyle\(fontFamily = listOf\("Inter Variable", )"Inter"/, '"Inter X"'],
    [/(val compButtonLabel: GiTextStyle = GiTextStyle\([^\n]*?fontWeight = )500/, '600'],
    [/(compButtonSecondaryBorder = GiBorder\(width = 1\.0f, color = 0x[0-9A-F]{8}L, style = )"solid"/, '"dashed"'],
    [/(val compButtonTransition: GiTransition = GiTransition\(durationMs = 150L, delayMs = 0L, easing = listOf\()0\.2f/, '0.3f'],
  ]],
  ios: ['GiTheme.swift', [
    [/(static let light = GiThemeColors\([^\n]*?sysColorActionPrimaryBackground: GiColor\(argb: )0x[0-9A-F]{8}/, '0xFF010203'],
    [/(static let sysSizeControlHeight: Double = )44\.0/, '45.0'],
    [/(static let sysMotionDurationShort: Double = )150\.0/, '151.0'],
    [/(static let compButtonLabel: GiTextStyle = GiTextStyle\(fontFamily: \["Inter Variable", )"Inter"/, '"Inter X"'],
    [/(static let compButtonLabel: GiTextStyle = GiTextStyle\([^\n]*?fontWeight: )500/, '600'],
    [/(compButtonSecondaryBorder: GiBorder\(width: 1\.0, color: GiColor\(argb: 0x[0-9A-F]{8}\), style: )"solid"/, '"dashed"'],
    [/(static let compButtonTransition: GiTransition = GiTransition\(durationMs: 150\.0, delayMs: 0\.0, easing: \[)0\.2/, '0.3'],
  ]],
};
const EXPECTED_FAILURES = MUTATIONS.android[1].length;
function mutant() {
  const dir = join(out, 'mutant');
  for (const [sub, [file, edits]] of Object.entries(MUTATIONS)) {
    mkdirSync(join(dir, sub), { recursive: true });
    for (const f of readdirSync(join(native, sub))) {
      let text = readFileSync(join(native, sub, f), 'utf8');
      if (f === file) for (const [re, value] of edits) {
        const next = text.replace(re, (_, p) => `${p}${value}`);
        if (next === text) throw new Error(`negative control could not apply ${re} to ${f}`);
        text = next;
      }
      writeFileSync(join(dir, sub, f), text);
    }
  }
  return dir;
}
const detected = (r) => r.status === 'FAIL' && new RegExp(`failures=${EXPECTED_FAILURES}(?!\\d)`).test(r.output ?? '');
for (const [name, fn] of [['android', android], ['swift', swift]]) {
  if (platform !== name && platform !== 'all') continue;
  results[name] = fn();
  if (results[name].status !== 'PASS') continue;
  const m = fn(mutant(), 'mutant');
  results[name].negativeControl = detected(m) ? `PASS (${EXPECTED_FAILURES} altered values of 7 kinds → exactly ${EXPECTED_FAILURES} failures)` : `FAIL: ${m.output}`;
  if (!detected(m)) results[name].status = 'FAIL';
}
const evidence = { gate: 'G08', generatedAt: new Date().toISOString().slice(0, 10), oracle: 'resolved DTCG values + unit rules of contracts/capabilities.json, reimplemented (independent of the emitter code, not of the unit rules or of @gi/dtcg color conversion)', tolerance: { color: 'exact ARGB8888', float: TOLERANCE }, checksPerLanguage: total, tenants: golden.tenants.map((t) => ({ tenant: t.tenant, type: t.type, checks: t.checks.length })), declaredLosses: golden.losses, results };
mkdirSync(evidenceDir, { recursive: true });
writeFileSync(join(evidenceDir, 'g08-native.json'), `${JSON.stringify(evidence, null, 2)}\n`);
for (const [k, v] of Object.entries(results)) console.log(`${k}: ${v.status}${v.reason ? ` (${v.reason})` : ''}\n${v.output ?? ''}\n  negative control: ${v.negativeControl ?? 'n/a'}${v.androidClasspath ? `\n  android classpath: ${v.androidClasspath.status} ${v.androidClasspath.platform ?? ''} ${v.androidClasspath.output ?? ''}` : ''}`);
// --require (CI): a missing toolchain is an error, not a green job.
const required = process.argv.includes('--require');
if (required && !['android', 'swift'].every((k) => k in results)) { console.error(`--require: expected android and swift results, got ${Object.keys(results).join(', ') || 'none'}`); process.exit(1); }
if (Object.values(results).some((v) => v.status === 'FAIL' || (required && v.status !== 'PASS'))) process.exit(1);
