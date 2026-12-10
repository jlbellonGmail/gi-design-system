// Runs the development branding API in its own process. Compiling a theme (64 context permutations) and loading
// PGlite are CPU-bound; inside the dev server they blocked the static files the engine and pilot tests load.
// Listens on an ephemeral loopback port and reports it to the parent (scripts/dev-server.mjs) over IPC.
import { createServer } from 'node:http';
import { handle } from './branding-api.mjs';

const server = createServer((req, res) => {
  handle(req, res, new URL(req.url, 'http://127.0.0.1')).catch((e) => { console.error(e); if (!res.headersSent) res.writeHead(500); res.end('error'); });
});
// Idle keep-alive sockets outlive the proxy pool's 60 s idle timeout (scripts/dev-server.mjs).
server.keepAliveTimeout = 120_000;
server.headersTimeout = 125_000;
server.listen(0, '127.0.0.1', () => process.send?.({ port: server.address().port }));
process.on('disconnect', () => process.exit(0));
