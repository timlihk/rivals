// Layout maths of the on-screen touch controls (src/touch_layout.js, src/touch_look.js): at every supported
// size no two rectangles intersect, every target is at least 44 px, everything stays inside the safe area, FIRE
// is at least 1.5x every other button, the HUD blocks keep clear of the top bar and of the buttons, and the
// look / stick response keeps slow drags precise and fast swipes quick.
import test from 'node:test';
import assert from 'node:assert/strict';
import { touchLayout, touchScale, touchButtonSize, touchLabelFont, fullscreenSafe, rectsOverlap, rectInside, touchSlopTarget } from '../src/touch_layout.js';
import { touchLookGain, touchLookDelta, stickVector, startsStick } from '../src/touch_look.js';
import { TOUCH } from '../src/config_touch.js';

// bar / tbar: where the duel / team top bar is drawn at that size (measured in Chrome by tools/touch-shots.mjs)
const SIZES = [
  { name: 'iPad 1180x820', w: 1180, h: 820, safe: { bottom: 20 }, bar: { x: 227, w: 726, bottom: 74 }, tbar: { x: 385.9, w: 408.3, bottom: 99.1 } },
  { name: 'iPad 1024x768', w: 1024, h: 768, safe: { bottom: 20 }, bar: { x: 149, w: 726, bottom: 74 }, tbar: { x: 307.9, w: 408.3, bottom: 99.1 } },
  { name: 'phone 844x390 notch', w: 844, h: 390, safe: { left: 47, right: 47, bottom: 21 }, bar: { x: 134.5, w: 575.1, bottom: 68 }, tbar: { x: 228.3, w: 387.5, bottom: 87.5 } },
  { name: 'phone 667x375', w: 667, h: 375, safe: {}, bar: { x: 88.4, w: 490.2, bottom: 68 }, tbar: { x: 139.8, w: 387.5, bottom: 87.5 } },
  { name: 'phone 667x375 notch', w: 667, h: 375, safe: { left: 44, right: 44, bottom: 21 }, bar: { x: 88.4, w: 490.2, bottom: 68 }, tbar: { x: 139.8, w: 387.5, bottom: 87.5 } },
  { name: 'phone 568x320', w: 568, h: 320, safe: {}, bar: { x: 66, w: 436, bottom: 68 }, tbar: { x: 90, w: 387.5, bottom: 87.5 } },
];
const ALL = { leanL: true, leanR: true, zoomIn: true, zoomOut: true, breath: true, optic: true };
const PRIMARY = ['fire', 'ads', 'jump', 'crouch', 'reload', 'swap'];
// the four sizes the spec asks for: nothing may be dropped or compacted there
const REQUIRED = ['iPad 1180x820', 'iPad 1024x768', 'phone 844x390 notch', 'phone 667x375'];

const casesFor = (size) => [
  { name: 'duel', opts: { topBar: size.bar } },
  { name: 'team', opts: { team: true, topBar: size.tbar } },
  { name: 'duel + lean', opts: { topBar: size.bar, actions: { leanL: true, leanR: true } } },
  { name: 'team + every optional button', opts: { team: true, topBar: size.tbar, actions: ALL } },
  { name: 'team + every optional button, no top bar measured', opts: { team: true, actions: ALL } },
];

function rectList(layout) {
  const out = Object.entries(layout.rects).map(([id, r]) => [id, r]);
  out.push(['hud.health', layout.hud.health], ['hud.ammo', layout.hud.ammo]);
  return out;
}
const barRect = (bar) => ({ x: bar.x, y: 0, w: bar.w, h: bar.bottom });

