// Hong Kong Central: every drawn piece touches (within 5 cm) a chain of pieces, colliders or surfaces
// reaching the ground beneath it, apart from the outer tree-foliage leaf cards allow-listed below.
import test from 'node:test';
import assert from 'node:assert/strict';
import { floatingGroups, allowedBy, fmtGroup } from './helpers/float_audit.mjs';

const GAP = 0.05;

const ALLOW = [
];

const groups = await floatingGroups('hkcentral', { gap: GAP });

test('hkcentral: no drawn piece floats free of every support', () => {
  const floating = groups.filter((g) => !allowedBy(g, ALLOW));
  assert.deepEqual(floating.map(fmtGroup), [], `floating pieces:\n  ${floating.map(fmtGroup).join('\n  ')}`);
});

test('hkcentral: the allow-list is still needed (each entry matches a floating group)', () => {
  for (const entry of ALLOW) {
    assert.ok(groups.some((g) => allowedBy(g, [entry])), `allow-list entry for ${entry.file} matches nothing; remove it`);
  }
});
