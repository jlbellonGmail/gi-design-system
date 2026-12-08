// Branding admin demo: draft → preview (scoped, not published) → publish → rollback, against the dev API.
import { createThemeEngine, type ThemeManifestV1 } from '@gi/theme-engine';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const api = async (path: string, body?: unknown) => {
  const res = await fetch(path, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), credentials: 'same-origin' });
  const json = await res.json();
  if (!res.ok) throw Object.assign(new Error(json.message ?? json.error), json, { status: res.status });
  return json;
};
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

let tokenVersion = '0.1.0';
let tenantId = 'fixture-teal';
let draftId: string | undefined;
let active: number | null = null;

// The page itself uses the GI bundle (static artifacts); previews and the live revision use their own scopes.
const index = await (await fetch('/pilot/themes/index.json')).json();
const giManifest: ThemeManifestV1 = await (await fetch(`/pilot/themes/${index.gi.manifest.replace(/^themes\//, '')}`)).json();
await createThemeEngine({ scope: $('admin'), authorize: (t) => t === 'gi', artifactBase: (m) => `/pilot/themes/${m.tenantId}/r${m.brandRevision}/` }).load(giManifest);

let previewFiles: Record<string, string> = {};
const preview = createThemeEngine({
  scope: $('preview'), authorize: (t) => t === tenantId, artifactBase: () => '/preview-memory/',
  // Preview artifacts are served from memory: nothing is published or cached by URL.
  fetch: async (input) => { const name = String(input instanceof Request ? input.url : input).split('/').pop()!; return name in previewFiles ? new Response(previewFiles[name], { headers: { 'content-type': 'text/css' } }) : new Response('', { status: 404 }); },
});
const live = createThemeEngine({ scope: $('live'), authorize: (t) => t === tenantId, artifactBase: (m) => `/api/themes/${m.tenantId}/r${m.brandRevision}/` });

const requested = new URL(location.href).searchParams.get('tenant');
if (requested && /^fixture-[a-z0-9-]{1,48}$/.test(requested)) {
  const sel = $<HTMLSelectElement>('session-tenant');
  if (![...sel.options].some((o) => o.value === requested)) sel.add(new Option(requested, requested));
  sel.value = requested;
}

async function startSession() {
  tenantId = $<HTMLSelectElement>('session-tenant').value;
  const s = await api('/api/branding/session', { tenantId, role: $<HTMLSelectElement>('session-role').value });
  tokenVersion = s.tokenVersion;
  draftId = undefined;
  $<HTMLButtonElement>('publish').disabled = true;
  $('result').textContent = `Sesión simulada: ${tenantId} (${s.role}).`;
  await refresh();
}

async function refresh() {
  let h;
  try { h = await api('/api/branding/history'); } catch (e) { $('history').innerHTML = `<li>${esc((e as Error).message)}</li>`; return; }
  active = h.pointer?.activeRevision ?? null;
  $('history').innerHTML = h.revisions.length
    ? h.revisions.map((r: { revision: number; createdBy: string }) => `<li>Revisión ${r.revision}${r.revision === active ? ' — activa' : ` <button class="gi-button gi-button--secondary" type="button" data-rollback="${r.revision}">Volver a esta revisión</button>`}</li>`).join('')
    : '<li>Sin revisiones publicadas.</li>';
  if (active !== null) {
    const m: ThemeManifestV1 = await api(`/api/themes/${tenantId}/active`);
    await live.load(m);
    $('live-label').textContent = `Revisión ${m.brandRevision} de ${tenantId}`;
  }
}

$('session-tenant').addEventListener('change', () => void startSession());
$('session-role').addEventListener('change', () => void startSession());
$('history').addEventListener('click', async (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-rollback]');
  if (!b || active === null) return;
  try { await api('/api/branding/rollback', { toRevision: Number(b.dataset.rollback), expectedActive: active }); $('result').textContent = `Activa: revisión ${b.dataset.rollback}.`; } catch (e) { $('result').textContent = `No se pudo volver: ${(e as Error).message}`; }
  await refresh();
});

$('spec').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const on = $<HTMLSelectElement>('on-primary').value;
  const spec = {
    schemaVersion: 1, tenantId, revision: 1, baseTokenVersion: tokenVersion,
    brand: { seedSrgb: $<HTMLInputElement>('seed').value.trim(), radiusPreset: $<HTMLSelectElement>('radius').value, fontPreset: 'gi', ...(on ? { primaryOn: { light: { tone: on.split(':')[0], foreground: on.split(':')[1] } } } : {}) },
    defaults: { scheme: 'light', contrast: 'standard', density: 'comfortable' },
  };
  try {
    draftId = (await api('/api/branding/drafts', { spec })).draftId;
    const p = await api(`/api/branding/drafts/${draftId}/preview`, {});
    if (p.ok) {
      previewFiles = p.files;
      await preview.load(p.manifest);
      $('result').innerHTML = `<p>Vista previa válida: ${p.contrast.length} pares de contraste en PASS.</p>`;
    } else {
      $('result').innerHTML = `<div class="admin__errors"><p>No se puede publicar:</p><ul>${p.errors.slice(0, 8).map((e: { code: string; path?: string; detail?: string }) => `<li>${esc(e.code)} ${esc(e.path ?? '')} ${esc(e.detail ?? '')}</li>`).join('')}</ul></div>`;
    }
    $<HTMLButtonElement>('publish').disabled = !p.ok;
  } catch (e) {
    $('result').textContent = `Error: ${(e as Error).message}`;
    $<HTMLButtonElement>('publish').disabled = true;
  }
});

$('publish').addEventListener('click', async () => {
  if (!draftId) return;
  try {
    const r = await api(`/api/branding/drafts/${draftId}/publish`, { expectedActive: active });
    $('result').textContent = `Publicada la revisión ${r.revision}.`;
  } catch (e) { $('result').textContent = `No se publicó: ${(e as Error).message}`; }
  $<HTMLButtonElement>('publish').disabled = true;
  await refresh();
});

await startSession();
(window as unknown as { giAdmin: unknown }).giAdmin = { ready: true };
