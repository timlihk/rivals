// The controls help must document every binding the code reads, and must not invent one. The source scan
// below is the authority: if a feature adds a key and the help is not updated, this test fails.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { HELP_SECTIONS, HELP_NOTES, NOT_KEY_CODES, helpCodes, helpTouchActions } from '../src/help_data.js';
import { TOUCH } from '../src/config_touch.js';

const SRC = new URL('../src/', import.meta.url);

// every token the game reads through src/input.js: edges, held keys and the input.js touch button presses
const READS = [
  /\.(?:hit|down)\(\s*'([A-Za-z0-9]+)'\s*\)/g,
  /\b(?:keys|vkeys|pressed)\.has\(\s*'([A-Za-z0-9]+)'\s*\)/g,
  /\b(?:vkeys|pressed)\.add\(\s*'([A-Za-z0-9]+)'\s*\)/g,
  // a named key constant a view or helper compares KeyboardEvent.code with (AIM_KEY, RESPAWN_PICK_KEY)
  /\bexport const [A-Z_]+_KEY\s*=\s*'((?:Key|Digit|Arrow)[A-Za-z0-9]+)'/g,
];

function readKeys() {
  const found = new Map(); // token -> file:line that reads it
  for (const file of fs.readdirSync(SRC).filter((f) => f.endsWith('.js'))) {
    const text = fs.readFileSync(new URL(file, SRC), 'utf8');
    text.split('\n').forEach((line, i) => {
      if (line.trimStart().startsWith('//') || line.trimStart().startsWith('*')) return;
      for (const re of READS) {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(line))) if (!found.has(m[1])) found.set(m[1], file + ':' + (i + 1));
      }
    });
  }
  return found;
}

const READ_KEYS = readKeys();
const HELP_KEYS = helpCodes();

test('every key the game reads appears in the controls help', () => {
  const missing = [...READ_KEYS].filter(([token]) => !HELP_KEYS.has(token));
  assert.deepEqual(missing, [], 'undocumented bindings (key -> reading file:line): ' + missing.map(([k, v]) => k + ' <- ' + v).join(', '));
});

test('the help does not show a key the game never reads', () => {
  const invented = [...HELP_KEYS].filter((token) => !NOT_KEY_CODES[token] && !READ_KEYS.has(token));
  assert.deepEqual(invented, [], 'help shows keys no source file reads: ' + invented.join(', '));
});

test('every optional touch button is documented in the touch column', () => {
  const shown = helpTouchActions();
  const labelled = Object.keys(TOUCH.actions).filter((name) => TOUCH.actions[name].label);
  assert.deepEqual(labelled.filter((name) => !shown.has(name)), [], 'touch buttons missing from the help');
  assert.deepEqual([...shown].filter((name) => !Object.hasOwn(TOUCH.actions, name)), [], 'help names a touch action that does not exist');
});

test('a touch binding is given for every row, and the disabled ones say so', () => {
  for (const section of HELP_SECTIONS) {
    for (const row of section.rows) {
      for (const field of ['label', 'keys', 'touch']) {
        assert.ok(typeof row[field] === 'string' && row[field].trim().length > 0, section.title + ' / ' + row.label + ' has no ' + field);
      }
      assert.ok(Array.isArray(row.codes) && row.codes.length > 0, section.title + ' / ' + row.label + ' documents no code');
      for (const name of row.touchActions || []) {
        if (TOUCH.actions[name] && TOUCH.actions[name].enabled) continue;
        assert.ok(/switch|no button|off/i.test(row.touch), row.label + ': the touch button is off, say so in the touch column');
      }
    }
  }
  assert.ok(HELP_NOTES.length >= 2 && HELP_NOTES.every(([what, text]) => what && text), 'notes are incomplete');
});

test('the help screen is drawn from the data module, with 15 px text and drag scrolling', () => {
  const view = fs.readFileSync(new URL('../src/hud_help.js', import.meta.url), 'utf8');
  assert.ok(view.includes("from './help_data.js'"), 'src/hud_help.js must import the help data');
  assert.ok(!/W A S D|Left mouse/.test(view), 'src/hud_help.js must not hard-code bindings');
  const html = fs.readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
  const css = html.slice(html.indexOf('#help {'), html.indexOf('@media (max-width: 760px)'));
  for (const m of css.matchAll(/font-size:\s*(\d+)px/g)) assert.ok(+m[1] >= 15, 'help text below 15 px: ' + m[0]);
  assert.ok(/#helpCard[^}]*overflow-y:\s*auto/s.test(css), 'the help card must scroll');
  assert.ok(/#helpCard[^}]*-webkit-overflow-scrolling:\s*touch/s.test(css), 'the help card must scroll by drag on a tablet');
});
