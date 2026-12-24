#!/usr/bin/env node
// G08 on Android: the Jetpack Compose binding (apps/android) is built from the GENERATED Kotlin tokens and its
// instrumented tests run on a local emulator (or an attached device). Free toolchain only, nothing paid or hosted:
//   GI_JAVA_HOME  Temurin 21     (default ~/.cache/gi-toolchains/jdk-21.0.13.1+2)
//   GI_GRADLE     Gradle 8.11.1  (default ~/.cache/gi-toolchains/gradle-8.11.1-x/gradle-8.11.1/bin/gradle; scripts/native/setup-android.mjs)
//   ANDROID_HOME  Android SDK with platform 35, emulator and a system image; GI_AVD (default gi-api31)
// A missing piece yields BLOCKED with its reason, never PASS.
//   node scripts/native/android.mjs        → prints the result; scripts/native/run.mjs embeds it in g08-native.json
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const win = process.platform === 'win32';
const toolchains = join(homedir(), '.cache/gi-toolchains');
const NL = /\r?\n/;
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 26, shell: win && /\.(bat|cmd)$/i.test(cmd), ...opts });
const tail = (r, n = 25) => `${r.stdout ?? ''}${r.stderr ?? ''}`.trim().split(NL).filter((l) => !/^w: /.test(l)).slice(-n).join('\n');

