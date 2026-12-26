// The practice yard's pure rules (src/practice_yard.js, src/config_practice.js): where the targets stand and the drills.
import test from 'node:test';
import assert from 'node:assert/strict';
import { YARD } from '../src/config_practice.js';
import { yardPosts, yardLayout, yardProbe, yardStart, layoutScore, FULL_SCORE, faceYaw, stepWalk, DRILL_IDS, newDrillRun, noteDown, noteFlight, drillProgress, nextDrill, drillsLeft } from '../src/practice_yard.js';
import { CAREER_TEXT } from '../src/text_career.js';

const flat = () => 0; // open, level ground everywhere
const origin = { x: 10, y: 0, z: -4 };

test('on open ground every target gets its post, in front of the player, at its distance', () => {
  const yaw = 0.7, posts = yardPosts(origin, yaw, flat);
  assert.equal(posts.length, YARD.targets.length);
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  posts.forEach((p, i) => {
    const T = YARD.targets[i], dx = p.x - origin.x, dz = p.z - origin.z;
    assert.ok(Math.abs(dx * fx + dz * fz - T.dist) < 1e-6, 'forward distance of target ' + i);
    assert.equal(p.walk > 0, T.walk > 0);
    assert.ok(Math.abs(Math.hypot(p.bx - p.ax, p.bz - p.az) - 2 * (T.walk || 0)) < 1e-6, 'the walk is twice its half length');
  });
  assert.ok(posts.some((p) => p.walk > 0) && posts.some((p) => !p.walk), 'standing and walking targets');
  assert.ok(posts.some((p) => Math.hypot(p.x - origin.x, p.z - origin.z) >= YARD.drill.far), 'one target is far enough for the far drill');
});

test('a wall ahead turns the whole yard to where there is room', () => {
  const yaw = 0, open = (x, z) => (x - origin.x > 1 ? 0 : null); // only the player's right-hand side (+x) is usable
  const posts = yardPosts(origin, yaw, open);
  assert.ok(posts.length >= 3, 'most targets still find a post: ' + posts.length);
  for (const p of posts) assert.ok(p.x - origin.x > 1 && p.ax - origin.x > 1 && p.bx - origin.x > 1);
  const L = yardLayout(origin, yaw, open);
  assert.deepEqual(L.posts, posts);
  assert.ok(-Math.sin(L.yaw) > 0.4, 'the facing it reports leans to the open side, so the player can be turned to the targets');
  assert.equal(yardLayout(origin, 0.3, () => 0).yaw, 0.3, 'open ground: no turn');
});

test('nowhere to stand: no posts, and a blocked walk becomes a standing target', () => {
  assert.deepEqual(yardPosts(origin, 0, () => null), []);
  const narrow = (x, z) => (Math.abs(x - origin.x) < 3.4 ? 0 : null); // a lane 6.8 m wide straight ahead
  const posts = yardPosts(origin, 0, narrow);
  for (const p of posts) assert.ok(Math.abs(p.ax - origin.x) < 3.4 && Math.abs(p.bx - origin.x) < 3.4);
});

test('a post takes the height of its ground', () => {
  const posts = yardPosts(origin, 0, (x, z) => 2.5);
  assert.ok(posts.every((p) => p.y === 2.5));
});

test('faceYaw turns a target to look at a point', () => {
  const yaw = faceYaw({ x: 0, z: 0 }, { x: 0, z: -5 });
  assert.ok(Math.abs(-Math.sin(yaw) - 0) < 1e-9 && Math.abs(-Math.cos(yaw) - -1) < 1e-9);
});

test('a walking target goes to and fro between its ends, and turns at a wall', () => {
  const post = { ax: 0, az: 0, bx: 4, bz: 0, walk: 2 };
  let s = { dir: 1 }, x = 0;
  const seen = new Set();
  for (let i = 0; i < 400; i++) { const o = stepWalk(post, s, x, 0, false); s = o.state; x += o.vx * 0.05; seen.add(s.dir); assert.ok(x > -0.5 && x < 4.5); assert.ok(Math.abs(Math.hypot(o.vx, o.vz) - YARD.walkSpeed) < 1e-9); }
  assert.deepEqual([...seen].sort(), [-1, 1]);
  assert.equal(stepWalk(post, { dir: 1 }, 2, 0, true).state.dir, -1, 'blocked: it turns round');
});

