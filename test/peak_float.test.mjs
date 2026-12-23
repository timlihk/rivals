// The Peak: nothing drawn above the summit plaza (y = 16) hangs in the air. Every drawn piece at plaza level
// and above must touch (within 5 cm) a chain of pieces or colliders that reaches down to the plaza or below:
// a floor, a wall, a beam, a hanger rod. Regression for the owner's report of boxes floating on top of the
// West Lookout (the brass marker on the Top Viewing Deck hung 1 m over the open deck), and for the fittings
// found by the same audit (shed signs, sprinkler mains, tram grab rails, the lookout sign).
import test from 'node:test';
import assert from 'node:assert/strict';
import { floatingGroups, allowedBy } from './helpers/float_audit.mjs';
import { PEAK_LEVELS as L } from '../src/peak_config.js';

const GAP = 0.05;

// Legitimate overhangs the audit cannot see the support of. Each entry: the only file that drew the group and
// the region [x0, y0, z0, x1, y1, z1] the whole group must lie in.
const ALLOW = [
  // Banyan aerial roots along Lugard Walk (src/peak_walk.js banyanTree): thin rods hanging from the canopy of
  // the tree above them; the canopy is foliage, which the audit leaves out.
  { file: 'peak_walk.js', region: [-104, L.plazaY + 1.5, -58.5, 101, L.plazaY + 4.5, -57.5] },
];

const groups = await floatingGroups('peak', { minY: L.plazaY + GAP, gap: GAP });
const fmt = (g) => `${g.sites.join(', ')} at x ${g.box.minX.toFixed(2)}..${g.box.maxX.toFixed(2)} `
  + `y ${g.box.minY.toFixed(2)}..${g.box.maxY.toFixed(2)} z ${g.box.minZ.toFixed(2)}..${g.box.maxZ.toFixed(2)}`;

test('peak: no drawn piece at plaza level or above floats free of every support', () => {
  const floating = groups.filter((g) => !allowedBy(g, ALLOW));
  assert.deepEqual(floating.map(fmt), [], `floating pieces:\n  ${floating.map(fmt).join('\n  ')}`);
});

test('peak: the brass marker on the Top Viewing Deck stands on the plinth', () => {
  const onDeck = groups.filter((g) => g.box.minY > L.topDeckY && g.files.includes('peak_buildings.js'));
  assert.deepEqual(onDeck.map(fmt), []);
});

test('peak: the allow-list is still needed (each entry matches a floating group)', () => {
  for (const entry of ALLOW) {
    assert.ok(groups.some((g) => allowedBy(g, [entry])), `allow-list entry for ${entry.file} matches nothing; remove it`);
  }
});
