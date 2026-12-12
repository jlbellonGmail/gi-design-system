// DTCG Resolver Module 2025.10: document validation, reference objects, inputs and resolution.
import { Diagnostics, DtcgError, type Diagnostic } from './diagnostics.ts';
import { isTokenObject, parseJson, processTokens, type FormatResult } from './format.ts';
import { evaluatePointer, formatPointer, isObject, isRefObject, parsePointer, type JsonObject, type JsonValue } from './pointer.ts';

export const RESOLVER_VERSION = '2025.10';
const ROOT_KEYS = new Set(['$schema', 'name', 'version', 'description', 'sets', 'modifiers', 'resolutionOrder', '$defs']);
const SET_KEYS = new Set(['description', 'sources', '$extensions']);
const MODIFIER_KEYS = new Set(['description', 'contexts', 'default', '$extensions']);

export interface ResolverOptions {
  /** Base URL of the resolver document, against which relative $ref URIs are resolved. */
  baseUrl?: URL;
  /**
   * Loads an external document. Omit it to support same-document references only (the Resolver minimum).
   * GI passes a loader bound to an authorized catalog; the build never depends on floating downloads.
   */
  loadDocument?: (url: URL) => Promise<JsonValue>;
  /** Provenance policy for external documents. A refusal is a security diagnostic, distinct from DTCG validity. */
  isAllowed?: (url: URL) => boolean;
}

interface Item { kind: 'set' | 'modifier'; name: string; at: string; node: JsonObject }
interface Modifier { name: string; contexts: Map<string, JsonValue[]>; contextAt: string; default?: string }

export interface LoadedResolver {
  ok: boolean;
  diagnostics: Diagnostic[];
  name?: string;
  description?: string;
  /** Resolution order items, by name. */
  order: Item[];
  /** All modifiers declared (top-level and inline), by name. */
  modifiers: Map<string, Modifier>;
  /** Token documents for every source position, keyed by "set:<name>" or "modifier:<name>/<context>". */
  sources: Map<string, JsonObject[]>;
}

const keyOf = (u: URL): string => { const c = new URL(u); c.hash = ''; return c.href; };

