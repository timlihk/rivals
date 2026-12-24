// Unit tests for the first-run HUD controls coach (src/hud_coach_steps.js):
// step order, prompt word limits, advance conditions, 12 s timeout, skip, persistence flag,
// online human match suppression, and collision-free placement at iPad and phone sizes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COACH_CONFIG,
  COACH_STEPS,
  countWords,
  createCoachState,
  isCoachDone,
  isOnlineHumanMatch,
  jumpCoachStep,
  overlapArea,
  placeCoachCard,
  promptFor,
  saveCoachDone,
  shouldStartCoach,
  skipCoachState,
  startCoachState,
  tickCoach,
} from '../src/hud_coach_steps.js';
import { touchLayout } from '../src/touch_layout.js';
import { HudCoach } from '../src/hud_coach.js';

function baseSample(overrides = {}) {
  return {
    yaw: 0, pitch: 0, x: 0, z: 0, shots: 0, slashing: false,
    ads: 0, adsOn: false, btn2: false, reloading: false, ammo: 29, mag: 30,
    melee: false, reloadKey: false, sprinting: false, sliding: false,
    crouching: false, weapon: 'ar', pending: null, grenades: 2, throwT: 0, fragKey: false,
    ...overrides,
  };
}

function mockStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    raw: map,
  };
}

test('step order matches spec and every prompt is English and at most 6 words', () => {
  assert.deepEqual(
    COACH_STEPS.map((s) => s.id),
    ['look', 'move', 'fire', 'aim', 'reload', 'sprint', 'crouch', 'swap', 'frag', 'ready'],
  );
  for (const step of COACH_STEPS) {
    for (const touchMode of [true, false]) {
      const text = promptFor(step, touchMode);
      assert.ok(text.length > 0, `${step.id} (${touchMode ? 'touch' : 'desktop'}) has text`);
      assert.ok(countWords(text) <= COACH_CONFIG.maxWords, `"${text}" exceeds ${COACH_CONFIG.maxWords} words`);
      assert.ok(/^[\x20-\x7E]+$/.test(text), `"${text}" is plain English ASCII`);
    }
  }
  assert.equal(promptFor(COACH_STEPS[COACH_STEPS.length - 1], true), 'You are ready');
  assert.equal(promptFor(COACH_STEPS[COACH_STEPS.length - 1], false), 'You are ready');
});

test('advances through every step in order when the player performs each action', () => {
  const st = createCoachState();
  const s = baseSample();
  startCoachState(st, s);
  assert.equal(COACH_STEPS[st.index].id, 'look');

  // 1. look: small jitter does not advance; turning >= lookRad does
  s.yaw = 0.05;
  assert.equal(tickCoach(st, s, 0.016), 1);
  s.yaw = 0.30;
  assert.equal(tickCoach(st, s, 0.016), 2);
  assert.equal(COACH_STEPS[st.index].id, 'move');

  // 2. move: travel >= moveDist advances
  s.x = 0.4;
  assert.equal(tickCoach(st, s, 0.016), 1);
  s.x = 1.5;
  assert.equal(tickCoach(st, s, 0.016), 2);
  assert.equal(COACH_STEPS[st.index].id, 'fire');

  // 3. fire: shots counter increments
  assert.equal(tickCoach(st, s, 0.016), 1);
  s.shots = 1;
  assert.equal(tickCoach(st, s, 0.016), 2);
  assert.equal(COACH_STEPS[st.index].id, 'aim');

  // 4. aim: ads reaches threshold
  s.ads = 0.1;
  assert.equal(tickCoach(st, s, 0.016), 1);
  s.ads = 0.5;
  assert.equal(tickCoach(st, s, 0.016), 2);
  assert.equal(COACH_STEPS[st.index].id, 'reload');

  // 5. reload: weapon starts reloading
  s.ads = 0;
  assert.equal(tickCoach(st, s, 0.016), 1);
  s.reloading = true;
  assert.equal(tickCoach(st, s, 0.016), 2);
  assert.equal(COACH_STEPS[st.index].id, 'sprint');

  // 6. sprint/slide: sliding advances immediately (and sustained sprinting also works, tested below)
  s.reloading = false;
  assert.equal(tickCoach(st, s, 0.016), 1);
  s.sliding = true;
  s.crouching = true;
  assert.equal(tickCoach(st, s, 0.016), 2);
  assert.equal(COACH_STEPS[st.index].id, 'crouch');

  // 7. crouch: still sliding from previous step must NOT auto-complete crouch
  assert.equal(tickCoach(st, s, 0.016), 1);
  s.sliding = false;
  s.crouching = false;
  assert.equal(tickCoach(st, s, 0.016), 1);
  s.crouching = true;
  assert.equal(tickCoach(st, s, 0.016), 2);
  assert.equal(COACH_STEPS[st.index].id, 'swap');

  // 8. swap weapon: weapon changes
  s.crouching = false;
  assert.equal(tickCoach(st, s, 0.016), 1);
  s.weapon = 'revolver';
  assert.equal(tickCoach(st, s, 0.016), 2);
  assert.equal(COACH_STEPS[st.index].id, 'frag');

  // 9. frag: grenade thrown
  assert.equal(tickCoach(st, s, 0.016), 1);
  s.grenades = 1;
  assert.equal(tickCoach(st, s, 0.016), 2);
  assert.equal(COACH_STEPS[st.index].id, 'ready');

  // 10. ready: finishes after readySec, then tickCoach returns 0 (does nothing)
  for (let i = 0; i < 10; i++) assert.equal(tickCoach(st, s, 0.2), 1);
  assert.equal(tickCoach(st, s, 0.2), 1);
  assert.equal(tickCoach(st, s, 0.2), 1);
  assert.equal(tickCoach(st, s, 0.2), 1);
  assert.equal(tickCoach(st, s, 0.2), 1);
  assert.equal(tickCoach(st, s, 0.2), 3);
  assert.equal(st.active, false);
  assert.equal(st.done, true);
  assert.equal(tickCoach(st, s, 0.1), 0);
});

