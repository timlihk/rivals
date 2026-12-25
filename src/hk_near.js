// Central's small dressing (fixings, door furniture, litter, covers, sign plates): everything a player only
// reads within a few tens of metres. It is built per map cell from two materials, a vertex-coloured paint
// and one drawn sheet of marks and plates (a canvas, no image file), and each cell's meshes are hidden
// beyond the tier's `nearCut` distance (src/hk_tiers.js, applied in src/hk_frame.js). Nothing here collides.
import * as THREE from 'three';
import { withAO } from './materials.js';
import { HK_BOUNDS as B } from './hk_config.js';

const CELL = 38, N = 8, PX = 128, FONT = '"PingFang HK","Heiti TC",sans-serif';
const copies = new WeakMap();
// A copy of `src` for the map cell of (x, z): same program, its own mesh, so the cell can be cut by distance.
export function nearOf(src, x, z) {
  if (!copies.has(src)) copies.set(src, new Map());
  const key = Math.floor((x - B.minX) / CELL) + ',' + Math.floor((z - B.minZ) / CELL), set = copies.get(src);
  if (!set.has(key)) {
    const m = src.clone();
    m.onBeforeCompile = src.onBeforeCompile; m.customProgramCacheKey = src.customProgramCacheKey; m.userData.hkNear = 1;
    set.set(key, m);
  }
  return set.get(key);
}
// The far twin of a near copy: drawn where the near one is not (a car's low version).
const farSrc = new WeakMap();
export function farOf(src, x, z) {
  if (!farSrc.has(src)) { const m = src.clone(); m.onBeforeCompile = src.onBeforeCompile; m.customProgramCacheKey = src.customProgramCacheKey; farSrc.set(src, m); }
  const m = nearOf(farSrc.get(src), x, z);
  m.userData.hkNear = 0; m.userData.hkFar = 1;
  return m;
}

// Vehicles (cars, trams, buses) share one twin of each of their materials, so those of a cell are one mesh, and
// their near versions give way at VEHICLE_CUT of the tier's near distance: the shadow and road-mirror passes
// draw whatever stands within that distance, seen or not.
const VEHICLE_CUT = 0.55, twins = new WeakMap();
export function vehicleOf(src) {
  if (!twins.has(src)) { const m = src.clone(); m.onBeforeCompile = src.onBeforeCompile; m.customProgramCacheKey = src.customProgramCacheKey; m.userData.hkCut = VEHICLE_CUT; twins.set(src, m); }
  return twins.get(src);
}

