// A small fake DOM for driving src/input.js's real touch handlers (touchstart / touchmove / touchend /
// touchcancel on the #touch layer) without a browser. Buttons are hit-tested by their inline rectangles,
// as document.elementFromPoint does for the absolutely placed .tb elements. Used by test/touch_events.test.mjs.
import { Input } from '../src/input.js';
import { MOBILE } from '../src/config_touch.js';

class ClassList {
  constructor() { this.s = new Set(); }
  add(...c) { c.forEach((x) => this.s.add(x)); }
  remove(...c) { c.forEach((x) => this.s.delete(x)); }
  contains(c) { return this.s.has(c); }
  toggle(c, on) { const v = on === undefined ? !this.s.has(c) : !!on; if (v) this.s.add(c); else this.s.delete(c); return v; }
}

function target() {
  const handlers = {};
  return {
    handlers,
    addEventListener(t, f) { (handlers[t] = handlers[t] || []).push(f); },
    removeEventListener(t, f) { handlers[t] = (handlers[t] || []).filter((g) => g !== f); },
    dispatch(t, e) { (handlers[t] || []).slice().forEach((f) => f(e)); },
  };
}

function makeEl(doc, tag) {
  const el = {
    ...target(), tagName: String(tag).toUpperCase(), ownerDocument: doc, children: [], parentNode: null,
    style: { setProperty() {} }, dataset: {}, classList: null, hidden: false, id: '', innerHTML: '',
    _text: '', scrollWidth: 0, clientWidth: 0,
    get textContent() { return this._text; }, set textContent(v) { this._text = String(v); },
    set className(v) { this.classList = new ClassList(); String(v).split(/\s+/).filter(Boolean).forEach((c) => this.classList.add(c)); },
    get className() { return [...this.classList.s].join(' '); },
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
    append(...c) { c.forEach((x) => this.appendChild(x)); },
    setAttribute(k, v) { this[k] = v; },
    getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; },
  };
  el.classList = new ClassList();
  return el;
}

/** A page with the touch layer set up through Input.setupTouch, plus finger helpers. */
export function touchPage({ w = 1180, h = 820, prefs = {} } = {}) {
  const win = target();
  const doc = target();
  Object.assign(win, { innerWidth: w, innerHeight: h, getComputedStyle: () => ({ paddingTop: '0', paddingRight: '0', paddingBottom: '0', paddingLeft: '0' }) });
  const all = [];
  Object.assign(doc, {
    defaultView: win, pointerLockElement: null, hidden: false, fullscreenElement: null,
    documentElement: { style: { setProperty() {} } },
    createElement(tag) { const e = makeEl(doc, tag); all.push(e); return e; },
    getElementById(id) { return all.find((e) => e.id === id) || null; },
    // topmost visible element with data-act under the point, as the browser hit test finds the round buttons
    elementFromPoint(x, y) {
      for (let i = all.length - 1; i >= 0; i--) {
        const e = all[i];
        if (!e.dataset.act || e.classList.contains('hidden')) continue;
        const l = parseFloat(e.style.left), t = parseFloat(e.style.top), ew = parseFloat(e.style.width), eh = parseFloat(e.style.height);
        if (x >= l && x <= l + ew && y >= t && y <= t + eh) return e;
      }
      return null;
    },
  });
  doc.body = makeEl(doc, 'body');
  globalThis.window = win;
  globalThis.document = doc;
  globalThis.screen = { orientation: { angle: 90 } };
  const toasts = [];
  win.__game = { touchControls: { p: { ...MOBILE.prefs, layout: {}, ...prefs } }, hud: { toast: (t) => toasts.push(t) }, paused: false };
  const input = new Input({ requestPointerLock() {} });
  const root = makeEl(doc, 'div');
  root.id = 'touch';
  doc.body.appendChild(root);
  input.setupTouch(root);
  input.setTouchVisible(true);
  let now = 1000;
  input._now = () => now;
  const fingers = new Map();
  const touchObj = (id) => ({ identifier: id, clientX: fingers.get(id).x, clientY: fingers.get(id).y });
  const send = (type, ids) => {
    const changed = ids.map((id) => touchObj(id));
    root.dispatch(type, { type, changedTouches: changed, touches: [...fingers.keys()].map(touchObj), preventDefault() {} });
  };
  const rect = (act) => input.layout.rects[act];
  const centre = (act) => { const r = rect(act); return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; };
  return {
    input, doc, win, root, toasts, rect, centre,
    advance(ms) { now += ms; },
    down(id, x, y) { fingers.set(id, { x, y }); send('touchstart', [id]); },
    move(id, x, y) { const f = fingers.get(id); f.x = x; f.y = y; send('touchmove', [id]); },
    up(id) { send('touchend', [id]); fingers.delete(id); },
    cancel(ids = [...fingers.keys()]) { send('touchcancel', ids); ids.forEach((id) => fingers.delete(id)); },
    press(act, id) { const c = centre(act); this.down(id, c.x, c.y); },
    winEvent(t, e = {}) { win.dispatch(t, { preventDefault() {}, ...e }); },
    docEvent(t, e = {}) { doc.dispatch(t, { preventDefault() {}, ...e }); },
  };
}
