// Stub game and soldiers for the AI team tests (no THREE scene, no nav): bots carry real Senses.
import { Roster } from '../../src/combatants.js';
import { DIFFICULTY } from '../../src/config.js';
import { Senses } from '../../src/bot_senses.js';

// an enemy / human soldier standing at (x, 0, z)
export const soldier = (x, z) => ({
  alive: true, life: 1, hp: 100, crouching: false, body: { x, y: 0, z, vx: 0, vy: 0, vz: 0 },
  chest(o) { return o.set(this.body.x, this.body.y + 1.2, this.body.z); },
  head(o) { return o.set(this.body.x, this.body.y + 1.65, this.body.z); },
});

// an AI bot at (x, z) looking along yaw (0: towards -z) with real Senses
export function stubBot(game, id, team, x, z, yaw = 0) {
  const bot = {
    game, id, team, yaw, alive: true, life: 1, hp: 100, remote: false, crouching: false, crouchT: 0,
    diff: DIFFICULTY.normal, body: { x, y: 0, z, vx: 0, vy: 0, vz: 0 }, spots: 0,
    gun: { onSpot() { bot.spots++; } },
    eye(o) { return o.set(this.body.x, this.body.y + 1.6, this.body.z); },
    chest(o) { return o.set(this.body.x, this.body.y + 1.2, this.body.z); },
  };
  bot.senses = new Senses(bot);
  return bot;
}

// game with a roster; los(ax, ay, az, bx, by, bz) decides every line of sight (default: clear)
export function stubGame() {
  const roster = new Roster(); roster.reset(1);
  const game = { time: 0, roster, map: {}, mode: 'tdm', ballistics: null, weather: null, los: () => true };
  game.physics = { los: (...a) => game.los(...a), losVec: (a, b) => game.los(a.x, a.y, a.z, b.x, b.y, b.z) };
  return game;
}

// run the senses of these bots for secs at 60 Hz
export function run(game, bots, secs, dt = 1 / 60) {
  for (let t = 0; t < secs; t += dt) { game.time += dt; for (const b of bots) b.senses.update(dt); }
}
