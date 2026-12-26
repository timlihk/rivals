// Start screen logic without a browser: weapon facts, weather split, summary and PLAY labels, the string
// table, the host's 'opts' message (src/menu_facts.js, menu_text.js, menu_net.js, net_validate.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, PRIMARIES, WEATHER } from '../src/config.js';
import { MAPS, MAP_ORDER } from '../src/maps.js';
import { weaponFacts, weaponCard, weaponTileDetail, splitWeather, COMMON_WEATHER, summaryLine, playLabel, modeTile, titleCase } from '../src/menu_facts.js';
import { t, MENU_TEXT, tIn } from '../src/menu_text.js';
import { cleanOpts } from '../src/menu_net.js';
import { cleanMsg, senderOk } from '../src/net_validate.js';
import { RULE_LABELS, RULE_IDS } from '../src/config_rules.js';
import { RULE_CHOICES } from '../src/menu_rules.js';

test('every primary weapon has four plain facts', () => {
  assert.equal(PRIMARIES.length, 25);
  for (const id of PRIMARIES) {
    const f = weaponFacts(WEAPONS[id]);
    for (const k of ['range', 'rate', 'handling', 'magazine']) assert.ok(f[k] && typeof f[k] === 'string', id + ' ' + k);
    assert.ok(['Close', 'Medium', 'Long'].includes(f.range), id + ' range ' + f.range);
    assert.ok(['Slow', 'Steady', 'Fast'].includes(f.rate), id + ' rate ' + f.rate);
    assert.ok(['Heavy', 'Normal', 'Light'].includes(f.handling), id + ' handling ' + f.handling);
    assert.match(f.magazine, /^(\d+ rounds|1 round|No reloading)$/, id + ' magazine ' + f.magazine);
    assert.notEqual(f.magazine, '1 rounds', id);
  }
  assert.equal(weaponFacts(WEAPONS.ar).magazine, WEAPONS.ar.mag + ' rounds');
  assert.equal(weaponFacts(null), null);
});

test('weather: six common choices on the first row, every other one behind More', () => {
  const { common, more } = splitWeather(WEATHER.choices);
  assert.equal(WEATHER.choices.length, 14);
  assert.ok(common.length <= 6);
  assert.deepEqual(common, COMMON_WEATHER.filter((k) => WEATHER.choices.includes(k)));
  assert.deepEqual([...common, ...more].sort(), [...WEATHER.choices].sort());
});

test('summary line, mode tile and PLAY label follow the mode and the room', () => {
  const s = { mode: 'solo', difficulty: 'hard', map: 'pier' };
  assert.equal(summaryLine(s, 'HARBOUR PIER', 5), 'Harbour Pier · against a bot · first to 5 rounds');
  assert.match(summaryLine({ ...s, mode: 'lan' }, 'OLD TOWN', 5), /^Old Town · with a friend/);
  assert.match(summaryLine({ ...s, mode: 'team' }, 'X', 5), /^Team battle/);
  assert.deepEqual(modeTile(s, 'realistic'), { value: 'Vs bot', detail: 'Elite bot · Realistic rules' });
  assert.equal(modeTile({ ...s, mode: 'team' }, 'standard').value, 'Team battle');
  assert.deepEqual(playLabel('solo', {}), { text: 'Play vs bot', disabled: false });
  assert.deepEqual(playLabel('team', {}), { text: 'Play with bots', disabled: false });
  assert.equal(playLabel('lan', {}).disabled, true);
  assert.equal(playLabel('lan', { room: 'ABCD', host: false }).text, 'The host starts the match');
  assert.equal(playLabel('lan', { room: 'ABCD', host: true, peer: false }).text, 'Waiting for your friend');
  assert.deepEqual(playLabel('lan', { room: 'ABCD', host: true, peer: 2 }), { text: 'Start match', disabled: false });
  assert.equal(titleCase('HONG KONG CENTRAL'), 'Hong Kong Central');
});