// ---- the sheet: cast covers, gratings, litter, tyre marks, sign plates, signal figures (64 cells of 128 px)
let sheet = null;
const CELLS = {};
function drawSheet() {
  const c = document.createElement('canvas'); c.width = c.height = N * PX;
  const x0 = c.getContext('2d'), x = x0.arc ? x0 : new Proxy(x0, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })) }); // a test's stand-in canvas draws nothing
  const R = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const cell = (name, gx, gy, gw, gh, draw) => {
    CELLS[name] = [gx / N, 1 - (gy + gh) / N, (gx + gw) / N, 1 - gy / N];
    x.save(); x.translate(gx * PX, gy * PX); x.beginPath(); x.rect(0, 0, gw * PX, gh * PX); x.clip(); draw(gw * PX, gh * PX); x.restore();
  };
  const disc = (cx, cy, r, f) => { x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fillStyle = f; x.fill(); };
  const text = (s, cx, cy, px, f, w = 700) => { x.font = w + ' ' + px + 'px ' + FONT; x.fillStyle = f; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(s, cx, cy); };
  const speck = (w, h, n, a, seed) => { for (let i = 0; i < n; i++) { x.fillStyle = 'rgba(' + (R(seed + i) < 0.5 ? '0,0,0,' : '150,120,80,') + a * R(seed + i * 3) + ')'; x.fillRect(R(seed + i * 5) * w, R(seed + i * 7) * h, 1 + 3 * R(seed + i * 9), 1 + 3 * R(seed + i * 11)); } };
  // round covers: a frame, a chequered lid, a lettered band (what the main is, never whose)
  [['水 WATER', 'w'], ['渠 DRAIN', 'd'], ['電 ELEC', 'e'], ['訊 TEL', 't'], ['煤 GAS', 'g'], ['消防 FH', 'f']].forEach(([s, k], i) => cell('cv' + k, i, 0, 1, 1, (w) => {
    disc(64, 64, 62, '#1b1a18'); disc(64, 64, 56, '#3a3733'); disc(64, 64, 52, '#2a2826');
    x.save(); x.beginPath(); x.arc(64, 64, 50, 0, 7); x.clip();
    for (let a = 0; a < 16; a++) for (let b2 = 0; b2 < 16; b2++) if ((a + b2) % 2) { x.fillStyle = '#45413b'; x.fillRect(a * 8 + 1, b2 * 8 + 1, 6, 6); }
    x.fillStyle = '#2a2826'; x.fillRect(8, 50, 112, 28); x.restore();
    text(s, 64, 65, 17, '#6a655c'); speck(w, w, 60, 0.5, i * 9 + 1);
    for (const a of [0.8, 3.9]) disc(64 + 44 * Math.cos(a), 64 + 44 * Math.sin(a), 3.5, '#0c0c0b');
  }));
  cell('grille', 6, 0, 1, 1, () => { // tree grille: a square casting, slots round the stem
    x.fillStyle = '#24221f'; x.fillRect(1, 1, 126, 126);
    for (let r = 0; r < 4; r++) for (let a = 0; a < 28; a++) { const t = a / 28 * 6.283, r0 = 24 + r * 11; if (Math.max(Math.abs(Math.cos(t)), Math.abs(Math.sin(t))) * (r0 + 8) > 60) continue; x.strokeStyle = '#050505'; x.lineWidth = 3; x.beginPath(); x.moveTo(64 + Math.cos(t) * r0, 64 + Math.sin(t) * r0); x.lineTo(64 + Math.cos(t) * (r0 + 8), 64 + Math.sin(t) * (r0 + 8)); x.stroke(); }
    x.globalCompositeOperation = 'destination-out'; disc(64, 64, 19, '#000'); x.globalCompositeOperation = 'source-over';
    x.strokeStyle = '#3c3934'; x.lineWidth = 2; x.strokeRect(3, 3, 122, 122); x.beginPath(); x.moveTo(64, 2); x.lineTo(64, 44); x.moveTo(64, 84); x.lineTo(64, 126); x.stroke(); speck(128, 128, 50, 0.5, 77);
  });
  cell('gully', 7, 0, 1, 1, () => { x.fillStyle = '#1d1c1a'; x.fillRect(14, 2, 100, 124); x.strokeStyle = '#3f3c37'; x.lineWidth = 3; x.strokeRect(16, 4, 96, 120); x.fillStyle = '#030303'; for (let i = 0; i < 8; i++) x.fillRect(26, 12 + i * 14, 76, 7); x.fillStyle = 'rgba(70,55,35,.6)'; x.fillRect(26, 96, 50, 22); });
  cell('rc', 0, 1, 2, 1, (w) => { // two-leaf chamber cover
    x.fillStyle = '#1a1917'; x.fillRect(2, 14, 252, 100); x.fillStyle = '#34322e'; x.fillRect(8, 20, 118, 88); x.fillRect(130, 20, 118, 88);
    x.fillStyle = '#403d38'; for (let a = 0; a < 30; a++) for (let b2 = 0; b2 < 11; b2++) if ((a + b2) % 2 && (a < 9 || a > 20 || b2 < 3 || b2 > 6)) x.fillRect(10 + a * 8, 22 + b2 * 8, 5, 5);
    text('電纜 CABLE', 128, 64, 17, '#6a655c'); for (const px of [20, 112, 142, 236]) disc(px, 64, 3, '#0a0a0a'); speck(w, 128, 80, 0.5, 31);
  });
  cell('chan', 2, 1, 2, 1, () => { x.fillStyle = '#201f1d'; x.fillRect(0, 44, 256, 40); x.fillStyle = '#040404'; for (let i = 0; i < 26; i++) x.fillRect(4 + i * 10, 50, 5, 28); x.fillStyle = '#3a3733'; x.fillRect(0, 44, 256, 3); x.fillRect(0, 81, 256, 3); x.fillStyle = 'rgba(80,62,38,.55)'; x.fillRect(120, 50, 70, 28); });
  const leaf = (lx, ly, s, a, f) => { x.save(); x.translate(lx, ly); x.rotate(a); x.fillStyle = f; x.beginPath(); x.moveTo(-s, 0); x.quadraticCurveTo(0, -s * 0.62, s, 0); x.quadraticCurveTo(0, s * 0.62, -s, 0); x.fill(); x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 1; x.beginPath(); x.moveTo(-s, 0); x.lineTo(s, 0); x.stroke(); x.restore(); };
  for (const k of [0, 1]) cell('leaf' + k, 4 + k, 1, 1, 1, () => { for (let i = 0; i < 9 + k * 14; i++) leaf(14 + R(i + k * 40) * 100, 14 + R(i * 3 + k) * 100, 7 + 6 * R(i * 5), R(i * 7) * 6.3, ['#6b5a1e', '#4a3a16', '#7a4a1c', '#3d4a1c', '#8a7430'][i % 5]); });
  cell('butts', 6, 1, 1, 1, () => { // cigarette ends, a bottle cap, a ticket stub
    for (let i = 0; i < 9; i++) { x.save(); x.translate(12 + R(i + 3) * 104, 12 + R(i * 3 + 1) * 104); x.rotate(R(i * 7) * 6.3); x.fillStyle = '#d8d2c4'; x.fillRect(-7, -2, 9, 4); x.fillStyle = '#b8793a'; x.fillRect(2, -2, 6, 4); x.fillStyle = '#2b2622'; x.fillRect(-9, -2, 2, 4); x.restore(); }
    disc(96, 30, 5, '#8c8f92'); disc(96, 30, 3, '#5c6064'); x.fillStyle = '#c9c2a8'; x.save(); x.translate(30, 92); x.rotate(0.5); x.fillRect(0, 0, 16, 9); x.restore();
  });
  cell('gum', 7, 1, 1, 1, () => { for (let i = 0; i < 13; i++) { const g = 30 + R(i) * 50; disc(10 + R(i * 3 + 2) * 108, 10 + R(i * 5 + 4) * 108, 3 + R(i * 7) * 4, 'rgba(' + g + ',' + g + ',' + g + ',' + (0.5 + 0.4 * R(i * 9)) + ')'); } });
  for (const k of [0, 1]) cell('tyre' + k, k * 4, 2, 4, 1, (w) => { // rubber laid down under braking: two tracks, the tread showing where it thins
    for (const ty of [34, 94]) for (let i = 0; i < w; i += 2) { const a = Math.sin(i / w * Math.PI) ** 1.5 * (0.55 + 0.3 * R(i + k * 99)) * (k ? 0.7 : 1); x.fillStyle = 'rgba(8,8,9,' + a + ')'; x.fillRect(i, ty - 11 + (k ? 6 * Math.sin(i / 60) : 0), 2, 22); if (i % 6 === 0) { x.clearRect(i, ty - 4, 1, 2); x.clearRect(i + 2, ty + 5, 1, 2); } }
  });
  cell('shade', 0, 3, 1, 1, () => { const g = x.createRadialGradient(64, 64, 4, 64, 64, 62); g.addColorStop(0, 'rgba(0,0,0,.78)'); g.addColorStop(0.55, 'rgba(0,0,0,.4)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); });
  cell('oil', 1, 3, 1, 1, () => {
    const drawSeep = (cx, cy, rx, ry, rot, a) => {
      x.save(); x.translate(cx, cy); x.rotate(rot); x.scale(rx, ry);
      const g = x.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, `rgba(7,8,9,${a})`);
      g.addColorStop(0.42, `rgba(11,13,15,${a * 0.65})`);
      g.addColorStop(0.75, `rgba(18,24,28,${a * 0.22})`);
      g.addColorStop(1, 'rgba(18,24,28,0)');
      x.fillStyle = g; x.beginPath(); x.arc(0, 0, 1, 0, 7); x.fill(); x.restore();
    };
    drawSeep(64, 64, 42, 26, 0.25, 0.52);
    drawSeep(54, 58, 22, 16, -0.4, 0.34);
    drawSeep(78, 70, 18, 13, 0.7, 0.28);
  });
  cell('drip', 2, 3, 1, 1, () => { for (let i = 0; i < 22; i++) { const g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, 'rgba(20,18,14,' + (0.25 + 0.5 * R(i + 5)) + ')'); g.addColorStop(0.3 + 0.7 * R(i * 3), 'rgba(20,18,14,0)'); x.fillStyle = g; x.fillRect(R(i * 7) * 124, 0, 2 + 7 * R(i * 11), 128); } });
  cell('paper', 3, 3, 1, 1, () => { x.save(); x.translate(64, 64); x.rotate(0.3); x.fillStyle = '#cfcabb'; x.fillRect(-40, -28, 80, 56); x.fillStyle = '#8d2a22'; x.fillRect(-40, -28, 80, 12); x.fillStyle = '#77736a'; for (let i = 0; i < 5; i++) x.fillRect(-34, -8 + i * 7, 50 + 18 * R(i), 2); x.restore(); });
  // sign plates: symbols only
  const plate = (name, gx, gy, bg, draw) => cell(name, gx, gy, 1, 1, () => { disc(64, 64, 62, '#e9e9e4'); disc(64, 64, 58, bg); draw(); speck(128, 128, 24, 0.25, gx * 5) ; });
  const arrow = (a) => { x.save(); x.translate(64, 64); x.rotate(a); x.fillStyle = '#f2f2ee'; x.beginPath(); x.moveTo(-8, 36); x.lineTo(8, 36); x.lineTo(8, -8); x.lineTo(26, -8); x.lineTo(0, -40); x.lineTo(-26, -8); x.lineTo(-8, -8); x.fill(); x.restore(); };
  plate('ahead', 4, 3, '#1c4f9c', () => arrow(0)); plate('keep', 5, 3, '#1c4f9c', () => arrow(-2.36));
  plate('noentry', 6, 3, '#b3201a', () => { x.fillStyle = '#f2f2ee'; x.fillRect(22, 54, 84, 20); });
  cell('warn', 7, 3, 1, 1, () => { x.fillStyle = '#b3201a'; x.beginPath(); x.moveTo(64, 6); x.lineTo(124, 116); x.lineTo(4, 116); x.fill(); x.fillStyle = '#f2f2ee'; x.beginPath(); x.moveTo(64, 30); x.lineTo(104, 104); x.lineTo(24, 104); x.fill(); x.fillStyle = '#16181a'; x.fillRect(59, 52, 10, 30); disc(64, 93, 6, '#16181a'); });
  const man = (cx, f, walk) => { disc(cx, 30, 10, f); x.fillStyle = f; x.fillRect(cx - 10, 42, 20, 34); x.save(); x.translate(cx, 76); for (const s of [-1, 1]) { x.save(); x.rotate(walk ? s * 0.45 : 0); x.fillRect(s * 5 - 4, 0, 8, 34); x.restore(); } x.restore(); if (walk) { x.save(); x.translate(cx, 46); x.rotate(0.7); x.fillRect(-4, 0, 7, 26); x.restore(); } };
  cell('cross', 0, 4, 1, 1, () => { x.fillStyle = '#1c4f9c'; x.fillRect(2, 2, 124, 124); x.fillStyle = '#f2f2ee'; x.beginPath(); x.moveTo(64, 10); x.lineTo(120, 116); x.lineTo(8, 116); x.fill(); man(64, '#16181a', 1); });
  cell('pedR', 1, 4, 1, 1, () => { x.fillStyle = '#050505'; x.fillRect(0, 0, 128, 128); man(64, '#ff2a1a', 0); });
  cell('pedG', 2, 4, 1, 1, () => { x.fillStyle = '#050505'; x.fillRect(0, 0, 128, 128); man(64, '#2cff7a', 1); });
  cell('park', 3, 4, 1, 1, () => { x.fillStyle = '#1c4f9c'; x.fillRect(2, 2, 124, 124); text('P', 64, 68, 96, '#f2f2ee'); });
  // trade pictograms for the blade signs: cup, book, cross, clock, bowl, loaf, scissors, coin
  const pic = (i, bg, fg, draw) => cell('pic' + i, 4 + i % 4, 4 + (i >> 2), 1, 1, () => { x.fillStyle = bg; x.fillRect(0, 0, 128, 128); x.strokeStyle = x.fillStyle = fg; x.lineWidth = 7; x.strokeRect(8, 8, 112, 112); draw(); });
  pic(0, '#7a1f18', '#f4e6c2', () => { x.fillRect(38, 48, 44, 36); x.beginPath(); x.arc(86, 62, 12, -1.4, 1.4); x.stroke(); x.fillRect(30, 90, 60, 6); });
  pic(1, '#f1ecdf', '#1d3f6e', () => { x.fillRect(28, 40, 32, 50); x.fillRect(66, 40, 32, 50); });
  pic(2, '#f2fbf5', '#0f6b4f', () => { x.fillRect(52, 28, 24, 72); x.fillRect(28, 52, 72, 24); });
  pic(3, '#16233f', '#f6e7b0', () => { x.beginPath(); x.arc(64, 64, 32, 0, 7); x.stroke(); x.fillRect(61, 40, 6, 26); x.fillRect(61, 60, 22, 6); });
  pic(4, '#d9a514', '#231a0c', () => { x.beginPath(); x.arc(64, 60, 34, 0, 3.1416); x.fill(); x.fillRect(48, 94, 32, 6); x.fillRect(40, 34, 5, 18); x.fillRect(62, 30, 5, 22); x.fillRect(84, 34, 5, 18); });
  pic(5, '#f1dcb4', '#6b3414', () => { x.beginPath(); x.ellipse(64, 68, 38, 22, 0, 0, 7); x.fill(); });
  pic(6, '#1f2a2e', '#e8edf0', () => { x.beginPath(); x.moveTo(34, 34); x.lineTo(94, 94); x.moveTo(94, 34); x.lineTo(34, 94); x.stroke(); disc(34, 98, 9, '#e8edf0'); disc(94, 98, 9, '#e8edf0'); });
  pic(7, '#f4f1e8', '#7a5a12', () => { x.beginPath(); x.arc(64, 64, 30, 0, 7); x.stroke(); x.fillRect(60, 46, 8, 36); });
  cell('times', 0, 6, 2, 2, (w, h) => { // timetable: ruled columns of grey ticks, no words to read beyond the heading
    x.fillStyle = '#eceae2'; x.fillRect(0, 0, w, h); x.fillStyle = '#1c3f6e'; x.fillRect(0, 0, w, 34); text('時間表 TIMETABLE', w / 2, 18, 17, '#f4f4f0');
    for (let col = 0; col < 3; col++) { x.fillStyle = '#b9b5a8'; x.fillRect(12 + col * 80, 44, 72, 14); for (let r = 0; r < 22; r++) { x.fillStyle = r % 2 ? '#5d5b55' : '#77746c'; for (let k = 0; k < 4; k++) if (R(col * 99 + r * 7 + k) > 0.2) x.fillRect(14 + col * 80 + k * 17, 64 + r * 8, 12, 3); } }
    x.fillStyle = 'rgba(120,100,60,.18)'; x.fillRect(0, h - 40, w, 40);
  });
  cell('route', 2, 6, 2, 2, (w, h) => { // route diagram: a line of stops, nothing named
    x.fillStyle = '#f0eee6'; x.fillRect(0, 0, w, h); x.fillStyle = '#0f6b4f'; x.fillRect(0, 0, w, 34); text('路線 ROUTE', w / 2, 18, 17, '#f4f4f0');
    x.strokeStyle = '#0f6b4f'; x.lineWidth = 6; x.beginPath(); x.moveTo(30, 70); x.lineTo(30, 230); x.lineTo(150, 230); x.stroke();
    for (let i = 0; i < 9; i++) { const px = i < 6 ? 30 : 30 + (i - 5) * 40, py = i < 6 ? 70 + i * 32 : 230; disc(px, py, 8, '#f0eee6'); x.lineWidth = 3; x.beginPath(); x.arc(px, py, 8, 0, 7); x.stroke(); x.fillStyle = '#6d6a62'; if (i < 6) x.fillRect(50, py - 3, 60 + 50 * R(i), 5); }
    x.fillStyle = '#b3201a'; x.fillRect(180, 60, 60, 60); text('i', 210, 92, 44, '#f4f4f0');
  });
  cell('poster', 4, 6, 2, 2, (w, h) => { // a poster case with nothing advertised: bands of colour, sun-faded
    const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#2c6c86'); g.addColorStop(0.6, '#d7c9a0'); g.addColorStop(1, '#c2603a'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    disc(170, 90, 46, 'rgba(250,240,200,.75)'); x.fillStyle = 'rgba(20,40,50,.55)'; x.beginPath(); x.moveTo(0, 190); x.lineTo(90, 120); x.lineTo(150, 170); x.lineTo(210, 130); x.lineTo(256, 180); x.lineTo(256, 256); x.lineTo(0, 256); x.fill();
    x.fillStyle = 'rgba(255,255,255,.14)'; x.fillRect(0, 0, w, h);
  });
  cell('white', 6, 6, 1, 1, () => { x.fillStyle = '#fff'; x.fillRect(0, 0, 128, 128); });
  // number plates that cannot be read (smudges where the characters would be) and the taxi's roof sign
  [['plateF', '#e4e4de'], ['plateR', '#d9b21c']].forEach(([name, bg], k) => cell(name, 7, 6 + k * 0.25, 1, 0.22, (w, h) => {
    x.fillStyle = '#101010'; x.fillRect(0, 0, w, h); x.fillStyle = bg; x.fillRect(2, 2, w - 4, h - 4);
    for (let i = 0; i < 6; i++) { const cx = 18 + i * 17 + (i > 1 ? 8 : 0), g = x.createRadialGradient(cx, h / 2, 1, cx, h / 2, 9); g.addColorStop(0, 'rgba(20,20,20,.85)'); g.addColorStop(1, 'rgba(20,20,20,0)'); x.fillStyle = g; x.fillRect(cx - 9, 4, 18, h - 8); }
  }));
  cell('taxi', 7, 6.5, 1, 0.34, (w, h) => { x.fillStyle = '#f3efe2'; x.fillRect(0, 0, w, h); text('TAXI', w / 2, h / 2 + 1, 30, '#b3201a', 800); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

const kits = new WeakMap();
// Materials of the near dressing for a library M: paint (vertex colours), mark (flat on the ground, blended),
// plate (upright, cut out), lit (plate that glows: signal figures, the lit case).
export function nearKit(M) {
  if (kits.has(M)) return kits.get(M);
  if (!sheet && typeof document !== 'undefined') sheet = drawSheet();
  const std = (o) => withAO(new THREE.MeshStandardMaterial({ metalness: 0, ...o }), 'simple-hk', M.airHook);
  const kit = {
    paint: std({ vertexColors: true, roughness: 0.55 }), metal: std({ vertexColors: true, roughness: 0.32, metalness: 0.85 }),
    mark: std({ map: sheet, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16, roughness: 0.7 }), // rank 4 of src/hk_geo.js groundLayer: over the paint
    plate: std({ map: sheet, alphaTest: 0.4, roughness: 0.5 }),
    lit: std({ map: sheet, emissiveMap: sheet, emissive: new THREE.Color(1, 1, 1), emissiveIntensity: 0.9, roughness: 0.4 }),
  };
  kit.mark.userData.noShadow = true;
  kits.set(M, kit);
  return kit;
}

const _c = new THREE.Color();
// Geometry with one colour (sRGB) on every vertex, ready for the paint or metal material.
export function tinted(g, r, gr, b) {
  _c.setRGB(r, gr, b, THREE.SRGBColorSpace);
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return g;
}

// Points every uv of g at the middle of a sheet cell (a plain lit or coloured solid in the sheet materials).
export function solid(g, name = 'white') {
  const c = CELLS[name] || [0, 0, 1, 1], uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (c[0] + c[2]) / 2, (c[1] + c[3]) / 2);
  return g;
}

// A quad showing sheet cell `name`: flat on the ground at height y (w along x, d along z, turned by ry), or
// upright when h is given (w wide, h high, facing +z before ry; both faces drawn).
export function sheetQuad(name, x, y, z, w, d, ry = 0, h = 0, rep = 1) {
  const c = CELLS[name] || [0, 0, 1, 1], cs = Math.cos(ry), sn = Math.sin(ry), pos = [], uv = [], nor = [], idx = [];
  for (let i = 0; i < rep; i++) for (const [a, b2, u, v] of [[-0.5, -0.5, 0, 0], [0.5, -0.5, 1, 0], [0.5, 0.5, 1, 1], [-0.5, 0.5, 0, 1]]) {
    const lx = (a + i - (rep - 1) / 2) * w, lz = h ? 0 : -b2 * d;
    pos.push(x + lx * cs + lz * sn, y + (h ? b2 * h : 0), z - lx * sn + lz * cs); uv.push(c[0] + (c[2] - c[0]) * u, c[1] + (c[3] - c[1]) * v);
    if (h) nor.push(sn, 0, cs); else nor.push(0, 1, 0);
  }
  for (let i = 0; i < rep; i++) { const o = i * 4; idx.push(o, o + 1, o + 2, o, o + 2, o + 3); if (h) idx.push(o, o + 2, o + 1, o, o + 3, o + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}

// Adds near dressing to a builder: p(geo, r, g, b) paint, m(...) metal, mark / plate / lit(name, ...) sheet quads.
// mark with h > 0 stands upright (a stain on a wall).
export function nearBuilder(b, M) {
  const K = nearKit(M), at = (g) => { g.computeBoundingBox(); const bb = g.boundingBox; return [(bb.min.x + bb.max.x) / 2, (bb.min.z + bb.max.z) / 2]; };
  const put = (mat, g) => { const [x, z] = at(g); b.add(nearOf(mat, x, z), g); return g; };
  return {
    K,
    P: (g, r, gr, bl) => b.add(K.paint, tinted(g, r, gr, bl)), // always drawn (the body of a thing); p, m and the sheet quads are cut by distance
    p: (g, r, gr, bl) => put(K.paint, tinted(g, r, gr, bl)),
    m: (g, r, gr, bl) => put(K.metal, tinted(g, r, gr, bl)),
    mark: (name, x, z, w, d, ry = 0, y = 0.013, rep = 1, h = 0) => put(K.mark, sheetQuad(name, x, y, z, w, d, ry, h, rep)),
    plate: (name, x, y, z, w, h, ry = 0) => put(K.plate, sheetQuad(name, x, y, z, w, 0, ry, h)),
    lit: (name, x, y, z, w, h, ry = 0) => put(K.lit, sheetQuad(name, x, y, z, w, 0, ry, h)),
  };
}