test('no two rectangles intersect at any tested size', () => {
  for (const size of SIZES) {
    for (const c of casesFor(size)) {
      const lay = touchLayout(size, c.opts);
      const list = rectList(lay);
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          assert.equal(rectsOverlap(list[i][1], list[j][1]), false, size.name + ' / ' + c.name + ': ' + list[i][0] + ' overlaps ' + list[j][0]);
        }
      }
      // the floating stick never starts on a button
      for (const [id, r] of Object.entries(lay.rects)) {
        assert.equal(rectsOverlap(r, lay.stick), false, size.name + ' / ' + c.name + ': the stick zone covers ' + id);
      }
    }
  }
});

test('every touch target is at least 44 px', () => {
  for (const size of SIZES) {
    for (const c of casesFor(size)) {
      const lay = touchLayout(size, c.opts);
      for (const [id, r] of Object.entries(lay.rects)) {
        assert.ok(r.w >= TOUCH.minTarget && r.h >= TOUCH.minTarget, size.name + ' / ' + c.name + ': ' + id + ' is ' + r.w + 'x' + r.h);
      }
    }
  }
});

test('everything stays inside the safe area', () => {
  for (const size of SIZES) {
    for (const c of casesFor(size)) {
      const lay = touchLayout(size, c.opts);
      for (const [id, r] of rectList(lay)) {
        assert.ok(rectInside(r, lay.bounds), size.name + ' / ' + c.name + ': ' + id + ' leaves the safe area ' + JSON.stringify(r));
      }
      // and inside the screen itself
      const screen = { x: 0, y: 0, w: size.w, h: size.h };
      for (const [id, r] of rectList(lay)) assert.ok(rectInside(r, screen), size.name + ': ' + id + ' leaves the screen');
    }
  }
});

test('a notch inset pushes the controls inward', () => {
  const plain = touchLayout({ w: 844, h: 390 }, { team: true });
  const notch = touchLayout({ w: 844, h: 390, safe: { left: 47, right: 47, bottom: 21 } }, { team: true });
  assert.ok(notch.rects.fire.x + notch.rects.fire.w <= 844 - 47);
  assert.ok(notch.rects.fire.y + notch.rects.fire.h <= 390 - 21);
  assert.ok(notch.rects.pause.x < plain.rects.pause.x, 'the notch inset moves the top row away from the edge');
  assert.ok(notch.hud.health.y < plain.hud.health.y, 'the home indicator moves the bottom row up');
});

test('FIRE is at least 1.5x every other button and AIM is the next largest', () => {
  for (const size of SIZES) {
    for (const c of casesFor(size)) {
      const lay = touchLayout(size, c.opts);
      const fire = lay.rects.fire;
      const others = Object.entries(lay.rects).filter(([id]) => id !== 'fire');
      for (const [id, r] of others) {
        const d = Math.min(r.w, r.h); // a round button's diameter; SCORE is a rounded rectangle
        assert.ok(fire.w >= TOUCH.fireRatio * d - 1e-9, size.name + ' / ' + c.name + ': FIRE ' + fire.w + ' is not ' + TOUCH.fireRatio + 'x ' + id + ' ' + d);
      }
      // AIM is the largest of the rest
      const aim = lay.rects.ads.w;
      for (const [id, r] of others) {
        if (id === 'ads') continue;
        assert.ok(r.w <= aim, size.name + ' / ' + c.name + ': ' + id + ' (' + r.w + ') is bigger than AIM (' + aim + ')');
      }
    }
  }
});

test('primary actions sit in the right-hand thumb area', () => {
  for (const size of SIZES) {
    for (const c of casesFor(size)) {
      const lay = touchLayout(size, c.opts);
      for (const id of PRIMARY) {
        const r = lay.rects[id];
        assert.ok(r.x + r.w / 2 > size.w * 0.5, size.name + ': ' + id + ' is not in the right half');
        assert.ok(r.y + r.h / 2 > size.h * 0.4, size.name + ': ' + id + ' is too high for a thumb');
      }
      const fire = lay.rects.fire;
      assert.ok(fire.x + fire.w >= size.w - 120 && fire.y + fire.h >= size.h - 140, size.name + ': fire is not in the bottom-right corner');
    }
  }
});

