// Nam Wai: every drawn piece touches (within 5 cm) a chain of pieces, colliders or surfaces reaching the
// terrain / ground beneath it, apart from the floating mooring buoys in the bay allow-listed below.
import test from 'node:test';
import assert from 'node:assert/strict';
import { floatingGroups, allowedBy, fmtGroup } from './helpers/float_audit.mjs';

const GAP = 0.05;

const ALLOW = [
  // Mooring buoys floating on the bay water surface (src/namwai_backdrop.js buildBoats) at water level y ~ 0.6.
  { file: 'namwai_backdrop.js', region: [-153, 0.45, -176, -76, 1.0, -151] },
];

const groups = await floatingGroups('namwai', { gap: GAP });

test('namwai: no drawn piece floats free of every support', () => {
  const floating = groups.filter((g) => !allowedBy(g, ALLOW));
  assert.deepEqual(floating.map(fmtGroup), [], `floating pieces:\n  ${floating.map(fmtGroup).join('\n  ')}`);
});

test('namwai: the allow-list is still needed (each entry matches a floating group)', () => {
  for (const entry of ALLOW) {
    assert.ok(groups.some((g) => allowedBy(g, [entry])), `allow-list entry for ${entry.file} matches nothing; remove it`);
  }
});