test('sprint step also advances on sustained sprinting without sliding', () => {
  const st = createCoachState();
  const s = baseSample();
  jumpCoachStep(st, 5, s);
  assert.equal(COACH_STEPS[st.index].id, 'sprint');
  s.sprinting = true;
  assert.equal(tickCoach(st, s, 0.2), 1);
  assert.equal(tickCoach(st, s, 0.2), 1);
  assert.equal(tickCoach(st, s, 0.1), 2);
  assert.equal(COACH_STEPS[st.index].id, 'crouch');
});

test('the reload tip never stands over a full magazine or a blade', () => {
  const st = createCoachState();
  const full = baseSample({ ammo: 30, mag: 30, ads: 1 });
  jumpCoachStep(st, 3, full); // the aim step done with nothing fired
  assert.equal(tickCoach(st, full, 0.016), 2);
  assert.equal(COACH_STEPS[st.index].id, 'sprint', 'skipped, not shown');

  const s = baseSample({ ammo: 12, mag: 30 });
  jumpCoachStep(st, 4, s);
  assert.equal(tickCoach(st, s, 0.016), 1, 'rounds missing: the tip stays');
  s.ammo = 30; // filled while it was up (another gun, an automatic reload)
  assert.equal(tickCoach(st, s, 0.016), 2);
  assert.equal(COACH_STEPS[st.index].id, 'sprint');

  jumpCoachStep(st, 3, baseSample({ melee: true, ammo: 0, mag: 0, ads: 1 }));
  assert.equal(tickCoach(st, baseSample({ melee: true, ammo: 0, mag: 0, ads: 1 }), 0.016), 2);
  assert.equal(COACH_STEPS[st.index].id, 'sprint');
});

test('each step times out to the next after 12 s so nobody gets stuck', () => {
  assert.equal(COACH_CONFIG.stepTimeoutSec, 12);
  const st = createCoachState();
  const s = baseSample();
  startCoachState(st, s);

  for (let stepIdx = 0; stepIdx < COACH_STEPS.length - 1; stepIdx++) {
    assert.equal(st.index, stepIdx);
    // 11.75 s elapsed (0.25 s chunks): still on same step
    for (let i = 0; i < 47; i++) assert.equal(tickCoach(st, s, 0.25), 1);
    // 12.0 s elapsed: advances to next step
    assert.equal(tickCoach(st, s, 0.25), 2);
  }
  assert.equal(COACH_STEPS[st.index].id, 'ready');
});

test('skip ends the coach immediately and subsequent ticks do nothing', () => {
  const st = createCoachState();
  const s = baseSample();
  startCoachState(st, s);
  assert.equal(st.active, true);
  skipCoachState(st);
  assert.equal(st.active, false);
  assert.equal(st.done, true);
  assert.equal(tickCoach(st, s, 0.2), 0);
});

