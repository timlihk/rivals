// Per-weapon first-person hold: adjustments to what the weapon builders define (weapon_models_*.js), kept
// here so the view-model can be tuned without touching the models. Fields (all optional):
//   hands: { r, l }  patch of a hand pose: { at, shift, elbow, axis, palm } (gun space; see viewmodel_arms.js:
//                    grip point, offset added to it, elbow hint, grip axis index->little finger, palm side)
//   grip: { r, l }   grip style names (FP_HAND.styles)
//   tweak: { r, l }  per-hand overrides of the style (see FP_HAND in viewmodel_config.js)
//   follow: { r, l } { part, pose, grip, tweak }: hand pose carried by a moving part during a reload / action
//   seat: { r, l }   false: keep the authored hand as it is; or [roll, yaw] (rad) in place of the fitted turn
//                    (viewmodel_seat.js)
//   hip, hipRot      carry pose of the gun; adsZ: eye distance when aiming (alignment itself is untouched)
export const FP_GRIPS = {
  // Seat the palm against the lower left flat of the octagonal handguard.
  // Keep the magazine follow pose independent during reload.
  ar: {
    hands: { l: { shift: [-.002, -.002, .006], palm: [-.4, -.92, 0] } }, // under the handguard, a little to its near side
    tweak: { l: { need: 5, edge: .003 } },
  },
  revolver: {
    grip: { l: 'support' },
    // the support hand is cupped round the front of the strong hand from below and the left, its wrist lower than the
    // strong hand's (beside it at the same height the view was two mitts side by side)
    hands: { r: { palm: [1, 0, 0.32], elbow: [0.16, -0.6, 0.25], shift: [0, -0.022, 0.004] }, l: { axis: [0, -0.78, 0.63], palm: [-0.85, -0.5, 0.25], elbow: [-0.3, -0.5, 0.2], shift: [-0.002, -0.036, -0.01] } },
    // carried upright a little right of the middle, low enough that the support hand is mostly under the picture;
    // aimed 9 cm nearer than before (at full arm's length it was a tiny gun between two forearms; nearer still the
    // gloves fill the bottom of the view)
    hip: [0.1, -0.1, -0.44], hipRot: [0, 0.05, 0.04], adsZ: -0.47,
  },
  // the charge lies on the upturned right palm (the builder's palm vector points at the charge, not away)
  // the launcher rests on the upturned left hand, under its housing (0.069 m below the axis); carried nearer the eye
  homing: { grip: { l: 'tube' }, hands: { l: { at: [-0.02, -0.069, -0.15], axis: [0, 0, 1], palm: [-0.25, -1, 0] } }, hip: [0.16, -0.15, -0.36] },
  // the tank is lifted out and back in from below, the forearm coming up from the body: held from its left side the
  // arm lay across the picture from the left edge as a straight sleeve
  flamer: { follow: { l: { part: 'mag', pose: [0, -0.03, 0.012, -0.2, -0.3, 0.25, 1, 0, 0, 0, -1, 0.1] } } },
  knife: { hip: [0.135, -0.105, -0.37] }, // carried up and out, so the fist and wrist are in the picture, not half below it
  drone: { grip: { r: 'vgrip', l: 'vgrip' } }, // the controller is held by its two side grips, no trigger
  // the charge is held by its right-hand rim, thumb over the lid and fingers under the base, where the hand shows
  // (flat under the base it was below the picture and the charge floated); the hand rides the charge (follow.ride),
  // which goes down when it is thrown or spent (viewmodel_special.js)
  sticky: {
    hands: { r: { at: [0.178, -0.026, 0.012], axis: [0.3, 0, 1], palm: [0.5, -0.85, 0], elbow: [0.3, -0.4, 0.3] } },
    follow: { r: { part: 'charge', ride: true, grip: 'palm' } },
    hip: [0, -0.07, -0.44],
  },
  shotgun: {
    hands: {
      r: { shift: [0.002, -0.015, 0.006], elbow: [0.24, -0.58, 0.32] },
      l: { shift: [0, -0.010, -0.025], elbow: [-0.3, -0.50, -0.02] },
    },
    tweak: {
      r: { thumb: { from: [0.25, 0.4, 0.25], to: [0.05, 0.92, -0.25], toward: [0, 0.2, -1], max: [0.25, 0.3], free: [0.7, 0.15, 0.2] } },
    },
    hip: [0.11, -0.098, -0.28], adsZ: -0.45,
  },
  // the support hand under the receiver's nose, behind the disc deck: out on the deck's left rail the arm was at
  // full stretch and, aimed, came across the picture from its left edge
  disc: {
    hands: { l: { at: [0, -0.028, -0.18], elbow: [-0.32, -0.34, 0.0], axis: [0, 0, 1], palm: [-0.25, -1, 0] } },
    adsZ: -0.30,
  },
  shrink: {
    hands: {
      r: { shift: [0, -0.018, 0], elbow: [0.22, -0.52, 0.3] },
      l: { shift: [-0.016, -0.016, -0.03], elbow: [-0.28, -0.50, 0.08], palm: [-0.78, -0.62, 0] },
    },
    tweak: {
      r: { thumb: { from: [-0.12, 0.25, -0.6], to: [-0.2, 0.85, -0.5], toward: [-0.3, 0.6, -0.75], max: [0.45, 0.6], free: [0.8, 0.4, 0.55] } },
    },
    hip: [0.146, -0.095, -0.46], adsZ: -0.45,
  },
};

// Fit tweaks of the service weapons (assets/weapons_real), which take their hand poses from their manifests.
// Benelli: the trigger hand's thumb goes round the pistol grip; laid forward it stood up beside the receiver.
export const SERVICE_TWEAK = {
  benelli: { r: { thumb: { from: [0.15, -0.25, -1], to: [0.1, 0.9, -0.45], toward: [0, 1, -0.1], max: [0.6, 0.8], free: [0.9, 0.2, 0.3] } } },
};

const SLOT = { at: 0, elbow: 3, axis: 6, palm: 9 };
export function patchPose(pose, o) {
  const out = pose.slice();
  for (const k of Object.keys(SLOT)) if (o[k]) for (let i = 0; i < 3; i++) out[SLOT[k] + i] = o[k][i];
  if (o.shift) for (let i = 0; i < 3; i++) out[i] += o.shift[i];
  return out;
}

// View-model record w from a builder with the adjustments for weapon id applied (w is the builder's own
// fresh object; its hand arrays are replaced, never edited in place).
export function applyGrips(w, id) {
  const o = FP_GRIPS[id];
  w.tweak = (o && o.tweak) || {};
  w.holdId = id;
  if (!o) return w;
  if (o.seat) w.seat = o.seat;
  if (o.hands) {
    w.hands = { ...w.hands };
    for (const s of ['r', 'l']) if (o.hands[s] && w.hands[s]) w.hands[s] = patchPose(w.hands[s], o.hands[s]);
  }
  if (o.grip) w.grip = { ...w.grip, ...o.grip };
  if (o.follow) w.follow = { ...w.follow, ...o.follow };
  for (const k of ['hip', 'hipRot', 'adsZ']) if (o[k] !== undefined) w[k] = o[k];
  return w;
}