/** Loads and validates a resolver document, resolving every reference object it contains (§4.2). */
export async function loadResolver(input: string | JsonValue, options: ResolverOptions = {}): Promise<LoadedResolver> {
  const d = new Diagnostics();
  const empty = (): LoadedResolver => ({ ok: false, diagnostics: d.list, order: [], modifiers: new Map(), sources: new Map() });
  const doc = typeof input === 'string' ? parseJson(input, d) : input;
  if (doc === undefined) return empty();
  if (!isObject(doc)) { d.error('RESOLVER_INVALID', 'a resolver document must be a JSON object', '#'); return empty(); }

  for (const k of Object.keys(doc)) if (!ROOT_KEYS.has(k)) d.error('RESOLVER_INVALID', `unknown root property "${k}"`, `#/${k}`);
  if (doc.version !== RESOLVER_VERSION) d.error('RESOLVER_VERSION', `version must be "${RESOLVER_VERSION}"`, '#/version');
  for (const k of ['name', 'description'] as const) if (k in doc && typeof doc[k] !== 'string') d.error('RESOLVER_INVALID', `${k} must be a string`, `#/${k}`);
  const sets = doc.sets ?? {};
  const mods = doc.modifiers ?? {};
  if (!isObject(sets)) d.error('RESOLVER_INVALID', 'sets must be an object', '#/sets');
  if (!isObject(mods)) d.error('RESOLVER_INVALID', 'modifiers must be an object', '#/modifiers');
  if (!Array.isArray(doc.resolutionOrder) || doc.resolutionOrder.length === 0) d.error('RESOLVER_INVALID', 'resolutionOrder must be a non-empty array', '#/resolutionOrder');

  const checkExtensions = (node: JsonObject, at: string) => {
    if ('$extensions' in node && !isObject(node.$extensions)) d.error('RESOLVER_INVALID', '$extensions must be an object keyed by vendor namespaces', `${at}/$extensions`);
  };
  const checkSet = (node: JsonValue, at: string, extra: string[] = []): node is JsonObject => {
    if (!isObject(node)) { d.error('RESOLVER_INVALID', 'a set must be an object', at); return false; }
    for (const k of Object.keys(node)) if (!SET_KEYS.has(k) && !extra.includes(k)) d.error('RESOLVER_INVALID', `unknown set property "${k}"`, `${at}/${k}`);
    if (!Array.isArray(node.sources)) d.error('RESOLVER_INVALID', 'a set must contain a sources array', `${at}/sources`);
    if ('description' in node && typeof node.description !== 'string') d.error('RESOLVER_INVALID', 'description must be a string', `${at}/description`);
    checkExtensions(node, at);
    return true;
  };
  const checkModifier = (node: JsonValue, at: string, extra: string[] = []): node is JsonObject => {
    if (!isObject(node)) { d.error('RESOLVER_INVALID', 'a modifier must be an object', at); return false; }
    for (const k of Object.keys(node)) if (!MODIFIER_KEYS.has(k) && !extra.includes(k)) d.error('RESOLVER_INVALID', `unknown modifier property "${k}"`, `${at}/${k}`);
    const ctx = node.contexts;
    if (!isObject(ctx)) d.error('RESOLVER_INVALID', 'a modifier must declare a contexts map', `${at}/contexts`);
    else {
      const n = Object.keys(ctx).length;
      if (n === 0) d.error('RESOLVER_INVALID', 'a modifier must not have an empty contexts map', `${at}/contexts`);
      else if (n === 1) d.error('RESOLVER_INVALID', 'a modifier must have two or more contexts; one context is equivalent to a set', `${at}/contexts`);
      for (const [c, v] of Object.entries(ctx)) if (!Array.isArray(v)) d.error('RESOLVER_INVALID', `context "${c}" must be an array of sources`, `${at}/contexts/${c}`);
      if ('default' in node && (typeof node.default !== 'string' || !Object.hasOwn(ctx, node.default))) d.error('RESOLVER_INVALID', `default ${JSON.stringify(node.default)} must be one of the contexts`, `${at}/default`);
    }
    if ('description' in node && typeof node.description !== 'string') d.error('RESOLVER_INVALID', 'description must be a string', `${at}/description`);
    checkExtensions(node, at);
    return true;
  };

  if (isObject(sets)) for (const [n, s] of Object.entries(sets)) checkSet(s, `#/sets/${n}`);
  if (isObject(mods)) for (const [n, m] of Object.entries(mods)) checkModifier(m, `#/modifiers/${n}`);

  // ---- external documents (loaded before resolution; resolution itself is synchronous and reproducible)
  const external = new Map<string, JsonValue>();
  const pending: Promise<void>[] = [];
  const collect = (v: JsonValue) => {
    if (isRefObject(v) && !v.$ref.startsWith('#')) {
      let url: URL;
      try { url = new URL(v.$ref, options.baseUrl ?? 'resolver:/'); } catch { d.error('RESOLVER_POINTER', `invalid reference URI ${JSON.stringify(v.$ref)}`); return; }
      const key = keyOf(url);
      if (external.has(key)) return;
      external.set(key, null);
      if (!options.loadDocument) { d.error('RESOLVER_LOAD', `external reference ${v.$ref} requires a document loader; only same-document references are enabled`); return; }
      if (options.isAllowed && !options.isAllowed(url)) { d.error('RESOLVER_FORBIDDEN_SOURCE', `source ${url.href} is not in the authorized catalog`); return; }
      pending.push(options.loadDocument(url).then((x) => { external.set(key, x); }, (e: Error) => { d.error('RESOLVER_LOAD', `could not load ${url.href}: ${e.message}`); }));
    }
    if (Array.isArray(v)) v.forEach(collect);
    else if (isObject(v)) Object.values(v).forEach(collect);
  };
  collect(doc);
  await Promise.all(pending);

  // ---- reference objects (§4.2)
  /** Applies the keys alongside $ref as shallow overrides (§4.2.2). */
  const extend = (target: JsonValue, ref: JsonObject): JsonValue => {
    const siblings = Object.entries(ref).filter(([k]) => k !== '$ref');
    if (!siblings.length) return target;
    if (!isObject(target)) { d.error('RESOLVER_POINTER', 'a reference with sibling overrides must point to an object'); return target; }
    return { ...target, ...Object.fromEntries(siblings) };
  };

  type Target = { value: JsonValue; at: string; doc: JsonValue };
  const deref = (ref: JsonObject & { $ref: string }, from: string, fromDoc: JsonValue): Target | null => {
    const [uri, frag = ''] = ref.$ref.split('#');
    let base: JsonValue = fromDoc;
    let docKey = 'self';
    if (uri) {
      const url = new URL(uri, options.baseUrl ?? 'resolver:/');
      docKey = keyOf(url);
      base = external.get(docKey) ?? null;
      if (base === null) return null; // already reported while loading
    }
    const segs = frag === '' || frag === '/' ? [] : parsePointer(`#${frag}`);
    if (segs === null) { d.error('RESOLVER_POINTER', `malformed JSON Pointer in ${JSON.stringify(ref.$ref)}`, from); return null; }
    if (docKey === 'self') {
      if (segs[0] === 'resolutionOrder') { d.error('RESOLVER_POINTER', 'a reference object must not point into resolutionOrder', from); return null; }
      const target = formatPointer(segs);
      if (segs.length === 0 || from === target || from.startsWith(`${target}/`)) { d.error('RESOLVER_CYCLE', `${ref.$ref} references a parent of the reference object`, from); return null; }
    }
    const r = evaluatePointer(base, segs);
    if (!r.found) { d.error('RESOLVER_POINTER', `${ref.$ref} does not resolve`, from); return null; }
    return { value: extend(r.value, ref), at: docKey === 'self' ? formatPointer(segs) : `${docKey}#${formatPointer(segs).slice(1)}`, doc: base };
  };

  /** Expands a sources array into token documents, inlining referenced sets. */
  const expandSources = (sources: JsonValue[], at: string, stack: string[], fromDoc: JsonValue): JsonObject[] => {
    const out: JsonObject[] = [];
    sources.forEach((src, i) => {
      const here = `${at}/${i}`;
      if (!isRefObject(src)) {
        if (!isObject(src)) d.error('RESOLVER_INVALID', 'a source must be a token document or a reference object', here);
        else out.push(src);
        return;
      }
      const t = deref(src, here, fromDoc);
      if (!t) return;
      if (/^#\/modifiers(\/|$)/.test(t.at)) { d.error('RESOLVER_POINTER', 'sets and modifiers must not reference a modifier', here); return; }
      if (stack.includes(t.at)) { d.error('RESOLVER_CYCLE', `circular reference: ${[...stack, t.at].join(' -> ')}`, here, [...stack, t.at]); return; }
      if (/^#\/sets\/[^/]+$/.test(t.at) || (isObject(t.value) && Array.isArray(t.value.sources) && !isTokenObject(t.value))) {
        if (isObject(t.value) && Array.isArray(t.value.sources)) out.push(...expandSources(t.value.sources, `${t.at}/sources`, [...stack, t.at], t.doc));
        return;
      }
      if (isRefObject(t.value)) { out.push(...expandSources([t.value], t.at, [...stack, t.at], t.doc)); return; }
      if (Array.isArray(t.value)) { out.push(...expandSources(t.value, t.at, [...stack, t.at], t.doc)); return; }
      if (!isObject(t.value)) { d.error('RESOLVER_INVALID', `${src.$ref} does not resolve to a token document`, here); return; }
      out.push(t.value);
    });
    return out;
  };

  const order: Item[] = [];
  const modifiers = new Map<string, Modifier>();
  const sourceMap = new Map<string, JsonObject[]>();
  const addModifier = (name: string, node: JsonObject, at: string) => {
    if (!isObject(node.contexts)) return;
    const contexts = new Map<string, JsonValue[]>();
    for (const [c, v] of Object.entries(node.contexts)) {
      if (!Array.isArray(v)) continue;
      contexts.set(c, v);
      sourceMap.set(`modifier:${name}/${c}`, expandSources(v, `${at}/contexts/${c}`, [at], doc));
    }
    modifiers.set(name, { name, contexts, contextAt: at, ...(typeof node.default === 'string' ? { default: node.default } : {}) });
  };
  if (isObject(mods)) for (const [n, m] of Object.entries(mods)) if (isObject(m)) addModifier(n, m, `#/modifiers/${n}`);

  const names = new Set<string>();
  const claim = (name: string, at: string) => {
    if (names.has(name)) d.error('RESOLVER_NAME', `name "${name}" is used more than once in resolutionOrder`, at);
    names.add(name);
  };
  if (Array.isArray(doc.resolutionOrder)) doc.resolutionOrder.forEach((item, i) => {
    const at = `#/resolutionOrder/${i}`;
    if (isRefObject(item)) {
      const m = /^#\/(sets|modifiers)\/([^/]+)$/.exec(item.$ref);
      if (!m) { d.error('RESOLVER_POINTER', 'a resolutionOrder reference must point to #/sets/<name> or #/modifiers/<name>', at); return; }
      const t = deref(item, at, doc);
      if (!t || !isObject(t.value)) return;
      const name = m[2].replace(/~1/g, '/').replace(/~0/g, '~');
      claim(name, at);
      if (m[1] === 'sets') {
        // Declared sets were validated above; re-check only when sibling keys override the target.
        if (Object.keys(item).length > 1 && !checkSet(t.value, at, ['$ref'])) return;
        sourceMap.set(`set:${name}`, Array.isArray(t.value.sources) ? expandSources(t.value.sources, `${t.at}/sources`, [t.at], doc) : []);
        order.push({ kind: 'set', name, at, node: t.value });
      } else {
        if (Object.keys(item).length > 1 && !checkModifier(t.value, at, ['$ref'])) return;
        if (item !== t.value && Object.keys(item).length > 1) addModifier(name, t.value, t.at);
        order.push({ kind: 'modifier', name, at, node: t.value });
      }
      return;
    }
    if (!isObject(item)) { d.error('RESOLVER_INVALID', 'resolutionOrder items must be reference objects or inline sets/modifiers', at); return; }
    if (typeof item.name !== 'string' || item.name === '') { d.error('RESOLVER_NAME', 'an inline set or modifier must have a name', `${at}/name`); return; }
    if (item.type !== 'set' && item.type !== 'modifier') { d.error('RESOLVER_INVALID', 'an inline item must have type "set" or "modifier"', `${at}/type`); return; }
    claim(item.name, at);
    if (item.type === 'set') {
      if (!checkSet(item, at, ['type', 'name'])) return;
      sourceMap.set(`set:${item.name}`, Array.isArray(item.sources) ? expandSources(item.sources, `${at}/sources`, [at], doc) : []);
      order.push({ kind: 'set', name: item.name, at, node: item });
    } else {
      if (!checkModifier(item, at, ['type', 'name'])) return;
      if (modifiers.has(item.name)) d.error('RESOLVER_NAME', `modifier name "${item.name}" conflicts with a declared modifier`, at);
      addModifier(item.name, item, at);
      order.push({ kind: 'modifier', name: item.name, at, node: item });
    }
  });

  return {
    ok: !d.hasErrors,
    diagnostics: d.list,
    ...(typeof doc.name === 'string' ? { name: doc.name } : {}),
    ...(typeof doc.description === 'string' ? { description: doc.description } : {}),
    order,
    modifiers,
    sources: sourceMap,
  };
}

/** Deep merge of token documents in order: later tokens replace earlier ones whole; groups merge (§6.2). */
export function mergeTokenDocuments(docs: readonly JsonObject[]): JsonObject {
  const merge = (into: JsonObject, from: JsonObject) => {
    for (const [k, v] of Object.entries(from)) {
      if (k === '$schema') continue;
      const prev = into[k];
      if (!k.startsWith('$') && isObject(prev) && isObject(v) && !isTokenObject(prev) && !isTokenObject(v)) merge(prev, v);
      else into[k] = structuredClone(v);
    }
  };
  const out: JsonObject = {};
  for (const doc of docs) merge(out, doc);
  return out;
}

export type ResolverInputs = Record<string, string>;

/**
 * Validates inputs (§5–§6.1): values must be strings; modifier names and context values match case-insensitively;
 * every modifier without a default needs an input. Returns the canonical inputs or the full list of problems.
 */
export function validateInputs(loaded: LoadedResolver, inputs: unknown): { inputs: ResolverInputs; diagnostics: Diagnostic[] } {
  const d = new Diagnostics();
  const canonical: ResolverInputs = {};
  if (!isObject(inputs as JsonValue)) {
    d.error('INPUT_INVALID', 'inputs must be a JSON-serializable object');
    return { inputs: canonical, diagnostics: d.list };
  }
  const byLower = new Map([...loaded.modifiers.keys()].map((n) => [n.toLowerCase(), n]));
  for (const [k, v] of Object.entries(inputs as JsonObject)) {
    if (typeof v !== 'string') { d.error('INPUT_INVALID', `input "${k}" must be a string, got ${JSON.stringify(v)}`); continue; }
    const name = byLower.get(k.toLowerCase());
    if (!name) { d.error('INPUT_UNKNOWN_MODIFIER', `unknown modifier "${k}"`); continue; }
    const ctx = [...loaded.modifiers.get(name)!.contexts.keys()].find((c) => c.toLowerCase() === v.toLowerCase());
    if (!ctx) { d.error('INPUT_UNKNOWN_CONTEXT', `invalid context "${v}" for modifier "${name}"`); continue; }
    canonical[name] = ctx;
  }
  for (const m of loaded.modifiers.values()) {
    if (canonical[m.name] !== undefined) continue;
    if (m.default !== undefined) canonical[m.name] = m.default;
    else if (!d.list.some((x) => x.message.includes(`"${m.name}"`))) d.error('INPUT_MISSING', `missing modifier "${m.name}"`);
  }
  return { inputs: canonical, diagnostics: d.list };
}

export interface ResolutionResult extends FormatResult {
  inputs: ResolverInputs;
  /** The flattened token document produced by the ordering stage, before alias resolution. */
  flattened: JsonObject;
}

/** Runs the resolution stages in order: input validation, ordering, aliases (§6). Throws DtcgError on invalid inputs. */
export function resolve(loaded: LoadedResolver, inputs: unknown = {}): ResolutionResult {
  if (!loaded.ok) throw new DtcgError(loaded.diagnostics);
  const v = validateInputs(loaded, inputs);
  if (v.diagnostics.some((x) => x.severity === 'error')) throw new DtcgError(v.diagnostics);
  const layers: JsonObject[] = [];
  for (const item of loaded.order) {
    const key = item.kind === 'set' ? `set:${item.name}` : `modifier:${item.name}/${v.inputs[item.name]}`;
    layers.push(...(loaded.sources.get(key) ?? []));
  }
  const flattened = mergeTokenDocuments(layers);
  // Aliases are resolved only now, against the final flattened structure (§6.3).
  const result = processTokens(flattened);
  return { ...result, inputs: v.inputs, flattened };
}

/** Every combination of contexts (the permutations a build can produce). */
export function permutations(loaded: LoadedResolver): ResolverInputs[] {
  let acc: ResolverInputs[] = [{}];
  for (const m of [...loaded.modifiers.values()].sort((a, b) => a.name.localeCompare(b.name))) {
    acc = acc.flatMap((a) => [...m.contexts.keys()].map((c) => ({ ...a, [m.name]: c })));
  }
  return acc;
}
