// JSON Pointer (RFC 6901) in its URI fragment form "#/a/b", as used by DTCG $ref.

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

const ARRAY_INDEX = /^(0|[1-9][0-9]*)$/;

/**
 * Parses a same-document pointer. Returns the unescaped segments, or null when the syntax is invalid:
 * missing "#/", an empty pointer, empty segments ("//" or a trailing "/"), or a "~" not followed by 0 or 1.
 */
export function parsePointer(ref: string): string[] | null {
  if (typeof ref !== 'string' || !ref.startsWith('#/') || ref.length === 2) return null;
  const raw = ref.slice(2).split('/');
  const out: string[] = [];
  for (const seg of raw) {
    if (seg === '' || /~(?![01])/.test(seg)) return null;
    out.push(seg.replace(/~1/g, '/').replace(/~0/g, '~'));
  }
  return out;
}

export const formatPointer = (segments: readonly string[]): string =>
  `#/${segments.map((s) => s.replace(/~/g, '~0').replace(/\//g, '~1')).join('/')}`;

/** Evaluates a pointer. Array segments must be canonical, in-range indices. */
export function evaluatePointer(root: JsonValue, segments: readonly string[]): { found: true; value: JsonValue } | { found: false } {
  let cur: JsonValue = root;
  for (const seg of segments) {
    if (Array.isArray(cur)) {
      if (!ARRAY_INDEX.test(seg) || Number(seg) >= cur.length) return { found: false };
      cur = cur[Number(seg)];
    } else if (isObject(cur)) {
      if (!Object.hasOwn(cur, seg)) return { found: false };
      cur = cur[seg];
    } else return { found: false };
  }
  return { found: true, value: cur };
}

/** A reference object: an object whose "$ref" is a string. */
export const isRefObject = (v: unknown): v is JsonObject & { $ref: string } => isObject(v) && typeof v.$ref === 'string';
