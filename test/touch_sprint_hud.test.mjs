// Tests for Item 3 (Tier P): touch sprint boundary arc & slide readiness indicator.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { createInputHarness, runControllerScenario, firstTraceDiff } from './helpers/movement_replay.mjs';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { useLegacyStandardProfile } from './helpers/standard_profile.mjs';

const { TOUCH } = await import('../src/config_touch.js');
const { SLIDE } = await import('../src/config_move.js');
const { stickVector } = await import('../src/touch_look.js');
const { touchLayout } = await import('../src/touch_layout.js');
const { mountTouchSettings } = await import('../src/touch_settings.js');

const sprintHudMod = await import('../src/touch_sprint_hud.js').catch(() => null);

function makePlayerState(overrides = {}) {
  return {
    alive: true,
    frozen: false,
    sprinting: true,
    sliding: false,
    body: { vx: 0, vz: -7.2, onGround: true },
    stamina: { value: 100, exhausted: false },
    slider: { s: { active: false, cooldown: 0 } },
    vaulter: { active: false },
    ...overrides,
  };
}

test('TOUCH.stick defines sprint threshold matching Input.down(ShiftLeft)', () => {
  assert.equal(TOUCH.stick.sprint, 0.93);
  assert.ok(TOUCH.stick.sprintMinSpeed > 0);
});

test('computeTouchMoveIndicators reflects 58/59 px, diagonal, exhausted stamina, wall block, and slide conditions', () => {
  assert.ok(sprintHudMod, 'src/touch_sprint_hud.js must exist');
  const { computeTouchMoveIndicators, createTouchMoveHudState } = sprintHudMod;
  const R = TOUCH.stick.radius;
  const out = createTouchMoveHudState();

  // 58 px: below 0.93 threshold -> neither sprintZone nor sprinting nor slideReady
  const v58 = stickVector(0, -58, R);
  const input = { touch: true, touchOn: true, flyMode: false, moveX: v58.x, moveY: v58.y };
  const p = makePlayerState();
  computeTouchMoveIndicators(input, makePlayerState({ sprinting: false }), out);
  assert.deepEqual(out, { sprintZone: false, sprinting: false, slideReady: false });

  // 59 px on open ground, eligible and >= 6 m/s -> sprintZone, sprinting, slideReady
  const v59 = stickVector(0, -59, R);
  input.moveX = v59.x; input.moveY = v59.y;
  computeTouchMoveIndicators(input, p, out);
  assert.deepEqual(out, { sprintZone: true, sprinting: true, slideReady: true });

  // 45 deg diagonal at full radius -> below 0.93 forward threshold
  const v45 = stickVector(R * Math.SQRT1_2, -R * Math.SQRT1_2, R);
  input.moveX = v45.x; input.moveY = v45.y;
  computeTouchMoveIndicators(input, makePlayerState({ sprinting: false }), out);
  assert.deepEqual(out, { sprintZone: false, sprinting: false, slideReady: false });

  // 59 px with exhausted stamina -> sprintZone true, sprinting false, slideReady false
  input.moveX = v59.x; input.moveY = v59.y;
  computeTouchMoveIndicators(input, makePlayerState({ sprinting: false, stamina: { value: 0, exhausted: true } }), out);
  assert.deepEqual(out, { sprintZone: true, sprinting: false, slideReady: false });

  // 59 px blocked against a wall (player.sprinting true in Standard, actual post-collision speed 0)
  computeTouchMoveIndicators(input, makePlayerState({ sprinting: true, body: { vx: 0, vz: 0, onGround: true } }), out);
  assert.deepEqual(out, { sprintZone: true, sprinting: false, slideReady: false });

  // Slide readiness disqualifiers one by one
  for (const patch of [
    { body: { vx: 0, vz: SLIDE.minSpeed - 0.5, onGround: true } },
    { body: { vx: 0, vz: -7.2, onGround: false } },
    { stamina: { value: SLIDE.staminaCost - 1, exhausted: false } },
    { slider: { s: { active: false, cooldown: 0.25 } } },
    { sliding: true, slider: { s: { active: true, cooldown: 0 } } },
    { vaulter: { active: true } },
    { frozen: true },
  ]) {
    computeTouchMoveIndicators(input, makePlayerState(patch), out);
    assert.equal(out.slideReady, false, `slideReady must be false for ${JSON.stringify(patch)}`);
  }

  // flyMode disqualifies both sprinting and slideReady
  computeTouchMoveIndicators({ ...input, flyMode: true }, makePlayerState(), out);
  assert.deepEqual(out, { sprintZone: false, sprinting: false, slideReady: false });
});

