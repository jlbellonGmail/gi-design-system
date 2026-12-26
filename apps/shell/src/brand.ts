// White label: the active tenant's published revision through the installed @gi/theme-engine (every artifact is
// verified against the manifest); the GI theme of @gi/tokens when there is none. One engine per tenant, so no cached
// revision of one tenant is ever offered to another. The page is never left without a theme: the engine on screen is
// disposed only when the next one has applied its own. Another tenant's theme goes to the GI theme first.
import { createThemeEngine, loadAsset, readSystem, watchSystem, type ThemeEngine, type ThemeManifestV1, type UserPreferences } from '@gi/theme-engine';

export type BrandState = { kind: 'gi' } | { kind: 'tenant'; revision: number } | { kind: 'no-revision' } | { kind: 'unavailable' };

const giBase = (m: ThemeManifestV1) => `/themes/gi/r${m.brandRevision}/`;
const tenantBase = (m: ThemeManifestV1) => `/api/shell/themes/${m.tenantId}/r${m.brandRevision}/`;

export async function createBrand(scope: HTMLElement, logo: HTMLImageElement, initial: UserPreferences) {
  const res = await fetch('/themes/gi/manifest.json');
  if (!res.ok) throw new Error(`GI theme manifest: HTTP ${res.status}`);
  const gi = (await res.json()) as ThemeManifestV1;
  let prefs = initial;
  /** The newest engine, and the one whose theme is on screen (the same once the newest has applied). */
  let engine: ThemeEngine | undefined;
  let shown: ThemeEngine | undefined;
  let stop = () => {};
  let logos: { light?: { url: string; alt: string }; dark?: { url: string; alt: string } } = {};
  let generation = 0;
  /** Requests of the brand being applied: cancelled as soon as another one, or none, replaces it. */
  let requests = new AbortController();
  const supersede = () => { requests.abort(); requests = new AbortController(); return ++generation; };

  /** To the newest engine and to the one still on screen while the newest loads. */
  const applyPreferences = async (system: ReturnType<typeof readSystem>) => {
    await Promise.all([...new Set([engine, shown])].map((e) => e?.setPreferences(prefs, system).catch(() => undefined)));
  };
  const watch = () => { stop(); stop = watchSystem(window, prefs, (s) => { void applyPreferences(s); }); };
  const hideLogo = () => {
    logo.hidden = true;
    logo.removeAttribute('src');
    logo.alt = '';
  };
  const clearLogo = () => {
    for (const l of Object.values(logos)) if (l) URL.revokeObjectURL(l.url);
    logos = {};
    hideLogo();
  };
  /** The logo of the effective scheme; the light one when the brand has no dark one. */
  const showLogo = () => {
    const l = (engine?.getContext()?.scheme === 'dark' && logos.dark) || logos.light;
    if (!l) return hideLogo();
    logo.src = l.url;
    logo.alt = l.alt;
    logo.hidden = false;
  };
  /** Disposes an engine without removing the attributes of the theme that stays on screen. */
  const retire = (old: ThemeEngine) => {
    const keep = [...scope.attributes].filter((a) => a.name.startsWith('data-gi-')).map((a) => [a.name, a.value] as const);
    old.dispose();
    for (const [name, value] of keep) scope.setAttribute(name, value);
  };
  const create = (tenant: string) => {
    if (engine && engine !== shown) retire(engine);
    const next = createThemeEngine({
      scope, authorize: (t) => t === 'gi' || t === tenant, artifactBase: (m) => (m.tenantId === 'gi' ? giBase(m) : tenantBase(m)),
      fallback: gi, preferences: prefs, system: readSystem(window),
    });
    engine = next;
    next.subscribe(() => {
      // Same task as the commit: the previous stylesheets leave before the next frame.
      if (next === engine && shown !== next) {
        const old = shown;
        shown = next;
        if (old) retire(old);
      }
      showLogo();
    });
    watch();
    return next;
  };

  /** A preference change re-applies the manifest being loaded and aborts the first load: that is not a failure. */
  async function load(into: ThemeEngine, manifest: ThemeManifestV1, mine: number) {
    for (;;) {
      try { return await into.load(manifest); }
      catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError') || mine !== generation) throw e; }
    }
  }

  /** GI theme in place of whatever is on screen. If it cannot load, the page goes unstyled rather than keep a tenant. */
  async function showGi(mine: number) {
    await load(create('gi'), gi, mine).catch(() => undefined);
    if (mine !== generation || (scope.dataset.giTheme ?? 'gi') === 'gi') return;
    if (shown && shown !== engine) shown.dispose();
    engine?.dispose();
    engine = shown = undefined;
  }

  /** Back to the GI theme with nothing of any tenant. */
  async function reset() {
    const mine = supersede();
    clearLogo();
    await showGi(mine);
  }

  async function apply(tenantId: string): Promise<BrandState> {
    const mine = supersede();
    const { signal } = requests;
    clearLogo();
    if ((scope.dataset.giTheme ?? 'gi') !== 'gi') await showGi(mine);
    if (mine !== generation) return { kind: 'gi' };
    const current = create(tenantId);
    const fallback = async (state: BrandState) => { if (mine === generation) await current.load(gi).catch(() => undefined); return state; };
    const r = await fetch(`/api/shell/themes/${tenantId}/active`, { headers: { accept: 'application/json' }, signal }).catch(() => undefined);
    if (r?.status === 404) return fallback({ kind: 'no-revision' });
    const manifest = r?.ok ? ((await r.json().catch(() => undefined)) as ThemeManifestV1 | undefined) : undefined;
    if (mine !== generation) return { kind: 'gi' };
    if (manifest?.tenantId !== tenantId) return fallback({ kind: 'unavailable' });
    try { await load(current, manifest, mine); } catch { return fallback({ kind: 'unavailable' }); }
    if (current.manifest?.tenantId !== tenantId) return fallback({ kind: 'unavailable' });
    // Each logo is re-hashed against the manifest before it is shown; a mismatch shows none.
    for (const scheme of ['light', 'dark'] as const) {
      const asset = await loadAsset(manifest, `logo/${scheme}`, tenantBase(manifest), signal).catch(() => undefined);
      if (asset && mine === generation) logos[scheme] = asset;
      else if (asset) URL.revokeObjectURL(asset.url);
    }
    if (mine === generation) showLogo();
    return { kind: 'tenant', revision: manifest.brandRevision };
  }

  async function setPreferences(next: UserPreferences) {
    prefs = next;
    watch();
    await applyPreferences(readSystem(window));
  }

  await reset();
  return { apply, reset, setPreferences };
}
export type Brand = Awaited<ReturnType<typeof createBrand>>;
