// DTCG Format Module 2025.10: structure, groups ($extends, $root), types, references and resolution.
import { Diagnostics, type Diagnostic } from './diagnostics.ts';
import { evaluatePointer, formatPointer, isObject, isRefObject, parsePointer, type JsonObject, type JsonValue } from './pointer.ts';
import { COMPOSITE_FIELDS, isTokenType, normalize, problems, type TokenType } from './types.ts';

const TOKEN_PROPS = new Set(['$value', '$ref', '$type', '$description', '$deprecated', '$extensions']);
const GROUP_PROPS = new Set(['$type', '$description', '$deprecated', '$extensions', '$extends']);
const FORBIDDEN_NAME_CHARS = /[{}.]/;
const CURLY = /^\{([^{}]+)\}$/;

export interface ResolvedToken {
  /** Unique path, segments joined with "." ($root included), e.g. "color.accent.$root". */
  id: string;
  path: string[];
  type: TokenType;
  /** Final value: references resolved, mandated normalizations applied. */
  value: JsonValue;
  /** Value as authored, references preserved. */
  original: JsonValue;
  description?: string;
  deprecated?: boolean | string;
  /** Extension data, preserved untouched. */
  extensions?: JsonObject;
  /** Ids of the tokens this value depends on (direct references). */
  dependencies: string[];
}

export interface FormatResult {
  /** Tokens sorted by id. Only valid tokens are included. */
  tokens: Map<string, ResolvedToken>;
  /** The document after $extends expansion. */
  document: JsonObject;
  diagnostics: Diagnostic[];
  ok: boolean;
}

export const isTokenObject = (v: unknown): v is JsonObject => isObject(v) && (Object.hasOwn(v, '$value') || isRefObject(v));

/** Parses JSON text (RFC 8259). */
export function parseJson(text: string, d: Diagnostics, where = '#'): JsonValue | undefined {
  try {
    return JSON.parse(text) as JsonValue;
  } catch (e) {
    d.error('INVALID_JSON', `not valid JSON: ${(e as Error).message}`, where);
    return undefined;
  }
}

// ---------------------------------------------------------------- $extends (§6.4)

function parseExtends(v: JsonValue): string[] | null {
  if (typeof v === 'string') {
    const m = CURLY.exec(v);
    return m ? m[1].split('.') : null;
  }
  if (isRefObject(v)) return parsePointer(v.$ref);
  return null;
}

function locate(root: JsonObject, segs: readonly string[]): JsonValue | undefined {
  const r = evaluatePointer(root, segs);
  return r.found ? r.value : undefined;
}

/** Deep merge with group semantics: tokens are replaced whole, groups merge recursively, local wins. */
function mergeGroup(base: JsonObject, local: JsonObject): JsonObject {
  const out: JsonObject = structuredClone(base);
  for (const [k, v] of Object.entries(local)) {
    if (k === '$extends') continue;
    const prev = out[k];
    out[k] = !k.startsWith('$') && isObject(prev) && isObject(v) && !isTokenObject(prev) && !isTokenObject(v) ? mergeGroup(prev, v) : structuredClone(v);
  }
  return out;
}

function expandExtends(root: JsonObject, d: Diagnostics): JsonObject {
  const done = new Map<string, JsonObject>();
  const failed = new Set<string>();

  const expand = (node: JsonObject, segs: string[], stack: string[]): JsonObject => {
    const ptr = formatPointer(segs);
    const cached = done.get(ptr);
    if (cached) return cached;
    let base: JsonObject | null = null;
    if (Object.hasOwn(node, '$extends')) {
      const target = parseExtends(node.$extends);
      if (!target) {
        d.error('EXTENDS_INVALID', '$extends must be a curly-brace group reference "{group}" or a {"$ref": "#/…"} object', `${ptr}/$extends`);
      } else {
        const tptr = formatPointer(target);
        const tnode = locate(root, target);
        const isAncestorOrSelf = segs.length >= target.length && target.every((s, i) => segs[i] === s);
        if (stack.includes(tptr) || isAncestorOrSelf) {
          const cycle = [...stack.slice(Math.max(0, stack.indexOf(tptr))), ptr];
          if (!cycle.every((c) => failed.has(c))) d.error('EXTENDS_CYCLE', `circular $extends chain: ${cycle.join(' -> ')}`, ptr, cycle);
          cycle.forEach((c) => failed.add(c));
        } else if (tnode === undefined) {
          d.error('EXTENDS_UNRESOLVABLE', `$extends target ${tptr} does not exist`, `${ptr}/$extends`);
        } else if (!isObject(tnode) || isTokenObject(tnode)) {
          d.error('EXTENDS_TARGET_TOKEN', `$extends must reference a group, not a token or value (${tptr})`, `${ptr}/$extends`);
        } else {
          base = expand(tnode, target, [...stack, ptr]);
        }
      }
    }
    const local: JsonObject = {};
    for (const [k, v] of Object.entries(node)) {
      if (k === '$extends') continue;
      local[k] = !k.startsWith('$') && isObject(v) && !isTokenObject(v) ? expand(v, [...segs, k], [...stack, ptr]) : v;
    }
    const result = base ? mergeGroup(base, local) : local;
    done.set(ptr, result);
    return result;
  };
  return expand(root, [], []);
}

