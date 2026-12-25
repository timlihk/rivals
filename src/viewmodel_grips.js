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
    hands: { r: { palm: [1, 0, 0.32], elbow: [0.16, -0.6, 0.25], shift: [0, -0.022, 0.004] }, l: { axis: [0, -0.78, 0.63], palm: [-1, -0.28, 0.3], elbow: [-0.36, -0.46, 0.16], shift: [-0.002, -0.022, -0.012] } }, // support hand canted forward, thumb along the frame
    // carried up, out to the right and at arm's length, muzzle in and the gun canted: both hands, wrists and forearms are
    // in the picture and read as a two-hand hold (low and square to the eye only the backs of the hands showed)
    hip: [0.13, -0.032, -0.5], hipRot: [0, 0.25, 0.3], adsZ: -0.56,
  },
  // the charge lies on the upturned right palm (the builder's palm vector points at the charge, not away)
  // the launcher rests on the upturned left hand, under its housing (0.069 m below the axis); carried nearer the eye
  homing: { grip: { l: 'tube' }, hands: { l: { at: [-0.02, -0.069, -0.2], axis: [0, 0, 1], palm: [-0.25, -1, 0] } }, hip: [0.16, -0.15, -0.36] },
  knife: { hip: [0.135, -0.105, -0.37] }, // carried up and out, so the fist and wrist are in the picture, not half below it
  drone: { grip: { r: 'vgrip', l: 'vgrip' } }, // the controller is held by its two side grips, no trigger
  sticky: { hands: { r: { at: [0.125, -0.05, 0.035], palm: [0, -0.878, -0.479] } } },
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
  disc: {
    hands: { l: { at: [-0.112, -0.004, -0.30], elbow: [-0.34, -0.50, -0.02], palm: [-0.75, -0.66, 0] } },
    tweak: { l: { max: [0.85, 1.0, 0.7] } },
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
