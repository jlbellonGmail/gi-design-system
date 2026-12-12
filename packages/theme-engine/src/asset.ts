// Brand assets (tenant logos). The manifest names each asset by sha256; the bytes are fetched, hashed and checked
// before use, so a tampered or substituted logo never reaches the page. Returns an object URL the caller revokes.
import { ThemeError, type AssetKey, type ThemeManifestV1 } from './types.ts';

export async function loadAsset(manifest: ThemeManifestV1, key: AssetKey, base: string, signal?: AbortSignal): Promise<{ url: string; alt: string } | undefined> {
  const a = manifest.assets?.[key];
  if (!a) return undefined;
  let bytes: ArrayBuffer;
  try {
    const r = await fetch(base + a.path, { credentials: 'same-origin', signal });
    if (!r.ok) throw new Error(String(r.status));
    bytes = await r.arrayBuffer();
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new ThemeError('ARTIFACT_UNAVAILABLE', 'theme.asset.unavailable', key);
  }
  const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((x) => x.toString(16).padStart(2, '0')).join('');
  if (sha !== a.sha256 || bytes.byteLength !== a.bytes) throw new ThemeError('INTEGRITY_MISMATCH', 'theme.asset.integrity', key);
  // The media type comes from the manifest, never from the response.
  return { url: URL.createObjectURL(new Blob([bytes], { type: a.mediaType })), alt: a.alt };
}
