// The leaf atlas of Headland Park's planting, painted in code once per page (512 x 512, colour + cut-out):
//   frond    upper half: one pinnate palm frond, stalk on the left, tip on the right
//   cluster  lower left: a twig of broad evergreen leaves
//   blade    lower right, left part: a fan of long shrub leaves rising from the bottom centre
//   solid    lower right corner: opaque (trunks and branches read their uv here for the cut-out)
// Colour and cut-out are painted on two canvases and joined, so transparent texels keep leaf green and the
// mipmaps do not fringe dark.
import * as THREE from 'three';

export const ATLAS = Object.freeze({
  size: 512,
  frond: [0, 0.5, 1, 1], cluster: [0, 0, 0.5, 0.5], blade: [0.5, 0, 0.75, 0.5], solid: [0.9, 0.1],
});

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const rgb = (r, g, b) => `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;

// A lens-shaped leaf from (x0, y0) to (x1, y1), `w` wide at its belly.
function leaf(c, x0, y0, x1, y1, w, belly = 0.45) {
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
  const mx = x0 + dx * belly, my = y0 + dy * belly;
  c.beginPath();
  c.moveTo(x0, y0);
  c.quadraticCurveTo(mx + nx * w, my + ny * w, x1, y1);
  c.quadraticCurveTo(mx - nx * w, my - ny * w, x0, y0);
  c.fill();
}

// Each painter draws with fill(k, tone): k 0..1 picks a green, tone a part (0 blade, 1 rib, 2 dead).
function paintFrond(c, fill, r) {
  const n = 46, y = 128;
  for (const side of [-1, 1]) for (let i = 0; i < n; i++) {
    if (r() < 0.07) continue;                                  // a leaflet torn away
    const t = i / (n - 1), x = 26 + t * 462;
    const prof = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.75);
    const L = (26 + 92 * prof) * (0.84 + 0.3 * r()), lean = 0.30 + 0.5 * t + 0.14 * (r() - 0.5);
    const x1 = x + L * lean, y1 = y + side * L * Math.sqrt(Math.max(0.05, 1 - lean * lean * 0.6));
    const dead = r() < 0.06 + 0.10 * t;
    fill(c, 0.25 + 0.6 * r(), dead ? 2 : 0);
    leaf(c, x, y, x1, y1, 3.6 + 2.2 * r(), 0.4);
  }
  fill(c, 0.8, 1);
  c.beginPath(); c.moveTo(0, y - 5); c.lineTo(500, y - 0.8); c.lineTo(500, y + 0.8); c.lineTo(0, y + 5); c.fill();
}
function paintCluster(c, fill, r, ox, oy) {
  const cx = ox + 128, by = oy + 252;
  // a few twigs fanning from the bottom centre, leaves alternating along each
  for (let t = 0; t < 5; t++) {
    const a = -Math.PI / 2 + (t - 2) * 0.42 + (r() - 0.5) * 0.2, L = 150 + 70 * r() - Math.abs(t - 2) * 22;
    const ex = cx + Math.cos(a) * L, ey = by + Math.sin(a) * L;
    fill(c, 0.2, 1);
    c.beginPath(); c.moveTo(cx - 2, by); c.lineTo(ex, ey); c.lineTo(cx + 2, by); c.fill();
    const n = 15 + Math.floor(r() * 5);
    for (let i = 0; i < n; i++) {
      const u = 0.14 + 0.86 * (i / (n - 1)), px = cx + (ex - cx) * u, py = by + (ey - by) * u;
      const la = a + (i % 2 ? 1 : -1) * (0.75 + 0.5 * r()), len = 24 + 17 * r();
      const x1 = Math.min(ox + 253, Math.max(ox + 3, px + Math.cos(la) * len)), y1 = Math.min(oy + 253, Math.max(oy + 3, py + Math.sin(la) * len));
      fill(c, r(), r() < 0.04 ? 2 : 0);
      leaf(c, px, py, x1, y1, 5.5 + 3.5 * r(), 0.45);
    }
  }
}
function paintBlade(c, fill, r, ox, oy) {
  const cx = ox + 64, by = oy + 254;
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI / 2 + (i - 3) * 0.2 + (r() - 0.5) * 0.12, L = 190 + 55 * r();
    fill(c, 0.2 + 0.7 * r(), 0);
    leaf(c, cx, by, Math.min(ox + 124, Math.max(ox + 4, cx + Math.cos(a) * L)), Math.max(oy + 4, by + Math.sin(a) * L), 9 + 4 * r(), 0.38);
  }
}

function canvases() {
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = ATLAS.size; return c.getContext('2d'); };
  const colour = mk(), cut = mk();
  if (!colour || !colour.getImageData) return null;
  colour.fillStyle = rgb(58, 92, 30); colour.fillRect(0, 0, 512, 512);
  cut.fillStyle = '#000'; cut.fillRect(0, 0, 512, 512);
  const tint = (c, k, tone) => {
    c.fillStyle = tone === 1 ? rgb(118 + 30 * k, 132 + 26 * k, 58) : tone === 2 ? rgb(120 + 30 * k, 98 + 20 * k, 46)
      : rgb(34 + 62 * k, 74 + 76 * k, 20 + 26 * k);
  };
  const white = (c) => { c.fillStyle = '#fff'; };
  for (const [ctx, fill] of [[colour, tint], [cut, white]]) {
    paintFrond(ctx, fill, rng(11));
    paintCluster(ctx, fill, rng(23), 0, 256);
    paintBlade(ctx, fill, rng(37), 256, 256);
  }
  colour.fillStyle = rgb(92, 78, 60); colour.fillRect(384, 256, 128, 256);
  cut.fillStyle = '#fff'; cut.fillRect(384, 256, 128, 256);
  return [colour.getImageData(0, 0, 512, 512), cut.getImageData(0, 0, 512, 512)];
}

let atlas = null;
export function leafAtlas() {
  if (atlas) return atlas;
  const n = ATLAS.size, data = new Uint8Array(n * n * 4), src = canvases();
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const k = (y * n + x) * 4, s = ((n - 1 - y) * n + x) * 4; // canvas rows run top-down, texture rows bottom-up
    if (src && src[0]?.data) { data[k] = src[0].data[s]; data[k + 1] = src[0].data[s + 1]; data[k + 2] = src[0].data[s + 2]; data[k + 3] = src[1].data[s]; }
    else { data[k] = 58; data[k + 1] = 92; data[k + 2] = 30; data[k + 3] = 255; }
  }
  atlas = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  atlas.name = 'Headland leaf atlas';
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.minFilter = THREE.LinearMipmapLinearFilter; atlas.magFilter = THREE.LinearFilter;
  atlas.generateMipmaps = true; atlas.anisotropy = 4;
  atlas.needsUpdate = true;
  return atlas;
}
