// The Capture the Flag props: a flag (a metal pole with a finial and a cloth that moves in
// the wind), and a base plate with a glowing rim in the team colour plus a faint column of light. The cloth is
// a small grid (CTF.look.clothSegX x clothSegY quads) whose vertices are moved on the CPU each frame, so there is
// no custom shader: the materials are stock MeshStandardMaterial / MeshBasicMaterial, compiled at the match start
// (src/ctf_view.js), never during play. No shadows (no shadow programs to compile either).
//   buildFlag(team, colour) -> { root, cloth, floor, pos, base }   floor: the carried cloth's unlit layer    waveCloth(flag, t, phase, strength)
//   buildBase(colour) -> THREE.Group                          teamColour(team, palette) -> [r, g, b]
//   buildMarks(colour) -> { drop, ring, carry }               a dropped flag's column and ring, a carried flag's column
//   recolour(flag, base, marks, colour)                       the team colour of a new palette, in place
import * as THREE from 'three';
import { CTF } from './config_ctf.js';
import { TEAMS } from './soldier_config.js';

const L = CTF.look;

export function teamColour(team, palette) {
  const pal = (TEAMS.palettes && (TEAMS.palettes[palette] || TEAMS.palettes.standard)) || { blue: [0.1, 0.38, 1], red: [1, 0.12, 0.08] };
  return team === 0 ? pal.blue : pal.red;
}

let shared = null;
function sharedParts() {
  if (shared) return shared;
  shared = {
    poleGeo: new THREE.CylinderGeometry(L.poleR, L.poleR * 1.25, L.poleH, 8).translate(0, L.poleH / 2, 0),
    knobGeo: new THREE.SphereGeometry(L.poleR * 2.2, 10, 8).translate(0, L.poleH + L.poleR, 0),
    poleMat: new THREE.MeshStandardMaterial({ color: 0xb9bcc0, metalness: 0.85, roughness: 0.32 }),
    knobMat: new THREE.MeshStandardMaterial({ color: 0xd8b25a, metalness: 0.9, roughness: 0.28 }),
    plateGeo: new THREE.CylinderGeometry(L.plateR, L.plateR * 1.04, L.plateH, 40).translate(0, L.plateH / 2, 0),
    plateMat: new THREE.MeshStandardMaterial({ color: 0x2a2e33, metalness: 0.55, roughness: 0.55 }),
    rimGeo: new THREE.RingGeometry(L.plateR - L.ringW, L.plateR, 48).rotateX(-Math.PI / 2).translate(0, L.plateH + 0.004, 0),
    beamGeo: new THREE.CylinderGeometry(0.22, 0.32, L.beacon, 12, 1, true).translate(0, L.beacon / 2, 0),
    dropGeo: new THREE.CylinderGeometry(0.3, 0.45, L.dropBeacon, 12, 1, true).translate(0, L.dropBeacon / 2, 0),
    carryGeo: new THREE.CylinderGeometry(0.3, 0.36, L.carryBeam, 10, 1, true).translate(0, L.carryBeam / 2, 0),
    ringGeo: new THREE.RingGeometry(L.dropRing * 0.78, L.dropRing, 32).rotateX(-Math.PI / 2).translate(0, 0.04, 0),
  };
  return shared;
}

