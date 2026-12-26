// The team ping's key, words and touch button (src/config_keybind.js, src/keybind_hints.js, src/help_data.js,
// src/config_touch.js, src/touch_layout.js). The wire and the rules are in test/ping.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PING } from '../src/ping.js';
const { DEFAULT_BINDINGS, KEYBIND_ACTIONS, ACTION_BY_ID } = await import('../src/config_keybind.js');
const { rebindAction } = await import('../src/keybind_table.js');
const { formatHelpRowKeys } = await import('../src/keybind_hints.js');
const { kt } = await import('../src/keybind_text.js');
const { HELP_SECTIONS } = await import('../src/help_data.js');
const { TOUCH } = await import('../src/config_touch.js');
const { TOUCH_TEXT } = await import('../src/text_touch.js');
const { PING_TEXT } = await import('../src/text_ping.js');
const { touchLayout, rectsOverlap, rectInside } = await import('../src/touch_layout.js');

test('the ping key is a rebindable action of its own, free on foot, named in both languages', () => {
  const a = ACTION_BY_ID.ping;
  assert.ok(a && a.def === PING.key && a.contexts.includes('foot'));
  assert.equal(KEYBIND_ACTIONS.filter((x) => x.def === PING.key).length, 1, 'no other action starts on this key');
  assert.ok(!KEYBIND_ACTIONS.some((x) => x.def === 'Mouse1'), 'the middle button stays unclaimed, so it pings');
  assert.match(kt('act_ping', null, 'en'), /team/i);
  assert.match(kt('act_ping', null, 'zh'), /队友/);
  assert.deepEqual(Object.keys(PING_TEXT.en).sort(), Object.keys(PING_TEXT.zh).sort());
  assert.equal(rebindAction(DEFAULT_BINDINGS, 'ping', 'KeyH').reason, 'bound');
});

test('the Help row names the middle button and the bound key, and drops the button once it is given to something else', () => {
  const row = HELP_SECTIONS.flatMap((s) => s.rows).find((r) => r.label.startsWith('Mark a spot'));
  assert.ok(row && row.touchActions.includes('ping'));
  assert.equal(formatHelpRowKeys(row, DEFAULT_BINDINGS), row.keys, 'English with the shipped keys: the row as written');
  const moved = rebindAction(DEFAULT_BINDINGS, 'ping', 'KeyH').bindings;
  assert.match(formatHelpRowKeys(row, moved), /^Middle mouse or H,/);
  const taken = rebindAction(DEFAULT_BINDINGS, 'jump', 'Mouse1').bindings;
  assert.match(formatHelpRowKeys(row, taken), /^V,/);
});

test('the touch PING button: off until team play, labelled in both languages, never on another button at any size', () => {
  assert.ok(TOUCH.actions.ping && TOUCH.actions.ping.kind === 'tap' && TOUCH.actions.ping.enabled === false);
  assert.equal(TOUCH_TEXT.en['tb.ping'], 'PING'); assert.ok(TOUCH_TEXT.zh['tb.ping']);
  const sizes = [{ w: 1180, h: 820, safe: { bottom: 20 } }, { w: 1024, h: 768, safe: { bottom: 20 } }, { w: 844, h: 390, safe: { left: 47, right: 47, bottom: 21 } }, { w: 667, h: 375, safe: {} }, { w: 568, h: 320, safe: {} }];
  for (const size of sizes) {
    for (const actions of [{ ping: true }, { ping: true, streak: true, zoomIn: true, zoomOut: true, breath: true }, { ping: true, leanL: true, leanR: true }]) {
      const lay = touchLayout(size, { team: true, actions }), tag = `${size.w}x${size.h} ${Object.keys(actions).join('+')}`;
      const r = lay.rects.ping;
      assert.ok(r && r.w >= TOUCH.minTarget && r.h >= TOUCH.minTarget, tag + ': a finger-sized PING');
      assert.ok(rectInside(r, lay.bounds), tag + ': inside the safe area');
      for (const [id, o] of Object.entries(lay.rects)) if (id !== 'ping') assert.equal(rectsOverlap(r, o), false, `${tag}: PING on ${id}`);
      assert.equal(rectsOverlap(r, lay.hud.health), false, tag + ': PING on the health block');
      assert.ok(lay.stick.w >= size.w * 0.25, `${tag}: the stick keeps ${Math.round(lay.stick.w)} px`);
    }
    const none = touchLayout(size, { team: true, actions: {} });
    assert.equal(none.rects.ping, undefined, 'no button outside team play');
  }
});
