// Destructibles (src/destruct_*.js): the pure state and its 'dx' message, the car part model, and the
// destroyed state of real maps (colliders gone, nav patched, LOS opened) plus the exact restore.
import { GLASS } from '../src/config_glass.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { loadMaps } from './helpers/map_harness.mjs';
import { DestructState, levelFor, maxLevelOf, cleanDx, dxMsg, THRESHOLDS } from '../src/destruct_state.js';
import { carParts, classifyCarHit, sideSplits, tiltFor, BIT } from '../src/destruct_vehicle.js';
import { CAR_TYPES } from '../src/vehicle_types.js';
import { registryOf } from '../src/destruct_registry.js';
import { NavPatcher } from '../src/destruct_nav.js';
import { cleanMsg } from '../src/net_validate.js';
import { DESTRUCT } from '../src/config_world.js';

const box = (x, y, z, s = 0.5) => ({ minX: x - s, minY: y - s, minZ: z - s, maxX: x + s, maxY: y + s, maxZ: z + s });
const defs = () => [{ kind: 'glass', box: box(0, 1.5, 0) }, { kind: 'crate', box: box(3, 0.5, 0) }, { kind: 'tyre', box: box(6, 0.3, 0) }];

test('levelFor maps damage to levels per kind', () => {
  assert.equal(levelFor('glass', 0), 0);
  assert.equal(levelFor('glass', DESTRUCT.glass.crack), 1);
  assert.equal(levelFor('glass', DESTRUCT.glass.shatter), 2);
  assert.equal(levelFor('crate', DESTRUCT.crate.break - 1), 0);
  assert.equal(levelFor('crate', DESTRUCT.crate.break), 1);
  assert.equal(levelFor('nope', 999), 0);
  assert.equal(levelFor('glass', NaN), 0);
  assert.equal(maxLevelOf('glass'), 2);
  assert.equal(maxLevelOf('pallet'), 1);
  for (const t of Object.values(THRESHOLDS)) for (let i = 1; i < t.length; i++) assert.ok(t[i] > t[i - 1]);
});

test('DestructState: damage accumulates, levels only go up, raise merges by max', () => {
  const s = new DestructState(defs());
  assert.equal(s.damage(0, 1), 1);
  assert.equal(s.damage(0, 1), -1);
  assert.equal(s.damage(0, DESTRUCT.glass.shatter), 2);
  assert.equal(s.damage(0, 500), -1, 'no level past the top');
  assert.equal(s.damage(9, 50), -1, 'unknown id');
  assert.equal(s.damage(1, -5), -1, 'negative damage');
  assert.equal(s.raise(1, 1), true);
  assert.equal(s.raise(1, 1), false, 'same level again');
  assert.equal(s.raise(0, 1), false, 'lower than current');
  assert.equal(s.raise(2, 2), false, 'tyre has one level');
  assert.deepEqual(s.snapshot(), [0, 2, 1, 1]);
  assert.equal(s.count('glass', 2), 1);
  // order independence: two clients applying the same reports in different orders agree
  const a = new DestructState(defs()), b = new DestructState(defs());
  a.raise(0, 1); a.raise(0, 2); a.raise(2, 1);
  b.raise(2, 1); b.raise(0, 2); b.raise(0, 1);
  assert.deepEqual(a.snapshot(), b.snapshot());
  // a raise sets the damage floor so the next local hit continues from the threshold
  const c = new DestructState(defs());
  c.raise(0, 1);
  assert.equal(c.damage(0, DESTRUCT.glass.shatter - DESTRUCT.glass.crack), 2);
  s.reset();
  assert.deepEqual(s.snapshot(), []);
});

