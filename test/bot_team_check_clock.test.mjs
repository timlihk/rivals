// tools/bot-team-check.mjs judges the bots over windows of game time (__game.time), not wall time. The game
// clamps a frame's step to 50 ms, so a page drawing under 20 fps simulates less than the wall clock shows: a
// wall-clock window then judged the soldier on a fraction of the 45 s it names, and on a GPU shared with other
// headless pages the duel's spot / fire / kill checks failed together. These tests drive waitGame with a stub
// page whose game clock runs at a quarter of the wall clock, and check the option guard (a mistyped --map=peak
// used to run the default maps without a word), the duel's placement of the idle player, and the spread and
// fight verdicts.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { waitGame, badArgs, duelSpot, DUEL_SPOT, DUEL_SPOT_WIDE, spreadVerdict, fightVerdict } from '../tools/bot-team-check.mjs';

// a stub page: each nap advances the wall clock by `ms` and the game clock by ms * rate (50 ms steps at most per
// frame, so a page at 5 fps runs at a quarter speed)
function slowPage(rate, { doneAt = Infinity } = {}) {
  const game = { time: 100, player: { alive: true }, state: 'live' };
  let wall = 0;
  const b = { ev: async (expr) => vm.runInNewContext(expr, { __game: game }) };
  const nap = async (ms) => {
    wall += ms; game.time += (ms / 1000) * rate;
    if (game.time - 100 >= doneAt) game.player.alive = false;
  };
  return { b, nap, now: () => wall, game, wall: () => wall };
}

test('a window lasts its length in game time on a page that simulates at a quarter speed', async () => {
  const P = slowPage(0.25);
  const r = await waitGame(P.b, 100, 3, { nap: P.nap, now: P.now, cap: 8 });
  assert.equal(r.ok, true);
  assert.ok(P.game.time - 100 >= 3, `game time ran ${P.game.time - 100} s`);
  assert.ok(P.wall() >= 11900, `the wall clock ran ${P.wall()} ms, four times the window`);
});

test('the duel window ends early when the condition holds', async () => {
  const P = slowPage(0.25, { doneAt: 10 });
  const r = await waitGame(P.b, 100, 45, { doneExpr: '!__game.player.alive', nap: P.nap, now: P.now, cap: 8 });
  assert.equal(r.done, true);
  assert.ok(r.sim >= 10 && r.sim < 10.5, `ended at ${r.sim} s game time`);
});

test('a page too slow for the wall cap fails the window instead of passing a short one', async () => {
  const P = slowPage(0.05);
  const r = await waitGame(P.b, 100, 3, { nap: P.nap, now: P.now, cap: 4 });
  assert.equal(r.ok, false);
  assert.ok(r.sim < 3, `game time ${r.sim} s`);
});

test('unknown options are refused; --map and --maps are both known', () => {
  assert.deepEqual(badArgs(['--html=x.html', '--map=peak', '--maps=pier', '--ports=9850-9869']), []);
  assert.deepEqual(badArgs(['--mapz=peak', '--secs=10', 'stray']), ['--mapz=peak', 'stray']);
});

// a flat 0.5 m nav grid around the soldier at the origin facing -z (yaw 0); `wall(x, z)` blocks a line through it
function duelPage({ yaw = 0, fov = 100, wall = () => false } = {}) {
  const cell = 0.5, ids = new Map(), nodes = [];
  const nav = {
    nodeIdAt(x, y, z) {
      const k = Math.round(x / cell) + ',' + Math.round(z / cell);
      if (!ids.has(k)) { ids.set(k, nodes.length); nodes.push({ id: nodes.length, x: Math.round(x / cell) * cell, z: Math.round(z / cell) * cell, h: 0 }); }
      return ids.get(k);
    },
    node: (id) => nodes[id],
  };
  const physics = { los: (ax, ay, az, bx, by, bz) => { for (let t = 0; t <= 1; t += 0.02) if (wall(ax + (bx - ax) * t, az + (bz - az) * t)) return false; return true; } };
  return { bot: { yaw, diff: { fovPeriph: fov }, body: { x: 0, y: 0, z: 0 } }, nav, physics };
}

