// The kill-streak meshes: sentry turrets (tripod, turning gun, team sensor light), supply crates with a parachute,
// ground rings of an air-strike warning, and the placement preview. Shading is baked into vertex colours (as the
// drone hull, src/specials_world_models.js), so each kind is one draw with an unlit material.
// Every mesh is built once, at arena build, and parked far below the map (STREAK_LOOK.park) while unused: it is in
// the scene when the match warm-up compiles the scene's programs, so nothing compiles during live play.
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { STREAK_LOOK as L, STREAK_NET as N, STRIKE, SENTRY } from './config_streaks.js';

const solid = new T.MeshBasicMaterial({ vertexColors: true });
const lampMat = [new T.MeshBasicMaterial({ color: L.blue }), new T.MeshBasicMaterial({ color: L.red })];
const ringMat = (color, opacity) => new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: T.DoubleSide });
const warnMat = ringMat(L.red, 0.75), okMat = ringMat(L.previewOk, 0.6), badMat = ringMat(L.previewBad, 0.6);
const olive = 0x4d5a36, oliveDark = 0x353f25, steel = 0x3a3f42, dark = 0x1d2123, tan = 0x9c8a62, chute = 0xe0672a, white = 0xeeeeea;

function bake(parts) {
  const geos = parts.map(([geometry, color, x, y, z, rx = 0, ry = 0, rz = 0]) => {
    const geo = geometry.index ? geometry.toNonIndexed() : geometry;
    geo.rotateX(rx); geo.rotateY(ry); geo.rotateZ(rz); geo.translate(x, y, z);
    const c = new T.Color(color), n = geo.attributes.position.count, rgb = new Float32Array(n * 3), nr = geo.attributes.normal;
    for (let i = 0; i < n; i++) {
      const shade = 0.62 + 0.3 * nr.getY(i) + 0.08 * nr.getX(i);
      rgb[i * 3] = c.r * shade; rgb[i * 3 + 1] = c.g * shade; rgb[i * 3 + 2] = c.b * shade;
    }
    geo.setAttribute('color', new T.BufferAttribute(rgb, 3));
    return geo;
  });
  return mergeGeometries(geos);
}
const box = (w, h, d) => new T.BoxGeometry(w, h, d);
const tube = (r, h, n = 8) => new T.CylinderGeometry(r, r, h, n);

// the tripod and the turning collar (feet at y 0)
function baseGeo() {
  const legs = [0, 1, 2].map((i) => {
    const a = i * Math.PI * 2 / 3, x = Math.sin(a) * 0.32, z = Math.cos(a) * 0.32;
    return [tube(0.022, 0.72), steel, x * 0.5, 0.3, z * 0.5, Math.cos(a) * 0.42, 0, -Math.sin(a) * 0.42];
  });
  const feet = [0, 1, 2].map((i) => { const a = i * Math.PI * 2 / 3; return [box(0.08, 0.025, 0.08), dark, Math.sin(a) * 0.33, 0.012, Math.cos(a) * 0.33]; });
  return bake([...legs, ...feet, [tube(0.05, 0.12), dark, 0, 0.62, 0], [tube(0.09, 0.05, 12), steel, 0, 0.69, 0]]);
}

// the gun head, turning about its own origin (the collar top); muzzle towards -z
function headGeo() {
  return bake([
    [box(0.2, 0.16, 0.36), olive, 0, 0.1, 0.02], [box(0.14, 0.04, 0.3), oliveDark, 0, 0.2, 0.02],
    [box(0.11, 0.12, 0.13), tan, 0.16, 0.08, 0.06], [tube(0.028, 0.46), steel, 0, 0.11, -0.38, Math.PI / 2],
    [tube(0.04, 0.12), dark, 0, 0.11, -0.2, Math.PI / 2], [tube(0.034, 0.06), dark, 0, 0.11, -0.62, Math.PI / 2],
    [box(0.07, 0.07, 0.05), dark, 0, 0.23, -0.12],
  ]);
}

function crateGeo() {
  const straps = [-0.18, 0.18].map((x) => [box(0.05, 0.62, 0.84), tan, x, 0.3, 0]);
  return bake([[box(0.8, 0.56, 0.8), olive, 0, 0.28, 0], [box(0.84, 0.06, 0.84), oliveDark, 0, 0.03, 0],
    [box(0.84, 0.06, 0.84), oliveDark, 0, 0.53, 0], ...straps, [box(0.3, 0.12, 0.02), white, 0, 0.3, 0.41]]);
}

function chuteGeo() {
  const r = L.chuteSize / 2, canopy = new T.SphereGeometry(r, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2.4);
  canopy.scale(1, 0.55, 1);
  const lines = [0, 1, 2, 3].map((i) => {
    const a = i * Math.PI / 2 + Math.PI / 4, x = Math.sin(a) * r * 0.42, z = Math.cos(a) * r * 0.42;
    return [tube(0.008, 1.5, 4), white, x, -0.6, z, Math.cos(a) * 0.38, 0, -Math.sin(a) * 0.38];
  });
  return bake([[canopy, chute, 0, 0, 0], ...lines]);
}

function ringGeo(r) {
  const g = new T.RingGeometry(r * 0.78, r, 28);
  g.rotateX(-Math.PI / 2);
  return g;
}

const park = (o) => { o.position.set(0, L.park, 0); return o; };
const mesh = (geo, mat) => { const m = new T.Mesh(geo, mat); m.castShadow = false; m.receiveShadow = false; return park(m); };

function turretSet(base, head, lampGeo, team) {
  const root = park(new T.Group()), b = mesh(base, solid), h = mesh(head, solid), lamp = mesh(lampGeo, lampMat[team]);
  b.position.set(0, 0, 0); h.position.set(0, 0.715, 0); lamp.position.set(0, 0.25, -0.12);
  h.add(lamp); root.add(b, h);
  return { root, head: h, team };
}

export function createStreakModels(scene) {
  const base = baseGeo(), head = headGeo(), lamp = new T.SphereGeometry(0.03, 8, 6);
  const crate = crateGeo(), chuteG = chuteGeo(), ring = ringGeo(L.ringRadius), prevRing = ringGeo(STRIKE.radius);
  const root = new T.Group();
  root.name = 'streaks';
  // a pool per team so each sentry shows its team's light without a material change
  const turrets = [0, 1].map((team) => Array.from({ length: N.maxTurrets }, () => turretSet(base, head, lamp, team)));
  const crates = Array.from({ length: N.maxCrates }, () => ({ box: mesh(crate, solid), chute: mesh(chuteG, solid) }));
  const rings = Array.from({ length: N.maxStrikes * STRIKE.shells }, () => mesh(ring, warnMat));
  const preview = {
    rings: Array.from({ length: STRIKE.shells }, () => [mesh(prevRing, okMat), mesh(prevRing, badMat)]),
    sentry: turretSet(base, head, lamp, 0), spot: [mesh(ring, okMat), mesh(ring, badMat)],
  };
  for (const t of [...turrets[0], ...turrets[1], preview.sentry]) root.add(t.root);
  for (const c of crates) root.add(c.box, c.chute);
  for (const r of rings) root.add(r);
  for (const pr of preview.rings) root.add(pr[0], pr[1]);
  root.add(preview.spot[0], preview.spot[1]);
  if (scene) scene.add(root);
  return { root, turrets, crates, rings, preview, sentryHead: SENTRY.head };
}

export const parkObject = park;
