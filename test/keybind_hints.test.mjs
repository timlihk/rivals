// Key names, the Settings panel strings (English and Chinese), and the help / HUD hints built from bindings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_BINDINGS, KEYBIND_ACTIONS } from '../src/config_keybind.js';
import { rebindAction } from '../src/keybind_table.js';
import { HELP_SECTIONS } from '../src/help_data.js';
import { COACH_STEPS, COACH_CONFIG, countWords } from '../src/hud_coach_steps.js';
import { formatKey, shortKey, kt, KEYBIND_TEXT, UI_TEXT_KEYS, loadKeyLayout, setKeyLayout } from '../src/keybind_text.js';
import {
  formatHelpRowKeys,
  droneHudHints,
  grappleHudHint,
  nadeHudKey,
  slotHudKeys,
  coachDesktopHint,
  respawnHudHints,
  practiceHudHints,
} from '../src/keybind_hints.js';

test('every Settings panel string, action name and HUD template exists in English and Chinese', () => {
  for (const k of Object.keys(KEYBIND_TEXT.en)) {
    assert.ok(typeof KEYBIND_TEXT.zh[k] === 'string' && KEYBIND_TEXT.zh[k].length > 0, `missing zh translation for ${k}`);
  }
  for (const k of Object.keys(KEYBIND_TEXT.zh)) assert.ok(k in KEYBIND_TEXT.en, `extra zh key: ${k}`);
  for (const a of KEYBIND_ACTIONS) assert.ok(UI_TEXT_KEYS.includes('act_' + a.id), `no name for action ${a.id}`);
  assert.match(kt('keybindingsTitle', null, 'en'), /Key bindings/i);
  assert.match(kt('keybindingsTitle', null, 'zh'), /按键/);
  assert.equal(kt('helpHeld', { k: 'C' }, 'zh'), '按住 C', 'HUD templates follow the page language; the key name is kept');
});

test('formatKey and shortKey format keyboard and mouse tokens cleanly in EN and ZH', () => {
  assert.equal(formatKey('KeyW', 'en'), 'W');
  assert.equal(formatKey('Mouse0', 'en'), 'Left mouse');
  assert.equal(formatKey('Mouse0', 'zh'), '鼠标左键');
  assert.equal(formatKey('Mouse2', 'en'), 'Right mouse');
  assert.equal(formatKey('Mouse2', 'zh'), '鼠标右键');
  assert.equal(formatKey('Mouse3', 'en'), 'Mouse 4');
  assert.equal(formatKey('Space', 'en'), 'Space');
  assert.equal(formatKey('Space', 'zh'), '空格');
  assert.equal(shortKey('Mouse0'), 'LMB');
  assert.equal(shortKey('Mouse2'), 'RMB');
  assert.equal(shortKey('Mouse3'), 'M4');
  assert.equal(shortKey('KeyG'), 'G');
  assert.equal(shortKey('Space'), 'SPACE');
  assert.equal(shortKey('Digit1'), '1');
});

test('drone HUD hints show the rebound climb, descend, dive and fire keys', () => {
  let b = rebindAction(DEFAULT_BINDINGS, 'droneDive', 'KeyV').bindings;
  b = rebindAction(b, 'droneClimb', 'KeyU').bindings;
  b = rebindAction(b, 'droneDescend', 'KeyN').bindings;
  b = rebindAction(b, 'fire', 'Mouse3').bindings;
  const custom = droneHudHints(b, false);
  assert.deepEqual([custom.diveKey, custom.climbKey, custom.descendKey, custom.fireKey], ['V', 'U', 'N', 'M4']);
  assert.equal(droneHudHints(b, false), custom, 'kept while the bindings are the same object');
  assert.equal(droneHudHints(b, true).diveKey, 'TAP', 'touch keeps TAP without desktop keys');
});

