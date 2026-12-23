// The halls' wall trim (src/school_halltrim.js): drawn only, on the outside of the walls it belongs to, and
// the same on both halls.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildHallTrim } from '../src/school_halltrim.js';
import { scMaterials } from '../src/school_look.js';
import { SC_HALL, SC_HALL_TRIM } from '../src/school_config.js';

const M = new Proxy({}, { get: (t, k) => (k === 'tick' ? () => {} : new THREE.MeshStandardMaterial()) });
const P = scMaterials(M);
const [x0, x1, z0, z1] = SC_HALL.rect, T = SC_HALL_TRIM, d = SC_HALL.doors;
const EPS = 1e-6, PROUD = 0.3;   // no piece stands further out than this
// the west hall stands at x0..x1, the east twin at -x1..-x0; inner is the wall towards the middle of the deck
const halls = [
  { name: 'west', lo: x0, hi: x1, inner: x1, outer: x0, north: d.north },
  { name: 'east', lo: -x1, hi: -x0, inner: -x1, outer: -x0, north: [-d.north[1], -d.north[0]] },
];

// every box the trim adds, as [x0, y0, z0, x1, y1, z1]
function trimBoxes() {
  const boxes = [];
  let colliders = 0, solid = 0;
  const b = {
    add: (mat, geo) => { geo.computeBoundingBox(); const q = geo.boundingBox; boxes.push([q.min.x, q.min.y, q.min.z, q.max.x, q.max.y, q.max.z]); },
    box: (mat, x, y, z, w, h, dpt, o = {}) => { if (o.collide !== false) solid++; boxes.push([x - w / 2, y - h / 2, z - dpt / 2, x + w / 2, y + h / 2, z + dpt / 2]); },
    collider: () => { colliders++; },
  };
  buildHallTrim(b, P);
  return { boxes, colliders, solid };
}
const hallOf = (bx0, bx1) => halls.find((h) => bx1 > h.lo - 0.5 && bx0 < h.hi + 0.5);

test('the trim only draws: no collider and no solid box', () => {
  const { colliders, solid } = trimBoxes();
  assert.equal(colliders, 0);
  assert.equal(solid, 0);
});

test('every piece stands outside the hall it is on, proud of the wall face', () => {
  const { boxes } = trimBoxes();
  assert.ok(boxes.length > 0);
  for (const [bx0, by0, bz0, bx1, by1, bz1] of boxes) {
    assert.ok(by0 >= SC_HALL.y0 - EPS && by1 <= SC_HALL.y1 + EPS, `piece leaves the wall's height: y ${by0}..${by1}`);
    const h = hallOf(bx0, bx1);
    assert.ok(h, `piece belongs to no hall: x ${bx0}..${bx1}`);
    // within a few centimetres of the wall faces, never past the south end of the wall
    const onWall = bx0 >= h.lo - PROUD && bx1 <= h.hi + PROUD && bz0 >= z0 - PROUD && bz1 <= z1 + EPS;
    assert.ok(onWall, `piece is not on a wall of the ${h.name} hall: x ${bx0}..${bx1}, z ${bz0}..${bz1}`);
    // and never in the hall's interior (the bug this guards: trim built on the wrong side of the wall)
    const inside = bx1 > h.lo + EPS && bx0 < h.hi - EPS && bz1 > z0 + EPS && bz0 < z1 - EPS;
    assert.ok(!inside, `piece reaches into the ${h.name} hall: x ${bx0}..${bx1}`);
  }
});

test('both halls are trimmed the same way', () => {
  const { boxes } = trimBoxes();
  const count = (h) => boxes.filter(([bx0, , , bx1]) => hallOf(bx0, bx1) === h).length;
  assert.equal(count(halls[0]), count(halls[1]));
  assert.ok(count(halls[0]) > 60, 'plinth, pilasters, courses and vents on the three walls of a hall');
});

test('the plinth stops at the doors', () => {
  const { boxes } = trimBoxes();
  const plinth = boxes.filter(([, by0, , , by1]) => by0 < EPS && by1 > T.plinth - EPS);
  assert.equal(plinth.length, 12, 'two plinth lengths on each of the three walls of both halls');
  for (const [bx0, , bz0, bx1, , bz1] of plinth) {
    const h = hallOf(bx0, bx1);
    const on = (x) => bx0 - 1e-3 <= x && x <= bx1 + 1e-3;
    const onInner = on(h.inner), onOuter = on(h.outer);
    const alongX = bz1 - bz0 < bx1 - bx0;   // the north wall runs along x, the inner and outer walls along z
    const [g0, g1] = alongX ? h.north : onInner ? d.inside : d.outer;   // the door of the wall it is on
    const lo = alongX ? bx0 : bz0, hi = alongX ? bx1 : bz1;
    assert.ok(hi <= g0 + EPS || lo >= g1 - EPS, `plinth crosses the door ${g0}..${g1} (${lo}..${hi})`);
  }
});
