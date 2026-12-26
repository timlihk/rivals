// A radio caption and the first-match controls prompt both hang under the top bar: the caption steps aside
// (src/voice_captions.js captionShift), so a new player can read the instruction.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Captions, captionShift, COACH_GAP } from '../src/voice_captions.js';

const rect = (left, top, w, h) => ({ left, top, right: left + w, bottom: top + h });

test('a caption that would cover the prompt moves below it', () => {
  const cap = rect(600, 117, 400, 29), card = rect(665, 110, 270, 42);
  const d = captionShift(cap, card, 900);
  assert.equal(cap.top + d, card.bottom + COACH_GAP);
});

test('no prompt, a prompt elsewhere, or one beside the caption: the caption stays', () => {
  const cap = rect(600, 117, 400, 29);
  assert.equal(captionShift(cap, null, 900), 0);
  assert.equal(captionShift(cap, rect(665, 700, 270, 42), 900), 0, 'a prompt at the bottom');
  assert.equal(captionShift(cap, rect(20, 110, 270, 42), 900), 0, 'a prompt at the left edge');
  assert.equal(captionShift(rect(0, 0, 0, 0), rect(665, 110, 270, 42), 900), 0, 'an empty block');
});

test('a prompt low on the screen sends the caption above it instead of into the middle of the fight', () => {
  const cap = rect(300, 500, 400, 60), card = rect(350, 490, 300, 80);
  const d = captionShift(cap, card, 768);
  assert.ok(d < 0);
  assert.equal(cap.bottom + d, card.top - COACH_GAP);
});

test('the caption block is moved while the prompt is shown and put back when it goes', () => {
  const els = {};
  const mk = (tag) => ({ tag, id: '', style: { setProperty() {} }, children: [], hidden: false, classList: { contains: (c) => c === 'hidden' && els.coachHidden },
    setAttribute() {}, appendChild(c) { this.children.push(c); return c; }, remove() {},
    getBoundingClientRect() { return this.id === 'coachCard' ? rect(665, 110, 270, 42) : rect(600, 117 + (parseInt(this.style.marginTop, 10) || 0), 400, 29); } });
  const coach = mk('div'), card = Object.assign(mk('div'), { id: 'coachCard' });
  const made = [];
  const doc = { head: mk('head'), body: mk('body'), defaultView: { innerHeight: 900 }, createElement: (t) => { const e = mk(t); made.push(e); return e; },
    createTextNode: (text) => ({ text }), getElementById: (id) => (id === 'coach' ? coach : id === 'coachCard' ? card : null) };
  els.coachHidden = false;
  const c = new Captions(doc, { holdSecs: 3, maxLines: 2 });
  c.show('ACE', 'Drone overhead', true, 0);
  assert.equal(c.el.style.marginTop, 110 + 42 + COACH_GAP - 117 + 'px');
  c.tick(0.1);
  assert.equal(c.el.style.marginTop, '43px', 'measured from its own place, not from where it was moved to');
  els.coachHidden = true;
  c.tick(0.5);
  assert.equal(c.el.style.marginTop, '');
});
