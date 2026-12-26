// Module switches and their append-only audit (DESIGN-05). One process owns the state: every change checks the
// revision it started from and is written before it is applied, so a failed write changes nothing.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isSwitches = (v) => isObject(v) && Object.values(v).every((x) => typeof x === 'boolean');
const isEntry = (e) => isObject(e) && typeof e.at === 'string' && typeof e.actor === 'string' && typeof e.moduleId === 'string'
  && (e.tenantId === null || typeof e.tenantId === 'string') && typeof e.before === 'boolean' && typeof e.after === 'boolean' && Number.isInteger(e.revision);
const isState = (s) => isObject(s) && Number.isInteger(s.revision) && s.revision >= 0 && isObject(s.switches) && isSwitches(s.switches.global)
  && isObject(s.switches.tenants) && Object.values(s.switches.tenants).every(isSwitches) && Array.isArray(s.audit) && s.audit.every(isEntry);

export class Conflict extends Error {}

const own = (o, key) => (Object.hasOwn(o, key) ? o[key] : undefined);

function store(initial, persist, now) {
  let state = initial;
  return {
    /** What authorizing needs: not the audit, which only grows. */
    current: () => structuredClone({ revision: state.revision, switches: state.switches }),
    /** The latest `limit` changes, newest first. */
    audit: (limit) => structuredClone(state.audit.slice(-limit).reverse()),
    /**
     * Switches one module globally (tenantId null) or for one tenant. `fallback` is what the module follows while
     * nobody switched it. A change to the value already in force records nothing.
     */
    set({ revision, moduleId, tenantId, enabled, actor, fallback }) {
      if (revision !== state.revision) throw new Conflict('the state changed');
      const next = structuredClone(state);
      let target = next.switches.global;
      if (tenantId !== null) {
        if (!Object.hasOwn(next.switches.tenants, tenantId)) next.switches.tenants[tenantId] = {};
        target = next.switches.tenants[tenantId];
      }
      const before = own(target, moduleId) ?? fallback;
      if (before === enabled) return;
      target[moduleId] = enabled;
      next.revision += 1;
      next.audit.push({ revision: next.revision, at: new Date(now()).toISOString(), actor, moduleId, tenantId, before, after: enabled });
      persist(next);
      state = next;
    },
  };
}

const empty = (switches) => ({ revision: 0, switches: { global: {}, tenants: {}, ...structuredClone(switches) }, audit: [] });

export const createMemoryStore = ({ switches = {}, now = Date.now } = {}) => store(empty(switches), () => {}, now);

/** `switches` only seeds a state that does not exist yet. A damaged file stops the start instead of being replaced. */
export function createFileStore(file, { switches = {}, now = Date.now } = {}) {
  let initial = empty(switches);
  if (existsSync(file)) {
    try { initial = JSON.parse(readFileSync(file, 'utf8')); } catch { initial = undefined; }
    if (!isState(initial)) throw new Error(`module state is damaged: ${file}`);
  }
  return store(initial, (next) => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
    renameSync(`${file}.tmp`, file);
  }, now);
}
