// Damage short of a hole (src/struct_fire.js, src/struct_scars.js): sustained fire wounds a wall and in time
// shoots a loophole through a thin one, on every page alike; explosives that do not open it leave a wound; the
// records fit the wire; a late joiner gets them in parts; a rocket bursts inside an opened hut; the scars drawn
// are the same list on every page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Physics } from '../src/physics.js';
import { Nav } from '../src/nav.js';
import { NavPatcher } from '../src/destruct_nav.js';
import { Destructibles } from '../src/destruct.js';
import { DestructState } from '../src/destruct_state.js';
import { cleanMsg } from '../src/net_validate.js';
import { STRUCT as S, STRUCT_MSG, STRUCT_FIELDS, STRUCT_KIND } from '../src/config_struct.js';
import { NET_LIMITS } from '../src/config_net.js';
import { MARK_KIND } from '../src/config_damage.js';
import { decodeRecs, recChunks, woundRec, fireQuanta, fireHp, isLoop, planHole } from '../src/struct_plan.js';
import { FireMethods, woundSpot, woundPoint } from '../src/struct_fire.js';
import { scarSpecs } from '../src/struct_scars.js';

const box = (minX, minY, minZ, maxX, maxY, maxZ, o = {}) => ({ minX, minY, minZ, maxX, maxY, maxZ, bulletPass: false, surface: 'concrete', ...o });
const BOUNDS = { minX: -24, maxX: 24, minZ: -24, maxZ: 24 };
// a thin plastered wall (x = 0), a thick concrete one (x = 8), a block at (14, 14)
const world = () => [box(-30, -1, -30, 30, 0, 30), box(-0.15, 0, -30, 0.15, 3, 21, { impactFinish: 'plaster' }), box(7.7, 0, -20, 8.3, 3, 10), box(12, 0, 12, 16, 2.6, 15)];
const FRAG = { weapon: 'grenade', frag: true, radius: 7.5 };

function page(id, bus) {
  const physics = new Physics(world());
  const game = {
    state: 'live', mp: true, myId: id, physics, map: { bounds: BOUNDS }, nav: new Nav(physics, BOUNDS, 0.5),
    roster: { isMine: (o) => o === id, list: [] }, fx: { holes: { off() {} } },
    net: { open: true, hostId: 'H', host: id === 'H', me: id, serverNow: () => 1e12, send: (m, to) => bus.push({ from: id, to, m: JSON.parse(JSON.stringify(m)) }) },
  };
  const d = Object.create(Destructibles.prototype);
  Object.assign(d, { game, state: new DestructState([]), epoch: 0, pending: [], byCollider: new Map(), defs: [], solids: physics.solids.slice() });
  d.cars = { reset() {} }; d.fx = { reset() {} }; d.heavy = null; d.shade = null;
  d.nav = new NavPatcher(game.nav);
  d.initDamage();
  d.marks.onMap(); d.struct.onMap();
  game.destruct = d;
  return d;
}
function deliver(bus, pages) {
  while (bus.length) {
    const { from, to, m } = bus.shift();
    const clean = cleanMsg({ ...m, ts: m.ts ?? 1 });
    assert.ok(clean, 'the validator passes the message: ' + JSON.stringify(m));
    for (const [id, p] of Object.entries(pages)) if (id !== from && (!to || to === id)) p.onNet(clean, from);
    for (const p of Object.values(pages)) p.struct.flush();
  }
}
const boxes = (p) => JSON.stringify(p.game.physics.solids.map((c) => [c.minX, c.minY, c.minZ, c.maxX, c.maxY, c.maxZ].map((v) => Math.round(v * 1000))));
const wounds = (t) => JSON.stringify(t.wounds.filter((q) => q.level > 0).map((q) => [q.u, q.v, q.face, q.level, q.src, q.seed]));
const HIT = {};
const dist = (path) => path.slice(1).reduce((d, q, i) => d + Math.hypot(q.x - path[i].x, q.z - path[i].z), 0);
// n rounds of dmg from page p at the wall face x = px (y, z), through the game's path for a round on a collider
function shoot(p, P, bus, n, dmg, px, y, z, dir = -1) {
  for (let i = 0; i < n; i++) {
    const ph = p.game.physics;
    if (!ph.raycast(px - dir * 2, y, z, dir, 0, 0, 6, HIT) || !HIT.solid) continue;
    p._hitSolid(HIT.solid, { x: px - dir * 2 + dir * HIT.t, y, z }, { x: dir, y: 0, z: 0 }, dmg);
    if (i % 4 === 3) { for (const q of Object.values(P)) q.update(S.fire.every + 0.01); deliver(bus, P); }
  }
  for (let k = 0; k < 3; k++) { for (const q of Object.values(P)) { q.update(S.fire.every + 0.01); q.struct.flush(); } deliver(bus, P); }
}

