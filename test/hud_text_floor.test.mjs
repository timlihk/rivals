// The text floor of the match HUD, the pilot's view and the match-end screen: nothing a player reads there is
// under 13 px, and a full room's end screen takes the closer layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TEAM_CSS } from '../src/hud_team_css.js';
import { MATCHEND_CSS } from '../src/matchend_css.js';
import { css as PILOT_CSS } from '../src/specials_hud.js';
import { I18N_CSS } from '../src/i18n_css.js';
import { MANY_ROWS, manyRows } from '../src/matchend_view.js';

const FLOOR = 13;
// Phone-sized layouts keep their own smaller labels: they are checked on the devices, not here.
const PHONE = /max-width:\s*(900|760|520)px|max-height:\s*560px/;
// The round touch buttons hold a word in a fixed circle (src/touch_*.js owns their size).
const ALLOWED = /\.tb[.:\s,{]/;

// every rule of a sheet as { media, selector, body }, one level of @media deep
function rules(css) {
  const out = [], text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let i = 0, media = '';
  while (i < text.length) {
    const open = text.indexOf('{', i);
    if (open < 0) break;
    let head = text.slice(i, open).trim();
    while (head.startsWith('}')) { media = ''; head = head.slice(1).trim(); } // the end of an @media block
    if (head.startsWith('@media')) { media = head; i = open + 1; continue; }
    if (head.startsWith('@keyframes')) { // skip the whole block
      let depth = 1, k = open + 1;
      for (; k < text.length && depth; k++) depth += text[k] === '{' ? 1 : text[k] === '}' ? -1 : 0;
      i = k; continue;
    }
    const close = text.indexOf('}', open);
    out.push({ media, selector: head, body: text.slice(open + 1, close) });
    i = close + 1;
  }
  return out;
}

// font sizes a rule sets, in px: plain px, the first term of clamp(), the fallback of var(--hud-min, N px)
function sizes(body) {
  const found = [];
  for (const m of body.matchAll(/font(?:-size)?\s*:\s*([^;]+)/g)) {
    const v = m[1];
    if (/^\s*inherit\s*$/.test(v)) continue;
    const clamp = v.match(/clamp\(\s*([\d.]+)px/), fallback = v.match(/var\(--hud-min,\s*([\d.]+)px\)/), px = v.match(/(?:^|[\s/])([\d.]+)px/);
    if (clamp) found.push(+clamp[1]); else if (fallback) found.push(+fallback[1]); else if (px) found.push(+px[1]);
  }
  return found;
}

function small(css) {
  return rules(css).filter((r) => !PHONE.test(r.media) && !ALLOWED.test(r.selector + ' ') && sizes(r.body).some((px) => px < FLOOR))
    .map((r) => `${r.selector} { ${r.body.trim().slice(0, 80)} }`);
}

test('the rule reader finds a small size and skips phone layouts and touch buttons', () => {
  assert.equal(small('.a { font-size: 11px; } .b { font: 600 13px/1.3 monospace; }').length, 1);
  assert.equal(small('@media (max-width: 900px) { .a { font-size: 11px; } }').length, 0);
  assert.equal(small('@media (max-width: 900px) { .a { font-size: 11px; } }\n.c { font-size: 12px; }').length, 1);
  assert.equal(small('.tb.score { font-size: 10px; } .x { font-size: clamp(12px,1vw,16px); }').length, 1);
  assert.equal(small('.y { font-size: var(--hud-min, 13px); } .z { font-size: clamp(13px,1.5vh,16px); }').length, 0);
});

test('team HUD (top bar, kill feed, scoreboard, respawn): no text under 13 px', () => {
  assert.deepEqual(small(TEAM_CSS), []);
});

test('match-end screen: no text under 13 px, at any window height', () => {
  assert.deepEqual(small(MATCHEND_CSS), []);
});

test('pilot view: no text under 13 px, and the battery and ammunition plates are a size up', () => {
  assert.deepEqual(small(PILOT_CSS), []);
  const plate = rules(PILOT_CSS).find((r) => /#specRadio,\s*#specAmmo\)/.test(r.selector) && /font-size/.test(r.body));
  assert.ok(plate, 'a font size for the two figure plates');
  assert.ok(sizes(plate.body)[0] >= 15);
});

test('page: the HUD floor is 13 px at 720p and grows with the window height; slots, health and frag labels use it', () => {
  const page = fs.readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
  assert.match(page, /--hud-min:\s*clamp\(13px,\s*1\.5vh,\s*16px\)/);
  for (const sel of ['#bl .lbl', '#slots div', '#nade', '#wname']) {
    const at = page.indexOf('\n' + sel + ' {');
    assert.ok(at > 0, sel);
    assert.match(page.slice(at, page.indexOf('}', at)), /font-size:\s*var\(--hud-min, 13px\)/, sel);
  }
});

test('Chinese labels share the 13 px floor', () => {
  assert.equal(I18N_CSS.minPx, FLOOR);
});

test('match end: a room of 2 v 2 or larger gets the closer layout, a duel or 1 v 1 keeps the roomy one', () => {
  assert.equal(MANY_ROWS, 3);
  assert.equal(manyRows({ rows: [1, 2] }), false);
  assert.equal(manyRows({ rows: [1, 2, 3] }), false);
  assert.equal(manyRows({ rows: [1, 2, 3, 4] }), true);
  assert.equal(manyRows({ rows: [1, 2, 3, 4, 5, 6, 7, 8] }), true);
  assert.equal(manyRows(null), false);
  assert.equal(manyRows({}), false);
  assert.match(MATCHEND_CSS, /@media \(max-height: 960px\) \{[\s\S]*\.me-many \.me-board td \{[^}]*line-height: \d+px/);
});
