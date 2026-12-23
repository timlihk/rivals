// Micro red-dot sight (used by most weapons): housing, mount, coated windows and the emissive dot that
// weapon_markings.js keeps on the point of aim.
import * as THREE from 'three';
import { add, box, cyl, lathe, rbox, section, side, repeat } from './weapon_geo.js';
import { FIN, R, hd } from './weapon_kit.js';
import { finish } from './weapon_geo.js';

// Micro red dot (T-2 class) on a quick-detach riser. Optical axis at (0, axisY), centred at zc. Housing: a
// rounded-square body bored for the 20 mm lens tube, a front hood and a rear eyepiece ring, ribbed turret caps
// (elevation on top, windage right), a knurled battery cap and a ribbed brightness dial; the riser clamps the
// rail with a cross-bolt nut on the left and a throw lever on the right. The emissive dot sits on the axis
// just behind the front window (weapon_markings.js keeps it on the point of aim).
function body(g, M, axisY, zf, zr) {
  const d = M.anod, sh = new THREE.Shape();
  const hw = 0.0158, rr = 0.0085;
  sh.moveTo(-hw + rr, -hw); sh.lineTo(hw - rr, -hw); sh.quadraticCurveTo(hw, -hw, hw, -hw + rr); sh.lineTo(hw, hw - rr);
  sh.absarc(0, 0, hw * 1.04, Math.asin((hw - rr) / (hw * 1.04)), Math.PI - Math.asin((hw - rr) / (hw * 1.04)), false);
  sh.lineTo(-hw, -hw + rr); sh.quadraticCurveTo(-hw, -hw, -hw + rr, -hw);
  const bore = new THREE.Path(); bore.absarc(0, 0, 0.0119, 0, Math.PI * 2, true); sh.holes.push(bore);
  add(g, section(sh, zf + 0.004, zr - 0.004, 0.0016, 2), d, 0, axisY, 0);
  // hood and eyepiece ring with stepped chamfer lips; the bore is dark
  add(g, lathe([[0.0121, zf - 0.007], [0.0136, zf - 0.007], [0.0152, zf - 0.0056], [0.0157, zf - 0.003], [0.0157, zf + 0.0025], [0.0149, zf + 0.0055], [0.0121, zf + 0.0055]], R(40)), d, 0, axisY, 0);
  add(g, lathe([[0.0121, zr - 0.0055], [0.0148, zr - 0.0055], [0.0152, zr - 0.0022], [0.0148, zr + 0.0008], [0.0138, zr + 0.0024], [0.0128, zr + 0.0028], [0.0121, zr + 0.0026]], R(40)), d, 0, axisY, 0);
  add(g, lathe([[0.0119, zf - 0.007], [0.0119, zr + 0.0025]], R(32)), M.black, 0, axisY, 0);
  if (hd()) {
    // seam between the body and the hood, and the four screws holding the hood on
    add(g, lathe([[0.01565, zf + 0.0053], [0.0158, zf + 0.0056], [0.01565, zf + 0.0059]], R(40)), M.black, 0, axisY, 0);
    for (const [x, y] of [[0.011, 0.011], [-0.011, 0.011]]) add(g, cyl(0.0011, 0.0011, 0.0012, 10, 'z'), M.black, x, axisY + y, zf + 0.0062);
  }
}

function controls(g, M, axisY, zc) {
  const d = M.anod;
  // elevation (top) and windage (right): a boss with a ribbed protective cap
  add(g, cyl(0.0074, 0.0074, 0.004, R(28), 'y'), d, 0, axisY + 0.0165, zc - 0.002);
  add(g, finish(cyl(0.0066, 0.0062, 0.0075, R(32), 'y'), FIN.ribs, 'y'), d, 0, axisY + 0.0222, zc - 0.002);
  add(g, cyl(0.0074, 0.0074, 0.004, R(28), 'x'), d, 0.0165, axisY, zc - 0.002);
  add(g, finish(cyl(0.0066, 0.0062, 0.0075, R(32), 'x'), FIN.ribs, 'x'), d, 0.0222, axisY, zc - 0.002);
  // battery cap (right, forward) and brightness dial (left)
  add(g, finish(cyl(0.0083, 0.0083, 0.0055, R(36), 'x'), FIN.knurl, 'x'), d, 0.0185, axisY - 0.004, zc - 0.018);
  add(g, finish(cyl(0.0088, 0.0088, 0.006, R(36), 'x'), FIN.ribs, 'x'), d, -0.0188, axisY - 0.002, zc + 0.002);
  if (hd()) {
    add(g, box(0.0012, 0.0011, 0.009), M.black, 0, axisY + 0.026, zc - 0.002);
    add(g, box(0.0011, 0.009, 0.0012), M.black, 0.026, axisY, zc - 0.002);
    add(g, box(0.0012, 0.0011, 0.0095), M.black, 0.0213, axisY - 0.004, zc - 0.018);
    // brightness index dots
    repeat(6, (i) => add(g, box(0.0008, 0.0008, 0.0008), M.park, -0.0222, axisY - 0.002 + Math.cos(i * 0.5) * 0.0072, zc + 0.002 + Math.sin(i * 0.5) * 0.0072));
  }
}

