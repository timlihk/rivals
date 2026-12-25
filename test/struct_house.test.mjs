// Houses built of several boxes over one footprint (src/struct_house.js): found as one block with its base on
// the ground beside it, brought down in stages on the host and the guest alike, nothing solid added where no
// box stood, the nav grid valid after it; on Nam Wai the village houses are among the blocks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Physics } from '../src/physics.js';
import { Nav } from '../src/nav.js';
import { NavPatcher } from '../src/destruct_nav.js';
import { Destructibles } from '../src/destruct.js';
import { DestructState } from '../src/destruct_state.js';
import { cleanMsg } from '../src/net_validate.js';
import { Structures } from '../src/struct.js';
import { findBlocks, blockLayout, stageHp } from '../src/struct_plan.js';
import { coverOf, clipTo, inOutline, nearWall, skyAt, housePrisms, breachOf, breachPrisms, inBreach } from '../src/struct_house.js';
import { STRUCT as S } from '../src/config_struct.js';

// house collapse is switched off in the release (block.house.max 0) until its look is finished: these three wait for it
const HOUSES_OFF = S.block.house.max === 0 ? 'house collapse is off (STRUCT.block.house.max is 0)' : false;
import { NET_LIMITS } from '../src/config_net.js';
import { loadMaps } from './helpers/map_harness.mjs';

const box = (minX, minY, minZ, maxX, maxY, maxZ, o = {}) => ({ minX, minY, minZ, maxX, maxY, maxZ, bulletPass: false, surface: 'concrete', ...o });
const BOUNDS = { minX: -24, maxX: 24, minZ: -24, maxZ: 24 };
// an L-shaped house of three boxes set a metre into the ground at (4..10, 4..9), its corner at (9..10, 4..5) open
const world = () => {
  const pts = [[4, 4], [9, 4], [9, 5], [10, 5], [10, 9], [4, 9]];
  const frames = pts.map((a, i) => { const e = pts[(i + 1) % pts.length], len = Math.hypot(e[0] - a[0], e[1] - a[1]), ux = (e[0] - a[0]) / len, uz = (e[1] - a[1]) / len; return { i, ox: a[0], oz: a[1], ux, uz, nx: uz, nz: -ux, len }; });
  const tag = { wallFrames: frames, wallFinish: 'plaster', impactFinish: 'plaster' };
  return [box(-30, -1, -30, 30, 0, 30), box(4, -1, 4, 9, 3, 7, tag), box(4, -1, 7, 10, 3, 9, tag), box(9, -1, 5, 10, 3, 7, tag), box(-12, 0, -12, -8, 2.6, -9)];
};
const inAny = (P, q) => P.some((m) => q.minX >= m.minX - 1e-9 && q.maxX <= m.maxX + 1e-9 && q.minZ >= m.minZ - 1e-9 && q.maxZ <= m.maxZ + 1e-9);

test('coverOf and clipTo: how well boxes fill their bounds; a box cut to them', () => {
  const P = world().slice(1, 4), c = { minX: 4, maxX: 10, minZ: 4, maxZ: 9 };
  const cov = coverOf(c, P);
  assert.ok(Math.abs(cov.fill - 29 / 30) < 0.02 && Math.abs(cov.corner - 1) < 1e-9, JSON.stringify(cov));
  const parts = clipTo({ minX: 8, maxX: 10, minZ: 4, maxZ: 6, minY: 0, maxY: 1, tag: 1 }, P);
  assert.ok(parts.length === 2 && parts.every((q) => inAny(P, q) && q.tag === 1 && q.maxY === 1));
  assert.equal(clipTo({ minX: 9.2, maxX: 9.9, minZ: 4.1, maxZ: 4.9, minY: 0, maxY: 1 }, P).length, 0, 'nothing where no box stood');
});

