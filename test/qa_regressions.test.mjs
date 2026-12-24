// Regressions found in a bug hunt of 2026-12-24.
import test from 'node:test';
import assert from 'node:assert/strict';

// a document that only keeps the style sheets and elements a module adds
function fakeDoc() {
  const made = [];
  const el = (tag) => ({ tag, id: '', textContent: '', children: [], style: { setProperty() {} }, setAttribute() {}, appendChild(c) { this.children.push(c); return c; }, remove() {} });
  const doc = { made, head: el('head'), body: el('body'), createElement: (tag) => { const e = el(tag); made.push(e); return e; }, createTextNode: (text) => ({ text }),
    getElementById: (id) => made.find((e) => e.id === id) || null };
  return doc;
}
const rule = (css, selector) => { const i = css.indexOf(selector + '{'); return i < 0 ? '' : css.slice(i + selector.length + 1, css.indexOf('}', i)); };

test('language buttons carry their own dark face: on the pause card no menu panel styles them', async () => {
  const { injectI18nCss } = await import('../src/i18n_css.js');
  const doc = fakeDoc();
  injectI18nCss(doc);
  const css = doc.getElementById('i18nCss').textContent, body = rule(css, '.lang-row .lang-opt');
  // without these the browser's light button face shows behind the page's light text: "English" cannot be read
  assert.match(body, /background:/, 'a background of its own');
  assert.match(body, /border:/, 'a border of its own');
});

test('team callout captions stay under the pause card and the help screen', async () => {
  const { Captions } = await import('../src/voice_captions.js');
  const doc = fakeDoc(), cap = new Captions(doc, { holdSecs: 3, maxLines: 2 });
  cap.show('ACE', 'Enemy ahead', true, 0);
  const css = doc.made.find((e) => e.tag === 'style').textContent.replace(/\s+/g, '');
  for (const id of ['pause', 'help', 'end']) assert.ok(css.includes(`#${id}:not(.hidden)~#voCap`), `captions are hidden while #${id} is open`);
  assert.match(css, /#pause:not\(\.hidden\)~#voCap[^{]*\{[^}]*visibility:hidden/);
});

// Co-op Survival: the wave strip is taller than the team score bar it replaces. On a phone held sideways (390 px
// high) the strip ends at 58 px (68 with the leader's bar) and a caption at 13 % started at 51 px, on top of it.
test('co-op: captions start below the wave strip, and "Last chance" below two caption lines, on every height', async () => {
  const { injectCoopCss } = await import('../src/hud_coop_css.js');
  const { VOICE_CAPTION } = await import('../src/config_voice.js');
  const doc = fakeDoc();
  injectCoopCss(doc);
  const css = doc.made.find((e) => e.tag === 'style').textContent, short = css.slice(css.indexOf('@media (max-height: 480px)'));
  const px = (text, selector) => { const m = new RegExp(selector.replace(/[.#]/g, '\\$&') + '\\s*\\{[^}]*top:\\s*(?:calc\\()?max\\(13%,\\s*(\\d+)px\\)(?:\\s*\\+\\s*(\\d+)px)?').exec(text); return m ? [+m[1], +(m[2] || 0)] : null; };
  // strip heights: top + padding + lines + border (+ the leader's bar), from the rules above them
  const STRIP = { tall: 12 + 6 + 29 + 17 + 8 + 3 + 16, short: 6 + 3 + 22 + 15 + 4 + 3 + 10 }, ROW = 15 * 1.25 + 8, GAP = 4;
  for (const [name, text] of [['tall', css.slice(0, css.indexOf('@media'))], ['short', short]]) {
    const cap = px(text, 'body.coop-on #voCap'), last = px(text, '.cp-last');
    assert.ok(cap, name + ': captions get a floor in pixels while co-op is on');
    assert.ok(cap[0] >= STRIP[name], `${name}: captions start at ${cap[0]} px, the strip ends at ${STRIP[name]} px`);
    assert.ok(last && last[0] === cap[0], name + ': "Last chance" hangs from the same line');
    assert.ok(last[1] >= VOICE_CAPTION.maxLines * ROW + (VOICE_CAPTION.maxLines - 1) * GAP, `${name}: ${last[1]} px leave room for ${VOICE_CAPTION.maxLines} caption lines`);
  }
});
