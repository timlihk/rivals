// Liveries painted by tools/f4-vehicle-prep.mjs (tools/p6-vehicle-lib.mjs paintLivery). Invented: no real
// operator's colours, name or mark. `bus`: the double-deck bus of the Peak and Central, cream over deep green
// with a gold line, a green rear quarter, a fleet name between the decks and road dirt along the skirt.
import { LIVERY_U as U } from './p6-vehicle-lib.mjs';

// Three invented fleets, one a row of the livery picture (the game picks a row by shifting v, src/vehicle_models.js):
// green over cream, deep red over cream, blue over pale grey. GREEN: the main colour; DEEP: the skirt; GOLD: the line.
const SCHEMES = [
  { GREEN: '#0f5646', DEEP: '#0a3a30', CREAM: '#e9dfc6', GOLD: '#cf9d1c', name: 'PEAK LINE', cn: '山 頂 線', fleet: 'PL 318' },
  { GREEN: '#7a1a17', DEEP: '#4c100e', CREAM: '#e6dcc4', GOLD: '#d8d2c2', name: 'ISLAND LINE', cn: '港 島 線', fleet: 'IL 207' },
  { GREEN: '#1d3f73', DEEP: '#12284a', CREAM: '#dfe2e2', GOLD: '#e3a820', name: 'HARBOUR LINE', cn: '海 港 線', fleet: 'HL 451' },
];

function busSvg(W, H, L, T, b, S) {
  const { GREEN, DEEP, CREAM, GOLD } = S;
  const Y = (y) => (H * (1 - y / T)).toFixed(1), band = (y0, y1, fill, extra = '') => `<rect x="0" y="${Y(y1)}" width="${W}" height="${(H * (y1 - y0) / T).toFixed(1)}" fill="${fill}" ${extra}/>`;
  // x in metres from the tail -> pixels, on the near side (read tail-right) and the off side (tail-left)
  const near = (m) => (U.near[0] + (1 - m / L) * U.near[1]) * W, off = (m) => (U.off[0] + (m / L) * U.off[1]) * W;
  const px = (m) => (m / L) * U.near[1] * W; // a length along the body in pixels
  const quarter = (X) => `<polygon points="${X(0)},${Y(1.4)} ${X(2.9)},${Y(1.4)} ${X(1.15)},${Y(T)} ${X(0)},${Y(T)}" fill="${GREEN}"/>` +
    `<polygon points="${X(2.9)},${Y(1.4)} ${X(3.12)},${Y(1.4)} ${X(1.37)},${Y(T)} ${X(1.15)},${Y(T)}" fill="${GOLD}"/>`;
  const name = (X, mid) => `<text x="${X(mid)}" y="${Y(2.84)}" font-family="Helvetica Neue, Arial, sans-serif" font-weight="700" font-style="italic" font-size="${(H * 0.42 / T).toFixed(1)}" text-anchor="middle" fill="${GREEN}" textLength="${px(3.9).toFixed(0)}">${S.name}</text>` +
    `<text x="${X(mid) + (X === near ? 1 : -1) * 0}" y="${Y(3.27)}" font-family="PingFang HK, PingFang SC, Heiti SC, sans-serif" font-weight="600" font-size="${(H * 0.2 / T).toFixed(1)}" text-anchor="middle" fill="${GREEN}" textLength="${px(1.7).toFixed(0)}">${S.cn}</text>`;
  const fleet = (X, at) => `<text x="${X(at)}" y="${Y(1.02)}" font-family="Helvetica Neue, Arial, sans-serif" font-weight="700" font-size="${(H * 0.15 / T).toFixed(1)}" text-anchor="middle" fill="${CREAM}" textLength="${px(0.62).toFixed(0)}">${S.fleet}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
<defs>
 <linearGradient id="dirt" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#4a4034" stop-opacity="0.62"/><stop offset="0.45" stop-color="#4a4034" stop-opacity="0.2"/><stop offset="1" stop-color="#4a4034" stop-opacity="0"/></linearGradient>
 <linearGradient id="roof" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a5446" stop-opacity="0.3"/><stop offset="1" stop-color="#5a5446" stop-opacity="0"/></linearGradient>
 <filter id="mottle" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.012 0.05" numOctaves="3" seed="7"/><feColorMatrix type="matrix" values="0 0 0 0 0.2  0 0 0 0 0.18  0 0 0 0 0.15  0.9 0.9 0 0 -0.62"/></filter>
 <filter id="streak" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.09 0.004" numOctaves="2" seed="3"/><feColorMatrix type="matrix" values="0 0 0 0 0.16  0 0 0 0 0.15  0 0 0 0 0.13  1.2 0.6 0 0 -0.78"/></filter>
</defs>
${band(0, T, CREAM)}
${band(0, 1.4, GREEN)}${band(0, 0.4, DEEP)}${band(1.4, 1.46, GOLD)}
${band(2.62, 2.66, GREEN)}${band(3.5, 3.54, GREEN)}${band(4.62, 4.67, GREEN)}
${quarter(near)}${quarter(off)}
<rect x="${(U.rear - 0.004) * W}" y="0" width="${0.008 * W}" height="${H}" fill="${GREEN}"/>
${name(near, 6.9)}${name(off, 6.3)}${fleet(near, 3.3)}${fleet(off, 10.9)}
<rect x="0" y="0" width="${W}" height="${H}" filter="url(#mottle)" opacity="0.2"/>
<rect x="0" y="${Y(3.5)}" width="${W}" height="${(H * 3.5 / T).toFixed(1)}" filter="url(#streak)" opacity="0.28"/>
<rect x="0" y="${Y(1.25)}" width="${W}" height="${(H * 1.25 / T).toFixed(1)}" fill="url(#dirt)"/>
<rect x="0" y="0" width="${W}" height="${(H * 0.25 / T).toFixed(1)}" fill="url(#roof)"/>
</svg>`;
}