export function androidDevice() {
  const javaHome = process.env.GI_JAVA_HOME ?? join(toolchains, 'jdk-21.0.13.1+2');
  const java = join(javaHome, 'bin', win ? 'java.exe' : 'java');
  const gradle = process.env.GI_GRADLE ?? join(toolchains, 'gradle-8.11.1-x/gradle-8.11.1/bin', win ? 'gradle.bat' : 'gradle');
  const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT ?? join(homedir(), win ? 'AppData/Local/Android/Sdk' : 'Android/Sdk');
  const adb = join(sdk, 'platform-tools', win ? 'adb.exe' : 'adb');
  const emulator = join(sdk, 'emulator', win ? 'emulator.exe' : 'emulator');
  const avd = process.env.GI_AVD ?? 'gi-api31';
  for (const [what, p] of [['Temurin 21 (GI_JAVA_HOME)', java], ['Gradle (GI_GRADLE)', gradle], ['adb (ANDROID_HOME)', adb], ['platform android-35', join(sdk, 'platforms/android-35/android.jar')]]) {
    if (!existsSync(p)) return { status: 'BLOCKED', reason: `${what} not found: ${p}` };
  }
  if (!existsSync(join(root, 'packages/tokens/dist/native/android/GiTheme.kt'))) return { status: 'BLOCKED', reason: 'generated Kotlin tokens missing: run npm run build' };
  const devices = () => (run(adb, ['devices']).stdout ?? '').split(NL).slice(1).filter((l) => /\sdevice$/.test(l.trim())).map((l) => l.split(/\s/)[0]);
  let started;
  if (!devices().length) {
    if (!existsSync(emulator) || !(run(emulator, ['-list-avds']).stdout ?? '').split(NL).includes(avd)) return { status: 'BLOCKED', reason: `no device attached and no AVD "${avd}" (emulator in ANDROID_HOME)` };
    started = spawn(emulator, ['-avd', avd, '-no-window', '-no-audio', '-no-boot-anim', '-no-snapshot', '-gpu', 'swiftshader_indirect'], { stdio: 'ignore', detached: !win, windowsHide: true });
    run(adb, ['wait-for-device'], { timeout: 300_000 });
  }
  try {
    for (let i = 0; (run(adb, ['shell', 'getprop', 'sys.boot_completed']).stdout ?? '').trim() !== '1'; i++) {
      if (i > 180) return { status: 'FAIL', step: 'emulator boot', reason: 'not booted after 360 s' };
      sleep(2000);
    }
    const prop = (k) => (run(adb, ['shell', 'getprop', k]).stdout ?? '').trim();
    const device = `${prop('ro.product.model')} · API ${prop('ro.build.version.sdk')} · ${prop('ro.product.cpu.abi')}${started ? ` · emulator AVD ${avd}` : ''}`;
    // Windows: downloads trust the Windows certificate store (a local TLS-inspecting antivirus re-signs Maven
    // downloads with a root that Windows trusts and the JDK does not). Nothing is installed into the JDK.
    const trust = win ? ' -Djavax.net.ssl.trustStoreType=Windows-ROOT' : '';
    const project = join(root, 'apps/android');
    // 1) Build and install the test APK (downloads dependencies). 2) Run it with the platform's own instrumentation
    // command. Not connectedAndroidTest: its test platform (UTP) reports back over gRPC/TLS on localhost, which the
    // local TLS-inspecting antivirus breaks ("Failed to receive the UTP test results" with every test PASSED).
    const b = run(gradle, ['--no-daemon', '-q', '-p', project, `-Dorg.gradle.jvmargs=-Xmx3g -Dfile.encoding=UTF-8${trust}`, '-Dorg.gradle.internal.http.socketTimeout=600000', ':gi-compose:installDebugAndroidTest'], {
      env: { ...process.env, JAVA_HOME: javaHome, ANDROID_HOME: sdk, GRADLE_OPTS: trust.trim() }, timeout: 1_800_000,
    });
    if (b.status !== 0) return { status: 'FAIL', step: 'gradle installDebugAndroidTest', device, output: tail(b) };
    const pkg = 'org.gi.design.compose.test';
    const inst = run(adb, ['shell', 'am', 'instrument', '-w', '-r', `${pkg}/androidx.test.runner.AndroidJUnitRunner`], { timeout: 900_000 });
    run(adb, ['uninstall', pkg]);
    // Raw protocol: per test a status block with INSTRUMENTATION_STATUS_CODE 1 (start), then 0 (ok), -2 (failure),
    // -1 (error) or -3/-4 (ignored/assumption failure).
    const tests = [];
    let current = {};
    for (const line of (inst.stdout ?? '').split(NL)) {
      let m;
      if ((m = /^INSTRUMENTATION_STATUS: (class|test)=(.*)$/.exec(line))) current[m[1]] = m[2];
      else if ((m = /^INSTRUMENTATION_STATUS: stack=(.*)$/.exec(line))) current.stack = m[1];
      else if ((m = /^INSTRUMENTATION_STATUS_CODE: (-?\d+)$/.exec(line)) && m[1] !== '1') {
        const code = Number(m[1]);
        tests.push({ name: `${current.class}.${current.test}`, status: code === 0 ? 'PASS' : code === -3 || code === -4 ? 'SKIP' : 'FAIL', ...(code < 0 && current.stack ? { failure: current.stack } : {}) });
        current = {};
      }
    }
    const summary = /^(OK \(\d+ tests?\)|FAILURES!!!|Tests run:.*)$/m.exec(inst.stdout ?? '')?.[0];
    const toolchain = { java: tail(run(java, ['-version']), 3).split('\n')[0].trim(), gradle: '8.11.1', agp: '8.7.3', kotlin: '2.1.0', composeBom: '2024.12.01', runner: 'am instrument -r (AndroidJUnitRunner)' };
    const ok = inst.status === 0 && /^OK \(/.test(summary ?? '') && tests.length > 0 && tests.every((t) => t.status === 'PASS');
    return { status: ok ? 'PASS' : 'FAIL', device, toolchain, summary, tests, ...(ok ? {} : { output: tail(inst) }) };
  } finally {
    if (started) { run(adb, ['emu', 'kill']); sleep(3000); if (started.exitCode === null) started.kill(); }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = androidDevice();
  console.log(JSON.stringify(r, null, 2));
  if (r.status === 'FAIL') process.exit(1);
}
