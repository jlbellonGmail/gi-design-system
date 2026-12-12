// Web Theme Engine (DESIGN-03 §8, §10). One instance per scope; no shared singleton.
// CSS does the painting: the engine fetches immutable, integrity-checked artifacts, adopts them as constructable
// stylesheets and flips the scope's data attributes in one synchronous commit, so a change is atomic and a failure
// leaves the previous theme untouched.
import { artifactKeys, assertContext, assertManifest } from './manifest.ts';
import { effectiveContext, UNKNOWN_SYSTEM, type SystemSignals, type UserPreferences } from './preferences.ts';
import { ATTR, AXES, ThemeError, type ThemeContext, type ThemeManifestV1 } from './types.ts';

export interface ThemeEngineOptions {
  /** Element that carries the data-gi-* attributes; CSS variables apply to it and its descendants. */
  scope: HTMLElement;
  /** Authorization from the session/host: only these tenants may be loaded into this scope. */
  authorize: (tenantId: string) => boolean;
  /** Base URL of a manifest's immutable artifacts (an authorized origin). Artifact paths are validated names. */
  artifactBase: (m: ThemeManifestV1) => string | URL;
  /** Where stylesheets are adopted: the scope's document (default) or a shadow root. */
  styleRoot?: Document | ShadowRoot;
  fetch?: typeof fetch;
  /** GI safe bundle used when a tenant has no valid revision available. */
  fallback?: ThemeManifestV1;
  onError?: (e: ThemeError) => void;
  /** Initial preference inputs; the host updates them through setPreferences. */
  preferences?: UserPreferences;
  system?: SystemSignals;
  script?: string;
}

export interface ThemeEngine {
  load(manifest: ThemeManifestV1, signal?: AbortSignal): Promise<void>;
  setContext(context: ThemeContext): Promise<void>;
  getContext(): Readonly<ThemeContext> | undefined;
  subscribe(listener: (context: Readonly<ThemeContext>) => void): () => void;
  /** Re-evaluates effective preferences and applies the result. */
  setPreferences(user: UserPreferences | undefined, system?: SystemSignals, script?: string): Promise<void>;
  /** Mirrors the scope attributes onto an element outside the scope (portals, overlays); returns the undo. */
  mirror(element: HTMLElement): () => void;
  /** Preloads the artifacts of other color contexts so later switches need no network. */
  preload(): Promise<void>;
  readonly manifest: ThemeManifestV1 | undefined;
  dispose(): void;
}

// ---------------------------------------------------------------------------------------------------- sheet cache
// Artifacts are content addressed: the cache key is the sha256 the manifest declares; a sheet is shared by every
// engine in the realm and adopted into a style root once, reference counted.
interface Entry { promise: Promise<CSSStyleSheet>; refs: number }
const sheets = new Map<string, Entry>();
const adopted = new WeakMap<Document | ShadowRoot, Map<CSSStyleSheet, number>>();

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

function fetchSheet(url: URL, sha: string, doFetch: typeof fetch): Promise<CSSStyleSheet> {
  return (async () => {
    let res: Response;
    try { res = await doFetch(url, { credentials: 'same-origin' }); } catch { throw new ThemeError('ARTIFACT_UNAVAILABLE', 'theme.artifact.network', url.pathname); }
    if (!res.ok) throw new ThemeError('ARTIFACT_UNAVAILABLE', 'theme.artifact.status', `${res.status} ${url.pathname}`);
    const bytes = await res.arrayBuffer();
    if (hex(await crypto.subtle.digest('SHA-256', bytes)) !== sha) throw new ThemeError('INTEGRITY_MISMATCH', 'theme.artifact.integrity', url.pathname);
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(new TextDecoder().decode(bytes));
    return sheet;
  })();
}