// every pixel of a texture through fn(r, g, b) -> [r, g, b]
async function remap(tex, sharp, fn) {
  const img = await sharp(Buffer.from(tex.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < img.data.length; i += 4) { const o = fn(img.data[i], img.data[i + 1], img.data[i + 2]); img.data[i] = o[0]; img.data[i + 1] = o[1]; img.data[i + 2] = o[2]; }
  tex.setImage(new Uint8Array(await sharp(img.data, { raw: img.info }).png().toBuffer())).setMimeType('image/png');
}
const isBeige = (r, g, b) => r > 95 && r >= g && g > b && r - b > 18 && r - b < 90;
// what is left of the old paint on mixed triangles takes the cream, keeping its shading
const toCream = (r, g, b) => (isBeige(r, g, b) ? (() => { const k = r / 170; return [Math.min(255, 233 * k), Math.min(255, 223 * k), Math.min(255, 198 * k)].map(Math.round); })() : [r, g, b]);

// The destination blind in the bus picture (a panel 68 x 255 px of a 1024 px picture, read top to bottom): a
// route number and a place in amber dots.
async function blind(tex, sharp) {
  const w = 255, h = 68, svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs>
<pattern id="dots" width="3" height="3" patternUnits="userSpaceOnUse"><rect width="3" height="3" fill="#000"/><circle cx="1.5" cy="1.5" r="1.25" fill="#fff"/></pattern>
<mask id="m"><rect width="${w}" height="${h}" fill="url(#dots)"/></mask></defs>
<rect width="${w}" height="${h}" fill="#161b1d"/>
<g mask="url(#m)" fill="#f2a516" font-family="Helvetica Neue, Arial, sans-serif" font-weight="700">
<text x="14" y="50" font-size="46">15</text><text x="84" y="34" font-size="27" font-family="PingFang HK, PingFang SC, Heiti SC, sans-serif">山頂</text><text x="84" y="59" font-size="22" textLength="150">THE PEAK</text></g></svg>`;
  const patch = await sharp(Buffer.from(svg)).rotate(90).flip().png().toBuffer();
  const meta = await sharp(Buffer.from(tex.getImage())).metadata(), k = meta.width / 1024;
  const scaled = k === 1 ? patch : await sharp(patch).resize(Math.round(h * k), Math.round(w * k)).png().toBuffer();
  tex.setImage(new Uint8Array(await sharp(Buffer.from(tex.getImage())).composite([{ input: scaled, left: Math.round(790 * k), top: 0 }]).png().toBuffer())).setMimeType('image/png');
}

export const LIVERY = Object.freeze({
  bus: { from: ['bus_body', 'bus_f'], isPaint: isBeige, svg: SCHEMES.map((S) => (W, H, L, T, b) => busSvg(W, H, L, T, b, S)), W: 4096, H: 512,
    tex: { bus_f: async (t, sharp) => { await remap(t, sharp, toCream); await blind(t, sharp); }, bus_body: (t, sharp) => remap(t, sharp, toCream) } },
});
