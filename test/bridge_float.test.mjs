// Iron Bridge: every drawn piece touches (within 5 cm) a chain of pieces, colliders or surfaces reaching
// the river bed / banks / deck beneath it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { floatingGroups, allowedBy, fmtGroup } from './helpers/float_audit.mjs';

const GAP = 0.05;
const ALLOW = [];

const groups = await floatingGroups('bridge', { gap: GAP });

test('bridge: no drawn piece floats free of every support', () => {
  const floating = groups.filter((g) => !allowedBy(g, ALLOW));
  assert.deepEqual(floating.map(fmtGroup), [], `floating pieces:\n  ${floating.map(fmtGroup).join('\n  ')}`);
});