// ---------------------------------------------------------------- structure (§5–6)

interface TokenEntry {
  id: string;
  path: string[];
  pointer: string;
  node: JsonObject;
  inheritedType?: string;
  inheritedDeprecated?: boolean | string;
}

function walk(doc: JsonObject, d: Diagnostics): { tokens: Map<string, TokenEntry>; groups: Set<string> } {
  const tokens = new Map<string, TokenEntry>();
  const groups = new Set<string>();

  const checkMeta = (node: JsonObject, ptr: string) => {
    if ('$type' in node && (typeof node.$type !== 'string' || !isTokenType(node.$type))) d.error('INVALID_TYPE', `$type ${JSON.stringify(node.$type)} is not a DTCG 2025.10 type (case-sensitive)`, `${ptr}/$type`);
    if ('$description' in node && typeof node.$description !== 'string') d.error('INVALID_DESCRIPTION', '$description must be a plain JSON string', `${ptr}/$description`);
    if ('$deprecated' in node && typeof node.$deprecated !== 'boolean' && typeof node.$deprecated !== 'string') d.error('INVALID_DEPRECATED', '$deprecated must be a boolean or a string', `${ptr}/$deprecated`);
    if ('$extensions' in node) {
      if (!isObject(node.$extensions)) d.error('INVALID_EXTENSIONS', '$extensions must be an object keyed by vendor-specific namespaces', `${ptr}/$extensions`);
      else for (const k of Object.keys(node.$extensions)) if (!k.includes('.')) d.warn('INVALID_EXTENSIONS', `extension key "${k}" is not reverse-domain notation; vendor keys should avoid clashes`, `${ptr}/$extensions/${k}`);
    }
  };

  const visitGroup = (node: JsonObject, path: string[], inheritedType: string | undefined, inheritedDeprecated: boolean | string | undefined) => {
    const ptr = path.length ? formatPointer(path) : '#';
    groups.add(path.join('.'));
    checkMeta(node, ptr);
    const type = typeof node.$type === 'string' ? node.$type : inheritedType;
    const deprecated = '$deprecated' in node ? (node.$deprecated as boolean | string) : inheritedDeprecated;
    let children = 0;
    for (const [name, child] of Object.entries(node)) {
      const cptr = `${ptr === '#' ? '#' : ptr}/${name.replace(/~/g, '~0').replace(/\//g, '~1')}`;
      if (name.startsWith('$')) {
        if (GROUP_PROPS.has(name) || (path.length === 0 && name === '$schema')) continue;
        if (name !== '$root') {
          d.error('UNKNOWN_PROPERTY', `"${name}" is not a DTCG property; names starting with "$" are reserved`, cptr);
          continue;
        }
        if (!isTokenObject(child)) { d.error('INVALID_NAME', '"$root" is reserved for a root token and must be a token', cptr); continue; }
      } else if (FORBIDDEN_NAME_CHARS.test(name)) {
        d.error('INVALID_NAME', `name "${name}" must not contain "{", "}" or "."`, cptr);
        continue;
      }
      if (!isObject(child)) { d.error('NOT_OBJECT', `"${name}" must be a token or group object`, cptr); continue; }
      children++;
      if (isTokenObject(child)) visitToken(child, [...path, name], type, deprecated);
      else visitGroup(child, [...path, name], type, deprecated);
    }
    if (children === 0 && path.length > 0 && '$type' in node && !('$description' in node) && !('$deprecated' in node)) {
      d.warn('INCOMPLETE_TOKEN', 'object has $type but no $value and no children: an incomplete token rather than an empty group?', ptr);
    }
  };

  const visitToken = (node: JsonObject, path: string[], inheritedType: string | undefined, inheritedDeprecated: boolean | string | undefined) => {
    const ptr = formatPointer(path);
    let ok = true;
    if (Object.hasOwn(node, '$value') && Object.hasOwn(node, '$ref')) { d.error('REF_AND_VALUE', 'a token cannot have both $value and $ref', ptr); ok = false; }
    for (const k of Object.keys(node)) {
      if (TOKEN_PROPS.has(k)) continue;
      if (k.startsWith('$')) d.error('UNKNOWN_PROPERTY', `"${k}" is not a DTCG token property`, `${ptr}/${k}`);
      else d.error('TOKEN_AND_GROUP', `an object with $value cannot also contain child "${k}"`, ptr);
      ok = false;
    }
    if (Object.hasOwn(node, '$value') && node.$value === null) { d.error('INVALID_VALUE', '$value must not be null', ptr); ok = false; }
    checkMeta(node, ptr);
    if (!ok) return;
    const id = path.join('.');
    tokens.set(id, { id, path, pointer: ptr, node, inheritedType, inheritedDeprecated: '$deprecated' in node ? (node.$deprecated as boolean | string) : inheritedDeprecated });
  };

  visitGroup(doc, [], undefined, undefined);

  // Names differing only in case collide once exported to case-insensitive targets (§5.1, MAY warn).
  const seen = new Map<string, string>();
  for (const id of tokens.keys()) {
    const k = id.toLowerCase();
    const other = seen.get(k);
    if (other && other !== id) d.warn('CASE_COLLISION', `token names "${other}" and "${id}" differ only in case`, id);
    seen.set(k, id);
  }
  return { tokens, groups };
}

