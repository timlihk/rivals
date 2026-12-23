import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createScaleController, createFrameGate } from '../src/render_scale.js';
import { RENDER } from '../src/config_render.js';

function extractMethod(src, name) {
  const m = src.match(new RegExp(`^  ${name}\\([^)]*\\)\\s*\\{`, 'm'));
  assert.ok(m, `found ${name} definition in src/main.js`);
  const braceStart = src.indexOf('{', m.index);
  let depth = 0;
  for (let i = braceStart; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) {
      return src.slice(braceStart, i + 1);
    }
  }
  throw new Error(`unclosed ${name}`);
}

const mainSrc = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
const setSettingBody = extractMethod(mainSrc, 'setSetting');
const setSettingFn = new Function(
  'mapKey', 'RENDER', 'createScaleController', 'createFrameGate', 'prepareMapAssets', 'syncWeatherRow',
  'normalizeAccessSetting', 'onAccessSettingApplied',
  `return function setSetting(k, v) ${setSettingBody}`,
)((m) => m, RENDER, createScaleController, createFrameGate, () => {}, () => {}, (g, k, v) => v, () => {});

function makeGame() {
  const scaleCalls = [];
  const game = {
    settings: { batterySaver: false },
    fpsCap: RENDER.fps.cap,
    scaleCtl: createScaleController({ budgetMs: 1000 / RENDER.fps.cap }),
    frameGate: createFrameGate(RENDER.fps.cap),
    _sinceDraw: 5,
    _probeT: 1.2,
    post: {
      scale: 1,
      setScale(s) {
        this.scale = s;
        scaleCalls.push(s);
      },
      setQuality() {},
    },
    audio: { setVolume() {}, voice: true },
    net: { close() {} },
    hud: { syncSettings() {} },
  };
  return { game, scaleCalls };
}

function stepDown(game, frameMs) {
  for (let i = 0; i < 60; i++) {
    const s = game.scaleCtl.feed(frameMs);
    if (s) game.post.setScale(s);
  }
}

test('toggling batterySaver syncs post chain render scale to the recreated scale controller', () => {
  const { game, scaleCalls } = makeGame();

  // Dynamic resolution drops scale below 1 while batterySaver is off
  stepDown(game, 33.3);
  assert.ok(game.post.scale < 1, `expected reduced scale < 1, got ${game.post.scale}`);

  // Enable batterySaver: scaleCtl resets to 1, post.scale must match immediately
  setSettingFn.call(game, 'batterySaver', true);
  assert.equal(game.fpsCap, RENDER.fps.saver);
  assert.equal(game.scaleCtl.scale, 1);
  assert.equal(game.post.scale, game.scaleCtl.scale, 'post.scale synced when enabling batterySaver');
  assert.equal(scaleCalls.at(-1), 1);

  // Drop scale again under 30 Hz saver (e.g., 55 ms frames > 33.3 ms * over)
  stepDown(game, 55);
  assert.ok(game.post.scale < 1, `expected reduced scale < 1 in saver mode, got ${game.post.scale}`);

  // Lift the batterySaver cap: post.scale must return to 1 instead of staying stuck at reduced resolution
  setSettingFn.call(game, 'batterySaver', false);
  assert.equal(game.fpsCap, RENDER.fps.cap);
  assert.equal(game.scaleCtl.scale, 1);
  assert.equal(game.post.scale, game.scaleCtl.scale, 'post.scale synced when disabling batterySaver');

  // Even after lifting cap with plenty of GPU headroom, scaleCtl at 1 never emits a raise
  game.scaleCtl.measure(4);
  for (let i = 0; i < 200; i++) {
    assert.equal(game.scaleCtl.feed(16.6), null);
  }
  assert.equal(game.post.scale, 1);
});
