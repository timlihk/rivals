// The throwing hand of the first-person arms (viewmodel_body.js): while a grenade is held the support hand leaves
// the weapon and holds it up beside the gun, fingers round it; on the throw the hand goes forward and opens, then
// returns to the weapon. Poses are in camera space (FP_FRAG); the grenade model rides in the glove's own frame.
import * as THREE from 'three';
import { FP_FRAG } from './viewmodel_config.js';
import { blendFit, emptyFit, flexSide } from './viewmodel_hand_pose.js';
import { buildGrenade } from './weapon_models_ammo.js';

const _p = new THREE.Vector3(), _f = new THREE.Vector3(), _n = new THREE.Vector3();
const _out = emptyFit();
let gripFit = null;

const norm3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
function grip(ts) {
  if (gripFit) return gripFit;
  const G = FP_FRAG.grip, dir = norm3([G.thumb.dir[0] * ts, G.thumb.dir[1], G.thumb.dir[2]]);
  gripFit = { ...emptyFit(), fingers: G.fingers.map((c) => c.slice()), lean: G.lean.slice(), thumb: { dir, e: flexSide(dir, norm3([G.thumb.toward[0] * ts, G.thumb.toward[1], G.thumb.toward[2]])), curls: G.thumb.curls.slice(), hit: true } };
  return gripFit;
}

// How far the hand is in the holding pose (0..1), eased toward `holding`.
export function stepCook(cook, holding, dt) {
  const rate = holding ? FP_FRAG.rise : FP_FRAG.fall;
  const next = cook + ((holding ? 1 : 0) - cook) * Math.min(1, dt * rate);
  return next < 1e-3 ? 0 : next;
}

// How far the hand is from the weapon: the larger of holding and the throw's swing.
export const fragAway = (cook, release) => Math.min(1, Math.max(cook, release * FP_FRAG.swing));

// Moves the wrist T and turns the hand (F: wrist to knuckles, N: palm normal; world space, in place) from the hold on
// the weapon toward the holding pose by cook, and on toward the far end of the throw by release.
export function fragReach(camWorld, T, F, N, cook, release) {
  const C = FP_FRAG, away = fragAway(cook, release), far = Math.min(1, release * C.swing);
  const mix = (a, b, out) => out.set(a[0] + (b[0] - a[0]) * far, a[1] + (b[1] - a[1]) * far, a[2] + (b[2] - a[2]) * far);
  T.lerp(mix(C.hold, C.toss, _p).applyMatrix4(camWorld), away);
  F.lerp(mix(C.fwd, C.tossFwd, _f).normalize().transformDirection(camWorld), away).normalize();
  N.lerp(mix(C.palm, C.tossPalm, _n).normalize().transformDirection(camWorld), away);
  N.addScaledVector(F, -N.dot(F)).normalize();
}

// The finger pose: the weapon's fit, closed round the grenade by cook (the release opens it in viewmodel_hand.js).
export function fragFit(fit, cook, ts) {
  if (cook <= 0) return fit;
  blendFit(fit, grip(ts), Math.min(1, cook), _out);
  return _out;
}

// The grenade in the glove's frame (wrist origin, +Y to the knuckles, +Z out of the back, thumb on +X * ts).
export function fragModel(M, ts) {
  const g = buildGrenade(M, false), at = FP_FRAG.at;
  g.position.set(at[0] * ts, at[1], at[2]);
  g.rotation.set(FP_FRAG.tilt, -ts * Math.PI / 2, 0, 'YXZ');
  g.traverse((o) => { o.frustumCulled = false; });
  g.visible = false;
  return g;
}

// Once a frame, before the body is posed: eases the holding share and shows the grenade in the throwing hand.
export function stepFragHand(body, ars, dt) {
  const holding = !!(ars.heldFrag && ars.heldFrag.holder);
  body.cook = stepCook(body.cook || 0, holding, dt);
  const gl = body.gloves.l;
  if (!gl) return;
  if (holding && !body.fragMesh) { body.fragMesh = fragModel(ars.game.MM, gl.ts); gl.group.add(body.fragMesh); }
  if (body.fragMesh) body.fragMesh.visible = holding && body.cook >= FP_FRAG.show;
}
