// Output names. Token paths are unique within a resolved document (DTCG §6.10.3), so every name derives from
// the full path. Collisions after transformation (CSS, Kotlin, Swift, case-insensitive) block the build.

const words = (path: readonly string[]): string[] => path.filter((s) => s !== '$root').flatMap((s) => s.split('-')).filter(Boolean);

/** CSS custom property: sys.color.text.primary → --gi-sys-color-text-primary. */
export const cssName = (path: readonly string[], prefix = '--gi-'): string => `${prefix}${words(path).join('-')}`;

/** Kotlin/Swift identifier: sys.color.text.primary → sysColorTextPrimary; numeric segments stay as digits. */
export const codeName = (path: readonly string[]): string =>
  words(path).map((w, i) => (i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1))).join('');

export interface Collision { name: string; ids: string[]; target: string }

/** Finds names that collide exactly or differ only in case (DTCG §5.1 warns about case-only duplicates). */
export function findCollisions(entries: Iterable<{ id: string; name: string }>, target: string): Collision[] {
  const seen = new Map<string, Set<string>>();
  for (const { id, name } of entries) {
    const k = name.toLowerCase();
    if (!seen.has(k)) seen.set(k, new Set());
    seen.get(k)!.add(id);
  }
  return [...seen].filter(([, ids]) => ids.size > 1).map(([name, ids]) => ({ name, ids: [...ids].sort(), target }));
}