test('grenade, weapon slots, grapple, respawn, practice and coach hints reflect rebound keys', () => {
  let b = rebindAction(DEFAULT_BINDINGS, 'grenade', 'Mouse3').bindings;
  b = rebindAction(b, 'slot1', 'KeyV').bindings;
  b = rebindAction(b, 'jump', 'KeyT').bindings;
  b = rebindAction(b, 'respawnWeapon', 'KeyN').bindings;
  b = rebindAction(b, 'deploy', 'KeyM').bindings;
  b = rebindAction(b, 'practiceRespawn', 'KeyO').bindings;
  b = rebindAction(b, 'practiceStart', 'KeyP').bindings;
  b = rebindAction(b, 'reload', 'KeyU').bindings;
  b = rebindAction(b, 'moveForward', 'KeyI').bindings;

  assert.equal(nadeHudKey(DEFAULT_BINDINGS), '[G]');
  assert.equal(nadeHudKey(b), '[M4]');
  assert.deepEqual(slotHudKeys(DEFAULT_BINDINGS), ['1', '2', '3']);
  assert.deepEqual(slotHudKeys(b), ['V', '2', '3']);

  assert.equal(grappleHudHint(true, 'wall', b, false), 'T TO CLIMB');
  assert.equal(grappleHudHint(true, 'wall', b, true), 'JUMP TO CLIMB');

  const rs = respawnHudHints(b, 'en');
  assert.equal(rs.pickKey, 'N');
  assert.equal(rs.deployKey, 'M');
  assert.match(rs.pickTip, /N/);
  assert.match(rs.keysLine, /M/);

  const pr = practiceHudHints(b, 0, { move: 1, aim: 2, spawn: 4 }, false, 'en');
  assert.match(pr.task, /I/);
  assert.match(pr.respawnLabel, /O/);
  assert.match(pr.startLabel, /P/);

  // Coach prompts stay concise (<= 6 words) and reflect actual keys
  for (const step of COACH_STEPS) {
    const defText = coachDesktopHint(step.id, DEFAULT_BINDINGS, 'en');
    assert.ok(countWords(defText) <= COACH_CONFIG.maxWords, `"${defText}" exceeds max words`);
  }
  assert.match(coachDesktopHint('reload', b, 'en'), /U/);
  assert.match(coachDesktopHint('frag', b, 'en'), /M4|Mouse 4/);
  assert.match(coachDesktopHint('move', b, 'en'), /I/);
});

test('help screen rows show the rebound keys, and the built-in extra keys only while nothing claims them', () => {
  let b = rebindAction(DEFAULT_BINDINGS, 'reload', 'Mouse4').bindings;
  b = rebindAction(b, 'jump', 'KeyV').bindings;
  b = rebindAction(b, 'droneDive', 'KeyZ').bindings;
  b = rebindAction(b, 'scoreboard', 'Backquote').bindings;
  b = rebindAction(b, 'moveForward', 'KeyI').bindings;
  const rows = HELP_SECTIONS.flatMap((s) => s.rows);
  const row = (sub) => rows.find((r) => r.label.includes(sub));
  assert.equal(formatHelpRowKeys(row('Reload'), b), 'Mouse 5');
  assert.equal(formatHelpRowKeys(row('Jump'), b), 'V');
  assert.equal(formatHelpRowKeys(row('Vault'), b), 'Run at it and press V; a running approach reaches higher');
  assert.equal(formatHelpRowKeys(row('dive and blow up'), b), 'Z while flying');
  assert.equal(formatHelpRowKeys(row('Scoreboard'), b), '` held');
  assert.equal(formatHelpRowKeys(row('Move'), b), 'I A S D  or  arrow keys');
  const arrows = rebindAction(b, 'grenade', 'ArrowUp').bindings;
  assert.equal(formatHelpRowKeys(row('Move'), arrows), 'I A S D', 'an arrow key taken by an action: no longer offered');
  const brackets = rebindAction(DEFAULT_BINDINGS, 'lastWeapon', 'BracketLeft').bindings;
  assert.equal(formatHelpRowKeys(row('Scope zoom'), brackets), 'Wheel while aiming, or + / −');
  const sprint = rebindAction(DEFAULT_BINDINGS, 'sprint', 'KeyZ').bindings;
  assert.equal(formatHelpRowKeys(row('Hold breath'), sprint), 'Z or Right Shift while aiming a magnified sight');
  const fire = rebindAction(DEFAULT_BINDINGS, 'fire', 'KeyT').bindings;
  assert.equal(formatHelpRowKeys(row('Spy drone: launch'), fire), 'T to launch, T held to fire the drone gun (few rounds, no reload)');
  assert.equal(formatHelpRowKeys(row('Pause'), fire), 'Esc', 'Esc is fixed');
});