const offFacing = (spot, yaw) => { let a = Math.atan2(-spot.x, -spot.z) - yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); return Math.abs(a) * 180 / Math.PI; };

test('the idle player goes inside the soldier\'s view, 10-18 m away, never on its own node', () => {
  for (const yaw of [0, 1.2, -2.5, Math.PI]) {
    for (let seed = 1; seed <= 200; seed++) {
      const spot = duelSpot(duelPage({ yaw }), seed, DUEL_SPOT);
      assert.ok(spot, `seed ${seed} found a spot`);
      const d = Math.hypot(spot.x, spot.z);
      assert.ok(d >= DUEL_SPOT.rMin && d <= DUEL_SPOT.rMax + 0.5, `distance ${d}`);
      assert.ok(offFacing(spot, yaw) <= DUEL_SPOT.cone + 1e-9, `angle ${offFacing(spot, yaw)} at yaw ${yaw}`);
    }
  }
});

test('the spot is replayable from its seed and differs between seeds', () => {
  const a = duelSpot(duelPage(), 12345, DUEL_SPOT), b = duelSpot(duelPage(), 12345, DUEL_SPOT), c = duelSpot(duelPage(), 54321, DUEL_SPOT);
  assert.deepEqual(a, b);
  assert.notDeepEqual([a.x, a.z], [c.x, c.z]);
});

test('a soldier with a narrow view cone keeps the spot inside it', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const spot = duelSpot(duelPage({ fov: 20 }), seed, DUEL_SPOT);
    assert.ok(offFacing(spot, 0) <= 20 + 1e-9);
  }
});

test('no clear line in front of the soldier: no spot, instead of one behind it or on its node', () => {
  const blocked = duelPage({ wall: (x, z) => z < -2 && z > -3 }); // a wall across its whole front
  assert.equal(duelSpot(blocked, 7, DUEL_SPOT), null);
});

test('spread: a pair that passes close on one lane passes, a clump that stays together fails', () => {
  const pass = [[5, 4], [1.2, 6], [6, 1.1], [7, 5], [8, 6]];
  assert.equal(spreadVerdict(pass, 1.5).ok, true);
  const clump = [[1.0, 6], [1.2, 6], [1.4, 6], [3, 6], [1.1, 6]];
  assert.equal(spreadVerdict(clump, 1.5).ok, false);
  assert.equal(spreadVerdict([], 1.5).ok, false);
});

test('fight: a kill or a kill\'s worth of damage counts for each team, neither does not', () => {
  assert.deepEqual(fightVerdict([2, 3], [0, 0]).fought, [true, true]);
  assert.deepEqual(fightVerdict([0, 4], [300, 120]).fought, [true, true]); // red hurt blue for a full bar
  assert.deepEqual(fightVerdict([0, 4], [300, 40]).fought, [true, false]);
  assert.equal(fightVerdict([0, 0], [0, 0]).ok, false);
});

test('the duel spot also works with the older node-object nav (nodeAt only), as in earlier builds', () => {
  const page = duelPage();
  const { nodeIdAt, node } = page.nav;
  page.nav = { nodeAt: (x, y, z, r) => node(nodeIdAt(x, y, z, r)) };
  const spot = duelSpot(page, 99, DUEL_SPOT);
  assert.ok(spot && Math.hypot(spot.x, spot.z) >= DUEL_SPOT.rMin && offFacing(spot, 0) <= DUEL_SPOT.cone);
});

test('a soldier facing a wall gets the wide try: inside its view cone, never behind it', () => {
  // a wall across the front 45 deg either side: blocks every line to a narrow-cone spot
  const page = duelPage({ wall: (x, z) => z < -1 && Math.abs(x) < -z * Math.tan(55 * Math.PI / 180) });
  assert.equal(duelSpot(page, 5, DUEL_SPOT), null);
  const spot = duelSpot(page, 5, DUEL_SPOT_WIDE);
  assert.ok(spot, 'the wide try found a spot');
  assert.ok(offFacing(spot, 0) <= 100 + 1e-9 && offFacing(spot, 0) > 45, `angle ${offFacing(spot, 0)}`);
});