export function buildFlag(team, colour) {
  const S = sharedParts();
  const root = new THREE.Group();
  root.name = 'ctfFlag' + team;
  const pole = new THREE.Mesh(S.poleGeo, S.poleMat), knob = new THREE.Mesh(S.knobGeo, S.knobMat);
  const geo = new THREE.PlaneGeometry(L.clothW, L.clothH, L.clothSegX, L.clothSegY);
  geo.translate(L.clothW / 2 + L.poleR, L.poleH - L.clothH / 2 - 0.06, 0);
  const base = Float32Array.from(geo.attributes.position.array);
  const c = new THREE.Color(colour[0], colour[1], colour[2]);
  // fog off: a haze or a low sun behind it must not wash the team colour out at 60 m
  const mat = new THREE.MeshStandardMaterial({ color: c, emissive: c, roughness: 0.82, metalness: 0, side: THREE.DoubleSide, fog: false, emissiveIntensity: L.clothGlow });
  const cloth = new THREE.Mesh(geo, mat);
  cloth.frustumCulled = false; // the vertices move every frame; the group's position decides what is seen
  // carried only (src/ctf_view.js): an unlit copy of the cloth on the same moving vertices
  const floor = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: c.clone(), transparent: true,
    opacity: L.carryFloorA, fog: false, toneMapped: false, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
  floor.frustumCulled = false; floor.visible = false; floor.userData.colour = c.clone();
  for (const m of [pole, knob, cloth, floor]) { m.castShadow = false; m.receiveShadow = false; root.add(m); }
  return { root, cloth, floor, mat, pos: geo.attributes.position, base, team };
}

// the cloth in the wind: travelling waves that grow towards the free edge, a little sag at the far corner
export function waveCloth(flag, t, phase, strength = 1) {
  const p = flag.pos, a = p.array, b = flag.base, amp = L.waveAmp * strength;
  for (let i = 0; i < a.length; i += 3) {
    const x = b[i] - L.poleR, u = x / L.clothW;
    const w = Math.sin(t * L.wave - u * 5.2 + phase) + 0.35 * Math.sin(t * L.wave * 1.7 - u * 9 + phase * 2);
    a[i] = b[i] - u * u * 0.05 * strength;
    a[i + 1] = b[i + 1] - u * u * 0.06 * (1.2 - strength * 0.5);
    a[i + 2] = w * amp * u;
  }
  p.needsUpdate = true;
  flag.cloth.geometry.computeVertexNormals();
}

export function buildBase(colour) {
  const S = sharedParts();
  const g = new THREE.Group();
  g.name = 'ctfBase';
  const c = new THREE.Color(colour[0], colour[1], colour[2]);
  const plate = new THREE.Mesh(S.plateGeo, S.plateMat);
  const rim = new THREE.Mesh(S.rimGeo, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9, depthWrite: false }));
  const beam = new THREE.Mesh(S.beamGeo, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
  for (const m of [plate, rim, beam]) { m.castShadow = false; m.receiveShadow = m === plate; g.add(m); }
  g.userData.rim = rim; g.userData.beam = beam;
  return g;
}

// the lights that make a flag away from home easy to find: a bright column and a ground ring where it was dropped,
// a thin column over a carried one. Ordinary depth-tested meshes: a wall hides them as it hides the flag.
export function buildMarks(colour) {
  const S = sharedParts();
  const c = new THREE.Color(colour[0], colour[1], colour[2]);
  // not tone-mapped: the colour stays saturated next to a bright sky
  const glow = (opacity) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false });
  const drop = new THREE.Mesh(S.dropGeo, glow(L.dropOpacity));
  const ring = new THREE.Mesh(S.ringGeo, glow(0.85));
  const carry = new THREE.Mesh(S.carryGeo, glow(1));
  for (const m of [drop, ring, carry]) { m.castShadow = false; m.receiveShadow = false; m.visible = false; }
  return { drop, ring, carry };
}

// a palette change mid-match (Settings > Accessibility): the same materials take the new team colour in place,
// so no material or shader program is made during play
export function recolour(flag, base, marks, colour) {
  const [r, g, b] = colour;
  flag.mat.color.setRGB(r, g, b); flag.mat.emissive.setRGB(r, g, b);
  flag.floor.userData.colour.setRGB(r, g, b); flag.floor.material.color.setRGB(r, g, b);
  for (const m of [base.userData.rim, base.userData.beam, marks.drop, marks.ring, marks.carry]) m.material.color.setRGB(r, g, b);
}