test('a house of several boxes is one block on the ground beside it; a kiosk stays a plain block', { skip: HOUSES_OFF }, () => {
  const ph = new Physics(world()), nav = new Nav(ph, BOUNDS, 0.5);
  const blocks = findBlocks(ph.solids, ph, nav, BOUNDS), h = blocks.find((b) => b.house);
  assert.ok(h && blocks.some((b) => !b.house && !b.members), 'both kinds found');
  assert.equal(h.id, 1); assert.equal(h.members.length, 3);
  assert.ok(Math.abs(h.c.minY) < 0.02 && Math.abs(h.H - 3) < 0.02, 'its base is the ground, not the boxes\' underside');
  assert.deepEqual(findBlocks(ph.solids, ph, nav, BOUNDS).map((b) => b.id), blocks.map((b) => b.id), 'the same again');
  for (const stage of [1, 2]) {
    const lay = blockLayout(h, stage);
    assert.ok(lay.boxes.length > 3 && lay.boxes.every((q) => inAny(h.members, q) && q.minY >= -1e-9), `stage ${stage}: only where a box stood, from the ground up`);
  }
  assert.equal(stageHp(h, 0), S.block.hp[0] * S.block.house.hp);
  // not a house: a wing lower than the rest, something standing on it, a roof one can walk onto
  const low = world(); low[3].maxY = 2;
  const on = world().concat([box(5, 3, 5, 6, 4, 6)]);
  for (const [name, list] of [['wing', low], ['loaded', on]]) {
    const p = new Physics(list);
    assert.ok(!findBlocks(p.solids, p, new Nav(p, BOUNDS, 0.5), BOUNDS).some((b) => b.house), name);
  }
});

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
    if (Array.isArray(m.b)) assert.ok(m.b.length <= NET_LIMITS.dxStruct, 'within the integer limit');
    for (const [id, p] of Object.entries(pages)) if (id !== from && (!to || to === id)) p.onNet(clean, from);
    for (const p of Object.values(pages)) p.struct.flush();
  }
}
const boxes = (p) => JSON.stringify(p.game.physics.solids.map((c) => [c.minX, c.minY, c.minZ, c.maxX, c.maxY, c.maxZ].map((v) => Math.round(v * 1000))));
const fire = (p, pos, o) => { p.surface(pos, { ...o, owner: p.game.myId }); p.update(0.016); p.struct.flush(); };

test('host and guest: rockets bring the house down in stages, the same colliders on both, a late joiner too; bots path over the heap', { skip: HOUSES_OFF }, () => {
  const bus = [], H = page('H', bus), G = page('G', bus), pages = { H, G };
  const hb = H.struct.blocks.find((b) => b.house), gb = G.struct.blocks.find((b) => b.house), at = { x: 3.8, y: 1, z: 6 };
  assert.ok(hb && gb && hb.id === gb.id);
  const need = S.block.house.hp, ROCKET = { weapon: 'bazooka', radius: 4.5 };
  for (let i = 0; i < need - 1; i++) { fire(G, at, ROCKET); deliver(bus, pages); }
  assert.equal(hb.stage, 0, 'one rocket fewer than it takes: still standing');
  assert.ok(hb.wounds.length >= 1, '... but wounded');
  assert.ok(hb.holeKey && hb.holeKey === gb.holeKey && gb.breaches.length === 1, 'a hole knocked through its wall, the same on both: ' + hb.holeKey + ' / ' + gb.holeKey);
  assert.ok(H.game.physics.solids.includes(hb.members[0]), '... which changes nothing that collides');
  fire(G, at, ROCKET); deliver(bus, pages); // (the guest's rocket: the host decides)
  assert.equal(hb.stage, 1); assert.equal(gb.stage, 1);
  assert.equal(boxes(H), boxes(G));
  assert.deepEqual(hb.opens, gb.opens, 'the side that came down is the host\'s choice');
  assert.ok(Number.isInteger(hb.opens[1]) && !hb.breaches.length);
  for (const q of H.game.physics.solids.filter((s) => s.structOf === hb.c)) assert.ok(inAny(hb.members, q), 'a stub only where a box stood');
  for (const m of hb.members) assert.ok(!H.game.physics.solids.includes(m), 'the house\'s own boxes are gone');
  for (let i = 0; i < need; i++) { fire(H, at, ROCKET); deliver(bus, pages); }
  assert.equal(hb.stage, 2); assert.equal(gb.stage, 2);
  assert.equal(boxes(H), boxes(G));
  const ph = G.game.physics;
  assert.ok(ph.los(3, 1.6, 6.5, 11, 1.6, 6.5), 'sight over the heap');
  assert.ok(ph.boxFree(9.6, 0.02, 4.4, 0.3, 1.8), 'the open corner of the L stays free');
  const path = G.game.nav.findPath(2, 0, 6.5, 12, 0, 6.5);
  assert.ok(path && path.length >= 2, 'the AI has a way past or over it');
  // a late joiner gets the state
  const L = page('L', bus);
  H.struct.sendSet('L'); deliver(bus, { H, G, L });
  assert.equal(boxes(L), boxes(H));
});

