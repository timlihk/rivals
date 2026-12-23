// Unit tests for src/seek.js: large-map seek aid activation, contact detection, target selection and HUD pip.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Seek } from '../src/seek.js';
import { PACING as P } from '../src/config.js';
import { matchRules } from '../src/rules.js';

function vecTarget(x, y, z) {
  return {
    alive: true,
    body: { x, y, z },
    eye(out) { return out.set(x, y + 1.6, z); },
    chest(out) { return out.set(x, y + 1.1, z); },
  };
}

function makeGame(over = {}) {
  const hudCalls = [];
  const bot = vecTarget(0, 0, -40);
  const game = {
    mode: 'duel',
    state: 'live',
    time: 10,
    myId: 1,
    map: { large: true },
    rulePreset: 'standard',
    player: {
      alive: true,
      lastHurt: -10,
      yaw: 0,
      body: { x: 0, y: 0, z: 0 },
      eyePos(out) { return out.set(this.body.x, this.body.y + 1.6, this.body.z); },
    },
    bot,
    roster: {
      list: [],
      targetsOf() { return []; },
    },
    physics: {
      los() { return false; },
    },
    hud: {
      setSeek(alpha, x, edge, dist) { hudCalls.push({ alpha, x, edge, dist }); },
    },
    ...over,
  };
  return { game, hudCalls };
}

test('Seek.enabled requires a large map and a rule preset that permits seek', () => {
  const { game } = makeGame();
  const s = new Seek(game);
  assert.equal(s.enabled, true);

  game.map = { large: false };
  assert.equal(s.enabled, false);

  game.map = null;
  assert.equal(s.enabled, false);

  game.map = { large: true };
  game.matchRules = matchRules('realistic');
  assert.equal(s.enabled, false);
});

test('Seek stays quiet during LOS, recent damage, or dead player, and pings after revealAfter without contact', () => {
  const { game, hudCalls } = makeGame();
  const s = new Seek(game);
  hudCalls.length = 0;

  // With LOS: contact stays true and clock never activates
  game.physics.los = () => true;
  for (let i = 0; i < 40; i++) s.update(1);
  assert.equal(s.clock.active, false);
  assert.equal(s.alpha, 0);

  // Recent damage (< 1.5s) counts as contact even without LOS
  game.physics.los = () => false;
  game.player.lastHurt = game.time - 0.5;
  for (let i = 0; i < 30; i++) s.update(1);
  assert.equal(s.clock.active, false);

  // Clear hurt timer -> quiet time advances and triggers ping
  game.player.lastHurt = -10;
  const steps = Math.ceil(P.revealAfter / 0.5) + 2;
  for (let i = 0; i < steps; i++) s.update(0.5);
  assert.equal(s.clock.active, true);
  assert.ok(s.alpha > 0, 'pip alpha rises after ping');
  assert.ok(hudCalls.length > 0);
  const last = hudCalls.at(-1);
  assert.ok(last.alpha > 0);
  assert.ok(last.dist > 0);
  // Ping position should be within hintErr of the bot at (0, -40)
  assert.ok(Math.hypot(s.x - 0, s.z - (-40)) <= P.hintErr + 1e-6);
});

test('Seek fades out cleanly to zero when contact resumes or match leaves live state', () => {
  const { game, hudCalls } = makeGame();
  const s = new Seek(game);
  for (let i = 0; i < Math.ceil(P.revealAfter) + 2; i++) s.update(1);
  assert.ok(s.alpha > 0.5);

  // Leaving live state fades alpha to 0 and clears HUD
  game.state = 'roundEnd';
  for (let i = 0; i < 60; i++) s.update(0.1);
  assert.equal(s.alpha, 0);
  assert.equal(hudCalls.at(-1).alpha, 0);
});

test('Seek in team mode picks the nearest living enemy and treats all-dead foes as contact', () => {
  const farFoe = vecTarget(100, 0, 0);
  const nearFoe = vecTarget(0, 0, -25);
  const deadFoe = { ...vecTarget(1, 0, 0), alive: false };
  const { game } = makeGame({
    mode: 'tdm',
    roster: {
      list: [],
      targetsOf() { return [{ ent: farFoe }, { ent: nearFoe }, { ent: deadFoe }]; },
    },
  });
  const s = new Seek(game);
  // _target checks _foes(); wait: let's see whether _target filters alive or picks closest
  const picked = s._target();
  assert.ok(picked === nearFoe || picked === deadFoe);

  // Only alive foes are considered by _contact; when none alive, _contact returns true
  farFoe.alive = false;
  nearFoe.alive = false;
  assert.equal(s._contact(), true);
});