test('cleanDx validates the dx message against the map objects', () => {
  const s = new DestructState(defs());
  assert.deepEqual(cleanDx({ t: 'dx', r: 3, i: 0, s: 2, p: [0.1, 1.6, 0.5] }, s), { t: 'dx', r: 3, i: 0, s: 2, p: [0.1, 1.6, 0.5] });
  assert.deepEqual(cleanDx({ t: 'dx', r: 3, i: 1, s: 1 }, s), { t: 'dx', r: 3, i: 1, s: 1 });
  assert.equal(cleanDx({ t: 'dx', r: 3, i: 7, s: 1 }, s), null, 'id out of range');
  assert.equal(cleanDx({ t: 'dx', r: 3, i: 1, s: 2 }, s), null, 'crates have one level');
  assert.equal(cleanDx({ t: 'dx', r: 3, i: 0, s: 0 }, s), null, 'level 0 is not a change');
  assert.equal(cleanDx({ t: 'dx', r: -1, i: 0, s: 1 }, s), null, 'bad round');
  assert.equal(cleanDx({ t: 'dx', r: 1, i: 0, s: 1, p: [20, 1, 0] }, s), null, 'point far from the object');
  assert.equal(cleanDx({ t: 'dx', r: 1, i: 0, s: 1, p: [0, NaN, 0] }, s), null, 'non-finite point');
  assert.equal(cleanDx({ t: 'dx', r: 1, i: 0.5, s: 1 }, s), null, 'non-integer id');
  assert.deepEqual(cleanDx({ t: 'dx', r: 1, a: [0, 2, 1, 1] }, s), { t: 'dx', r: 1, a: [0, 2, 1, 1] });
  assert.equal(cleanDx({ t: 'dx', r: 1, a: [0, 2, 1] }, s), null, 'odd list');
  assert.equal(cleanDx({ t: 'dx', r: 1, a: [0, 3] }, s), null, 'level too high in the list');
  assert.equal(cleanDx({ t: 'dx', r: 1, a: new Array(8).fill(0) }, s), null, 'list longer than the map');
  assert.equal(cleanDx({ t: 'x', r: 1, i: 0, s: 1 }, s), null);
  assert.deepEqual(dxMsg(2, 0, 1, { x: 0.123, y: 1.555, z: -0.004 }), { t: 'dx', r: 2, i: 0, s: 1, p: [0.12, 1.56, -0] });
  assert.deepEqual(dxMsg(2, 1, 1), { t: 'dx', r: 2, i: 1, s: 1 });
});

test('net_validate accepts well-formed dx messages and drops malformed ones', () => {
  assert.ok(cleanMsg({ t: 'dx', r: 1, i: 4, s: 2, p: [1, 2, 3], ts: 5 }));
  assert.ok(cleanMsg({ t: 'dx', r: 1, a: [4, 2, 9, 1], ts: 5 }));
  assert.equal(cleanMsg({ t: 'dx', i: 4, s: 2, ts: 5 }), null, 'no round');
  assert.equal(cleanMsg({ t: 'dx', r: 1, i: 'x', s: 2, ts: 5 }), null, 'string id');
  assert.equal(cleanMsg({ t: 'dx', r: 1, i: 4, s: 9, ts: 5 }), null, 'level out of range');
  assert.equal(cleanMsg({ t: 'dx', r: 1, a: [1.5, 1], ts: 5 }), null, 'non-integer list entry');
});

test('car parts: every type has windows, four tyres and two lamps; hits classify to them', () => {
  for (const [k, spec] of Object.entries(CAR_TYPES)) {
    const parts = carParts(spec);
    const kinds = (t) => parts.filter((p) => p.kind === t).length;
    assert.equal(kinds('tyre'), spec.axles.length * 2, k);
    assert.equal(kinds('lamp'), 2, k);
    assert.ok(kinds('vglass') >= 3, k);
    assert.ok(parts.every((p) => p.box.minX < p.box.maxX && p.box.minY < p.box.maxY && p.box.minZ < p.box.maxZ), k);
    const s = sideSplits(spec);
    assert.equal(s.length, 2);
  }
  const H = CAR_TYPES.hatch, hw = H.W / 2;
  // a broken window / flat corner in the parked look is not a part
  const broken = carParts(H, { broken: ['ws'], flat: 0 });
  assert.ok(!broken.some((p) => p.key === 'ws' || p.key === 'tyre0'));
  // windscreen from the front and above, a side window, a tyre, the bodywork
  assert.equal(classifyCarHit(H, 0.55, 1.2, 0, 0.6, 0.8, 0), 'ws');
  assert.equal(classifyCarHit(H, 0.2, 1.15, hw, 0, 0, 1), 'side0R');
  assert.equal(classifyCarHit(H, H.axles[0], 0.3, -hw, 0, 0, -1), 'tyre0');
  assert.equal(classifyCarHit(H, 0, 0.6, hw, 0, 0, 1), null);
  assert.equal(BIT.head, 8);
});

