// Tenant brand assets (logos). An uploaded file is accepted only if it is provably inert where it will be used:
// a PNG with a valid structure, or an SVG that a strict XML parser reads completely and whose every element and
// attribute is on an allow-list. Anything else is refused, never cleaned up.
//
// Supported use: as an IMAGE (<img>, CSS image, object URL), served with its own media type, `nosniff` and a CSP
// that forbids everything. An image never runs scripts or loads resources, whatever the file says.
// NOT supported: inlining the SVG markup into a page (innerHTML, DOMParser into the document, <use> from another
// document). Inline, the file shares the page's CSS and id space: a legitimate `<style>` rule or `id` of a logo
// would restyle or collide with the host page, and the HTML parser reads some malformed markup differently from the
// XML parser used here. The validator rejects malformed XML, but the guarantee for inline use is not claimed.
import { createHash } from 'node:crypto';
import { SaxesParser } from 'saxes';

export type AssetMediaType = 'image/svg+xml' | 'image/png';
export const MAX_ASSET_BYTES = 262_144;
const MAX_PNG_SIDE = 4096;
const MAX_SVG_ELEMENTS = 5000;
const MAX_SVG_DEPTH = 32;
const MAX_SVG_USES = 64;

export interface AssetCheck { ok: true; assetId: string; mediaType: AssetMediaType; bytes: number }
export interface AssetRejection { ok: false; reason: string }

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';
const XMLNS_NS = 'http://www.w3.org/2000/xmlns/';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';
// Drawing and structure only. No script, foreignObject, image, a, iframe/embed/object, animation, filter or font elements.
const SVG_ELEMENTS = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'defs', 'linearGradient', 'radialGradient', 'stop', 'clipPath', 'mask', 'symbol', 'use', 'title', 'desc', 'style', 'metadata']);
// Elements that carry text; anywhere else only whitespace is allowed between tags.
const TEXT_ELEMENTS = new Set(['text', 'tspan', 'title', 'desc', 'style', 'metadata']);
// Attributes without a namespace. Anything else, event handlers included, is refused (allow-list, not deny-list).
const SVG_ATTRIBUTES = new Set([
  'id', 'class', 'style', 'version', 'viewBox', 'preserveAspectRatio', 'x', 'y', 'width', 'height', 'cx', 'cy', 'r', 'rx', 'ry', 'x1', 'y1', 'x2', 'y2', 'fx', 'fy', 'fr',
  'd', 'points', 'transform', 'pathLength', 'dx', 'dy', 'rotate', 'textLength', 'lengthAdjust', 'href', 'offset',
  'gradientUnits', 'gradientTransform', 'spreadMethod', 'clipPathUnits', 'maskUnits', 'maskContentUnits', 'role', 'focusable', 'tabindex',
  'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset',
  'opacity', 'color', 'clip-path', 'clip-rule', 'mask', 'stop-color', 'stop-opacity', 'display', 'visibility', 'overflow', 'vector-effect', 'shape-rendering', 'paint-order',
  'font-family', 'font-size', 'font-style', 'font-weight', 'font-variant', 'font-stretch', 'letter-spacing', 'word-spacing', 'text-anchor', 'text-decoration', 'dominant-baseline', 'alignment-baseline', 'baseline-shift', 'writing-mode', 'direction', 'unicode-bidi',
  'aria-label', 'aria-labelledby', 'aria-hidden', 'aria-describedby', 'type',
]);
const DATA_ATTRIBUTE = /^data-[a-z][a-z0-9-]*$/;
const IDREF = /^#[A-Za-z_][\w.-]*$/;
// CSS functions a logo may use. `url()` is handled apart (internal references only).
const CSS_FUNCTIONS = new Set(['rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'color', 'color-mix', 'calc', 'min', 'max', 'clamp', 'var',
  'translate', 'translatex', 'translatey', 'scale', 'scalex', 'scaley', 'rotate', 'skew', 'skewx', 'skewy', 'matrix']);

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

/**
 * CSS of a `<style>` element or a `style` attribute, as the XML parser decoded it (character references are already
 * resolved). CSS escapes would let `ur\6c(` or `@\69mport` pass a text scan, so any backslash is refused; with no
 * escapes a function or at-rule cannot be written in a way the scan below does not see.
 */
