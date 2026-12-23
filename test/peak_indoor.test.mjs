// The Peak's indoor lamp light (src/peak_indoor.js): fittings sit inside their rooms under the ceiling, never
// in a stairwell, and the shader covers every room.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PEAK_ROOMS, PEAK_INDOOR_GLSL } from '../src/peak_indoor.js';

const WELLS = [
  [-48.0, -44.0, -2.2, 5.2], [-52.3, -48.7, -12.4, -4.8], [-32.3, -28.7, -5.2, 2.4],
  [33.1, 36.9, 0.3, 7.7], [29.2, 32.8, -20.8, -13.3], [39.2, 42.8, 0.5, 8.7],
];

test('peak indoor: every fitting is inside its room, just under the ceiling', () => {
  for (const { box: [x0, x1, y0, y1, z0, z1], lamps } of PEAK_ROOMS) {
    assert.ok(lamps.length >= 6, 'a room has at least six fittings');
    for (const [x, y, z, s] of lamps) {
      assert.ok(x > x0 + 1 && x < x1 - 1 && z > z0 + 1 && z < z1 - 1, `fitting ${x},${z} inside the room`);
      assert.ok(y > y1 - 0.6 && y < y1, `fitting at ${y} just under the ceiling ${y1}`);
      assert.ok(y > y0 + 3, 'above head height');
      assert.ok(s > 0);
    }
  }
});

test('peak indoor: no fitting hangs in a stairwell of its own ceiling', () => {
  const own = [[0], [1, 2], [3], [4, 5], []]; // wells in each room's ceiling (index into WELLS)
  PEAK_ROOMS.forEach(({ lamps }, i) => {
    for (const [x, , z] of lamps) {
      for (const w of own[i]) {
        const [x0, x1, z0, z1] = WELLS[w];
        assert.ok(x + 1.2 < x0 || x - 1.2 > x1 || z + 0.25 < z0 || z - 0.25 > z1, `room ${i} fitting ${x},${z} clear of well ${w}`);
      }
    }
  });
});

test('peak indoor: the shader has one branch and one lamp array per room', () => {
  assert.match(PEAK_INDOOR_GLSL, /float pkLampIn\(vec3 p,vec3 n\)/);
  assert.equal((PEAK_INDOOR_GLSL.match(/const vec4 LP\[/g) || []).length, PEAK_ROOMS.length);
  for (const r of PEAK_ROOMS) assert.ok(PEAK_INDOOR_GLSL.includes(`vec4 LP[${r.lamps.length}]`));
});
