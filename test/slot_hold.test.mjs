// The touch SWAP tap / hold (src/slot_hold.js): tap vs hold timing, picking, cancel paths (death, pause,
// round end, release elsewhere), the row placement and the quick-switch target.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TOUCH } from '../src/config_touch.js';
import { slotHoldStart, slotHoldTick, slotHoldMove, slotHoldEnd, pickerRects, hoverIndex, quickSlot } from '../src/slot_hold.js';

const MS = TOUCH.slotHold.ms;

test('the hold time is about 350 ms and lives in the touch config', () => {
  assert.equal(MS, 350);
});

test('a short press is a tap', () => {
  let s = slotHoldStart(1000);
  s = slotHoldTick(s, 1000 + MS - 1, true);
  assert.equal(s.open, false);
  assert.deepEqual(slotHoldEnd(s, 1000 + MS - 1), { action: 'tap' });
});

test('held past the time the row opens; release over an item picks it', () => {
  let s = slotHoldStart(0);
  s = slotHoldTick(s, MS, true);
  assert.equal(s.open, true);
  s = slotHoldMove(s, 2);
  assert.deepEqual(slotHoldEnd(s, MS + 400), { action: 'pick', index: 2 });
});

test('release away from every item cancels', () => {
  let s = slotHoldTick(slotHoldStart(0), MS + 5, true);
  s = slotHoldMove(s, 1);
  s = slotHoldMove(s, null);
  assert.deepEqual(slotHoldEnd(s, MS + 100), { action: 'none' });
});

test('a hold that could not open (not allowed) does nothing on release, and is not a tap', () => {
  let s = slotHoldTick(slotHoldStart(0), MS + 10, false);
  assert.equal(s.open, false);
  assert.deepEqual(slotHoldEnd(s, MS + 20), { action: 'none' });
});

test('death / pause / round end close an open row; the release then does nothing', () => {
  let s = slotHoldTick(slotHoldStart(0), MS, true);
  s = slotHoldMove(s, 0);
  s = slotHoldTick(s, MS + 50, false);
  assert.equal(s.open, false);
  assert.equal(s.done, true);
  assert.equal(slotHoldTick(s, MS + 90, true).open, false, 'it does not reopen for the same press');
  assert.deepEqual(slotHoldEnd(s, MS + 100), { action: 'none' });
});

test('a not-allowed frame during a short press does not spend a tap', () => {
  let s = slotHoldTick(slotHoldStart(0), 100, false);
  assert.deepEqual(slotHoldEnd(s, 150), { action: 'tap' });
});

test('moves before the row opens are ignored; no state is fine', () => {
  const s = slotHoldMove(slotHoldStart(0), 1);
  assert.equal(s.hover, null);
  assert.deepEqual(slotHoldEnd(null, 0), { action: 'none' });
  assert.equal(slotHoldTick(null, 0, true), null);
});

test('row: above SWAP, centred, inside the view, items not overlapping', () => {
  const anchor = { x: 900, y: 650, w: 60, h: 60 };
  const r = pickerRects(anchor, 3, { w: 1280, h: 800 }, 69, 8, 14);
  assert.equal(r.length, 3);
  for (const it of r) assert.equal(it.y + it.h, anchor.y - 14);
  const mid = (r[0].x + r[2].x + r[2].w) / 2;
  assert.ok(Math.abs(mid - (anchor.x + anchor.w / 2)) < 0.01);
  assert.ok(r[1].x >= r[0].x + r[0].w + 8 - 1e-9);
});

test('row near the right edge on a phone is pushed back inside', () => {
  const r = pickerRects({ x: 520, y: 260, w: 46, h: 46 }, 3, { w: 568, h: 320 }, 53, 8, 14);
  assert.ok(r[2].x + r[2].w <= 568 - TOUCH.edge + 1e-9);
  assert.ok(r[0].x >= TOUCH.edge);
  assert.ok(r[0].y >= TOUCH.edge);
  assert.ok(r[0].w >= TOUCH.minTarget);
});

test('row with no room above goes below', () => {
  const r = pickerRects({ x: 100, y: 10, w: 50, h: 50 }, 2, { w: 400, h: 300 }, 50, 8, 14);
  assert.equal(r[0].y, 10 + 50 + 14);
});

test('hover: inside an item or its padding, else null', () => {
  const rects = [{ x: 0, y: 0, w: 50, h: 50 }, { x: 60, y: 0, w: 50, h: 50 }];
  assert.equal(hoverIndex(rects, 25, 25), 0);
  assert.equal(hoverIndex(rects, 112, 25, 4), 1);
  assert.equal(hoverIndex(rects, 200, 25, 4), null);
  assert.equal(hoverIndex(rects, NaN, 0), null);
});

test('quick switch: previous slot; a second tap during the switch goes back', () => {
  assert.equal(quickSlot('ar', null, 'revolver'), 'revolver');
  assert.equal(quickSlot('ar', 'revolver', 'knife'), 'ar');
});