interface Hold { key: string; entry: Entry }
// The fetch is not tied to a caller's AbortSignal on purpose: an in-flight sheet is shared by every engine that needs
// the same digest, so a superseded request discards its result instead of cancelling the download for the others.
function acquire(url: URL, sha: string, doFetch: typeof fetch): Hold {
  // Keyed by URL and digest: an in-flight or failed fetch from one origin never serves another.
  const key = `${url.href}#${sha}`;
  let e = sheets.get(key);
  if (!e) {
    const created: Entry = { promise: fetchSheet(url, sha, doFetch), refs: 0 };
    // A failed fetch is never cached: the next request retries.
    created.promise.catch(() => { if (sheets.get(key) === created) sheets.delete(key); });
    sheets.set(key, (e = created));
  }
  e.refs++;
  return { key, entry: e };
}
/** Unreferenced sheets stay cached (immutable content) up to this many, oldest evicted first. */
const RETAIN = 24;
function release({ key, entry }: Hold): void {
  // Only the entry this caller acquired: after a failed fetch the key may already belong to a retry.
  const e = sheets.get(key);
  if (e !== entry || --e.refs > 0) return;
  e.refs = 0;
  sheets.delete(key);
  sheets.set(key, e); // most recently released last
  const idle = [...sheets].filter(([, x]) => x.refs === 0);
  for (const [k] of idle.slice(0, Math.max(0, idle.length - RETAIN))) sheets.delete(k);
}

/** Applies adoption changes to a style root in one assignment (atomic for the next frame). */
function adopt(root: Document | ShadowRoot, add: CSSStyleSheet[], remove: CSSStyleSheet[]): void {
  let counts = adopted.get(root);
  if (!counts) adopted.set(root, (counts = new Map()));
  for (const s of add) counts.set(s, (counts.get(s) ?? 0) + 1);
  for (const s of remove) { const n = (counts.get(s) ?? 0) - 1; if (n > 0) counts.set(s, n); else counts.delete(s); }
  const mine = new Set([...add, ...remove]);
  root.adoptedStyleSheets = [...root.adoptedStyleSheets.filter((s) => !mine.has(s) || counts!.has(s)), ...add.filter((s, i) => add.indexOf(s) === i && !root.adoptedStyleSheets.includes(s))];
}

/** Diagnostics for tests and leak checks. */
export const engineStats = (root?: Document | ShadowRoot) => ({ cachedSheets: sheets.size, refs: [...sheets.values()].reduce((n, e) => n + e.refs, 0), adopted: root ? adopted.get(root)?.size ?? 0 : undefined });

// ---------------------------------------------------------------------------------------------------- engine
interface Applied { manifest: ThemeManifestV1; context: ThemeContext; held: (Hold & { sheet: CSSStyleSheet })[] }

