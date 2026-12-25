// Variable-power precision rifle scope (5-25x56 class) with rings (sniper, railgun): objective bell with a
// sunshade and a smooth flare, 34 mm main tube, turret saddle with elevation / windage turrets and a side
// parallax wheel, power ring with a throw lever and rubber band, fast-focus eyepiece with a rubber eye
// guard; two-piece rings with cap screws on rail clamps. Coated glass: domed objective with a recessed
// second element behind a retaining ring in a dark sunshade.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { add, box, cyl, finish, lathe, profile, section, side } from './weapon_geo.js';
import { FIN, hd } from './weapon_kit.js';
import { RS, capScrew, orient, rbx, ribbed, ticks } from './weapon_long_parts.js';

const TUBE = 0.017; // 34 mm main tube
const BELL = 0.0325; // 65 mm objective bell

// Layout along z from the call's zFront / zRear / ring positions.
function layout(zF, zR, ringZ) {
  const L = zR - zF, ss = L > 0.33 ? 0.032 : 0.02;
  const bellEnd = zF + ss + 0.028, ez = zR - 0.095;
  const flareEnd = Math.min(bellEnd + 0.075, ringZ[0] - 0.012);
  const tz = (ringZ[0] + ringZ[1]) / 2;
  return { L, ss, bellEnd, flareEnd, ez, tz, lensZ: zF + ss + 0.007 };
}

function bodyProfile(zF, zR, o) {
  const p = [
    [0.0293, zF], [0.0313, zF + 0.0005], [0.0318, zF + 0.002], [0.0318, zF + o.ss], [BELL, zF + o.ss + 0.0004], [BELL, o.bellEnd],
  ];
  const n = hd() ? 12 : 6;
  for (let i = 1; i <= n; i++) {
    const t = i / n, k = (1 - Math.cos(Math.PI * t)) / 2;
    p.push([BELL + (TUBE - BELL) * k, o.bellEnd + (o.flareEnd - o.bellEnd) * t]);
  }
  const e = o.ez;
  p.push(
    [TUBE, e], [0.0178, e + 0.004], [0.0192, e + 0.01], [0.0196, e + 0.013], [0.0188, e + 0.014], [0.0188, e + 0.016],
    [0.0206, e + 0.017], [0.0208, e + 0.019], [0.0208, e + 0.041], [0.0206, e + 0.043], [0.0188, e + 0.044], [0.0188, e + 0.046],
    [0.0197, e + 0.048], [0.0204, e + 0.058], [0.0198, e + 0.06], [0.0198, e + 0.078], [0.0204, e + 0.08],
  );
  return p;
}

// Objective: dark sunshade interior, retaining ring, domed front element and a recessed second element.
function objective(g, M, zF, axisY, o) {
  const lz = o.lensZ;
  add(g, lathe([[0.0293, lz - 0.003], [0.0293, zF]], RS(48)), M.black, 0, axisY, 0);
  add(g, lathe([[0.0257, lz + 0.0004], [0.0257, lz - 0.0026], [0.0293, lz - 0.0026]], RS(48)), M.anod, 0, axisY, 0);
  // Recessed annulus leaves a clear optical path through the centre.
  add(g, lathe([[0.015, lz + 0.016], [0.026, lz + 0.016]], RS(32)), M.black, 0, axisY, 0);
  const front = lathe([[0, lz - 0.0024], [0.012, lz - 0.0019], [0.02, lz - 0.001], [0.0258, lz]], RS(48));
  const back = lathe([[0, lz + 0.009], [0.012, lz + 0.0094], [0.0215, lz + 0.0102]], RS(32));
  const objectiveGlass = M.scopeLens.clone();
  objectiveGlass.opacity = .22; objectiveGlass.depthWrite = false;
  const lens = add(g, mergeGeometries([front, back], false), objectiveGlass, 0, axisY, 0);
  lens.userData.keep = true;
}

