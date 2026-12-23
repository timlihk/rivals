// A short run of tools/net-fuzz.mjs in every `npm test`: random and mutated messages through the browser's
// message checks, and hostile traffic against a private server.js (the full tool runs longer: see its header).
import test from 'node:test';
import assert from 'node:assert/strict';
import { freePort } from '../tools/net-lib.mjs';
import { fuzzRelay } from '../tools/net-fuzz.mjs';
import { fuzzClient } from '../tools/net-fuzz-client.mjs';

test('client message checks survive 5,000 fuzzed messages', () => {
  const r = fuzzClient({ cases: 5000, seed: 21 });
  assert.equal(r.errorCount, 0, JSON.stringify(r.errors[0]));
  assert.equal(r.grewCount, 0, JSON.stringify(r.grew[0]));
});

test('the relay survives three seconds of hostile traffic and still serves a fresh visitor', { timeout: 60000 }, async () => {
  const port = await freePort({ env: 'RIVALS_FUZZ_PORT', avoid: [8080] });
  const r = await fuzzRelay({ port, secs: 3, seed: 5, settleMs: 1500 });
  assert.equal(r.crashed, null, r.stderr);
  assert.equal(r.healthyAfter, true);
  assert.deepEqual(r.leaks, []);
  assert.ok(r.honest.share >= 0.9, JSON.stringify(r.honest));
  assert.ok(Object.values(r.attacks).reduce((a, b) => a + b, 0) > 50, JSON.stringify(r.attacks));
});