test('letter keys are named by the keyboard layout where the browser tells it (AZERTY)', async () => {
  const azerty = new Map([['KeyQ', 'a'], ['KeyW', 'z'], ['KeyA', 'q'], ['KeyS', 's'], ['KeyD', 'd'], ['KeyE', 'e']]);
  const loaded = await loadKeyLayout({ keyboard: { getLayoutMap: async () => azerty } });
  try {
    assert.equal(loaded, true);
    assert.equal(formatKey('KeyQ', 'en'), 'A');
    assert.equal(shortKey('KeyW'), 'Z');
    assert.equal(coachDesktopHint('move', DEFAULT_BINDINGS), 'Use ZQSD to move');
    assert.equal(formatKey('Digit1', 'en'), '1', 'only letters follow the layout');
  } finally {
    setKeyLayout(null);
  }
  assert.equal(formatKey('KeyQ', 'en'), 'Q');
  assert.equal(await loadKeyLayout({}), false, 'no keyboard API: QWERTY names');
  assert.equal(await loadKeyLayout({ keyboard: { getLayoutMap: () => { throw new Error('denied'); } } }), false);
});

test('with default bindings every help row, coach prompt and HUD hint reads exactly as before rebinding', () => {
  for (const row of HELP_SECTIONS.flatMap((s) => s.rows)) {
    assert.equal(formatHelpRowKeys(row, DEFAULT_BINDINGS), row.keys, row.label);
  }
  for (const step of COACH_STEPS) assert.equal(coachDesktopHint(step.id, DEFAULT_BINDINGS), step.desktop, step.id);
  const d = droneHudHints(DEFAULT_BINDINGS, false);
  assert.deepEqual([d.fireKey, d.diveKey, d.climbKey, d.descendKey], ['', 'E', 'SPACE', 'C']);
  assert.equal(d.recallKey, 'RIGHT-CLICK', 'the drone line names the recall key');
  assert.equal(droneHudHints(rebindAction(DEFAULT_BINDINGS, 'droneRecall', 'KeyX').bindings, false).recallKey, 'X');
  assert.equal(droneHudHints(DEFAULT_BINDINGS, true).recallKey, '', 'touch has its own RECALL button');
  assert.equal(d.bombKey, 'G', 'the drone grenade hint names G by default');
  assert.equal(droneHudHints(rebindAction(DEFAULT_BINDINGS, 'droneBomb', 'KeyB').bindings, false).bombKey, 'B');
  const bombRow = HELP_SECTIONS.flatMap((s) => s.rows).find((r) => r.codes.includes('KeyG') && r.label.includes('drone'));
  assert.equal(formatHelpRowKeys(bombRow, rebindAction(DEFAULT_BINDINGS, 'droneBomb', 'KeyB').bindings), 'B while flying (one grenade each flight)');
  assert.equal(grappleHudHint(true, 'wall', DEFAULT_BINDINGS, false), 'JUMP TO CLIMB');
  const rs = respawnHudHints(DEFAULT_BINDINGS);
  assert.equal(rs.keysLine, 'Arrows / 1-9 · Enter deploy · Esc close');
  assert.equal(rs.pickTip, 'Click a weapon below, or press B, to change it. The countdown stops while you choose.');
});

test('Chinese page: help rows, coach and HUD hints are Chinese and keep the bound key names', async () => {
  const { setLang, getLang } = await import('../src/menu_text.js');
  const before = getLang();
  setLang('zh', { save: false });
  try {
    const b = { ...DEFAULT_BINDINGS, grenade: 'KeyV', droneBomb: 'KeyB', reload: 'KeyT' };
    assert.equal(formatHelpRowKeys({ label: 'Grenade', keys: '' }, b), '按住 V，松开投出');
    assert.equal(formatHelpRowKeys({ label: 'Spy drone: drop its grenade', keys: '' }, b), '飞行时按 B（每次飞行一枚）');
    assert.equal(formatHelpRowKeys({ label: 'Jump', keys: '' }, DEFAULT_BINDINGS), '空格');
    assert.equal(coachDesktopHint('reload', b), '按 T 换弹');
    assert.equal(coachDesktopHint('fire', DEFAULT_BINDINGS), '左键开火');
    assert.equal(respawnHudHints(DEFAULT_BINDINGS).keysLine, '方向键 / 1-9 · 回车 出发 · Esc 关闭');
    assert.equal(practiceHudHints(DEFAULT_BINDINGS, 0, { move: 1, aim: 2, spawn: 4 }, true).task, '用左摇杆走动');
    assert.equal(grappleHudHint(true, 'wall', { ...DEFAULT_BINDINGS, jump: 'KeyF' }, false), '按 F 攀上');
  } finally {
    setLang(before, { save: false });
  }
});
