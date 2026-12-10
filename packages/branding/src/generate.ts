// ThemeSpecV1 → brand-ref layer document (DTCG). The seed generator is versioned (gi-seed-v1) and only proposes a
// palette: accessibility is decided by the compiler's contrast gate, never assumed (DESIGN-03 §9).
import Color from 'colorjs.io';
import { toHex, type JsonObject } from '@gi/dtcg';

export const TONES = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'] as const;
export type Tone = (typeof TONES)[number];
export const SEED_GENERATOR = 'gi-seed-v1';

export interface ThemeSpecV1 {
  schemaVersion: 1;
  tenantId: string;
  revision: number;
  baseTokenVersion: string;
  brand: {
    displayName?: string;
    seedSrgb?: string;
    palette?: Record<Tone, string>;
    primaryOn?: Partial<Record<'light' | 'dark', { tone: Tone; foreground: 'light' | 'dark' }>>;
    radiusPreset: 'subtle' | 'rounded';
    fontPreset: 'gi';
    logoLightAssetId?: string;
    logoDarkAssetId?: string;
  };
  defaults: { scheme: 'light' | 'dark'; contrast: 'standard' | 'high'; density: 'comfortable' | 'compact' };
}

// OKLCH lightness per tone and chroma share of the seed's chroma (lower at the extremes).
const L: Record<Tone, number> = { 50: 0.975, 100: 0.945, 200: 0.89, 300: 0.81, 400: 0.72, 500: 0.635, 600: 0.555, 700: 0.48, 800: 0.405, 900: 0.335, 950: 0.255 };
const C: Record<Tone, number> = { 50: 0.12, 100: 0.22, 200: 0.42, 300: 0.66, 400: 0.86, 500: 1, 600: 1, 700: 0.92, 800: 0.8, 900: 0.66, 950: 0.5 };

/** Deterministic 11-tone palette from an sRGB seed (hue kept, lightness fixed per tone, gamut mapped to sRGB). */
export function paletteFromSeed(seed: string): Record<Tone, string> {
  const [, c, h] = new Color(seed).to('oklch').coords.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)) as [number, number, number];
  const out = {} as Record<Tone, string>;
  for (const t of TONES) out[t] = toHex({ colorSpace: 'oklch', components: [L[t], Math.round(c * C[t] * 1e5) / 1e5, Math.round(h * 1e3) / 1e3 % 360] });
  return out;
}

const hexValue = (h: string) => {
  const n = parseInt(h.slice(1), 16);
  return { colorSpace: 'srgb', components: [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round((v / 255) * 1e6) / 1e6), hex: h.toLowerCase() };
};
const ref = (p: string) => ({ $value: `{${p}}` });

function role(scheme: 'light' | 'dark', tone: Tone, fg: 'light' | 'dark') {
  const i = TONES.indexOf(tone);
  const at = (d: number) => `ref.color.brand.${TONES[Math.min(TONES.length - 1, Math.max(0, i + d))]}`;
  // The border delimits the control against its surface (WCAG 1.4.11, 3:1). A fill that already contrasts with the
  // surface (dark fill in light, light fill in dark) is its own border; otherwise a tone on the surface's far side.
  const contrasting = (scheme === 'light') === (fg === 'light');
  const border = ref(contrasting ? at(0) : scheme === 'light' ? 'ref.color.brand.700' : 'ref.color.brand.400');
  // Light text sits on darker tones: hover/pressed go darker. Dark text: hover lighter, pressed darker.
  return fg === 'light'
    ? { background: ref(at(0)), 'background-hover': ref(at(1)), 'background-pressed': ref(at(2)), foreground: ref('ref.color.neutral.0'), border }
    : { background: ref(at(0)), 'background-hover': ref(at(-1)), 'background-pressed': ref(at(1)), foreground: ref('ref.color.neutral.950'), border };
}

/** The brand-ref document a spec compiles from. */
export function brandDocument(spec: ThemeSpecV1): JsonObject {
  const palette = spec.brand.palette ?? paletteFromSeed(spec.brand.seedSrgb!);
  const roles: JsonObject = {};
  for (const scheme of ['light', 'dark'] as const) {
    const r = spec.brand.primaryOn?.[scheme];
    if (r) roles[scheme] = { 'action-primary': role(scheme, r.tone, r.foreground) } as JsonObject;
  }
  const rounded = spec.brand.radiusPreset === 'rounded';
  return {
    $extensions: { 'org.gi.design': { layer: 'brand-ref', brand: spec.tenantId, status: 'tenant', ...(spec.brand.palette ? { source: 'palette' } : { source: SEED_GENERATOR, seed: spec.brand.seedSrgb!.toLowerCase() }) } },
    ref: {
      color: {
        brand: { $type: 'color', ...Object.fromEntries(TONES.map((t) => [t, { $value: hexValue(palette[t]) }])) },
        ...(Object.keys(roles).length ? { role: { $type: 'color', ...roles } } : {}),
      },
      shape: { brand: { $type: 'dimension', control: ref(rounded ? 'ref.radius.lg' : 'ref.radius.sm'), container: ref(rounded ? 'ref.radius.xl' : 'ref.radius.md') } },
    },
  } as JsonObject;
}
