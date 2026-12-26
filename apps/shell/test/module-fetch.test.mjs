// The fetch a module receives, without a browser.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { moduleFetch } from '../src/module-fetch.ts';

const origin = 'http://shell.test';
const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; });

const setup = (status = 200) => {
  const sent = [];
  globalThis.fetch = async (request, init) => { sent.push({ request, signal: init.signal }); return new Response('{}', { status }); };
  const view = new AbortController();
  const calls = [];
  const get = moduleFetch({ apiBase: '/api/modules/countries', origin, contextId: 'c1', signal: view.signal, current: () => 'c1', expire: async () => calls.push('expire'), resync: async () => calls.push('resync') });
  return { get, sent, view, calls };
};

test('a Request keeps its method, headers, body and signal', async () => {
  const { get, sent } = setup();
  const own = new AbortController();
  await get(new Request(`${origin}/api/modules/countries/v1/x`, { method: 'POST', headers: { 'x-own': '1' }, body: 'data', signal: own.signal }));
  const [{ request, signal }] = sent;
  assert.equal(request.method, 'POST');
  assert.equal(request.headers.get('x-own'), '1');
  assert.equal(request.headers.get('x-gi-context'), 'c1');
  assert.equal(await request.text(), 'data');
  assert.equal(signal.aborted, false);
  own.abort();
  assert.equal(signal.aborted, true);
});

test('a path is resolved on the origin, init applies and the view signal cancels', async () => {
  const { get, sent, view } = setup();
  await get('/api/modules/countries/v1/x', { headers: { 'x-own': '2' } });
  assert.equal(sent[0].request.url, `${origin}/api/modules/countries/v1/x`);
  assert.equal(sent[0].request.headers.get('x-own'), '2');
  view.abort();
  assert.equal(sent[0].signal.aborted, true);
});

test('only the module API is reachable', async () => {
  const { get, sent } = setup();
  for (const url of ['/api/shell/context', 'https://other.test/api/modules/countries/v1/x', '/api/modules/countries/../../shell/context']) await assert.rejects(get(url), TypeError);
  assert.equal(sent.length, 0);
});

test('an ended session yields no data', async () => {
  const { get, calls } = setup(401);
  await assert.rejects(get('/api/modules/countries/v1/x'), { name: 'AbortError' });
  assert.deepEqual(calls, ['expire']);
});
