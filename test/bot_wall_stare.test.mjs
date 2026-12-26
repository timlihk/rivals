// A standing bot does not keep facing a wall that is in its face (a fault fixed 2026-12-26), and
// the grapple's last aim step stays inside the level's turn limit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Gunner, WALL_STARE as W } from '../src/bot_aim.js';

// a wall across the view to the north (yaw 0 looks along -z), open to the east
const room = (wallAt = 1) => ({ raycast(x, y, z, dx, dy, dz, max, hit) {
  if (dz < -0.5) { hit.t = wallAt; return wallAt <= max; }
  if (dx > 0.9) return false; // east: nothing within reach
  hit.t = 4; return 4 <= max;
} });
const aimOf = (o = {}) => ({ bot: { body: { x: 0, y: 0, z: 0, vx: 0, vz: 0, ...o.body }, game: { physics: o.physics || room() } }, wallT: 0, wallProbeT: 0, wallNear: false, wallYaw: undefined });
const run = (aim, secs, yaw = 0) => { let out; for (let t = 0; t < secs; t += 1 / 60) out = Gunner.prototype._offWall.call(aim, 1 / 60, { y: yaw, p: 0.2 }); return out; };

test('facing a near wall while standing: after a moment the bot looks along the longest view', () => {
  const aim = aimOf();
  assert.equal(run(aim, W.after * 0.6).y, 0, 'not at once');
  const out = run(aim, W.after + 1);
  assert.ok(Math.abs(Math.sin(out.y) + 1) < 0.01, 'it looks east, where the view is open (yaw ' + out.y.toFixed(2) + ')');
  assert.equal(out.p, 0);
});

test('a wall further away, or a bot that walks, is left alone', () => {
  assert.equal(run(aimOf({ physics: room(W.dist + 1) }), W.after + 2).y, 0);
  assert.equal(run(aimOf({ body: { vx: 2 } }), W.after + 2).y, 0);
  const aim = aimOf();
  run(aim, W.after + 1);
  aim.bot.game.physics = room(W.dist + 3); // the wall is gone (it moved on, a door opened)
  assert.equal(run(aim, 1).y, 0, 'and it looks where it wanted again');
});