function mount(g, M, railY, axisY, zc) {
  const d = M.anod, top = axisY - 0.0158, len = 0.046;
  // riser: tapered sides with a lightening cut, saddle under the body
  const prof = new THREE.Shape();
  prof.moveTo(zc - len / 2, railY + 0.0005); prof.lineTo(zc + len / 2, railY + 0.0005); prof.lineTo(zc + len / 2 - 0.004, top + 0.001);
  prof.lineTo(zc - len / 2 + 0.004, top + 0.001); prof.closePath();
  if (top - railY > 0.016) {
    const cut = new THREE.Path(), y0 = railY + 0.009, y1 = top - 0.004;
    cut.moveTo(zc - 0.011, y0); cut.lineTo(zc - 0.011, y1); cut.lineTo(zc + 0.011, y1); cut.lineTo(zc + 0.011, y0); cut.closePath();
    prof.holes.push(cut);
  }
  add(g, side(prof, 0.024, 0.0016, 2), d);
  add(g, side([[zc - len / 2 - 0.002, railY - 0.002, 0.001], [zc + len / 2 + 0.002, railY - 0.002, 0.001], [zc + len / 2 + 0.002, railY + 0.006, 0.002], [zc - len / 2 - 0.002, railY + 0.006, 0.002]], 0.031, 0.0015, 2), d);
  // clamp jaws under the rail lips, cross-bolt nut (left), throw lever (right)
  for (const sx of [-1, 1]) add(g, side([[zc - 0.018, railY - 0.006], [zc + 0.018, railY - 0.006], [zc + 0.018, railY + 0.001], [zc - 0.018, railY + 0.001]], 0.004, 0.0008), d, sx * 0.0135, 0, 0);
  add(g, cyl(0.0052, 0.0052, 0.004, 6, 'x'), M.park, -0.0175, railY + 0.001, zc + 0.006);
  add(g, side([[zc - 0.022, railY + 0.003, 0.003], [zc + 0.012, railY + 0.004, 0.004], [zc + 0.014, railY - 0.003, 0.003], [zc - 0.02, railY - 0.002, 0.002]], 0.004, 0.0009, 1), d, 0.0175, 0, 0);
  add(g, cyl(0.0042, 0.0042, 0.006, R(16), 'x'), M.park, 0.0172, railY + 0.001, zc + 0.006);
}

export function redDot(g, M, railY, axisY, zc) {
  const zf = zc - 0.026, zr = zc + 0.024;
  body(g, M, axisY, zf, zr);
  controls(g, M, axisY, zc);
  mount(g, M, railY, axisY, zc);
  // windows: front with a slight blue / amber coating and env reflection, rear plain
  // One optical surface. The slight crown bends the existing sky reflection.
  const glass = new THREE.CircleGeometry(0.0119, R(40));
  const normals = glass.attributes.normal, pos = glass.attributes.position;
  for (let i=0; i<pos.count; i++) {
    const nx = pos.getX(i)*11, ny = pos.getY(i)*11;
    normals.setXYZ(i,nx,ny,Math.sqrt(1-nx*nx-ny*ny));
  }
  const win = add(g,glass,M.lens,0,axisY,zf-.002);
  win.userData.keep = true; win.renderOrder = 5;
  // Retaining lip stays outside the original clear aperture.
  add(g,lathe([[.01195,zr-.003],[.0126,zr-.0028],[.0127,zr-.0019],[.01195,zr-.002]],R(36)),M.park,0,axisY,0);
  const dot = add(g, new THREE.CircleGeometry(0.00075, 12), M.dot, 0, axisY, zf - 0.0005);
  dot.userData.keep = true; dot.renderOrder = 6;
  return axisY;
}
