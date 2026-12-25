// Bot strength per difficulty, in Node without a browser (BOTWEAK). A bot of each level fights a scripted
// target - strafing at 3 m/s between +/-3 m on a line 20 m away, the carbine in hand, each exposure starting
// from scratch - through the shipped senses, aim, trigger and ballistics against the real player hit volumes.
// It pins three things per level: how soon the first shot comes, how many shots hit, and whether those hits
// reach the target as damage (the delivery path the browser bench relies on). The bands are wide enough for
// small tuning and narrow enough that a change in reaction time, aim error or trigger discipline of the size
// that moved the browser bench fails here first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { simulation, seedRandom } from './helpers/bot_sim.mjs';
import { Physics } from '../src/physics.js';
import { Ballistics } from '../src/ballistics.js';
import { playerRaycast } from '../src/player_hitpose.js';
import { DIFFICULTY, PLAYER } from '../src/config.js';
import { CombatPart } from '../src/hits.js';
import { BOT_STRENGTH } from './helpers/bot_strength_bands.mjs';

const DT = 1 / 60;
const world = { map: { spawnsA: [[0, 0, -20]], spawnsB: [[0, 0, 0]], yawA: Math.PI, yawB: 0 }, physics: new Physics([]) };

// One level: `trials` exposures of `frames` frames each. Returns mean first-shot time (s), hit share and the
// damage that reached the target per trial. Hits go through the game's own CombatPart.hit (src/hits.js), so
// spawn protection and ownership apply exactly as in a match; `protect` holds the target protected.
function duel(difficulty, { trials, frames, seed }, protect = false) {
  seedRandom(seed);
  const { g, bots: [b] } = simulation(world, 1, difficulty), p = g.player;
  Object.assign(p.body, { r: PLAYER.radius, h: PLAYER.height });
  Object.assign(p, { vaulter: { active: false }, lean: 0, hitZone: () => 'body', raycast(...args) { return playerRaycast(this, ...args); } });
  b.brain.trySwitch = () => false; // the carbine throughout, magazine changes included
  g.ballistics = new Ballistics(g);
  const fire = g.ballistics.fire.bind(g.ballistics);
  let shots = 0, hits = 0, dmg = 0, firstSum = 0, fired = 0;
  g.ballistics.fire = (o) => { shots++; return fire(o); };
  const me = g.roster.get(1);
  g.roster.me = me.owner = me.id; // the target is this client's player, as the touch player is in the bench
  g.state = 'live';
  p.alive = true;
  p.damage = (amount) => { dmg += amount; };
  g._hurtLocal = CombatPart.prototype._hurtLocal;
  g.hit = (...args) => { hits++; if (protect) p.protectedUntil = g.time + 1; return CombatPart.prototype.hit.apply(g, args); };
  g.fx.tracer = () => {}; g.audio.whiz = () => {};
  for (let trial = 0; trial < trials; trial++) {
    b.reset(0, 0, 0, 0, DIFFICULTY[difficulty]); b.current = 'ar';
    b.body.onGround = true; // planted shooter: this isolated gunner bench omits moveBot / floor collision
    const phase = Math.random() * 4;
    let first = true;
    for (let i = 0; i < frames; i++) {
      const cycle = (phase + i * DT) % 4;
      p.body.x = cycle < 2 ? -3 + cycle * 3 : 9 - cycle * 3;
      p.body.vx = cycle < 2 ? 3 : -3;
      g.time += DT;
      b.senses.update(DT); b.gun.aim(DT); b.gun.fire(DT); g.ballistics.update(DT);
      if (first && b.gun.shots) { firstSum += DT * (i + 1); first = false; fired++; }
    }
    for (let i = 0; i < 10; i++) g.ballistics.update(DT);
    g.ballistics.reset();
  }
  return { fired, trials, first: firstSum / Math.max(1, fired), acc: hits / Math.max(1, shots), dmgPerTrial: dmg / trials };
}

const results = {};
for (const level of Object.keys(BOT_STRENGTH.levels)) {
  test(`bot strength: ${level} fires, hits and deals damage inside its band`, () => {
    const r = (results[level] = duel(level, BOT_STRENGTH.run));
    const band = BOT_STRENGTH.levels[level];
    const msg = level + ' ' + JSON.stringify(r);
    assert.equal(r.fired, r.trials, 'every exposure gets a shot off: ' + msg);
    assert.ok(r.first >= band.first[0] && r.first <= band.first[1], 'time to first shot: ' + msg);
    assert.ok(r.acc >= band.acc[0] && r.acc <= band.acc[1], 'hit share: ' + msg);
    assert.ok(r.dmgPerTrial >= band.dmg, 'damage reaching the target per exposure: ' + msg);
  });
}

test('bot strength: the levels stay ordered (faster and more accurate with each level)', () => {
  const order = Object.keys(BOT_STRENGTH.levels).map((k) => results[k] || duel(k, BOT_STRENGTH.run));
  for (let i = 1; i < order.length; i++) {
    assert.ok(order[i].first < order[i - 1].first, 'first shot sooner at each level');
    assert.ok(order[i].acc > order[i - 1].acc, 'more hits at each level: ' + order.map((o) => o.acc.toFixed(3)).join(' < '));
  }
});

test('bot strength: hits on a spawn-protected target deal nothing (the failure the browser bench hit)', () => {
  const r = duel('normal', { ...BOT_STRENGTH.run, trials: 10 }, true);
  assert.ok(r.acc > 0, 'the bot still hits');
  assert.equal(r.dmgPerTrial, 0, 'but no damage lands while the target is protected');
});
