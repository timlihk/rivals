// Lookout furniture of The Peak: coin-operated viewing binoculars along the railings, visitor notice boards
// with a generic panorama and trail map, and the bins, bollards, benches and lamps of the summit plaza.
// Generic content only (place names, no brands). Keeps the Hold B pocket around (0, 16, -7) clear by 9 m.
import * as THREE from 'three';
import { withAO } from './materials.js';
import { boxGeo, cylGeo, place } from './geo.js';
import { bollard, litterBin, streetLamp } from './hk_props.js';
import { noCast } from './peak_far.js';
import { lift } from './peak_look.js';
import { bench } from './peak_walk.js';
import { PEAK_LEVELS as L } from './peak_config.js';
import { canvasTexture, leanCanvas } from './peak_canvas.js';

// Coin-operated binoculars on a pedestal, looking along -z rotated by ry.
export function coinScope(b, P, x, y, z, ry = 0) {
  const c = Math.cos(ry), s = Math.sin(ry);
  // f: metres forward (towards the view), u: metres to the right
  const put = (mat, geo, f, u, h, rx = 0) => b.add(noCast(mat), place(geo, x - s * f + c * u, y + h, z - c * f - s * u, ry, rx));
  b.add(noCast(P.dark), place(cylGeo(0.2, 0.24, 0.08, 12), x, y + 0.04, z));
  b.add(noCast(P.railGreen), place(cylGeo(0.08, 0.1, 1.02, 10), x, y + 0.55, z));
  put(P.railGreen, boxGeo(0.3, 0.12, 0.2, 0.03), 0, 0, 1.1);
  put(P.railGreen, boxGeo(0.42, 0.3, 0.36, 0.06), 0, 0, 1.33);
  put(P.brass, boxGeo(0.12, 0.08, 0.02), -0.12, 0.12, 1.25);
  for (const u of [-0.11, 0.11]) {
    put(P.dark, cylGeo(0.075, 0.075, 0.2, 10), 0.26, u, 1.36, Math.PI / 2);
    put(P.dark, cylGeo(0.035, 0.04, 0.1, 8), -0.22, u, 1.38, Math.PI / 2);
  }
  b.collider(x - 0.25, y, z - 0.25, x + 0.25, y + 1.5, z + 0.25, { surface: 'metal' });
}

const boardMats = new Map();
function boardMaterial() {
  const lean = leanCanvas();
  if (boardMats.has(lean)) return boardMats.get(lean);
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 512;
  const g = cv.getContext('2d'), font = (w, px) => `${w} ${px}px "PingFang HK","Noto Sans CJK TC",sans-serif`;
  g.fillStyle = '#efeadb'; g.fillRect(0, 0, 1024, 512);
  g.fillStyle = '#1c4a3c'; g.fillRect(0, 0, 1024, 78);
  g.fillStyle = '#f2efe4'; g.font = font(700, 40); g.textBaseline = 'middle';
  g.fillText('山頂觀景  THE PEAK VIEWPOINT', 28, 40);
  // panorama: ridge line, harbour band, tower blocks, labels
  g.fillStyle = '#c9d6dc'; g.fillRect(28, 100, 600, 250);
  g.fillStyle = '#9fb1ad'; g.beginPath(); g.moveTo(28, 200);
  for (let i = 0; i <= 30; i++) g.lineTo(28 + i * 20, 190 - 30 * Math.abs(Math.sin(i * 0.55)) - 8 * Math.sin(i * 1.7));
  g.lineTo(628, 230); g.lineTo(28, 230); g.fill();
  g.fillStyle = '#7f98a8'; g.fillRect(28, 230, 600, 34);
  g.fillStyle = '#5d6b70';
  for (let i = 0; i < 34; i++) { const h = 20 + ((i * 37) % 70); g.fillRect(36 + i * 17, 330 - h, 13, h); }
  g.fillStyle = '#26322f'; g.font = font(600, 22);
  [['九龍 KOWLOON', 80, 168], ['維多利亞港 VICTORIA HARBOUR', 230, 248], ['中環 CENTRAL', 300, 342], ['獅子山 LION ROCK', 430, 138]]
    .forEach(([t, x, y]) => g.fillText(t, x, y));
  // trail map: loop path with distance markers
  g.strokeStyle = '#2a6a4a'; g.lineWidth = 7; g.setLineDash([16, 10]);
  g.beginPath(); g.ellipse(826, 230, 150, 105, -0.25, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
  g.fillStyle = '#b3402e'; g.beginPath(); g.arc(760, 300, 13, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#26322f'; g.font = font(600, 22);
  g.fillText('你在此 YOU ARE HERE', 700, 340);
  g.fillText('環迴步行徑 CIRCLE WALK 3.5 km', 690, 112);
  g.fillStyle = '#1c4a3c'; g.fillRect(0, 440, 1024, 72);
  g.fillStyle = '#f2efe4'; g.font = font(600, 26);
  g.fillText('請保持清潔  PLEASE KEEP THE COUNTRYSIDE CLEAN', 28, 476);
  const tex = canvasTexture(cv, lean);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const m = withAO(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0 }), 'simple');
  m.name = 'Peak Notice Board';
  boardMats.set(lean, m);
  return m;
}

// Free-standing visitor board (2.4 x 1.2 m panel on two posts under a small roof), face turned by ry.
export function noticeBoard(b, P, x, y, z, ry = 0) {
  const c = Math.cos(ry), s = Math.sin(ry);
  for (const u of [-1.3, 1.3]) {
    const px = x + c * u, pz = z - s * u;
    b.add(noCast(P.dark), place(boxGeo(0.1, 2.5, 0.1), px, y + 1.25, pz, ry));
    b.collider(px - 0.1, y, pz - 0.1, px + 0.1, y + 2.5, pz + 0.1, { surface: 'metal' });
  }
  b.add(noCast(P.stuccoSlate), place(boxGeo(2.62, 1.4, 0.08), x, y + 1.55, z, ry));
  b.add(boardMaterial(), place(new THREE.PlaneGeometry(2.44, 1.22), x + s * 0.045, y + 1.55, z + c * 0.045, ry));
  b.add(noCast(P.canopyBronze), place(boxGeo(2.9, 0.08, 0.5), x, y + 2.52, z, ry));
}

export function dressPlaza(b, M, P) {
  const y = L.plazaY, up = lift(b, y);
  for (const [x, z] of [[-19.5, -4.5], [19.5, -4.5], [-10.5, 4.8], [10.5, 4.8], [-21.5, -23], [21.5, -23]]) litterBin(up, P, x, z);
  for (const sx of [-1, 1]) {
    for (const dx of [11.6, 16.4]) bollard(up, P, sx * dx, -14.9);
    bench(b, P, sx * 21.6, y, -14.0, sx > 0 ? -Math.PI / 2 : Math.PI / 2);
    noticeBoard(b, P, sx * 13, y, -26.3, 0);
    streetLamp(b, P, sx * 7.5, 3.6, 0, 1, 3.5, y);
  }
  // coin binoculars along the Lugard Walk railing (the deck pair is in src/peak_walk.js)
  for (const x of [-58, -19, 22, 50, 84]) coinScope(b, P, x, y, -59.3, 0);
}