test('buttons scale with the shorter screen side and never below a finger', () => {
  assert.equal(touchScale(1024, 768), 1);
  assert.ok(touchScale(1180, 820) > 1);
  assert.ok(touchScale(667, 375) < 1);
  assert.ok(touchScale(3000, 2000) === TOUCH.kMax && touchScale(100, 100) === TOUCH.kMin);
  assert.ok(touchButtonSize('fire', touchScale(1180, 820)).w > touchButtonSize('fire', touchScale(667, 375)).w);
  for (const id of ['fire', 'ads', 'jump', 'crouch', 'reload', 'nade', 'swap', 'pause', 'score', 'leanL', 'zoomIn']) {
    const d = touchButtonSize(id, TOUCH.kMin);
    assert.ok(d.w >= TOUCH.minTarget && d.h >= TOUCH.minTarget, id + ' is below the minimum at the smallest scale');
  }
  // the FIRE / AIM ratio holds at both ends of the scale, where the clamps bite
  for (const k of [TOUCH.kMin, 0.75, 1, 1.068, TOUCH.kMax]) {
    assert.ok(touchButtonSize('fire', k).w >= TOUCH.fireRatio * touchButtonSize('ads', k).w, 'FIRE / AIM at k=' + k);
  }
});

test('the layout is deterministic and enabling aim extras never moves a core button', () => {
  for (const size of SIZES) {
    const a = touchLayout(size, { team: true, topBar: size.tbar });
    const b = touchLayout(size, { team: true, topBar: size.tbar });
    assert.deepEqual(a, b);
    const c = touchLayout(size, { team: true, topBar: size.tbar, actions: { zoomIn: true, zoomOut: true, breath: true, optic: true } });
    for (const id of Object.keys(a.rects)) assert.deepEqual(c.rects[id], a.rects[id], size.name + ': ' + id + ' moved');
  }
});

test('label size follows the button and stays readable', () => {
  assert.equal(touchLabelFont(104, 'FIRE'), TOUCH.fontMax);
  assert.equal(touchLabelFont(44, 'RELOAD'), TOUCH.fontMin);
  assert.ok(touchLabelFont(44, '+') > touchLabelFont(44, 'RELOAD'));
  for (const s of [44, 52, 66, 84, 120]) assert.ok(touchLabelFont(s, 'CROUCH') >= TOUCH.fontMin);
});

test('the ammo block clears the top bar, the top row and the button cluster', () => {
  for (const size of SIZES) {
    for (const c of casesFor(size)) {
      const lay = touchLayout(size, c.opts);
      const ammo = lay.hud.ammo, bar = c.opts.topBar;
      const top = Math.max(lay.rects.pause.y + lay.rects.pause.h, lay.rects.score ? lay.rects.score.y + lay.rects.score.h : 0);
      assert.ok(ammo.y >= top + lay.gap - 1e-9, size.name + ' / ' + c.name + ': the ammo block runs into the pause / SCORE row');
      if (bar) assert.equal(rectsOverlap(ammo, barRect(bar)), false, size.name + ' / ' + c.name + ': the ammo block runs into the top bar');
      // the context slot is not part of the column: on a phone it sits left of the aim-only row, away from the
      // ammo block (the no-overlap test covers it)
      const cluster = Object.entries(lay.rects).filter(([id]) => id !== 'pause' && id !== 'score' && id !== 'context').map(([, r]) => r);
      const clusterTop = Math.min(...cluster.map((r) => r.y));
      // a compact block (no weapon name) is the last resort on a very short screen: it may sit closer than a gap
      const need = ammo.compact ? 0 : lay.gap;
      assert.ok(ammo.y + ammo.h <= clusterTop - need + 1e-9, size.name + ' / ' + c.name + ': the ammo block runs into the buttons');
      // the block is big enough for the glyph boxes of the lines it holds
      const lines = ammo.compact ? lay.fonts.ammo : lay.fonts.name + lay.fonts.ammo;
      assert.ok(ammo.h >= lines * TOUCH.hud.emBox - 1e-9, size.name + ' / ' + c.name + ': the ammo text does not fit its block');
    }
  }
});

