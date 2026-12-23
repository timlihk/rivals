// Unit tests for src/lookdev_view.js: camera resolution, free vs player modes, weapon visibility and param updates.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createView } from '../src/lookdev_view.js';

function makeHarness(cams = [], params = {}) {
  let playerCamCalls = 0;
  let feelCalls = 0;
  let resetArgs = null;
  const game = {
    settings: { fov: 80 },
    player: {
      pitch: 0,
      body: { onGround: false },
      applyCamera() { playerCamCalls++; },
      reset(x, y, z, yaw) { resetArgs = { x, y, z, yaw }; },
    },
    arsenal: {
      root: { visible: true },
      applyFeel() { feelCalls++; },
    },
  };
  const ctx = {
    P: { cam: null, fov: 0, noweapon: false, ...params },
    impl: { cams: () => cams },
    safe(_name, fn) { return fn(); },
  };
  const view = createView(game, ctx);
  return {
    game, ctx, view,
    get playerCamCalls() { return playerCamCalls; },
    get feelCalls() { return feelCalls; },
    get resetArgs() { return resetArgs; },
  };
}

function makeCam(fov = 75) {
  let projUpdates = 0;
  return {
    position: { v: null, set(x, y, z) { this.v = [x, y, z]; } },
    up: { v: null, set(x, y, z) { this.v = [x, y, z]; } },
    lookedAt: null,
    fov,
    lookAt(x, y, z) { this.lookedAt = [x, y, z]; },
    updateProjectionMatrix() { projUpdates++; },
    get projUpdates() { return projUpdates; },
  };
}

test('createView resolves default, named, custom-free and custom-player camera specs', () => {
  const cams = [
    { id: 'hero', pos: [1, 2, 3], look: [0, 1, 0], fov: 45 },
    { id: 'fps', mode: 'player', player: { pos: [4, 0, 5], look: [4, 1.6, 0] } },
    { id: 'fps-nowep', mode: 'player', weapon: false, player: { pos: [0, 0, 0], look: [0, 1.6, -5] } },
  ];
  const h = makeHarness(cams);
  h.view.reset();
  assert.equal(h.view.list(), cams);
  assert.equal(h.view.current().id, 'hero');
  assert.equal(h.game.arsenal.root.visible, false);
  assert.equal(h.game._inMatch(), false);

  // Free camera drives cam position/lookAt/fov and skips playerCam & weapon feel
  const cam = makeCam(75);
  h.game.player.applyCamera(cam, h.game.settings, 1);
  assert.deepEqual(cam.position.v, [1, 2, 3]);
  assert.deepEqual(cam.lookedAt, [0, 1, 0]);
  assert.equal(cam.fov, 45);
  assert.equal(cam.projUpdates, 1);
  h.game.arsenal.applyFeel(cam);
  assert.equal(h.playerCamCalls, 0);
  assert.equal(h.feelCalls, 0);

  // Switching to named player camera places player, shows weapon and delegates applyCamera/applyFeel
  const prevP = { ...h.ctx.P };
  h.ctx.P = { ...h.ctx.P, cam: { id: 'fps' } };
  h.view.onParams(prevP, h.ctx.P);
  assert.equal(h.view.current().id, 'fps');
  assert.equal(h.game.arsenal.root.visible, true);
  assert.equal(h.game._inMatch(), true);
  assert.equal(h.game.player.body.onGround, true);
  assert.equal(h.resetArgs.x, 4);
  assert.equal(h.resetArgs.z, 5);
  h.game.player.applyCamera(cam, h.game.settings, 2);
  h.game.arsenal.applyFeel(cam);
  assert.equal(h.playerCamCalls, 1);
  assert.equal(h.feelCalls, 1);

  // weapon: false or noweapon hides weapon and disables _inMatch
  h.view.apply(cams[2]);
  assert.equal(h.game.arsenal.root.visible, false);
  assert.equal(h.game._inMatch(), false);
});

test('createView handles custom pos/player overrides, unknown camera id fallback, empty list and fov override', () => {
  const h = makeHarness([], { fov: 65, noweapon: true });
  h.view.reset();
  assert.equal(h.view.current().id, 'default');
  assert.equal(h.game.settings.fov, 65);

  // Custom free camera
  const prev = { ...h.ctx.P };
  h.ctx.P = { ...h.ctx.P, cam: { pos: [9, 8, 7], look: [0, 0, 0] } };
  h.view.onParams(prev, h.ctx.P);
  assert.equal(h.view.current().id, 'custom');
  const cam = makeCam(50);
  h.game.player.applyCamera(cam, h.game.settings, 0);
  assert.deepEqual(cam.position.v, [9, 8, 7]);
  assert.equal(cam.fov, 65);

  // Custom player camera with noweapon=true hides weapon
  const prev2 = { ...h.ctx.P };
  h.ctx.P = { ...h.ctx.P, cam: { player: { pos: [1, 2, 3], look: [1, 3.6, -5] } } };
  h.view.onParams(prev2, h.ctx.P);
  assert.equal(h.view.current().id, 'custom-player');
  assert.equal(h.game.arsenal.root.visible, false);

  // Unknown camera id falls back to default (suppressing expected console.warn)
  const warn = console.warn;
  let warned = 0;
  console.warn = () => { warned++; };
  try {
    const prev3 = { ...h.ctx.P };
    h.ctx.P = { ...h.ctx.P, cam: { id: 'missing' } };
    h.view.onParams(prev3, h.ctx.P);
    assert.equal(h.view.current().id, 'default');
    assert.equal(warned, 1);
  } finally {
    console.warn = warn;
  }

  // Unrelated param change does not re-apply
  const curBefore = h.view.current();
  h.view.onParams({ ...h.ctx.P }, { ...h.ctx.P });
  assert.equal(h.view.current(), curBefore);
});
