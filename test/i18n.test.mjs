// The text lookup (src/i18n.js): every table has the same keys in English and Chinese, every key
// the code asks for exists, placeholders match, the page picks its language as documented, and no
// player-visible text sits in src/index.html outside a data-t key.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { MENU_TEXT, t, setLang, getLang } from '../src/menu_text.js';
import { TEXT_TABLES } from '../src/text_all.js';
import { helpText } from '../src/text_help.js';
import { KEYBIND_TEXT } from '../src/keybind_text.js';
import { dataText, weaponName, mapName, weatherLabel, diffLabel, medalLabel } from '../src/text_data.js';
import { textTables, hasText } from '../src/i18n.js';
import { initialLang, langOf, isLang } from '../src/lang_pick.js';
import { WEAPONS } from '../src/config.js';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
// the tables of the one lookup (src/i18n.js), and where each lives, so a failure can say which file to edit
const LOOKUP = { MENU_TEXT, DATA_TEXT: dataText(), HELP_TEXT: helpText(), ...TEXT_TABLES };
const ALL = { ...LOOKUP, KEYBIND_TEXT }; // key-binding templates: their own key space (src/keybind_text.js kt())
const FILE = {
  MENU_TEXT: 'src/menu_text.js (zh: src/menu_text_zh.js)', DATA_TEXT: 'src/text_data.js', HELP_TEXT: 'src/text_help.js (ROW_ZH, NOTE_ZH, COACH_ZH)',
  UI_TEXT: 'src/text_ui.js', TOUCH_TEXT: 'src/text_touch.js', LOBBY_TEXT: 'src/text_lobby.js', MATCH_TEXT: 'src/text_match.js',
  AREA_TEXT: 'src/text_area.js', CREDITS_TEXT: 'src/text_credits.js', DRONE_BOMB_TEXT: 'src/dronebomb_text.js',
  ACCESS_TEXT: 'src/access_text.js', CTF_TEXT: 'src/text_ctf.js', MATCHEND_I18N: 'src/text_matchend.js', VOICE_TEXT: 'src/text_voice.js',
  KEYBIND_TEXT: 'src/keybind_text.js (UI_ZH / HUD_ZH)',
};
const HOWTO = 'See the design notes, "Adding a string".';
const vars = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join(',');

test('every table: the same keys in English and Chinese', () => {
  for (const [name, table] of Object.entries(ALL)) {
    const en = Object.keys(table.en), zh = Object.keys(table.zh);
    const noZh = en.filter((k) => !zh.includes(k)), noEn = zh.filter((k) => !en.includes(k));
    assert.deepEqual(noZh, [], `${name}: these keys have English but no Chinese. Add each under zh in ${FILE[name] || name}. ${HOWTO}`);
    assert.deepEqual(noEn, [], `${name}: these keys have Chinese but no English. Add each under en in ${FILE[name] || name}, or delete it.`);
  }
});

test('no key is defined by two tables', () => {
  const owner = new Map(), dup = [];
  for (const [name, table] of Object.entries(LOOKUP)) for (const k of Object.keys(table.en)) {
    if (owner.has(k)) dup.push(k + ' in ' + owner.get(k) + ' and ' + name); else owner.set(k, name);
  }
  assert.deepEqual(dup, [], 'one key, one table: rename the newer key (prefix it with its screen, e.g. ctf.flagTaken)');
});

test('Chinese keeps every {placeholder} and the <b> markup of the English', () => {
  for (const [name, table] of Object.entries(ALL)) for (const k of Object.keys(table.en)) {
    if (!(k in table.zh)) continue;
    assert.equal(vars(table.zh[k]), vars(table.en[k]), `${name} ${k}: the Chinese must use the same {placeholders} as the English (${FILE[name] || name})`);
    assert.equal((table.zh[k].match(/<b>/g) || []).length > 0, (table.en[k].match(/<b>/g) || []).length > 0, name + ' ' + k + ' <b>');
  }
});

