// AI teammate rules and the squad's CPU budget (6.5): pure maths, then stub games.
import test from 'node:test';
import assert from 'node:assert/strict';
import { AI_TEAM } from '../src/config_bot_team.js';
import { laneBlocked, blastNear, spacingPenalty, separation, inTheWay, calloutQuality } from '../src/bot_team_math.js';
import { fallbackFoe, laneClear, fillMates, steerApart } from '../src/bot_team.js';
import { BOT_HOOKS } from '../src/bot_hooks.js';
import { Squad } from '../src/bot_squad.js';
import { WEAPONS } from '../src/config.js';
import { soldier, stubBot, stubGame } from './helpers/bot_stub.mjs';

const mate = (id, x, z, o = {}) => ({ id, x, y: 0, z, cy: 1.2, vx: 0, vz: 0, human: false, hasDest: false, dx: 0, dz: 0, ...o });
const list = (...m) => Object.assign(m, { n: m.length });

test('fire lane: a teammate near the line and nearer than the target blocks the shot', () => {
  // shooter eye (0, 1.5, 0) aiming along -z at a target 20 m away
  const L = list(mate(1, 0, 0), mate(2, 0.5, -8));
  assert.equal(laneBlocked(0, 1.5, 0, 0, 0, -1, 20, L, L.n, 1, 0.6), true, '0.5 m off the line at 8 m');
  const wide = list(mate(1, 0, 0), mate(2, 0.9, -8));
  assert.equal(laneBlocked(0, 1.5, 0, 0, 0, -1, 20, wide, wide.n, 1, 0.6), false, '0.9 m off: clear');
  const behind = list(mate(2, 0, -25));
  assert.equal(laneBlocked(0, 1.5, 0, 0, 0, -1, 20, behind, behind.n, 1, 0.6), false, 'beyond the target');
  const back = list(mate(2, 0, 3));
  assert.equal(laneBlocked(0, 1.5, 0, 0, 0, -1, 20, back, back.n, 1, 0.6), false, 'behind the shooter');
  const self = list(mate(1, 0, -5));
  assert.equal(laneBlocked(0, 1.5, 0, 0, 0, -1, 20, self, self.n, 1, 0.6), false, 'itself never blocks');
});

test('blast: no explosive when a teammate is inside the radius of the aim point', () => {
  const L = list(mate(2, 3, -18));
  assert.equal(blastNear(0, 1.2, -20, L, L.n, 1, 4.5), true);
  assert.equal(blastNear(0, 1.2, -30, L, L.n, 1, 4.5), false);
});

test('spacing: destinations near a teammate or its destination score -3', () => {
  const L = list(mate(1, 0, 0), mate(2, 10, 0, { hasDest: true, dx: 20, dz: 5 }));
  assert.equal(spacingPenalty(12, 0, L, L.n, 1, AI_TEAM), -3, 'next to teammate 2');
  assert.equal(spacingPenalty(21, 6, L, L.n, 1, AI_TEAM), -3, 'next to where 2 is going');
  assert.equal(spacingPenalty(0.5, 0, L, L.n, 1, AI_TEAM), 0, 'its own position does not count');
  assert.equal(spacingPenalty(30, -10, L, L.n, 1, AI_TEAM), 0);
});

test('separation: bodies within 1 m push apart, even on the same spot', () => {
  const o = { x: 0, z: 0 };
  separation(0, 0, list(mate(2, 0.5, 0)), 1, 1, AI_TEAM, o);
  assert.ok(o.x < -0.5 && Math.abs(o.z) < 1e-9, 'pushed away from the teammate');
  separation(0, 0, list(mate(2, 1.5, 0)), 1, 1, AI_TEAM, o);
  assert.deepEqual(o, { x: 0, z: 0 });
  separation(0, 0, list(mate(2, 0, 0)), 1, 1, AI_TEAM, o);
  assert.ok(Math.hypot(o.x, o.z) > 1, 'same spot: still parts');
});

test('separation: the realism bubble pushes a teammate 1.2 m away, steerApart honours the flag', () => {
  const A = { ...AI_TEAM, separateDist: AI_TEAM.separateDistReal, separateGain: AI_TEAM.separateGainReal };
  const o = { x: 0, z: 0 };
  separation(0, 0, list(mate(2, 1.2, 0)), 1, 1, A, o);
  assert.ok(o.x < 0, 'the widened bubble keeps a team > 1.5 m apart');
  const { bot, m } = arena();
  m.body.x = 1.2; m.body.z = 0;
  BOT_HOOKS.alertRealism = true;
  const out = { x: 0, z: 0 };
  steerApart(bot, out);
  assert.ok(out.x < 0, 'realism profile: steerApart pushes at 1.2 m');
  BOT_HOOKS.alertRealism = false;
  const out2 = { x: 0, z: 0 };
  steerApart(bot, out2);
  assert.deepEqual(out2, { x: 0, z: 0 }, 'legacy profile: steerApart leaves 1.2 m alone');
  BOT_HOOKS.alertRealism = true;
});