test('wound records and fire requests fit the wire; a long state goes in parts', () => {
  const r = woundRec(3, 1.234, 0.5, 2, 1, 1, 777);
  assert.equal(r.length, STRUCT_FIELDS); assert.equal(r[0], STRUCT_KIND.wound);
  assert.deepEqual(decodeRecs(r), [r]);
  assert.equal(decodeRecs([2, 3, 100, 50, 4, 1, 7]), null, 'no level 4');
  assert.equal(decodeRecs([2, 3, 100, 50, 0, 1, 7]), null, 'no level 0');
  assert.equal(decodeRecs([2, 3, 100, 50, 1, 4, 7]), null, 'no face 4');
  assert.equal(STRUCT_MSG * STRUCT_FIELDS, NET_LIMITS.dxStruct, 'one message is the validator\'s cap');
  const many = []; for (let i = 0; i < 110; i++) many.push(...woundRec(1, i, 1, 1, 0, 0, i));
  const parts = recChunks(many);
  assert.deepEqual(parts.map((c) => c.length / STRUCT_FIELDS), [48, 48, 14]);
  assert.deepEqual(parts.flat(), many);
  for (const c of parts) assert.ok(cleanMsg({ t: 'dx', r: 0, b: c, ts: 1 }), 'each part passes the validator');
  assert.equal(fireQuanta('fire3'), 3); assert.equal(fireQuanta('fire8'), 8); assert.equal(fireQuanta('bazooka'), 0); assert.equal(fireQuanta('fire9'), 0); assert.equal(fireQuanta('fire'), 0); assert.equal(fireQuanta('fire1.5'), 0);
  assert.ok(isLoop([0, 44, 100, 140])); assert.ok(!isLoop([0, 90, 0, 115]));
});

test('a loophole is a small opening at the wound that never reaches the floor', () => {
  const w = { ax: 0, lo: -30, L: 51, H: 3, t: 0.3, c: box(-0.15, 0, -30, 0.15, 3, 21) };
  const rect = planHole(w, { x: 0.2, y: 0.25, z: 0 }, S.hole.loop, 0);
  assert.ok(isLoop(rect), String(rect));
  assert.ok(rect[2] >= 10, 'its sill stays off the floor: ' + rect[2]);
  assert.ok(Math.abs(rect[1] - rect[0] - S.hole.loop[0] * 100) <= 1);
});

test('sustained fire from a client wounds a thin wall on every page, then shoots a loophole through it', () => {
  const bus = [], P = { H: page('H', bus), A: page('A', bus) };
  const wH = P.H.struct.walls.find((w) => w.t < 0.4), wA = P.A.struct.walls.find((w) => w.id === wH.id);
  const hp = fireHp(wH), before = boxes(P.H);
  assert.ok(Number.isFinite(hp) && hp > 0);
  const path0 = P.H.game.nav.findPath(-3, 0, 0, 3, 0, 0);
  // a few rounds: nothing yet beyond the marks
  shoot(P.A, P, bus, 2, 36, 0.15, 1.4, 0);
  assert.equal(wounds(wH), '[]');
  // enough for the first level, then the second
  const perLevel = (k) => Math.ceil(hp * S.fire.levels[k] / 36) + 2;
  shoot(P.A, P, bus, perLevel(0), 36, 0.15, 1.4, 0);
  assert.equal(wH.wounds.filter((q) => q.level === 1).length, 1, wounds(wH));
  assert.equal(wounds(wA), wounds(wH), 'the client holds the same wound');
  assert.equal(boxes(P.H), before, 'a wound changes no collider');
  shoot(P.A, P, bus, perLevel(1), 36, 0.15, 1.4, 0);
  assert.equal(wH.wounds[0].level, 2);
  assert.equal(wounds(wA), wounds(wH));
  assert.equal(wH.holes.length, 0);
  // the scars are the same list on both pages: crater and cracks on the struck face, cracks and a scab behind
  const sc = scarSpecs(P.H.struct, P.H.game.physics);
  assert.deepEqual(scarSpecs(P.A.struct, P.A.game.physics), sc);
  assert.deepEqual(sc.map((m) => [m.f, m.k]), [[0, MARK_KIND.wound], [1, MARK_KIND.wound]]);
  assert.ok(sc[0].u1 - sc[0].u0 > 4 * sc[0].r, 'the mark reaches as far as its cracks');
  // shot through
  shoot(P.A, P, bus, Math.ceil(hp / 36), 36, 0.15, 1.4, 0);
  assert.equal(wH.holes.length, 1, 'a loophole');
  assert.ok(isLoop(wH.holes[0].rect));
  assert.equal(boxes(P.A), boxes(P.H), 'the same colliders on the client');
  assert.notEqual(boxes(P.H), before);
  for (const p of Object.values(P)) {
    const g = p.game;
    assert.ok(g.physics.los(-3, 1.4, 0, 3, 1.4, 0), 'sight (and rounds) through it');
    assert.ok(!g.physics.boxFree(0, 0.02, 0, 0.34, 1.15), 'nobody fits through');
    const path = g.nav.findPath(-3, 0, 0, 3, 0, 0);
    assert.ok(path && dist(path) > 40 && Math.abs(dist(path) - dist(path0)) < 2, 'the AI still goes round: ' + (path && dist(path)));
  }
  assert.equal(wA.wounds[0].level, 3); assert.equal(wH.wounds[0].level, 3);
  // kept up, the loophole becomes the small hole a crouched body fits through
  shoot(P.A, P, bus, Math.ceil(hp * S.fire.widen / 36), 36, 0.15, 1.4, 0.5);
  shoot(P.A, P, bus, Math.ceil(hp * S.fire.widen / 36), 36, 0.15, 1.4, -0.5);
  assert.ok(wH.holes.some((h) => !isLoop(h.rect)), 'widened: ' + JSON.stringify(wH.holes.map((h) => h.rect)));
  assert.equal(boxes(P.A), boxes(P.H));
  assert.equal(JSON.stringify(wA.holes.map((h) => h.rect)), JSON.stringify(wH.holes.map((h) => h.rect)));
});