test('Chinese text is Chinese: no English sentence left inside a translation', () => {
  const ok = /^(HP|FPS|MVP|RIVALS|OpenStreetMap|iPad|iPhone|MB|ms|node|server\.js|HK|AK|M4A1|M4|QBZ|QBU|MP7|M82|KR|M107|M1014|CS|LR35|Shift|English|II|Enter|Esc|Tab|Chrome|Android|WASD|Benelli|Barrett|Ctrl|FRAG)$/;
  const bad = [];
  for (const [name, table] of Object.entries(ALL)) for (const [k, s] of Object.entries(table.zh)) {
    const words = (s.replace(/\{\w+\}|<\/?b>|&\w+;|Wi-Fi|\d+v\d+/g, '').match(/[A-Za-z][A-Za-z0-9.]+/g) || []).filter((w) => !ok.test(w.replace(/\.$/, '')));
    if (words.length) bad.push(name + ' ' + k + ': ' + words.join(' '));
  }
  assert.deepEqual(bad, [], 'English words inside Chinese texts: translate them, or, for a real designation or key name, add it to the allow list in this test');
});

// t('key'), tx(el, 'key'), tAttr(el, 'aria', 'key'), dt('key'), sectionKey('key'), choiceKey(d, v, 'key', 'key')
const KEY_CALLS = [/\b(?:t|menuText|kt)\(\s*'([^'\s]+)'\s*[,)]/g, /\btx\([^,()]+(?:\([^()]*\))?,\s*'([^'\s]+)'\s*[,)]/g,
  /\btAttr\([^,]+,\s*'\w+',\s*'([^'\s]+)'\s*\)/g, /\bdt\(\s*'([^'\s]+)'\s*\)/g, /\bsectionKey\(\s*'([^'\s]+)'\s*[,)]/g];
const KEYBIND_FILES = ['keybind_hints.js', 'keybind_ui.js']; // their t() is kt(): src/keybind_text.js

test('every literal text key the code asks for exists in English', () => {
  const en = textTables().en, missing = [];
  for (const f of fs.readdirSync(path.join(root, 'src')).filter((n) => n.endsWith('.js') && n !== 'i18n.js')) {
    const src = read('src/' + f);
    for (const re of KEY_CALLS) for (const m of src.matchAll(re)) {
      const k = m[1];
      if (!Object.hasOwn(en, k) && !(KEYBIND_FILES.includes(f) && Object.hasOwn(KEYBIND_TEXT.en, k))) missing.push(`src/${f} asks for '${k}'`);
    }
  }
  assert.deepEqual(missing, [], `text keys that no table has. Add each key with its English under en and its Chinese under zh in the table
    for that screen (src/text_<screen>.js; a new table is registered in src/text_all.js). ${HOWTO}`);
});

