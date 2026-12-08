import { processTokens } from '../src/format.ts';
import type { JsonValue } from '../src/pointer.ts';

export const srgb = (r: number, g: number, b: number, extra: Record<string, unknown> = {}) => ({ colorSpace: 'srgb', components: [r, g, b], ...extra });
export const px = (value: number) => ({ value, unit: 'px' });

/** Error codes produced for a document (warnings excluded). */
export const errors = (doc: JsonValue | string): string[] => processTokens(doc).diagnostics.filter((d) => d.severity === 'error').map((d) => d.code);
export const warnings = (doc: JsonValue | string): string[] => processTokens(doc).diagnostics.filter((d) => d.severity === 'warning').map((d) => d.code);
export const valueOf = (doc: JsonValue, id: string) => {
  const r = processTokens(doc);
  if (!r.ok) throw new Error(JSON.stringify(r.diagnostics));
  return r.tokens.get(id)!;
};
