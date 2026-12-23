// Unit tests for accessibility settings storage validation, bilingual text coverage, and hold/toggle defaults.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACCESS_DEFAULTS, cleanAccessSettings, formatAccessOutput,
  normalizeAccessSetting, onAccessSettingApplied, applyAccessSettings, buildAccessSettingsHtml,
} from '../src/access_settings.js';
import { ACCESS_TEXT_EN, ACCESS_TEXT_ZH } from '../src/access_text.js';
import { FOV_BOUNDS, HUD_SCALE, CROSSHAIR } from '../src/config_access.js';
import { readSettings } from '../src/settings_load.js';
import { setLang, t } from '../src/menu_text.js';
import { newLobby, applySet } from '../src/lobby_state.js';
import { cleanRules } from '../src/net_validate_lobby.js';
import { normRules } from '../src/tdm_rules.js';
import { Input } from '../src/input.js';
import { easySee } from '../src/soldier_aa.js';

test('every accessibility default is off or standard and cleanAccessSettings validates corrupt / prototype input', () => {
  assert.equal(ACCESS_DEFAULTS.colorPreset, 'standard');
  assert.equal(ACCESS_DEFAULTS.easySee, false);
  assert.equal(ACCESS_DEFAULTS.hudScale, 1.0);
  assert.equal(ACCESS_DEFAULTS.largeText, false);
  assert.equal(ACCESS_DEFAULTS.reducedMotion, false);
  assert.equal(ACCESS_DEFAULTS.crosshairShape, 'cross');
  assert.equal(ACCESS_DEFAULTS.crosshairSize, 1.0);
  assert.equal(ACCESS_DEFAULTS.crosshairColor, 'white');
  assert.equal(ACCESS_DEFAULTS.crosshairOutline, false);
  assert.equal(ACCESS_DEFAULTS.crouchMode, 'hold');
  assert.equal(ACCESS_DEFAULTS.playProfile, 'standard');
  assert.equal(ACCESS_DEFAULTS.gentleAimAssist, false);
  assert.equal(ACCESS_DEFAULTS.hostNoAssist, false);

  const dirty = cleanAccessSettings({
    colorPreset: 'toString',
    hudScale: 99,
    largeText: 'yes',
    reducedMotion: 1,
    crosshairShape: 'constructor',
    crosshairSize: -5,
    crosshairColor: '__proto__',
    crosshairOutline: 'true',
    crouchMode: 'invalid',
    playProfile: 'pro',
    gentleAimAssist: '1',
    hostNoAssist: '1',
    fov: 500,
    cameraMotion: 'extreme',
  }, { fov: FOV_BOUNDS.def });

  assert.equal(dirty.colorPreset, 'standard');
  assert.equal(dirty.hudScale, HUD_SCALE.max);
  assert.equal(dirty.largeText, false);
  assert.equal(dirty.reducedMotion, false);
  assert.equal(dirty.crosshairShape, 'cross');
  assert.equal(dirty.crosshairSize, CROSSHAIR.sizeMin);
  assert.equal(dirty.crosshairColor, 'white');
  assert.equal(dirty.crosshairOutline, false);
  assert.equal(dirty.crouchMode, 'hold');
  assert.equal(dirty.playProfile, 'standard');
  assert.equal(dirty.gentleAimAssist, false);
  assert.equal(dirty.hostNoAssist, false);
  assert.equal(dirty.fov, FOV_BOUNDS.max);
  assert.equal(dirty.cameraMotion, 'natural');

  const valid = cleanAccessSettings({
    colorPreset: 'tritan',
    hudScale: 1.25,
    largeText: true,
    reducedMotion: true,
    crosshairShape: 'circle',
    crosshairSize: 1.4,
    crosshairColor: 'yellow',
    crosshairOutline: true,
    crouchMode: 'toggle',
    playProfile: 'beginner',
    gentleAimAssist: true,
    hostNoAssist: true,
    fov: 95,
    cameraMotion: 'reduced',
  });
  assert.equal(valid.colorPreset, 'tritan');
  assert.equal(valid.hudScale, 1.25);
  assert.equal(valid.largeText, true);
  assert.equal(valid.reducedMotion, true);
  assert.equal(valid.crosshairShape, 'circle');
  assert.equal(valid.crosshairSize, 1.4);
  assert.equal(valid.crosshairColor, 'yellow');
  assert.equal(valid.crosshairOutline, true);
  assert.equal(valid.crouchMode, 'toggle');
  assert.equal(valid.playProfile, 'beginner');
  assert.equal(valid.gentleAimAssist, true);
  assert.equal(valid.hostNoAssist, true);
  assert.equal(valid.fov, 95);
  assert.equal(valid.cameraMotion, 'reduced');
});

