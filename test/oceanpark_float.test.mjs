// Headland Park (oceanpark): every drawn piece touches (within 5 cm) a chain of pieces, colliders or
// surfaces reaching the headland terrain / sea bed beneath it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { floatingGroups, allowedBy, fmtGroup } from './helpers/float_audit.mjs';

const GAP = 0.05;
const ALLOW = [];

const groups = await floatingGroups('oceanpark', { gap: GAP });

test('oceanpark: no drawn piece floats free of every support', () => {
  const floating = groups.filter((g) => !allowedBy(g, ALLOW));
  assert.deepEqual(floating.map(fmtGroup), [], `floating pieces:\n  ${floating.map(fmtGroup).join('\n  ')}`);
});
