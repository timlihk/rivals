// The touch SWAP button: tap = previous slot, press and hold = a row of every carried slot above the button
// (logic: src/slot_hold.js, timing: TOUCH.slotHold in src/config_touch.js). Owned by src/input.js:
//   down(now) / move(x, y) / up(now) -> { action, index }   from the SWAP finger only (the look finger and
//                                                           the stick are never read or taken)
//   frame(now, ctx)    per frame: opens the row when due, closes it when ctx.allowed turns false
//   cancel()           drop the press (touch cancel, controls hidden, new round)
// ctx: { allowed, slots: [{ id, label }], current, anchor: SWAP rect, view: { w, h } }
import { TOUCH } from './config_touch.js';
import { slotHoldStart, slotHoldTick, slotHoldMove, slotHoldEnd, pickerRects, hoverIndex } from './slot_hold.js';

const CSS = `
#slotPick { position: absolute; inset: 0; z-index: 6; pointer-events: none; }
#slotPick.hidden { display: none; }
/* the first-match guide's plate sits above the cluster, where the row opens: out of the way while it is open */
body:has(#slotPick:not(.hidden)) #coachCard { visibility: hidden; }
#slotPick .sp-item { position: absolute; display: flex; align-items: center; justify-content: center; text-align: center;
  border-radius: 50%; border: 2px solid rgba(255,255,255,0.55); background: rgba(8,12,16,0.82); color: #fff;
  font-weight: 700; letter-spacing: 0.04em; line-height: 1.05; padding: 4px; box-sizing: border-box; overflow: hidden; }
#slotPick .sp-item.cur { border-color: var(--you, #62d6ff); }
#slotPick .sp-item.on { background: rgba(98,214,255,0.45); border-color: #fff; transform: scale(1.08); }
`;

export class SlotPicker {
  constructor(root) {
    this.root = root;
    this.s = null;
    this.rects = [];
    this.el = null;
    this.items = [];
  }

  get open() { return !!(this.s && this.s.open && !this.s.done); }

  down(now) { this.s = slotHoldStart(now); this._show(false); }

  move(x, y) {
    if (!this.open) return;
    const i = hoverIndex(this.rects, x, y, TOUCH.slotHold.pad);
    if (i === this.s.hover) return;
    this.s = slotHoldMove(this.s, i);
    this.items.forEach((b, k) => b.classList.toggle('on', k === i));
  }

  up(now) {
    const r = slotHoldEnd(this.s, now);
    this.cancel();
    return r;
  }

  cancel() { this.s = null; this._show(false); }

  frame(now, ctx) {
    if (!this.s) return;
    const was = this.open;
    this.s = slotHoldTick(this.s, now, !!(ctx && ctx.allowed && ctx.slots && ctx.slots.length > 1 && ctx.anchor));
    if (this.open && !was) this._build(ctx);
    else if (!this.open && was) this._show(false);
  }

  _build(ctx) {
    this._mount();
    const a = ctx.anchor, sh = TOUCH.slotHold;
    const size = Math.max(TOUCH.minTarget, Math.round(a.w * sh.itemK));
    this.rects = pickerRects(a, ctx.slots.length, ctx.view, size, TOUCH.gapMin, sh.lift);
    const font = Math.max(TOUCH.fontMin, Math.min(TOUCH.fontMax, Math.round(size * TOUCH.fontK)));
    this.items = ctx.slots.map((slot, i) => {
      const b = document.createElement('div');
      const r = this.rects[i];
      b.className = 'sp-item' + (slot.id === ctx.current ? ' cur' : '');
      b.dataset.slot = slot.id;
      b.textContent = slot.label;
      Object.assign(b.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px', fontSize: font + 'px' });
      return b;
    });
    this.el.replaceChildren(...this.items);
    this._show(true);
  }

  _mount() {
    if (this.el) return;
    const doc = this.root.ownerDocument || document;
    if (!doc.getElementById('slotPickCss')) {
      const st = doc.createElement('style');
      st.id = 'slotPickCss';
      st.textContent = CSS;
      doc.head.appendChild(st);
    }
    this.el = doc.createElement('div');
    this.el.id = 'slotPick';
    this.el.className = 'hidden';
    this.root.appendChild(this.el);
  }

  _show(on) {
    if (!on) { this.rects = []; this.items = []; }
    if (this.el) this.el.classList.toggle('hidden', !on);
  }
}
