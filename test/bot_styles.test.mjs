// Match styles, special-device decisions, sound reaction and reload retreats of the AI (BOTS2).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DIFFICULTY, NOISE } from '../src/config.js';
import { AI_SPECIALS, SHRINK } from '../src/config_specials.js';
import { BOT_STYLES } from '../src/config_bot_team.js';
import { matchStyle } from '../src/bot_roles.js';
import { thinkSpecials } from '../src/bot_specials.js';
import { scoutContact } from '../src/bot_drone.js';
import { createStock } from '../src/drone_stock.js';
import { EVALUATORS } from '../src/bot_eval.js';
import { fightRange } from '../src/bot_approach.js';
import { soldier, stubBot, stubGame, run } from './helpers/bot_stub.mjs';

const { easy, normal, hard } = DIFFICULTY;

function withRandom(value, fn) {
  const random = Math.random;
  Math.random = () => value;
  try { return fn(); } finally { Math.random = random; }
}

// a team match of four bots a side (ids 100..107, even ids on team 1)
function teamMatch(ws = 164, id = 7) {
  const list = [];
  const game = { tdm: { ws, id }, roster: { list } };
  for (let i = 0; i < 8; i++) {
    const bot = { id: 100 + i, team: i % 2 ? 0 : 1, game, diff: normal };
    list.push({ id: bot.id, team: bot.team, kind: 'bot', ent: bot });
  }
  return { game, bots: list.map((c) => c.ent) };
}

test('styles: every side of four gets four different styles, kept across respawns', () => {
  const { game, bots } = teamMatch();
  for (const b of bots) matchStyle(b);
  for (const team of [0, 1]) {
    const names = bots.filter((b) => b.team === team).map((b) => b.style.name);
    assert.equal(new Set(names).size, 4, `team ${team}: ${names}`);
  }
  const first = bots.map((b) => b.style);
  bots[0].specialUses.drone = 2;
  for (const b of bots) matchStyle(b); // a respawn in the same match
  assert.deepEqual(bots.map((b) => b.style), first);
  assert.equal(bots[0].specialUses.drone, 2, 'the per-match use counters survive a respawn');
  game.tdm = { ws: 99, id: 8 };          // the next match
  for (const b of bots) matchStyle(b);
  assert.equal(bots[0].specialUses.drone, 0);
  for (const s of BOT_STYLES) assert.ok(s.range > 0 && s.depth > 0 && s.depth < 1 && s.width > 0 && typeof s.mid === 'string');
});

test('styles: the preferred fighting range follows the style', () => {
  const rusher = { style: BOT_STYLES.find((s) => s.name === 'rusher') };
  const marksman = { style: BOT_STYLES.find((s) => s.name === 'marksman') };
  assert.ok(fightRange('ar', rusher) < fightRange('ar', null));
  assert.ok(fightRange('ar', marksman) > fightRange('ar', null));
});

test('reload retreat: a trained bot under fire on an empty magazine breaks contact; a rookie does not', () => {
  const ctx = { memValid: true, memSeen: true, sinceSeen: 0, sinceVisible: 0, visible: true, underFire: true, inCover: false,
    ammoFrac: 0.1, hpFrac: 0.9, retreated: false, underUnseenFire: false };
  assert.ok(EVALUATORS.retreat(ctx, normal) > EVALUATORS.engage({ ...ctx, spotted: true }, normal));
  assert.equal(EVALUATORS.retreat(ctx, easy), 0);
  assert.equal(EVALUATORS.retreat({ ...ctx, ammoFrac: 0.8 }, hard), 0);
  assert.equal(EVALUATORS.retreat({ ...ctx, retreated: true }, normal), 0, 'once per fight');
});

// a bot that is ready to decide on a device: rifle out, nothing on cooldown, enemy in view at dist m
function deviceBot(diff, dist, visible = true) {
  const g = { time: 100, specials: { allowed: () => true, slot: () => ({ drone: {} }), stock: createStock() }, roster: null };
  const foe = { shrinkBody: 1 };
  const bot = {
    game: g, diff, id: 100, team: -1, current: 'ar', weapons: { ar: {} }, gun: { react: 0, burstLeft: 3 },
    specialUses: { drone: 0, grapple: 0, shrink: 0 }, specialReady: 0, specialSpawn: 0, _specThink: 0,
    lifeShrinks: 0, switchCd: 0, body: { x: 0, y: 0, z: 0, onGround: true }, path: null,
    senses: { visible, dist, focus: { ent: foe }, mem: { valid: false }, hurtT: -99 },
  };
  return bot;
}