// Eyepiece: dark optical baffle, ribbed power-ring band with throw lever, fast-focus ring, rubber eye guard, convex ocular glass.
function eyepiece(g, M, zR, axisY, o) {
  const e = o.ez;
  add(g, lathe([[0.0165, zR - 0.034], [0.0165, zR - 0.0075]], RS(32)), M.black, 0, axisY, 0);
  add(g, lathe([[0.013, zR - 0.022], [0.0165, zR - 0.022]], RS(28)), M.black, 0, axisY, 0);
  add(g, hd() ? ribbed(0.0216, 0.0007, 30, 0.018) : lathe([[0.0214, 0], [0.0214, 0.018]], RS(48)), M.rubber, 0, axisY, e + 0.021);
  add(g, rbx(0.007, 0.007, 0.012, 0.0018), M.anod, 0.015, axisY + 0.015, e + 0.03, 0, 0, -Math.PI / 4);
  add(g, rbx(0.005, 0.013, 0.011, 0.0018), M.anod, 0.019, axisY + 0.019, e + 0.03, 0, 0, -Math.PI / 4);
  add(g, hd() ? ribbed(0.0213, 0.0006, 40, 0.016) : lathe([[0.0211, 0], [0.0211, 0.016]], RS(48)), M.anod, 0, axisY, e + 0.061);
  add(g, lathe([
    [0.0201, zR - 0.016], [0.0216, zR - 0.0145], [0.0222, zR - 0.01], [0.0224, zR - 0.004], [0.0219, zR - 0.0006],
    [0.0208, zR], [0.0192, zR - 0.0004], [0.0185, zR - 0.003], [0.0183, zR - 0.006],
  ], RS(48)), M.rubber, 0, axisY, 0);
  const geo = lathe([[0.0184, zR - 0.0078], [0.0135, zR - 0.0062], [0.007, zR - 0.0050], [0, zR - 0.0046]], RS(40));
  // depth behind the eye lens: a stepped field stop down the tube and a retaining ring that catch the light,
  // so the glass shows parallax against them instead of reading as a flat disc (same material as the tube)
  add(g, lathe([[0.0118, zR - 0.0215], [0.0128, zR - 0.0205], [0.0163, zR - 0.0205]], RS(28)), M.anod, 0, axisY, 0);
  add(g, lathe([[0.0186, zR - 0.0072], [0.0177, zR - 0.0066], [0.0177, zR - 0.0082]], RS(40)), M.anod, 0, axisY, 0);
  const ocular = add(g, geo, M.scopeLens.clone());
  ocular.position.set(0, axisY, 0);
  ocular.userData.keep = true;
  return ocular;
}

// One turret on `axis`, base on the saddle at `at`: collar, numbered dial skirt, ribbed grip, cap.
function turret(g, M, axis, at, s = 1) {
  const mat = M.anod, part = (geo, z = 0) => add(g, orient(geo, axis), mat, ...offset(axis, at, z));
  part(lathe([[0.0138 * s, 0], [0.0138 * s, 0.004], [0.0132 * s, 0.0045]], RS(40)));
  part(lathe([[0.0146 * s, 0.0045], [0.016 * s, 0.0055], [0.016 * s, 0.0125], [0.0152 * s, 0.0132]], RS(48)));
  const grip = 0.011 * s;
  if (hd()) part(ribbed(0.0163 * s, 0.0008, 36, grip), 0.0132);
  else part(finish(cyl(0.0162 * s, 0.0162 * s, grip, RS(40), 'z'), FIN.knurl, 'z'), 0.0132 + grip / 2);
  const t = 0.0132 + grip;
  part(lathe([[0.016 * s, t], [0.0158 * s, t + 0.0014], [0.0142 * s, t + 0.0022], [0.0102 * s, t + 0.0022], [0.0098 * s, t + 0.0014], [0, t + 0.0014]], RS(40)));
  if (!hd()) return;
  ticks(g, M.stainless, axis, at, 0.0161 * s, 40, 5, 0.006, 0.0028, 0.005);
  capScrew(g, M, mat, axis, ...offset(axis, at, t + 0.0016), 0.0034 * s);
}

function offset(axis, at, d) {
  const [x, y, z] = at;
  if (axis === 'y') return [x, y + d, z];
  if (axis === 'x') return [x + d, y, z];
  if (axis === '-x') return [x - d, y, z];
  return [x, y, z + d];
}

// Side parallax / focus knob: collar, large ribbed wheel close to the saddle, hub with a yardage scale.
function parallax(g, M, at) {
  const part = (geo, d) => add(g, orient(geo, '-x'), M.anod, ...offset('-x', at, d));
  part(lathe([[0.0125, 0], [0.0125, 0.0045], [0.012, 0.005]], RS(40)), 0);
  part(hd() ? ribbed(0.0245, 0.0009, 48, 0.008) : cyl(0.0245, 0.0245, 0.008, RS(40), 'z').translate(0, 0, 0.004), 0.005);
  part(lathe([[0.0225, 0.013], [0.0135, 0.0134], [0.0125, 0.0142], [0.0125, 0.024], [0.0118, 0.025], [0, 0.025]], RS(40)), 0);
  if (!hd()) return;
  ticks(g, M.stainless, '-x', at, 0.0126, 24, 4, 0.0145, 0.0018, 0.003);
  capScrew(g, M, M.anod, '-x', ...offset('-x', at, 0.0253), 0.0032);
}

