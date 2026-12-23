// Review fixes for the accessibility job: players who keep the default settings must see and play exactly what
// the base build gave them (CSS colours, crosshair pixels, touch AIM / CROUCH behaviour, minimap enemy colour),
// and the host's aim-assist ban must pass the in-match wire checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ACCESS_CSS } from '../src/access_css.js';
import { applyPaletteVars } from '../src/access_colors.js';
import { ACCESS_DEFAULTS, applyInputModes, cleanAccessSettings } from '../src/access_settings.js';
import { readSettings } from '../src/settings_load.js';
import { createDrawState, drawMinimap, MARKER } from '../src/hud_minimap_draw.js';
import { cleanMsg } from '../src/net_validate.js';

const rules = (css) => [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .map((m) => ({ sel: m[1].trim().split(',').map((s) => s.trim()), body: m[2] }));

test('palette colour overrides are scoped to a non-standard palette, so the standard HUD keeps the base CSS', () => {
  const palVar = /var\(--(you|foe|hm-|dmg-col|tm-red)/;
  const hits = rules(ACCESS_CSS).filter((r) => palVar.test(r.body));
  assert.ok(hits.length > 0, 'palette rules exist');
  for (const r of hits) for (const s of r.sel) assert.ok(s.startsWith('body.cb-'), `unscoped palette rule: ${s}`);
});

test('the default crosshair dot keeps its square 2 px shape; only the dot-only shape is round', () => {
  for (const r of rules(ACCESS_CSS)) {
    if (!/border-radius/.test(r.body)) continue;
    for (const s of r.sel) if (/#crosshair[^,]*\.dot\b/.test(s)) assert.ok(s.includes('.ch-dot-only'), `rounded dot without dot-only: ${s}`);
  }
});

test('applyPaletteVars marks a non-standard palette on <body> (cb-alt) and clears it for standard', () => {
  const cls = new Set();
  const doc = {
    documentElement: { style: { setProperty() {} } },
    body: { classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)) } },
  };
  applyPaletteVars('deutan', doc);
  assert.equal(cls.has('cb-alt'), true);
  applyPaletteVars('standard', doc);
  assert.equal(cls.has('cb-alt'), false);
});

const DEFAULTS = { ...ACCESS_DEFAULTS, aimMode: 'hold', fov: 80 };
function recorder() {
  const calls = {};
  const rec = (k) => (v) => { calls[k] = v; };
  return { calls, input: { setAimToggle: rec('aimToggle'), setCrouchToggle: rec('crouchToggle'), setTouchAimHold: rec('touchAimHold'), setTouchCrouchHold: rec('touchCrouchHold') } };
}

test('a touch player whose saved settings carry the old aimMode "hold" keeps tap-to-toggle AIM and CROUCH', () => {
  // every saved settings file of the base build holds aimMode: 'hold' (the desktop default is saved with the rest)
  const s = readSettings(DEFAULTS, JSON.stringify({ aimMode: 'hold', vol: 0.5 }));
  const { calls, input } = recorder();
  applyInputModes(input, s, true);
  assert.equal(calls.touchAimHold, false, 'touch AIM stays a toggle');
  assert.equal(calls.touchCrouchHold, false, 'touch CROUCH stays a toggle');
});

test('touch hold modes are their own settings and are validated on load', () => {
  const s = cleanAccessSettings({ touchAim: 'hold', touchCrouch: '__proto__' }, DEFAULTS);
  assert.equal(s.touchAim, 'hold');
  assert.equal(s.touchCrouch, 'toggle');
  const { calls, input } = recorder();
  applyInputModes(input, s, true);
  assert.equal(calls.touchAimHold, true);
  assert.equal(calls.touchCrouchHold, false);
  const d = recorder();
  applyInputModes(d.input, { ...s, aimMode: 'toggle', crouchMode: 'hold' }, false);
  assert.equal(d.calls.aimToggle, true);
  assert.equal(d.calls.crouchToggle, false);
});

test('minimap enemies stay the base enemy red under the standard palette, whatever their team', () => {
  const fills = [];
  let style = '';
  const ctx = {
    setTransform() {}, clearRect() {}, save() {}, restore() {}, beginPath() {}, closePath() {}, arc() {},
    moveTo() {}, lineTo() {}, stroke() {}, fillRect() {}, translate() {}, rotate() {}, drawImage() {},
    fill() { fills.push(style); },
    set fillStyle(v) { style = v; }, get fillStyle() { return style; },
    strokeStyle: '', lineWidth: 1, globalAlpha: 1, lineCap: '', lineJoin: '',
  };
  const ds = createDrawState();
  ds.markerCount = 1;
  Object.assign(ds.markers[0], { kind: MARKER.enemy, x: 5, z: 5, team: 0, age: 5 });
  drawMinimap(ctx, 132, 1, null, ds, 'standard');
  assert.ok(fills.includes('#ff3b30'), 'enemy dot drawn in the base enemy red');
  assert.ok(!fills.includes('#56b4ff'), 'not in the blue team colour');
});

test('the host aim-assist ban on a duel start is an optional boolean: other types drop the message', () => {
  const base = { t: 'start', id: 3, map: 'pier', ts: 1 };
  assert.equal(cleanMsg({ ...base, noAssist: true }).noAssist, true);
  assert.equal(cleanMsg({ ...base }).noAssist, undefined);
  assert.equal(cleanMsg({ ...base, noAssist: 'yes' }), null);
  assert.equal(cleanMsg({ ...base, noAssist: 1 }).noAssist, true, 'the schema bool convention: 1 / 0 are booleans');
});

test('changing the profile or the gentle assist redraws the settings, because each one also sets the other', async () => {
  const { onAccessSettingApplied, normalizeAccessSetting } = await import('../src/access_settings.js');
  let synced = 0;
  const game = { touchMode: false, settings: { ...ACCESS_DEFAULTS }, hud: { syncSettings: () => { synced++; } } };
  game.settings.playProfile = normalizeAccessSetting(game, 'playProfile', 'beginner');
  onAccessSettingApplied(game, 'playProfile');
  assert.equal(game.settings.gentleAimAssist, true);
  assert.equal(synced, 1, 'the gentle-assist checkbox shows the change');
  game.settings.gentleAimAssist = normalizeAccessSetting(game, 'gentleAimAssist', false);
  onAccessSettingApplied(game, 'gentleAimAssist');
  assert.equal(synced, 2);
});

test('HUD scale on touch grows each block into free space: ammo from its right edge, health upwards, feed below the scaled minimap', () => {
  const all = rules(ACCESS_CSS);
  const find = (frag) => all.filter((r) => r.sel.some((s) => s.includes(frag)));
  const origin = (frag) => find(frag).map((r) => (r.body.match(/transform-origin:\s*([^;]+)/) || [])[1]).filter(Boolean);
  assert.ok(origin('.touch #br').includes('top right'), 'touch ammo block keeps its right edge');
  assert.ok(origin('.touch #bl').includes('bottom center'), 'touch health block grows upwards, not off the bottom');
  assert.ok(find('#tmFeed').some((r) => /translateY\(calc\(\(var\(--hud-scale[^)]*\) - 1\) \* var\(--mm-size/.test(r.body)), 'touch feed moves down with the minimap');
  for (const frag of ['.hold-badges', '.hold-meters', '.hold-call']) {
    assert.ok(find(frag).some((r) => /translateY\(calc\(\(var\(--hud-scale/.test(r.body)), `${frag} moves down with the scaled score bar`);
  }
});