test('persistence flag reads and writes alongside existing rivals.settings in localStorage', () => {
  const storage = mockStorage({ [COACH_CONFIG.settingsKey]: JSON.stringify({ sens: 1.5, fov: 90 }) });
  const settings = { sens: 1.5, fov: 90 };

  assert.equal(isCoachDone(storage, settings), false);
  assert.equal(saveCoachDone(storage, settings, true), true);
  assert.equal(settings.coachDone, true);
  assert.equal(isCoachDone(storage, settings), true);

  const saved = JSON.parse(storage.getItem(COACH_CONFIG.settingsKey));
  assert.equal(saved.sens, 1.5);
  assert.equal(saved.fov, 90);
  assert.equal(saved.coachDone, true);

  // Fresh boot reading only from storage (before settings object populated)
  assert.equal(isCoachDone(storage, null), true);

  // Storage failure degrades safely without throwing
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.equal(isCoachDone(broken, null), false);
  assert.equal(saveCoachDone(broken, {}, true), false);
});

test('never auto-shows during online human matches, unless opened manually from menu', () => {
  // First solo duel -> shows
  assert.equal(shouldStartCoach({ done: false, manual: false, mp: false, mode: 'duel', hasRemoteHuman: false }), true);
  // First offline bot TDM -> shows
  assert.equal(shouldStartCoach({ done: false, manual: false, mp: false, mode: 'tdm', hasRemoteHuman: false }), true);
  // Already done on device -> does not auto-show
  assert.equal(shouldStartCoach({ done: true, manual: false, mp: false, mode: 'duel', hasRemoteHuman: false }), false);
  // Online 1v1 duel with another human -> never auto-shows even if not done
  assert.equal(isOnlineHumanMatch({ mp: true, mode: 'duel', hasRemoteHuman: true }), true);
  assert.equal(shouldStartCoach({ done: false, manual: false, mp: true, mode: 'duel', hasRemoteHuman: true }), false);
  // Online TDM with another human -> never auto-shows even if not done
  assert.equal(isOnlineHumanMatch({ mp: true, mode: 'tdm', hasRemoteHuman: true }), true);
  assert.equal(shouldStartCoach({ done: false, manual: false, mp: true, mode: 'tdm', hasRemoteHuman: true }), false);
  // Manually opened from menu / help -> allowed even after completion or online
  assert.equal(shouldStartCoach({ done: true, manual: true, mp: false, mode: 'duel', hasRemoteHuman: false }), true);
  assert.equal(shouldStartCoach({ done: true, manual: true, mp: true, mode: 'duel', hasRemoteHuman: true }), true);
});

test('placement at 1180x820 and 844x390 (touch UI on) never clips or covers crosshair, fire, health, or buttons', () => {
  for (const [w, h] of [[1180, 820], [844, 390]]) {
    for (const mirror of [false, true]) {
      const layout = touchLayout({ w, h }, { profile: { extra: 'phone', layout: {}, mirror } });
      const crosshair = { x: w / 2 - 42, y: h / 2 - 42, w: 84, h: 84 };
      const skipRect = { x: COACH_CONFIG.skipPad, y: COACH_CONFIG.skipPad, w: COACH_CONFIG.skipW, h: COACH_CONFIG.skipH };

      for (const step of COACH_STEPS) {
        const cardW = Math.min(240, 28 + promptFor(step, true).length * 8.5);
        const cardH = h <= 500 ? 40 : 44;
        const pos = placeCoachCard({
          step,
          touchMode: true,
          view: { w, h, safe: layout.safe },
          card: { w: cardW, h: cardH },
          layout,
          mirror,
        });
        const box = { x: pos.x, y: pos.y, w: pos.w, h: pos.h };
        const tag = `${w}x${h} mirror=${mirror} step=${step.id}`;

        assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.w <= w && box.y + box.h <= h, `${tag} clipped: ${JSON.stringify(box)}`);
        assert.equal(overlapArea(box, crosshair), 0, `${tag} overlaps crosshair`);
        assert.equal(overlapArea(box, layout.rects.fire), 0, `${tag} overlaps FIRE button`);
        if (layout.rects.extraFire) assert.equal(overlapArea(box, layout.rects.extraFire), 0, `${tag} overlaps extraFire`);
        assert.equal(overlapArea(box, layout.hud.health), 0, `${tag} overlaps health`);
        assert.equal(overlapArea(box, skipRect), 0, `${tag} overlaps Skip button`);
        for (const [id, r] of Object.entries(layout.rects)) {
          assert.equal(overlapArea(box, r), 0, `${tag} overlaps touch button ${id}`);
        }
      }
    }
  }
});

