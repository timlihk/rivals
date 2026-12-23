// LONGBOW .338: bolt-action precision rifle. Round action with milled flats, ejection port and handle
// notch cut through the wall, recoil lug; fluted bolt with a swept handle, tactical knob and shroud;
// heavy contoured barrel with a three-port muzzle brake; lofted walnut sporter stock (raised comb,
// pistol grip, beavertail forend, checkered panels, recoil pad with spacer, sling studs); bottom metal,
// detachable box magazine with the top round showing; 5-25x56 class scope in two-piece rings.
import * as THREE from 'three';
import { add, box, compact, cyl, finish, lathe, section, side, sphere } from './weapon_geo.js';
import { FIN, hd } from './weapon_kit.js';
import { picatinny, rifleScope } from './weapon_parts.js';
import { RS, along, capScrew, flutedSection, rbx, ringSection } from './weapon_long_parts.js';
import { sniperBottomMetal, sniperMag, sniperStock } from './weapon_sniper_stock.js';

const DEG = Math.PI / 180;
const RCV = 0.0178, FLAT = 0.0158, BORE = 0.0093;

function action(g, M) {
  const b = M.blued, seg = RS(56);
  add(g, section(ringSection(RCV, BORE, FLAT, null, seg), -0.105, -0.045, 0.0012, 2), b);
  add(g, section(ringSection(RCV, BORE, FLAT, [-22 * DEG, 58 * DEG], seg), -0.045, 0.062, 0.0008), b);
  add(g, section(ringSection(RCV, BORE, FLAT, null, seg), 0.062, 0.088, 0.0008), b);
  add(g, section(ringSection(RCV, BORE, FLAT, [-16 * DEG, 74 * DEG], seg), 0.088, 0.118, 0.0012, 2), b);
  // recoil lug between barrel and receiver, safety on the tang, bolt release on the left
  add(g, side([[-0.111, -0.033, 0.002], [-0.105, -0.033, 0.002], [-0.105, 0.016, 0.004], [-0.111, 0.016, 0.004]], 0.03, 0.001), M.anod);
  add(g, side([[0.121, -0.006], [0.136, -0.006, 0.002], [0.134, 0.001, 0.003], [0.124, 0.002, 0.002]], 0.004, 0.0008), M.blued, 0.017, 0, 0);
  if (hd()) {
    add(g, rbx(0.003, 0.006, 0.016, 0.001), M.blued, -0.0168, 0.003, 0.098);
    for (const z of [-0.08, 0.075]) capScrew(g, M, M.blued, 'x', -FLAT - 0.0004, 0, z, 0.0016);
  }
}

function barrel(g, M) {
  const p = [
    [0.0098, -0.703], [0.0098, -0.6905], [0.0109, -0.689], [0.0110, -0.52], [0.0115, -0.4],
    [0.0123, -0.3], [0.0133, -0.22], [0.0143, -0.155], [0.0151, -0.148], [0.0151, -0.105],
  ];
  add(g, lathe(p, RS(48)), M.anod);
  brake(g, M);
}

// Three-port brake: collar, open side ports between top/bottom bridges, baffles with a bullet hole, crown.
// Lite: a plain body with dark port panels.
function brake(g, M) {
  const br = 0.0128, rin = 0.0066, hole = 0.0048, seg = RS(48), mat = M.anod, zs = [-0.716, -0.728, -0.733, -0.745, -0.75, -0.762];
  if (!hd()) {
    add(g, lathe([[hole, -0.7745], [br, -0.7745], [br, -0.704], [0.0098, -0.703]], seg), mat);
    for (let i = 0; i < 3; i++) for (const sx of [-1, 1]) add(g, box(0.001, 0.012, zs[i * 2] - zs[i * 2 + 1]), M.black, sx * 0.0124, 0, (zs[i * 2] + zs[i * 2 + 1]) / 2);
    return;
  }
  add(g, lathe([[rin, -0.716], [br, -0.716], [br, -0.704], [0.0122, -0.7032], [0.0098, -0.703]], seg), mat);
  for (let i = 0; i < 3; i++) {
    const z1 = zs[i * 2], z0 = zs[i * 2 + 1];
    add(g, section(ringSection(br, rin, 1, [-212 * DEG, 32 * DEG], seg), z0, z1, 0.0005), mat);
    add(g, section(ringSection(br, rin, 1, [-32 * DEG, 212 * DEG], seg), z0, z1, 0.0005), mat);
    if (i < 2) { const zf = zs[i * 2 + 2]; add(g, lathe([[br, zf], [br, z0], [hole, z0], [hole, zf], [br, zf]], seg), mat); }
  }
  add(g, lathe([[hole, -0.762], [hole, -0.7735], [0.0056, -0.7745], [0.0122, -0.7745], [br, -0.772], [br, -0.762], [hole, -0.762]], seg), mat);
  add(g, lathe([[hole, -0.70], [hole, -0.7735]], RS(16)), M.black);
}

