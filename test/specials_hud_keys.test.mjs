// The drone HUD's altitude line: the keyboard hint lists the climb and descend keys, touch keeps its own labels.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSpecialsHud } from '../src/specials_hud.js';

function fakeDoc() {
  const els = [];
  const make = (tag) => {
    const el = {
      tag, id: '', className: '', hidden: false, textContent: '', children: [],
      style: { setProperty() {}, opacity: '' },
      classList: { toggle() {} },
      appendChild(c) { this.children.push(c); return c; },
    };
    els.push(el);
    return el;
  };
  const body = make('body'), head = make('head');
  return {
    els, body, head,
    createElement: make,
    defaultView: { innerHeight: 800 },
  };
}

function altText(info) {
  const doc = fakeDoc();
  const hud = createSpecialsHud(doc);
  hud.sync(info);
  const alt = doc.els.find((e) => e.id === 'specAlt');
  return alt.textContent;
}

const flying = (extra = {}) => ({
  altitude: 3.2,
  drone: { phase: 'flying', diving: false, batteryS: 80, signal: 1, ammo: 60, mag: 60, ...extra },
});

test('keyboard: flying drone shows the dive, climb and descend keys', () => {
  const text = altText({ ...flying(), diveKey: 'E', touch: false });
  assert.equal(text, 'ALT 3.2 m   /   FIRE GUN  ·  E DIVE  ·  SPACE UP  ·  C DOWN');
});

test('keyboard: missing diveKey falls back to E', () => {
  const text = altText({ ...flying(), touch: false });
  assert.equal(text, 'ALT 3.2 m   /   FIRE GUN  ·  E DIVE  ·  SPACE UP  ·  C DOWN');
});

test('touch: keeps the touch dive label without the keyboard hints', () => {
  const text = altText({ ...flying(), diveKey: 'TAP', touch: true });
  assert.equal(text, 'ALT 3.2 m   /   FIRE GUN  ·  TAP DIVE');
});

test('diving shows DIVING on both inputs', () => {
  const text = altText({ ...flying({ diving: true }), diveKey: 'E', touch: false });
  assert.equal(text, 'ALT 3.2 m   /   DIVING');
});

test('the drone grenade hint sits next to the dive', () => {
  assert.equal(altText({ ...flying(), diveKey: 'E', touch: false, bombHint: 'G BOMB ×1' }),
    'ALT 3.2 m   /   FIRE GUN  ·  E DIVE  ·  G BOMB ×1  ·  SPACE UP  ·  C DOWN');
  assert.equal(altText({ ...flying(), diveKey: 'TAP', touch: true, bombHint: 'NO BOMB' }),
    'ALT 3.2 m   /   FIRE GUN  ·  TAP DIVE  ·  NO BOMB');
});

test('a sortie names the boost key, counts its cooldown and leaves it out on touch; classic never shows it', () => {
  const d = { phase: 'flying', batteryS: 9, signal: 1, hp: 50, ammo: 15, mag: 15, spread: .6, low: 1, boost: 1 };
  const info = { drone: d, sortie: true, boostKey: 'B', bodyHp: 80 };
  assert.match(altText(info), /B BOOST/);
  assert.match(altText({ ...info, boostS: 2.2, drone: { ...d, boost: .4 } }), /BOOST 3s/);
  assert.match(altText({ ...info, drone: { ...d, boost: 0, boosting: true } }), /BOOSTING/);
  assert.doesNotMatch(altText({ ...info, touch: true }), /BOOST/);
  assert.doesNotMatch(altText({ ...info, sortie: false }), /BOOST/);
  const doc = fakeDoc();
  createSpecialsHud(doc).sync(info);
  const radio = doc.els.find((e) => e.id === 'specRadio');
  assert.match(radio.textContent, /9s.*HULL 50.*BODY 80/);
  assert.equal(radio.className, 'specPlate low1');
});

test('the key line names the recall key, last, and not on touch', () => {
  assert.equal(altText({ ...flying(), diveKey: 'E', touch: false, recallKey: 'RIGHT-CLICK' }),
    'ALT 3.2 m   /   FIRE GUN  ·  E DIVE  ·  SPACE UP  ·  C DOWN  ·  RIGHT-CLICK RECALL');
  assert.doesNotMatch(altText({ ...flying(), diveKey: 'TAP', touch: true, recallKey: '' }), /RECALL/);
});