test('Nam Wai: village houses are blocks, the same on every build; one comes down and a reset restores the map', { skip: HOUSES_OFF }, async () => {
  const { build } = await loadMaps();
  const a = build('namwai'), b = build('namwai');
  const ba = findBlocks(a.physics.solids, a.physics, a.nav, a.map.bounds), bb = findBlocks(b.physics.solids, b.physics, b.nav, b.map.bounds);
  assert.deepEqual(ba.map((x) => [x.id, x.c.minY, x.members ? x.members.length : 0]), bb.map((x) => [x.id, x.c.minY, x.members ? x.members.length : 0]));
  const houses = ba.filter((x) => x.house);
  assert.ok(houses.length >= 18 && houses.length <= S.block.house.max && ba.length - Math.max(0, houses.length - S.block.house.capShare) <= S.block.maxPerMap && houses.some((x) => x.H > 6), `${houses.length} houses of ${ba.length} blocks`);
  assert.ok(houses.some((x) => x.members.length > 1), 'houses of more than one box among them');
  const w = a, ph = w.physics, asBuilt = ph.solids.slice(), nodes = w.nav.count;
  const game = { physics: ph, nav: w.nav, map: w.map, mp: false, fx: null, roster: null };
  const dx = { solids: ph.solids.slice(), nav: new NavPatcher(w.nav), epoch: 0, defs: null, state: null };
  const st = new Structures(game, dx, null);
  st.onMap();
  const h = st.blocks.find((x) => x.house && x.members.length > 1), c = h.c, at = { x: c.minX - 0.2, y: c.minY + 1, z: (c.minZ + c.maxZ) / 2 };
  for (let i = 0; i < 2 * S.block.house.hp && h.stage < 2; i++) { st.burst(at, { weapon: 'bazooka' }); st.flush(); }
  assert.equal(h.stage, 2);
  for (const q of ph.solids.filter((s) => s.structOf === c)) assert.ok(inAny(h.members, q) && q.minY >= c.minY - 1e-9);
  assert.ok(ph.boxFree((c.minX + c.maxX) / 2, c.minY + S.block.fill[1] + S.block.mound.rise + 0.05, (c.minZ + c.maxZ) / 2, 0.3, 1.8), 'a body stands on the heap');
  ph.solids.length = 0; for (const s of dx.solids) ph.solids.push(s);
  dx.nav.restore(); st.reset();
  assert.ok(ph.solids.length === asBuilt.length && ph.solids.every((s, i) => s === asBuilt[i]));
  assert.equal(w.nav.count, nodes);
});