test('the four required sizes keep the weapon name line', () => {
  for (const size of SIZES) {
    for (const c of casesFor(size)) {
      const lay = touchLayout(size, c.opts);
      if (REQUIRED.includes(size.name)) assert.equal(lay.hud.ammo.compact, undefined, size.name + ' / ' + c.name + ' dropped the weapon name');
    }
  }
  // the one case that does not fit: a 320 px tall phone with every optional button on
  const tiny = SIZES[SIZES.length - 1];
  const lay = touchLayout(tiny, { team: true, topBar: tiny.tbar, actions: ALL });
  assert.equal(lay.hud.ammo.compact, true);
  assert.equal(lay.hud.ammo.h, Math.round(lay.fonts.ammo * TOUCH.hud.ammoLine));
  assert.ok(lay.hud.ammo.w <= TOUCH.hud.ammoCompactW[1]);
});

test('a line height never drops below the glyph box of its text', () => {
  const H = TOUCH.hud;
  assert.ok(H.nameLine >= H.emBox, 'the weapon name line would spill out of its line');
  assert.ok(H.ammoLine >= H.emBox, 'the ammo count line would spill out of its line');
  assert.ok(H.healthLine >= H.emBox, 'the health number would spill out of its line');
});

test('look: a slow drag is 1:1 and linear, a fast swipe turns further', () => {
  const L = TOUCH.look;
  assert.equal(touchLookGain(0), 1);
  assert.equal(touchLookGain(L.slowSpeed), 1);
  assert.equal(touchLookGain(L.fastSpeed), 1 + L.accel);
  assert.ok(Math.abs(touchLookGain(1e9) - (1 + L.accel)) < 1e-9);
  assert.equal(touchLookGain(NaN), 1);
  let prev = 0;
  for (let v = 0; v <= 3; v += 0.05) { const g = touchLookGain(v); assert.ok(g >= prev - 1e-9); prev = g; }
  // a 1 px sample at any steady speed is never swallowed and never jumps
  for (const v of [0, 0.1, 0.5, 1, 2]) {
    const d = touchLookDelta(1, 0, v);
    assert.ok(d.x >= L.gain - 1e-9, 'a 1 px drag must move the view');
    assert.ok(d.x <= L.gain * (1 + L.accel) + 1e-9);
    assert.equal(d.y, 0);
  }
  // proportional: twice the finger travel is twice the view travel at the same speed
  const a = touchLookDelta(2, -3, 0.2), b = touchLookDelta(4, -6, 0.2);
  assert.ok(Math.abs(b.x - 2 * a.x) < 1e-9 && Math.abs(b.y - 2 * a.y) < 1e-9);
  // a lost touch that jumps is capped
  assert.ok(touchLookDelta(5000, 0, 2).x <= L.maxStep * L.gain * (1 + L.accel) + 1e-9);
  // no dead zone: the smallest drag a finger can make still moves the view
  assert.equal(L.deadZone, 0);
  assert.ok(touchLookDelta(0.5, 0, 0.05).x > 0);
});

test('a touch on the view starts the stick only on the left, everywhere else it looks', () => {
  const zone = 496;
  assert.equal(startsStick(0, zone, false), true);
  assert.equal(startsStick(zone - 1, zone, false), true);
  assert.equal(startsStick(zone, zone, false), false, 'the right-hand side must turn the view');
  assert.equal(startsStick(700, zone, false), false);
  assert.equal(startsStick(1180, zone, false), false);
  assert.equal(startsStick(100, zone, true), false, 'a second thumb never steals the stick');
  assert.equal(startsStick(0, 0, false), false, 'no zone: every touch looks');
});

