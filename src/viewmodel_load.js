// What the support hand does in a reload (first-person view model):
//   magPath     a magazine drawn out of its well goes down clear of it, then away to the belt and out of the
//               picture with the hand that holds it; the fresh one comes back the same way
//   loader      a gun loaded shell by shell (FP_LOAD.ports) gets a carrier the support hand rides: once per shell it
//               comes up from the belt with a shell lying on the fingers, lays it in the loading port and thumbs it
//               home. The carrier is a moving part like a magazine (viewmodel.js followArm).
//   worker      a gun with neither (FP_WORK: crossbow, launchers, energy guns): the support hand goes to the belt and
//               comes up to the part that is loaded, on a carrier of its own, with what it loads in it: the rocket,
//               the bolt or the disc itself, a speed loader of cartridges, a grenade round, a power cell
import * as THREE from 'three';
import { FP_LOAD, FP_RELOAD, FP_WORK } from './viewmodel_config.js';
import { add, compact, cyl, lathe } from './weapon_geo.js';
import { handQuat } from './viewmodel_arms.js';

const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// Offset [x, y, z] (gun space, m) of a magazine `off` (0 seated .. 1 away) out of its well; md: the weapon's magDrop.
export function magPath(md, off, out = [0, 0, 0]) {
  const R = FP_RELOAD, a = Math.min(1, off / R.clearAt) * R.clear, b = smooth((off - R.clearAt) / (1 - R.clearAt));
  for (let i = 0; i < 3; i++) out[i] = md[i] * a + R.away[i] * b;
  return out;
}

// Where the shell carrier is `f` (0..1) through the loading of one shell: out = [x, y, z] (gun space); returns the
// share of the way the shell has gone into the tube (it is drawn while this is under 1).
export function loadPath(port, f, out = [0, 0, 0]) {
  const L = FP_LOAD, up = smooth(f / L.reach), push = smooth((f - L.reach) / (L.home - L.reach)), back = smooth((f - L.home) / (1 - L.home));
  for (let i = 0; i < 3; i++) {
    const at = port[i] + L.seat[i] + L.push[i] * push;
    out[i] = (port[i] + L.from[i]) * (1 - up) + at * up;
    out[i] += (port[i] + L.from[i] - out[i]) * back;
  }
  return push;
}

let hull = null;
function shellMesh(M) {
  const g = new THREE.Group(), S = FP_LOAD.shell;
  hull = hull || new THREE.MeshStandardMaterial({ color: S.color, roughness: 0.55, metalness: 0 });
  add(g, lathe([[0, -S.len / 2], [S.r * 0.86, -S.len / 2], [S.r, -S.len / 2 + 0.004], [S.r, S.len / 2 - S.head]], 14), hull, 0, 0, 0, -Math.PI / 2);
  add(g, lathe([[S.r, S.len / 2 - S.head], [S.r * 1.04, S.len / 2 - 0.002], [S.r * 1.1, S.len / 2 - 0.0015], [S.r * 1.1, S.len / 2], [0, S.len / 2]], 14), M.brass || hull, 0, 0, 0, -Math.PI / 2);
  g.traverse((o) => { o.frustumCulled = false; });
  return compact(g);
}

// The loading port of view model w (gun space), or null for a weapon that is not loaded shell by shell.
export const loadPort = (w) => FP_LOAD.ports[w.serviceId || w.holdId] || null;

// Gives w its shell carrier (before its arms are attached): parts.loader, and the support hand's pose on it.
export function mountLoader(w, M) {
  const port = loadPort(w);
  if (!port || !w.hands || !w.hands.l) return;
  const part = new THREE.Group();
  part.name = 'loader';
  part.add(shellMesh(M));
  part.visible = false;
  w.loader = { part, port, at: [0, 0, 0] };
  w.follow = { ...w.follow, l: { part: 'loader', pose: FP_LOAD.pose, grip: 'shell' } };
  keepLoader(w);
}

// The carrier back on the gun after its model was replaced by a more detailed one (viewmodel.js rebase).
export function keepLoader(w) {
  if (w.worker) {
    if (w.worker.part.parent !== w.group) w.group.add(w.worker.part);
    w.parts.worker = w.worker.part;
  }
  if (!w.loader) return;
  if (w.loader.part.parent !== w.group) w.group.add(w.loader.part);
  w.parts.loader = w.loader.part;
}

// Once a frame: the carrier on its path. f: share of the current shell's loading (0..1), on: a shell is being loaded.
export function stepLoader(w, f, on) {
  const L = w.loader, p = L.part;
  const pushed = loadPath(L.port, on ? f : 0, L.at);
  p.position.set(L.at[0], L.at[1], L.at[2]);
  p.visible = on && f > FP_LOAD.show && pushed < FP_LOAD.gone;
}