function checkCss(css: string): string | undefined {
  if (css.includes('\\')) return 'CSS escapes are not allowed';
  if (css.includes('/*') || css.includes('<!--') || css.includes('-->')) return 'CSS comments are not allowed';
  if (css.includes('@')) return 'CSS at-rules (@import, @font-face, …) are not allowed';
  if (/expression|behavior|-moz-binding|javascript|vbscript|data:|image-set|cross-fade|element\s*\(|src\s*\(|paint\s*\(/i.test(css)) return 'script and data URLs are not allowed';
  for (const m of css.matchAll(/([A-Za-z_-][\w-]*)\s*\(\s*(["']?)([^)"']*)/g)) {
    const fn = m[1]!.toLowerCase();
    if (fn === 'url') { if (!IDREF.test(m[3]!.trim())) return 'only internal url(#id) references are allowed'; }
    else if (!CSS_FUNCTIONS.has(fn)) return `CSS function ${fn}() is not allowed`;
  }
  return undefined;
}

function checkSvg(b: Uint8Array): string | undefined {
  let text: string;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return 'SVG is not valid UTF-8'; }
  const parser = new SaxesParser({ xmlns: true });
  let problem: string | undefined;
  const fail = (m: string) => { problem ??= m; };
  let depth = 0, elements = 0, uses = 0, rootSeen = false, closedRoot = false;
  const stack: string[] = [];
  let css = '';
  parser.on('error', (e) => fail(`not well-formed XML: ${e.message.replace(/\s+/g, ' ').slice(0, 120)}`));
  parser.on('doctype', () => fail('DOCTYPE, entities and CDATA are not allowed'));
  parser.on('cdata', () => fail('DOCTYPE, entities and CDATA are not allowed'));
  parser.on('processinginstruction', () => fail('processing instructions are not allowed'));
  parser.on('text', (t) => {
    const parent = stack.at(-1);
    if (!parent) { if (t.trim()) fail('text outside the root element'); return; }
    if (!TEXT_ELEMENTS.has(parent)) { if (t.trim()) fail(`text inside <${parent}> is not allowed`); return; }
    if (parent === 'style') css += t;
  });
  parser.on('opentag', (tag) => {
    if (problem) return;
    if (closedRoot) return fail('more than one root element');
    if (!rootSeen) {
      rootSeen = true;
      if (tag.local !== 'svg' || tag.prefix !== '') return fail('the root element must be <svg>');
      if (tag.uri !== SVG_NS) return fail('the SVG namespace is required');
    }
    if (++elements > MAX_SVG_ELEMENTS) return fail(`more than ${MAX_SVG_ELEMENTS} elements`);
    if (++depth > MAX_SVG_DEPTH) return fail(`nesting deeper than ${MAX_SVG_DEPTH}`);
    if (tag.uri !== SVG_NS || tag.prefix !== '' || !SVG_ELEMENTS.has(tag.local)) return fail(`element <${tag.name}> is not allowed`);
    if (tag.local === 'use' && ++uses > MAX_SVG_USES) return fail(`more than ${MAX_SVG_USES} <use> elements`);
    for (const a of Object.values(tag.attributes)) {
      if (a.uri === XMLNS_NS) {
        const ok = (a.local === 'xmlns' && a.prefix === '' && a.value === SVG_NS) || (a.prefix === 'xmlns' && a.local === 'xlink' && a.value === XLINK_NS);
        if (!ok) return fail(`namespace declaration ${a.name} is not allowed`);
        continue;
      }
      const isXlinkHref = a.uri === XLINK_NS && a.local === 'href';
      const isXmlSpace = a.uri === XML_NS && a.local === 'space';
      if (/^on/i.test(a.local)) return fail('event handler attributes are not allowed');
      if (!(a.uri === '' && (SVG_ATTRIBUTES.has(a.name) || DATA_ATTRIBUTE.test(a.name))) && !isXlinkHref && !isXmlSpace) return fail(`attribute ${a.name} is not allowed`);
      if (a.local === 'href' && !IDREF.test(a.value)) return fail('only internal references (#id) are allowed');
      const v = a.value;
      if (a.local === 'style') { const c = checkCss(v); if (c) return fail(c); }
      else if (a.local !== 'href') {
        // Presentation attributes may name a paint server: url(#id) only.
        if (/javascript:|vbscript:|data:/i.test(v)) return fail('script and data URLs are not allowed');
        for (const m of v.matchAll(/url\s*\(\s*["']?([^)"']*)/gi)) if (!IDREF.test(m[1]!.trim())) return fail('only internal url(#id) references are allowed');
      }
    }
    stack.push(tag.local);
  });
  parser.on('closetag', () => {
    const name = stack.pop();
    depth--;
    if (name === 'style' && !problem) { const c = checkCss(css); if (c) fail(c); css = ''; }
    if (!stack.length) closedRoot = true;
  });
  try { parser.write(text).close(); } catch (e) { fail(`not well-formed XML: ${(e as Error).message.replace(/\s+/g, ' ').slice(0, 120)}`); }
  if (!problem && !rootSeen) return 'the root element must be <svg>';
  return problem;
}

/** Validates an uploaded logo. The asset id is its SHA-256 (content addressing: same bytes, same id). */
export function checkAsset(bytes: Uint8Array, mediaType: string): AssetCheck | AssetRejection {
  if (mediaType !== 'image/svg+xml' && mediaType !== 'image/png') return { ok: false, reason: `media type ${mediaType} is not allowed (SVG or PNG)` };
  if (!bytes.length || bytes.length > MAX_ASSET_BYTES) return { ok: false, reason: `size ${bytes.length} outside 1–${MAX_ASSET_BYTES} bytes` };
  const problem = mediaType === 'image/png' ? checkPng(bytes) : checkSvg(bytes);
  if (problem) return { ok: false, reason: problem };
  return { ok: true, assetId: createHash('sha256').update(bytes).digest('hex'), mediaType, bytes: bytes.length };
}
