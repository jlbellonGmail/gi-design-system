// Logo validation (RF-9). The SVG check reads the file with a strict XML parser and allow-lists elements, attributes
// and CSS. The negative cases below are the ones an independent review (nonce 64b6c6c9) showed the previous regex
// check accepted: CSS escapes, attributes separated by "/" or by nothing, and unquoted attribute values.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkAsset } from '../src/assets.ts';

const NS = 'xmlns="http://www.w3.org/2000/svg"';
const enc = (s: string) => new TextEncoder().encode(s);
const check = (s: string) => checkAsset(enc(s), 'image/svg+xml');
const svg = (inner: string, attrs = '') => `<svg ${NS} viewBox="0 0 10 10"${attrs}>${inner}</svg>`;

// Previously accepted (verified against the regex implementation): each one must now be refused.
const REVIEWER_CASES: Array<[string, string, RegExp]> = [
  ['CSS escape hides url()', svg('<style>rect{fill:ur\\6c(http://evil.invalid/x)}</style><rect/>'), /escapes/],
  ['CSS escape hides @import', svg('<style>@\\69mport "http://evil.invalid/x.css";</style><rect/>'), /escapes/],
  ['"/" before an event handler', `<svg ${NS}/onload="alert(1)"><rect/></svg>`, /not well-formed/],
  ['event handler with no whitespace before it', `<svg ${NS}onload="alert(1)"><rect/></svg>`, /not well-formed/],
  ['unquoted href', svg('<use href=http://evil.invalid/a.svg#a />'), /not well-formed/],
];

