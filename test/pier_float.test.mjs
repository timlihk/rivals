// Harbour Pier: every drawn piece touches (within 5 cm) a chain of pieces, colliders or surfaces reaching
// the seabed / ground beneath it, apart from the explicit animated-life allow-list below.
import test from 'node:test';
import assert from 'node:assert/strict';
import { floatingGroups, allowedBy, fmtGroup } from './helpers/float_audit.mjs';

const GAP = 0.05;

const ALLOW = [
  // Animated harbour life (src/pier_life.js): wheeling seagulls (y 13..26), warm vapour / funnel smoke plumes,
  // and shader-expanded flags / pennants / windsock whose static geometry is collapsed at the pole tip.
  { file: 'pier_life.js', region: [-50, 2.0, -40, 48, 27.0, 35] },
];

const groups = await floatingGroups('pier', { gap: GAP });

test('pier: no drawn piece floats free of every support', () => {
  const floating = groups.filter((g) => !allowedBy(g, ALLOW));
  assert.deepEqual(floating.map(fmtGroup), [], `floating pieces:\n  ${floating.map(fmtGroup).join('\n  ')}`);
});

test('pier: the allow-list is still needed (each entry matches a floating group)', () => {
  for (const entry of ALLOW) {
    assert.ok(groups.some((g) => allowedBy(g, [entry])), `allow-list entry for ${entry.file} matches nothing; remove it`);
  }
});