// Where the working hand's carrier is `f` (0..1) through a reload, for a loaded part at `at` (gun space): out =
// [x, y, z]; returns the share of the support hand that is on the carrier (0: on the fore-end). c: the weapon's FP_WORK
// entry.
export function workPath(at, c, f, out = [0, 0, 0]) {
  const W = FP_WORK, off = c.off || W.off;
  if (!(f >= 0)) { for (let i = 0; i < 3; i++) out[i] = at[i] + off[i] + W.from[i]; return 0; }
  const up = smooth((f - W.rise) / (c.home - W.reach - W.rise)), push = smooth((f - c.home + W.reach) / W.reach);
  for (let i = 0; i < 3; i++) out[i] = at[i] + off[i] + W.from[i] * (1 - up) + W.push[i] * (push - 1);
  return smooth(f / W.leave) * (1 - smooth((f - c.home - W.stay) / W.back));
}

const _box = new THREE.Box3(), _mid = new THREE.Vector3(), _inv = new THREE.Matrix4();
let dark = null;
const _v = new THREE.Vector3(), HELD_AT = [0, 0, -0.012]; // a made thing: its middle a little ahead of the hand that is closed round it
const _q = new THREE.Quaternion(), _x = new THREE.Vector3();

// The thing in the working hand as the hand fit sees it (viewmodel_hand_pose.js itemOcc): r, half: its radius and half
// length, flat: half its width when it is a plate; lying down the gun (-z), in the axes of a left hand in `pose`.
export function heldShape(pose, r, half, flat = 0) {
  handQuat(_q, pose[6], pose[7], pose[8], pose[9], pose[10], pose[11], -1);
  const x = _x.set(1, 0, 0).applyQuaternion(_q).z, y = _v.set(0, 0, -1).applyQuaternion(_q).z; // gun -z on the hand's X and on its fingers
  const l = Math.hypot(x, y) || 1;
  return { r, half, flat, dir: [-x / l, -y / l] };
}
// ... of the loaded part itself: its size across and along the gun (bounding box half sizes hx, hy, hz).
export function partShape(pose, hx, hy, hz) {
  const W = FP_WORK, thin = Math.min(hx, hy), flat = Math.max(hx, hy) > thin * W.flat;
  return heldShape(pose, Math.min(W.part[1], Math.max(W.part[0], thin)), hz, flat ? Math.max(hx, hy) : 0);
}
// What the working hand brings (FP_WORK held), drawn in the carrier's frame. 'part': the loaded part itself, placed so
// that it meets the gun's own exactly when the hand arrives; else a small model lying where the fingers hold it.
function heldItem(kind, part, home, M, lead = 0) {
  if (kind === 'part') {
    const g = part.clone(true);
    g.visible = true; // the gun's own part is hidden while the gun is empty
    part.updateWorldMatrix(true, false);
    g.matrix.copy(_inv).multiply(part.matrixWorld);
    g.matrix.elements[12] -= home[0]; g.matrix.elements[13] -= home[1]; g.matrix.elements[14] -= home[2];
    g.matrix.decompose(g.position, g.quaternion, g.scale);
    // in the gun at the end of the hand's way; until the last stretch it lies in the hand, by its middle
    g.userData.seat = g.position.clone();
    g.userData.hand = g.position.clone().sub(_mid).add(_v.set(home[0], home[1], home[2] - lead));
    g.traverse((o) => { o.frustumCulled = false; });
    return g;
  }
  const g = new THREE.Group(), brass = (M && M.brass) || hull || (hull = new THREE.MeshStandardMaterial({ color: 0xb08d3c, roughness: 0.4, metalness: 0.9 }));
  dark = dark || new THREE.MeshStandardMaterial({ color: 0x1c1d1f, roughness: 0.6, metalness: 0.2 });
  if (kind === 'loader') { // six cartridges in a speed loader, bullets forward
    add(g, cyl(0.0185, 0.0185, 0.009, 18, 'z'), dark, 0, 0, 0.014);
    add(g, cyl(0.006, 0.0075, 0.012, 12, 'z'), dark, 0, 0, 0.024);
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3, x = Math.cos(a) * 0.0118, y = Math.sin(a) * 0.0118;
      add(g, cyl(0.0048, 0.0048, 0.024, 8, 'z'), brass, x, y, 0);
      add(g, cyl(0.0022, 0.0046, 0.009, 8, 'z'), dark, x, y, -0.0165);
    }
  } else if (kind === 'round') { // a 40 mm grenade round
    add(g, cyl(0.02, 0.02, 0.05, 16, 'z'), dark, 0, 0, 0.02);
    add(g, cyl(0.0204, 0.0204, 0.006, 16, 'z'), brass, 0, 0, 0.042);
    add(g, lathe([[0, -0.052], [0.009, -0.049], [0.017, -0.036], [0.02, -0.018], [0.02, -0.005]], 16), brass, 0, 0, 0, -Math.PI / 2);
  } else { // a power cell
    add(g, cyl(0.021, 0.021, 0.075, 16, 'z'), dark, 0, 0, 0);
    add(g, cyl(0.0216, 0.0216, 0.012, 16, 'z'), brass, 0, 0, -0.02);
    add(g, cyl(0.012, 0.012, 0.006, 12, 'z'), brass, 0, 0, -0.04);
  }
  compact(g); // one mesh per material: two draw calls while it is shown
  g.position.set(HELD_AT[0], HELD_AT[1], HELD_AT[2]);
  g.traverse((o) => { o.frustumCulled = false; });
  return g;
}

