// What the support hand does in a reload (first-person view model):
//   magPath     a magazine drawn out of its well goes down clear of it, then away to the belt and out of the
//               picture with the hand that holds it; the fresh one comes back the same way
//   loader      a gun loaded shell by shell (FP_LOAD.ports) gets a carrier the support hand rides: once per shell it
//               comes up from the belt with a shell lying on the fingers, lays it in the loading port and thumbs it
//               home. The carrier is a moving part like a magazine (viewmodel.js followArm).
import * as THREE from 'three';
import { FP_LOAD, FP_RELOAD } from './viewmodel_config.js';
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