test('shrink ray: only at close range, at most once per life, never for a far target', () => {
  const near = deviceBot(normal, SHRINK.range * AI_SPECIALS.shrinkKeep - 1);
  withRandom(0, () => thinkSpecials(near, 1));
  assert.equal(near.current, 'shrink');
  assert.equal(near.specialUses.shrink, 1);
  assert.equal(near.lifeShrinks, 1);
  // back on the rifle, cooldown over: the cap for this life holds
  Object.assign(near, { current: 'ar', switchCd: 0, specialReady: 0, _specThink: 0 });
  withRandom(0, () => thinkSpecials(near, 1));
  assert.equal(near.current, 'ar');
  const far = deviceBot(hard, SHRINK.range + 5);
  withRandom(0, () => thinkSpecials(far, 1));
  assert.equal(far.current, 'ar');
});

test('device rates: rookies are rare, elites the most willing, cooldowns keep it far from spam', () => {
  const R = AI_SPECIALS.rates;
  for (const k of ['drone', 'shrink', 'grapple']) {
    assert.ok(R.ROOKIE[k] < R.VETERAN[k] && R.VETERAN[k] <= R.ELITE[k], k);
    assert.ok(R.ROOKIE[k] <= 0.05, `rookie ${k}`);
  }
  for (const r of Object.values(R)) assert.ok(r.cooldown >= 20);
  assert.ok(AI_SPECIALS.droneRepeat >= 30 && AI_SPECIALS.droneTeamGap > 0);
});

test('drone scout: only for a fresh, out-of-sight contact at a useful distance, not while hurt', () => {
  const bot = deviceBot(hard, 20, false);
  bot.scoutStart = -Infinity;
  const mem = { valid: true, reached: false, x: 0, z: -25, age: () => 2 };
  bot.senses.mem = mem;
  assert.equal(scoutContact(bot), true);
  bot.senses.visible = true;
  assert.equal(scoutContact(bot), false, 'it can see the enemy itself');
  bot.senses.visible = false;
  mem.age = () => AI_SPECIALS.scoutAge + 1;
  assert.equal(scoutContact(bot), false, 'stale contact');
  mem.age = () => 2;
  bot.senses.hurtT = bot.game.time;
  assert.equal(scoutContact(bot), false, 'under fire');
  bot.senses.hurtT = -99;
  bot.scoutStart = bot.game.time - 1;
  assert.equal(scoutContact(bot), false, 'flew one a moment ago');
  bot.scoutStart = -Infinity;
  mem.z = -2;
  assert.equal(scoutContact(bot), false, 'too close to bother');
});

test('hearing: the report waits for the reaction time, stays at the source and is not postponed', () => {
  const game = stubGame();
  const bot = stubBot(game, 100, 0, 0, 0);
  const foe = soldier(0, -20);
  game.roster.add({ id: 100, team: 0, kind: 'bot', ent: bot });
  game.roster.add({ id: 200, team: 1, kind: 'bot', ent: foe });
  game.los = () => false;
  run(game, [bot], 0.1);
  const S = bot.senses, tr = S.tracks.get(200);
  S.hear(0, 0, -20, NOISE.gunshot, 200);
  const due = tr.soundDue;
  assert.ok(due > game.time, 'not known at once');
  run(game, [bot], 0.05);
  S.hear(8, 0, -8, NOISE.gunshot, 200); // a second shot from elsewhere does not move or delay the first report
  assert.equal(tr.soundDue, due);
  run(game, [bot], bot.diff.reaction);
  assert.ok(tr.mem.valid, 'heard');
  assert.ok(Math.hypot(tr.mem.x - 0, tr.mem.z + 20) < 8, 'remembered near where the first shot came from');
});

test('smoke: a puff on the sight line blocks it, other particles and puffs off the line do not', async () => {
  const { smokeBlocks } = await import('../src/bot_smoke.js');
  const { MOBILE } = await import('../src/config_touch.js');
  const tile = MOBILE.assist.smokeTile;
  const puff = { tile, x: 0, y: 1.6, z: -10, size0: 2, size1: 3 };
  const spark = { tile: tile + 1, x: 0, y: 1.6, z: -5, size0: 5, size1: 5 };
  const game = { time: 1, fx: { particles: { normal: { n: 2, parts: [spark, puff] } } } };
  const o = { x: 0, y: 1.6, z: 0 }, v = { x: 0, y: 0, z: -1 };
  const ray = { end: 20 }; // the distance travels in an object, not as a double argument
  assert.equal(smokeBlocks(game, o, v, ray), true);
  ray.end = 5;
  assert.equal(smokeBlocks(game, o, v, ray), false, 'the target stands before the smoke');
  game.time = 2; puff.x = 6; ray.end = 20;
  assert.equal(smokeBlocks(game, o, v, ray), false, 'the puff drifted off the line (re-read next frame)');
});
