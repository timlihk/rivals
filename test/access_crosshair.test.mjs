// Unit tests for crosshair customisation (src/access_crosshair.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { CROSSHAIR, CROSSHAIR_SHAPES, CROSSHAIR_COLORS } from '../src/config_access.js';
import {
  cleanCrosshairShape, cleanCrosshairSize, cleanCrosshairColor,
  crosshairColorHex, crosshairSizePercent, crosshairMetrics,
  applyCrosshairStyle, updateCrosshairGap,
} from '../src/access_crosshair.js';

test('crosshair validators clamp sizes and reject invalid / prototype values', () => {
  for (const s of CROSSHAIR_SHAPES) assert.equal(cleanCrosshairShape(s), s);
  assert.equal(cleanCrosshairShape('triangle'), 'cross');
  assert.equal(cleanCrosshairShape('toString'), 'cross');

  assert.equal(cleanCrosshairSize(0.1), CROSSHAIR.sizeMin);
  assert.equal(cleanCrosshairSize(5.0), CROSSHAIR.sizeMax);
  assert.equal(cleanCrosshairSize(1.24), 1.2);
  assert.equal(cleanCrosshairSize('bad'), CROSSHAIR.sizeDef);
  assert.equal(crosshairSizePercent(1.5), '150%');

  for (const c of Object.keys(CROSSHAIR_COLORS)) {
    assert.equal(cleanCrosshairColor(c), c);
    assert.equal(crosshairColorHex(c), CROSSHAIR_COLORS[c]);
  }
  assert.equal(cleanCrosshairColor('constructor'), 'white');
  assert.equal(crosshairColorHex('bogus'), CROSSHAIR_COLORS.white);
});

test('crosshairMetrics computes shape flags, bar positions and ring diameter', () => {
  const def = crosshairMetrics({}, 6);
  assert.equal(def.shape, 'cross');
  assert.equal(def.showBars, true);
  assert.equal(def.showRing, false);
  assert.equal(def.armLen, 9);
  assert.equal(def.up, -15);
  assert.equal(def.dn, 6);

  const dot = crosshairMetrics({ crosshairShape: 'dot', crosshairSize: 1.5, crosshairColor: 'green', crosshairOutline: true }, 6);
  assert.equal(dot.showBars, false);
  assert.equal(dot.showRing, false);
  assert.equal(dot.dotSize, Math.round(CROSSHAIR.dotOnlySize * 1.5));
  assert.equal(dot.color, CROSSHAIR_COLORS.green);
  assert.equal(dot.outline, true);

  const cc = crosshairMetrics({ crosshairShape: 'crossCircle', crosshairSize: 2.0 }, 12);
  assert.equal(cc.showBars, true);
  assert.equal(cc.showRing, true);
  assert.equal(cc.armLen, 18);
  assert.equal(cc.up, -30);
  assert.ok(cc.ringDiameter >= 28);
});

test('applyCrosshairStyle and updateCrosshairGap update DOM properties and dynamic ring', () => {
  const props = new Map();
  const classes = new Set();
  const children = [0, 1, 2, 3, 4].map(() => ({ style: {} }));
  let ringEl = null;
  const ch = {
    children,
    style: { setProperty: (k, v) => props.set(k, v) },
    classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) },
    ownerDocument: {
      createElement() { return { className: '', style: {} }; },
    },
    querySelector(sel) { return sel === '.ring' ? ringEl : null; },
    appendChild(node) { ringEl = node; },
  };
  const s = { crosshairShape: 'crossCircle', crosshairSize: 1.5, crosshairColor: 'cyan', crosshairOutline: true };
  applyCrosshairStyle(ch, s, 8);
  assert.equal(props.get('--ch-color'), CROSSHAIR_COLORS.cyan);
  assert.equal(classes.has('ch-outline'), true);
  assert.equal(classes.has('ch-cross-circle'), true);
  assert.ok(ringEl, 'ring element created lazily');
  assert.equal(children[0].style.top, (-8 - 14) + 'px');
  assert.equal(children[1].style.top, '8px');
  const prevW = ringEl.style.width;
  updateCrosshairGap(ch, 20, s);
  assert.notEqual(ringEl.style.width, prevW, 'circle ring expands with spread gap');
});