test('what is left of a house follows its outline: stubs on the walls, nothing outside them, the cut along the stubs', async () => {
  const { build } = await loadMaps();
  const w = build('namwai'), HS = S.block.house, houses = findBlocks(w.physics.solids, w.physics, w.nav, w.map.bounds).filter((x) => x.house);
  assert.ok(houses.some((b) => b.frames.some((F) => Math.abs(F.ux) > 0.2 && Math.abs(F.uz) > 0.2)), 'houses that stand at an angle among them');
  let total = 0;
  for (const b of houses) for (const stage of [1, 2]) {
    b.opens = { 1: 1 };
    const lay = blockLayout(b, stage), y0 = b.c.minY;
    assert.equal(blockLayout(b, stage), lay, 'kept');
    assert.ok(lay.boxes.length > 0 && lay.boxes.length <= 260, `house ${b.id} stage ${stage}: ${lay.boxes.length} boxes`);
    for (const q of lay.boxes) {
      assert.ok(inAny(b.members, q) && q.minY === y0 && q.maxY > y0, 'inside one of its own boxes, from the base up');
      // no part of a box is further outside the outline than a cell's half diagonal
      for (const [x, z] of [[q.minX, q.minZ], [q.maxX, q.minZ], [q.minX, q.maxZ], [q.maxX, q.maxZ]]) assert.ok(inOutline(b.frames, x, z) || nearWall(b.frames, x, z).d <= HS.cell * 0.75, `house ${b.id}: a box ${nearWall(b.frames, x, z).d.toFixed(2)} m outside its wall`);
    }
    // just inside each wall, where the house's boxes reach: a collider as high as the stub there, the drawn wall within the sky's range of it
    const top = (x, z) => Math.max(0, ...lay.boxes.filter((q) => x >= q.minX && x <= q.maxX && z >= q.minZ && z <= q.maxZ).map((q) => q.maxY - y0));
    let seen = 0;
    for (const wl of lay.walls) for (const col of wl.cols) {
      const F = wl.F, u = (col.u0 + col.u1) / 2, x = F.ox + F.ux * u - F.nx * 0.2, z = F.oz + F.uz * u - F.nz * 0.2;
      if (!inOutline(b.frames, x, z) || nearWall(b.frames, x, z).k !== b.frames.indexOf(F) || !b.members.some((m) => x > m.minX + 0.03 && x < m.maxX - 0.03 && z > m.minZ + 0.03 && z < m.maxZ - 0.03)) continue;
      seen++;
      assert.ok(Math.abs(top(x, z) - Math.max(col.h, lay.fill)) < 1e-6, `house ${b.id} stage ${stage}: collider ${top(x, z)} for a stub of ${col.h}`);
      // (a level run tilts by up to sky.tilt and may miss a brick or two: sky.course)
      if (col.h > 0) assert.ok(skyAt(wl, u) >= col.h + HS.sky.drop[0] - HS.sky.tilt / 2 - 2 * HS.sky.course - 0.02 && skyAt(wl, u) <= col.h + HS.sky.drop[1] + HS.sky.tilt / 2 + 0.02, 'the drawn wall is cut within reach of its stub');
    }
    total += seen;
    if (stage === 1) { const hs = lay.cols.map((q) => q.h); assert.ok(lay.cols[1].h <= HS.breach.low[1] + 1e-6 && Math.max(...hs) >= S.block.stub[0][0] * b.H - 0.05, 'low where it was hit, high on the far side'); }
    for (const p of housePrisms(b, lay)) assert.ok(p.planes.every((q) => q.every(Number.isFinite)) && p.box.maxY > p.box.minY);
  }
  assert.ok(total >= houses.length * 6, `stubs checked: ${total}`);
});

test('a blast wound on a house is a hole through its wall, derived from the wound alone', () => {
  const ph = new Physics(world()), b = findBlocks(ph.solids, ph, new Nav(ph, BOUNDS, 0.5), BOUNDS).find((x) => x.house);
  const wd = { u: 2.5, v: 1.2, face: 0, src: 1, level: 2, seed: 4242 }; // on its -x side
  const br = breachOf(b, wd);
  assert.ok(br && b.frames[br.k].nx < -0.9, 'on the wall that was struck');
  assert.deepEqual(breachOf(b, { ...wd }), br, 'the same from the same wound');
  assert.equal(breachOf(b, { ...wd, src: 0 }), null, 'rounds leave a wound, not a hole');
  assert.equal(breachOf(b, { ...wd, level: 1 }), null);
  const HB = S.block.house.hole, F = b.frames[br.k];
  assert.ok(br.rect[0] >= HB.edge - 1e-9 && br.rect[1] <= F.len - HB.edge + 1e-9 && br.rect[2] >= HB.sill - 1e-9 && br.rect[3] <= b.H - HB.edge + 1e-9, 'kept on the wall');
  b.breaches = [br];
  const u = (br.rect[0] + br.rect[1]) / 2, v = (br.rect[2] + br.rect[3]) / 2, at = [F.ox + F.ux * u - F.nx * 0.1, b.c.minY + v, F.oz + F.uz * u - F.nz * 0.1];
  assert.ok(inBreach(b, ...at) && !inBreach(b, at[0], b.c.minY + b.H - 0.05, at[2]) && !inBreach(b, at[0] - F.nx * 2, at[1], at[2] - F.nz * 2));
  const prisms = breachPrisms(b, br);
  assert.ok(prisms.length >= 1 && !prisms[0].sub && prisms.some((p) => p.planes.every((q) => q[0] * at[0] + q[1] * at[1] + q[2] * at[2] <= q[3] + 1e-6)), 'its middle is cut out');
});