test('stick: radial dead zone, full deflection is 1, direction kept', () => {
  const R = TOUCH.stick.radius, dead = TOUCH.stick.dead;
  assert.deepEqual(stickVector(0, 0, R), { x: 0, y: 0, kx: 0, ky: 0 });
  const tiny = stickVector(R * dead * 0.9, 0, R);
  assert.equal(tiny.x, 0);
  assert.ok(tiny.kx > 0, 'the knob still follows the thumb inside the dead zone');
  const full = stickVector(0, -R * 3, R);
  assert.ok(Math.abs(full.y - 1) < 1e-9 && Math.abs(full.x) < 1e-9);
  assert.ok(Math.abs(full.ky + R) < 1e-9);
  const half = stickVector(R * 0.5, 0, R);
  assert.ok(Math.abs(half.x - (0.5 - dead) / (1 - dead)) < 1e-9);
  assert.ok(half.y === 0);
  // sprint threshold (moveY > 0.93) is reachable
  assert.ok(stickVector(0, -R * 0.97, R).y > 0.93);
});

// The zoom-dependent look scale lives in player.js (sensitivityScale of src/aim_optics.js applied to every
// look input, mouse and touch), so the touch side must not add a second factor: a drag of n px always
// produces the same look movement whatever the field of view is. tools/touch-look.mjs measures the real
// crosshair travel per pixel of drag at the hip and while aiming.

test('AIM keeps a clear strip away from FIRE on tablets, so a thumb aimed at FIRE does not land on AIM', () => {
  for (const [w, h] of [[1180, 820], [1024, 768], [1366, 1024], [1280, 800], [2000, 1200]]) {
    const lay = touchLayout({ w, h });
    const fire = lay.rects.fire, aim = lay.rects.ads;
    const clear = fire.x - (aim.x + aim.w);
    assert.ok(clear >= 34, w + 'x' + h + ': only ' + clear + ' px between AIM and FIRE');
    assert.ok(clear >= 0.28 * fire.w, w + 'x' + h + ': the strip is under 0.28 of FIRE');
  }
  for (const [w, h] of [[844, 390], [667, 375], [568, 320]]) {
    const lay = touchLayout({ w, h });
    assert.ok(lay.rects.fire.x - (lay.rects.ads.x + lay.rects.ads.w) >= lay.gap, w + 'x' + h + ': AIM touches FIRE');
  }
});

// --- the in-match FULL SCREEN button (src/fullscreen_ui.js) and the exit-"X" inset ---

const PADFS_SIZES = [
  { name: 'iPad mini landscape', w: 1133, h: 744, safe: { bottom: 20 } },
  { name: 'iPad 11" landscape', w: 1194, h: 834, safe: { bottom: 20 } },
  { name: 'iPad mini portrait', w: 744, h: 1133, safe: { bottom: 20 } },
  { name: 'iPad 11" portrait', w: 834, h: 1194, safe: { bottom: 20 } },
];

test('fullscreenSafe reserves the top-left corner for the exit "X"', () => {
  assert.deepEqual(fullscreenSafe({}), { top: TOUCH.fsXInset, left: TOUCH.fsXInset, right: 0, bottom: 0 });
  assert.deepEqual(fullscreenSafe({ top: 0, left: 20, right: 10, bottom: 5 }), { top: TOUCH.fsXInset, left: TOUCH.fsXInset, right: 10, bottom: 5 });
  assert.deepEqual(fullscreenSafe({ top: 50, left: 50 }), { top: 50, left: 50, right: 0, bottom: 0 });
});

