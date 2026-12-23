// Hillside School: every drawn piece touches (within 5 cm) a chain of pieces, colliders or surfaces reaching
// the terraces / hillside beneath it, apart from the gulls wheeling over the sea allow-listed below.
import test from 'node:test';
import assert from 'node:assert/strict';
import { floatingGroups, allowedBy, fmtGroup } from './helpers/float_audit.mjs';

const GAP = 0.05;

const ALLOW = [
  // Animated gulls wheeling over the sea south of the lower deck (src/school_life.js buildLife).
  { file: 'school_life.js', region: [-46, 1.9, 149, 46, 32.1, 151] },
];

const groups = await floatingGroups('school', { gap: GAP });

test('school: no drawn piece floats free of every support', () => {
  const floating = groups.filter((g) => !allowedBy(g, ALLOW));
  assert.deepEqual(floating.map(fmtGroup), [], `floating pieces:\n  ${floating.map(fmtGroup).join('\n  ')}`);
});

test('school: the allow-list is still needed (each entry matches a floating group)', () => {
  for (const entry of ALLOW) {
    assert.ok(groups.some((g) => allowedBy(g, [entry])), `allow-list entry for ${entry.file} matches nothing; remove it`);
  }
});
