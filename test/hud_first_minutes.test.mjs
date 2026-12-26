// First-minutes fixes: the ammo counter during a reload and the beginner's reload cue
// (item 10).
import test from 'node:test';
import assert from 'node:assert/strict';
import { ammoLow, reloadPrompt, RELOAD_HINT } from '../src/hud_rules.js';
import { WEAPONS } from '../src/config.js';
import { WeaponState } from '../src/weapon_state.js';
import { DEFAULT_BINDINGS } from '../src/config_keybind.js';
import { reloadHudKey } from '../src/keybind_hints.js';

test('B8: a tactical reload takes the magazine out; the counter is not red while the hands are on it', () => {
  const st = new WeaponState('ar'), d = st.def;
  assert.equal(ammoLow(st, d), false, 'a full magazine');
  st.ammo = 27;
  assert.ok(st.startReload());
  let sawOut = false;
  for (let i = 0; i < 400 && st.reloading; i++) {
    st.update(0.02);
    if (st.reloading && st.ammo <= 1) { sawOut = true; assert.equal(ammoLow(st, d), false, `ammo ${st.ammo} / ${st.reserve} mid-reload`); }
  }
  assert.ok(sawOut, 'the reload really passes through "1 in the chamber"');
  assert.equal(st.ammo > 27, true);
  st.ammo = 7;
  assert.equal(ammoLow(st, d), true, 'a quarter left and no reload: red');
  assert.equal(ammoLow(new WeaponState('knife'), WEAPONS.knife), false);
});

const f = (o) => ({ now: 10, id: 'ar', ammo: 5, mag: 30, reserve: 120, reloading: false, trigger: false, melee: false, unlimited: false, helpers: true, live: true, ...o });

test('item 10: RELOAD shows at a fifth of the magazine with the trigger up, for two seconds', () => {
  assert.equal(RELOAD_HINT.share, 0.2);
  assert.equal(reloadPrompt(null, f({ ammo: 7 })).show, false, '7 of 30 is more than a fifth');
  let p = reloadPrompt(null, f({ ammo: 6 }));
  assert.equal(p.show, true);
  p = reloadPrompt(p, f({ ammo: 6, now: 11.9 }));
  assert.equal(p.show, true);
  p = reloadPrompt(p, f({ ammo: 6, now: 12.1 }));
  assert.equal(p.show, false, 'at most 2 s: it does not sit there');
  p = reloadPrompt(p, f({ ammo: 4, now: 13, trigger: true }));
  assert.equal(p.show, false, 'never while firing');
  p = reloadPrompt(p, f({ ammo: 3, now: 13.5 }));
  assert.equal(p.show, true, 'again after the next burst');
});

test('item 10: no cue while reloading, without spares, under Realistic, between rounds, for tiny magazines and gadgets', () => {
  for (const o of [{ reloading: true }, { reserve: 0 }, { helpers: false }, { live: false }, { melee: true }, { unlimited: true }, { ammo: 0 }, { mag: 3, ammo: 1 }]) {
    assert.equal(reloadPrompt(null, f(o)).show, false, JSON.stringify(o));
  }
  assert.equal(reloadPrompt(null, f({ mag: 5, ammo: 1 })).show, true, 'a five-round rifle on its last round');
  assert.equal(reloadHudKey(DEFAULT_BINDINGS), '[R]');
  assert.equal(reloadHudKey({ ...DEFAULT_BINDINGS, reload: 'KeyT' }), '[T]');
});