test('the in-match FULL SCREEN button clears every control, HUD block and the stick at the iPad sizes', () => {
  for (const size of PADFS_SIZES) {
    for (const c of [
      { name: 'duel', opts: {} },
      { name: 'team', opts: { team: true } },
      { name: 'team + every optional button', opts: { team: true, actions: ALL } },
    ]) {
      const lay = touchLayout(size, c.opts);
      const fs = lay.rects.fullscreen;
      assert.ok(fs, size.name + ' / ' + c.name + ': no in-match FULL SCREEN button');
      assert.ok(fs.w >= TOUCH.minTarget && fs.h >= TOUCH.minTarget, size.name + ' / ' + c.name + ': under a finger ' + JSON.stringify(fs));
      assert.ok(rectInside(fs, lay.bounds), size.name + ' / ' + c.name + ': leaves the safe area');
      for (const id of ['pause', 'score', 'fire', 'ads', 'jump', 'crouch', 'reload', 'nade', 'swap', 'extraFire']) {
        const r = lay.rects[id];
        if (r) assert.equal(rectsOverlap(fs, r), false, size.name + ' / ' + c.name + ': FULL SCREEN over ' + id);
      }
      assert.equal(rectsOverlap(fs, lay.hud.ammo), false, size.name + ' / ' + c.name + ': over the ammo block');
      assert.equal(rectsOverlap(fs, lay.hud.health), false, size.name + ' / ' + c.name + ': over the health block');
      assert.equal(rectsOverlap(fs, lay.hud.minimap), false, size.name + ' / ' + c.name + ': over the minimap');
      assert.equal(rectsOverlap(fs, lay.stick), false, size.name + ' / ' + c.name + ': over the stick zone');
    }
  }
});

test('no in-match FULL SCREEN button on a phone (it would fight the thumb controls)', () => {
  assert.equal(touchLayout({ w: 667, h: 375 }, {}).rects.fullscreen, undefined);
  assert.equal(touchLayout({ w: 844, h: 390 }, {}).rects.fullscreen, undefined);
});

// --- the context action slot (src/context_slot.js) ---

test('the context slot exists at every size, clear of every control, HUD block, the minimap, the stick and the top bar', () => {
  for (const size of [...SIZES, ...PADFS_SIZES]) {
    for (const c of casesFor(size)) {
      const lay = touchLayout(size, c.opts);
      const r = lay.rects.context, where = size.name + ' / ' + c.name;
      assert.ok(r, where + ': no context slot');
      assert.ok(r.w >= TOUCH.minTarget && r.h >= TOUCH.minTarget, where + ': under a finger');
      assert.ok(r.w <= lay.rects.ads.w, where + ': bigger than AIM');
      assert.ok(rectInside(r, lay.bounds), where + ': leaves the safe area');
      for (const [id, o] of Object.entries(lay.rects)) if (id !== 'context') assert.equal(rectsOverlap(r, o), false, where + ': over ' + id);
      for (const id of ['health', 'ammo', 'minimap']) assert.equal(rectsOverlap(r, lay.hud[id]), false, where + ': over the ' + id + ' block');
      assert.equal(rectsOverlap(r, lay.stick), false, where + ': inside the stick zone');
      if (c.opts.topBar) assert.equal(rectsOverlap(r, barRect(c.opts.topBar)), false, where + ': over the top bar');
    }
  }
});

test('on a tablet the context slot sits at the right edge right above the cluster, in reach of the right thumb', () => {
  for (const size of [SIZES[0], SIZES[1], ...PADFS_SIZES.slice(0, 2)]) {
    const lay = touchLayout(size, { team: true, topBar: size.tbar });
    const r = lay.rects.context, R = lay.bounds.x + lay.bounds.w;
    assert.equal(r.x + r.w, R, size.name + ': not at the right edge');
    // above the reserved aim-only row, which is above JUMP
    const aimRowTop = lay.rects.jump.y - lay.gap - touchButtonSize('optional', lay.k).h;
    assert.equal(r.y + r.h, aimRowTop - lay.gap, size.name + ': not right above the aim-only row');
    assert.ok(r.y + r.h / 2 > size.h * 0.4, size.name + ': too high for a thumb');
  }
});