// ---------------------------------------------------------------- references and resolution (§7)

type Resolution = { ok: true; type: TokenType; value: JsonValue; deps: Set<string> } | { ok: false };

class Resolver {
  readonly cache = new Map<string, Resolution>();
  private readonly failedInCycle = new Set<string>();

  private readonly doc: JsonObject;
  private readonly entries: Map<string, TokenEntry>;
  private readonly groups: Set<string>;
  private readonly d: Diagnostics;

  constructor(doc: JsonObject, entries: Map<string, TokenEntry>, groups: Set<string>, d: Diagnostics) {
    this.doc = doc;
    this.entries = entries;
    this.groups = groups;
    this.d = d;
  }

  token(id: string, stack: string[]): Resolution {
    const hit = this.cache.get(id);
    if (hit) return hit;
    if (stack.includes(id)) {
      const cycle = stack.slice(stack.indexOf(id));
      for (const t of cycle) this.failedInCycle.add(t);
      this.d.error('REF_CYCLE', `circular reference: ${[...cycle, id].join(' -> ')}`, this.entries.get(id)?.pointer, cycle);
      return { ok: false };
    }
    const e = this.entries.get(id)!;
    const s = [...stack, id];
    const deps = new Set<string>();
    const explicit = typeof e.node.$type === 'string' && isTokenType(e.node.$type) ? e.node.$type : undefined;
    let type: TokenType | undefined = explicit;
    let value: JsonValue | undefined;
    let fromRef = false;

    if (isRefObject(e.node)) {
      fromRef = true;
      const r = this.pointer(e.node.$ref, s, deps, e.pointer);
      if (!r) return this.fail(id);
      value = r.value;
      type ??= r.type;
    } else {
      const raw = e.node.$value;
      if (typeof raw === 'string' && raw.startsWith('{')) {
        fromRef = true;
        const r = this.alias(raw, s, deps, e.pointer);
        if (!r) return this.fail(id);
        if (explicit && explicit !== r.type) {
          this.d.error('REF_TYPE_MISMATCH', `alias ${raw} has type ${r.type} but the token declares ${explicit}`, e.pointer);
          return this.fail(id);
        }
        type = r.type;
        value = r.value;
      } else value = raw;
    }
    type ??= isTokenType(e.inheritedType) ? e.inheritedType : undefined;
    if (!type) {
      this.d.error('TYPE_UNDETERMINED', 'the token has no $type, does not alias a typed token, and no parent group declares $type', e.pointer);
      return this.fail(id);
    }
    const inner = this.inner(value!, type, s, deps, e.pointer);
    if (inner === undefined) return this.fail(id);
    const p = problems(type, inner);
    if (p.length) {
      if (typeof inner === 'string' && (type === 'color' || type === 'dimension' || type === 'duration')) {
        this.d.warn('DEPRECATED_PATTERN', `string ${type} values ("${inner}") are a pre-2025.10 pattern; use the structured ${type} object`, e.pointer);
      }
      this.d.error(fromRef ? 'REF_TYPE_MISMATCH' : 'INVALID_VALUE', `${type}: ${p.join('; ')}`, e.pointer);
      return this.fail(id);
    }
    const res: Resolution = { ok: true, type, value: normalize(type, inner), deps };
    this.cache.set(id, res);
    return res;
  }