const NEGATIVE: Array<[string, string, RegExp]> = [
  ...REVIEWER_CASES,
  ['character reference builds a CSS escape', svg('<rect style="fill:ur&#92;6c(http://evil.invalid/x)"/>'), /escapes/],
  ['CSS escape in a style attribute', svg('<rect style="fill:\\75rl(http://evil.invalid/x)"/>'), /escapes/],
  ['style attribute with an external url()', svg('<rect style="fill:url(https://evil.invalid/p)"/>'), /url\(#id\)/],
  ['style attribute with a quoted external url()', svg('<rect style="fill:url(&quot;//evil.invalid/p&quot;)"/>'), /url\(#id\)/],
  ['presentation attribute with an external url()', svg('<rect fill="url(http://evil.invalid/a.svg#x)"/>'), /url\(#id\)/],
  ['CSS at-rule', svg('<style>@font-face{font-family:x;src:local(y)}</style><rect/>'), /at-rules/],
  ['CSS comment', svg('<style>rect{fill:red}/* x */</style><rect/>'), /comments/],
  ['CSS function that loads', svg('<style>rect{background:image-set(x 1x)}</style><rect/>'), /not allowed/],
  ['CSS expression', svg('<rect style="width:expression(alert(1))"/>'), /not allowed/],
  ['external <use>', svg('<use href="https://evil.invalid/x.svg#a"/>'), /internal references/],
  ['external xlink:href', `<svg ${NS} xmlns:xlink="http://www.w3.org/1999/xlink"><use xlink:href="//evil.invalid/x.svg#a"/></svg>`, /internal references/],
  ['href built from character references', svg('<use href="&#104;ttp://evil.invalid/a.svg#a"/>'), /internal references/],
  ['javascript: href', svg('<use href="javascript:alert(1)"/>'), /internal references/],
  ['data: href', svg('<use href="data:image/svg+xml,%3Csvg/%3E"/>'), /internal references/],
  ['<script>', svg('<script>alert(1)</script>'), /script/],
  ['uppercase <SCRIPT>', svg('<SCRIPT>alert(1)</SCRIPT>'), /not allowed/],
  ['prefixed <x:script> in the SVG namespace', `<svg ${NS} xmlns:x="http://www.w3.org/2000/svg"><x:script>1</x:script></svg>`, /namespace declaration/],
  ['XHTML script in a foreign namespace', `<svg ${NS}><h:script xmlns:h="http://www.w3.org/1999/xhtml">1</h:script></svg>`, /namespace declaration|not allowed/],
  ['<foreignObject>', svg('<foreignObject><p>x</p></foreignObject>'), /foreignObject/],
  ['<a>', svg('<a href="#x"><rect/></a>'), /<a> is not allowed/],
  ['<image>', svg('<image href="#x"/>'), /<image>/],
  ['<animate>', svg('<rect><animate attributeName="x" to="1"/></rect>'), /<animate>/],
  ['<set> (animation)', svg('<rect><set attributeName="onclick" to="x"/></rect>'), /<set>/],
  ['event handler on a child', svg('<rect onclick="alert(1)"/>'), /event handler/],
  ['event handler, mixed case', svg('<rect OnMouseOver="alert(1)"/>'), /event handler/],
  ['attribute off the allow-list', svg('<rect filter="url(#f)"/>'), /not allowed/],
  ['attribute in a foreign namespace', `<svg ${NS} xmlns:q="urn:q"><rect q:x="1"/></svg>`, /namespace declaration/],
  ['CDATA', svg('<style><![CDATA[rect{fill:red}]]></style><rect/>'), /CDATA/],
  ['DOCTYPE with an entity', `<!DOCTYPE svg [<!ENTITY x "y">]>${svg('<text>&x;</text>')}`, /DOCTYPE/],
  ['undefined entity', svg('<text>&xxe;</text>'), /not well-formed/],
  ['processing instruction: stylesheet', `<?xml-stylesheet href="http://evil.invalid/s.css"?>${svg('<rect/>')}`, /processing instructions/],
  ['text outside the text elements', svg('<g>loose text</g>'), /text inside/],
  ['second root element', `${svg('')}${svg('')}`, /not well-formed|root/],
  ['no namespace', '<svg><rect/></svg>', /namespace/],
  ['wrong root', '<html><body>x</body></html>', /root element/],
  ['not XML', 'not an svg at all', /not well-formed|root element/],
  ['unclosed element', `<svg ${NS}><rect></svg>`, /not well-formed/],
  ['duplicate attribute', svg('<rect fill="red" fill="blue"/>'), /not well-formed/],
  ['invalid UTF-8', '\u0000', /not well-formed/],
  ['too deep', svg(`${'<g>'.repeat(40)}${'</g>'.repeat(40)}`), /nesting/],
  ['too many <use>', svg(`<defs><g id="a"/></defs>${'<use href="#a"/>'.repeat(65)}`), /<use>/],
];

test('[G07] logos: every SVG attack form is refused, those an earlier regex check accepted included', () => {
  for (const [name, source, reason] of NEGATIVE) {
    const r = check(source);
    assert.equal(r.ok, false, `${name}: accepted`);
    if (!r.ok) assert.match(r.reason, reason, `${name}: ${r.reason}`);
  }
});

test('[G07] logos: an attack form injected into any element or attribute slot of a legitimate logo is refused', () => {
  const payloads = [
    ' onload="x"', ' onclick=x', '/onload="x"', ' style="fill:ur\\6c(http://e.invalid/x)"', ' style="background:url(http://e.invalid/x)"',
    ' fill="url(//e.invalid/a.svg#x)"', ' href="http://e.invalid/x"', ' href=http://e.invalid/x', ' xlink:href="javascript:1"', ' xmlns:h="http://www.w3.org/1999/xhtml"',
  ];
  for (const slot of ['rect', 'g', 'path', 'text', 'use']) {
    for (const p of payloads) {
      const el = slot === 'text' || slot === 'g' ? `<${slot}${p}></${slot}>` : `<${slot}${p}/>`;
      const r = check(`<svg ${NS} xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10"><defs><g id="a"/></defs>${el}</svg>`);
      assert.equal(r.ok, false, `<${slot}${p}> accepted`);
    }
  }
});

const LEGITIMATE: Array<[string, string]> = [
  ['plain mark', svg('<title>Logo ficticio</title><rect width="10" height="10" rx="2" fill="#0d7a72"/>')],
  ['XML declaration, BOM and a comment', `﻿<?xml version="1.0" encoding="UTF-8"?>\n<!-- exported -->\n${svg('<path d="M0 0h10v10z" fill="#18212b"/>')}\n`],
  ['gradient and clip path by internal reference', svg('<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#0d7a72"/><stop offset="1" style="stop-color:#18212b;stop-opacity:.9"/></linearGradient><clipPath id="c"><rect width="10" height="10"/></clipPath></defs><g clip-path="url(#c)"><rect width="10" height="10" fill="url(#g)"/><rect width="5" height="5" style="fill:url(#g)"/></g>')],
  ['symbol reused with <use> (href and xlink:href)', `<svg ${NS} xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 20 10"><defs><symbol id="s" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></symbol></defs><use href="#s" x="0"/><use xlink:href="#s" x="10"/></svg>`],
  ['class rules in <style> (colors, transforms)', svg('<style type="text/css">.a{fill:#0d7a72}.b{fill:rgb(24 33 43);transform:rotate(3deg) translate(1px,1px)}</style><rect class="a" width="4" height="4"/><rect class="b" x="5" width="4" height="4"/>')],
  ['text in several scripts, with data- attributes', svg('<text data-name="marca" x="1" y="8" font-family="Inter, sans-serif" font-size="6" direction="rtl" xml:space="preserve">شركة <tspan font-weight="700">Ficticia</tspan> 会社</text>')],
  ['entities of XML only', svg('<text x="1" y="8">A &amp; B &lt; C &#169;</text>')],
];

test('[G07] logos: legitimate SVG logos are accepted and content-addressed', () => {
  for (const [name, source] of LEGITIMATE) {
    const r = check(source);
    assert.equal(r.ok, true, `${name}: ${r.ok ? '' : r.reason}`);
  }
  const a = check(LEGITIMATE[0]![1]), b = check(LEGITIMATE[0]![1]);
  assert.ok(a.ok && b.ok && a.assetId === b.assetId && /^[0-9a-f]{64}$/.test(a.assetId), 'same bytes, same sha256 id');
});

test('[G07] logos: size, media type and PNG structure keep their limits', () => {
  assert.equal(checkAsset(enc(svg('<rect/>')), 'text/html').ok, false);
  assert.equal(checkAsset(new Uint8Array(0), 'image/svg+xml').ok, false);
  assert.equal(checkAsset(enc(svg(`<title>${'x'.repeat(262_144)}</title>`)), 'image/svg+xml').ok, false);
  assert.equal(checkAsset(enc('not a png'), 'image/png').ok, false);
});
