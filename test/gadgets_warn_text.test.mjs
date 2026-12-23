// Rocket-lock banners (src/gadgets.js): the LOCKING / LOCKED ON / INCOMING ROCKET warnings come from the text
// lookup, so a Chinese page shows them in Chinese.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lockWarnText } from '../src/gadgets.js';
import { setLang } from '../src/menu_text.js';

test('lock warnings: English as before, Chinese on a Chinese page, nothing for no threat', () => {
  try {
    setLang('en');
    assert.equal(lockWarnText('locking'), 'LOCKING');
    assert.equal(lockWarnText('locked'), 'LOCKED ON');
    assert.equal(lockWarnText('incoming'), 'INCOMING ROCKET');
    assert.equal(lockWarnText(null), '');
    setLang('zh');
    for (const s of ['locking', 'locked', 'incoming']) {
      const txt = lockWarnText(s);
      assert.match(txt, /[一-鿿]/, `${s}: Chinese`);
      assert.doesNotMatch(txt, /[A-Za-z]/, `${s}: no English left`);
    }
  } finally {
    setLang('en');
  }
});
