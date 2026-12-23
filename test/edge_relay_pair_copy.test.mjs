// The Worker is deployed from the edge/ directory alone, so it carries its own copy of the pairing
// rules. This keeps that copy identical to the one the Node relay uses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('edge/src/relay_pair.cjs is byte-identical to src/relay_pair.cjs', () => {
  const a = readFileSync(new URL('../src/relay_pair.cjs', import.meta.url));
  const b = readFileSync(new URL('../edge/src/relay_pair.cjs', import.meta.url));
  assert.ok(a.equals(b), 'copy src/relay_pair.cjs to edge/src/relay_pair.cjs');
});
