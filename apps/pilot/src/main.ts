// Pilot consumer: uses only the installed @gi/* packages. All business data is fictitious.
import { createThemeEngine, readPreferences, readSystem, scriptForLocale, watchSystem, writePreferences, type ThemeEngine, type ThemeManifestV1, type UserPreferences } from '@gi/theme-engine';
import { bindField, formatAmount, openDialog, parseAmount } from '@gi/components';
import { Check, CircleCheck, CircleExclamationPoint, CircleQuestionMark, Clock, TriangleExclamationPoint, X } from 'lucide-static';

const ICONS: Record<string, string> = { check: Check, 'circle-alert': CircleExclamationPoint, 'circle-check': CircleCheck, 'circle-help': CircleQuestionMark, clock: Clock, 'triangle-alert': TriangleExclamationPoint, x: X };
const icon = (name: string) => ICONS[name]!.replace('<svg', '<svg aria-hidden="true" focusable="false"');
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const USER = 'demo-user';
const NAMES: Record<string, string> = { gi: 'GI (paleta provisional)', 'fixture-teal': 'Fixture Teal (ficticia)', 'fixture-sun': 'Fixture Sun (ficticia)' };
const SAMPLES: Record<string, string> = {
  'es-AR': 'Texto de lectura en Geist: el cobro se registra en pesos y se informa su equivalente en dólares.',
  en: 'Reading text in Geist: the payment is recorded in pesos and reported with its dollar equivalent.',
  ar: 'نص تجريبي: يتم تسجيل الدفعة بالبيزو مع ما يعادلها بالدولار.',
  he: 'טקסט לדוגמה: התשלום נרשם בפסו ומדווח גם בדולרים.',
  ja: 'サンプルテキスト：入金はペソで記録され、ドル換算額も表示されます。',
};
const MOVEMENTS = [
  { client: 'Cliente Ficticio Uno S.A.', status: 'ok', ars: 1250000.5, usd: 1180.25 },
  { client: 'Comercio de Prueba SRL', status: 'pending', ars: 98765.43, usd: 93.2 },
  { client: 'Distribuidora Ejemplo', status: 'late', ars: 456789, usd: 431 },
  { client: 'Servicios Demo', status: 'ok', ars: 15000, usd: 14.15 },
] as const;
const STATUS = { ok: ['success', 'circle-check', 'Acreditado'], pending: ['warning', 'clock', 'Pendiente'], late: ['danger', 'triangle-alert', 'Vencido'] } as const;

const fill = (root: ParentNode = document) => { for (const el of root.querySelectorAll<HTMLElement>('[data-gi-icon]')) el.outerHTML = icon(el.dataset.giIcon!); };

