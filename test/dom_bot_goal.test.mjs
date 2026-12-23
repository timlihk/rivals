// Bot objectives in Hold mode turned into movement (src/dom_bot_goal.js): the assignment itself is
// dom_bot.js's (test/dom_bot.test.mjs); here it is the destination, the objective assignment loop and the one
// hook into the existing goal system (Brain._go), with combat goals left alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createState } from '../src/dom_rules.js';
import { DOM } from '../src/dom_config.js';
import { HOLD } from '../src/config_hold.js';
import { assignHoldBots, holdDest, installHoldGoal } from '../src/dom_bot_goal.js';
import { Brain } from '../src/bot_brain.js';

const PTS = [[0, 0, 0], [60, 0, 0], [120, 0, 0]];

// a nav stub: every point of ground is walkable at height 0, and randomNear answers with a node of its own
function nav() {
  return {
    nodeAt: (x, y, z) => ({ x, h: 0, z }),
    randomNear: (x, y, z, rMin, rMax) => ({ x: x + rMin, h: 0, z }),
  };
}

const bot = (id, team, x, z) => ({ id, team, alive: true, body: { x, y: 0, z }, domAssign: null });
const combatant = (b) => ({ id: b.id, team: b.team, kind: 'bot', ent: b });

function world(bots, points) {
  const st = createState({ points });
  const game = { mode: 'hold', time: 0, map: { spawnsA: [[0, 0, -40]], spawnsB: [[120, 0, 40]] }, nav: nav(), dom: { st }, roster: { list: bots.map(combatant) } };
  for (const b of bots) b.game = game;
  return { game, st };
}

test('a bot outside its point walks towards it, in hops short enough for the pathfinder', () => {
  const b = bot(100, 0, 0, 100); // 100 m away from A
  const { game } = world([b], PTS);
  b.domAssign = { pt: 0, role: 'capture', at: 0, dist: 100 };
  const n = holdDest(game, b);
  assert.ok(n, 'there is a destination');
  const d = Math.hypot(n.x - b.body.x, n.z - b.body.z), toPoint = Math.hypot(n.x, n.z);
  assert.ok(d <= HOLD.hop + 2, `a hop, not the whole way: ${d.toFixed(1)} m`);
  assert.ok(toPoint < 100, 'and it is towards the point');
});

test('a bot at its point holds inside the capture circle, on the side the enemy comes from', () => {
  const b = bot(100, 0, 0, 3); // standing near A's centre
  const enemy = bot(101, 1, 0, 60); // the enemy is at +z
  const { game } = world([b, enemy], PTS);
  b.domAssign = { pt: 0, role: 'defend', at: 0, dist: 3 };
  const n = holdDest(game, b);
  assert.ok(n);
  assert.ok(Math.hypot(n.x - 0, n.z - 0) <= DOM.radius, 'inside the capture circle');
  assert.ok(n.z > 0, 'standing towards the threat, not on the far side');
  // the same for a capture assignment: the stance is the same, only the goal differs
  b.domAssign = { pt: 0, role: 'capture', at: 0, dist: 3 };
  assert.ok(Math.hypot(holdDest(game, b).x - 0, holdDest(game, b).z - 0) <= DOM.radius);
});

test('no objective, no assignment or no Hold match means no destination of our own', () => {
  const b = bot(100, 0, 0, 50);
  const { game } = world([b], PTS);
  assert.equal(holdDest(game, b), null, 'no assignment');
  b.domAssign = { pt: 9, role: 'capture', at: 0, dist: 0 };
  assert.equal(holdDest(game, b), null, 'a point index the state does not have');
  b.domAssign = { pt: 0, role: 'capture', at: 0, dist: 0 };
  assert.ok(holdDest(game, b));
  game.mode = 'tdm';
  assert.ok(holdDest(game, b), 'the destination itself is mode-agnostic (the hook is what checks the mode)');
  game.dom.st = null;
  assert.equal(holdDest(game, b), null);
});

test('assignHoldBots gives every living AI bot an objective and drops the dead ones', () => {
  const blue = [bot(100, 0, -10, 0), bot(101, 0, -12, 4)], red = [bot(102, 1, 20, 0)];
  const { game, st } = world([...blue, ...red], PTS);
  st.owner[1] = 0; // blue owns B
  st.cap[1] = 1;
  const n = assignHoldBots(game);
  assert.equal(n, 3);
  for (const b of [...blue, ...red]) {
    assert.ok(b.domAssign, `bot ${b.id} has an objective`);
    assert.ok(b.domAssign.pt >= 0 && b.domAssign.pt <= 2);
    assert.ok(['capture', 'defend', 'roam'].includes(b.domAssign.role));
  }
  assert.equal(blue[0].domAssign.pt, 0, 'blue owns B, so a blue bot goes for the nearest point it does not own');
  red[0].alive = false;
  assignHoldBots(game);
  assert.equal(red[0].domAssign, null, 'a dead bot has no objective');
});

test('a full team staffs the near points before anyone is sent across the map', () => {
  const blue = [0, 1, 2, 3].map((i) => bot(100 + i, 0, -20, i));
  const { game } = world(blue, PTS);
  assignHoldBots(game);
  const far = blue.filter((b) => b.domAssign && b.domAssign.pt === 2).length;
  assert.equal(far, 0, 'C is the enemy wing and it stays empty');
  assert.equal(blue.filter((b) => b.domAssign.pt === 0).length, 2, 'half the team on the home wing');
});

test('the Brain hook redirects a patrol and leaves a fight alone', () => {
  assert.equal(installHoldGoal(), true, 'first install patches');
  assert.equal(installHoldGoal(), false, 'second install is a no-op');
  const b = bot(100, 0, 0, 100);
  const { game } = world([b], PTS);
  b.domAssign = { pt: 0, role: 'capture', at: 0, dist: 100 };
  const picked = [];
  const fake = { goal: 'patrol', bot: b, dest: null, repathT: 0 };
  b._setPath = (node) => { picked.push(node); fake.dest = node; return true; };
  const lane = { x: 50, h: 0, z: 50 }; // the lane point the patrol would have picked
  Brain.prototype._go.call(fake, lane);
  assert.equal(picked.length, 1);
  assert.notEqual(picked[0], lane, 'the objective replaces the lane point');
  assert.ok(picked[0].z < b.body.z && picked[0].z > 0, 'and it is on the way to A');
  // a combat goal keeps its own destination exactly as it was before Hold existed
  fake.goal = 'cover';
  Brain.prototype._go.call(fake, lane);
  assert.equal(picked[1], lane);
  // and in Team Deathmatch the lane point is untouched
  fake.goal = 'patrol';
  game.mode = 'tdm';
  Brain.prototype._go.call(fake, lane);
  assert.equal(picked[2], lane);
});

test('a hop that finds no route falls back to walkable ground at once (no standing still)', () => {
  const b = bot(100, 0, 0, 100);
  const { game } = world([b], PTS);
  b.domAssign = { pt: 0, role: 'capture', at: 0, dist: 100 };
  // the nav answers a hop, but the pathfinder fails: the hook asks for a wander step in the same call
  const tries = [];
  const fake = { goal: 'patrol', bot: b, dest: null, repathT: 0 };
  b._setPath = (node) => { tries.push(node); return tries.length > 1; };
  Brain.prototype._go.call(fake, { x: 1, h: 0, z: 1 });
  assert.equal(tries.length, 2, 'a second destination in the same think');
});
