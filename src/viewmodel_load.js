// What the support hand does in a reload (first-person view model):
//   magPath     a magazine drawn out of its well goes down clear of it, then away to the belt and out of the
//               picture with the hand that holds it; the fresh one comes back the same way
//   loader      a gun loaded shell by shell (FP_LOAD.ports) gets a carrier the support hand rides: once per shell it
//               comes up from the belt with a shell lying on the fingers, lays it in the loading port and thumbs it
//               home. The carrier is a moving part like a magazine (viewmodel.js followArm).
//   worker      a gun with neither (FP_WORK: crossbow, launchers, energy guns): the support hand goes to the belt and
//               comes up to the part that is loaded, on a carrier of its own
import * as THREE from 'three';
import { FP_LOAD, FP_RELOAD, FP_WORK } from './viewmodel_config.js';
import { add, compact, lathe } from './weapon_geo.js';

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
// Gives w its working-hand carrier (before its arms are attached), if FP_WORK has the weapon and it has a support hand.
export function mountWorker(w) {
  const c = FP_WORK.weapons[w.holdId];
  let part = c && !w.serviceId && w.hands && w.hands.l ? w.parts[c.part] : null;
  if (Array.isArray(part)) part = part[0];
  if (!part || w.loader || w.parts.mag) return;
  w.group.updateWorldMatrix(true, true);
  _box.setFromObject(part).getCenter(_mid).applyMatrix4(_inv.copy(w.group.matrixWorld).invert());
  const carrier = new THREE.Group();
  carrier.name = 'worker';
  w.worker = { part: carrier, cfg: c, at: [_mid.x, _mid.y, Math.max(_mid.z, FP_WORK.near)], pos: [0, 0, 0] };
  w.follow = { ...w.follow, l: { part: 'worker', pose: FP_LOAD.pose, grip: 'shell' } };
  keepLoader(w);
}

// Once a frame: the carrier on its path; f: share of the reload, or -1 when there is none. Returns the hand's share.
export function stepWorker(w, f) {
  const K = w.worker, k = workPath(K.at, K.cfg, f, K.pos);
  K.part.position.set(K.pos[0], K.pos[1], K.pos[2]);
  if (K.cfg.show && f >= K.cfg.home) {
    const p = w.parts[K.cfg.part];
    if (p && !Array.isArray(p)) p.visible = true;
  }
  return k;
}
