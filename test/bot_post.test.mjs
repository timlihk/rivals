// BOTS3: weapon weight on bot movement, the jump lip read from config, and the marksman's fighting post.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DIFFICULTY, PLAYER, WEAPONS } from '../src/config.js';
import { BOT_TUNING } from '../src/bot_hooks.js';
import { MARKSMAN, STYLE_ROUTE } from '../src/config_bot_team.js';
import { botMoveMul } from '../src/bot_special.js';
import { needsJump } from '../src/bot_move.js';
import { wantedWeapon } from '../src/bot_arms.js';
import { anglePost, findPost, isMarksman, lanePoint, postDecision } from '../src/bot_post.js';

const marksman = { name: 'marksman', depth: 0.43, width: 1.2, range: 1.32, mid: 'ak12' };
const rusher = { name: 'rusher', depth: 0.69, width: 0.45, range: 0.78, mid: 'mp7' };

// a bot carrying one weapon, no gadgets in play
function carrier(current, o = {}) {
  return {
    current, chillMul: 1, shrinkSpeed: 1,
    spin: { moveMul: () => 1 },
    ...o,
  };
}

test('weapon weight slows a bot the way it slows the player', () => {
  assert.equal(botMoveMul(carrier('ar')), WEAPONS.ar.moveMul);
  assert.equal(botMoveMul(carrier('sniper')), WEAPONS.sniper.moveMul);
  assert.ok(botMoveMul(carrier('sniper')) < botMoveMul(carrier('revolver')), 'a .338 is slower than a .44');
  // the spinning barrels and the weapon's own weight stack, exactly as in weapons_special.js
  const spun = botMoveMul(carrier('minigun', { spin: { moveMul: () => 0.7 } }));
  assert.equal(spun, 0.7 * WEAPONS.minigun.moveMul);
  // the freeze ray chill and the shrink ray slow it too
  assert.ok(Math.abs(botMoveMul(carrier('ar', { chillMul: 0.5, shrinkSpeed: 0.8 })) - 0.4) < 1e-9);
  // a weapon the table does not know costs nothing
  assert.equal(botMoveMul(carrier('not-a-gun')), 1);
});

test('the jump lip is the body step height plus the bot margin, from one source', () => {
  const lip = PLAYER.stepHeight + BOT_TUNING.jumpStepMargin;
  assert.equal(needsJump({ h: lip - 0.005 }, 0), false, 'a lip inside the step is walked over');
  assert.equal(needsJump({ h: lip + 0.005 }, 0), true, 'a lip above it needs the legs to leave the ground');
  assert.equal(needsJump({ h: 0.1, jump: true }, 0), true, 'the nav marks some waypoints as jumps outright');
  assert.equal(needsJump({ h: 1.5 }, 1.0), true, 'measured from the feet, not the floor');
  // one source: move the config and the threshold follows
  assert.equal(needsJump({ h: 0.5 }, 0, 0.6, 0), false);
  assert.equal(needsJump({ h: 0.5 }, 0, 0.42, 0), true);
});

test('marksman post: holds the angle, gives it up after two shots or when pushed', () => {
  assert.equal(postDecision(30, true, 0, false), 'hold');
  assert.equal(postDecision(30, true, 1, false), 'hold');
  assert.equal(postDecision(30, true, MARKSMAN.shots, false), 'repost');
  assert.equal(postDecision(30, true, 0, true), 'repost', 'pushed off the angle');
  assert.equal(postDecision(30, false, 0, false), 'repost', 'not on an angle yet');
  assert.equal(postDecision(MARKSMAN.rushed - 0.5, true, 0, false), 'yield');
  assert.equal(postDecision(MARKSMAN.rushed + 0.5, true, 0, false), 'hold');
  assert.equal(postDecision(MARKSMAN.far + 12, false, 0, false), 'repost', 'closes to the band');
  // the band itself: 25-40 m, and never inside the distance it refuses to duel at
  assert.ok(MARKSMAN.near >= MARKSMAN.rushed && MARKSMAN.near <= 25 && MARKSMAN.far >= 40);
  assert.ok(MARKSMAN.sidearm > MARKSMAN.rushed, 'the sidearm is out before it starts backing off');
});

