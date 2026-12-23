// Engraved markings and the red-dot's infinity reticle, added to every weapon after its builder runs
// (weapon_models.js wraps the builders, so the view model, the opponent's guns and the menu pictures all
// get them). Markings: roll-engraved text on both sides of the receiver (the largest static gun-material
// mesh), as one two-sided decal mesh with a canvas text texture, light-filled like real engraving.
// Reticle: red-dot meshes are listed in w.reticles; placeReticles() moves each dot to where the ray from
// the eye, parallel to the sight line, crosses the window, so the dot sits on the point of aim from any
// eye position (no parallax) and disappears when the eye leaves the window, as in a real red-dot sight.
import { sightOpacity } from './gun_light.js';
import * as THREE from 'three';
import { MARKINGS } from './viewmodel_config.js';
import { texScaleNow, scaledSize } from './texture_tier.js';

const texCache = new Map();
const _e = new THREE.Vector3();

// Drawn at 512x112 and scaled by the texture preset (texture_tier.js 'marks': half on tablet keeps about
// one texel per screen pixel at view-model distance).
function markTexture(lines) {
  const k = texScaleNow('marks'), key = lines.join('|') + '@' + k;
  if (texCache.has(key)) return texCache.get(key);
  const W = 512, H = 112, c = document.createElement('canvas');
  [c.width, c.height] = scaledSize(W, H, k);
  const g = c.getContext('2d');
  g.scale(c.width / W, c.height / H);
  g.fillStyle = '#fff';
  g.textBaseline = 'middle';
  lines.forEach((t, i) => {
    g.font = `${i ? 400 : 700} ${i ? 30 : 38}px "DejaVu Sans Mono", "Courier New", monospace`;
    g.fillText(t, 8, (H / lines.length) * (i + 0.5), W - 16);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  texCache.set(key, tex);
  return tex;
}

const GUN_MATS = ['anod', 'park', 'blued', 'polymer', 'fde', 'odGreen', 'stainless'];

// Largest static mesh in a gun material whose sides are flat-ish (thin in x): the receiver.
function receiver(w, M) {
  const moving = new Set(), mats = new Set(GUN_MATS.map((k) => M[k]));
  for (const v of Object.values(w.parts)) for (const o of [].concat(v)) if (o && o.isObject3D) o.traverse((c) => moving.add(c));
  w.group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(w.group.matrixWorld).invert();
  let best = null, bestA = 0;
  w.group.traverse((o) => {
    if (!o.isMesh || moving.has(o) || !mats.has(o.material)) return;
    o.geometry.computeBoundingBox();
    const b = o.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const sx = b.max.x - b.min.x, a = (b.max.y - b.min.y) * (b.max.z - b.min.z);
    if (sx < 0.09 && sx > 0.008 && a > bestA) { bestA = a; best = b; }
  });
  return best;
}

function addMarkings(w, M, id) {
  const lines = MARKINGS.text[id];
  const b = lines && receiver(w, M);
  if (!b) return;
  const len = Math.min((b.max.z - b.min.z) * MARKINGS.share, MARKINGS.maxLen), h = len * 0.22;
  const cy = b.min.y + (b.max.y - b.min.y) * MARKINGS.heightAt, cz = (b.min.z + b.max.z) / 2 + (b.max.z - b.min.z) * MARKINGS.shiftZ;
  const right = new THREE.PlaneGeometry(len, h).rotateY(Math.PI / 2).translate(b.max.x + MARKINGS.lift, cy, cz);
  const left = new THREE.PlaneGeometry(len, h).rotateY(-Math.PI / 2).translate(b.min.x - MARKINGS.lift, cy, cz);
  const geo = new THREE.BufferGeometry();
  const merged = [right, left].map((g) => g.toNonIndexed());
  for (const k of ['position', 'normal', 'uv']) {
    const a = merged.map((g) => g.attributes[k].array), out = new Float32Array(a[0].length + a[1].length);
    out.set(a[0]); out.set(a[1], a[0].length);
    geo.setAttribute(k, new THREE.BufferAttribute(out, k === 'uv' ? 2 : 3));
  }
  M.markMat = M.markMat || {};
  const key = lines.join('|');
  M.markMat[key] = M.markMat[key] || new THREE.MeshStandardMaterial({
    map: markTexture(lines), color: new THREE.Color(...MARKINGS.fill), roughness: 0.72, metalness: 0.15,
    alphaTest: 0.45, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(geo, M.markMat[key]);
  mesh.name = 'markings';
  mesh.userData.keep = true;
  w.group.add(mesh);
}

function findReticles(w, M) {
  const out = [];
  w.group.traverse((o) => { if (o.isMesh && o.material === M.dot) out.push({ mesh: o, rest: o.position.clone() }); });
  return out;
}

// Wraps a builder: same signature and return value, plus markings and w.reticles.
export function finishWeapon(id, build) {
  return (M) => {
    const w = build(M);
    addMarkings(w, M, id);
    w.reticles = findReticles(w, M);
    return w;
  };
}

// eye: camera position in world space. Call after the gun's matrices are current.
export function placeReticles(w, eye, lens) {
  for (const r of w.reticles || []) {
    const m = r.mesh, p = m.parent;
    p.worldToLocal(_e.copy(eye));
    const dx = _e.x - r.rest.x, dy = _e.y - r.rest.y;
    if (lens && r === w.reticles[0]) {
      const dz = _e.z - r.rest.z;
      lens.opacity = sightOpacity(dz / (Math.hypot(dx, dy, dz) || 1));
    }
    m.visible = dx * dx + dy * dy < MARKINGS.reticleWindow * MARKINGS.reticleWindow;
    m.position.set(_e.x, _e.y, r.rest.z);
  }
}
