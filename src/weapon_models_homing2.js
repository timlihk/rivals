// HORNET POD parts (weapon_models_homing.js builds the pod): hooded lock display on its arm, battery /
// coolant unit under the front, and the four rocket noses (one mesh each, vertex-coloured, so each
// rocket is one draw call that the game can hide on its own).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { add, box, cyl, finish, lathe, rbox } from './weapon_geo.js';
import { FIN, R, hd } from './weapon_kit.js';
import { gadgetMats } from './weapon_models_ammo2.js';
import { cable, connector, mount, rbx, screw } from './weapon_hw.js';

// Display unit facing the shooter (S: x, y, z of the screen centre, tilt about x). Returns the screen
// mesh (its own material, kept out of compact()).
export function display(g, M, S, mat) {
  // arm from the housing top to the unit, with a friction knob at the pivot
  add(g, rbx(0.012, 0.03, 0.012, 0.003), M.anod, S.x, S.y - 0.026, S.z + 0.004);
  add(g, cyl(0.007, 0.007, 0.016, R(16), 'x'), M.park, S.x, S.y - 0.016, S.z + 0.004);
  if (hd()) add(g, finish(cyl(0.0075, 0.0075, 0.005, 24, 'x'), FIN.knurl, 'x'), M.park, S.x + 0.0105, S.y - 0.016, S.z + 0.004);
  let screen = null;
  mount(g, S.x, S.y, S.z, S.tilt, 0, 0, (s) => {
    add(s, rbox(0.058, 0.044, 0.016, 0.004), M.polymer, 0, 0, -0.002);
    add(s, rbx(0.046, 0.032, 0.002, 0.001), M.black, 0, 0.002, 0.0062);
    // sun hood round the top and sides, four bezel keys under the screen
    add(s, rbx(0.06, 0.003, 0.02, 0.001), M.polymer, 0, 0.0215, 0.012);
    for (const sx of [-1, 1]) add(s, rbx(0.003, 0.04, 0.02, 0.001), M.polymer, sx * 0.0285, 0.002, 0.012);
    for (let i = 0; i < 4; i++) add(s, cyl(0.0026, 0.0026, 0.002, R(10), 'z'), M.rubber, -0.015 + i * 0.01, -0.0175, 0.0065);
    if (hd()) for (const [x, y] of [[-0.025, 0.018], [0.025, 0.018], [-0.025, -0.018], [0.025, -0.018]]) screw(s, M, x, y, 0.006, 'z', 0.0016);
    screen = add(s, new THREE.PlaneGeometry(0.04, 0.027), mat, 0, 0.002, 0.0074);
    screen.userData.keep = true;
  });
  // cable from the display down to a connector on the housing top
  connector(g, M, [S.x - 0.022, S.y - 0.012, S.z + 0.012], [0, -0.5, 1], 0.004);
  cable(g, M.rubber, [[S.x - 0.022, S.y - 0.016, S.z + 0.024], [S.x - 0.026, S.y - 0.03, S.z + 0.03], [S.x - 0.022, S.y - 0.033, S.z + 0.05]], 0.0028, 12);
  return screen;
}

// Battery / coolant unit plugged into a receptacle at the front of the grip frame: knurled cap, label band.
export function bcu(g, M, W) {
  const y = -W - 0.02;
  add(g, rbx(0.03, 0.03, 0.022, 0.004), M.anod, 0, y + 0.003, -0.141);
  add(g, lathe([[0, -0.262], [0.012, -0.262], [0.0165, -0.258], [0.0165, -0.152]], R(28)), M.odGreen, 0, y, 0);
  const cap = lathe([[0.0166, -0.262], [0.0172, -0.261], [0.0172, -0.247], [0.0166, -0.246]], R(32));
  add(g, hd() ? finish(cap, FIN.knurl, 'z') : cap, M.park, 0, y, 0);
  add(g, lathe([[0.0167, -0.215], [0.0167, -0.185]], R(28)), gadgetMats(M).hazard, 0, y, 0);
  for (const z of [-0.236, -0.164]) add(g, cyl(0.019, 0.019, 0.006, R(24), 'z'), M.polymer, 0, y, z);
  add(g, box(0.004, 0.006, 0.07), M.anod, 0, -W - 0.003, -0.2);
}

// One rocket nose: white ogive with a dark seeker dome, red band, canards at hd. Vertex colours.
function rocketGeo() {
  const parts = [];
  const tint = (geo, c) => {
    const n = geo.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c[0]; a[i * 3 + 1] = c[1]; a[i * 3 + 2] = c[2]; }
    geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
    parts.push(geo);
  };
  tint(lathe([[0, -0.034], [0.004, -0.0335], [0.007, -0.031], [0.0085, -0.027]], R(20)), [0.04, 0.05, 0.06]);
  tint(lathe([[0.0085, -0.027], [0.013, -0.02], [0.018, -0.01], [0.0215, 0.002], [0.0225, 0.014]], R(24)), [0.86, 0.86, 0.82]);
  tint(lathe([[0.0225, 0.014], [0.0227, 0.015], [0.0227, 0.024], [0.0225, 0.025]], R(24)), [0.75, 0.12, 0.06]);
  tint(lathe([[0.0225, 0.025], [0.0225, 0.06]], R(24)), [0.86, 0.86, 0.82]);
  if (hd()) for (let i = 0; i < 4; i++) {
    const c = box(0.0015, 0.007, 0.012);
    c.translate(0, 0.0215, -0.004);
    c.rotateZ(Math.PI / 4 + (i * Math.PI) / 2);
    tint(c, [0.86, 0.86, 0.82]);
  }
  return mergeGeometries(parts, false);
}

const ROCKET_MAT = new WeakMap();
// Rocket noses at the given positions, in TUBES order; each a separate kept mesh (parts.rockets).
export function buildPodRockets(g, M, at) {
  let mat = ROCKET_MAT.get(M);
  if (!mat) { mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.05 }); ROCKET_MAT.set(M, mat); }
  const geo = rocketGeo();
  return at.map(([x, y, z]) => {
    const r = new THREE.Mesh(geo, mat);
    r.position.set(x, y, z);
    r.userData.keep = true;
    g.add(r);
    return r;
  });
}