test('desktop placement at 1280x720 never clips or covers crosshair, health, or ammo', () => {
  const w = 1280, h = 720;
  const crosshair = { x: w / 2 - 42, y: h / 2 - 42, w: 84, h: 84 };
  const health = { x: 34, y: h - 135, w: 255, h: 110 };
  const ammo = { x: w - 310, y: h - 180, w: 280, h: 155 };
  for (const step of COACH_STEPS) {
    const pos = placeCoachCard({
      step,
      touchMode: false,
      view: { w, h },
      card: { w: 230, h: 44 },
      healthRect: health,
      ammoRect: ammo,
    });
    const box = { x: pos.x, y: pos.y, w: pos.w, h: pos.h };
    assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.w <= w && box.y + box.h <= h, `desktop ${step.id} clipped`);
    assert.equal(overlapArea(box, crosshair), 0, `desktop ${step.id} overlaps crosshair`);
    assert.equal(overlapArea(box, health), 0, `desktop ${step.id} overlaps health`);
    assert.equal(overlapArea(box, ammo), 0, `desktop ${step.id} overlaps ammo`);
  }
});

test('left-handed touch layout mirrors look and move coach prompts and anchors', () => {
  const lookStep = COACH_STEPS.find((s) => s.id === 'look');
  const moveStep = COACH_STEPS.find((s) => s.id === 'move');
  assert.equal(promptFor(lookStep, true, false), 'Drag right side to look');
  assert.equal(promptFor(moveStep, true, false), 'Drag left side to move');
  assert.equal(promptFor(lookStep, true, true), 'Drag left side to look');
  assert.equal(promptFor(moveStep, true, true), 'Drag right side to move');
  assert.equal(promptFor(lookStep, false, true), lookStep.desktop);
  assert.equal(promptFor(moveStep, false, true), moveStep.desktop);

  for (const step of COACH_STEPS) {
    const mirroredText = promptFor(step, true, true);
    assert.ok(countWords(mirroredText) <= COACH_CONFIG.maxWords, `"${mirroredText}" exceeds maxWords`);
    assert.ok(/^[\x20-\x7E]+$/.test(mirroredText), `"${mirroredText}" is plain English ASCII`);
  }

  for (const [w, h] of [[1180, 820], [844, 390]]) {
    // the context slot is hidden until a feature claims it, and the live coach skips hidden buttons (hud_coach.js)
    const shown = (lay) => { const { context, ...rects } = lay.rects; return { ...lay, rects }; };
    const rightHanded = shown(touchLayout({ w, h }, { profile: { extra: 'phone', layout: {}, mirror: false } }));
    const leftHanded = shown(touchLayout({ w, h }, { profile: { extra: 'phone', layout: {}, mirror: true } }));

    const lookR = placeCoachCard({ step: lookStep, touchMode: true, view: { w, h, safe: rightHanded.safe }, card: { w: 210, h: 44 }, layout: rightHanded, mirror: false });
    const moveR = placeCoachCard({ step: moveStep, touchMode: true, view: { w, h, safe: rightHanded.safe }, card: { w: 210, h: 44 }, layout: rightHanded, mirror: false });
    const fireR = placeCoachCard({ step: COACH_STEPS.find((s) => s.id === 'fire'), touchMode: true, view: { w, h, safe: rightHanded.safe }, card: { w: 190, h: 44 }, layout: rightHanded, mirror: false });
    assert.ok(lookR.x + lookR.w / 2 > w / 2, `${w}x${h} right-handed look card on right half`);
    assert.ok(moveR.x + moveR.w / 2 < w / 2, `${w}x${h} right-handed move card on left half`);
    assert.ok(fireR.ring.x + fireR.ring.w / 2 > w / 2, `${w}x${h} right-handed fire ring on right half`);

    const lookL = placeCoachCard({ step: lookStep, touchMode: true, view: { w, h, safe: leftHanded.safe }, card: { w: 210, h: 44 }, layout: leftHanded, mirror: true });
    const moveL = placeCoachCard({ step: moveStep, touchMode: true, view: { w, h, safe: leftHanded.safe }, card: { w: 210, h: 44 }, layout: leftHanded, mirror: true });
    const fireL = placeCoachCard({ step: COACH_STEPS.find((s) => s.id === 'fire'), touchMode: true, view: { w, h, safe: leftHanded.safe }, card: { w: 190, h: 44 }, layout: leftHanded, mirror: true });
    assert.ok(lookL.x + lookL.w / 2 < w / 2, `${w}x${h} left-handed look card on left half`);
    assert.ok(moveL.x + moveL.w / 2 > w / 2, `${w}x${h} left-handed move card on right half`);
    assert.ok(fireL.ring.x + fireL.ring.w / 2 < w / 2, `${w}x${h} left-handed fire ring on left half`);
  }
});