test('in the way: an idle body ahead of a moving teammate steps aside, not one to the side', () => {
  const m = mate(2, 0, 0, { vx: 0, vz: -4 });
  assert.equal(inTheWay(0.3, -1.5, m, AI_TEAM), true);
  assert.equal(inTheWay(1.5, -1.5, m, AI_TEAM), false);
  assert.equal(inTheWay(0, 1.5, m, AI_TEAM), false, 'behind it');
  assert.equal(inTheWay(0.3, -1.5, mate(2, 0, 0), AI_TEAM), false, 'a standing teammate');
});

test('callout quality scales with the listener', () => {
  assert.deepEqual(calloutQuality('VETERAN', AI_TEAM), { conf: 0.4, err: 6 });
  assert.ok(calloutQuality('ROOKIE', AI_TEAM).conf < 0.4 && calloutQuality('ELITE', AI_TEAM).conf > 0.4);
});

// bot 100 (blue) at the origin; teammate 101 (blue); enemy 200 (red)
function arena() {
  const game = stubGame(), R = game.roster;
  const bot = stubBot(game, 100, 0, 0, 0), m = stubBot(game, 101, 0, 0.4, -8), foe = soldier(0, -20);
  R.add({ id: 100, team: 0, kind: 'bot', owner: 1, ent: bot });
  R.add({ id: 101, team: 0, kind: 'bot', owner: 1, ent: m });
  R.add({ id: 200, team: 1, kind: 'bot', owner: 1, ent: foe });
  return { game, bot, m, foe };
}

test('laneClear on a roster: the teammate in front blocks, an explosive near it too', () => {
  const { bot, m } = arena(), eye = { x: 0, y: 1.6, z: 0 }, dir = { x: 0, y: 0, z: -1 };
  assert.equal(laneClear(bot, eye, dir, 20, WEAPONS.ar), false);
  m.body.x = 3;
  assert.equal(laneClear(bot, eye, dir, 20, WEAPONS.ar), true, 'moved out of the line');
  m.body.z = -18;
  assert.equal(laneClear(bot, eye, dir, 20, WEAPONS.gl), false, 'grenade launcher: teammate beside the target');
  m.alive = false;
  assert.equal(laneClear(bot, eye, dir, 20, WEAPONS.gl), true, 'dead teammates do not count');
});

test('fallback foe: the nearest living enemy, never a teammate; null with no enemy', () => {
  const { game, bot, foe } = arena();
  assert.equal(fallbackFoe(bot).id, 200);
  const far = soldier(0, 60);
  game.roster.add({ id: 201, team: 1, kind: 'remote', owner: 3, ent: far });
  foe.alive = false;
  assert.equal(fallbackFoe(bot).id, 201);
  game.roster.remove(200); game.roster.remove(201);
  assert.equal(fallbackFoe(bot), null);
});

test('fillMates reuses its records and counts only the living team', () => {
  const { game, m } = arena(), out = [];
  fillMates(game.roster, 0, out);
  assert.equal(out.n, 2);
  const rec = out[0];
  m.alive = false;
  fillMates(game.roster, 0, out);
  assert.equal(out.n, 1);
  assert.equal(out[0], rec, 'same record object');
});

test('squad: at most 2 thinks per frame with 6 bots, and every bot gets its turn', () => {
  const game = stubGame(), R = game.roster, got = new Map();
  game.squad = new Squad(game);
  for (let i = 0; i < 6; i++) {
    const id = 100 + i, ent = { alive: true, remote: false, body: { x: i, y: 0, z: 0 }, update() { if (game.squad.grantThink()) got.set(id, (got.get(id) || 0) + 1); } };
    R.add({ id, team: i % 2, kind: 'bot', owner: 1, ent });
  }
  let maxPer = 0;
  for (let f = 0; f < 30; f++) {
    const before = [...got.values()].reduce((a, b) => a + b, 0);
    game.squad.update(1 / 60);
    maxPer = Math.max(maxPer, [...got.values()].reduce((a, b) => a + b, 0) - before);
  }
  assert.equal(maxPer, 2);
  assert.equal(game.squad.stats.thinksMax, 2);
  assert.equal(got.size, 6, 'no bot starves');
  assert.ok([...got.values()].every((n) => n >= 8));
});

test('squad: one large-map path search per frame, small maps unlimited', () => {
  const game = stubGame();
  game.squad = new Squad(game);
  game.squad.update(1 / 60);
  assert.equal(game.squad.grantPath(true), true);
  assert.equal(game.squad.grantPath(true), false);
  assert.equal(game.squad.grantPath(false), true);
  game.squad.update(1 / 60);
  assert.equal(game.squad.grantPath(true), true, 'a new frame');
});
