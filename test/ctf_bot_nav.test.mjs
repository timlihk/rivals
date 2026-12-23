// Capture the Flag legs (src/ctf_bot_nav.js): a bot moving normally is never taken for stuck, however often it
// asks for a leg; a bot that really stands still gets shorter legs, then a wander step.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ctfHop } from '../src/ctf_bot_nav.js';
import { CTF } from '../src/config_ctf.js';

// a flat open nav: every point is walkable; randomNear returns the centre point (or a marked wander)
const nav = {
  nodeAt: (x, y, z) => ({ x, h: 0, z, id: 1 }),
  randomNear: (x, y, z, lo) => ({ x, h: 0, z, id: lo >= CTF.hopMin ? 99 : 2 }),
};
const bot = (x = 0) => ({ body: { x, y: 0, z: 0 }, game: { time: 0 } });

test('legs asked for a frame apart do not count as stuck', () => {
  const b = bot();
  for (let i = 0; i < 20; i++) {
    b.game.time += 1 / 60; b.body.x += 0.05; // 3 m/s, a leg every frame
    const n = ctfHop(nav, b, 100, 0, 0);
    assert.notEqual(n.id, 99, 'never a wander step while moving');
  }
  assert.equal(b.ctfStuck, 0);
});

test('a bot that does not move over the window gets shorter legs, then a wander step', () => {
  const b = bot();
  ctfHop(nav, b, 100, 0, 0);
  const first = ctfHop(nav, b, 100, 0, 0);
  assert.ok(Math.abs(first.x - CTF.hop) < 1e-9, 'a full hop to start with');
  let n = null;
  for (let i = 0; i < 3; i++) { b.game.time += CTF.stuckWindow + 0.01; n = ctfHop(nav, b, 100, 0, 0); }
  assert.equal(b.ctfStuck, 3);
  assert.equal(n.id, 99, 'wander after three windows without progress');
});

test('a close target is walked to directly', () => {
  const n = ctfHop(nav, bot(), 10, 0, 0);
  assert.equal(n.x, 10);
});
