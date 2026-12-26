// Tuning of the on-screen touch controls (src/touch_layout.js, src/touch_look.js, src/input.js): button
// sizes, the drag-to-look response and which optional actions have a button. Everything a player can feel
// is here; the layout maths and the unit tests read these numbers, so changing one changes both.

export const TOUCH = {
  minTarget: 48,          // px: smallest touch target (9.2 mm on an iPad, over Apple's 44 pt); nothing is laid out smaller
  refShort: 768,          // px: shorter screen side the sizes below were designed on (iPad landscape)
  kMin: 0.5, kMax: 1.25,  // clamp on the size scale (short side / refShort)
  edge: 8,                // px from the safe-area edge to the outermost controls
  gapK: 10, gapMin: 8, gapMax: 14, // px between buttons = gapK * k, clamped
  // Extra px of empty screen between FIRE and its neighbour in the row (AIM), on top of the ordinary gap: a thumb
  // coming down on FIRE must not land on AIM. Full on a tablet (k >= 1), tapering to none on the smallest phone
  // (k = kMin), where the row has no room to spare.
  fireGapExtra: 28,

  // px at refShort, then [min, max] after scaling. Buttons are round, so one number each.
  // FIRE is the control a player uses most: it stays at least fireRatio x the diameter of every other button
  // at every size, AIM is the next largest and nothing else comes near it (test/touch_layout.test.mjs).
  size: {
    fire: [112, 84, 132],
    ads: [72, 54, 84],
    jump: [68, 50, 76],
    crouch: [62, 48, 70],
    reload: [62, 48, 70],
    nade: [58, 46, 64],
    swap: [58, 46, 64],
    pause: [44, 44, 48],
    score: [56, 52, 64],   // width; its height is at least minTarget
    optional: [52, 44, 60], // lean / zoom / breath / optic
    fullscreen: [48, 44, 56], // the in-match FULL SCREEN button (src/fullscreen_ui.js)
    context: [64, 48, 72],  // the context action slot above JUMP (src/context_slot.js); never bigger than AIM
  },
  fireRatio: 1.5,          // FIRE diameter / the largest other button's diameter, at every size
  fontK: 0.17, fontMin: 9, fontMax: 13, // label size = button size * fontK, clamped (px)
  iconFontK: 0.42,         // label size of a one- or two-character label (zoom + / -)

  // HUD blocks that share the screen with the buttons. The heights are derived from the font sizes with
  // the line heights the touch CSS of src/index.html uses, so the reserved box is the box that is drawn.
  // A line height must never drop below emBox: the glyph box of a line is about that x its font size, and a
  // tighter line lets the text stick out of its line, out of the block reserved for it and into its neighbour.
  hud: {
    healthW: [170, 104, 190], healthFont: [40, 26, 42],
    healthBase: 44, healthLine: 1.2,        // px + line height * font: label 18 + number + bars 26
    ammoW: [150, 104, 170], ammoFont: [38, 26, 40],
    nameFont: [13, 11, 13],
    nameLine: 1.2, ammoLine: 1.2,           // line heights of the weapon name and of the ammo count
    emBox: 1.18,          // glyph box height / font size of the HUD font (measured in Chrome: 47 px at 40 px)
    topBand: 86,           // px from the top of the screen to below the duel / team top bar
    ammoCompactW: [84, 76, 96], // width of the ammo block when there is no room for the weapon name line
  },

  // SWAP: a tap switches to the previously used slot; held this long it opens a row of every carried slot
  // (src/slot_hold.js, src/touch_slot_picker.js). Release over one to take it, anywhere else to cancel.
  slotHold: {
    ms: 350,               // press length that turns a tap into the picker
    itemK: 1.15,           // picker item diameter = SWAP diameter x this (never under minTarget)
    lift: 14,              // px between the top of SWAP and the bottom of the row
    pad: 8,                // px of forgiveness around each item when the finger is released
  },

  // px band along the left and right screen edges where a touch that misses every button is ignored: the palm or
  // fingers gripping a tablet land there, and would otherwise take the stick before the thumb (or turn the view)
  edgeGuard: 20,
  // px of forgiveness round a button for a touch that lands on no button at all: it presses the nearest button
  // whose rim is within its slop. FIRE takes the most (a small thumb coming down in the bottom corner, beside the
  // round button, still fires); the others take only the sliver between neighbours; pause, SCORE and the context
  // slot take none (a miss there must stay a miss).
  slop: { fire: 26, other: 5, none: ['pause', 'score', 'context', 'fullscreen'] },
  stickZone: 0.42,         // share of the width in which the floating stick may start (left side)
  stick: { radius: 62, dead: 0.08, sprint: 0.93, sprintMinSpeed: 0.1 }, // px; dead zone + forward sprint threshold

  fsXInset: 36,            // px: top-left corner reserved for WebKit's element-full-screen exit "X" (touch)
  fsMinShort: 720,         // px: shorter side below which the in-match FULL SCREEN button is omitted (phones)

  look: {
    gain: 2.4,             // finger px -> look px for a slow drag (was input.lookScale)
    accel: 1.2,            // extra gain at a fast swipe: gain * (1 + accel)
    slowSpeed: 0.3,        // px/ms: at or below this the drag is 1:1, so fine aiming stays fine
    fastSpeed: 1.5,        // px/ms: at or above this the full extra gain applies
    smooth: 0.5,           // share of the newest sample in the smoothed finger speed
    smoothTauMs: 1000 / 60 / Math.LN2, // ms: time-based filter constant (~24.04 ms, matches smooth=0.5 at 60 Hz)
    halfRefMs: 1000 / 120, // ms: half reference frame for 60 Hz gain calibration
    substepMs: 1000 / 120, // ms: bounded midpoint substep interval
    maxSubsteps: 16,       // cap on midpoint substeps per touch event
    minDtMs: 1,            // ms: floor on touch sample interval
    maxDtMs: 250,          // ms: cap on touch sample interval
    deadZone: 0,           // px: a look dead zone would swallow slow precise drags, so it is off
    maxStep: 260,          // px: cap on one touch sample's contribution (a lost touch can jump)
  },

  // Optional actions. enabled: the button exists (switch it on when the feature lands, or at run time with
  // input.setActionEnabled / input.setFeature). kind: 'hold' reports down / up, 'tap' reports one tap, 'hint'
  // has no button of its own. vkey: the key the button holds down, so the game code that already reads it
  // (player.js: Q / E lean, ShiftLeft hold breath) works on touch today; the owning feature may ignore it.
  actions: {
    leanL: { label: 'LEAN L', kind: 'hold', vkey: 'KeyQ', enabled: false },
    leanR: { label: 'LEAN R', kind: 'hold', vkey: 'KeyE', enabled: false },
    zoomIn: { label: '+', kind: 'tap', enabled: true },
    zoomOut: { label: '-', kind: 'tap', enabled: true },
    breath: { label: 'HOLD', kind: 'hold', vkey: 'ShiftLeft', enabled: true },
    optic: { label: 'MODE', kind: 'tap', enabled: false },
    streak: { label: 'REWARD', kind: 'tap', enabled: false }, // kill-streak reward (src/streaks_local.js); shown while one is held
    ping: { label: 'PING', kind: 'tap', enabled: false }, // the team ping (src/ping_play.js); shown in team play
    vault: { label: null, kind: 'hint', enabled: false }, // JUMP is the control: input.setVaultHint lights it
  },
};

