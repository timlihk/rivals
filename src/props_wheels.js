// Road wheels for the built vehicles, in the vehicle kit's part lists (vehicle_mesh.js layout), all
// in the trim material. Styles (vehicle_wheel_styles.js): 'alloy5' five Y-spokes, 'alloy10' ten
// spokes, 'steel' pressed steel with vent holes, 'cap' steel wheel under a plastic trim, 'truck'
// commercial dished disc with hand holes and a hub nose.
//   near: a procedural tyre (rounded shoulder, sidewall bulging past the rim lip), the rim lip and
//         barrel, the face with see-through holes and walls of real depth, lug nuts, centre cap, and
//         behind it a rusty brake disc and caliper (a drum on the truck);
//   mid:  the same silhouette, spokes / holes as flat quads over a dark disc;
//   far:  a 10-sided tyre and a rim disc in the style's average colour.
// Flat tyres sag onto the ground and bulge, the rim sitting lower; a missing wheel leaves the hub,
// studs and brakes. Wheels are procedural at every lod: the scanned tyre (632 triangles) would leave
// 248 for the whole rim, too few for open spokes, a disc and a caliper.
import { vgeo, lin } from './vehicle_mesh.js';
import { revolve, holedFace, fan, polygon, prism, arcBlock, ring } from './vehicle_wheel_geo.js';
import { faceSpec, finishOf, styleOf, rimProfile } from './vehicle_wheel_styles.js';
import { tyreGeo } from './vehicle_wheel_tyre.js';

export const BUDGET = { near: 960, mid: 200, far: 64 };
const SHADOW = lin([0.025, 0.025, 0.027]);
const DISC = lin([0.37, 0.31, 0.27]), HAT = lin([0.2, 0.17, 0.15]), CALIPER = lin([0.17, 0.17, 0.18]);
const NUT = lin([0.62, 0.62, 0.6]), CAPC = lin([0.1, 0.1, 0.11]), DRUM = lin([0.24, 0.19, 0.16]);
const SEG = { rim: 16, disc: 14, cap: 8 };

// Rim bead radius for a tyre of outer radius r (16-17 inch rims on cars, 22.5 inch on the truck).
export function rimRadius(r, style) { return r * (style === 'truck' || r > 0.4 ? 0.6 : 0.65); }

// Adds a wheel centred at (x, y, z) (vehicle space, axle along z) to parts P. o: { r, w, side, lod,
// style, flat, missing, dirt, finish? } (finish: a FINISH name overriding the style's default).
export function wheelParts(P, x, y, z, o) {
  const { r, w } = o, side = o.side < 0 ? -1 : 1, style = styleOf(o.style), lod = o.lod === 'far' || o.lod === 'mid' ? o.lod : 'near';
  const dirt = Math.max(0, Math.min(1, o.dirt ?? 0.3)), drop = o.flat && !o.missing ? r * 0.18 : 0;
  const ctx = { r, w, R: rimRadius(r, style), style, dirt, drop, side, fin: finishOf(style, o.finish), out: [] };
  if (o.missing) missingParts(ctx, lod);
  else if (lod === 'far') farParts(ctx);
  else if (lod === 'mid') midParts(ctx);
  else nearParts(ctx);
  for (const { g, tyre } of ctx.out) {
    if (!tyre && drop) g.translate(0, -drop, 0); // the rim rides lower on a flat tyre
    if (side < 0) g.rotateY(Math.PI);
    g.translate(x, y, z);
    P.trim.push(g);
  }
}

// Pushes geometry g (wheel frame) with colour c (linear) and trim aux.
function add(ctx, g, c, aux, tyre = false) { ctx.out.push({ g: vgeo(g, c, aux), tyre }); }
const rimAux = (ctx, k = 1) => [ctx.fin.rough, ctx.fin.metal, -(0.05 + 0.35 * ctx.dirt) * k];
const scale = (c, k) => c.map((v) => v * k);

function tyre(ctx, lod) { for (const g of tyreGeo(ctx, lod)) ctx.out.push({ g, tyre: true }); }

