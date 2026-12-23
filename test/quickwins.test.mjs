// First-time defaults, the horizontal field of view, the hurt flash, the bot's gun draw, the duel's break and a
// Clear sky that stays clear.
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultFov, horizontalFov, verticalFov, VIEW_FOV } from '../src/view_fov.js';
import { FOV_BOUNDS } from '../src/config_access.js';
import { OPTICS, fovForMagnification, sensitivityScale } from '../src/aim_optics.js';
import { readSettings } from '../src/settings_load.js';
import { HURT_FLASH, hurtAfterHit, hurtDecay } from '../src/hurt_flash.js';
import { BOT_KITS, BOT_KITS_ARCADE, RULES, WEAPONS } from '../src/config.js';
import { changeMode, withChange } from '../src/weather_change_plan.js';
import { WX_CHANGE } from '../src/config_weather_change.js';
import { pierClear } from '../src/pier_air.js';
import { afterRain } from '../src/hk_weather.js';

const near = (a, b, e = 0.6) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`);
const DEFAULTS = { fov: 60, map: 'hkcentral', difficulty: 'easy' };
const read = (o) => readSettings(DEFAULTS, o === null ? null : JSON.stringify(o));

test('field of view: horizontal degrees and the default per screen shape', () => {
  near(horizontalFov(80, 16 / 9), 112.3);
  near(horizontalFov(60, 16 / 9), 91.5);
  near(verticalFov(horizontalFov(60, 1.5), 1.5), 60, 1e-9);
  assert.equal(defaultFov(1920, 1080), 60);
  assert.equal(defaultFov(844, 390), 60, 'phone');
  assert.equal(defaultFov(390, 844), 60, 'phone held upright');
  const pad = defaultFov(1024, 768);
  assert.ok(pad > 60 && pad < 80, `iPad ${pad}`);
  near(horizontalFov(pad, 4 / 3), VIEW_FOV.minHorizontal, 1);
  assert.equal(OPTICS.baseFovDeg, FOV_BOUNDS.def);
});

test('a saved fov: the old default moves once, a choice stays', () => {
  assert.equal(read({ fov: 80 }).fov, 60);
  assert.equal(read({ fov: 95 }).fov, 95);
  assert.equal(read({ fov: 80, fovV: 2 }).fov, 80, 'picked after the change');
  assert.equal(read(JSON.parse(JSON.stringify({ ...read({ fov: 80 }), fov: 80 }))).fov, 80, 'saved again as a choice');
  assert.equal(read({ sens: 2 }).fov, 60);
});

test('first-time players get the new start, returning players keep theirs', () => {
  assert.deepEqual([read(null).map, read(null).difficulty], ['hkcentral', 'easy']);
  assert.deepEqual([read({ map: 'port', difficulty: 'hard' }).map, read({ map: 'port', difficulty: 'hard' }).difficulty], ['port', 'hard']);
  assert.deepEqual([read({ sens: 2 }).map, read({ sens: 2 }).difficulty], ['pier', 'normal'], 'saved before the key existed');
  assert.equal(read(null).botArcade, false);
  assert.equal(read({ botArcade: true }).botArcade, true);
});

test('aiming zooms with every sight, and a hand movement still turns 1 / magnification as far', () => {
  for (const [id, s] of Object.entries(OPTICS.sights)) {
    assert.ok(s.mags[0] >= 1.25, id);
    for (const base of [50, 60, 90]) near(sensitivityScale(fovForMagnification(s.mags[0], base), base), 1 / s.mags[0], 1e-9);
  }
});

test('hurt flash: scaled by damage, capped under steady fire, quieter with reduced motion', () => {
  assert.ok(hurtAfterHit(0, 34) > hurtAfterHit(0, 8) * 2);
  let h = 0, top = 0;
  for (let i = 0; i < 40; i++) { h = hurtAfterHit(h, 9); top = Math.max(top, h); h = hurtDecay(h, 0.1); }
  assert.ok(top < 0.35, `rifle fire at 600 rpm holds ${top}`);
  assert.equal(hurtAfterHit(0.6, 100), HURT_FLASH.cap);
  assert.ok(hurtAfterHit(0.2, 100, 0.3) <= HURT_FLASH.cap * 0.3 + 1e-9);
  assert.equal(hurtDecay(0.01, 1), 0);
});

test('bots draw service guns; the arcade kit adds the rest', () => {
  const arcade = new Set(['flamer', 'minigun', 'gl', 'tesla', 'freeze', 'disc', 'sticky', 'crossbow', 'homing']);
  for (const [band, ids] of Object.entries(BOT_KITS)) {
    for (const id of ids) assert.ok(WEAPONS[id] && !arcade.has(id), id);
    assert.ok(ids.every((id) => BOT_KITS_ARCADE[band].includes(id)));
  }
  assert.ok([...arcade].every((id) => Object.values(BOT_KITS_ARCADE).flat().includes(id)));
});

test('duel: three seconds from a kill to the next round', () => {
  assert.equal(RULES.roundEnd + RULES.nextCountdown, 3);
});

test('Clear stays clear unless changes are asked for', () => {
  assert.equal(pierClear.precip, null);
  assert.equal(afterRain.precip, null);
  for (const map of Object.keys(WX_CHANGE.mapDefault)) {
    assert.equal(withChange({ wx: 'clear', ws: 1 }, { wxChange: 'auto' }, map).wc, 0, map);
  }
  assert.equal(withChange({ wx: 'clear', ws: 1 }, { wxChange: 'mild' }, 'pier').wc, 1);
  assert.equal(withChange({ wx: 'rain', ws: 1 }, { wxChange: 'auto' }, 'pier').wc, 1);
  assert.equal(changeMode('auto', 'school', WX_CHANGE, 'rain'), 0);
});
