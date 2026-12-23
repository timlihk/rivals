// Old Town: every drawn piece touches (within 5 cm) a chain of pieces, colliders or surfaces reaching the
// ground beneath it, apart from the explicit backdrop cypress and balcony-planter foliage allow-list below.
import test from 'node:test';
import assert from 'node:assert/strict';
import { floatingGroups, allowedBy, fmtGroup } from './helpers/float_audit.mjs';

const GAP = 0.05;

const ALLOW = [
  // Backdrop cypress rows (src/town_landscape.js hills) rooted at ground level y = 0 behind the outer house
  // rows, just beyond the z = +-60 ground collider skirt.
  { file: 'town_landscape.js', region: [-85, -0.1, -74, 85, 22, -58] },
  { file: 'town_landscape.js', region: [-85, -0.1, 58, 85, 22, 74] },
  // Outer trailing leaf icosahedrons on balcony terracotta pots and hanging window-box troughs
  // (src/town_dress.js pot / townBalcony): individual foliage blobs > 5 cm from the pot body.
  { file: ['town_dress.js', 'town_shapes.js'], region: [-38, 3.4, -12, -36.5, 4.0, -10.5] },
  { file: 'town_dress.js', region: [-19.5, 3.4, 15.0, -18.5, 4.0, 16.0] },
];

const groups = await floatingGroups('town', { gap: GAP });

test('town: no drawn piece floats free of every support', () => {
  const floating = groups.filter((g) => !allowedBy(g, ALLOW));
  assert.deepEqual(floating.map(fmtGroup), [], `floating pieces:\n  ${floating.map(fmtGroup).join('\n  ')}`);
});

test('town: the allow-list is still needed (each entry matches a floating group)', () => {
  for (const entry of ALLOW) {
    assert.ok(groups.some((g) => allowedBy(g, [entry])), `allow-list entry for ${entry.file} matches nothing; remove it`);
  }
});
