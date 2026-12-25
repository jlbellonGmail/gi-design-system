// Server-side sessions of the Shell. The browser holds only an opaque random id; the provider credential and the
// active tenant live here. In memory: a restart signs everyone out (development server).
import { randomBytes, randomUUID } from 'node:crypto';

export function createSessionStore({ idleSeconds = 1800, maxSeconds = 28_800, limit = 1000, now = Date.now, onExpire = () => {} } = {}) {
  // A value such as "30m" would be NaN and no session would ever go idle: refuse to start instead.
  if (!(Number.isFinite(idleSeconds) && idleSeconds > 0)) throw new RangeError('idle timeout (GI_SHELL_IDLE_SECONDS) must be a positive number of seconds');
  const sessions = new Map();
  const expired = (s) => now() - s.seenAt > idleSeconds * 1000 || now() >= s.expiresAt;
  const drop = (id) => {
    const s = sessions.get(id);
    if (s) { sessions.delete(id); onExpire(s); } // the provider session is ended too, not only forgotten
  };
  return {
    idleSeconds,
    create({ credential, maxAgeSeconds, ...data }) {
      while (sessions.size >= limit) drop(sessions.keys().next().value);
      const id = randomBytes(32).toString('base64url');
      const life = Math.min(maxSeconds, maxAgeSeconds > 0 ? maxAgeSeconds : maxSeconds);
      const session = { id, credential, ...data, contextId: randomUUID(), seenAt: now(), expiresAt: now() + life * 1000 };
      sessions.set(id, session);
      return session;
    },
    /** `touch: false` asks without counting as activity (the page's expiry check must not keep a session alive). */
    get(id, { touch = true } = {}) {
      const s = id ? sessions.get(id) : undefined;
      if (!s) return undefined;
      if (expired(s)) { drop(id); return undefined; }
      if (touch) s.seenAt = now();
      return s;
    },
    newContext(session) { session.contextId = randomUUID(); },
    /** Removes without calling onExpire: the caller already ended the provider session. */
    delete(id) { sessions.delete(id); },
    drop,
    sweep() { for (const [id, s] of sessions) if (expired(s)) drop(id); },
    get size() { return sessions.size; },
  };
}