export function createThemeEngine(options: ThemeEngineOptions): ThemeEngine {
  const { scope } = options;
  const root = options.styleRoot ?? scope.ownerDocument;
  const doFetch = options.fetch ?? fetch.bind(globalThis);
  const listeners = new Set<(c: Readonly<ThemeContext>) => void>();
  const mirrors = new Set<HTMLElement>();
  const lastValid = new Map<string, ThemeManifestV1>();
  let applied: Applied | undefined;
  /** Manifest of the newest request still in flight: preference changes target it, not a stale one. Cleared when that
   * request commits (applied is then current), is cancelled by its caller or fails; kept when a newer request supersedes
   * it, because the newer one owns it. Without one, preferences target what is applied. */
  let target: ThemeManifestV1 | undefined;
  let seq = 0;
  let pending: AbortController | undefined;
  let disposed = false;
  let prefs = { user: options.preferences, system: options.system ?? UNKNOWN_SYSTEM, script: options.script ?? 'latn' };

  const alive = () => { if (disposed) throw new ThemeError('ARTIFACT_UNAVAILABLE', 'theme.engine.disposed'); };
  const report = (e: unknown) => { if (e instanceof ThemeError) options.onError?.(e); };
  const urlOf = (m: ThemeManifestV1, key: string) => new URL(m.artifacts[key]!.path, new URL(String(options.artifactBase(m)), scope.ownerDocument.baseURI));

  const writeAttributes = (el: HTMLElement, c: ThemeContext | undefined) => {
    if (!c) { for (const a of Object.values(ATTR)) el.removeAttribute(a); return; }
    el.setAttribute(ATTR.theme, c.tenantId);
    for (const a of AXES) el.setAttribute(ATTR[a], String(c[a]));
  };

  /** Fetches what `context` needs, then commits atomically unless superseded. */
  async function apply(manifest: ThemeManifestV1, context: ThemeContext, outer?: AbortSignal): Promise<void> {
    alive();
    assertContext(context, manifest);
    pending?.abort();
    const ctrl = new AbortController();
    pending = ctrl;
    const mine = ++seq;
    target = manifest;
    const abortError = () => new DOMException('superseded', 'AbortError');
    const keys = artifactKeys(context);
    const held: Applied['held'] = [];
    try {
      const got = await Promise.all(keys.map(async (k) => {
        const sha = manifest.artifacts[k]!.sha256;
        const url = urlOf(manifest, k);
        const hold = acquire(url, sha, doFetch);
        const entry = { ...hold, sheet: undefined as unknown as CSSStyleSheet };
        held.push(entry);
        entry.sheet = await hold.entry.promise;
        return entry;
      }));
      if (mine !== seq || ctrl.signal.aborted || outer?.aborted || disposed) throw abortError();
      // Commit: one adoption assignment and the attribute writes in the same task.
      const previous = applied;
      adopt(root, got.map((g) => g.sheet), previous?.held.map((h) => h.sheet) ?? []);
      for (const h of previous?.held ?? []) release(h);
      applied = { manifest, context, held: got };
      writeAttributes(scope, context);
      for (const m of mirrors) writeAttributes(m, context);
      lastValid.set(manifest.tenantId, manifest);
      if (pending === ctrl) pending = undefined;
      if (mine === seq) target = undefined;
      for (const l of listeners) l(context);
    } catch (e) {
      for (const h of held) release(h);
      // Still the newest request: it was cancelled by its caller or failed, so it is no longer anyone's target.
      if (mine === seq) target = undefined;
      throw e;
    }
  }

  const engine: ThemeEngine = {
    get manifest() { return applied?.manifest; },
    async load(manifest, signal) {
      alive();
      assertManifest(manifest);
      if (!options.authorize(manifest.tenantId)) throw new ThemeError('INVALID_SPEC', 'theme.tenant.unauthorized', manifest.tenantId);
      const ctx = effectiveContext(manifest, prefs.user, prefs.system, prefs.script);
      try {
        await apply(manifest, ctx, signal);
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') throw e;
        report(e);
        // Keep the last valid revision of this tenant; otherwise the GI safe bundle. Never another tenant's CSS.
        const keep = lastValid.get(manifest.tenantId);
        const safe = keep && keep !== manifest ? keep : options.fallback;
        if (applied?.manifest.tenantId === manifest.tenantId) throw e;
        if (safe && safe !== manifest) {
          try { await apply(safe, effectiveContext(safe, prefs.user, prefs.system, prefs.script), signal); } catch (f) { report(f); }
        } else if (applied) {
          // Nothing safe to show for this tenant: remove the previous tenant's theme from the scope.
          adopt(root, [], applied.held.map((h) => h.sheet));
          for (const h of applied.held) release(h);
          applied = undefined;
          writeAttributes(scope, undefined);
          for (const m of mirrors) writeAttributes(m, undefined);
        }
        throw e;
      }
    },
    async setContext(context) {
      alive();
      // A context for the tenant being loaded targets that manifest (the newer request wins over the pending load).
      const m = target && context.tenantId === target.tenantId ? target : applied?.manifest;
      if (!m) throw new ThemeError('ARTIFACT_UNAVAILABLE', 'theme.engine.not-loaded');
      try { await apply(m, { ...context }); } catch (e) { if (!(e instanceof DOMException)) report(e); throw e; }
    },
    getContext: () => (applied ? { ...applied.context } : undefined),
    subscribe(listener) { alive(); listeners.add(listener); return () => { listeners.delete(listener); }; },
    async setPreferences(user, system, script) {
      prefs = { user, system: system ?? prefs.system, script: script ?? prefs.script };
      const m = target ?? applied?.manifest;
      if (m) await engine.setContext(effectiveContext(m, prefs.user, prefs.system, prefs.script));
    },
    mirror(element) {
      alive();
      mirrors.add(element);
      writeAttributes(element, applied?.context);
      return () => { if (mirrors.delete(element)) writeAttributes(element, undefined); };
    },
    async preload() {
      alive();
      const m = applied?.manifest;
      if (!m) return;
      const keys = Object.keys(m.artifacts).filter((k) => k.startsWith('color/'));
      await Promise.all(keys.map(async (k) => { const hold = acquire(urlOf(m, k), m.artifacts[k]!.sha256, doFetch); try { await hold.entry.promise; } finally { release(hold); } }));
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      pending?.abort();
      seq++;
      if (applied) { adopt(root, [], applied.held.map((h) => h.sheet)); for (const h of applied.held) release(h); }
      writeAttributes(scope, undefined);
      for (const m of mirrors) writeAttributes(m, undefined);
      mirrors.clear();
      listeners.clear();
      applied = undefined;
    },
  };
  return engine;
}