test('tiltFor settles toward the flat corners', () => {
  const H = CAR_TYPES.hatch;
  assert.deepEqual(tiltFor(H, new Set(), 0.1), { dy: 0, rx: 0, rz: 0 });
  const fl = tiltFor(H, new Set([0]), 0.1);
  assert.ok(fl.dy < 0 && fl.rz < 0, 'front-left flat: nose down');
  const all = tiltFor(H, new Set([0, 1, 2, 3]), 0.1);
  assert.ok(Math.abs(all.dy + 0.1) < 1e-9 && Math.abs(all.rz) < 1e-9 && Math.abs(all.rx) < 1e-9);
});

// ------------------------------------------------------------------ maps: destroyed state
const { MAP_ORDER, build } = await loadMaps();
const digest = (solids) => {
  const h = createHash('sha256');
  for (const c of solids) h.update([c.minX, c.minY, c.minZ, c.maxX, c.maxY, c.maxZ].map((v) => v.toFixed(4)).join(',') + (c.surface || '') + (c.bulletPass ? 'p' : '') + ';');
  return h.digest('hex').slice(0, 16);
};
// (town: 1199 -> 1270 when every house casement was glazed, src/town_panes.js)
// glass: every piece of every glass batch within DESTRUCT.glassReach of the play area (BREAKALL; hkcentral -1 pane after REALGEO removed bus shelter inside footbridge stair)
const EXPECT = { pier: [10, 0, 86], bridge: [2, 0, 0], port: [14, 6, 26], town: [28, 2, 1270], hkcentral: [0, 0, 18], namwai: [0, 0, 919], oceanpark: [7, 0, 50], school: [0, 0, 120], peak: [16, 0, 278] };
// (peak: 235 for one release, when the vehicles' panes were not breakable; 278 again in round 6)
// (hkcentral: 14 -> 18 when the lobby's four cover blocks got flat glass screens in place of glass cases, which were never registered)

for (const key of MAP_ORDER) {
  test(`${key}: breaking every breakable prop removes its collider and patches nav; restore is exact`, () => {
    const { physics, nav, wb } = build(key);
    const reg = registryOf(wb);
    assert.ok(reg, 'map built through beginWorld');
    const objs = reg.finalize(physics.solids);
    const n = (k) => objs.filter((d) => d.kind === k).length;
    assert.deepEqual([n('crate'), n('pallet'), n('glass')], EXPECT[key], 'breakables (crate, pallet, glass)');
    const props = objs.filter((d) => d.collider);
    assert.ok(props.every((d) => d.collider.breakable), 'breakable flag for decals');
    // no breakable prop carries anything (load-bearing props stay solid)
    for (const d of props) {
      const c = d.collider;
      const onTop = physics.solids.some((o) => o !== c && Math.abs(o.minY - c.maxY) < DESTRUCT.supportGap && o.minX < c.maxX && o.maxX > c.minX && o.minZ < c.maxZ && o.maxZ > c.minZ);
      assert.ok(!onTop, `${key}: something rests on a breakable prop`);
    }
    const before = digest(physics.solids), nodes0 = nav.count, solids0 = physics.solids.slice();
    const mainBefore = nav.mainList.slice();
    const patcher = new NavPatcher(nav);
    let hadTop = 0;
    // a heavy prop (src/destruct_heavy.js) can have several colliders: all of them go before the checks
    const pieces = props.flatMap((d) => d.cols || [d.collider]);
    for (const d of props) {
      const cols = d.cols || [d.collider], at = [];
      for (const c of cols) {
        const cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2;
        // a ray aimed through the prop hits it before, and no longer after (bullets and LOS use physics.solids)
        const y = c.minY + Math.min(0.3, (c.maxY - c.minY) / 2), hit = {};
        const ix0 = Math.floor((cx - nav.minX) / nav.cell), iz0 = Math.floor((cz - nav.minZ) / nav.cell);
        if (nav.cellNodes(iz0 * nav.nx + ix0).some((id) => Math.abs(nav.nodeH[id] - c.maxY) <= 0.02)) hadTop++;
        const hitsBefore = physics.raycast(c.minX - 0.3, y, cz, 1, 0, 0, 0.6 + c.maxX - c.minX, hit) && hit.solid === c;
        at.push({ c, cx, cz, y, hitsBefore });
      }
      for (const { c } of at) { physics.solids.splice(physics.solids.indexOf(c), 1); patcher.patch(c, DESTRUCT.navMargin); }
      assert.equal(nav.mainList.length, new Set(nav.mainList).size);
      assert.ok(nav.mainList.every(id => nav.main[id] && !nav.dead[id]));
      for (const { c, cx, cz, y, hitsBefore } of at) {
        const hit = {};
        if (hitsBefore) assert.ok(!(physics.raycast(c.minX - 0.3, y, cz, 1, 0, 0, 0.6 + c.maxX - c.minX, hit) && hit.solid === c), 'ray passes');
        // no nav node is left standing on the old prop top in its own cell
        const ix = Math.floor((cx - nav.minX) / nav.cell), iz = Math.floor((cz - nav.minZ) / nav.cell);
        const cell = nav.cellNodes(iz * nav.nx + ix);
        assert.ok(cell.every((id) => Math.abs(nav.nodeH[id] - c.maxY) > 0.02), `${key}: nav node on the old prop top`);
      }
    }
    if (props.length) {
      assert.ok(hadTop > 0, 'some props had a nav node on top before breaking');
      assert.equal(physics.solids.length, solids0.length - pieces.length);
      for (let k = 0; k < nav.nx * nav.nz; k++) assert.ok(nav.cellNodes(k).every((id) => id < nav.count && !nav.dead[id]), 'cells point to live nodes');
    }
    // round reset: solids back in build order, nav as built
    physics.solids.length = 0; physics.solids.push(...solids0);
    patcher.restore();
    assert.equal(digest(physics.solids), before);
    assert.equal(nav.count, nodes0);
    assert.deepEqual(nav.mainList, mainBefore);
  });
}

