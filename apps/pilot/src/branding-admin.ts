// Branding admin demo: draft → preview (scoped, not published) → publish → rollback, against the dev API.
// Backend "pglite": simulated session (fictitious tenant and role picked here). Backend "supabase": real sign-in
// against Supabase Auth (local stack or gi-dev); the tenant and role come from the user's memberships, never from this page.
import { createThemeEngine, loadAsset, type ThemeManifestV1 } from '@gi/theme-engine';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const api = async (path: string, body?: unknown, raw?: { bytes: ArrayBuffer; type: string }) => {
  const res = await fetch(path, {
    method: body === undefined && !raw ? 'GET' : 'POST', credentials: 'same-origin',
    headers: { 'content-type': raw ? raw.type : 'application/json' },
    body: raw ? raw.bytes : body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw Object.assign(new Error(json.message ?? json.error), json, { status: res.status });
  return json;
};
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

let tokenVersion = '0.1.0';
let tenantId = 'fixture-teal';
let draftId: string | undefined;
let active: number | null = null;
let logoAssetId: string | undefined;
let logoUrl: string | undefined;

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

function resetDraft() {
  draftId = undefined;
  logoAssetId = undefined;
  $<HTMLInputElement>('logo').value = '';
  $('logo-draft').hidden = true;
  $<HTMLButtonElement>('publish').disabled = true;
}

/** pglite backend: the simulated session cookie. */
async function startSimulatedSession() {
  tenantId = $<HTMLSelectElement>('session-tenant').value;
  const s = await api('/api/branding/session', { tenantId, role: $<HTMLSelectElement>('session-role').value });
  tokenVersion = s.tokenVersion;
  resetDraft();
  $('result').textContent = `Sesión simulada: ${tenantId} (${s.role}).`;
  await refresh();
}

/** supabase backend: whatever the verified session says. */
async function showSupabaseSession() {
  let s;
  try { s = await api('/api/branding/session'); } catch (e) {
    if ((e as { status?: number }).status !== 401) throw e;
    $('login-form').hidden = false; $('account-form').hidden = true;
    $('result').textContent = 'Ingresá con un usuario ficticio de prueba.';
    $('history').innerHTML = '';
    return;
  }
  $('login-form').hidden = true; $('account-form').hidden = false;
  tokenVersion = s.tokenVersion;
  const sel = $<HTMLSelectElement>('account-tenant');
  // GI core memberships carry the tenant's display name; the local variant only has the id.
  sel.innerHTML = s.memberships.map((m: { tenantId: string; role: string; name?: string }) => `<option value="${esc(m.tenantId)}">${esc(m.name ?? m.tenantId)} — ${m.role === 'branding-admin' ? 'administrador de marca' : 'lector'}</option>`).join('');
  if (!s.tenantId) { $('result').textContent = `${s.email}: sin membresía en ningún tenant.`; return; }
  tenantId = s.tenantId;
  sel.value = tenantId;
  resetDraft();
  $('result').textContent = `Sesión Supabase: ${s.email} en ${tenantId} (${s.roles.includes('branding-admin') ? 'administrador de marca' : 'lector'}).`;
  await refresh();
}

function showLogo(target: HTMLElement, url: string | undefined, alt: string) {
  if (!url) { target.hidden = true; return; }
  const img = new Image();
  img.src = url; img.alt = alt;
  target.replaceChildren(img);
  target.hidden = false;
}

async function refresh() {
  let h;
  try { h = await api('/api/branding/history'); } catch (e) { $('history').innerHTML = `<li>${esc((e as Error).message)}</li>`; return; }
  active = h.pointer?.activeRevision ?? null;
  $('history').innerHTML = h.revisions.length
    ? h.revisions.map((r: { revision: number; createdBy: string }) => `<li>Revisión ${r.revision}${r.revision === active ? ' — activa' : ` <button class="gi-button gi-button--secondary" type="button" data-rollback="${r.revision}">Volver a esta revisión</button>`}</li>`).join('')
    : '<li>Sin revisiones publicadas.</li>';
  if (logoUrl) URL.revokeObjectURL(logoUrl);
  logoUrl = undefined;
  if (active !== null) {
    const m: ThemeManifestV1 = await api(`/api/themes/${tenantId}/active`);
    await live.load(m);
    $('live-label').textContent = `Revisión ${m.brandRevision} de ${tenantId}`;
    // The logo, verified against the manifest's hash before it is shown.
    const logo = await loadAsset(m, 'logo/light', `/api/themes/${m.tenantId}/r${m.brandRevision}/`);
    logoUrl = logo?.url;
    showLogo($('live-logo'), logoUrl, logo?.alt ?? '');
  } else {
    $('live-logo').hidden = true;
    $('live-label').textContent = 'Sin revisión publicada.';
  }
}

$('session-tenant').addEventListener('change', () => void startSimulatedSession());
$('session-role').addEventListener('change', () => void startSimulatedSession());
$('account-tenant').addEventListener('change', () => { document.cookie = `gi_sb_tenant=${encodeURIComponent($<HTMLSelectElement>('account-tenant').value)}; Path=/; SameSite=Strict`; void showSupabaseSession(); });
$('login-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  try {
    await api('/api/branding/login', { email: $<HTMLInputElement>('login-email').value, password: $<HTMLInputElement>('login-password').value });
    $<HTMLInputElement>('login-password').value = '';
    await showSupabaseSession();
  } catch { $('result').textContent = 'No se pudo ingresar: correo o contraseña incorrectos.'; }
});
$('logout').addEventListener('click', async () => {
  // A failed logout leaves the session (and its cookie) in place: say so instead of looking signed out.
  try { await api('/api/branding/logout', {}); } catch { $('result').textContent = 'No se pudo cerrar la sesión en Auth: sigue abierta. Volvé a intentarlo.'; return; }
  await showSupabaseSession();
});
$('history').addEventListener('click', async (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-rollback]');
  if (!b || active === null) return;
  try { await api('/api/branding/rollback', { toRevision: Number(b.dataset.rollback), expectedActive: active }); $('result').textContent = `Activa: revisión ${b.dataset.rollback}.`; } catch (e) { $('result').textContent = `No se pudo volver: ${(e as Error).message}`; }
  await refresh();
});