test('drills: counts move with what was knocked down', () => {
  let r = newDrillRun();
  assert.deepEqual(drillProgress('down3', r), { have: 0, need: YARD.drill.downs, done: false });
  r = noteDown(r, { weapon: 'ar', dist: 8 });
  r = noteDown(r, { weapon: 'ar', dist: 9, head: true });
  assert.equal(drillProgress('down3', r).have, 2);
  assert.ok(drillProgress('head', r).done);
  assert.ok(!drillProgress('mover', r).done && !drillProgress('far', r).done);
  r = noteDown(r, { weapon: 'shotgun', dist: YARD.drill.far + 1, walk: true });
  assert.ok(drillProgress('down3', r).done && drillProgress('mover', r).done && drillProgress('far', r).done);
  assert.deepEqual(drillProgress('guns3', r), { have: 2, need: YARD.drill.guns, done: false });
  r = noteDown(r, { weapon: 'sniper', dist: 5 });
  assert.ok(drillProgress('guns3', r).done);
  assert.equal(drillProgress('down3', r).have, YARD.drill.downs, 'never more than needed');
});

test('drills: the drone drill counts seconds in the air; nothing is mutated', () => {
  const r0 = newDrillRun(), r1 = noteFlight(r0, YARD.drill.droneS / 2), r2 = noteFlight(r1, YARD.drill.droneS);
  assert.equal(r0.flew, 0);
  assert.ok(!drillProgress('drone', r1).done && drillProgress('drone', r2).done);
  assert.deepEqual(drillProgress('nonsense', r2), { have: 0, need: 0, done: false });
  assert.equal(noteFlight(r0, NaN).flew, 0);
});

test('the next drill is the first one not done yet; with everything done there is none', () => {
  assert.equal(nextDrill({}), DRILL_IDS[0]);
  assert.equal(nextDrill({ [DRILL_IDS[0]]: 1 }), DRILL_IDS[1]);
  const all = Object.fromEntries(DRILL_IDS.map((id) => [id, 1]));
  assert.equal(nextDrill(all), null);
  assert.equal(drillsLeft(all), 0); assert.equal(drillsLeft({}), DRILL_IDS.length);
  assert.equal(nextDrill({}, { drone: false }), DRILL_IDS[0]);
  const butDrone = Object.fromEntries(DRILL_IDS.filter((id) => id !== 'drone').map((id) => [id, 1]));
  assert.equal(nextDrill(butDrone, { drone: false }), null, 'no drone drill where gadgets are off');
});

test('every drill has words in both languages', () => {
  for (const lang of ['en', 'zh']) {
    for (const id of DRILL_IDS) assert.ok(CAREER_TEXT[lang]['yard.d.' + id], lang + ' drill ' + id);
    for (const k of ['yard.title', 'yard.done', 'yard.all', 'yard.weapon', 'yard.enter', 'yard.enterDesc', 'yard.banner', 'yard.bannerSub', 'yard.saved']) assert.ok(CAREER_TEXT[lang][k], lang + ' ' + k);
  }
});

// ---- placement rules added for the maps with little room (test/practice_yard_maps.test.mjs runs them on every map) ----
test('a walk with something in the middle of it is not walked', () => {
  const T4 = YARD.targets.findIndex((t) => t.walk > 0), T = YARD.targets[T4], o = { x: 0, y: 0, z: 0 };
  // along every walk the layout hands out, a target can stand at each step and no step is too high
  const sound = (posts, probe) => {
    for (const p of posts.filter((q) => q.walk > 0)) {
      let last = null;
      for (let i = 0; i <= 40; i++) {
        const h = probe(p.ax + ((p.bx - p.ax) * i) / 40, p.az + ((p.bz - p.az) * i) / 40);
        assert.notEqual(h, null, 'a walk crosses a spot nobody can stand on');
        assert.ok(last === null || Math.abs(h - last) < 0.3, 'a walk crosses a step');
        last = h;
      }
    }
  };
  // a post 0.6 m wide stands 1 m to the right of the first walker's middle
  const hole = (x, z) => (Math.abs(x - (T.side + 1)) < 0.3 && Math.abs(-z - T.dist) < 0.3 ? null : 0);
  assert.notDeepEqual(yardLayout(o, 0, hole), yardLayout(o, 0, () => 0), 'the yard is not laid out as on open ground');
  sound(yardPosts(o, 0, hole), hole);
  // a step in the ground too high to walk over, across the walks
  const step = (x) => (x > T.side + 0.5 ? 0.6 : 0);
  sound(yardPosts(o, 0, step), step);
  assert.ok(yardPosts(o, 0, step).length >= YARD.minPosts);
});

