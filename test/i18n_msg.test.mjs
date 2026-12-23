// Messages that travel as English text (src/text_msg.js): every loading-bar label written in the code, and the
// toasts and relay texts listed there, come out in Chinese on a Chinese page; English pages see them unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setLang, getLang } from '../src/menu_text.js';
import { tMsg } from '../src/text_msg.js';
import { MAGIC_MOUSE_HINT } from '../src/aim_toggle.js';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const FILES = ['match_prep.js', 'asset_loading.js', 'start_present.js', 'main.js', 'lobby_host.js', 'lobby_net.js', 'hud_veil.js'];
// lines that set a loading label: setStage(.., 'X'), progress(.., 'X'), complete('X'), hud.loading(.., 'X'),
// label = 'X', label || 'X', text || 'X'; the label is the capitalised string literal on that line
const LINE = /setStage\(|progress\(|complete\(|loading\??\.?\(|\blabel\s*(?:=|\|\|)|\b(?:text|lbl)\s*\|\|/;
const WORDS = /'([A-Z][a-z][^']*)'/g;

function labels() {
  const out = new Set();
  for (const f of FILES) {
    const src = fs.readFileSync(path.join(root, 'src', f), 'utf8');
    for (const line of src.split('\n')) {
      if (!LINE.test(line) || /^\s*\/\//.test(line)) continue;
      for (const m of line.matchAll(WORDS)) out.add(m[1].endsWith(' ') ? m[1] + 'textures' : m[1]); // 'Preparing ' + name
    }
  }
  return [...out];
}

function inLang(l, fn) {
  const before = getLang();
  setLang(l);
  try { return fn(); } finally { setLang(before); }
}

test('every loading label in the code has Chinese', () => {
  const found = labels();
  assert.ok(found.length >= 10, 'the label scan found ' + found.length + ' labels; the pattern is probably stale');
  const missing = inLang('zh', () => found.filter((s) => tMsg(s) === s || /[A-Za-z]{3,}/.test(tMsg(s))));
  assert.deepEqual(missing, []);
});

test('toasts, relay texts and patterns come out in Chinese; English pages are untouched', () => {
  const samples = [MAGIC_MOUSE_HINT, 'Reconnected', 'ADA reconnecting…', 'Graphics: Shadows off for performance',
    'That match is full (6 players).', 'Waiting for other players (2/4)', 'Downloaded 12.5 MB in 3.1 s',
    'No match has that code. Check with the host.'];
  inLang('zh', () => {
    for (const s of samples) assert.notEqual(tMsg(s), s, s);
    assert.equal(tMsg('ADA reconnecting…'), 'ADA 正在重新连接…');
    assert.equal(tMsg('Graphics: soft shadows off for performance'), '为保证流畅，已关闭画面效果：软阴影');
    assert.equal(tMsg('Waiting for other players (2/4)'), '等待其他玩家（2/4）');
    assert.equal(tMsg('something nobody listed'), 'something nobody listed');
    assert.equal(tMsg(null), null);
  });
  inLang('en', () => { for (const s of samples) assert.equal(tMsg(s), s); });
});