  private fail(id: string): Resolution {
    const r: Resolution = { ok: false };
    this.cache.set(id, r);
    return r;
  }

  /** Curly-brace alias: targets complete tokens only and yields their resolved $value. */
  alias(ref: string, stack: string[], deps: Set<string>, at: string): { type: TokenType; value: JsonValue } | null {
    const m = CURLY.exec(ref);
    if (!m || m[1].split('.').some((s) => s === '')) {
      this.d.error('REF_SYNTAX', `malformed curly-brace reference ${JSON.stringify(ref)}`, at);
      return null;
    }
    const id = m[1];
    if (!this.entries.has(id)) {
      this.d.error(this.groups.has(id) ? 'REF_NOT_TOKEN' : 'REF_UNRESOLVABLE', this.groups.has(id) ? `${ref} refers to a group; curly-brace references target tokens only` : `${ref} does not resolve to a token`, at);
      return null;
    }
    deps.add(id);
    const r = this.token(id, stack);
    return r.ok ? { type: r.type, value: structuredClone(r.value) } : null;
  }

  /** JSON Pointer ($ref): any document location; token values are read after their own resolution. */
  pointer(ref: string, stack: string[], deps: Set<string>, at: string): { value: JsonValue; type?: TokenType } | null {
    const segs = parsePointer(ref);
    if (!segs) { this.d.error('REF_SYNTAX', `malformed JSON Pointer ${JSON.stringify(ref)} (expected "#/…" per RFC 6901)`, at); return null; }
    // Find a token on the path; everything below it is read from its resolved form.
    for (let i = 1; i <= segs.length; i++) {
      const prefix = segs.slice(0, i);
      const node = locate(this.doc, prefix);
      if (node === undefined) break;
      if (!isTokenObject(node)) continue;
      const id = prefix.join('.');
      if (!this.entries.has(id)) { this.d.error('REF_UNRESOLVABLE', `${ref} points into an invalid token`, at); return null; }
      deps.add(id);
      const rest = segs.slice(i);
      if (rest.length === 0) {
        // §7.1.2: a JSON Pointer needs the explicit full path; "#/a/b/$value" is the equivalent of "{a.b}".
        this.d.error('REF_NOT_TOKEN', `${ref} points to a token object; reference its value with ${ref}/$value`, at);
        return null;
      }
      if (rest[0] === '$value') {
        const r = this.token(id, stack);
        if (!r.ok) return null;
        const v = evaluatePointer(r.value, rest.slice(1));
        if (!v.found) { this.d.error('REF_UNRESOLVABLE', `${ref} does not exist`, at); return null; }
        return { value: structuredClone(v.value), type: rest.length <= 1 ? r.type : undefined };
      }
      const v = evaluatePointer(node, rest);
      if (!v.found) { this.d.error('REF_UNRESOLVABLE', `${ref} does not exist`, at); return null; }
      return { value: structuredClone(v.value) };
    }
    const target = evaluatePointer(this.doc, segs);
    if (!target.found) { this.d.error('REF_UNRESOLVABLE', `${ref} does not exist`, at); return null; }
    if (isObject(target.value)) { this.d.error('REF_NOT_TOKEN', `${ref} points to a group, not a token or value`, at); return null; }
    return { value: structuredClone(target.value) };
  }

