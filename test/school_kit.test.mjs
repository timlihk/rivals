// Round 3 dressing of Hillside School: the hall kit and the steel doors add drawn geometry only (the collider
// set is pinned), and the lamp list the shader loops over matches the list the fittings are built from.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildHallKit } from '../src/school_hallkit.js';
import { scSteelDoor } from '../src/school_props.js';
import { SC_LAMPS, SC_LIGHT_GLSL } from '../src/school_light.js';

const P = new Proxy({}, { get: (t, k) => ({ name: String(k) }) });
function recorder() {
  const out = { meshes: 0, solids: 0, drawn: [] };
  return Object.assign(out, {
    add() { out.meshes++; },
    box(mat, x, y, z, w, h, d, o = {}) {
      if (o.collide === false) { out.meshes++; out.drawn.push({ min: { x: x - w / 2, z: z - d / 2 }, max: { x: x + w / 2, y: y + h / 2, z: z + d / 2 } }); } else out.solids++;
    },
    collider() { out.solids++; },
  });
}

test('hall kit: drawn only, and nothing stands further than 0.3 m off the pool hall north wall', () => {
  const b = recorder();
  buildHallKit(b, P);
  assert.equal(b.solids, 0);
  assert.ok(b.meshes > 100);
  for (const bb of b.drawn) if (bb.min.x > 19 && bb.max.x < 28 && bb.max.y > 1) assert.ok(bb.max.z <= 23.4 + 0.3 + 0.02, 'locker depth ' + bb.max.z);
});

test('steel door: drawn only', () => {
  const b = recorder();
  scSteelDoor(b, P, 'x', 10, 1, 0, 0);
  assert.equal(b.solids, 0);
  assert.ok(b.meshes >= 10);
});

test('lamp shader list has one entry per fitting of the east half', () => {
  const n = SC_LAMPS.parapet.length + SC_LAMPS.bulkhead.length + SC_LAMPS.porch.length + SC_LAMPS.entrance.length + SC_LAMPS.ends.length + SC_LAMPS.store.length;
  assert.ok(SC_LIGHT_GLSL.includes(`SL[${n}]=vec4[${n}](`), 'array of ' + n);
  assert.equal((SC_LIGHT_GLSL.match(/vec4\(/g) || []).length >= n, true);
});
