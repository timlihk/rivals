// Wheel face designs for props_wheels.js, in the wheel frame (axle z, outer face +z) for a rim of bead
// radius R inside a tyre of width w. Each style gives the face outline and its see-through holes
// (vehicle_wheel_geo.js holedFace), the dish z(rho), hole wall depth, finish, lug nuts and the centre
// piece, plus what shows through the holes (a brake disc and caliper, a painted steel centre, a drum).
import { ring, ellipseAt, spokeWindow } from './vehicle_wheel_geo.js';

export const STYLES = ['alloy5', 'alloy10', 'steel', 'cap', 'truck'];
// Finishes: sRGB colour, roughness, metalness.
export const FINISH = {
  silver: { c: [0.54, 0.55, 0.56], rough: 0.32, metal: 0.44 },
  gunmetal: { c: [0.4, 0.41, 0.44], rough: 0.33, metal: 0.42 },
  black: { c: [0.095, 0.095, 0.1], rough: 0.42, metal: 0.22 },
  paintsilver: { c: [0.47, 0.48, 0.49], rough: 0.42, metal: 0.32 },
  plastic: { c: [0.58, 0.59, 0.6], rough: 0.42, metal: 0.28 },
  white: { c: [0.74, 0.73, 0.69], rough: 0.5, metal: 0.08 },
};
const DEFAULT_FINISH = { alloy5: 'silver', alloy10: 'gunmetal', steel: 'paintsilver', cap: 'plastic', truck: 'white' };
export function finishOf(style, name) { return FINISH[name] || FINISH[DEFAULT_FINISH[style]]; }
export function styleOf(s) { return STYLES.includes(s) ? s : 'alloy5'; }

// Smooth (cosine-eased) interpolation through [[u, value]...] knots, u ascending; held flat outside.
export function knots(tab) {
  return (u) => {
    if (u <= tab[0][0]) return tab[0][1];
    for (let i = 1; i < tab.length; i++) {
      const [u1, v1] = tab[i], [u0, v0] = tab[i - 1];
      if (u <= u1) { const t = (u - u0) / (u1 - u0); return v0 + (v1 - v0) * (0.5 - 0.5 * Math.cos(Math.PI * t)); }
    }
    return tab[tab.length - 1][1];
  };
}

// Concave alloy dish: z falls from the lip (zl at the face edge) by `dish` to the flat hub (u < uh).
export function alloyDish(Rf, zl, dish, uh = 0.42) {
  return (x, y) => {
    const u = Math.max(uh, Math.min(1, Math.hypot(x, y) / Rf));
    return zl - dish * (1 - u * u) / (1 - uh * uh);
  };
}
const radial = (Rf, f) => (x, y) => f(Math.hypot(x, y) / Rf);