test('a thick wall and a block are only ever wounded by rounds; heavy rounds count double', () => {
  const bus = [], P = { H: page('H', bus), A: page('A', bus) };
  const thick = P.H.struct.walls.find((w) => w.t > 0.5);
  assert.equal(fireHp(thick), Infinity);
  const before = boxes(P.H);
  shoot(P.H, P, bus, 400, 36, 8.3, 1.4, 0);
  assert.equal(thick.holes.length, 0);
  assert.equal(boxes(P.H), before);
  assert.ok(thick.wounds.some((q) => q.level === 2) && !thick.wounds.some((q) => q.level > 2), wounds(thick));
  assert.equal(wounds(P.A.struct.walls.find((w) => w.id === thick.id)), wounds(thick));
  const b = P.H.struct.blocks[0];
  shoot(P.H, P, bus, Math.ceil(S.fire.blockLevels[0] / (120 * S.fire.heavyMul)) + 1, 120, 16, 1.2, 13.5);
  assert.equal(b.stage, 0);
  assert.equal(b.wounds.filter((q) => q.level >= 1).length, 1, 'heavy rounds: ' + wounds(b));
  assert.equal(wounds(P.A.struct.blocks[0]), wounds(b));
});

test('a grenade that does not open the wall leaves a wound; the hole that comes takes it; a late joiner gets all', () => {
  const bus = [], P = { H: page('H', bus), A: page('A', bus) };
  const wH = P.H.struct.walls.find((w) => w.t < 0.4);
  P.A.surface({ x: 0.3, y: 0.3, z: -6 }, { ...FRAG, owner: 'A' }); P.A.update(0.016);
  deliver(bus, P); P.H.update(0.016); P.H.struct.flush(); deliver(bus, P);
  assert.equal(wH.holes.length, 0);
  assert.equal(wH.wounds.filter((q) => q.level >= S.wound.blast && q.src === 1).length, 1, wounds(wH) + JSON.stringify(P.H.struct.walls.map((w) => [w.id, w.t, w.L])));
  const wA = P.A.struct.walls.find((w) => w.id === wH.id);
  assert.equal(wounds(wA), wounds(wH));
  shoot(P.H, P, bus, 20, 36, 0.15, 1.4, 6);
  assert.equal(wH.wounds.filter((q) => q.level > 0).length, 2);
  // late joiner: wounds and all
  P.J = page('J', bus);
  P.H.sendSet('J'); deliver(bus, P);
  const wJ = P.J.struct.walls.find((w) => w.id === wH.id);
  assert.equal(wounds(wJ), wounds(wH));
  assert.deepEqual(scarSpecs(P.J.struct, P.J.game.physics), scarSpecs(P.H.struct, P.H.game.physics));
  // the second grenade opens the small hole: the wound there is gone on every page
  P.A.surface({ x: 0.3, y: 0.3, z: -6.1 }, { ...FRAG, owner: 'A' }); P.A.update(0.016);
  deliver(bus, P); P.H.update(0.016); P.H.struct.flush(); deliver(bus, P);
  assert.equal(wH.holes.length, 1);
  for (const p of Object.values(P)) {
    const w = p.struct.walls.find((q) => q.id === wH.id);
    assert.ok(!w.wounds.some((q) => q.level > 0 && Math.abs(q.u - 24) < 0.6), 'no wound left in the hole: ' + wounds(w));
    assert.equal(boxes(p), boxes(P.H));
  }
  // the opening has cracks on both faces and dust at its foot on both sides
  const sc = scarSpecs(P.H.struct, P.H.game.physics).filter((m) => Math.abs(m.z + 6) < 1.5);
  assert.equal(sc.filter((m) => m.k === MARK_KIND.dust && m.f === 2).length, 2);
  assert.deepEqual(sc.filter((m) => m.k === MARK_KIND.rim).map((m) => m.f).sort(), [0, 1]);
  // a new round: nothing is left
  for (const p of Object.values(P)) { p.struct.reset ? p.struct.reset() : p.struct._clear(); }
  assert.equal(wounds(wH), '[]');
});

