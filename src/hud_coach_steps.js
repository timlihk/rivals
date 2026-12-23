// Pure logic for the first-run HUD controls coach: step definitions, advance rules, timeout,
// persistence flag, online-match eligibility, and collision-aware anchor placement.
// No DOM or THREE dependencies so everything is unit-tested in Node (test/hud_coach.test.mjs).
import { coachDesktopHint } from './keybind_hints.js';

export const COACH_CONFIG = Object.freeze({
  stepTimeoutSec: 12,
  readySec: 3.0,
  graceSec: 20,
  lookRad: 0.22,
  moveDist: 1.2,
  adsMin: 0.35,
  sprintSec: 0.45,
  maxWords: 6,
  settingsKey: 'rivals.settings',
  doneFlag: 'coachDone',
  crosshairPad: 50,
  obstaclePad: 6,
  cardGap: 12,
  edgePad: 8,
  skipW: 84,
  skipH: 44,
  skipPad: 12,
  ringPad: 5,
});

// Ordered steps taught during the first 60 seconds. Every prompt is at most 6 English words (Chinese in src/text_help.js).
export const COACH_STEPS = Object.freeze([
  Object.freeze({ id: 'look', touch: 'Drag right side to look', touchMirror: 'Drag left side to look', desktop: 'Move mouse to look around', touchAnchor: 'look', desktopAnchor: 'topCenter' }),
  Object.freeze({ id: 'move', touch: 'Drag left side to move', touchMirror: 'Drag right side to move', desktop: 'Use WASD to move', touchAnchor: 'stick', desktopAnchor: 'bottomLeft' }),
  Object.freeze({ id: 'fire', touch: 'Hold FIRE to shoot', desktop: 'Left click to fire', touchAnchor: 'fire', desktopAnchor: 'bottomRight' }),
  Object.freeze({ id: 'aim', touch: 'Tap AIM for sights', desktop: 'Right click or F to aim', touchAnchor: 'ads', desktopAnchor: 'bottomRight' }),
  Object.freeze({ id: 'reload', touch: 'Tap RELOAD to refill', desktop: 'Press R to reload', touchAnchor: 'reload', desktopAnchor: 'bottomRight' }),
  Object.freeze({ id: 'sprint', touch: 'Full stick sprints, CROUCH slides', desktop: 'Shift to sprint, C slides', touchAnchor: 'crouch', desktopAnchor: 'bottomLeft' }),
  Object.freeze({ id: 'crouch', touch: 'Tap CROUCH to duck', desktop: 'Hold C to crouch', touchAnchor: 'crouch', desktopAnchor: 'bottomLeft' }),
  Object.freeze({ id: 'swap', touch: 'Tap SWAP to switch weapon', desktop: 'Press 1-3 to swap weapon', touchAnchor: 'swap', desktopAnchor: 'bottomRight' }),
  Object.freeze({ id: 'frag', touch: 'Hold FRAG, lift to throw', desktop: 'Hold G, release to throw', touchAnchor: 'nade', desktopAnchor: 'bottomRight' }),
  Object.freeze({ id: 'ready', touch: 'You are ready', desktop: 'You are ready', touchAnchor: 'topCenter', desktopAnchor: 'topCenter', final: true }),
]);

const CLUSTER_IDS = ['fire', 'ads', 'reload', 'jump', 'crouch', 'nade', 'swap', 'leanL', 'leanR', 'zoomIn', 'zoomOut', 'breath', 'optic'];
const BUTTON_ANCHORS = new Set(['fire', 'ads', 'reload', 'crouch', 'swap', 'nade']);

export function countWords(text) {
  const s = String(text || '').trim();
  return s ? s.split(/\s+/).length : 0;
}

// touch: the prompt's English (the card shows it through src/text_help.js, hud_coach.js); desktop: the hint for
// the bound keys in the page's language (src/keybind_hints.js; the shipped bindings give step.desktop in English)
export function promptFor(step, touchMode, mirror = false, bindings = null) {
  if (!step) return '';
  if (!touchMode) return coachDesktopHint(step.id, bindings);
  return mirror && step.touchMirror ? step.touchMirror : step.touch;
}

