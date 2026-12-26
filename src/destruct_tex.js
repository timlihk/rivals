// Procedural crack pictures for glass that still holds (canvas, made once): one atlas of four tiles.
//   0, 1  a round went through plate glass: a small hole, crushed glass round it, radial fractures, broken rings
//   2     tempered glass crazed round a hit: a web of small cells, densest at the hit
//   3     long fractures running out across the pane (no hole): laid under the stars as more rounds land
// Lines are white with their own alpha; the hole is dark. What is left in the frame of a broken pane is not a
// picture: src/destruct_pane_mat.js draws it in metres.
import * as THREE from 'three';
import { makeRng } from './textures.js';

export const CRACK_TILES = { starA: 0, starB: 1, craze: 2, runs: 3 };
const N = 512;

function line(g, pts, w, a) {
  // a soft wide pass so a crack still reads from across a street, then the hairline itself
  for (const [k, al] of [[3.2, a * 0.16], [1, a]]) {
    g.strokeStyle = `rgba(255,255,255,${al})`; g.lineWidth = w * k;
    g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.stroke();
  }
}

// a fracture from (x, y) along `ang`: short straight stretches that wander, thinner towards the end
function fracture(g, rnd, x, y, ang, len, w, a, fork = 0.25, steps = 7) {
  const pts = [[x, y]];
  for (let s = 0; s < steps; s++) {
    ang += (rnd() - 0.5) * 0.34;
    x += Math.cos(ang) * len / steps; y += Math.sin(ang) * len / steps;
    pts.push([x, y]);
    if (fork > 0 && s > 1 && s < steps - 1 && rnd() < fork) fracture(g, rnd, x, y, ang + (rnd() < 0.5 ? 1 : -1) * (0.35 + rnd() * 0.5), len * (0.2 + rnd() * 0.25), w * 0.7, a * 0.8, 0, 3);
  }
  const half = Math.ceil(pts.length / 2);
  line(g, pts.slice(0, half + 1), w, a);
  line(g, pts.slice(half), w * 0.6, a * 0.8);
  return pts;
}

function star(g, rnd, m) {
  const n = 9 + Math.floor(rnd() * 5), arms = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (rnd() - 0.5) * 0.5, len = m * (0.42 + rnd() * rnd() * 0.5);
    arms.push({ pts: fracture(g, rnd, m, m, a, len, 1.5 + rnd() * 0.9, 0.8 + rnd() * 0.2), len });
  }
  // rings: short chords from arm to arm, a ring is never whole
  for (const r of [0.09, 0.17, 0.29, 0.44]) {
    for (let i = 0; i < n; i++) {
      if (rnd() < (r > 0.25 ? 0.6 : 0.25)) continue;
      const A = arms[i], B = arms[(i + 1) % n], k = Math.max(1, Math.min(7, Math.round(r * m / A.len * 7)));
      const kb = Math.max(1, Math.min(7, Math.round(r * m / B.len * 7)));
      if (r * m > Math.min(A.len, B.len)) continue;
      line(g, [A.pts[k], [(A.pts[k][0] + B.pts[kb][0]) / 2 + (rnd() - 0.5) * 6, (A.pts[k][1] + B.pts[kb][1]) / 2 + (rnd() - 0.5) * 6], B.pts[kb]], 1.1 + rnd() * 0.6, 0.5 + rnd() * 0.35);
    }
  }
  // crushed glass round the hole, then the hole
  const rg = g.createRadialGradient(m, m, 2, m, m, m * 0.085);
  rg.addColorStop(0, 'rgba(255,255,255,0.95)'); rg.addColorStop(0.55, 'rgba(255,255,255,0.6)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg; g.beginPath(); g.arc(m, m, m * 0.085, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(6,8,10,0.92)';
  g.beginPath();
  for (let i = 0; i <= 10; i++) { const a = i / 10 * Math.PI * 2, r = m * (0.022 + rnd() * 0.012); g[i ? 'lineTo' : 'moveTo'](m + Math.cos(a) * r, m + Math.sin(a) * r); }
  g.closePath(); g.fill();
}

function craze(g, rnd, m) {
  // a web round the hit: rings of small cells, each ring's corners shaken, lines fainter and rarer outwards
  const RINGS = 22, P = [];
  for (let r = 0; r <= RINGS; r++) {
    const rad = m * 0.97 * Math.pow(r / RINGS, 0.85), n = Math.max(6, Math.round(rad / 11)), row = [], a0 = rnd() * 6.283;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i + (rnd() - 0.5) * 0.8) / n * 6.283, rr = rad + (rnd() - 0.5) * m * 0.035;
      row.push([m + Math.cos(a) * rr, m + Math.sin(a) * rr, a]);
    }
    P.push(row);
  }
  for (let r = 1; r <= RINGS; r++) {
    const f = 1 - r / RINGS, row = P[r], inner = P[r - 1];
    for (let i = 0; i < row.length; i++) {
      const p = row[i], q = row[(i + 1) % row.length];
      if (rnd() < 0.3 + f * 0.7) line(g, [p, q], 0.8 + f * 0.5, 0.2 + f * 0.75);
      // to the nearest corner of the ring inside
      let best = inner[0], bd = 1e9;
      for (const c of inner) { const d = Math.hypot(c[0] - p[0], c[1] - p[1]); if (d < bd) { bd = d; best = c; } }
      if (rnd() < 0.4 + f * 0.6) line(g, [p, best], 0.8 + f * 0.5, 0.2 + f * 0.75);
    }
  }
  const rg = g.createRadialGradient(m, m, 2, m, m, m * 0.3);
  rg.addColorStop(0, 'rgba(255,255,255,0.85)'); rg.addColorStop(0.3, 'rgba(255,255,255,0.35)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg; g.beginPath(); g.arc(m, m, m * 0.3, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(6,8,10,0.9)'; g.beginPath(); g.arc(m, m, m * 0.03, 0, Math.PI * 2); g.fill();
}

function runs(g, rnd, m) {
  const n = 6 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (rnd() - 0.5) * 0.7;
    fracture(g, rnd, m + Math.cos(a) * m * 0.05, m + Math.sin(a) * m * 0.05, a, m * (0.78 + rnd() * 0.2), 1.3 + rnd() * 0.6, 0.75 + rnd() * 0.2, 0.4, 9);
  }
}

export function crackAtlas(seed = 3) {
  const c = document.createElement('canvas');
  c.width = c.height = N * 2;
  const g = c.getContext('2d'), rnd = makeRng(seed);
  g.clearRect(0, 0, N * 2, N * 2);
  g.lineCap = 'round'; g.lineJoin = 'round';
  [star, star, craze, runs].forEach((draw, i) => {
    g.save();
    g.translate((i % 2) * N, Math.floor(i / 2) * N);
    g.beginPath(); g.rect(2, 2, N - 4, N - 4); g.clip();
    draw(g, rnd, N / 2);
    g.restore();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
