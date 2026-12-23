// What is drawn on the drone's texture atlas, cell by cell: panel gaps, screws, vents, printed markings, windings,
// lens coatings. Each painter gets a brush on its cell: col(...) draws paint, hgt(...) draws relief (grey 128 is the
// surface, darker is cut in, lighter stands proud), and mix(...) draws finish (red more rough, blue more metal).
import { DRONE_GUN } from './config_specials.js';
import { PAINT } from './config_drone_look.js';

const css = (hex) => '#' + hex.toString(16).padStart(6, '0');
const FONT = '"DIN Condensed","Arial Narrow","Helvetica Neue",Arial,sans-serif';
const PRINT = '#c9ccbf', DARK = '#1b1d1c', CUT = '#303030';

function line(b, pts, w, tone = CUT, shade = 'rgba(20,21,18,.62)') {
  for (const [ctx, style] of [[b.hgt, tone], [b.col, shade]]) {
    if (!style) continue;
    ctx.strokeStyle = style; ctx.lineWidth = w; ctx.lineJoin = 'round';
    ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
  }
}
const frame = (b, x, y, w, h, lw) => line(b, [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y - lw / 2]], lw);
function dot(ctx, x, y, r, style) { ctx.fillStyle = style; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
function fill(ctx, x, y, w, h, style) { ctx.fillStyle = style; ctx.fillRect(x, y, w, h); }

// A countersunk hex screw.
function screw(b, x, y, r = 4.2) {
  dot(b.hgt, x, y, r + 1.4, '#4a4a4a'); dot(b.hgt, x, y, r, '#8a8a8a'); dot(b.hgt, x, y, r * .45, '#202020');
  dot(b.col, x, y, r + 1.4, 'rgba(20,20,18,.6)'); dot(b.col, x, y, r, '#5d6062'); dot(b.col, x, y, r * .45, '#0c0c0c');
  dot(b.mix, x, y, r, 'rgb(96,0,255)');
}
function print(b, text, x, y, size, turn = 0, style = PRINT) {
  const c = b.col;
  c.save(); c.translate(x, y); c.rotate(turn); c.fillStyle = style; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = `600 ${size}px ${FONT}`; c.fillText(text, 0, 0); c.restore();
}
// A louvre: a dark slot with a raised lip.
function vent(b, x, y, w, h) {
  fill(b.hgt, x - 2, y - 2, w + 4, h + 4, '#a8a8a8'); fill(b.hgt, x, y, w, h, '#101010');
  fill(b.col, x, y, w, h, '#0d0e0e'); fill(b.mix, x, y, w, h, 'rgb(255,0,0)');
}

// The hull skin, unrolled: across is the way round (0 belly, 256 spine, left flank first), down is nose to tail.
// Rows of the skin: belly 0-70, lower bevel 70-100, flank 100-146, shoulder 146-196, spine 196-316, mirrored after.
function shell(b) {
  const { col, hgt } = b;
  fill(col, 0, 0, 512, 512, css(PAINT.shell));
  const mirror = (x) => 512 - x;
  for (const y of [70, 418]) line(b, [[0, y], [512, y]], 2.4);                      // nose and tail castings
  for (const m of [(x) => x, mirror]) {
    line(b, [[m(100), 70], [m(100), 418]], 2.2);                                      // seam between the two shells
    line(b, [[m(196), 70], [m(196), 128], [m(206), 138], [m(206), 418]], 1.8);        // battery bay
    for (const y of [82, 170, 258, 340, 406]) screw(b, m(90), y, 3.6);
    for (const y of [82, 404]) screw(b, m(186), y, 3.6);
    for (let i = 0; i < 6; i++) vent(b, Math.min(m(156), m(184)), 300 + i * 13, 28, 5); // shoulder louvres
    frame(b, Math.min(m(152), m(188)), 176, 36, 74, 1.8);                             // access cover
    for (const [x, y] of [[158, 183], [182, 183], [158, 243], [182, 243]]) screw(b, m(x), y, 2.6);
    fill(hgt, Math.min(m(12), m(58)), 250, 46, 3, '#b0b0b0');
  }
  for (const y of [128, 300]) for (const x of [24, 488]) screw(b, x, y, 3.6);
  for (const x of [18, 494]) frame(b, x - 12, 330, 24, 50, 1.6);
  // print: read from the outside, nose to the right on the right flank and to the left on the left one
  const L = Math.PI / 2, R = -Math.PI / 2;
  print(b, 'UAS 07', 123, 346, 30, L); print(b, 'UAS 07', 389, 346, 30, R);
  print(b, 'CAUTION  ROTATING BLADES', 134, 142, 11, L, '#d8b45a'); print(b, 'CAUTION  ROTATING BLADES', 378, 142, 11, R, '#d8b45a');
  print(b, 'SN 4471-B', 40, 210, 13, L);
  // grime trailing back from the louvres and gathered along the belly seam
  for (const m of [(x) => x, mirror]) for (let i = 0; i < 5; i++) {
    const g = col.createLinearGradient(0, 378, 0, 470);
    g.addColorStop(0, 'rgba(24,22,18,.32)'); g.addColorStop(1, 'rgba(24,22,18,0)');
    fill(col, Math.min(m(156 + i * 6), m(160 + i * 6)), 378, 4, 60 + (i * 37) % 34, g);
  }
}

// Carbon cloth: 2 x 2 twill, the tows standing up a little where they cross on top.
function carbon(b) {
  const T = 4;
  for (let y = 0; y < 256; y += T) for (let x = 0; x < 256; x += T) {
    const warp = ((x / T + y / T) % 4 + 4) % 4 < 2;
    for (let k = 0; k < T; k++) {
      const h = Math.sin((k + .5) / T * Math.PI), v = Math.round(122 + h * 12), a = Math.round((warp ? 236 : 150) * (.72 + .28 * h));
      const at = warp ? [x + k, y, 1, T] : [x, y + k, T, 1];
      fill(b.hgt, ...at, `rgb(${v},${v},${v})`); fill(b.col, ...at, `rgb(${a},${a},${a})`);
    }
  }
}

function battery(b) {
  fill(b.col, 0, 0, 256, 256, css(PAINT.poly));
  frame(b, 8, 8, 240, 240, 3);
  fill(b.col, 28, 84, 200, 104, '#b9bcae'); fill(b.hgt, 28, 84, 200, 104, '#949494');
  print(b, 'Li-ion 6S  22.2 V', 128, 106, 25, 0, DARK); print(b, '6400 mAh  142 Wh', 128, 132, 22, 0, DARK);
  fill(b.col, 40, 150, 176, 2, DARK);
  print(b, 'DO NOT SHORT · DO NOT PUNCTURE', 128, 166, 13, 0, '#8c2318');
  fill(b.col, 28, 194, 200, 12, '#c59a2c');
  for (let x = 28; x < 228; x += 20) { b.col.fillStyle = DARK; b.col.beginPath(); b.col.moveTo(x, 206); b.col.lineTo(x + 10, 194); b.col.lineTo(x + 20, 194); b.col.lineTo(x + 10, 206); b.col.fill(); }
  for (let i = 0; i < 4; i++) { fill(b.hgt, 76 + i * 28, 38, 18, 9, '#505050'); fill(b.col, 76 + i * 28, 38, 18, 9, i < 3 ? '#58d66a' : '#1c2a1e'); }
  dot(b.hgt, 212, 43, 11, '#a0a0a0'); dot(b.col, 212, 43, 9, '#4a4e50');
  for (const [x, y] of [[20, 20], [236, 20], [20, 236], [236, 236]]) screw(b, x, y, 5);
}

function grenade(b) {
  fill(b.col, 0, 0, 256, 128, css(PAINT.olive));
  line(b, [[0, 66], [256, 66]], 2.2, '#9c9c9c', 'rgba(24,26,16,.45)'); // the weld round its middle
  fill(b.col, 0, 24, 256, 7, '#c9a53a');
  for (const x of [64, 192]) { print(b, 'FRAG  M67', x, 46, 15, 0, '#d1b04c'); print(b, 'COMP B', x, 82, 10, 0, '#d1b04c'); }
}

function shroud(b) {
  fill(b.col, 0, 0, 256, 128, '#ececec');
  for (let row = 0; row < 5; row++) for (let i = 0; i < 8; i++) {
    const x = i * 32 + (row % 2 ? 32 : 16), y = 16 + row * 24;
    for (const X of [x, x - 256]) {
      b.hgt.fillStyle = '#060606'; b.col.fillStyle = '#0a0a0a'; b.mix.fillStyle = 'rgb(255,0,0)';
      for (const c of [b.hgt, b.col, b.mix]) { c.beginPath(); c.ellipse(X, y, 7.5, 9.5, 0, 0, Math.PI * 2); c.fill(); }
    }
  }
}
function winding(b) {
  for (let i = 0; i < 12; i++) {
    const x = i * 256 / 12, w = 256 / 12;
    fill(b.col, x, 0, w, 64, '#eeeeee');
    for (let y = 0; y < 64; y += 8) { fill(b.hgt, x, y, w, 5, '#b0b0b0'); fill(b.hgt, x, y + 5, w, 3, '#404040'); fill(b.col, x, y + 5, w, 3, '#5a4630'); }
    fill(b.col, x + w * .72, 0, w * .28, 64, '#101010'); fill(b.hgt, x + w * .72, 0, w * .28, 64, '#080808');
  }
}
// The bell's rim: flux ring below a row of cooling windows.
function bell(b) {
  fill(b.col, 0, 0, 256, 64, '#f0f0f0');
  for (let i = 0; i < 14; i++) { const x = i * 256 / 14 + 3; fill(b.hgt, x, 10, 11, 15, '#0c0c0c'); fill(b.col, x, 10, 11, 15, '#101112'); fill(b.mix, x, 10, 11, 15, 'rgb(255,0,0)'); }
  line(b, [[0, 34], [256, 34]], 2); fill(b.hgt, 0, 50, 256, 3, '#a4a4a4');
}
function bellTop(b) {
  fill(b.col, 0, 0, 128, 128, '#f0f0f0');
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * Math.PI * 2;
    for (const [c, s] of [[b.hgt, '#0a0a0a'], [b.col, '#0c0d0e']]) { c.fillStyle = s; c.beginPath(); c.arc(64, 64, 52, a, a + .58); c.arc(64, 64, 30, a + .50, a + .08, true); c.fill(); }
  }
  dot(b.hgt, 64, 64, 23, '#a0a0a0');
  for (let i = 0; i < 4; i++) screw(b, 64 + Math.cos(i * Math.PI / 2 + .4) * 25, 64 + Math.sin(i * Math.PI / 2 + .4) * 25, 2.6);
}
function brake(b) {
  fill(b.col, 0, 0, 128, 128, '#e4e4e4');
  for (let row = 0; row < 3; row++) for (let i = 0; i < 4; i++) { const y = 28 + row * 20; fill(b.hgt, i * 32 + 5, y, 22, 9, '#050505'); fill(b.col, i * 32 + 5, y, 22, 9, '#070707'); fill(b.mix, i * 32 + 5, y, 22, 9, 'rgb(255,0,0)'); }
  const g = b.col.createLinearGradient(0, 0, 0, 40); // burnt powder at the mouth
  g.addColorStop(0, 'rgba(8,7,6,.9)'); g.addColorStop(1, 'rgba(8,7,6,0)'); fill(b.col, 0, 0, 128, 40, g);
}
function fins(b) {
  fill(b.col, 0, 0, 128, 128, '#e6e6e6');
  for (let y = 4; y < 128; y += 12) { fill(b.hgt, 0, y, 128, 6, '#141414'); fill(b.col, 0, y, 128, 6, '#303234'); }
}
// Coated glass seen down the axis: barrel wall, rings, the dark pupil and its coloured coatings.
function lens(b, outer, inner, tint) {
  const { col } = b, g = col.createRadialGradient(64, 64, 6, 64, 64, 64);
  g.addColorStop(0, inner); g.addColorStop(.34, inner); g.addColorStop(.46, tint); g.addColorStop(.62, outer); g.addColorStop(1, '#08090a');
  fill(col, 0, 0, 128, 128, g);
  for (const [r, s] of [[50, '#1d2022'], [40, '#0a0b0c'], [31, '#24303a']]) { col.strokeStyle = s; col.lineWidth = 2; col.beginPath(); col.arc(64, 64, r, 0, Math.PI * 2); col.stroke(); }
}
function ammo(b) {
  fill(b.col, 0, 0, 128, 128, css(PAINT.olive));
  frame(b, 7, 7, 114, 114, 3);
  print(b, '4.6 × 30', 64, 36, 27, 0, '#d1b04c'); print(b, DRONE_GUN.mag + ' RDS BELTED', 64, 60, 15, 0, '#d1b04c');
  fill(b.col, 22, 74, 84, 2, '#d1b04c'); print(b, 'LOT 0326-114', 64, 90, 12, 0, '#d1b04c');
  for (const [x, y] of [[15, 15], [113, 15], [15, 113], [113, 113]]) screw(b, x, y, 3.4);
}
const swatch = (tone) => (b) => fill(b.col, 0, 0, 512, 512, tone);

export const PAINTERS = Object.freeze({
  shell, carbon, batt: battery, nade: grenade, shroud, winding, bell, bellTop, brake, fins, ammo,
  lens: (b) => lens(b, '#101a26', '#030406', '#2b2350'), irLens: (b) => lens(b, '#4a3524', '#1d1511', '#6a4a2c'),
  paint: swatch('#f4f4f4'), poly: swatch('#f0f0f0'), alu: swatch('#f0f0f0'), steel: swatch('#eeeeee'), rubber: swatch('#f0f0f0'), mark: swatch('#f6f6f6'),
});