test('live HudCoach updates prompt and card side immediately when mirror is toggled', () => {
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const byId = new Map();
  const mkNode = (tag) => {
    const classes = new Set();
    const styleMap = new Map();
    const n = {
      tagName: tag.toUpperCase(),
      children: [],
      dataset: {},
      textContent: '',
      _id: '',
      get id() { return this._id; },
      set id(v) { this._id = v; if (v) byId.set(v, this); },
      get className() { return [...classes].join(' '); },
      set className(v) { classes.clear(); for (const c of String(v).split(/\s+/).filter(Boolean)) classes.add(c); },
      classList: {
        add: (...a) => a.forEach((c) => classes.add(c)),
        remove: (...a) => a.forEach((c) => classes.delete(c)),
        toggle: (c, on) => (on === undefined ? (classes.has(c) ? classes.delete(c) : classes.add(c)) : (on ? classes.add(c) : classes.delete(c))),
        contains: (c) => classes.has(c),
      },
      style: {
        setProperty: (k, v) => styleMap.set(k, v),
        get left() { return styleMap.get('left') || ''; },
        set left(v) { styleMap.set('left', v); },
        get top() { return styleMap.get('top') || ''; },
        set top(v) { styleMap.set('top', v); },
        get width() { return styleMap.get('width') || ''; },
        set width(v) { styleMap.set('width', v); },
        get height() { return styleMap.get('height') || ''; },
        set height(v) { styleMap.set('height', v); },
      },
      append: (...nodes) => nodes.forEach((c) => n.children.push(c)),
      appendChild: (c) => { n.children.push(c); return c; },
      addEventListener() {},
      setAttribute() {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 210, height: 44 }),
      get offsetWidth() { return 0; },
    };
    return n;
  };
  const head = mkNode('head');
  const body = mkNode('body');
  globalThis.document = {
    head,
    body,
    createElement: (tag) => mkNode(tag),
    getElementById: (id) => byId.get(id) || null,
  };
  globalThis.window = { innerWidth: 1180, innerHeight: 820 };
  try {
    const touchPrefs = { mirror: false };
    const game = {
      touchMode: true,
      state: 'live',
      time: 0,
      mp: null,
      mode: 'duel',
      settings: {},
      player: { alive: true, yaw: 0, pitch: 0, body: { x: 0, z: 0 }, protectedUntil: 0, sprinting: false, sliding: false, crouching: false },
      arsenal: { current: 'ar', states: { ar: { reloading: false, ammo: 30, def: { mag: 30, melee: false } } }, shots: 0, ads: 0, pending: null, grenades: 2, throwT: 0 },
      input: {
        touchPrefs,
        layout: touchLayout({ w: 1180, h: 820 }, { profile: { extra: 'phone', layout: {}, mirror: false } }),
        hit: () => false,
        adsOn: false,
        btn: [false, false, false],
        scoreHeld: false,
      },
      roster: { list: [] },
    };
    const coach = new HudCoach(game, null);
    coach.onShow('hud', true);
    coach.update(0.016);
    assert.equal(coach._textEl.textContent, 'Drag right side to look');
    const rightLookX = parseFloat(coach._cardEl.style.left);
    assert.ok(rightLookX + 105 > 590, `initial look card on right half (${rightLookX})`);

    // Flip left-handed layout without changing viewport size or step index
    touchPrefs.mirror = true;
    game.input.layout = touchLayout({ w: 1180, h: 820 }, { profile: { extra: 'phone', layout: {}, mirror: true } });
    coach.update(0.016);
    assert.equal(coach._textEl.textContent, 'Drag left side to look');
    const leftLookX = parseFloat(coach._cardEl.style.left);
    assert.ok(leftLookX + 105 < 590, `mirrored look card on left half (${leftLookX})`);

    // Advance to move step while mirrored
    game.player.yaw = 0.4;
    coach.update(0.016);
    assert.equal(coach.step.id, 'move');
    assert.equal(coach._textEl.textContent, 'Drag right side to move');
    const rightMoveX = parseFloat(coach._cardEl.style.left);
    assert.ok(rightMoveX + 105 > 590, `mirrored move card on right half (${rightMoveX})`);

    // flying the drone: the guide (Skip button and tip) is off the drone's HUD, and comes back on the same step
    game.input.flyMode = true;
    coach.update(0.016);
    assert.equal(coach.el.classList.contains('hidden'), true, 'hidden while the drone is flown');
    game.input.flyMode = false;
    coach.update(0.016);
    assert.equal(coach.el.classList.contains('hidden'), false, 'back after landing');
    assert.equal(coach.step.id, 'move');
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
});