const { Destructibles } = await import('../src/destruct.js');
for (const [name, epoch] of [['duel round', 2], ['team rematch', 135]]) {
  test(name + ' clears damage, repairs collisions and ignores last epoch packets', () => {
    const crate = { kind: 'crate', collider: box(1,1,1) }, glass = defs()[0];
    const solids = [crate.collider], d = Object.create(Destructibles.prototype);
    const restored = [];
    Object.assign(d, { defs: [glass,crate], solids, game: { physics: { solids: [] }, net: { hostId: 1 } },
      pending: [], state: new DestructState([glass,crate]), epoch: epoch-1,
      cars: { reset() {} }, fx: { reset() {} }, _showProp: (prop,on) => restored.push([prop,on]) });
    d.state.damage(0, 999); d.state.damage(1, 999);
    d.reset(epoch);
    d.onNet({ t:'dx', r:epoch-1, a:[0,2,1,1] },1);
    assert.deepEqual(d.snapshot(), []);
    assert.deepEqual(Array.from(d.state.dmg), [0,0]);
    assert.deepEqual(d.game.physics.solids, solids);
    assert.deepEqual(restored, [[crate,true]]);
    assert.equal(d.epoch, epoch);
  });
}

test('joiner snapshot restores permanent state silently without sound or flying debris', async () => {
  const { DxVisuals } = await import('../src/destruct_fx.js');
  const glassA = { kind: 'glass', axis: 'z', w: 1.2, h: 1.4, c: [0, 1.5, 0], box: box(0, 1.5, 0) };
  const glassB = { kind: 'glass', axis: 'z', w: 1.2, h: 1.4, c: [3, 1.5, 0], box: box(3, 1.5, 0) };
  const crate = { kind: 'crate', collider: box(6, 0.5, 0), box: box(6, 0.5, 0) };
  const car = { col: {} };
  const vglass = { kind: 'vglass', car, part: { kind: 'vglass', key: 'ws', bit: 0 }, box: box(9, 1.2, 0) };
  const lamp = { kind: 'lamp', car, part: { kind: 'lamp', key: 'head', bit: 1 }, box: box(12, 0.6, 0) };
  const all = [glassA, glassB, crate, vglass, lamp];

  const audioCalls = [], shardCalls = [], crackCalls = [], shatterCalls = [], propFxCalls = [], carParts = [], navPatches = [], shown = [];
  const d = Object.create(Destructibles.prototype);
  const solids = [crate.collider];
  Object.assign(d, {
    defs: all, solids, pending: [], epoch: 0,
    state: new DestructState(all),
    byCollider: new Map([[crate.collider, 2]]),
    nav: { patch: (c) => navPatches.push(c), restore() {} },
    cars: { reset() {}, setPart: (c, part, lvl) => carParts.push([part.key, lvl]), glassNormal: () => ({ x: 0, y: 1, z: 0 }) },
    fx: {
      crack: (id, at) => crackCalls.push([id, at.x, at.y, at.z]),
      clearCracks() {},
      shatterPane: (def) => shatterCalls.push(def),
      shards: () => shardCalls.push(1),
      breakProp: (col, seed, dir, silent) => propFxCalls.push({ col, silent }),
      reset() {},
    },
    _faces: () => [1, -1],
    _showProp: (def, on) => shown.push([def, on]),
    game: {
      physics: { solids, boxFree: () => true },
      net: { hostId: 1 },
      audio: { destruct: (kind, level, pos) => audioCalls.push({ kind, level, pos: [pos.x, pos.y, pos.z] }) },
      fx: { holes: { off() {} } },
    },
  });

  // Host sends full snapshot of already-broken objects to joining player
  d.onNet({ t: 'dx', r: 0, a: [0, 2, 1, 1, 2, 1, 3, 2, 4, 1] }, 1);
  assert.equal(audioCalls.length, 0, 'snapshot emits zero destruct audio');
  assert.equal(shardCalls.length, 0, 'snapshot spawns zero flying glass shards');
  assert.deepEqual(propFxCalls, [{ col: crate.collider, silent: true }], 'prop break passes silent=true');
  assert.equal(shatterCalls.length, 1, 'shattered pane mesh still applied');
  assert.deepEqual(crackCalls.map((c) => c[0]), [1], 'only level-1 cracked pane gets crack decal, not shattered pane');
  assert.equal(solids.length, 0, 'broken crate collider removed');
  assert.deepEqual(shown, [[crate, false]], 'broken crate triangles collapsed');
  assert.deepEqual(navPatches, [crate.collider], 'nav patched around broken crate');
  assert.deepEqual(carParts, [['ws', 1], ['ws', 2], ['head', 1]], 'car damage state restored');

  // Pending snapshot applied on reset(1) is also silent
  d.onNet({ t: 'dx', r: 1, a: [0, 2, 1, 1, 2, 1] }, 1);
  d.reset(1);
  assert.equal(audioCalls.length, 0, 'pending snapshot applied at reset emits zero audio');
  assert.equal(shardCalls.length, 0, 'pending snapshot applied at reset spawns zero shards');

  // Live single message still plays sound and spawns flying shards (1 -> 2)
  d.onNet({ t: 'dx', r: 1, i: 1, s: 2, p: [3, 1.5, 0], v: [0, 0, 1] }, 1);
  assert.equal(audioCalls.length, 1, 'live break plays destruct sound');
  assert.equal(shardCalls.length, 1, 'live break spawns flying shards');

  // DxVisuals.breakProp with silent=true leaves rubble planks without throwing splinters
  const debrisSpawned = [];
  const rubble = { count: 0, visible: false, instanceMatrix: { count: 20, needsUpdate: false }, setMatrixAt() {} };
  const fakeDx = {
    game: { qualityLevel: 'high', fx: { debris: [], addDebris: () => debrisSpawned.push(1) } },
    rubble,
    _available: () => 50,
  };
  DxVisuals.prototype.breakProp.call(fakeDx, box(0, 0.5, 0), 123, null, true);
  assert.equal(debrisSpawned.length, 0, 'silent breakProp throws no flying splinters');
  assert.equal(rubble.count, DESTRUCT.rubblePerProp, 'silent breakProp still lays down rubble planks');
});

