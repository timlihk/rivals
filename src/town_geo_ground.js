// GEO-town: what grows and gathers at the foot of Old Town's walls. Weed tufts (a rosette of leaves and a few grass
// blades) in the joint between wall and paving, drifts of dry leaves and a little grit where two walls meet and here
// and there along a face. The leaves are cards of the creeper's material (src/town_life.js), which cuts each card
// to a leaf outline and is already in the warm-up, so this adds no shader program; all cards go into one geometry
// per half of the town. Grit rides in the plaster and brick batches. Nothing collides; the tallest blades reach 0.75 m.
import * as THREE from 'three';
import { boxGeo } from './geo.js';
import { makeRng } from './textures.js';
import { wallFoot, kerbFoot } from './town_geo_foot.js';
import { GEO_WEEDS, GEO_LITTER } from './config_town_geo.js';

const lerp = (a, b, t) => a + (b - a) * t;
const pick = (rnd, [a, b]) => lerp(a, b, rnd());

// Collects leaf cards: positions, colours, uvs (x across -0.5..0.5, y stalk 0 to tip 1 as the creeper's
// leafUV), normals and indices, matching the creeper geometry's attributes so they share its batch.
export function cardSink() {
  const S = { pos: [], col: [], uv: [], nor: [], idx: [] };
  // A card from base (x, y, z) along yaw a and elevation e, length s, width w, colour rgb. The normal leans up so
  // low leaves take the sky light like the ground they lie on.
  S.card = (x, y, z, a, e, s, w, rgb) => {
    const ce = Math.cos(e), dx = ce * Math.sin(a), dy = Math.sin(e), dz = ce * Math.cos(a);
    const sx = Math.cos(a) * w / 2, sz = -Math.sin(a) * w / 2, n = S.pos.length / 3;
    const tx = x + dx * s, ty = y + dy * s, tz = z + dz * s;
    S.pos.push(x - sx, y, z - sz, x + sx, y, z + sz, tx + sx, ty, tz + sz, tx - sx, ty, tz - sz);
    S.uv.push(-0.5, 0, 0.5, 0, 0.5, 1, -0.5, 1);
    // face normal = side x dir, turned to point up, then halfway to straight up
    let nx = -sz * dy, ny = sz * dx - sx * dz, nz = sx * dy;
    if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const l = Math.hypot(nx, ny, nz) || 1, ux = nx / l * 0.5, uy = ny / l * 0.5 + 0.5, uz = nz / l * 0.5, ul = Math.hypot(ux, uy, uz);
    for (let k = 0; k < 4; k++) { S.col.push(rgb[0], rgb[1], rgb[2]); S.nor.push(ux / ul, uy / ul, uz / ul); }
    S.idx.push(n, n + 2, n + 1, n, n + 3, n + 2);
  };
  S.geometry = () => {
    if (!S.idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(S.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(S.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(S.uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(S.nor, 3));
    g.setIndex(S.idx);
    return g;
  };
  return S;
}

const shade = (rgb, t) => [rgb[0] * t, rgb[1] * t, rgb[2] * t];
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

// One tuft at the foot point p: leaves fanning out of the joint and a few blades standing up, all turned away from
// the wall (nx, nz).
function tuft(S, rnd, p, W = GEO_WEEDS) {
  const out = rnd() * W.reach * 0.5, x = p.x + p.nx * out, z = p.z + p.nz * out, away = Math.atan2(p.nx, p.nz);
  const dry = rnd() < W.dry, base = dry ? mix3(W.green, W.straw, 0.55 + rnd() * 0.45) : mix3(W.green, W.straw, rnd() * 0.3);
  const size = pick(rnd, W.size);
  for (let i = 0, n = Math.round(pick(rnd, W.leaves) * size); i < n; i++) {
    const a = away + (rnd() - 0.5) * 2.6, s = pick(rnd, W.len) * size;
    S.card(x, 0.004, z, a, 0.2 + rnd() * 0.75, s, s * (0.55 + rnd() * 0.3), shade(base, 0.75 + rnd() * 0.5));
  }
  for (let i = 0, n = Math.round(pick(rnd, W.blades) * size); i < n; i++) {
    const a = away + (rnd() - 0.5) * 3.0, s = pick(rnd, W.bladeLen) * size;
    S.card(x + (rnd() - 0.5) * 0.06, 0.004, z + (rnd() - 0.5) * 0.06, a, 0.9 + rnd() * 0.55, s, s * 0.16, shade(mix3(base, W.straw, rnd() * 0.5), 0.8 + rnd() * 0.4));
  }
}

// One to three tufts spread along the wall from foot point p; scale: size factor (the kerb joint is shallower).
function clump(S, rnd, p, scale = 1, W = GEO_WEEDS) {
  const n = Math.round(pick(rnd, W.clump)), [ax, az] = p.along;
  for (let i = 0; i < n; i++) {
    const o = (i - (n - 1) / 2) * W.clumpGap * (0.7 + rnd() * 0.6);
    tuft(S, rnd, { ...p, x: p.x + ax * o, z: p.z + az * o }, scale > 0.99 ? W : { ...W, size: [W.size[0] * scale, W.size[1] * scale] });
  }
  return n;
}

// A drift of dry leaves lying on the paving round (x, z), pushed against the wall (nx, nz).
function drift(S, rnd, x, z, nx, nz, n, spread, L = GEO_LITTER) {
  for (let i = 0; i < n; i++) {
    const r = spread * Math.sqrt(rnd()) * (0.5 + 0.5 * rnd()), t = rnd() * Math.PI * 2;
    let px = x + Math.cos(t) * r, pz = z + Math.sin(t) * r;
    const toWall = (px - x) * nx + (pz - z) * nz;
    if (toWall < 0) { px -= nx * toWall * 1.6; pz -= nz * toWall * 1.6; }
    const s = pick(rnd, L.len), rgb = shade(L.colours[Math.floor(rnd() * L.colours.length)], 0.7 + rnd() * 0.5);
    S.card(px, 0.008 + rnd() * 0.01, pz, rnd() * Math.PI * 2, 0.03 + rnd() * 0.16, s, s * 0.8, rgb);
  }
}

// Crumbs of fallen plaster and brick by the wall: small turned blocks in the plaster and brick batches.
function grit(b, M, rnd, x, z, nx, nz, L = GEO_LITTER) {
  for (let i = 0, n = Math.round(pick(rnd, L.grit)); i < n; i++) {
    const s = pick(rnd, L.gritSize), along = (rnd() - 0.5) * 0.7, off = 0.03 + rnd() * 0.18;
    const g = boxGeo(s * (0.7 + rnd() * 0.6), s * 0.55, s * (0.7 + rnd() * 0.6));
    g.rotateX((rnd() - 0.5) * 0.6).rotateY(rnd() * 3.1).rotateZ((rnd() - 0.5) * 0.6);
    g.translate(x + nx * off - nz * along, s * 0.2, z + nz * off + nx * along);
    b.add(rnd() < 0.7 ? M.dressed : M.brick, g);
  }
}

// rich: the desktop tiers; the tablet gets the corner drifts only.
export function wallFootDetail(b, M, rich, seed = 9091) {
  if (!Object.hasOwn(M, 'vine')) return { tufts: 0, drifts: 0 };
  const { points, corners } = wallFoot(b.colliders), rnd = makeRng(seed);
  const halves = [cardSink(), cardSink()];
  let tufts = 0, drifts = 0;
  for (const p of points) {
    const S = halves[p.x < 0 ? 0 : 1], r = rnd();
    if (rich && r < GEO_WEEDS.share) tufts += clump(S, rnd, p);
    else if (rich && r > 1 - GEO_LITTER.driftShare) {
      drift(S, rnd, p.x + p.nx * 0.12, p.z + p.nz * 0.12, p.nx, p.nz, Math.round(pick(rnd, GEO_LITTER.drift)), GEO_LITTER.spread * 0.6);
      grit(b, M, rnd, p.x, p.z, p.nx, p.nz);
      drifts++;
    }
  }
  for (const c of corners) {
    const S = halves[c.x < 0 ? 0 : 1];
    drift(S, rnd, c.x, c.z, c.nx, c.nz, Math.round(pick(rnd, GEO_LITTER.corner) * (rich ? 1 : 0.5)), GEO_LITTER.spread);
    if (rich) { tuft(S, rnd, { ...c, along: [c.nz, c.nx] }); grit(b, M, rnd, c.x, c.z, c.nx, c.nz); }
    drifts++;
  }
  if (rich) for (const p of kerbFoot(b.colliders)) if (rnd() < GEO_WEEDS.kerbShare) tufts += clump(halves[p.x < 0 ? 0 : 1], rnd, p, 0.6);
  for (const S of halves) { const g = S.geometry(); if (g) b.add(M.vine, g); }
  return { tufts, drifts };
}