  /** Resolves $ref at any depth and curly aliases in composite sub-value positions, returning a concrete value. */
  inner(value: JsonValue, type: TokenType, stack: string[], deps: Set<string>, at: string): JsonValue | undefined {
    let ok = true;
    const refs = (v: JsonValue): JsonValue => {
      if (isRefObject(v)) {
        const r = this.pointer(v.$ref, stack, deps, at);
        if (!r) { ok = false; return null; }
        return refs(r.value);
      }
      if (Array.isArray(v)) return v.map(refs);
      if (isObject(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, refs(x)]));
      return v;
    };
    const sub = (v: JsonValue, t: TokenType): JsonValue => {
      if (typeof v === 'string' && v.startsWith('{')) {
        const r = this.alias(v, stack, deps, at);
        if (!r) { ok = false; return null; }
        if (r.type !== t) { this.d.error('REF_TYPE_MISMATCH', `${v} has type ${r.type}, expected ${t}`, at); ok = false; return null; }
        return r.value;
      }
      return composite(v, t);
    };
    // §9.6/§9.7: an array element may alias a shadow/gradient token; it resolves to a single object and
    // never flattens arrays, so the referenced token must hold exactly one shadow object or one stop.
    const element = (v: JsonValue, t: 'shadow' | 'gradient'): JsonValue => {
      if (!(typeof v === 'string' && v.startsWith('{'))) return composite(v, t === 'gradient' ? 'gradientStop' : 'shadow');
      const r = sub(v, t);
      if (!ok) return null;
      if (isObject(r)) return r;
      if (Array.isArray(r) && r.length === 1) return r[0];
      this.d.error('REF_TYPE_MISMATCH', `${v} resolves to ${Array.isArray(r) ? `${r.length} items` : 'a non-object'}; an array element reference must resolve to a single ${t === 'gradient' ? 'gradient stop' : 'shadow'} (arrays are not flattened)`, at);
      ok = false;
      return null;
    };
    const composite = (v: JsonValue, t: TokenType | 'gradientStop'): JsonValue => {
      if (t === 'shadow' && Array.isArray(v)) return v.map((x) => element(x, 'shadow'));
      if (t === 'gradient' && Array.isArray(v)) return v.map((x) => element(x, 'gradient'));
      if (t === 'strokeStyle' && isObject(v) && Array.isArray(v.dashArray)) return { ...v, dashArray: v.dashArray.map((x) => sub(x, 'dimension')) };
      const fields = COMPOSITE_FIELDS[t];
      if (fields && isObject(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fields[k] ? sub(x, fields[k]) : x]));
      return v;
    };
    const out = composite(refs(value), type);
    return ok ? out : undefined;
  }
}

export interface ParseOptions {
  /** Pointer prefix for diagnostics when the document is embedded (e.g. inside a resolver). */
  where?: string;
}

/** Validates and resolves a DTCG token document. Never throws for invalid input: inspect `ok` and `diagnostics`. */
export function processTokens(input: string | JsonValue, _options: ParseOptions = {}): FormatResult {
  const d = new Diagnostics();
  const parsed = typeof input === 'string' ? parseJson(input, d) : input;
  const empty = (doc: JsonObject = {}): FormatResult => ({ tokens: new Map(), document: doc, diagnostics: d.list, ok: false });
  if (parsed === undefined) return empty();
  if (!isObject(parsed)) { d.error('NOT_OBJECT', 'a design token document must be a JSON object', '#'); return empty(); }
  const document = expandExtends(parsed, d);
  const { tokens: entries, groups } = walk(document, d);
  const r = new Resolver(document, entries, groups, d);
  const tokens = new Map<string, ResolvedToken>();
  for (const id of [...entries.keys()].sort()) {
    const res = r.token(id, []);
    if (!res.ok) continue;
    const e = entries.get(id)!;
    tokens.set(id, {
      id, path: e.path, type: res.type, value: res.value,
      original: isRefObject(e.node) ? { $ref: e.node.$ref } : e.node.$value,
      ...(typeof e.node.$description === 'string' ? { description: e.node.$description } : {}),
      ...(e.inheritedDeprecated !== undefined ? { deprecated: e.inheritedDeprecated } : {}),
      ...(isObject(e.node.$extensions) ? { extensions: e.node.$extensions } : {}),
      dependencies: [...res.deps].sort(),
    });
  }
  return { tokens, document, diagnostics: d.list, ok: !d.hasErrors };
}

/** Tokens that (transitively) depend on `id`: what must be re-resolved when `id` changes (§7.5.1). */
export function dependentsOf(tokens: Map<string, ResolvedToken>, id: string): string[] {
  const out = new Set<string>();
  const queue = [id];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const t of tokens.values()) if (t.dependencies.includes(cur) && !out.has(t.id)) { out.add(t.id); queue.push(t.id); }
  }
  return [...out].sort();
}
