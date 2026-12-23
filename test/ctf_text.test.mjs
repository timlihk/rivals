import test from 'node:test';
import assert from 'node:assert/strict';
import { CTF_TEXT, callKey } from '../src/ctf_text.js';
import { tIn } from '../src/menu_text.js';

test('every Capture the Flag word is in English and Chinese, with the same placeholders', () => {
  const en = Object.keys(CTF_TEXT.en).sort(), zh = Object.keys(CTF_TEXT.zh).sort();
  assert.deepEqual(zh, en);
  const vars = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
  for (const k of en) {
    assert.ok(CTF_TEXT.en[k].length > 0 && CTF_TEXT.zh[k].length > 0, k);
    assert.equal(vars(CTF_TEXT.zh[k]), vars(CTF_TEXT.en[k]), k);
    assert.equal(tIn('en', k), CTF_TEXT.en[k], k + ' joins the one lookup (src/i18n.js)');
    assert.equal(tIn('zh', k), CTF_TEXT.zh[k], k + ' joins the one lookup (src/i18n.js)');
  }
});

test('every announcement key exists in both languages', () => {
  for (const ev of ['take', 'pick', 'drop', 'return', 'auto', 'capture'])
    for (const ours of [0, 1]) for (const mine of [false, true]) {
      const k = callKey(ours, ev, 0, mine);
      if (k) assert.ok(CTF_TEXT.en[k] && CTF_TEXT.zh[k], k);
    }
});