function nearParts(ctx) {
  const { R, w, style, fin } = ctx, f = faceSpec(style, R, w), col = lin(fin.c);
  tyre(ctx, 'near');
  const rimFin = style === 'cap' ? finishOf('steel', 'black') : fin; // a trim covers a black steel wheel
  add(ctx, revolve(rimProfile(R, w), SEG.rim, 1), lin(rimFin.c), [rimFin.rough, rimFin.metal, -(0.05 + 0.35 * ctx.dirt)]);
  const { face, walls } = holedFace(f.outer, f.holes, f.zf, f.depth, f.hub);
  add(ctx, face, col, rimAux(ctx));
  add(ctx, walls, scale(col, 0.8), rimAux(ctx, 1.3));
  add(ctx, fan(R * 0.93, 16, -w * 0.39), SHADOW, [0.95, 0, 0]); // the dark inboard side of the wheel
  const nutC = style === 'cap' ? col : NUT, { n, pcd, rad, h } = f.nuts;
  for (let k = 0; k < n; k++) {
    const a = Math.PI / 2 + (k / n) * Math.PI * 2, nx = Math.cos(a) * pcd, ny = Math.sin(a) * pcd;
    add(ctx, prism(nx, ny, f.zf(nx, ny) - 0.002, rad, h, 5, 0.8, a), nutC, [0.28, style === 'cap' ? 0.45 : 0.95, -0.2 * ctx.dirt]);
  }
  if (f.centre) add(ctx, revolve(f.centre, SEG.cap, -1), style === 'truck' ? lin([0.22, 0.22, 0.23]) : style === 'cap' ? col : CAPC, [0.35, 0.7, -0.15 * ctx.dirt]);
  if (f.bore) add(ctx, revolve([[f.bore * 0.95, f.hubZ - 0.035], [f.bore * 0.9, f.hubZ - 0.012, true], [0, f.hubZ - 0.008]], 8, -1), HAT, [0.6, 0.5, 0]);
  if (f.behind === 'paint') add(ctx, fan(R * 0.95, 16, w * 0.2), lin([0.05, 0.05, 0.055]), [0.5, 0.3, 0]);
  else if (f.behind === 'drum') drum(ctx, f);
  else brake(ctx, f.hubZ - f.depth - 0.004);
}

// Brake disc (swept face, edge and the darker hub bell rising to `front`) and a caliper behind the
// axle (its angle mirrored per side so it sits at the rear on both sides of the vehicle).
function brake(ctx, front, seg = SEG.disc) {
  const { R, dirt, side } = ctx, Rd = R * 0.7, zd = front - 0.024;
  const disc = vgeo(revolve([[R * 0.37, zd + 0.002], [Rd, zd, true], [Rd, zd - 0.024]], seg, 1), DISC, [0.55, 0.65, -0.3 * dirt]);
  const p = disc.attributes.position, c = disc.attributes.color;
  for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i), p.getY(i)) < R * 0.45 || p.getZ(i) < zd - 0.001) c.setXYZ(i, ...HAT);
  ctx.out.push({ g: disc, tyre: false });
  const ac = side > 0 ? Math.PI * 0.8 : Math.PI * 0.2;
  for (const g of arcBlock(Rd - R * 0.2, Rd + 0.012, ac - 0.36, ac + 0.36, zd - 0.04, zd + 0.028, 3)) add(ctx, g, CALIPER, [0.55, 0.3, -0.25 * dirt]);
}

function drum(ctx, f, seg = 12) {
  const { R } = ctx, zf = f.hubZ - f.depth - 0.02;
  add(ctx, revolve([[R * 0.4, zf], [R * 0.8, zf, true], [R * 0.8, zf - 0.12]], seg, 1), DRUM, [0.8, 0.4, -0.3 * ctx.dirt]);
}

