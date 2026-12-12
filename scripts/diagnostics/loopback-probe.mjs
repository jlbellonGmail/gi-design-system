// Loopback control probe (environment diagnostics, not a gate): a trivial HTTP server on its own port, pinged every
// 500 ms; logs each request over 1 s and a per-minute summary. Run it beside the gates to correlate local timeouts
// with measured stalls (docs/ROADMAP.md, "Pausas del loopback local").  node scripts/diagnostics/loopback-probe.mjs <log>
import { createServer } from 'node:http';
import { appendFileSync } from 'node:fs';
const log = process.argv[2];
const srv = createServer((_, res) => res.end('ok')).listen(0, '127.0.0.1', () => {
  const { port } = srv.address();
  appendFileSync(log, `start ${new Date().toISOString()} port ${port}\n`);
  let n = 0, slow = 0;
  setInterval(async () => {
    const t = performance.now();
    try { await (await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(60_000) })).text(); } catch (e) { appendFileSync(log, `${new Date().toISOString()} error ${e.name}\n`); }
    const ms = performance.now() - t; n++;
    if (ms > 1000) { slow++; appendFileSync(log, `${new Date().toISOString()} stall ${Math.round(ms)} ms\n`); }
  }, 500);
  setInterval(() => appendFileSync(log, `${new Date().toISOString()} summary pings=${n} stalls>1s=${slow}\n`), 60_000);
});