test('normalizeAccessSetting keeps beginner profile and gentleAimAssist synchronized on desktop', () => {
  const g = { touchMode: false, settings: { ...ACCESS_DEFAULTS } };
  assert.equal(normalizeAccessSetting(g, 'playProfile', 'beginner'), 'beginner');
  assert.equal(g.settings.gentleAimAssist, true);

  assert.equal(normalizeAccessSetting(g, 'playProfile', 'standard'), 'standard');
  assert.equal(g.settings.gentleAimAssist, false);

  assert.equal(normalizeAccessSetting(g, 'gentleAimAssist', true), true);
  assert.equal(g.settings.playProfile, 'beginner');
});

test('every English accessibility key has a non-empty Chinese translation and builds valid settings markup', () => {
  for (const key of Object.keys(ACCESS_TEXT_EN)) {
    assert.equal(typeof ACCESS_TEXT_ZH[key], 'string', `missing Chinese translation for ${key}`);
    assert.ok(ACCESS_TEXT_ZH[key].trim().length > 0, `empty Chinese translation for ${key}`);
  }
  assert.equal(formatAccessOutput('hudScale', 1.2), '120%');
  assert.equal(formatAccessOutput('crosshairSize', 0.8), '80%');
  assert.equal(formatAccessOutput('unknown', 1), null);
  const html = buildAccessSettingsHtml();
  for (const k of ['colorPreset', 'easySee', 'hudScale', 'largeText', 'reducedMotion', 'crosshairShape', 'crosshairSize', 'crosshairColor', 'crosshairOutline', 'playProfile', 'gentleAimAssist', 'hostNoAssist']) {
    assert.ok(html.includes(`data-k="${k}"`), `settings html missing ${k}`);
  }
  setLang('zh');
  for (const key of Object.keys(ACCESS_TEXT_EN)) {
    assert.equal(t(key), ACCESS_TEXT_ZH[key], `menu_text zh lookup failed for ${key}`);
  }
  setLang('en');
  for (const key of Object.keys(ACCESS_TEXT_EN)) {
    assert.equal(t(key), ACCESS_TEXT_EN[key], `menu_text en lookup failed for ${key}`);
  }
});

test('readSettings validates stored accessibility settings end-to-end', () => {
  const defaults = { ...ACCESS_DEFAULTS, fov: 80, aimMode: 'hold', map: 'pier', rules: 'standard', rulesFF: false };
  const s = readSettings(defaults, JSON.stringify({
    colorPreset: 'deutan', hudScale: 1.4, largeText: true, reducedMotion: true,
    crosshairShape: 'dot', crosshairSize: 1.8, crosshairColor: 'green', crosshairOutline: true,
    aimMode: 'toggle', crouchMode: 'toggle', playProfile: 'beginner', gentleAimAssist: true,
    hostNoAssist: true, fov: 105,
  }));
  assert.equal(s.colorPreset, 'deutan');
  assert.equal(s.hudScale, 1.4);
  assert.equal(s.largeText, true);
  assert.equal(s.reducedMotion, true);
  assert.equal(s.crosshairShape, 'dot');
  assert.equal(s.crosshairSize, 1.8);
  assert.equal(s.crosshairColor, 'green');
  assert.equal(s.crosshairOutline, true);
  assert.equal(s.aimMode, 'toggle');
  assert.equal(s.crouchMode, 'toggle');
  assert.equal(s.playProfile, 'beginner');
  assert.equal(s.gentleAimAssist, true);
  assert.equal(s.hostNoAssist, true);
  assert.equal(s.fov, 105);

  // Corrupt JSON falls back cleanly to defaults
  const bad = readSettings(defaults, '{not json');
  assert.equal(bad.colorPreset, 'standard');
  assert.equal(bad.hudScale, 1);
  assert.equal(bad.fov, 80);
});

