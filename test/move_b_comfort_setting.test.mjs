// Tests for Package B Comfort Setting (Section 5): Camera movement selector in Accessibility,
// Reduced / Natural / Full bounds, reducedMotion/viewBob override, and Tier P bit-identity across all three tiers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPinGame, runPinScenario } from './helpers/move_b_pin.mjs';
import { createInputHarness } from './helpers/movement_replay.mjs';

const { GROUPS, buildSettingsBlock } = await import('../src/menu_settings.js');
const { t } = await import('../src/menu_text.js');
const { CAMERA_COMFORT, CAMERA_MOTION_IDS, DEFAULT_CAMERA_MOTION, resolveCameraMotion, comfortProfile } = await import('../src/camera_comfort.js');
const { AimPicture } = await import('../src/aim_picture.js');
const { PLAYER } = await import('../src/config.js');

const DEG = Math.PI / 180;
const FLAT_FLOOR = { minX: -120, minY: -1, minZ: -120, maxX: 120, maxY: 0, maxZ: 120, surface: 'stone' };

function makeDomMock() {
  const prevDoc = globalThis.document;
  const created = [];
  const makeNode = (tag) => {
    const attrs = new Map();
    const listeners = {};
    const node = {
      tagName: tag.toUpperCase(),
      className: '',
      dataset: {},
      hidden: false,
      innerHTML: '',
      _value: '',
      _selectedIndex: 0,
      options: [],
      children: [],
      classList: {
        _set: new Set(),
        toggle(c, on) { if (on) this._set.add(c); else this._set.delete(c); },
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
      appendChild(c) { this.children.push(c); return c; },
      prepend(...c) { this.children.unshift(...c); },
      get value() { return this._value; },
      set value(v) {
        this._value = String(v);
        const idx = this.options.findIndex((o) => o === this._value);
        this._selectedIndex = idx;
      },
      get selectedIndex() { return this._selectedIndex; },
      querySelector(sel) {
        if (sel === 'select[data-k="cameraMotion"]') return this._camSel || null;
        if (sel === '.tabs') return makeNode('div');
        if (sel.startsWith('.settings[data-group=')) return makeNode('div');
        return null;
      },
      querySelectorAll(sel) {
        if (sel === '.tab') return created.filter((n) => n._kind === 'tab');
        if (sel === '.settings') return created.filter((n) => n._kind === 'panel');
        return [];
      },
    };
    return node;
  };
  globalThis.document = {
    createElement(tag) {
      const root = makeNode(tag);
      const camSel = makeNode('select');
      camSel.dataset.k = 'cameraMotion';
      camSel.options = ['reduced', 'natural', 'full'];
      camSel.value = 'natural';
      root._camSel = camSel;
      for (const [id] of GROUPS) {
        const tab = makeNode('button'); tab._kind = 'tab'; tab.dataset.group = id; created.push(tab);
        const pan = makeNode('div'); pan._kind = 'panel'; pan.dataset.group = id; created.push(pan);
      }
      return root;
    },
  };
  return () => { globalThis.document = prevDoc; };
}

test('Comfort setting UI: Accessibility panel includes cameraMotion selector with Reduced / Natural / Full and non-blank fallback', async () => {
  assert.equal(DEFAULT_CAMERA_MOTION, 'natural');
  assert.deepEqual([...CAMERA_MOTION_IDS], ['reduced', 'natural', 'full']);
  const accessEntry = GROUPS.find(([id]) => id === 'access');
  assert.ok(accessEntry, 'access settings group exists');
  const html = accessEntry[2]();
  assert.match(html, /data-k="cameraMotion"/, 'Accessibility panel must contain cameraMotion select');
  assert.match(html, /value="reduced"/);
  assert.match(html, /value="natural"/);
  assert.match(html, /value="full"/);
  assert.notEqual(t('cameraMotion'), 'cameraMotion');
  assert.notEqual(t('camReduced'), 'camReduced');
  assert.notEqual(t('camNatural'), 'camNatural');
  assert.notEqual(t('camFull'), 'camFull');

  const restoreDoc = makeDomMock();
  try {
    const block = buildSettingsBlock();
    const camSel = block.el.querySelector('select[data-k="cameraMotion"]');
    assert.ok(camSel);
    // Simulate hud.syncSettings() assigning undefined when cameraMotion is not in DEFAULTS
    camSel.value = undefined;
    assert.equal(camSel.selectedIndex, -1);
    await new Promise((r) => queueMicrotask(r));
    assert.equal(camSel.value, 'natural');
    assert.ok(camSel.selectedIndex >= 0);
  } finally {
    restoreDoc();
  }
});

test('Comfort setting bounds match Section 5 table across Reduced, Natural, Full (desktop and touch) and honor reducedMotion', () => {
  // Reduced
  const rDesk = comfortProfile({ cameraMotion: 'reduced' }, false);
  const rTouch = comfortProfile({ cameraMotion: 'reduced' }, true);
  for (const p of [rDesk, rTouch]) {
    assert.equal(p.strafeDeg, 0);
    assert.equal(p.turnDeg, 0);
    assert.ok(p.leanRollMaxDeg <= 1.5);
    assert.ok(p.slideRollMaxDeg <= 0.75);
    assert.equal(p.sprintFovDeg, 0);
    assert.ok(p.slideFovDeg >= 0 && p.slideFovDeg <= 1);
    assert.equal(p.bobScale, 0.20);
  }

  // Natural (default)
  const nDesk = comfortProfile({ cameraMotion: 'natural' }, false);
  const nTouch = comfortProfile({ cameraMotion: 'natural' }, true);
  assert.ok(nDesk.strafeDeg >= 0.30 && nDesk.strafeDeg <= 0.55);
  assert.ok(nTouch.strafeDeg >= 0.30 && nTouch.strafeDeg <= 0.55);
  assert.ok(nDesk.turnDeg <= 0.20 && nTouch.turnDeg <= 0.20);
  assert.ok(nDesk.leanRollMaxDeg <= 3 && nTouch.leanRollMaxDeg <= 3);
  assert.ok(nDesk.slideRollMaxDeg <= 1.5 && nTouch.slideRollMaxDeg <= 1.5);
  assert.ok(nDesk.sprintFovDeg >= 1.5 && nDesk.sprintFovDeg <= 2.0);
  assert.ok(nTouch.sprintFovDeg >= 1.5 && nTouch.sprintFovDeg <= 2.0);
  assert.ok(nDesk.slideFovDeg <= 3 && nTouch.slideFovDeg <= 3);
  assert.ok(nDesk.bobScale >= 0.50 && nDesk.bobScale <= 0.65);
  assert.ok(nTouch.bobScale >= 0.50 && nTouch.bobScale <= 0.65);

  // Full
  const fDesk = comfortProfile({ cameraMotion: 'full' }, false);
  assert.equal(fDesk.strafeDeg, 0.80);
  assert.ok(fDesk.turnDeg <= 0.35);
  assert.equal(fDesk.leanRollMaxDeg, 9.17);
  assert.equal(fDesk.slideRollMaxDeg, 3.44);
  assert.equal(fDesk.sprintFovDeg, 4.0);
  assert.equal(fDesk.slideFovDeg, 6.0);
  assert.equal(fDesk.bobScale, 1.0);

  // Existing reducedMotion / viewBob=false overrides any cameraMotion to 'reduced'
  assert.equal(resolveCameraMotion({ cameraMotion: 'full', reducedMotion: true }), 'reduced');
  assert.equal(resolveCameraMotion({ cameraMotion: 'full', viewBob: false }), 'reduced');
  assert.equal(resolveCameraMotion({}), 'natural');
});

test('Comfort setting keeps lean/slide roll and bob within envelope and keeps gameplay state bit-identical across all 3 tiers', () => {
  const pic = Object.create(AimPicture.prototype);
  pic.frame = {};
  const hook = {
    beforeDraw(g, dt) { return !!pic.applyCamera(g, dt); },
    afterDraw(g, active) { if (active) pic.restoreCamera(g); },
  };
  const traces = [];
  for (const mode of ['reduced', 'natural', 'full']) {
    const settings = { fov: 80, sens: 1, adsSens: 1, invertY: false, autoLean: false, autoVault: false, cameraMotion: mode };
    const r = runPinScenario({
      boxes: [FLAT_FLOOR],
      frames: 60,
      settings,
      drawHook: hook,
      stepFn({ frame, h }) {
        if (frame < 30) { h.keyDown('KeyW'); h.keyDown('KeyE'); h.keyDown('ShiftLeft'); }
        if (frame === 30) { h.keyDown('KeyC'); }
      },
    });
    traces.push(r.trace);
  }
  assert.deepEqual(traces[0], traces[1], 'reduced vs natural gameplay trace must be bit-identical');
  assert.deepEqual(traces[1], traces[2], 'natural vs full gameplay trace must be bit-identical');

  // Verify drawn lean roll in Reduced/Natural stays clamped even at full Q/E lean
  const h = createInputHarness({ touch: false });
  try {
    for (const [mode, maxLeanDeg] of [['reduced', 1.5], ['natural', 3.0], ['full', 9.2]]) {
      const { g, player } = createPinGame({ boxes: [FLAT_FLOOR] });
      const p2 = Object.create(AimPicture.prototype); p2.frame = {};
      g.settings = { fov: 80, sens: 1, adsSens: 1, invertY: false, autoLean: false, autoVault: false, cameraMotion: mode };
      player.reset(0, 0, 0, 0);
      for (let i = 0; i < 30; i++) {
        h.keyDown('KeyE');
        g.time += 1 / 60;
        player.update(1 / 60, h.input, g.settings);
        player.applyCamera(g.camera, g.settings, g.time);
        p2.applyCamera(g, 1 / 60);
        const rollDeg = Math.abs(g.camera.rotation.z) / DEG;
        assert.ok(rollDeg <= maxLeanDeg + 1e-3, `${mode}: drawn roll ${rollDeg.toFixed(3)}° > ${maxLeanDeg}°`);
        p2.restoreCamera(g);
        h.input.endFrame();
      }
    }
  } finally {
    h.restore();
  }
});