test('glass crack, shards and shatter audio originate at impact point and respect pane bounds', async () => {
  const THREE = await import('three');
  const { DxVisuals } = await import('../src/destruct_fx.js');
  const pane = {
    kind: 'glass', axis: 'x', w: 2, h: 2, c: [1, 2, 3],
    box: { breakable: true, minX: 0.98, minY: 1, minZ: 2, maxX: 1.02, maxY: 3, maxZ: 4 },
  };
  const audioHits = [], debris = [];
  const d = Object.create(Destructibles.prototype);
  const game = {
    scene: new THREE.Scene(),
    qualityLevel: 'high',
    physics: { solids: [], groundY: () => 0, boxFree: () => true },
    audio: { destruct: (kind, level, pos) => audioHits.push({ kind, level, pos: [pos.x, pos.y, pos.z] }) },
    fx: {
      debris,
      addDebris: (p, v, s, c, life, floor) => debris.push({ p: p.clone(), v: v.clone(), s: s.clone(), life, floor }),
    },
  };
  // Stub document for DxVisuals canvas textures if not already present
  const noop = () => {};
  const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && k.startsWith('create') ? () => ({ addColorStop: noop }) : noop)), set: () => true });
  globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };
  const dx = new DxVisuals(game);
  dx.onMap(1, 0);

  Object.assign(d, {
    defs: [pane], solids: [], pending: [], epoch: 0,
    state: new DestructState([pane]),
    byCollider: new Map(), nav: null, cars: { reset() {} }, fx: dx, game,
  });

  const hit = new THREE.Vector3(1, 2.8, 3.8);
  const upDir = new THREE.Vector3(0.7, 0.7, 0).normalize();
  d.damage(0, 1, hit, upDir);
  d.damage(0, 999, hit, upDir);

  assert.equal(audioHits.length, 2);
  for (const ev of audioHits) {
    assert.ok(Math.hypot(ev.pos[0] - 1, ev.pos[1] - 2.8, ev.pos[2] - 3.8) < 0.03,
      `level ${ev.level} audio at ${ev.pos.join(',')} instead of impact 1,2.8,3.8`);
  }

  // A pane's pieces come from its own pool (src/destruct_shards.js), laid over the pane, never the shared debris pool
  assert.equal(debris.length, 0, 'a pane does not spend the shared debris pool');
  const pool = dx.glass.shards.blades, S = pool.d.length / pool.cap;
  assert.ok(pool.live >= 6 && pool.live <= GLASS.burst.high, `${pool.live} pieces`);
  for (let i = 0; i < pool.live; i++) {
    const y = pool.d[i * S + 1], z = pool.d[i * S + 2];
    assert.ok(y >= 1 - 1e-5 && y <= 3 + 1e-5, `piece y=${y} within [1, 3]`);
    assert.ok(z >= 2 - 1e-5 && z <= 4 + 1e-5, `piece z=${z} within [2, 4]`);
  }
  dx.update(1 / 60);

  // Vertical direction carries into shard vertical velocity
  debris.length = 0;
  dx.shards(new THREE.Vector3(1, 2, 3), 'x', 2, 2, new THREE.Vector3(0.7, 0.7, 0), 77, hit);
  const meanUp = debris.reduce((a, s) => a + s.v.y, 0) / debris.length;
  debris.length = 0;
  dx.shards(new THREE.Vector3(1, 2, 3), 'x', 2, 2, new THREE.Vector3(0.7, -0.7, 0), 77, hit);
  const meanDown = debris.reduce((a, s) => a + s.v.y, 0) / debris.length;
  assert.ok(meanUp > meanDown + 0.5, `upward dir (${meanUp.toFixed(2)}) throws shards higher than downward (${meanDown.toFixed(2)})`);

  // Corner crack decal stays contained within pane bounds
  dx.reset();
  dx.crack(0, new THREE.Vector3(1.02, 2.95, 3.95), new THREE.Vector3(1, 0, 0), 0.5, 0.4, pane);
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  dx.cracks.getMatrixAt(0, m);
  m.decompose(p, q, sc);
  // the card is cut to the pane in the vertex shader: its corners are clamped to aClip (in card units)
  const clip = dx.glass.clip, lo = [clip.getX(0), clip.getY(0)], hi = [clip.getZ(0), clip.getW(0)];
  assert.ok(hi[0] > lo[0] && hi[1] > lo[1], 'part of the star is on the pane');
  assert.ok(p.y + sc.y * hi[1] <= 3 + 1e-5 && p.y + sc.y * lo[1] >= 1 - 1e-5, `crack Y [${p.y + sc.y * lo[1]}, ${p.y + sc.y * hi[1]}] within [1, 3]`);
  const zs = [lo[0], hi[0]].map((x) => new THREE.Vector3(x, 0, 0).applyMatrix4(m).z);
  assert.ok(Math.max(...zs) <= 4 + 1e-5 && Math.min(...zs) >= 2 - 1e-5, `crack Z [${zs}] within [2, 4]`);
  assert.equal(dx.crack(0, new THREE.Vector3(1.02, 2.93, 3.95), new THREE.Vector3(1, 0, 0), 0.5, 0.4, pane), false, 'the same hit reported twice lays one star');
  assert.equal(dx.crack(0, new THREE.Vector3(1.02, 2.2, 3.2), new THREE.Vector3(1, 0, 0), 0.5, 0.4, pane), true, 'a second round lays a second star');

  // Determinism: replicated dx uses no Math.random
  const rnd = Math.random;
  Math.random = () => { throw new Error('Math.random in replicated shards'); };
  try {
    d.reset(1);
    d.onNet({ t: 'dx', r: 1, i: 0, s: 2, p: [1, 2.8, 3.8], v: [0.7, 0.7, 0] }, 1);
  } finally { Math.random = rnd; }
});