test('Input updates indicator CSS classes only on transitions, clears on release/hide, and never moves/resizes buttons', () => {
  assert.ok(sprintHudMod, 'src/touch_sprint_hud.js must exist');
  const h = createInputHarness({ touch: true });
  try {
    const { input } = h;
    const beforeLayout = touchLayout({ w: 1180, h: 820, safe: { bottom: 20 } }, { profile: h.prefs });
    assert.ok(input.stick.children.some((c) => c._classes.has('stick-sprint')), 'stick-sprint arc mounted inside stick');
    assert.equal(input.tb.crouch.textContent, 'CROUCH');

    let toggles = 0;
    const wrapToggle = (el) => {
      const orig = el.classList.toggle;
      el.classList.toggle = (cls, on) => { toggles++; return orig(cls, on); };
    };
    wrapToggle(input.stick);
    wrapToggle(input.tb.crouch);

    const p = makePlayerState();
    h.touchStart(1, 200, 300);
    h.touchMove(1, 200, 300 - 58);
    input.syncTouchMoveHud(makePlayerState({ sprinting: false }));
    assert.equal(input.stick._classes.has('sprint-zone'), false);
    assert.equal(input.stick._classes.has('sprinting'), false);
    assert.equal(input.tb.crouch._classes.has('slide-ready'), false);
    assert.equal(toggles, 0);

    // Cross into 59 px -> exactly 3 class transitions
    h.touchMove(1, 200, 300 - 59);
    input.syncTouchMoveHud(p);
    assert.equal(input.stick._classes.has('sprint-zone'), true);
    assert.equal(input.stick._classes.has('sprinting'), true);
    assert.equal(input.tb.crouch._classes.has('slide-ready'), true);
    assert.equal(toggles, 3);

    // 10 steady frames -> 0 additional DOM classList.toggle calls
    toggles = 0;
    for (let i = 0; i < 10; i++) input.syncTouchMoveHud(p);
    assert.equal(toggles, 0);
    assert.equal(input.tb.crouch.textContent, 'CROUCH');

    // End touch -> clears classes
    h.touchEnd(1, 200, 300 - 59);
    assert.equal(input.stick._classes.has('sprint-zone'), false);
    assert.equal(input.stick._classes.has('sprinting'), false);
    assert.equal(input.tb.crouch._classes.has('slide-ready'), false);

    // Layout untouched
    const afterLayout = touchLayout({ w: 1180, h: 820, safe: { bottom: 20 } }, { profile: h.prefs });
    assert.deepEqual(afterLayout, beforeLayout);
  } finally {
    h.restore();
  }
});

test('touch score updates lay out the visible bar, once on reveal and immediately in play', async () => {
  const { Input } = await import('../src/input.js');
  const classList = { toggle() {}, remove() {} }, layouts = [];
  const input = Object.assign(Object.create(Input.prototype), {
    tb: { score: { classList } }, touchRoot: { classList }, touchOn: false,
    layoutTouch() { layouts.push(this._team); },
  });
  input.setScoreVisible(false);
  input.setScoreVisible(true);
  assert.deepEqual(layouts, []);
  input.setTouchVisible(true);
  input.setScoreVisible(false);
  assert.deepEqual(layouts, [true, false]);
});

test('touch_settings exposes Auto-lean and Auto-vault toggles synced through game.setSetting', async () => {
  const prevDoc = globalThis.document;
  const nodes = [];
  const mkNode = (tag) => {
    const el = {
      tagName: tag.toUpperCase(),
      type: '', min: '', max: '', step: '', value: '', checked: false, className: '', textContent: '',
      children: [],
      listeners: {},
      append(...xs) { this.children.push(...xs); },
      setAttribute() {},
      addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); },
      showModal() {},
      close() {},
      remove() {},
    };
    nodes.push(el);
    return el;
  };
  const menu = mkNode('div');
  const host = mkNode('div');
  globalThis.document = {
    body: mkNode('body'),
    createElement: mkNode,
    getElementById: (id) => (id === 'menu' ? menu : null),
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  try {
    const calls = [];
    let layouts = 0;
    const g = {
      touchMode: true,
      params: new URLSearchParams('touch'),
      net: { onstatus() {} },
      settings: { autoLean: true, autoVault: true },
      setSetting(k, v) { this.settings[k] = v; calls.push([k, v]); },
      input: { layoutTouch() { layouts++; } },
    };
    mountTouchSettings(g, host);
    g.touchControls.onFirstMatch();
    assert.ok(g.touchControls.p.chosen && !g.touchControls.onFirstMatch);
    assert.equal(layouts, 0);
    const launch = host.children.find((c) => c.className === 'touchSettingsButton');
    assert.ok(launch);
    launch.onclick();
    const dialog = nodes.find((n) => n.tagName === 'DIALOG');
    assert.ok(dialog);
    const labels = dialog.children.filter((n) => n.tagName === 'LABEL');
    const leanLabel = labels.find((l) => l.textContent.includes('Auto-lean'));
    const vaultLabel = labels.find((l) => l.textContent.includes('Auto-vault'));
    assert.ok(leanLabel, 'Touch controls dialog has Auto-lean row');
    assert.ok(vaultLabel, 'Touch controls dialog has Auto-vault row');
    const leanChk = leanLabel.children[0];
    const vaultChk = vaultLabel.children[0];
    assert.equal(leanChk.checked, true);
    assert.equal(vaultChk.checked, true);
    leanChk.checked = false;
    leanChk.onchange();
    vaultChk.checked = false;
    vaultChk.onchange();
    assert.deepEqual(calls, [['autoLean', false], ['autoVault', false]]);
    await new Promise((r) => queueMicrotask(r));
  } finally {
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
  }
});

describe('touch Tier P isolation under the legacy movement profile', () => {
  useLegacyStandardProfile();

  test('Tier P isolation: touch_stick_sweep remains bit-exact against the legacy movement profile baseline 98b0425', () => {
    const baseline = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('./fixtures/movement_standard_baseline.json.gz', import.meta.url))));
    const expected = baseline.scenarios['60'].touch_stick_sweep.trace;
    const actual = runControllerScenario({
      scenario: 'touch_stick_sweep',
      hz: 60,
      touch: true,
      frames: expected.length,
      stepFn({ frame, h }) {
        const steps = [4, 8, 20, 46.5, 58, 59, 62, 58, 59, 58, 59];
        const seg = Math.min(steps.length - 1, Math.floor((frame / 60) * 5));
        const ox = 200, oy = 300;
        if (frame === 0) h.touchStart(1, ox, oy);
        else if (frame === expected.length - 1) h.touchEnd(1, ox, oy);
        else h.touchMove(1, ox, oy - steps[seg]);
      },
    });
    assert.equal(firstTraceDiff(expected, actual, { exact: true }), null);
  });
});
