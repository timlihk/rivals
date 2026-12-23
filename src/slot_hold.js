// The touch SWAP button's tap / hold logic (src/touch_slot_picker.js wires it to the DOM). Pure: no DOM.
//   tap (released before TOUCH.slotHold.ms)  -> { action: 'tap' }: switch to the previously used slot
//   hold (picker open), release over an item -> { action: 'pick', index }
//   hold, release elsewhere / picker refused -> { action: 'none' }
// The picker opens on the first frame after ms while the game allows it (alive, live, not paused, no
// grenade in hand); a frame where it is not allowed closes an open picker (death, pause, round end).
import { TOUCH } from './config_touch.js';

// a new press at time now (ms)
export const slotHoldStart = (now) => ({ t0: now, open: false, hover: null, done: false });

// per frame: open when due and allowed; close (and spend the press) when no longer allowed
export function slotHoldTick(s, now, allowed, ms = TOUCH.slotHold.ms) {
  if (!s || s.done) return s;
  if (!allowed) return s.open || now - s.t0 >= ms ? { ...s, open: false, hover: null, done: true } : s;
  if (!s.open && now - s.t0 >= ms) return { ...s, open: true };
  return s;
}

// the finger moved: which item is under it (only while open)
export const slotHoldMove = (s, index) => (s && s.open && !s.done ? { ...s, hover: index } : s);

// the finger lifted at time now
export function slotHoldEnd(s, now, ms = TOUCH.slotHold.ms) {
  if (!s || s.done) return { action: 'none' };
  if (s.open) return Number.isInteger(s.hover) ? { action: 'pick', index: s.hover } : { action: 'none' };
  return now - s.t0 < ms ? { action: 'tap' } : { action: 'none' };
}

// rects of n items in a row above anchor (the SWAP button rect), centred on it and kept inside the view
// view: { w, h }, size: item diameter, gap, lift -> [{ x, y, w, h }]
export function pickerRects(anchor, n, view, size, gap, lift, edge = TOUCH.edge) {
  if (!anchor || !(n > 0)) return [];
  const total = n * size + (n - 1) * gap;
  const cx = anchor.x + anchor.w / 2;
  const x0 = Math.max(edge, Math.min(view.w - edge - total, cx - total / 2));
  let y = anchor.y - lift - size;
  if (y < edge) y = Math.min(view.h - edge - size, anchor.y + anchor.h + lift); // no room above: below
  return Array.from({ length: n }, (_, i) => ({ x: x0 + i * (size + gap), y, w: size, h: size }));
}

// index of the item under (x, y), each grown by pad on every side; null when none
export function hoverIndex(rects, x, y, pad = 0) {
  if (!Array.isArray(rects) || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad) return i;
  }
  return null;
}

// the slot a tap switches to: back to the current one while a switch is still under way (a second quick
// tap cancels it), otherwise the previously used one
export const quickSlot = (current, pending, last) => (pending ? current : last);