test('marksman weapon: the sidearm comes out when it is rushed', () => {
  const bot = (dist) => ({
    style: marksman, current: 'm82', forceGun: null, diff: { simple: false }, game: { tdm: {} },
    kit: { close: 'shotgun', mid: 'ak12', long: 'm82' },
    weapons: Object.fromEntries(['ak12', 'm82', 'revolver', 'knife', 'shotgun'].map((id) => [id, { ammo: 10, reserve: 30 }])),
    senses: { visible: true, dist },
  });
  assert.equal(wantedWeapon(bot(MARKSMAN.sidearm - 1), MARKSMAN.sidearm - 1), 'revolver');
  assert.equal(wantedWeapon(bot(30), 30), 'm82', 'the long gun for its angle');
  assert.equal(wantedWeapon(bot(15.5), 15.5), 'ak12', 'the mid gun in the switch band');
  // the style knob only touches the marksman: every other style keeps the old table at 9 m
  const close = bot(9);
  close.current = 'shotgun';
  close.style = rusher;
  close.kit.close = 'shotgun';
  assert.equal(wantedWeapon(close, 9), 'shotgun');
  close.style = marksman;
  assert.equal(wantedWeapon(close, 9), 'revolver', 'the same 9 m with a long gun in hand');
});

// a nav grid whose every node is walkable, one cover spot per candidate, all lines of sight clear
function stubWorld({ cover = true, los = true } = {}) {
  const nav = {
    main: [],
    nodeAt(x, y, z) { const id = nav.main.push(1) - 1; return { id, x, y, z, h: y }; },
    findCover() { return cover ? { id: 0 } : null; },
  };
  const physics = { los: () => los };
  return { game: { nav, physics, time: 100, tdm: {} }, nav };
}

function stubBot(world, style = marksman) {
  return { style, body: { x: 0, y: 0, z: 0 }, team: 1, game: world.game, badDest: null, badDestUntil: 0 };
}

test('a post must be in the band, able to shoot from, and never in the open', () => {
  const threat = { x: 0, y: 0, z: 0 };
  const world = stubWorld();
  const bot = stubBot(world);
  const out = { node: null, low: false };
  let found = 0;
  for (let i = 0; i < 40; i++) {
    const n = findPost(bot, threat, null, out);
    if (!n) continue;
    found++;
    const d = Math.hypot(n.x - threat.x, n.z - threat.z);
    assert.ok(d >= MARKSMAN.near - 2 && d <= MARKSMAN.far + 2, `post at ${d.toFixed(1)} m outside 25-40 m`);
    assert.ok(out.low !== undefined);
  }
  assert.equal(found, 40, 'a world with cover everywhere always yields a post');

  // no cover near the spot: never a post (the bot would be standing in the open with a scope)
  const open = stubWorld({ cover: false });
  assert.equal(findPost(stubBot(open), threat, null, { node: null, low: false }), null);
  // no line of sight from the spot: no post either
  const blind = stubWorld({ los: false });
  assert.equal(findPost(stubBot(blind), threat, null, { node: null, low: false }), null);
});

test('a new post keeps its distance from the angle being given up', () => {
  const threat = { x: 0, y: 0, z: 0 };
  const world = stubWorld();
  const bot = stubBot(world);
  const first = findPost(bot, threat, null, { node: null, low: false });
  assert.ok(first);
  for (let i = 0; i < 30; i++) {
    const n = findPost(bot, threat, first, { node: null, low: false });
    assert.ok(n);
    assert.ok(Math.hypot(n.x - first.x, n.z - first.z) >= MARKSMAN.avoid - 1e-9, 'moved to a different angle');
  }
});

test('watching the approach: the angle sits in the band of the enemy lane, not of the bot', () => {
  const world = stubWorld();
  const bot = stubBot(world);
  bot.game.map = { spawnsA: [[-30, 0, 0]], spawnsB: [[30, 0, 0]] };
  const lane = lanePoint(bot);
  assert.ok(lane, 'a map with spawn areas has an approach to watch');
  assert.equal(lane.x, 30 - 60 * MARKSMAN.laneShare, 'team 1 watches the blue approach');
  assert.equal(lane.z, 0);
  const n = anglePost(bot, { node: null, low: false });
  assert.ok(n, 'the world has an angle for it');
  const d = Math.hypot(n.x - lane.x, n.z - lane.z);
  assert.ok(d >= MARKSMAN.near - 2 && d <= MARKSMAN.far + 2);
  assert.equal(isMarksman(bot), true, 'a marksman in team play holds a post');
  assert.equal(isMarksman({ style: marksman, game: { tdm: null } }), false, 'in a duel the style fights like any bot');
  assert.equal(isMarksman({ style: rusher, game: { tdm: {} } }), false);
  assert.equal(isMarksman({}), false);
  // no spawn areas (a duel map without them, or a test game): no lane, and the caller falls back
  delete bot.game.map;
  assert.equal(lanePoint(bot), null);
  assert.equal(anglePost(bot, { node: null, low: false }), null);
});