// A plate lies on the fingers, which stay nearly straight under it, with the thumb over its edge.
const FLAT = { start: [0.08, 0.12, 0.08], thumb: { fixed: [0.72, 0.52, -0.46], toward: [-0.3, 0.3, -1], curls: [0.25, 0.3] } };
// Gives w its working-hand carrier (before its arms are attached), if FP_WORK has the weapon and it has a support hand.
export function mountWorker(w, M) {
  const c = FP_WORK.weapons[w.holdId];
  let part = c && w.hands && w.hands.l ? w.parts[c.part] : null;
  if (Array.isArray(part)) part = part[0];
  if (!part || w.loader || w.parts.mag) return;
  w.group.updateWorldMatrix(true, true);
  _box.setFromObject(part).getCenter(_mid).applyMatrix4(_inv.copy(w.group.matrixWorld).invert());
  const carrier = new THREE.Group(), off = c.off || FP_WORK.off;
  carrier.name = 'worker';
  // where the hand works: the middle of the part, no further along the gun than a hand reaches (FP_WORK.near, far)
  const reach = Math.max(FP_WORK.near, w.hip ? FP_WORK.far - w.hip[2] - off[2] : -Infinity);
  w.worker = { part: carrier, cfg: c, at: c.at ? c.at.slice() : [_mid.x, _mid.y, Math.max(_mid.z, reach)], pos: [0, 0, 0], held: null, src: part, M: null };
  w.worker.M = M;
  // at the belt from the start: the hand's hold on the carrier is fitted there, clear of the gun
  workPath(w.worker.at, c, -1, w.worker.pos);
  carrier.position.set(w.worker.pos[0], w.worker.pos[1], w.worker.pos[2]);
  carrier.updateMatrix();
  // the hand is closed round what it brings: a made thing, or the loaded part itself, held behind its middle
  let shape = null;
  if (c.held === 'part') {
    const hx = (_box.max.x - _box.min.x) / 2, hy = (_box.max.y - _box.min.y) / 2, hz = (_box.max.z - _box.min.z) / 2;
    shape = partShape(FP_WORK.pose, hx, hy, hz);
    w.worker.lead = Math.min(FP_WORK.lead, hz / 2);
  } else if (FP_WORK.items[c.held]) shape = heldShape(FP_WORK.pose, FP_WORK.items[c.held][0], FP_WORK.items[c.held][1]);
  if (shape && w.worker.lead) shape.half += w.worker.lead;
  w.follow = { ...w.follow, l: { part: 'worker', pose: FP_WORK.pose, grip: c.grip || (shape ? 'hold' : 'cup'), tweak: shape ? { item: shape, ...(shape.flat ? FLAT : null) } : undefined } };
  keepLoader(w);
}

// The held thing is drawn while the hand brings it: from the belt until it is in the gun.
export const heldShown = (c, f) => f >= FP_WORK.rise * 0.5 && f < c.home;

// Once a frame: the carrier on its path; f: share of the reload, or -1 when there is none. Returns the hand's share.
export function stepWorker(w, f) {
  const K = w.worker, k = workPath(K.at, K.cfg, f, K.pos);
  K.part.position.set(K.pos[0], K.pos[1], K.pos[2]);
  // what the hand brings is made at the weapon's first reload and is in the scene only while it is shown
  const shown = !!K.cfg.held && heldShown(K.cfg, f);
  if (shown && !K.held) {
    const off = K.cfg.off || FP_WORK.off;
    w.group.updateWorldMatrix(true, true);
    _box.setFromObject(K.src).getCenter(_mid).applyMatrix4(_inv.copy(w.group.matrixWorld).invert());
    K.held = heldItem(K.cfg.held, K.src, [K.at[0] + off[0], K.at[1] + off[1], K.at[2] + off[2]], K.M, K.lead || 0);
  }
  if (K.held) {
    if (shown && K.held.parent !== K.part) K.part.add(K.held);
    else if (!shown && K.held.parent) K.held.parent.remove(K.held);
    const u = K.held.userData;
    if (shown && u.seat) K.held.position.lerpVectors(u.hand, u.seat, smooth((f - K.cfg.home + 2 * FP_WORK.reach) / (2 * FP_WORK.reach)));
  }
  if (K.cfg.show && f >= K.cfg.home) {
    const p = w.parts[K.cfg.part];
    if (p && !Array.isArray(p)) p.visible = true;
  }
  return k;
}