// the text key of a touch prompt: coach.<step id>.<touch | touchMirror> (src/text_help.js)
export function promptKey(step, mirror = false) {
  if (!step) return '';
  return 'coach.' + step.id + '.' + (mirror && step.touchMirror ? 'touchMirror' : 'touch');
}

export function isCoachDone(storage, settings) {
  if (settings && Object.prototype.hasOwnProperty.call(settings, COACH_CONFIG.doneFlag)) {
    return !!settings[COACH_CONFIG.doneFlag];
  }
  if (!storage || typeof storage.getItem !== 'function') return false;
  try {
    const raw = storage.getItem(COACH_CONFIG.settingsKey);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return !!(parsed && parsed[COACH_CONFIG.doneFlag]);
  } catch {
    return false;
  }
}

export function saveCoachDone(storage, settings, done) {
  const flag = !!done;
  if (settings) settings[COACH_CONFIG.doneFlag] = flag;
  if (!storage || typeof storage.setItem !== 'function') return false;
  try {
    let base = {};
    if (typeof storage.getItem === 'function') {
      const raw = storage.getItem(COACH_CONFIG.settingsKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') base = parsed;
      }
    }
    const merged = settings ? { ...base, ...settings, [COACH_CONFIG.doneFlag]: flag } : { ...base, [COACH_CONFIG.doneFlag]: flag };
    storage.setItem(COACH_CONFIG.settingsKey, JSON.stringify(merged));
    return true;
  } catch {
    return false;
  }
}

export function isOnlineHumanMatch(ctx) {
  if (!ctx || !ctx.mp) return false;
  if (ctx.mode !== 'tdm') return true;
  return ctx.hasRemoteHuman !== false;
}

export function shouldStartCoach(ctx) {
  if (!ctx) return false;
  if (ctx.manual) return true;
  if (ctx.done) return false;
  return !isOnlineHumanMatch(ctx);
}

// Flat pre-allocated state for zero per-frame allocations during gameplay.
export function createCoachState() {
  return {
    active: false,
    done: false,
    index: 0,
    elapsed: 0,
    lookAcc: 0,
    moveAcc: 0,
    sprintAcc: 0,
    prevYaw: 0,
    prevPitch: 0,
    prevX: 0,
    prevZ: 0,
    baseShots: 0,
    baseWeapon: '',
    baseGrenades: 0,
    waitStand: false,
    seeded: false,
  };
}

export function seedCoachStep(st, sample) {
  st.elapsed = 0;
  st.lookAcc = 0;
  st.moveAcc = 0;
  st.sprintAcc = 0;
  st.waitStand = false;
  if (!sample) { st.seeded = false; return st; }
  st.prevYaw = sample.yaw || 0;
  st.prevPitch = sample.pitch || 0;
  st.prevX = sample.x || 0;
  st.prevZ = sample.z || 0;
  st.baseShots = sample.shots || 0;
  st.baseWeapon = sample.weapon || '';
  st.baseGrenades = sample.grenades || 0;
  st.waitStand = !!sample.crouching && !sample.sliding;
  st.seeded = true;
  return st;
}

export function startCoachState(st, sample) {
  st.active = true;
  st.done = false;
  st.index = 0;
  return seedCoachStep(st, sample);
}

export function jumpCoachStep(st, index, sample) {
  const i = Math.max(0, Math.min(COACH_STEPS.length - 1, Math.floor(index || 0)));
  st.active = true;
  st.done = false;
  st.index = i;
  return seedCoachStep(st, sample);
}

export function skipCoachState(st) {
  st.active = false;
  st.done = true;
  return st;
}

// nothing to reload: a full magazine, a blade, or no sample to tell by
const nothingToReload = (s) => !!s && (!!s.melee || (s.mag > 0 && s.ammo >= s.mag));