test('no two targets share a place', () => {
  const o = { x: 0, y: 0, z: 0 }, posts = yardPosts(o, 0, () => 0);
  for (let i = 0; i < posts.length; i++) for (let j = i + 1; j < posts.length; j++) {
    for (let a = 0; a <= 8; a++) for (let b = 0; b <= 8; b++) {
      const P = posts[i], Q = posts[j];
      const d = Math.hypot(P.ax + ((P.bx - P.ax) * a) / 8 - Q.ax - ((Q.bx - Q.ax) * b) / 8, P.az + ((P.bz - P.az) * a) / 8 - Q.az - ((Q.bz - Q.az) * b) / 8);
      assert.ok(d >= 1, `targets ${i} and ${j} come within ${d.toFixed(2)} m`);
    }
  }
});

// a physics stand-in: flat ground at 0, one box; the calls yardProbe makes
function fakePhysics(box) {
  const inBox = (x, z) => !!box && x > box.minX && x < box.maxX && z > box.minZ && z < box.maxZ;
  return {
    raycast(x, y, z, dx, dy, dz, max, hit) { const top = inBox(x, z) ? box.maxY : 0; if (y - top > max) return false; hit.t = y - top; return true; },
    boxFree(x, y, z, r, h) { return !box || x + r <= box.minX || x - r >= box.maxX || z + r <= box.minZ || z - r >= box.maxZ || y >= box.maxY || y + h <= 0; },
    los() { return true; },
  };
}

test('the probe: open ground is a post; a crate, its top and its edge are not', () => {
  const o = { x: 0, y: 0, z: 0 }, crate = { minX: 4, maxX: 5, minZ: -0.5, maxZ: 0.5, maxY: 1 };
  const probe = yardProbe(fakePhysics(crate), o);
  assert.equal(probe(-3, 0), 0);
  assert.equal(probe(4.5, 0), null, 'on the crate');
  assert.equal(probe(3.8, 0), null, 'against the crate');
  assert.equal(probe(5.3, 0.6), null, 'at its corner');
  assert.equal(probe(6, 0), 0, 'clear of it');
  const wall = { minX: -50, maxX: 50, minZ: -9, maxZ: -8, maxY: 5 };
  assert.equal(yardProbe(fakePhysics(wall), o)(0, -8.5), null, 'inside a wall');
  const blind = { ...fakePhysics(null), los: () => false };
  assert.equal(yardProbe(blind, o)(3, 0), null, 'out of the player\'s view');
  const nav = { nodeIdAt: () => 0, main: [0], nodeH: [0] };
  assert.equal(yardProbe(fakePhysics(null), o, nav)(3, 0), null, 'ground the nav grid does not count as the main area');
  assert.equal(yardProbe(fakePhysics(null), o, { ...nav, main: [1] })(3, 0), 0);
});

test('the yard stays at a start where every drill can be done, and moves from one where it cannot', () => {
  const full = (o, yaw) => yardLayout(o, yaw, () => 0), o = { x: 0, y: 0, z: 0 }, there = { x: 50, y: 0, z: 0, yaw: 1 };
  const a = yardStart(o, 0.2, [there], full);
  assert.equal(a.moved, false); assert.equal(a.origin, o); assert.equal(layoutScore(o, a.posts), FULL_SCORE);
  // nothing near the player's own start; open ground around the other
  const poor = (p, yaw) => yardLayout(p, yaw, (x) => (x > 25 ? 0 : null));
  const b = yardStart(o, 0, [{ x: -50, y: 0, z: 0, yaw: 0 }, there], poor);
  assert.equal(b.moved, true); assert.equal(b.origin.x, 50); assert.equal(b.posts.length, YARD.targets.length);
  assert.equal(yardStart(o, 0, [], poor).moved, false, 'no other start: it stays');
});