// Desktop: the mouse is captured in a match, so the Skip chip on the HUD cannot be clicked. The chip names Esc
// and the pause card carries a Skip button while the guide runs.
test('desktop: the Skip chip names Esc and the pause card has the button while the guide runs', () => {
  const prevDoc = globalThis.document, prevWin = globalThis.window;
  const byId = new Map();
  const mk = (tag) => { const classes = new Set(), listeners = {};
    const n = { tagName: tag.toUpperCase(), children: [], dataset: {}, textContent: '', hidden: false, style: { setProperty() {} }, _id: '',
      get id() { return this._id; }, set id(v) { this._id = v; if (v) byId.set(v, this); },
      get className() { return [...classes].join(' '); }, set className(v) { classes.clear(); for (const c of String(v).split(/\s+/).filter(Boolean)) classes.add(c); },
      classList: { add: (...a) => a.forEach((c) => classes.add(c)), remove: (...a) => a.forEach((c) => classes.delete(c)), toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), contains: (c) => classes.has(c) },
      append: (...nodes) => nodes.forEach((c) => n.children.push(c)), appendChild: (c) => { n.children.push(c); return c; },
      addEventListener: (type, fn) => { listeners[type] = fn; }, click: () => listeners.click && listeners.click({ stopPropagation() {} }),
      setAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 210, height: 44 }), get offsetWidth() { return 0; } };
    return n; };
  globalThis.document = { head: mk('head'), body: mk('body'), createElement: mk, getElementById: (id) => byId.get(id) || null };
  globalThis.window = { innerWidth: 1280, innerHeight: 720 };
  try {
    const pauseBtns = mk('div'); pauseBtns.id = 'pauseBtns';
    const game = { touchMode: false, state: 'live', time: 0, mp: null, mode: 'duel', settings: {}, keybinds: null, paused: false,
      player: { alive: true, yaw: 0, pitch: 0, body: { x: 0, z: 0 }, protectedUntil: 0 },
      arsenal: { current: 'ar', states: { ar: { reloading: false, ammo: 30, def: { mag: 30, melee: false } } }, shots: 0, ads: 0, pending: null, grenades: 2, throwT: 0 },
      input: { hit: () => false, adsOn: false, btn: [false, false, false], scoreHeld: false }, roster: { list: [] } };
    const coach = new HudCoach(game, null);
    const chip = byId.get('coachSkip'), pb = byId.get('coachSkipPause');
    assert.ok(chip && pb, 'both exist');
    assert.match(chip.textContent, /Esc/, 'the chip names the key that frees the mouse');
    assert.equal(pauseBtns.children.includes(pb), true, 'the button sits with the pause card buttons');
    assert.equal(pb.hidden, true, 'hidden until the guide runs and the card is up');
    coach.onShow('hud', true); coach.update(0.016);
    assert.equal(coach.active, true);
    coach.onShow('pause', true);
    assert.equal(pb.hidden, false, 'shown on the pause card while the guide runs');
    pb.click();
    assert.equal(coach.active, false, 'pressing it ends the guide');
    assert.equal(pb.hidden, true, 'and the button goes');
    coach.onShow('pause', false); coach.onShow('pause', true);
    assert.equal(pb.hidden, true, 'not offered again once the guide is over');
  } finally { globalThis.document = prevDoc; globalThis.window = prevWin; }
});
