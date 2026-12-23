// The words of the team callouts (src/voice_lines.js), English and Chinese.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lineText, placeWords } from '../src/voice_lines.js';
import { VOICE_TEXT } from '../src/text_voice.js';
import { VOICE_KINDS } from '../src/config_voice.js';

const none = { dir: null, height: null, area: null, close: false };

test('every kind has a line in both languages', () => {
  for (const lang of ['en', 'zh']) for (const k of VOICE_KINDS) {
    const s = lineText(k, lang, none, { name: 'Ace' });
    assert.ok(s.length > 0, lang + ' ' + k);
    assert.ok(!s.includes('{'), 'no placeholder left: ' + s);
  }
  assert.deepEqual(Object.keys(VOICE_TEXT.zh).sort(), Object.keys(VOICE_TEXT.en).sort());
});

test('no location words when the place has none', () => {
  assert.equal(lineText('spot', 'en', none, { variant: 0 }), 'Enemy!');
  assert.equal(lineText('spot', 'en', null, { variant: 1 }), 'Contact!');
  assert.equal(lineText('spot', 'zh', none, { variant: 0 }), '敌人！');
});

test('height, direction, area: at most two', () => {
  assert.equal(lineText('spot', 'en', { ...none, dir: 'left', height: 'upstairs' }), 'Enemy, upstairs, on your left!');
  assert.equal(lineText('spot', 'en', { ...none, dir: 'left', area: 'the fountain' }), 'Enemy, on your left, near the fountain!');
  assert.equal(lineText('spot', 'en', { ...none, dir: 'left', height: 'high', area: 'the fountain' }), 'Enemy, high, on your left!');
  assert.equal(lineText('spot', 'en', { ...none, area: 'the fountain', close: true }), 'Enemy, near the fountain!');
  assert.equal(lineText('spot', 'zh', { ...none, dir: 'left', area: 'the fountain' }), '敌人，你左边，喷泉附近！');
  assert.equal(lineText('spot', 'zh', { ...none, dir: 'left', height: 'upstairs' }), '敌人，你左边楼上！');
  assert.equal(lineText('spot', 'zh', { ...none, area: 'the fountain' }), '敌人，喷泉附近！');
});

test('a place without a Chinese name is left out in Chinese, kept in English', () => {
  const p = { ...none, dir: 'right', area: 'Des Voeux Road Central' };
  assert.equal(lineText('spot', 'en', p), 'Enemy, on your right, near Des Voeux Road Central!');
  assert.equal(lineText('spot', 'zh', p), '敌人，你右边！');
});

test('close is said only when there is no better word', () => {
  assert.equal(placeWords({ ...none, close: true }, 'en'), ', close');
  assert.equal(placeWords({ ...none, close: true, dir: 'behind' }, 'en'), ', behind you');
});

test('variants rotate; a line naming someone is skipped without a name; reload asks for cover', () => {
  assert.notEqual(lineText('hurt', 'en', null, { variant: 0 }), lineText('hurt', 'en', null, { variant: 1 }));
  for (let v = 0; v < 4; v++) assert.equal(lineText('manDown', 'en', null, { variant: v }), 'Man down!');
  assert.equal(lineText('manDown', 'en', null, { variant: 1, name: 'Kai' }), 'We lost Kai!');
  assert.equal(lineText('reload', 'en', null, { cover: true }), 'Reloading, cover me!');
  assert.equal(lineText('nope', 'en'), '');
});

test('a Chinese label from the caller (Central street names) is used; a Latin one is left out', () => {
  const p = { ...none, dir: 'right', area: 'Des Voeux Road Central', areaLabel: '德輔道中' };
  assert.equal(lineText('spot', 'zh', p), '敌人，你右边，德輔道中附近！');
  assert.equal(lineText('spot', 'zh', { ...p, areaLabel: 'Des Voeux Road Central' }), '敌人，你右边！');
  assert.equal(lineText('spot', 'en', p), 'Enemy, on your right, near Des Voeux Road Central!');
});

test('flag lines in both languages', () => {
  assert.match(lineText('flagGot', 'en'), /flag/);
  assert.match(lineText('flagBack', 'zh'), /旗/);
});