$('logo').addEventListener('change', async () => {
  const file = $<HTMLInputElement>('logo').files?.[0];
  logoAssetId = undefined;
  $('logo-draft').hidden = true;
  if (!file) return;
  try {
    const r = await api('/api/branding/assets', undefined, { bytes: await file.arrayBuffer(), type: file.type || 'application/octet-stream' });
    logoAssetId = r.assetId;
    showLogo($('logo-draft'), `/api/branding/assets/${r.assetId}`, 'Logo cargado (borrador)');
    $('result').textContent = 'Logo cargado. Se usará en el próximo borrador.';
  } catch (e) {
    $<HTMLInputElement>('logo').value = '';
    $('result').textContent = `Logo rechazado: ${(e as { details?: { reason?: string } }).details?.reason ?? (e as Error).message}`;
  }
});

$('spec').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const on = $<HTMLSelectElement>('on-primary').value;
  const spec = {
    schemaVersion: 1, tenantId, revision: 1, baseTokenVersion: tokenVersion,
    brand: { seedSrgb: $<HTMLInputElement>('seed').value.trim(), radiusPreset: $<HTMLSelectElement>('radius').value, fontPreset: 'gi', ...(logoAssetId ? { logoLightAssetId: logoAssetId } : {}), ...(on ? { primaryOn: { light: { tone: on.split(':')[0], foreground: on.split(':')[1] } } } : {}) },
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

// Which backend: the session endpoint says so (its 401 carries it too).
const probe = await fetch('/api/branding/session', { credentials: 'same-origin' });
const backend = ((await probe.json()) as { backend?: string }).backend;
if (backend === 'supabase') {
  $('backend-notice').textContent = 'Backend: Supabase (Auth, Postgres con RLS por membresía y Storage), local o gi-dev según cómo se inició el servidor. Usuarios y tenants ficticios.';
  await showSupabaseSession();
} else {
  $('backend-notice').textContent = 'Backend de desarrollo: Postgres en proceso (PGlite) con RLS y sesión SIMULADA (sin autenticación real). Para Auth real: npm run demo:supabase.';
  $('session-form').hidden = false;
  await startSimulatedSession();
}
(window as unknown as { giAdmin: unknown }).giAdmin = { ready: true };
