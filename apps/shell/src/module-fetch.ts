/** fetch of one module: its own API only, tagged with the context; a stale or ended session never yields data. */
export function moduleFetch({ apiBase, origin, contextId, signal, current, expire, resync }: {
  apiBase: string;
  origin: string;
  contextId: string;
  /** Ends with the module's view. */
  signal: AbortSignal;
  /** Context id of the session on screen now. */
  current: () => string | undefined;
  expire: () => Promise<unknown>;
  resync: () => Promise<unknown>;
}): typeof fetch {
  const stale = () => new DOMException('session context ended', 'AbortError');
  return async (input, init) => {
    // A Request keeps its method, headers, body and signal; `init` overrides them, as with fetch.
    const request = new Request(input instanceof Request ? input : new URL(input, origin), init);
    const url = new URL(request.url);
    if (url.origin !== origin || !url.pathname.startsWith(`${apiBase}/`)) throw new TypeError('outside the module API');
    request.headers.set('x-gi-context', contextId);
    const r = await fetch(request, { signal: AbortSignal.any([request.signal, signal]) });
    if (r.status === 401) { await expire(); throw stale(); }
    if (r.status === 409 || r.status === 403) { await resync(); if (current() !== contextId || r.status === 409) throw stale(); }
    if (signal.aborted || current() !== contextId) throw stale();
    return r;
  };
}