test('wounds are bounded; forged wound records change nothing they should not', () => {
  const bus = [], P = { H: page('H', bus), A: page('A', bus) };
  const wA = P.A.struct.walls[0], before = boxes(P.A);
  // from somebody who is not the host
  P.A.onNet(cleanMsg({ t: 'dx', r: 0, b: woundRec(wA.id, 1, 1, 2, 0, 0, 5), ts: 1 }), 'J'); P.A.struct.flush();
  assert.equal(wounds(wA), '[]');
  // off the wall, or on a wall that does not exist
  P.A.onNet(cleanMsg({ t: 'dx', r: 0, b: [...woundRec(wA.id, 900, 1, 2, 0, 0, 5), ...woundRec(wA.id, 1, 50, 2, 0, 0, 5), ...woundRec(9999, 1, 1, 2, 0, 0, 5)], ts: 1 }), 'H'); P.A.struct.flush();
  assert.equal(wounds(wA), '[]');
  // more than the cap
  for (let i = 0; i < S.wound.max + 20; i++) P.A.onNet(cleanMsg({ t: 'dx', r: 0, b: woundRec(wA.id, 1 + i * 0.3, 1, 1, 0, 0, i), ts: 1 }), 'H');
  P.A.struct.flush();
  assert.equal(wA.wounds.length, S.wound.max);
  assert.equal(boxes(P.A), before);
});

test('where a wound lies: wall and block frames go there and back', () => {
  const w = { ax: 0, lo: -30, L: 51, H: 3, t: 0.3, c: box(-0.15, 0, -30, 0.15, 3, 21) };
  const s = woundSpot(w, { x: 0.15, y: 1.2, z: 4 });
  assert.deepEqual(s, { u: 34, v: 1.2, face: 1 });
  assert.deepEqual(woundPoint(w, s), { f: 0, x: 0.15, y: 1.2, z: 4 });
  assert.deepEqual(woundPoint(w, s, 0), { f: 1, x: -0.15, y: 1.2, z: 4 });
  const b = { c: box(12, 0, 12, 16, 2.6, 15) };
  const t = woundSpot(b, { x: 13, y: 1, z: 15 });
  assert.equal(t.face, 3);
  assert.deepEqual(woundPoint(b, t), { f: 4, x: 13, y: 1, z: 15 });
});

test('a rocket crossing an opened hut bursts inside it; a whole or flattened one, or a miss, does not snag', () => {
  const hut = { hollow: true, stage: 1, t: 0.1, c: box(0, 0, 0, 4, 2.6, 3) };
  const st = { blocks: [hut] };
  const snag = (...a) => FireMethods.snag.call(st, ...a);
  const t = snag(-5, 1.2, 1.5, 1, 0, 0, 20);
  assert.ok(Math.abs(t - 7) < 1e-6, 'at the middle of the hut: ' + t);
  assert.equal(snag(-5, 1.2, 1.5, 1, 0, 0, 3), -1, 'not within this step');
  assert.equal(snag(-5, 3.5, 1.5, 1, 0, 0, 20), -1, 'over it');
  assert.equal(snag(-5, 1.2, 8, 1, 0, 0, 20), -1, 'beside it');
  hut.stage = 0; assert.equal(snag(-5, 1.2, 1.5, 1, 0, 0, 20), -1);
  hut.stage = 2; assert.equal(snag(-5, 1.2, 1.5, 1, 0, 0, 20), -1);
  hut.stage = 1; hut.hollow = false; assert.equal(snag(-5, 1.2, 1.5, 1, 0, 0, 20), -1);
});
