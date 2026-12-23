import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { HUD } from '../src/hud.js';
import { createFrameGate } from '../src/render_scale.js';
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
const tickBody = extractMethod(mainSrc, '_tick');
// the frame's dynamic-resolution hooks (src/dynres_runtime.js) are imported by main.js; here they stand down
const tickFn = new Function('held', 'dynActive', 'probeBefore', 'afterDraw', `return function _tick(dt) ${tickBody}`)(() => false, () => false, () => false, () => {});

function makeEl() {
  return {
    textContent: '',
    innerHTML: '',
    style: {},
    dataset: {},
    classList: { toggle() {}, add() {}, remove() {} },
    firstElementChild: { style: {} },
    children: [{ style: {} }, { style: {} }, { style: {} }, { style: {} }],
    closest: () => ({ style: {} }),
  };
}

function runTicks({ fpsCap, tickHz, ticks, hidden = false, contextLost = false }) {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const elements = new Map();
  const getEl = (id) => {
    if (!elements.has(id)) elements.set(id, makeEl());
    return elements.get(id);
  };
  globalThis.document = { hidden, getElementById: getEl };
  globalThis.window = { innerWidth: 1180, innerHeight: 820 };

  try {
    const hud = Object.create(HUD.prototype);
    hud.bannerTok = 0;
    hud.hurt = 0;
    hud.slotKey = '';
    hud.fpsT = 0;
    hud.fpsN = 0;
    hud.minimap = { update() {} };

    const game = {
      state: 'live',
      paused: false,
      mp: null,
      time: 0,
      roundTime: 90,
      frames: 0,
      drawn: 0,
      contextLost,
      _sinceDraw: 0,
      timing: { match: 0 },
      profile: { cls: 'desktop' },
      post: {},
      settings: { showFps: true },
      frameGate: createFrameGate(fpsCap),
      netSync: { frames: { tick() {} } },
      input: { releaseAll() {}, endFrame() {}, tb: {} },
      camera: { fov: 80 },
      player: {
        hp: 100,
        alive: true,
        scoped: false,
        concussion: 0,
        stamina: { frac: 1, exhausted: false, breath: { value: 1, state: 'ready' } },
      },
      bot: { hp: 100 },
      arsenal: {
        current: 'ar',
        slots: ['ar'],
        grenades: 2,
        ads: 0,
        peekAt: 0,
        heldFrag: null,
        states: { ar: { def: { name: 'CARBINE', melee: false, mag: 30 }, ammo: 30, reserve: 90, reloading: false } },
        spread: () => 1,
      },
      hud,
      _flushDeferredTier() {},
      _inMatch() { return true; },
      _perf() {},
      render() {},
      update(dt) {
        this.time += dt;
        this.hud.update(dt);
      },
    };
    hud.game = game;

    const dt = 1 / tickHz;
    for (let i = 0; i < ticks; i++) tickFn.call(game, dt);
    return { fpsText: getEl('fps').textContent, drawn: game.drawn, frames: game.frames, hud };
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
}

test('HUD FPS counter reports drawn frames rather than simulation ticks under battery saver', () => {
  // 1 second of 60 Hz ticks under 30 FPS battery saver: 30 frames drawn, 60 ticks
  const saver60 = runTicks({ fpsCap: RENDER.fps.saver, tickHz: 60, ticks: 60 });
  assert.equal(saver60.drawn, 30);
  assert.equal(saver60.frames, 60);
  assert.equal(saver60.fpsText, '30 FPS');

  // 1 second of 60 Hz ticks under 60 FPS cap: 60 frames drawn
  const normal60 = runTicks({ fpsCap: RENDER.fps.cap, tickHz: 60, ticks: 60 });
  assert.equal(normal60.drawn, 60);
  assert.equal(normal60.fpsText, '60 FPS');

  // 1 second of 120 Hz ProMotion ticks under 60 FPS cap and 30 FPS saver
  const normal120 = runTicks({ fpsCap: RENDER.fps.cap, tickHz: 120, ticks: 120 });
  assert.equal(normal120.drawn, 60);
  assert.equal(normal120.fpsText, '60 FPS');

  const saver120 = runTicks({ fpsCap: RENDER.fps.saver, tickHz: 120, ticks: 120 });
  assert.equal(saver120.drawn, 30);
  assert.equal(saver120.fpsText, '30 FPS');
});

test('HUD FPS counter does not count frames when hidden or context is lost', () => {
  const lost = runTicks({ fpsCap: RENDER.fps.cap, tickHz: 60, ticks: 60, contextLost: true });
  assert.equal(lost.drawn, 0);
  assert.equal(lost.hud.fpsN, 0);
  assert.equal(lost.fpsText, '');

  const hid = runTicks({ fpsCap: RENDER.fps.cap, tickHz: 60, ticks: 60, hidden: true });
  assert.equal(hid.drawn, 0);
  assert.equal(hid.hud.fpsN, 0);
  assert.equal(hid.fpsText, '');
});