test('the context slot never moves when the aim-only buttons, lean, SCORE or the top bar change', () => {
  for (const size of [...SIZES, ...PADFS_SIZES]) {
    const ref = touchLayout(size, { topBar: size.bar }).rects.context;
    for (const c of casesFor(size)) assert.deepEqual(touchLayout(size, c.opts).rects.context, ref, size.name + ' / ' + c.name);
  }
});

test('a left-handed layout mirrors the context slot with the rest', () => {
  const size = SIZES[0];
  const plain = touchLayout(size, {});
  const mir = touchLayout(size, { profile: { mirror: true, layout: {}, extra: 'off' } });
  const b = plain.bounds;
  assert.equal(mir.rects.context.x, b.x * 2 + b.w - plain.rects.context.x - plain.rects.context.w);
});

test('the kill-streak REWARD button and the context slot never overlap, at every size, with or without the other aim-only buttons', () => {
  for (const size of SIZES) {
    for (const actions of [{ streak: true }, { ...ALL, streak: true }]) {
      const lay = touchLayout(size, { team: true, topBar: size.tbar, actions });
      assert.ok(lay.rects.streak && lay.rects.context, size.name + ': both placed');
      assert.equal(rectsOverlap(lay.rects.streak, lay.rects.context), false, size.name + ': REWARD under the context slot');
    }
  }
});

// ---- a touch beside a button (TOUCH.slop)
test('a thumb in the bottom corner beside FIRE still fires, at every size', () => {
  for (const size of SIZES) {
    const lay = touchLayout(size, { actions: ALL, team: true });
    const f = lay.rects.fire, ids = Object.keys(lay.rects);
    // the corner of FIRE's box nearest the screen corner is outside the round button
    const cx = f.x + f.w - 2, cy = f.y + f.h - 2;
    assert.ok(Math.hypot(cx - (f.x + f.w / 2), cy - (f.y + f.h / 2)) > f.w / 2, size.name + ': the probe is off the button');
    assert.equal(touchSlopTarget(cx, cy, lay.rects, ids), 'fire', size.name);
  }
});

test('slop never reaches the middle of the view, a neighbour, pause, SCORE or the context slot', () => {
  for (const size of SIZES) {
    const lay = touchLayout(size, { actions: ALL, team: true });
    const ids = Object.keys(lay.rects);
    assert.equal(touchSlopTarget(size.w / 2, size.h / 2, lay.rects, ids), null, size.name + ': the crosshair');
    for (const id of ['pause', 'score', 'context']) {
      const r = lay.rects[id];
      const hit = touchSlopTarget(r.x - 2, r.y + r.h / 2, lay.rects, [id]);
      assert.equal(hit, null, size.name + ': ' + id + ' takes no slop');
    }
    // a touch just off a button's rim towards its neighbour belongs to the nearer one
    const a = lay.rects.ads, f = lay.rects.fire;
    assert.equal(touchSlopTarget(a.x + a.w + 2, a.y + a.h / 2, lay.rects, ids), 'ads', size.name + ': beside AIM');
    assert.equal(touchSlopTarget(f.x - 2, f.y + f.h / 2, lay.rects, ids), 'fire', size.name + ': beside FIRE');
    // FIRE's slop stops short of AIM's rim at the iPad sizes (the extra gap is there for that)
    if (Math.min(size.w, size.h) >= 768) assert.ok(a.x + a.w + TOUCH.slop.other < f.x - TOUCH.slop.fire + 12, size.name + ': a dead strip is left between AIM and FIRE');
  }
});

test('a button that is not on screen takes no slop', () => {
  const lay = touchLayout(SIZES[0], { actions: ALL });
  const z = lay.rects.zoomIn;
  assert.equal(touchSlopTarget(z.x - 2, z.y + z.h / 2, lay.rects, ['fire', 'ads', 'jump']), null);
});
