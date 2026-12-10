// Tenant brand assets (logos). An uploaded file is accepted only if it is provably inert where it will be used:
// a PNG with a valid structure, or an SVG made only of allow-listed drawing elements, with no scripts, event
// handlers, external references, entities or style imports. Anything else is refused, never cleaned up.
import { createHash } from 'node:crypto';

export type AssetMediaType = 'image/svg+xml' | 'image/png';
export const MAX_ASSET_BYTES = 262_144;
const MAX_PNG_SIDE = 4096;

export interface AssetCheck { ok: true; assetId: string; mediaType: AssetMediaType; bytes: number }
export interface AssetRejection { ok: false; reason: string }

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
// Drawing and structure only. No script, foreignObject, image, iframe/embed/object, animation or font elements.
const SVG_ELEMENTS = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'defs', 'linearGradient', 'radialGradient', 'stop', 'clipPath', 'mask', 'symbol', 'use', 'title', 'desc', 'style', 'metadata']);

function checkPng(b: Uint8Array): string | undefined {
  if (b.length < 8 + 25 + 12 || !PNG_SIGNATURE.every((x, i) => b[i] === x)) return 'not a PNG file';
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const type = (o: number) => String.fromCharCode(b[o]!, b[o + 1]!, b[o + 2]!, b[o + 3]!);
  if (view.getUint32(8) !== 13 || type(12) !== 'IHDR') return 'PNG without IHDR';
  const w = view.getUint32(16), h = view.getUint32(20);
  if (!w || !h || w > MAX_PNG_SIDE || h > MAX_PNG_SIDE) return `PNG dimensions ${w}×${h} outside 1–${MAX_PNG_SIDE}`;
  // Walk the chunks: lengths must stay inside the file and the last chunk must be IEND.
  let o = 8;
  let last = '';
  while (o + 12 <= b.length) {
    const len = view.getUint32(o);
    last = type(o + 4);
    o += 12 + len;
    if (last === 'IEND') break;
  }
  if (last !== 'IEND' || o !== b.length) return 'PNG chunks are malformed or have trailing data';
  return undefined;
}

function checkSvg(b: Uint8Array): string | undefined {
  let text: string;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return 'SVG is not valid UTF-8'; }
  const body = text.replace(/^﻿?(<\?xml[^>]*\?>)?\s*(<!--[\s\S]*?-->\s*)*/, '');
  if (!/^<svg[\s>]/.test(body) || !/<\/svg>\s*$/.test(body)) return 'the root element must be <svg>';
  if (!/^<svg[^>]*\sxmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(body)) return 'the SVG namespace is required';
  if (/<!DOCTYPE|<!ENTITY|<!\[CDATA\[/i.test(text)) return 'DOCTYPE, entities and CDATA are not allowed';
  for (const m of text.matchAll(/<([A-Za-z][\w:.-]*)/g)) if (!SVG_ELEMENTS.has(m[1]!)) return `element <${m[1]}> is not allowed`;
  if (/\son[a-z-]+\s*=/i.test(text)) return 'event handler attributes are not allowed';
  if (/javascript:|vbscript:|data:/i.test(text)) return 'script and data URLs are not allowed';
  for (const m of text.matchAll(/(?:xlink:)?href\s*=\s*["']([^"']*)["']/gi)) if (!m[1]!.startsWith('#')) return 'only internal references (#id) are allowed';
  for (const m of text.matchAll(/url\(\s*["']?([^)"']*)/gi)) if (!m[1]!.startsWith('#')) return 'only internal url(#id) references are allowed';
  if (/@import|@font-face/i.test(text)) return 'style imports and fonts are not allowed';
  return undefined;
}

/** Validates an uploaded logo. The asset id is its SHA-256 (content addressing: same bytes, same id). */
export function checkAsset(bytes: Uint8Array, mediaType: string): AssetCheck | AssetRejection {
  if (mediaType !== 'image/svg+xml' && mediaType !== 'image/png') return { ok: false, reason: `media type ${mediaType} is not allowed (SVG or PNG)` };
  if (!bytes.length || bytes.length > MAX_ASSET_BYTES) return { ok: false, reason: `size ${bytes.length} outside 1–${MAX_ASSET_BYTES} bytes` };
  const problem = mediaType === 'image/png' ? checkPng(bytes) : checkSvg(bytes);
  if (problem) return { ok: false, reason: problem };
  return { ok: true, assetId: createHash('sha256').update(bytes).digest('hex'), mediaType, bytes: bytes.length };
}
