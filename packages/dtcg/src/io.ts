// File-format details shared by Format §4 and Resolver §3: media types, extensions, deterministic output.
import type { JsonValue } from './pointer.ts';

/** Media types a tool opening design token files must accept (Format §4.1). */
export const TOKEN_MEDIA_TYPES = ['application/design-tokens+json', 'application/json'] as const;
/** Preferred media type when serving design token files. */
export const TOKEN_MEDIA_TYPE = 'application/design-tokens+json';
/** Resolver documents are served as JSON (Resolver §3.3). */
export const RESOLVER_MEDIA_TYPE = 'application/json';
/** Recommended file extensions (Format §4.2, Resolver §3.2). */
export const TOKEN_FILE_EXTENSIONS = ['.tokens', '.tokens.json'] as const;
export const RESOLVER_FILE_EXTENSION = '.resolver.json';

export const isTokenFileName = (name: string): boolean => TOKEN_FILE_EXTENSIONS.some((e) => name.endsWith(e));

/** Appends the recommended extension when saving, unless one is already present (Format §4.2, SHOULD). */
export const tokenFileName = (base: string): string => (isTokenFileName(base) ? base : `${base}.tokens.json`);

/** Media type to serve a file with: the specific token type for token files, JSON for resolvers and other JSON. */
export function mediaTypeFor(fileName: string): string | undefined {
  if (isTokenFileName(fileName)) return TOKEN_MEDIA_TYPE;
  if (fileName.endsWith('.json')) return RESOLVER_MEDIA_TYPE;
  return undefined;
}

/** True when a Content-Type header names one of the accepted token media types (parameters ignored). */
export function isAcceptedTokenMediaType(contentType: string | null | undefined): boolean {
  const type = (contentType ?? '').split(';')[0].trim().toLowerCase();
  return (TOKEN_MEDIA_TYPES as readonly string[]).includes(type);
}

/**
 * Loads a token or resolver document over HTTP(S), accepting both token media types.
 * Callers restrict the URL beforehand: GI only fetches from its authorized catalog.
 */
export async function fetchJsonDocument(url: URL, fetchImpl: typeof fetch = fetch): Promise<JsonValue> {
  const res = await fetchImpl(url, { headers: { accept: `${TOKEN_MEDIA_TYPE}, application/json;q=0.9` } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (!isAcceptedTokenMediaType(res.headers.get('content-type'))) throw new Error(`unexpected media type ${res.headers.get('content-type')}`);
  return (await res.json()) as JsonValue;
}

/**
 * Deterministic JSON: object keys sorted by code point, two-space indent, trailing newline.
 * Same input, same bytes, on every OS (no locale-dependent ordering, no timestamps).
 */
export function stableStringify(value: unknown): string {
  const sort = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sort);
    if (v && typeof v === 'object') {
      return Object.fromEntries(Object.keys(v as object).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).map((k) => [k, sort((v as Record<string, unknown>)[k])]));
    }
    return v;
  };
  return `${JSON.stringify(sort(value), null, 2)}\n`;
}