// Bolt group: origin on the bore axis (rotation.z lifts the handle, slides back along z by boltTravel).
function bolt(M) {
  const g = new THREE.Group(), st = M.stainless, seg = RS(40);
  add(g, lathe([[0.0035, -0.0875], [0.0086, -0.0872], [0.0089, -0.086], [0.0089, -0.074]], seg), st);
  add(g, hd() ? section(flutedSection(0.0089, 0.0016, 6, 0.42, seg), -0.074, 0.08, 0.0004) : lathe([[0.0089, -0.074], [0.0089, 0.08]], seg), st);
  add(g, lathe([[0.0089, 0.08], [0.0089, 0.118]], seg), st);
  for (const sy of [-1, 1]) add(g, rbx(0.006, 0.004, 0.011, 0.0012), st, 0, sy * 0.0098, -0.081);
  // swept handle: flared root collar, tapered arm out and down-back, tactical teardrop knob
  const b = M.blued;
  add(g, lathe([[0.0092, 0.091], [0.0112, 0.0928], [0.0112, 0.1055], [0.0092, 0.107]], seg), b);
  const a0 = [0.009, 0, 0.098], a1 = [0.027, -0.004, 0.102], a2 = [0.043, -0.015, 0.111];
  segment(g, b, a0, a1, 0.0045, 0.0041);
  segment(g, b, a1, a2, 0.0041, 0.0036);
  add(g, sphere(0.0042, RS(14), RS(10)), b, ...a1);
  const dir = [a2[0] - a1[0], a2[1] - a1[1], a2[2] - a1[2]];
  const knob = lathe([[0.0032, -0.002], [0.0075, 0.0], [0.0102, 0.006], [0.0108, 0.014], [0.0100, 0.021], [0.0070, 0.0255], [0.0045, 0.0265], [0, 0.0265]], RS(28));
  knob.rotateX(-Math.PI / 2);
  add(g, finish(along(knob, dir), FIN.knurl, 'p'), M.blued, ...a2);
  // stepped bevelled shroud with longitudinal flutes, cocking-piece tail & stainless indicator pin
  add(g, lathe([[0.0089, 0.118], [0.0124, 0.119], [0.0128, 0.123], [0.0124, 0.138], [0.0102, 0.1465], [0.0056, 0.1492], [0, 0.1492]], seg), b);
  if (hd()) for (const sx of [-1, 1]) add(g, rbx(0.0022, 0.0024, 0.020, 0.0007), b, sx * 0.0118, 0.0035, 0.130);
  add(g, rbx(0.006, 0.008, 0.012, 0.0015), b, 0, -0.0105, 0.144);
  add(g, lathe([[0, 0.148], [0.0026, 0.148], [0.0026, 0.153], [0.0018, 0.154], [0, 0.154]], RS(14)), st);
  return compact(g);
}

function segment(g, mat, a, b, r0, r1) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(...d);
  add(g, along(cyl(r0, r1, len, RS(16), 'y'), d), mat, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
}


export function buildSniper(M) {
  const g = new THREE.Group();
  action(g, M);
  barrel(g, M);
  sniperStock(g, M);
  sniperBottomMetal(g, M);
  const railTop = picatinny(g, M, M.anod, 0.0158, 0.114, -0.102);
  const scope = rifleScope(g, M, railTop, 0.0535, -0.236, 0.135, [-0.09, 0.022]);
  const b = bolt(M);
  g.add(b);
  const mag = sniperMag(M);
  g.add(mag);
  compact(g);
  return {
    group: g, muzzle: new THREE.Vector3(0, 0, -0.7745), sightY: scope.axisY, parts: { bolt: b, mag, ocular: scope.ocular },
    glintAt: new THREE.Vector3(0, scope.axisY, scope.lensZ), // objective lens: where the scope glints (scope_glint.js)
    port: new THREE.Vector3(0.017, 0.006, 0.01), brass: null,
    grip: { r: 'pistol', l: 'fore' },
    hands: { r: [0, -0.098, 0.184, 0.17, -0.36, 0.46, 0, -0.894, 0.447, 1, 0, 0.3], l: [0, -0.024, -0.3, -0.32, -0.34, -0.06, 0, 0, 1, -0.25, -1, 0] },
    follow: {
      r: { part: 'bolt', pose: [0.051, -0.021, 0.118, 0.2, -0.3, 0.42, 0, -0.6, 0.8, 0.6, 0.5, 0.6] },
      l: { part: 'mag', pose: [-0.004, -0.024, 0.0, -0.22, -0.32, 0.1, 0, -0.3, 1, -1, 0, 0.1] },
    },
    hip: [0.12, -0.135, -0.28], hipRot: [0, 0.03, 0], adsZ: -0.19, kick: 0.09, boltTravel: 0.095, reloadPose: [-0.07, 0.01, -0.07, 0.5, 0.12], magDrop: [0, -0.28, 0.04],
  };
}
