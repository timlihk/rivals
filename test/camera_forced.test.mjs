// Settings > Accessibility > Camera movement while Reduced motion is in force: the list used to snap back to
// Reduced whatever was picked (and the pick was then stored as Reduced, because a list fires input and change).
// Now it is locked with a line that says why, and a list is applied once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cameraMotionForcedBy, resolveCameraMotion } from '../src/camera_comfort.js';
import { GROUPS } from '../src/menu_settings.js';
import { t } from '../src/menu_text.js';
import { setLang } from '../src/i18n.js';

test('the game\'s own Reduced motion switch forces the camera, and says so', () => {
  assert.equal(cameraMotionForcedBy({ cameraMotion: 'full', reducedMotion: true }), 'setting');
  assert.equal(cameraMotionForcedBy({ cameraMotion: 'natural', viewBob: false }), 'setting');
  assert.equal(resolveCameraMotion({ cameraMotion: 'full', reducedMotion: true }), 'reduced');
});

test('without it the choice applies (no system preference in this test)', () => {
  assert.equal(cameraMotionForcedBy({ cameraMotion: 'full', reducedMotion: false }), null);
  assert.equal(cameraMotionForcedBy({}), null);
  assert.equal(cameraMotionForcedBy(null), null);
  assert.equal(resolveCameraMotion({ cameraMotion: 'full' }), 'full');
});

test('the Accessibility group has the line for the reason, after the list', () => {
  const html = GROUPS.find((g) => g[0] === 'access')[2]();
  assert.ok(html.indexOf('id="camForced"') > html.indexOf('data-k="cameraMotion"'));
  assert.match(html, /<p class="tip" id="camForced" hidden><\/p>/);
});

test('both reasons are written in English and Chinese', () => {
  for (const key of ['camForcedSetting', 'camForcedDevice']) {
    setLang('en', { save: false }); const en = t(key);
    setLang('zh', { save: false }); const zh = t(key);
    setLang('en', { save: false });
    assert.notEqual(en, key); assert.match(en, /Reduced/);
    assert.match(zh, /[\u4e00-\u9fff]/); assert.doesNotMatch(zh, /[A-Za-z]{3,}/);
  }
});

test('the settings block locks the list while forced and applies a list once', () => {
  const hud = fs.readFileSync(new URL('../src/hud.js', import.meta.url), 'utf8');
  assert.match(hud, /cam\.disabled = !!by; why\.hidden = !by;/);
  assert.match(hud, /if \(!k \|\| t\.tagName === 'SELECT'\) return;/);
  assert.match(hud, /addEventListener\('change', \(e\) => \{ if \(e\.target\.tagName === 'SELECT' && e\.target\.dataset\.k\) g\.setSetting/);
});
