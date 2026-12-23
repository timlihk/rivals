// Procedural textures for breakable glass (canvas, made once): a crack star (where a round went through
// a pane that still holds: a small hole, radial fractures, broken rings; alpha only) and a shattered
// pane (what is left in the frame: a dark room behind jagged shards still stuck along the edges; opaque).
import * as THREE from 'three';
import { makeRng } from './textures.js';

function tex(c, srgb) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return t;
}
function canvas(n) { const c = document.createElement('canvas'); c.width = n; c.height = n; return c; }

export function crackTexture(seed = 3) {
  const N = 256, c = canvas(N), g = c.getContext('2d'), rnd = makeRng(seed), m = N / 2;
  g.clearRect(0, 0, N, N);
  g.lineCap = 'round';
  const arms = [];
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + (rnd() - 0.5) * 0.4, len = 60 + rnd() * 62;
    const pts = [[m, m]];
    let x = m, y = m, ang = a;
    for (let s = 0; s < 6; s++) { ang += (rnd() - 0.5) * 0.45; x += Math.cos(ang) * len / 6; y += Math.sin(ang) * len / 6; pts.push([x, y]); }
    arms.push(pts);
    g.strokeStyle = `rgba(255,255,255,${0.75 + rnd() * 0.25})`; g.lineWidth = 2.4 + rnd() * 1.8;
    g.beginPath(); g.moveTo(m, m); for (const p of pts) g.lineTo(p[0], p[1]); g.stroke();
  }
  // broken rings between neighbouring arms
  for (const r of [0.22, 0.42, 0.66]) {
    for (let i = 0; i < arms.length; i++) {
      if (rnd() < 0.3) continue;
      const a = arms[i], b = arms[(i + 1) % arms.length], k = Math.min(a.length - 1, Math.round(r * 6) + (rnd() < 0.5 ? 0 : 1));
      g.strokeStyle = `rgba(255,255,255,${0.45 + rnd() * 0.35})`; g.lineWidth = 1.6 + rnd() * 1.2;
      g.beginPath(); g.moveTo(a[k][0], a[k][1]); g.lineTo(b[k][0] + (rnd() - 0.5) * 6, b[k][1] + (rnd() - 0.5) * 6); g.stroke();
    }
  }
  // crushed centre and the hole
  const rg = g.createRadialGradient(m, m, 1, m, m, 30);
  rg.addColorStop(0, 'rgba(255,255,255,0.95)'); rg.addColorStop(0.5, 'rgba(255,255,255,0.55)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg; g.beginPath(); g.arc(m, m, 30, 0, Math.PI * 2); g.fill();
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = 'rgba(0,0,0,1)'; g.beginPath(); g.arc(m, m, 4.5, 0, Math.PI * 2); g.fill();
  g.globalCompositeOperation = 'source-over';
  return tex(c, false);
}

export function shatteredTexture(seed = 9) {
  const N = 256, c = canvas(N), g = c.getContext('2d'), rnd = makeRng(seed);
  const bg = g.createLinearGradient(0, 0, 0, N);
  bg.addColorStop(0, '#1c1f22'); bg.addColorStop(0.55, '#0e1012'); bg.addColorStop(1, '#08090a');
  g.fillStyle = bg; g.fillRect(0, 0, N, N);
  // a hint of a room: a darker floor band and a lighter far wall patch
  g.fillStyle = 'rgba(60,58,52,0.18)'; g.fillRect(N * 0.15, N * 0.18, N * 0.5, N * 0.38);
  // shards stuck in the frame, pointing inward from each edge
  const edge = (side) => {
    let u = 0;
    while (u < N) {
      const w = 14 + rnd() * 34, len = 10 + rnd() * (rnd() < 0.2 ? 90 : 42), tip = u + w * (0.2 + rnd() * 0.6);
      const P = (along, depth) => (side === 0 ? [along, depth] : side === 1 ? [N - depth, along] : side === 2 ? [N - along, N - depth] : [depth, N - along]);
      const pts = [P(u, -2), P(u + w, -2), P(tip, len)];
      const l = 150 + rnd() * 70;
      g.fillStyle = `rgba(${l * 0.82 | 0},${l * 0.9 | 0},${l | 0},${0.55 + rnd() * 0.3})`;
      g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); g.lineTo(pts[1][0], pts[1][1]); g.lineTo(pts[2][0], pts[2][1]); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(235,245,255,0.75)'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(pts[1][0], pts[1][1]); g.lineTo(pts[2][0], pts[2][1]); g.stroke();
      u += w + rnd() * 10;
    }
  };
  for (let s = 0; s < 4; s++) edge(s);
  return tex(c, true);
}
