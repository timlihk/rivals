import test from 'node:test';
import assert from 'node:assert/strict';
import { TOWN_WET, levelAt, groundFields, pavingWet } from '../src/town_wet.js';
import { TOWN_SUN } from '../src/town_sun.js';

test('the kerb channel and the drains lie below the open carriageway; the level stays in range', () => {
  let open = 0, gutter = 0, n = 0;
  for (let x = 12; x < 60; x += 0.7) { open += levelAt(x, 2.2); gutter += levelAt(x, 4.95); n++; }
  assert.ok(gutter / n < open / n - 0.15, `gutter ${gutter / n} open ${open / n}`);
  assert.ok(gutter / n < TOWN_WET.rainLine, 'water stands in the channel in full rain');
  assert.ok(open / n > TOWN_WET.rainLine, 'the crown of the road is wet, not flooded');
  assert.ok(levelAt(14, 4.7) < levelAt(21, 4.7), 'a drain is the low point of its gutter');
  for (let i = 0; i < 400; i++) { const l = levelAt((i * 37) % 128 - 64, (i * 91) % 88 - 44); assert.ok(l >= 0 && l <= 1); }
});

test('the shade bake follows the sun: ground behind a wall is dark, ground in front of it is lit', () => {
  const bounds = { minX: -20, maxX: 20, minZ: -20, maxZ: 20 }, cell = 0.2, w = 200, h = 200;
  const wall = { minX: -0.3, maxX: 0.3, minZ: -6, maxZ: 6, minY: 0, maxY: 6 };
  const { level, shade } = groundFields([wall, { minX: 5, maxX: 9, minZ: 5, maxZ: 9, minY: 3, maxY: 3.3 }], bounds, w, h, cell);
  const at = (x, z) => shade[Math.floor((z - bounds.minZ) / cell) * w + Math.floor((x - bounds.minX) / cell)];
  const [sx, , sz] = TOWN_SUN.dir, l = Math.hypot(sx, sz);
  assert.equal(at((-sx / l) * 5, (-sz / l) * 5), 255, 'five metres down-sun of a six-metre wall');
  assert.equal(at((sx / l) * 5, (sz / l) * 5), 0, 'up-sun of it');
  assert.equal(at(-15, 15), 0, 'open ground');
  assert.equal(level.length, w * h);
});

test('the paving block keeps its anchors and reads no noise of its own', () => {
  assert.match(pavingWet, /#include <lights_physical_fragment>\s*$/);
  assert.match(pavingWet, /wetBands\(/);
  assert.doesNotMatch(pavingWet, /pn\(|wxNoise\(|texture2D\(/);
});