test('lobby noAssist rule omits field by default and validates when host forbids aim assist', () => {
  const l0 = newLobby({ map: 'pier' });
  assert.equal('noAssist' in l0.rules, false, 'default lobby adds no extra wire field');
  const l1 = applySet(l0, 'noAssist', true);
  assert.equal(l1.rules.noAssist, true);
  assert.equal(cleanRules(l1.rules).noAssist, true);
  assert.equal(normRules(l1.rules).noAssist, true);
  assert.equal(cleanRules({ kills: 25, mins: 8, noAssist: 'yes' }), null, 'non-boolean noAssist rejected');
  const l2 = applySet(l1, 'noAssist', false);
  assert.equal('noAssist' in l2.rules, false, 'clearing noAssist removes field');
});

test('Input supports hold and toggle modes for both desktop crouch and touch aim/crouch', () => {
  const prevWin = globalThis.window, prevDoc = globalThis.document;
  const bag = { window: {}, document: {} };
  const makeTarget = (b) => ({ addEventListener: (ev, fn) => { (b[ev] = b[ev] || []).push(fn); } });
  const win = makeTarget(bag.window), doc = makeTarget(bag.document);
  doc.pointerLockElement = null;
  doc.defaultView = win;
  globalThis.window = win;
  globalThis.document = doc;
  const fire = (w, ev, e) => (bag[w][ev] || []).forEach((f) => f(e));
  try {
    const canvas = { requestPointerLock() {} };
    const inp = new Input(canvas);
    const ev = (x) => ({ preventDefault() {}, stopPropagation() {}, target: canvas, ...x });
    doc.pointerLockElement = canvas;
    fire('document', 'pointerlockchange', ev({}));

    // Desktop crouch toggle
    inp.setCrouchToggle(true);
    fire('window', 'keydown', ev({ code: 'KeyC', repeat: false }));
    fire('window', 'keyup', ev({ code: 'KeyC' }));
    assert.equal(inp.down('KeyC'), true, 'crouch stays on after key release in toggle mode');
    fire('window', 'keydown', ev({ code: 'KeyC', repeat: false }));
    assert.equal(inp.down('KeyC'), false, 'second press stands up');
    fire('window', 'keydown', ev({ code: 'KeyC', repeat: false }));
    fire('window', 'keyup', ev({ code: 'KeyC' }));
    inp.clearCrouchToggle();
    assert.equal(inp.down('KeyC'), false, 'clearCrouchToggle resets toggle');

    // Touch hold modes for AIM and CROUCH
    inp.releaseAll();
    inp.touch = true;
    inp.setTouchAimHold(true);
    inp._act('ads', true);
    assert.equal(inp.adsOn, true);
    assert.equal(inp.btn[2], true);
    inp._act('ads', false);
    assert.equal(inp.adsOn, false);
    assert.equal(inp.btn[2], false);

    inp.setTouchCrouchHold(true);
    inp._act('crouch', true);
    assert.equal(inp.down('KeyC'), true);
    inp._act('crouch', false);
    assert.equal(inp.down('KeyC'), false);
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
  }
});

test('easySee: only a stored true is on, it switches the soldiers live, and boot applies the saved choice', () => {
  const defaults = { ...ACCESS_DEFAULTS, map: 'pier' };
  assert.equal(readSettings(defaults, '{}').easySee, false, 'an older save has no key: off');
  assert.equal(readSettings(defaults, '{"easySee":"yes"}').easySee, false);
  assert.equal(readSettings(defaults, '{"easySee":true}').easySee, true);
  const g = { settings: { ...ACCESS_DEFAULTS } };
  assert.equal(easySee.value, 0, 'off until a setting says otherwise');
  for (const on of [true, false]) {
    g.settings.easySee = normalizeAccessSetting(g, 'easySee', on);
    onAccessSettingApplied(g, 'easySee');
    assert.equal(easySee.value, on ? 1 : 0);
  }
  applyAccessSettings({ settings: { ...ACCESS_DEFAULTS, easySee: true } }, null);
  assert.equal(easySee.value, 1);
  applyAccessSettings({ settings: { ...ACCESS_DEFAULTS } }, null);
  assert.equal(easySee.value, 0);
});