// Face geometry spec for a style: { outer, holes, zf, depth, hubZ, nuts: { n, pcd, rad, h }, centre,
// behind: 'disc' | 'drum' | 'paint' }. centre: profile for the centre cap or hub nose ([[rho, z]...]).
export function faceSpec(style, R, w) {
  const Rf = R * 0.965, zl = w * 0.395;
  if (style === 'alloy10') {
    const n = 10, hw = (rho) => R * (0.05 - 0.016 * (rho / Rf)), zf = alloyDish(Rf, zl, w * 0.1, 0.4);
    const holes = [];
    for (let k = 0; k < n; k++) { const a = Math.PI / 2 + (k * 2 * Math.PI) / n; holes.push(spokeWindow(a, a + (2 * Math.PI) / n, R * 0.43, R * 0.9, hw, 2)); }
    return { outer: ring(Rf, 20, Math.PI / 20), holes, zf, depth: 0.026, hubZ: zf(0, 0), nuts: { n: 5, pcd: R * 0.27, rad: 0.0105, h: 0.017 }, centre: capProfile(R * 0.15, zf(0, 0)), behind: 'disc' };
  }
  if (style === 'steel') {
    const zc = zl - w * 0.3, zf = radial(Rf, knots([[0.4, zc], [0.52, zc + w * 0.1], [0.8, zc + w * 0.18], [0.92, zl - w * 0.03], [1, zl]]));
    const holes = [ring(R * 0.11, 8, Math.PI / 8)];
    for (let k = 0; k < 6; k++) holes.push(ellipseAt(R * 0.66, Math.PI / 2 + (k * Math.PI) / 3, R * 0.075, R * 0.115, 8));
    return { outer: ring(Rf, 20, Math.PI / 20), holes, zf, depth: 0.006, hub: [10, R * 0.4], hubZ: zc, nuts: { n: 5, pcd: R * 0.27, rad: 0.0105, h: 0.016 }, centre: null, behind: 'disc', bore: R * 0.11 };
  }
  if (style === 'cap') {
    const zf = radial(Rf, knots([[0, zl + w * 0.045], [0.35, zl + w * 0.042], [0.78, zl + w * 0.025], [1, zl - w * 0.005]]));
    const holes = [], n = 10, hw = (rho) => R * (0.045 + 0.02 * (rho / Rf));
    for (let k = 0; k < n; k++) { const a = Math.PI / 2 + (k * 2 * Math.PI) / n; holes.push(spokeWindow(a, a + (2 * Math.PI) / n, R * 0.48, R * 0.86, hw, 2)); }
    return { outer: ring(Rf * 1.01, 20, Math.PI / 20), holes, zf, depth: 0.012, hub: [10, R * 0.4], hubZ: zf(0, 0), nuts: { n: 4, pcd: R * 0.3, rad: 0.0095, h: 0.008 }, centre: capProfile(R * 0.17, zf(0, 0) - 0.002), behind: 'paint' };
  }
  if (style === 'truck') {
    const zc = zl - w * 0.42, zf = radial(Rf, knots([[0.42, zc], [0.55, zc + w * 0.05], [0.86, zl - w * 0.08], [1, zl]]));
    const holes = [];
    for (let k = 0; k < 6; k++) holes.push(ellipseAt(R * 0.69, Math.PI / 6 + (k * Math.PI) / 3, R * 0.085, R * 0.15, 8));
    return { outer: ring(Rf, 24, Math.PI / 24), holes, zf, depth: 0.008, hub: [10, R * 0.4], hubZ: zc, nuts: { n: 8, pcd: R * 0.5, rad: 0.016, h: 0.026 }, centre: hubNose(R, zc), behind: 'drum' };
  }
  // alloy5: five Y-spokes, each splitting into two arms at the outer half
  const n = 5, hw = (rho) => R * (0.075 + 0.15 * Math.pow(rho / Rf, 2)), zf = alloyDish(Rf, zl, w * 0.13), holes = [];
  for (let k = 0; k < n; k++) {
    const a = Math.PI / 2 + (k * 2 * Math.PI) / n;
    holes.push(spokeWindow(a, a + (2 * Math.PI) / n, R * 0.44, R * 0.91, hw, 3));
    holes.push(ySlot(a, R));
  }
  return { outer: ring(Rf, 20, Math.PI / 20), holes, zf, depth: 0.03, hubZ: zf(0, 0), nuts: { n: 5, pcd: R * 0.27, rad: 0.0105, h: 0.017 }, centre: capProfile(R * 0.15, zf(0, 0)), behind: 'disc' };
}

// The slot that splits a Y-spoke at angle a into two arms (a thin triangle, apex towards the hub).
function ySlot(a, R) {
  const at = (rho, d) => [Math.cos(a + d) * rho, Math.sin(a + d) * rho];
  return [at(R * 0.6, 0), at(R * 0.9, 0.075), at(R * 0.915, 0), at(R * 0.9, -0.075)];
}

// Centre cap of radius rc on a hub face at z: a short rim, then a low dome.
function capProfile(rc, z) {
  return [[rc, z - 0.004], [rc, z + 0.006, true], [rc * 0.8, z + 0.011], [0, z + 0.015]];
}
// Truck hub nose: flange, then the hub barrel and its domed grease cap standing out of the dished disc.
function hubNose(R, z) {
  return [[R * 0.4, z - 0.002], [R * 0.4, z + 0.012, true], [R * 0.25, z + 0.016, true], [R * 0.23, z + 0.08, true], [0, z + 0.1]];
}

// Rim lip and barrel (inner surface seen through the holes), walking from the inboard end of the
// barrel up over the lip so the surfaces face the axle and the viewer.
export function rimProfile(R, w) {
  return [[R * 0.93, -w * 0.4], [R * 0.945, w * 0.33], [R * 0.975, w * 0.4, true], [R * 1.035, w * 0.425], [R * 1.075, w * 0.385]];
}