test('string table: placeholders, fallback, the rule names in Chinese, a short line per map', () => {
  assert.equal(t('rounds', { n: 30 }), '30 rounds');
  assert.equal(t('no-such-key'), 'no-such-key');
  assert.equal(tIn('zh', 'standard'), '标准');
  assert.equal(tIn('zh', 'realistic'), '写实');
  for (const id of RULE_IDS) assert.equal(tIn('zh', id), RULE_LABELS[id].zh, 'the menu and the rules table agree: ' + id);
  assert.deepEqual([...RULE_CHOICES], [...RULE_IDS]);
  for (const key of MAP_ORDER) {
    const d = t('md_' + key);
    assert.notEqual(d, 'md_' + key, key);
    assert.ok(d.length <= 24, key + ' description fits one line: ' + d);
    assert.ok(!/OpenStreetMap|©/.test(d), key + ': credits live on the Credits page');
    assert.ok(MAPS[key]);
  }
  for (const [lang, table] of Object.entries(MENU_TEXT)) {
    for (const k of Object.keys(table)) assert.ok(k in MENU_TEXT.en, lang + ' has a key English lacks: ' + k);
  }
});

test("'opts': host only, known fields only, unknown ids dropped on the guest", () => {
  const raw = { t: 'opts', map: 'town', wx: 'snow', rp: 'realistic', junk: 1, ts: 1000 };
  const c = cleanMsg(raw);
  assert.deepEqual(c, { t: 'opts', map: 'town', wx: 'snow', rp: 'realistic', ts: 1000 });
  assert.equal(cleanMsg({ t: 'opts', map: 5, ts: 1 }), null, 'a malformed field refuses the message');
  assert.equal(senderOk(c, 2, new Map(), 1, 'duel'), false, 'only the host may send it');
  assert.equal(senderOk(c, 1, new Map(), 1, 'duel'), true);
  assert.deepEqual(cleanOpts({ map: 'freight-no-such', wx: 'lava', rp: 'arcade' }), {});
  assert.deepEqual(cleanOpts({ map: 'school', wx: 'random', rp: 'standard' }), { map: 'school', wx: 'random', rp: 'standard' });
});

// the card said "Range Long, Fire rate Slow, Magazine 1 rounds" for the drone and nothing about flying
test('every weapon card says what the weapon does, in both languages; a gadget gets three lines', async () => {
  const { setLang } = await import('../src/menu_text.js');
  const { DRONE_TUNES } = await import('../src/config_drone_sortie.js');
  for (const lang of ['en', 'zh']) {
    setLang(lang);
    for (const id of PRIMARIES) {
      const w = WEAPONS[id], lines = weaponCard(w);
      assert.equal(lines.length, w.cat === 'specials' ? 3 : 1, lang + ' ' + id);
      for (const s of lines) { assert.ok(s.length > 8, lang + ' ' + id + ': ' + s); assert.doesNotMatch(s, /\{\w+\}/, 'a placeholder left in: ' + s); }
      if (lang === 'zh') assert.match(lines[0], /[\u4e00-\u9fff]/, id + ' has Chinese');
    }
  }
  setLang('en');
  assert.match(weaponCard(WEAPONS.drone).join(' '), /5 minutes.*200 rounds.*one bomb.*one dive.*cannot move.*4 drones a match/);
  assert.match(weaponCard(WEAPONS.drone, 'classic').join(' '), new RegExp(DRONE_TUNES.classic.drone.perMatch + ' drones a match'));
  assert.equal(weaponFacts(WEAPONS.crossbow).magazine, '1 round');
  assert.equal(weaponFacts(WEAPONS.drone).magazine, 'No reloading', 'a gadget has no magazine to count');
  assert.equal(weaponTileDetail(WEAPONS.drone), 'Flies · gun, bomb and dive');
  assert.equal(weaponTileDetail(WEAPONS.ar), 'Medium range · fast fire');
  assert.deepEqual(weaponCard(null), []);
});

// a count and a countdown read differently, and the Classic switch says what it changes
test('the co-op countdown names its unit; the Classic drone label names what differs from the default', () => {
  assert.equal(t('coop.next', { n: 2, s: 10 }), 'Wave 2 in 10 sec');
  assert.equal(t('coop.waveOf', { n: 3, of: 10 }), 'WAVE 3 / 10');
  assert.match(tIn('zh', 'coop.next'), /\{s\} 秒/);
  assert.doesNotMatch(tIn('en', 'classicDrone'), /5 minutes|200 rounds/, 'both drones have these now');
  assert.match(tIn('en', 'classicDrone'), /automatic gun, no boost, 10 a match/);
});