// English written straight into the page from code, bypassing the lookup. Pages only a developer sees
// (?perf, ?show lookdev) and hud_prepare.js's invisible warm-up nodes are left out.
const DEV_ONLY = /^(perf_report|hud_prepare|lookdev.*|debug.*)\.js$/;
const LITERAL_SINKS = [/\.(?:textContent|innerText|placeholder|title)\s*=\s*(['"`])([^'"`]*[A-Za-z]{3,}[^'"`]*)\1/g,
  /setAttribute\(\s*'(?:aria-label|title|placeholder)',\s*(['"`])([^'"`]*[A-Za-z]{3,}[^'"`]*)\1/g];

test('no English text is written into the page from code without the lookup', () => {
  const ok = /^(MVP)$/, found = [];
  for (const f of fs.readdirSync(path.join(root, 'src')).filter((n) => n.endsWith('.js') && !DEV_ONLY.test(n) && !/^text_|^menu_text/.test(n))) {
    const src = read('src/' + f);
    for (const re of LITERAL_SINKS) for (const m of src.matchAll(re)) if (!ok.test(m[2])) {
      found.push(`src/${f}:${src.slice(0, m.index).split('\n').length}  "${m[2]}"`);
    }
  }
  assert.deepEqual(found, [], `player-visible English set from code. Give each a key: add it under en and zh in the table for that
    screen (src/text_<screen>.js, registered in src/text_all.js), then write el.textContent = t('key') or tx(el, 'key'). ${HOWTO}`);
});

test('lookup: Chinese answers, English fills a gap, the key stands for itself, {vars} are filled', () => {
  const before = getLang();
  setLang('zh');
  assert.equal(t('playBot'), '对战机器人');
  assert.equal(t('rounds', { n: 30 }), '30 发');
  assert.equal(t('no.such.key'), 'no.such.key');
  assert.equal(weaponName(WEAPONS.m4a1), 'M4A1', 'a real designation stays');
  assert.equal(weaponName(WEAPONS.m82), '巴雷特 M82');
  assert.equal(mapName('hkcentral'), '中环');
  assert.equal(mapName('peak'), '山顶');
  assert.equal(mapName('namwai'), '南围');
  assert.equal(mapName('oceanpark'), '海洋公园');
  assert.equal(weatherLabel('rain'), '下雨');
  assert.equal(diffLabel('hard'), '精英');
  assert.equal(medalLabel('HEADSHOT'), '爆头');
  assert.equal(weaponName({ id: 'future', name: 'NEW GUN' }), 'NEW GUN', 'a weapon without Chinese keeps its English name');
  assert.ok(!hasText('no.such.key'));
  setLang('en');
  assert.equal(t('playBot'), 'Play vs bot');
  assert.equal(mapName('hkcentral'), 'HONG KONG CENTRAL');
  setLang(before);
});

test('first language: ?lang= wins, then the saved choice (validated), then the browser; else English', () => {
  assert.equal(initialLang({ search: '?lang=zh', stored: 'en', navLangs: ['en-GB'] }), 'zh');
  assert.equal(initialLang({ search: '?lang=xx', stored: 'zh', navLangs: [] }), 'zh', 'an unknown link language is ignored');
  assert.equal(initialLang({ stored: 'zh', navLangs: ['en-US'] }), 'zh');
  assert.equal(initialLang({ stored: '{"evil":1}', navLangs: ['zh-HK'] }), 'zh', 'a junk stored value is ignored');
  assert.equal(initialLang({ stored: 'fr', navLangs: ['en-US'] }), 'en');
  assert.equal(initialLang({ navLangs: ['zh-Hant-TW'] }), 'zh');
  assert.equal(initialLang({ navLangs: ['zh-CN', 'en'] }), 'zh');
  assert.equal(initialLang({ navLangs: ['fr-FR', 'zh-CN'] }), 'zh', 'the first supported browser language decides');
  assert.equal(initialLang({ navLangs: ['de-DE'] }), 'en');
  assert.equal(initialLang({}), 'en');
  assert.equal(initialLang({ search: '?lang=', stored: null, navLangs: 'zh' }), 'en', 'a malformed list is ignored');
  assert.equal(langOf('zhx'), null);
  assert.equal(langOf('ZH_cn'), 'zh');
  assert.ok(isLang('en') && !isLang('EN') && !isLang(null));
});

test('src/index.html: every visible text node carries a data-t key or translate="no"', () => {
  const html = read('src/index.html');
  const body = html.slice(html.indexOf('<body'), html.indexOf('<script>/*__BUNDLE__*/'));
  const loose = [];
  for (const m of body.matchAll(/<([a-z0-9]+)([^>]*)>([^<]*[A-Za-z]{2,}[^<]*)</gi)) {
    const [, tag, attrs, text] = m;
    if (/\bdata-t=|translate="no"/.test(attrs) || /^(script|style)$/i.test(tag)) continue;
    if (/\bid="(fsBtn|fsPauseBtn|endTitle|endSub)"/.test(attrs)) continue; // labelled by code (fullscreen_ui.js, hud.js showEnd)
    loose.push('<' + tag + attrs + '>' + text.trim());
  }
  assert.deepEqual(loose, []);
  for (const m of body.matchAll(/(?:aria-label|placeholder|title)="([^"]*[A-Za-z]{3,}[^"]*)"/g)) {
    const at = body.lastIndexOf('<', m.index), tag = body.slice(at, body.indexOf('>', m.index));
    if (!/translate="no"/.test(tag)) assert.match(tag, /data-t-(aria|ph|title)=/, 'attribute without a key: ' + m[0]);
  }
});

test('CSS draws no words of its own: ::after text comes from the tables (src/i18n_css.js)', () => {
  const words = /content:\s*(['"])[^'"]*[A-Za-z]{2,}[^'"]*\1/g;
  for (const f of ['src/index.html', ...fs.readdirSync('src').filter((n) => n.endsWith('_css.js')).map((n) => 'src/' + n)]) {
    assert.deepEqual(read(f).match(words) || [], [], f);
  }
});

test('names: typed names stay as typed; made-up names follow the language; your untyped name reads 你', async () => {
  const { shownName } = await import('../src/name_text.js');
  const before = getLang();
  setLang('zh', { save: false });
  assert.equal(shownName('Max'), 'Max');
  assert.equal(shownName('YOU'), '你');
  assert.equal(shownName('PLAYER 3', true), '你');
  assert.equal(shownName('PLAYER 3'), '玩家 3');
  assert.equal(shownName(''), '?');
  setLang('en', { save: false });
  assert.equal(shownName('PLAYER 3', true), 'PLAYER 3');
  assert.equal(shownName('YOU'), 'YOU');
  setLang(before, { save: false });
});