export const MOBILE = {
  phoneHeight: 560, extraSize: 54, extraY: 0.48, extraX: 0.09,
  hintMs: 5500, hintMatches: 3, doubleMs: 300, doubleRadius: 40,
  scaleMin: 0.72, scaleMax: 1.6,
  prefs: { preset: 'standard', strength: 'medium', auto: true, drag: true, extra: 'phone',
    tap: false, mirror: false, acceleration: false, adsGain: 1, fireGain: 1,
    gyro: 'off', gyroGain: 1, cap: 'assisted', chosen: false, hints: 0 },
  assist: { range: 42, near: 0.075, magnet: 0.009, scoped: 0.45, slowdown: 0.42,
    assistedNear: 0.14, assistedSlowdown: 0.4, onTargetSlowdown: 0.88, pull: 0.68, hipWidth: 0.42, hipHeight: 0.62, speedFade: 12, bodyWidth: 0.21, bodyHeight: 0.23, mobileFade: 0.55,
    reacquireTime: 0.28, reacquireDwell: 0.05, smokeTile: 1, maxDt: 0.05 },
  auto: { ar: [21,.12], m4a1: [21,.12], ak12: [21,.12], qbz191: [21,.12],
    mp7: [12,.12], revolver: [10,.18], shotgun: [7,.18], benelli: [7,.18] },
  gyroRestRate: 2, gyroMaxDt: 0.06, gyroMaxRate: 360, gyroPixelsPerDegree: Math.PI / 180 / 0.0021,
};
