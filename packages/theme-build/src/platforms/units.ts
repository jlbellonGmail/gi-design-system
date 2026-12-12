// Unit mapping for native adapters (DTCG §8.2.1). px is the idealized viewport pixel: 1px = 1dp (Android) = 1pt (iOS).
// rem has no native equivalent: GI uses the declared lossy conversion 1rem = 16 (the default root font size).
// Font sizes and letter spacing become sp on Android so they scale with the user's text preference.
import type { JsonValue } from '@gi/dtcg';

export const REM_BASE = 16;

export interface Dimension { value: number; unit: 'px' | 'rem' }

/** Converts a DTCG dimension to density-independent units (dp or pt). */
export function toPoints(d: JsonValue): number {
  const { value, unit } = d as unknown as Dimension;
  return unit === 'rem' ? value * REM_BASE : value;
}

/** Converts a DTCG duration to milliseconds. */
export function toMillis(d: JsonValue): number {
  const { value, unit } = d as unknown as { value: number; unit: 'ms' | 's' };
  return unit === 's' ? value * 1000 : value;
}

/** True when a dimension token expresses a text size (scaled with the user's font preference). */
export const isTextSize = (path: readonly string[]): boolean => path.includes('font-size') || path.includes('tracking');