async function main() {
  fill();
  const index: Record<string, { manifest: string; status: string }> = await (await fetch('/pilot/themes/index.json')).json();
  const manifests: Record<string, ThemeManifestV1> = {};
  await Promise.all(Object.entries(index).map(async ([t, e]) => { manifests[t] = await (await fetch(`/pilot/themes/${e.manifest.replace(/^themes\//, '')}`)).json(); }));
  const base = (m: ThemeManifestV1) => `/pilot/themes/${m.tenantId}/r${m.brandRevision}/`;
  const scope = $('app');
  const url = new URL(location.href);
  let tenant = url.searchParams.get('tenant') ?? localStorage.getItem('gi-pilot-tenant') ?? 'gi';
  if (!manifests[tenant]) tenant = 'gi';
  let locale = url.searchParams.get('locale') ?? 'es-AR';
  const prefs = (): UserPreferences => readPreferences(localStorage, tenant, USER) ?? { v: 1, scheme: 'system', contrast: 'system', motion: 'system' };

  const engine: ThemeEngine = createThemeEngine({
    scope, authorize: (t) => t in manifests, artifactBase: base, fallback: manifests.gi,
    preferences: prefs(), system: readSystem(window), script: scriptForLocale(locale, manifests[tenant]!.contexts.script),
    onError: (e) => { $('status').textContent = `No se pudo aplicar el tema (${e.code}).`; },
  });
  let stopWatch = watchSystem(window, prefs(), (s) => void engine.setPreferences(prefs(), s));

  const controls = { scheme: $<HTMLSelectElement>('scheme'), contrast: $<HTMLSelectElement>('contrast'), density: $<HTMLSelectElement>('density'), motion: $<HTMLSelectElement>('motion'), locale: $<HTMLSelectElement>('locale'), tenant: $<HTMLSelectElement>('tenant') };
  controls.tenant.innerHTML = Object.keys(manifests).map((t) => `<option value="${t}">${NAMES[t] ?? t}</option>`).join('');
  const sync = () => {
    const p = prefs();
    controls.tenant.value = tenant; controls.locale.value = locale;
    controls.scheme.value = p.scheme ?? 'system'; controls.contrast.value = p.contrast ?? 'system'; controls.motion.value = p.motion ?? 'system';
    controls.density.value = p.density ?? manifests[tenant]!.defaults.density;
    const m = manifests[tenant]!;
    $('brand-name').textContent = `Piloto — ${NAMES[tenant] ?? tenant}`;
    const notice = $('notice');
    notice.hidden = m.status !== 'provisional' && m.status !== 'fixture';
    notice.textContent = m.status === 'provisional' ? 'Paleta GI PROVISIONAL: no es la identidad aprobada (tabla Crimson pendiente).' : 'Marca ficticia para pruebas; no representa a ninguna organización.';
    const dir = locale === 'ar' || locale === 'he' ? 'rtl' : 'ltr';
    scope.setAttribute('lang', locale); scope.setAttribute('dir', dir);
    $('script-sample').textContent = SAMPLES[locale] ?? SAMPLES['es-AR']!;
    $('script-sample').setAttribute('lang', locale);
  };
  const apply = async () => {
    sync();
    await engine.setPreferences(prefs(), readSystem(window), scriptForLocale(locale, manifests[tenant]!.contexts.script));
  };

  controls.tenant.addEventListener('change', async () => {
    tenant = controls.tenant.value;
    localStorage.setItem('gi-pilot-tenant', tenant);
    stopWatch(); stopWatch = watchSystem(window, prefs(), (s) => void engine.setPreferences(prefs(), s));
    sync();
    await engine.setPreferences(prefs(), readSystem(window), scriptForLocale(locale, manifests[tenant]!.contexts.script)).catch(() => undefined);
    await engine.load(manifests[tenant]!).catch(() => undefined);
    $('status').textContent = `Marca aplicada: ${NAMES[tenant] ?? tenant}.`;
  });
  for (const k of ['scheme', 'contrast', 'density', 'motion'] as const) {
    controls[k].addEventListener('change', async () => {
      writePreferences(localStorage, tenant, USER, { ...prefs(), [k]: controls[k].value } as UserPreferences);
      stopWatch(); stopWatch = watchSystem(window, prefs(), (s) => void engine.setPreferences(prefs(), s));
      await apply();
    });
  }
  controls.locale.addEventListener('change', async () => { locale = controls.locale.value; await apply(); });

  sync();
  await engine.load(manifests[tenant]!);

  // Two brands at once: independent scopes and engines.
  for (const [id, t] of [['compare-a', 'gi'], ['compare-b', 'fixture-teal']] as const) {
    const el = $(id);
    el.querySelector('.app__preview-name')!.textContent = NAMES[t]!;
    await createThemeEngine({ scope: el, authorize: (x) => x === t, artifactBase: base }).load(manifests[t]!);
  }

  // Table: ARS/USD formatted by Intl (es-AR); status by text + icon, not color alone.
  const tbody = $('movements').querySelector('tbody')!;
  tbody.innerHTML = MOVEMENTS.map((m) => {
    const [tone, ic, label] = STATUS[m.status];
    return `<tr><th scope="row">${m.client}</th><td><span class="gi-badge gi-badge--${tone}">${icon(ic)}${label}</span></td><td class="gi-num">${formatAmount(m.ars, 'ARS')}</td><td class="gi-num">${formatAmount(m.usd, 'USD')}</td></tr>`;
  }).join('');
  $('total-ars').textContent = formatAmount(MOVEMENTS.reduce((s, m) => s + m.ars, 0), 'ARS');
  $('total-usd').textContent = formatAmount(MOVEMENTS.reduce((s, m) => s + m.usd, 0), 'USD');

  // Form + dialog.
  const amount = $<HTMLInputElement>('amount');
  const field = bindField(amount, $('amount-error'), (v) => (!v.trim() ? 'Ingresá un importe.' : parseAmount(v) === undefined ? 'El importe no es válido. Ejemplo: 1.234,56' : undefined));
  $<HTMLFormElement>('payment').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (!field.validate()) { amount.focus(); return; }
    const value = parseAmount(amount.value)!;
    $('confirm-body').textContent = `Se registrará un cobro de ${formatAmount(value, 'ARS')}${$<HTMLInputElement>('reference').value ? ` con referencia ${$<HTMLInputElement>('reference').value}` : ''}.`;
    const result = await openDialog($<HTMLDialogElement>('confirm'), $('submit'));
    $('status').textContent = result === 'confirm' ? 'Cobro registrado (simulado).' : 'Operación cancelada.';
  });
  $('help').addEventListener('click', () => { $('status').textContent = 'El importe se informa en pesos; la tabla muestra el equivalente en dólares.'; });
  (window as unknown as { giPilot: unknown }).giPilot = { engine, ready: true };
}

void main();