function midParts(ctx) {
  const { R, w, style, fin } = ctx, col = lin(fin.c), zf = w * 0.36, dark = lin([0.04, 0.04, 0.045]);
  tyre(ctx, 'mid');
  const rimC = style === 'cap' ? lin(finishOf('steel', 'black').c) : col;
  add(ctx, revolve([[R * 0.95, w * 0.37], [R * 1.06, w * 0.42]], 12, 1), rimC, rimAux(ctx));
  const open = style === 'alloy5' || style === 'alloy10';
  add(ctx, polygon(ring(R * 0.96, 12), zf), open ? dark : col, open ? [0.9, 0, 0] : rimAux(ctx));
  const quads = [];
  if (style === 'alloy5') for (let k = 0; k < 5; k++) for (const d of [-0.1, 0.1]) quads.push(arm(Math.PI / 2 + k * Math.PI * 0.4, d, R * 0.3, R * 0.96, R * 0.06, R * 0.045));
  else if (style === 'alloy10') for (let k = 0; k < 10; k++) quads.push(arm(Math.PI / 2 + k * Math.PI * 0.2, 0, R * 0.3, R * 0.96, R * 0.05, R * 0.035));
  else if (style === 'cap') for (let k = 0; k < 10; k++) quads.push(arm(Math.PI * 0.6 + k * Math.PI * 0.2, 0, R * 0.47, R * 0.85, R * 0.03, R * 0.06));
  else for (let k = 0; k < 6; k++) quads.push(arm(Math.PI / 6 + k * Math.PI / 3, 0, R * 0.6, R * 0.76, R * 0.08, R * 0.1));
  for (const q of quads) add(ctx, polygon(q, zf + 0.004), open ? col : dark, open ? rimAux(ctx) : [0.9, 0, 0]);
  add(ctx, polygon(ring(R * (open ? 0.36 : 0.2), 6), zf + 0.006), open || style === 'cap' ? col : dark, rimAux(ctx));
}

// A tapered quad from rho r0 to r1 along angle a (+ d at the outer end), half-widths h0 and h1.
function arm(a, d, r0, r1, h0, h1) {
  const p = (rho, ang, o) => [Math.cos(ang) * rho - Math.sin(ang) * o, Math.sin(ang) * rho + Math.cos(ang) * o];
  return [p(r0, a, -h0), p(r1, a + d, -h1), p(r1, a + d, h1), p(r0, a, h0)];
}

function farParts(ctx) {
  const { w, R, style, fin } = ctx;
  const avg = { alloy5: 0.62, alloy10: 0.68, steel: 0.95, cap: 0.85, truck: 0.88 }[style]; // share of the face not open
  tyre(ctx, 'far');
  add(ctx, polygon(ring(R * 1.01, 10), w * 0.38), lin(fin.c).map((v) => v * avg + 0.03 * (1 - avg)), rimAux(ctx));
}

// A missing wheel: the hub flange with its studs and the brakes stay on the car (far: hub and disc).
function missingParts(ctx, lod) {
  const { R, w, style, dirt } = ctx, f = faceSpec(style, R, w), zh = Math.min(f.hubZ, w * 0.25) - f.depth, near = lod === 'near';
  const hubC = lin([0.42, 0.4, 0.38]), hubA = [0.6, 0.6, -0.3 * dirt];
  if (lod === 'far') {
    add(ctx, polygon(ring(R * 0.4, 8), zh), hubC, hubA);
    add(ctx, polygon(ring(R * (f.behind === 'drum' ? 0.8 : 0.7), 10), zh - 0.03), f.behind === 'drum' ? DRUM : DISC, [0.6, 0.5, 0]);
    return;
  }
  const { n, pcd } = f.nuts, hr = Math.max(R * 0.4, pcd + R * 0.07);
  add(ctx, revolve([[0, zh], [hr, zh, true], [hr, zh - 0.03]], near ? 12 : 8, 1), hubC, hubA);
  for (let k = 0; k < n; k++) {
    const a = Math.PI / 2 + (k / n) * Math.PI * 2;
    add(ctx, prism(Math.cos(a) * pcd, Math.sin(a) * pcd, zh, R * 0.03, R * 0.15, near ? 6 : 4, 0.9), NUT, [0.4, 0.8, 0]);
  }
  if (f.behind === 'drum') drum(ctx, f, near ? 12 : 8);
  else brake(ctx, zh, near ? SEG.disc : 8);
  add(ctx, fan(R * 0.8, near ? 12 : 8, zh - 0.08), SHADOW, [0.9, 0, 0]); // dust shield
}