function advanceStep(st, sample) {
  if (st.index + 1 >= COACH_STEPS.length) {
    st.active = false;
    st.done = true;
    return 3;
  }
  st.index++;
  if (COACH_STEPS[st.index].id === 'reload' && nothingToReload(sample)) st.index++; // no "press R" over a full magazine
  seedCoachStep(st, sample);
  return 2;
}

function wrapDelta(a, b) {
  let d = a - b;
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// Returns: 0 = inactive, 1 = unchanged, 2 = advanced to next step, 3 = finished all steps.
export function tickCoach(st, sample, dt) {
  if (!st.active) return 0;
  if (!st.seeded) seedCoachStep(st, sample);
  const step = COACH_STEPS[st.index];
  if (!step) { st.active = false; st.done = true; return 3; }

  const d = dt > 0 ? (dt < 0.25 ? dt : 0.25) : 0;
  st.elapsed += d;

  const id = step.id;
  let met = false;
  if (id === 'look') {
    const dy = Math.abs(wrapDelta(sample.yaw || 0, st.prevYaw));
    const dp = Math.abs((sample.pitch || 0) - st.prevPitch);
    if (dy < 2 && dp < 2) st.lookAcc += dy + dp;
    met = st.lookAcc >= COACH_CONFIG.lookRad;
  } else if (id === 'move') {
    const dist = Math.hypot((sample.x || 0) - st.prevX, (sample.z || 0) - st.prevZ);
    if (dist < 5) st.moveAcc += dist;
    met = st.moveAcc >= COACH_CONFIG.moveDist;
  } else if (id === 'fire') {
    met = (sample.shots || 0) > st.baseShots || !!sample.slashing;
  } else if (id === 'aim') {
    met = (sample.ads || 0) >= COACH_CONFIG.adsMin || !!sample.adsOn || !!sample.btn2;
  } else if (id === 'reload') {
    met = !!sample.reloading || nothingToReload(sample);
  } else if (id === 'sprint') {
    if (sample.sprinting) st.sprintAcc += d;
    met = !!sample.sliding || st.sprintAcc >= COACH_CONFIG.sprintSec;
  } else if (id === 'crouch') {
    if (!sample.sliding) {
      if (st.waitStand) {
        if (!sample.crouching) st.waitStand = false;
      } else if (sample.crouching) {
        met = true;
      }
    }
  } else if (id === 'swap') {
    met = (!!sample.weapon && sample.weapon !== st.baseWeapon) || (!!sample.pending && sample.pending !== st.baseWeapon);
  } else if (id === 'frag') {
    met = (sample.grenades || 0) < st.baseGrenades || (sample.throwT || 0) > 0 || (st.baseGrenades <= 0 && !!sample.fragKey);
  } else if (id === 'ready') {
    met = st.elapsed >= COACH_CONFIG.readySec;
  }

  st.prevYaw = sample.yaw || 0;
  st.prevPitch = sample.pitch || 0;
  st.prevX = sample.x || 0;
  st.prevZ = sample.z || 0;

  if (met || (!step.final && st.elapsed >= COACH_CONFIG.stepTimeoutSec)) {
    return advanceStep(st, sample);
  }
  return 1;
}

// ------------------------------------------------------------------ collision-aware placement
const clamp = (v, lo, hi) => (hi < lo ? lo : v < lo ? lo : v > hi ? hi : v);

function padRect(r, p) {
  return { x: r.x - p, y: r.y - p, w: r.w + p * 2, h: r.h + p * 2 };
}

export function overlapArea(a, b) {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  if (ox <= 0) return 0;
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return oy > 0 ? ox * oy : 0;
}

function totalOverlap(rect, list) {
  let sum = 0;
  for (let i = 0; i < list.length; i++) sum += overlapArea(rect, list[i]);
  return sum;
}

function normSafe(s) {
  return {
    top: Math.max(0, Number(s?.top) || 0),
    right: Math.max(0, Number(s?.right) || 0),
    bottom: Math.max(0, Number(s?.bottom) || 0),
    left: Math.max(0, Number(s?.left) || 0),
  };
}

/**
 * Pure anchor placement for a coach card. Guarantees the card stays inside the safe viewport and
 * never overlaps the crosshair, fire button(s), or health block, while preferring zero overlap
 * with every other touch button, ammo block, top bar, and the Skip button.
 */
export function placeCoachCard({ step, touchMode, view, card, layout, topBar, healthRect, ammoRect, mirror }) {
  const C = COACH_CONFIG;
  const w = Math.max(1, view?.w || 1024), h = Math.max(1, view?.h || 600);
  const safe = normSafe(view?.safe || layout?.safe);
  const cw = Math.min(Math.max(80, card?.w || 210), Math.max(80, w - safe.left - safe.right - C.edgePad * 2));
  const ch = Math.max(36, card?.h || 48);
  const minX = safe.left + C.edgePad, maxX = w - safe.right - C.edgePad - cw;
  const minY = safe.top + C.edgePad, maxY = h - safe.bottom - C.edgePad - ch;
  const gap = C.cardGap, pad = C.obstaclePad;

  // Hard forbidden zones: crosshair, fire button(s), health number/block.
  const hard = [
    { x: w / 2 - C.crosshairPad, y: h / 2 - C.crosshairPad, w: C.crosshairPad * 2, h: C.crosshairPad * 2 },
  ];
  const rects = touchMode && layout?.rects ? layout.rects : null;
  if (rects?.fire) hard.push(padRect(rects.fire, pad));
  if (rects?.extraFire) hard.push(padRect(rects.extraFire, pad));
  const hRect = healthRect || (touchMode ? layout?.hud?.health : { x: 34, y: h - 135, w: 255, h: 110 });
  if (hRect) hard.push(padRect(hRect, pad));

  // Soft avoid zones: all other buttons, top bar, ammo block, Skip pill.
  const soft = [
    padRect({ x: safe.left + C.skipPad, y: safe.top + C.skipPad, w: C.skipW, h: C.skipH }, pad),
  ];
  const tBar = topBar || { x: w / 2 - Math.min(280, w * 0.34), y: safe.top + 8, w: Math.min(560, w * 0.68), h: 72 };
  soft.push(padRect(tBar, pad));
  const aRect = ammoRect || (touchMode ? layout?.hud?.ammo : { x: w - 310, y: h - 180, w: 280, h: 155 });
  if (aRect) soft.push(padRect(aRect, pad));
  if (rects) {
    for (const id of Object.keys(rects)) {
      if (id === 'fire' || id === 'extraFire') continue;
      soft.push(padRect(rects[id], pad));
    }
  }

  const anchor = touchMode ? step.touchAnchor : step.desktopAnchor;
  const candidates = [];
  let targetBtn = null;

  const push = (x, y, arrow) => {
    candidates.push({ x: Math.round(clamp(x, minX, maxX)), y: Math.round(clamp(y, minY, maxY)), arrow: arrow || '' });
  };

  if (touchMode && BUTTON_ANCHORS.has(anchor) && rects?.[anchor]) {
    const btn = rects[anchor];
    targetBtn = btn;
    const cx = btn.x + btn.w / 2, cy = btn.y + btn.h / 2;
    let clusterTop = btn.y;
    for (let i = 0; i < CLUSTER_IDS.length; i++) {
      const r = rects[CLUSTER_IDS[i]];
      if (r && r.y < clusterTop) clusterTop = r.y;
    }
    const leftSide = !mirror;
    // 1. Directly above the button
    push(cx - cw / 2, btn.y - gap - ch, 'down');
    // 2. Beside the button toward screen center
    push(leftSide ? btn.x - gap - cw : btn.x + btn.w + gap, cy - ch / 2, leftSide ? 'right' : 'left');
    // 3. Above the entire button cluster aligned with this button's horizontal center
    push(cx - cw / 2, clusterTop - gap - ch, 'down');
    // 4. Above the cluster flush to the button's edge side (clear of crosshair on narrow screens)
    push(leftSide ? maxX : minX, clusterTop - gap - ch, 'down');
    // 5. Higher above the cluster if needed
    push(cx - cw / 2, clusterTop - gap * 2 - ch * 1.5, 'down');
    // 6. Below or opposite side of the button
    push(cx - cw / 2, btn.y + btn.h + gap, 'up');
    push(leftSide ? btn.x + btn.w + gap : btn.x - gap - cw, cy - ch / 2, leftSide ? 'left' : 'right');
  } else if (touchMode && anchor === 'look') {
    const rightSide = !mirror;
    const tx = rightSide ? w * 0.72 - cw / 2 : w * 0.28 - cw / 2;
    push(tx, h * 0.42 - ch / 2, '');
    push(rightSide ? w / 2 + C.crosshairPad + 14 : w / 2 - C.crosshairPad - 14 - cw, h * 0.44 - ch / 2, '');
    push(rightSide ? maxX : minX, tBar.y + tBar.h + 14, '');
  } else if (touchMode && anchor === 'stick') {
    const sw = layout?.stick?.w || w * 0.42;
    const sx = mirror ? w - sw : 0;
    const ef = rects?.extraFire;
    const belowEf = ef ? ef.y + ef.h + gap + 4 : h * 0.62 - ch / 2;
    push(sx + sw * 0.5 - cw / 2, Math.max(h * 0.58 - ch / 2, belowEf), '');
    push(sx + sw * 0.5 - cw / 2, h * 0.48 - ch / 2, '');
    push(sx + sw * 0.5 - cw / 2, safe.top + C.skipPad + C.skipH + 14, '');
  } else if (anchor === 'bottomLeft') {
    push(hRect.x, hRect.y - gap - ch, 'down');
    push(hRect.x + hRect.w + gap, hRect.y + hRect.h - ch, 'left');
    push(minX + 16, h * 0.55, '');
  } else if (anchor === 'bottomRight') {
    push(aRect.x + aRect.w - cw, aRect.y - gap - ch, 'down');
    push(aRect.x - gap - cw, aRect.y + aRect.h - ch, 'right');
    push(maxX - 16, h * 0.55, '');
  } else {
    // topCenter (ready step, desktop look)
    const belowTop = tBar.y + tBar.h + 10;
    const aboveCross = h / 2 - C.crosshairPad - 8 - ch;
    push(w / 2 - cw / 2, Math.min(belowTop, aboveCross), '');
    push(w / 2 - cw / 2, aboveCross, '');
    push(w / 2 + C.crosshairPad + 14, belowTop, '');
  }

  // Fallback safe spots in case a custom layout crowds every primary candidate
  push(w / 2 + C.crosshairPad + 16, safe.top + 92, '');
  push(minX + 12, safe.top + C.skipPad + C.skipH + 14, '');
  push(maxX, safe.top + 92, '');

  let best = candidates[0], bestHard = Infinity, bestSoft = Infinity;
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const box = { x: c.x, y: c.y, w: cw, h: ch };
    const ho = totalOverlap(box, hard);
    const so = totalOverlap(box, soft);
    if (ho === 0 && so === 0) { best = c; break; }
    if (ho < bestHard || (ho === bestHard && so < bestSoft)) {
      best = c; bestHard = ho; bestSoft = so;
    }
  }

  // Align the directional pointer along the chosen edge toward the target button center
  let arrowPos = Math.round(cw / 2);
  if (targetBtn) {
    if (best.arrow === 'down' || best.arrow === 'up') {
      arrowPos = Math.round(clamp(targetBtn.x + targetBtn.w / 2 - best.x, 16, cw - 16));
    } else if (best.arrow === 'left' || best.arrow === 'right') {
      arrowPos = Math.round(clamp(targetBtn.y + targetBtn.h / 2 - best.y, 12, ch - 12));
    }
  }

  const ring = targetBtn ? {
    x: Math.round(targetBtn.x - C.ringPad),
    y: Math.round(targetBtn.y - C.ringPad),
    w: Math.round(targetBtn.w + C.ringPad * 2),
    h: Math.round(targetBtn.h + C.ringPad * 2),
  } : null;

  return { x: best.x, y: best.y, w: cw, h: ch, arrow: best.arrow, arrowPos, ring };
}
