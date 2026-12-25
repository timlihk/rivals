// Parts the game adds to a real weapon model that lacks them (config_service.js REAL_MAG): built with the
// procedural guns' geometry kit and materials, so they take the same light, wear and baked shading.
import * as THREE from 'three';
import { add, compact, lathe, side } from './weapon_geo.js';
import { hd } from './weapon_kit.js';
import { RS, rbx } from './weapon_long_parts.js';

// Detachable box magazine of a bolt-action rifle (steel body with pressed ribs, floor plate, feed lips and the top
// round). spec: { at: [x, y, z] centre of its top in the well, w, h, d, rake }. The group's origin is where it
// seats; the reload moves the group.
export function boxMagazine(M, spec) {
  const mag = new THREE.Group(), st = M.park, { w, h, d, rake } = spec, hz = d / 2, lean = Math.tan(rake) * h;
  // body: front edge raked and rolled into the floor, rear edge straight (the shape of a pressed steel magazine)
  add(mag, side([[-hz, 0.012], [hz, 0.012], [hz, -h * 0.35], [hz - lean, -h, 0.006], [-hz - lean * 1.6, -h, 0.014], [-hz - lean * 0.4, -h * 0.45, 0.02]], w, 0.0032), st);
  // floor plate: a polymer shoe a little wider than the body, with a toe at the front for the fingers
  add(mag, side([[-hz - lean * 1.6 - 0.006, -h + 0.002, 0.003], [hz - lean + 0.003, -h + 0.002, 0.002], [hz - lean + 0.003, -h - 0.005, 0.003], [-hz - lean * 1.6 - 0.002, -h - 0.007, 0.004]], w + 0.004, 0.002), M.polymer);
  if (hd()) {
    for (const sx of [-1, 1]) for (const y of [-0.012, -0.027]) add(mag, rbx(0.0012, 0.003, d * 0.72, 0.0005), st, sx * (w / 2 + 0.0002), y, -lean * (-y / h));
    for (const sx of [-1, 1]) add(mag, rbx(0.0035, 0.0026, d * 0.6, 0.0007), st, sx * (w / 2 - 0.003), 0.0125, 0.003);
  }
  const caseGeo = lathe([[0.0042, -0.018], [0.0042, -0.009], [0.006, -0.003], [0.0064, 0.03], [0.006, 0.031], [0.006, 0.0322], [0.0066, 0.0327], [0.0066, 0.035], [0.0056, 0.0355], [0, 0.0355]], RS(18));
  add(mag, caseGeo, M.brass, 0.002, 0.0145, 0);
  add(mag, lathe([[0.0001, -0.038], [0.0022, -0.033], [0.004, -0.024], [0.0042, -0.018]], RS(18)), M.copper, 0.002, 0.0145, 0);
  mag.position.fromArray(spec.at);
  return compact(mag);
}
