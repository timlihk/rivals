// The share link's /info request is bounded: a hung or failing one falls back to this page's own address.
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const { shareUrl } = await import('../src/lobby.js');
const saved = globalThis.location;
test.before(() => { globalThis.location = { origin: 'https://rivals.test' }; });
test.after(() => { globalThis.location = saved; });

test('a /info that never answers falls back to this page after the wait, and is aborted', async () => {
  let signal;
  const t0 = Date.now();
  const url = await shareUrl('ABCD', { ms: 80, fetchFn: (u, o) => { signal = o?.signal; return new Promise(() => {}); } });
  assert.equal(url, 'https://rivals.test/?join=ABCD');
  assert.ok(Date.now() - t0 < 1000);
  assert.equal(signal?.aborted, true);
});

test('a /info with LAN addresses gives the LAN link; an error or no addresses keeps this page', async () => {
  const ok = { json: async () => ({ port: 8123, addresses: ['192.168.1.5'] }) };
  assert.equal(await shareUrl('ABCD', { fetchFn: async () => ok }), 'http://192.168.1.5:8123/?join=ABCD');
  assert.equal(await shareUrl('ABCD', { fetchFn: async () => { throw new Error('offline'); } }), 'https://rivals.test/?join=ABCD');
  assert.equal(await shareUrl('ABCD', { fetchFn: async () => ({ json: async () => ({ port: 1, addresses: [] }) }) }), 'https://rivals.test/?join=ABCD');
});