// Saddle housing around the erector: rounded box section with chamfered ends, blended into the tube.
function saddle(g, M, axisY, tz) {
  const sec = [[-0.0205, -0.016, 0.012], [0.0205, -0.016, 0.012], [0.0205, 0.0205, 0.008], [-0.0205, 0.0205, 0.008]];
  const frame = profile(sec), opening = new THREE.Path();
  opening.absarc(0,0,TUBE*.77,0,Math.PI*2,true);
  frame.holes.push(opening);
  add(g, section(frame, tz - 0.028, tz + 0.028, 0.0028, 2), M.anod, 0, axisY, 0);
  for (const sg of [-1, 1]) add(g, lathe(sg < 0 ? [[TUBE, tz - 0.036], [0.0196, tz - 0.0285]] : [[0.0196, tz + 0.0285], [TUBE, tz + 0.036]], RS(48)), M.anod, 0, axisY, 0);
  turret(g, M, 'y', [0, axisY + 0.0202, tz]);
  turret(g, M, 'x', [0.0202, axisY, tz]);
  parallax(g, M, [-0.0202, axisY, tz]);
  if (hd()) add(g, box(0.0006, 0.0007, 0.004), M.stainless, 0, axisY + 0.0211, tz - 0.0155);
}

// Two-piece rings: band split at the axis with top relief flat, screw ears, pedestal and rail clamp with cross bolt + washer.
function rings(g, M, railY, axisY, ringZ) {
  const d = M.anod;
  for (const z of ringZ) {
    add(g, lathe([[TUBE + 0.0002, z - 0.0085], [0.0192, z - 0.0085], [0.0199, z - 0.0078], [0.0199, z + 0.0078], [0.0192, z + 0.0085], [TUBE + 0.0002, z + 0.0085]], RS(48)), d, 0, axisY, 0);
    add(g, rbx(0.012, 0.0024, 0.014, 0.0008), d, 0, axisY + 0.0195, z);
    for (const sx of [-1, 1]) {
      add(g, rbx(0.009, 0.009, 0.017, 0.0016), d, sx * 0.0205, axisY, z);
      if (hd()) for (const dz of [-0.0042, 0.0042]) capScrew(g, M, M.anod, 'y', sx * 0.0215, axisY + 0.0057, z + dz, 0.0019);
    }
    for (const sx of [-1,1]) add(g, box(.009,.0007,.0172), M.black, sx*.0205, axisY, z);
    const top = axisY - 0.0175;
    add(g, side([[z - 0.0115, railY + 0.002], [z + 0.0115, railY + 0.002], [z + 0.0085, top, 0.004], [z + 0.0085, axisY - 0.008], [z - 0.0085, axisY - 0.008], [z - 0.0085, top, 0.004]], 0.024, 0.0018), d);
    add(g, rbx(0.029, 0.0105, 0.023, 0.0018), d, 0, railY - 0.0022, z);
    add(g, orient(lathe([[0, 0], [0.0054, 0], [0.0054, 0.0012], [0.0047, 0.0014], [0.0047, 0.0044], [0.0042, 0.005], [0, 0.005]], 6), 'x'), M.anod, 0.0145, railY - 0.003, z);
    add(g, orient(lathe([[0, 0], [0.0042, 0], [0.0042, 0.0026], [0.0036, 0.0032], [0, 0.0032]], RS(16)), '-x'), M.anod, -0.0145, railY - 0.003, z);
  }
}

// Returns { axisY, ocular, lensZ }: ocular is the eyepiece glass (its material is per scope so the view
// model can fade it in ADS); lensZ is the objective lens position (where the scope glints).
export function rifleScope(g, M, railY, axisY, zFront, zRear, ringZ) {
  const o = layout(zFront, zRear, ringZ);
  add(g, lathe(bodyProfile(zFront, zRear, o), RS(64)), M.anod, 0, axisY, 0);
  objective(g, M, zFront, axisY, o);
  saddle(g, M, axisY, o.tz);
  rings(g, M, railY, axisY, ringZ);
  const ocular = eyepiece(g, M, zRear, axisY, o);
  return { axisY, ocular, lensZ: o.lensZ };
}
