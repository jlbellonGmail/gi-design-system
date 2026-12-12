// Theme Engine in real browsers (Chromium, Firefox, WebKit). Titles carry gate ids [G05] runtime, [G07] isolation,
// [G06] interface. Expected values come from the built token JSON (oracle), never from the CSS under test.
import { expect, test, type Page } from '@playwright/test';

const open = async (page: Page) => {
  await page.goto('/e2e/engine.html');
  await page.waitForFunction(() => (window as any).giReady === true);
};

test.describe('theme engine', () => {
  test.beforeEach(async ({ page }) => open(page));

  test('[G05] four color contexts: computed variables equal the token oracle in each', async ({ page }) => {
    const result = await page.evaluate(async () => {
      const engine = window.gi.make('a', ['gi']);
      await engine.load(await window.gi.manifest('gi'));
      const out = [];
      for (const scheme of ['light', 'dark']) for (const contrast of ['standard', 'high']) {
        await engine.setContext({ ...engine.getContext(), scheme, contrast });
        const o = await window.gi.oracle('gi', scheme, contrast);
        const cs = getComputedStyle(document.getElementById('a'));
        for (const id of ['sys.color.surface.default', 'sys.color.text.primary', 'sys.color.action.primary.background', 'sys.color.focus.ring', 'sys.color.status.danger.text']) {
          const v = o[id].$value;
          const hex = '#' + v.components.map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('');
          out.push([`${scheme}/${contrast} ${id}`, cs.getPropertyValue('--gi-' + id.replaceAll('.', '-')).trim(), v.hex ?? hex]);
        }
        out.push([`${scheme}/${contrast} attr`, document.getElementById('a').getAttribute('data-gi-scheme') + '/' + document.getElementById('a').getAttribute('data-gi-contrast'), `${scheme}/${contrast}`]);
      }
      return out;
    });
    for (const [what, actual, expected] of result) expect(actual, what).toBe(expected);
  });

  test('[G05][G07] two brands at once, side by side and nested, without leaking variables', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const a = window.gi.make('a', ['gi']);
      const b = window.gi.make('b', ['fixture-teal']);
      const n = window.gi.make('nested', ['fixture-sun']);
      await Promise.all([a.load(await window.gi.manifest('gi')), b.load(await window.gi.manifest('fixture-teal')), n.load(await window.gi.manifest('fixture-sun'))]);
      await n.setContext({ ...n.getContext(), scheme: 'dark' });
      const v = (id) => getComputedStyle(document.getElementById(id)).getPropertyValue('--gi-sys-color-action-primary-background').trim();
      const o = async (t, s) => (await window.gi.oracle(t, s, 'standard'))['sys.color.action.primary.background'].$value.hex;
      return { a: v('a'), b: v('b'), n: v('nested'), ea: await o('gi', 'light'), eb: await o('fixture-teal', 'light'), en: await o('fixture-sun', 'dark'), aScheme: document.getElementById('a').getAttribute('data-gi-scheme'), radiusA: getComputedStyle(document.getElementById('a')).getPropertyValue('--gi-comp-button-radius').trim(), radiusB: getComputedStyle(document.getElementById('b')).getPropertyValue('--gi-comp-button-radius').trim() };
    });
    expect(r.a).toBe(r.ea);
    expect(r.b).toBe(r.eb);
    expect(r.n).toBe(r.en);
    expect(r.aScheme).toBe('light');
    expect([r.radiusA, r.radiusB]).toEqual(['4px', '10px']);
  });

  test('[G05] rapid tenant switching: the last request wins, superseded loads abort, no stale state', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const tenants = ['gi', 'fixture-teal', 'fixture-sun'];
      const engine = window.gi.make('a', tenants, { prefix: '/faulty/slow/30' });
      const ms = {};
      for (const t of tenants) ms[t] = await window.gi.manifest(t);
      const outcomes = await Promise.allSettled(Array.from({ length: 30 }, (_, i) => engine.load(ms[tenants[i % 3]])));
      const last = tenants[29 % 3];
      const el = document.getElementById('a');
      return {
        aborted: outcomes.filter((o) => o.status === 'rejected' && o.reason.name === 'AbortError').length,
        fulfilled: outcomes.filter((o) => o.status === 'fulfilled').length,
        last, attr: el.getAttribute('data-gi-theme'), ctx: engine.getContext().tenantId,
        value: getComputedStyle(el).getPropertyValue('--gi-sys-color-action-primary-background').trim(),
        expected: (await window.gi.oracle(last, 'light', 'standard'))['sys.color.action.primary.background'].$value.hex,
        adopted: document.adoptedStyleSheets.length,
      };
    });
    expect(r.fulfilled).toBe(1);
    expect(r.aborted).toBe(29);
    expect([r.attr, r.ctx]).toEqual([r.last, r.last]);
    expect(r.value).toBe(r.expected);
    expect(r.adopted).toBe(2);
  });

  test('[G05] an integrity failure on a context switch preserves the previous theme', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const m = await window.gi.manifest('gi');
      // Nothing cached yet: the tampered bytes are fetched and rejected by their digest.
      const tampered = window.gi.make('b', ['gi'], { prefix: '/faulty/tamper' });
      const err = await tampered.load(m).then(() => 'loaded', (e) => e.code);
      const engine = window.gi.make('a', ['gi'], { prefix: '' });
      await engine.load(m);
      const before = getComputedStyle(document.getElementById('a')).getPropertyValue('--gi-sys-color-surface-default').trim();
      // Same engine: corrupt the dark artifact digest so its bytes no longer match.
      m.artifacts['color/dark/standard'].sha256 = '0'.repeat(64);
      const engine2 = window.gi.make('nested', ['gi']);
      await engine2.load(m);
      const err2 = await engine2.setContext({ ...engine2.getContext(), scheme: 'dark' }).then(() => 'switched', (e) => e.code);
      return { err, err2, before, after: getComputedStyle(document.getElementById('a')).getPropertyValue('--gi-sys-color-surface-default').trim(), ctx2: engine2.getContext().scheme, attr2: document.getElementById('nested').getAttribute('data-gi-scheme'), errors: window.errors };
    });
    expect(r.err).toBe('INTEGRITY_MISMATCH');
    expect(r.err2).toBe('INTEGRITY_MISMATCH');
    expect(r.after).toBe(r.before);
    expect([r.ctx2, r.attr2]).toEqual(['light', 'light']);
    expect(r.errors).toEqual(['INTEGRITY_MISMATCH', 'INTEGRITY_MISMATCH']);
  });

  test('[G05] a cancelled load leaves the current theme untouched', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const engine = window.gi.make('a', ['gi', 'fixture-teal'], { prefix: '/faulty/slow/300' });
      await engine.load(await window.gi.manifest('gi'));
      const ctrl = new AbortController();
      const p = engine.load(await window.gi.manifest('fixture-teal'), ctrl.signal);
      setTimeout(() => ctrl.abort(), 50);
      const outcome = await p.then(() => 'loaded', (e) => e.name);
      return { outcome, tenant: engine.getContext().tenantId, attr: document.getElementById('a').getAttribute('data-gi-theme') };
    });
    expect(r).toEqual({ outcome: 'AbortError', tenant: 'gi', attr: 'gi' });
  });

  test('[G05] a cancelled load is not resurrected by a later preference change', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const engine = window.gi.make('a', ['gi', 'fixture-teal'], { prefix: '/faulty/slow/300' });
      await engine.load(await window.gi.manifest('gi'));
      const ctrl = new AbortController();
      const p = engine.load(await window.gi.manifest('fixture-teal'), ctrl.signal);
      setTimeout(() => ctrl.abort(), 50);
      const outcome = await p.then(() => 'loaded', (e) => e.name);
      // The OS (or the user) changes a preference after the cancellation.
      await engine.setPreferences({ v: 1, scheme: 'dark', contrast: 'standard', motion: 'standard' });
      const el = document.getElementById('a');
      return { outcome, tenant: engine.getContext().tenantId, scheme: engine.getContext().scheme, attr: el.getAttribute('data-gi-theme'), attrScheme: el.getAttribute('data-gi-scheme') };
    });
    expect(r).toEqual({ outcome: 'AbortError', tenant: 'gi', scheme: 'dark', attr: 'gi', attrScheme: 'dark' });
  });

  test('[G05] chained loads: cancelling the newest does not resurrect the one it superseded', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const engine = window.gi.make('a', ['gi', 'fixture-teal', 'fixture-sun'], { prefix: '/faulty/slow/300' });
      await engine.load(await window.gi.manifest('gi'));
      const [teal, sun] = [await window.gi.manifest('fixture-teal'), await window.gi.manifest('fixture-sun')];
      const p1 = engine.load(teal);
      await new Promise((res) => setTimeout(res, 30));
      const ctrl = new AbortController();
      const p2 = engine.load(sun, ctrl.signal);
      setTimeout(() => ctrl.abort(), 50);
      const outcomes = await Promise.all([p1, p2].map((p) => p.then(() => 'loaded', (e) => e.name)));
      await engine.setPreferences({ v: 1, scheme: 'dark', contrast: 'standard', motion: 'standard' });
      const el = document.getElementById('a');
      return { outcomes, tenant: engine.getContext().tenantId, scheme: engine.getContext().scheme, attr: el.getAttribute('data-gi-theme') };
    });
    expect(r).toEqual({ outcomes: ['AbortError', 'AbortError'], tenant: 'gi', scheme: 'dark', attr: 'gi' });
  });

  test('[G05] a preference change during a tenant switch applies to the new tenant (the switch is not lost)', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const engine = window.gi.make('a', ['gi', 'fixture-teal'], { prefix: '/faulty/slow/300' });
      await engine.load(await window.gi.manifest('gi'));
      const p = engine.load(await window.gi.manifest('fixture-teal'));
      await new Promise((res) => setTimeout(res, 50));
      await engine.setPreferences({ v: 1, scheme: 'dark', contrast: 'standard', motion: 'standard' });
      const outcome = await p.then(() => 'loaded', (e) => e.name);
      const el = document.getElementById('a');
      return { outcome, tenant: engine.getContext().tenantId, scheme: engine.getContext().scheme, attr: el.getAttribute('data-gi-theme'), attrScheme: el.getAttribute('data-gi-scheme') };
    });
    // The newer request (preferences for fixture-teal) supersedes the pending load: last request wins, tenant kept.
    expect(r).toEqual({ outcome: 'AbortError', tenant: 'fixture-teal', scheme: 'dark', attr: 'fixture-teal', attrScheme: 'dark' });
  });

  test('[G05][G07] network failure: keep the tenant\'s last valid revision; first load falls back to GI; never another tenant\'s CSS', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const gi = await window.gi.manifest('gi');
      const teal = await window.gi.manifest('fixture-teal');
      const sun = await window.gi.manifest('fixture-sun');
      const base = (m) => (m.brandRevision === 2 ? '/faulty/fail' : '') + `/themes/${m.tenantId}/r1/`;
      const mk = (id, opts) => window.gi.createThemeEngine({ scope: document.getElementById(id), authorize: () => true, artifactBase: base, ...opts });
      // 1. Same tenant, new revision unavailable → keep r1.
      const e1 = mk('a', {});
      await e1.load(teal);
      const rev2 = (m) => { const x = structuredClone(m); x.brandRevision = 2; for (const a of Object.values(x.artifacts)) a.sha256 = 'f'.repeat(64); return x; };
      const r2 = rev2(teal);
      const c1 = await e1.load(r2).then(() => 'ok', (e) => e.code);
      const keep = [e1.getContext().tenantId, e1.getContext().brandRevision];
      // 2. First load of a tenant fails → GI safe bundle, not the previous tenant.
      const e2 = mk('b', { fallback: gi });
      await e2.load(sun);
      const c2 = await e2.load(rev2(teal)).then(() => 'ok', (e) => e.code);
      const fb = e2.getContext().tenantId;
      // 3. No fallback configured → the previous tenant's theme is removed, not reused.
      const e3 = mk('nested', {});
      await e3.load(sun);
      const c3 = await e3.load(rev2(teal)).then(() => 'ok', (e) => e.code);
      return { c1, keep, c2, fb, c3, ctx3: e3.getContext() ?? null, attr3: document.getElementById('nested').getAttribute('data-gi-theme') };
    });
    expect(r.c1).toBe('ARTIFACT_UNAVAILABLE');
    expect(r.keep).toEqual(['fixture-teal', 1]);
    expect([r.c2, r.fb]).toEqual(['ARTIFACT_UNAVAILABLE', 'gi']);
    expect([r.c3, r.ctx3, r.attr3]).toEqual(['ARTIFACT_UNAVAILABLE', null, null]);
  });

  test('[G05] unauthorized tenants, invalid manifests and undeclared contexts are rejected', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const engine = window.gi.make('a', ['gi']);
      const teal = await window.gi.manifest('fixture-teal');
      const gi = await window.gi.manifest('gi');
      const unauthorized = await engine.load(teal).then(() => 'ok', (e) => e.code);
      const bad = structuredClone(gi); bad.artifacts.base.path = '../../etc/passwd.css';
      const invalid = await engine.load(bad).then(() => 'ok', (e) => e.code);
      const incompatible = await engine.load({ ...structuredClone(gi), engineRange: '>=1.0.0 <2.0.0' }).then(() => 'ok', (e) => e.code);
      await engine.load(gi);
      const unknown = await engine.setContext({ ...engine.getContext(), scheme: 'sepia' }).then(() => 'ok', (e) => e.code);
      const revision = await engine.setContext({ ...engine.getContext(), brandRevision: 7 }).then(() => 'ok', (e) => e.code);
      return { unauthorized, invalid, incompatible, unknown, revision, tenant: engine.getContext().tenantId };
    });
    expect(r).toEqual({ unauthorized: 'INVALID_SPEC', invalid: 'INVALID_SPEC', incompatible: 'VERSION_INCOMPATIBLE', unknown: 'UNKNOWN_CONTEXT', revision: 'REVISION_CONFLICT', tenant: 'gi' });
  });

  test('[G05] dispose releases sheets, attributes, mirrors and listeners', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const engine = window.gi.make('a', ['gi']);
      const baseline = document.adoptedStyleSheets.length;
      await engine.load(await window.gi.manifest('gi'));
      const portal = document.createElement('div'); document.body.append(portal);
      engine.mirror(portal);
      let calls = 0; engine.subscribe(() => calls++);
      await engine.setContext({ ...engine.getContext(), scheme: 'dark' });
      const mirrored = portal.getAttribute('data-gi-scheme');
      const during = document.adoptedStyleSheets.length;
      const refsDuring = window.gi.engineStats().refs;
      engine.dispose();
      return { baseline, during, after: document.adoptedStyleSheets.length, refsDuring, refsAfter: window.gi.engineStats().refs, mirrored, portalAfter: portal.getAttribute('data-gi-theme'), scopeAfter: document.getElementById('a').getAttribute('data-gi-theme'), calls, disposedLoad: await engine.load(await window.gi.manifest('gi')).then(() => 'ok', (e) => e.code) };
    });
    expect(r.during - r.baseline).toBe(2);
    expect(r.after).toBe(r.baseline);
    expect([r.refsDuring, r.refsAfter]).toEqual([2, 0]);
    expect([r.mirrored, r.portalAfter, r.scopeAfter]).toEqual(['dark', null, null]);
    expect(r.calls).toBe(1);
    expect(r.disposedLoad).toBe('ARTIFACT_UNAVAILABLE');
  });

  test('[G07] portals of two tenants on one page each take their own scope\'s theme, never the other one', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const a = window.gi.make('a', ['gi']);
      const b = window.gi.make('b', ['fixture-teal']);
      await a.load(await window.gi.manifest('gi'));
      await b.load(await window.gi.manifest('fixture-teal'));
      await b.setPreferences({ v: 1, scheme: 'dark', contrast: 'standard', motion: 'standard' });
      // Portals live outside both scopes (as a dialog or a popover rendered at the end of <body> would).
      const pa = document.createElement('div'); const pb = document.createElement('div');
      document.body.append(pa, pb);
      a.mirror(pa); b.mirror(pb);
      const v = (el) => getComputedStyle(el).getPropertyValue('--gi-sys-color-action-primary-background').trim();
      const attrs = (el) => [el.getAttribute('data-gi-theme'), el.getAttribute('data-gi-scheme')];
      return {
        pa: v(pa), pb: v(pb), attrsA: attrs(pa), attrsB: attrs(pb),
        giLight: (await window.gi.oracle('gi', 'light', 'standard'))['sys.color.action.primary.background'].$value.hex,
        tealDark: (await window.gi.oracle('fixture-teal', 'dark', 'standard'))['sys.color.action.primary.background'].$value.hex,
      };
    });
    expect(r.attrsA).toEqual(['gi', 'light']);
    expect(r.attrsB).toEqual(['fixture-teal', 'dark']);
    expect(r.pa).toBe(r.giLight);
    expect(r.pb).toBe(r.tealDark);
    expect(r.pa).not.toBe(r.pb);
  });

  test('[G05] shadow roots get their own adopted sheets and the theme stays inside them', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const host = document.getElementById('host');
      const shadow = host.attachShadow({ mode: 'open' });
      shadow.innerHTML = '<div id="inner"><p>shadow</p></div>';
      const inner = shadow.getElementById('inner');
      const engine = window.gi.createThemeEngine({ scope: inner, styleRoot: shadow, authorize: () => true, artifactBase: window.gi.base('') });
      await engine.load(await window.gi.manifest('fixture-teal'));
      const inside = getComputedStyle(inner).getPropertyValue('--gi-sys-color-action-primary-background').trim();
      const outside = getComputedStyle(document.getElementById('b')).getPropertyValue('--gi-sys-color-action-primary-background').trim();
      return { inside, outside, docSheets: document.adoptedStyleSheets.length, shadowSheets: shadow.adoptedStyleSheets.length, expected: (await window.gi.oracle('fixture-teal', 'light', 'standard'))['sys.color.action.primary.background'].$value.hex };
    });
    expect(r.inside).toBe(r.expected);
    expect(r.outside).toBe('');
    expect([r.docSheets, r.shadowSheets]).toEqual([0, 2]);
  });

  test('[G05] OS preferences: system scheme, more contrast and reduced motion are honored and watched', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce', contrast: 'more' });
    const first = await page.evaluate(async () => {
      const user = { v: 1, scheme: 'system' };
      const engine = window.gi.make('a', ['gi'], { options: { preferences: user, system: window.gi.readSystem(window) } });
      await engine.load(await window.gi.manifest('gi'));
      window.stopWatch = window.gi.watchSystem(window, user, (s) => engine.setPreferences(user, s));
      window.eng = engine;
      const c = engine.getContext();
      return [c.scheme, c.contrast, c.motion, getComputedStyle(document.getElementById('a')).getPropertyValue('--gi-sys-motion-duration-short').trim()];
    });
    expect(first).toEqual(['dark', 'high', 'reduced', '0ms']);
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference', contrast: 'no-preference' });
    // Each media query fires its own change event (Firefox delivers them separately), so wait for all three.
    await page.waitForFunction(() => { const c = (window as any).eng.getContext(); return c.scheme === 'light' && c.contrast === 'standard' && c.motion === 'standard'; }, undefined, { timeout: 5_000 }).catch(() => {});
    const second = await page.evaluate(() => { const c = (window as any).eng.getContext(); return [c.scheme, c.contrast, c.motion]; });
    expect(second).toEqual(['light', 'standard', 'standard']);
  });

  test('[G05] without JavaScript decisions, "system" attributes follow the OS through CSS media queries', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    const r = await page.evaluate(async () => {
      const m = await window.gi.manifest('gi');
      for (const k of ['base', 'color/dark/standard', 'color/light/standard']) {
        const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = `/themes/gi/r1/${m.artifacts[k].path}`; document.head.append(l);
        await new Promise((res) => (l.onload = res));
      }
      const el = document.getElementById('b');
      el.setAttribute('data-gi-theme', 'gi'); el.setAttribute('data-gi-scheme', 'system'); el.setAttribute('data-gi-contrast', 'standard');
      return { surface: getComputedStyle(el).getPropertyValue('--gi-sys-color-surface-default').trim(), expected: (await window.gi.oracle('gi', 'dark', 'standard'))['sys.color.surface.default'].$value.hex };
    });
    expect(r.surface).toBe(r.expected);
  });

  test('[G05] works under a strict CSP without inline styles or scripts', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const engine = window.gi.make('a', ['gi']);
      await engine.load(await window.gi.manifest('gi'));
      await engine.setContext({ ...engine.getContext(), scheme: 'dark' });
      return window.gi.violations;
    });
    expect(r).toEqual([]);
  });
});
