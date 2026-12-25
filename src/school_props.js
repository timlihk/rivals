// Outdoor props of the Hillside School map (each a function so tools/prop-overlap-audit.mjs can see it as
// one placed object): planters with a tree or shrubs, benches, a pair of plain vending-style boxes, a
// freestanding notice board, a closed bin store, a basketball hoop, the parked school bus, a closed island
// pavilion and canopy roofs on columns. Colliders follow the drawn masses.
import { cylGeo, place } from './geo.js';
import { boxAt, flatRect } from './school_geo.js';
import { signFace, signSplit } from './school_signs.js';
import { FIT, wallFit } from './school_fit.js';
import { SC_PLAY, SC_NOTICE_EAVE } from './school_config.js';
import { registryOf } from './destruct_registry.js';
import { heavyProp } from './destruct_heavy.js';
import { SURFACE } from './config_surface.js';
import { vehicleModel, paneShell } from './vehicle_models.js';

// Raised planter (kerb walls, soil) at ground y; tree: 'broad' | 'palm' | 'shrub' | null.
export function scPlanter(b, P, foliage, x, y, z, w, d, h = 0.75, tree = 'shrub') {
  b.box(P.planter, x, y + h / 2, z, w, h, d, { surface: 'concrete', foot: foliage ? 'grass' : 'earth' });
  boxAt(b, P.mulch, x - w / 2 + 0.12, y + h, z - d / 2 + 0.12, x + w / 2 - 0.12, y + h + 0.01, z + d / 2 - 0.12);
  if (!foliage) return;
  const gm = Math.min(0.36, w * 0.22, d * 0.22);
  foliage.turf.lawn(x - w / 2 + gm, x + w / 2 - gm, z - d / 2 + gm, z + d / 2 - gm, y + h, 7, 0.28);
  if (!tree) return;
  if (tree === 'shrub') {
    // a hedge clipped square, 0.3 m in from the planter's edge
    const hx = w / 2 - 0.3, hz = d / 2 - 0.3, top = y + h + 0.62;
    const IN = 0.08; // the box is the dark heart of the hedge: its leaves stand IN proud of it
    boxAt(b, Math.abs(z + 6) < 3.2 ? P.hedgePale : P.hedge, x - hx + IN, y + h, z - hz + IN, x + hx - IN, top - IN, z + hz - IN);
    if (foliage.hedge) foliage.hedge(x - hx, x + hx, z - hz, z + hz, y + h, top);
    else foliage.shoots(x - hx, x + hx, z - hz, z + hz, top);
  } else {
    foliage.add(tree, x, y + h, z, tree === 'palm' ? 0.8 : 0.85, x * 0.3 + z, [1, 1, 1]);
    b.collider(x - 0.22, y + h, z - 0.22, x + 0.22, y + h + 3.2, z + 0.22, { surface: 'wood' });
  }
}

// Timber bench on two concrete feet; axis: the long direction.
export function scBench(b, P, x, y, z, len = 1.8, axis = 'x') {
  const w = axis === 'x' ? len : 0.45, d = axis === 'x' ? 0.45 : len;
  b.box(P.timber, x, y + 0.44, z, w, 0.07, d, { collide: false });
  for (const s of [-1, 1]) {
    const fx = axis === 'x' ? x + s * (len / 2 - 0.2) : x, fz = axis === 'x' ? z : z + s * (len / 2 - 0.2);
    b.box(P.kerb, fx, y + 0.2, fz, axis === 'x' ? 0.14 : 0.4, 0.4, axis === 'x' ? 0.4 : 0.14, { collide: false });
  }
  b.collider(x - w / 2, y, z - d / 2, x + w / 2, y + 0.48, z + d / 2, { surface: 'wood' });
}

// Two plain vending-style boxes side by side (no brands: a lit panel and a dark slot each). face: +1/-1
// along the normal axis; axis: the row direction.
export const scVending = heavyProp('vending', function scVending(b, P, x, y, z, axis = 'x', face = 1) { // a rocket breaks it
  const w = 0.95, h = 1.9, d = 0.8;
  const reg = registryOf(b);
  for (const s of [-0.5, 0.5]) {
    const cx = axis === 'x' ? x + s * w : x, cz = axis === 'x' ? z : z + s * w;
    b.box(P.vend, cx, y + h / 2, cz, axis === 'x' ? w - 0.04 : d, h, axis === 'x' ? d : w - 0.04, { collide: false });
    const draw = () => wallFit(b, P.fit, FIT.vend, cx, y + 0.09, cz, 0.84, 1.72, axis === 'x' ? [0, face] : [face, 0], Math.abs(Math.round(cx * 3 + cz * 5 + s * 7)) & 15, d / 2 + 0.004);
    if (reg) reg.decor('screen', reg.capture(draw)); else draw();
  }
  const hx = axis === 'x' ? w : d / 2, hz = axis === 'x' ? d / 2 : w;
  b.collider(x - hx, y, z - hz, x + hx, y + h, z + hz, { surface: 'metal' });
});

// Freestanding notice board (solid, 2.3 m): framed boards with abstract coloured sheets on both faces. The
// tablet, medium and low tiers draw the plain slab it has always been; the high and ultra tiers draw what the
// slab stands for: two piers, a plinth wall, a painted case with the sheets set into it, and a hood
// (src/school_tier.js). len along `axis`; backing: the wall finish; eave: how far the hood stands proud of
// the two faces (SC_NOTICE_EAVE).
export function scNotice(b, P, M, x, y, z, len, axis = 'x', backing = P.retain, eave = SC_NOTICE_EAVE.open) {
  const h = 2.3, t = 0.3, w = axis === 'x' ? len : t, d = axis === 'x' ? t : len;
  const B = P.split(backing), faces = signSplit(M);
  b.box(B.lo, x, y + h / 2, z, w, h, d, { surface: 'concrete' });
  b.box(P.kerb, x, y + h + 0.05, z, w + 0.1, 0.1, d + 0.1, { collide: false });
  const part = (mat, u0, u1, y0, y1, t0, t1) => (axis === 'x'
    ? boxAt(b, mat, x + u0, y + y0, z + t0, x + u1, y + y1, z + t1)
    : boxAt(b, mat, x + t0, y + y0, z + u0, x + t1, y + y1, z + u1));
  const pier = len < 2.4 ? 0.2 : 0.28, a = -len / 2, c = len / 2, hood = h - 0.18, caseT = 0.09;
  for (const [u0, u1] of [[a, a + pier], [c - pier, c]]) part(B.hi, u0, u1, 0, hood, -t / 2, t / 2);
  part(B.hi, a + pier, c - pier, 0, 0.72, -0.12, 0.12);
  part(P.hi.kerb, a + pier, c - pier, 0.72, 0.78, -t / 2, t / 2);
  part(P.hi.leaf, a + pier, c - pier, 0.78, hood, -caseT, caseT);
  part(P.hi.metalDark, a - 0.1, c + 0.1, hood, h, -t / 2 - eave, t / 2 + eave);
  const ry = axis === 'x' ? 0 : Math.PI / 2, n = Math.max(1, Math.floor(len / 2.2));
  for (let i = 0; i < n; i++) {
    const u = -len / 2 + (len * (i + 0.5)) / n, cx = axis === 'x' ? x + u : x, cz = axis === 'x' ? z : z + u;
    const key = 'notice' + (1 + (Math.abs(Math.round(cx * 3 + cz * 5 + y)) + i) % 4);
    signFace(b, M, key, cx, y + 1.45, cz, Math.min(2.0, len / n - 0.2), 0.95, ry, t / 2 + 0.01, faces.lo);
    // in the case the sheet keeps its proportions: a short board gets a shorter sheet
    const pw = Math.min(2.0, len / n - 0.2, len - 2 * pier - 0.16);
    signFace(b, M, key, cx, y + 1.45, cz, pw, 0.95 * pw / 2.0, ry, caseT + 0.012, faces.hi);
  }
}

// Closed bin store / tool shed: solid block with a shutter front and a mono-pitch roof. The tablet, medium
// and low tiers draw the plain block; the high and ultra tiers add a plinth, a fascia with a gutter and a
// downpipe at the back, a framed, lit shutter, louvres and a steel service door with a meter cabinet on the
// side that faces open ground (src/school_tier.js). backed: the back wall stands flush against a wall or
// parapet, so nothing is put behind it.
export function scStore(b, P, x, y, z, w, d, h = 2.4, faceZ = 1, backed = false) {
  const L = SURFACE.lightSeal;
  const B = P.split(P.retain), S = P.split(P.shutter), F = P.split(P.metalDark), R = P.split(P.roof), hw = w / 2, hd = d / 2, f = faceZ * hd;
  b.box(B.lo, x, y + h / 2, z, w, h, d, { surface: 'concrete' });
  // Visual-only subterranean skirt matching the high-tier kerb plinth footprint (w+0.06, d+0.06) across all tiers.
  b.box(P.kerb, x, y + (L.overlap - L.skirt) / 2, z, w + 0.06, L.skirt + L.overlap, d + 0.06, { collide: false, lightSkirt: true });
  b.box(F.lo, x, y + h + 0.06, z, w + 0.3, 0.12, d + 0.3, { collide: false });
  flatRect(b, R.lo, x - hw - 0.11, x + hw + 0.11, z - hd - 0.11, z + hd + 0.11, y + h + 0.124);
  boxAt(b, S.lo, x - hw + 0.3, y + 0.05, z + f - 0.02, x + hw - 0.3, y + h - 0.35, z + f + 0.02);
  const bx = (mat, xa, xb, ya, yb, za, zb) => boxAt(b, mat, Math.min(xa, xb), ya, Math.min(za, zb), Math.max(xa, xb), yb, Math.max(za, zb));
  b.box(B.hi, x, y + h / 2, z, w, h, d, { collide: false });
  bx(P.hi.kerb, x - hw - 0.03, x + hw + 0.03, y, y + 0.3, z - hd - 0.03, z + hd + 0.03);
  bx(P.hi.metalDark, x - hw - 0.17, x + hw + 0.17, y + h - 0.1, y + h + 0.16, z - hd - 0.17, z + hd + 0.17);
  flatRect(b, P.hi.roof, x - hw - 0.13, x + hw + 0.13, z - hd - 0.13, z + hd + 0.13, y + h + 0.164);
  bx(S.hi, x - hw + 0.3, x + hw - 0.3, y + 0.3, y + h - 0.35, z + f - 0.02, z + f + 0.02);
  for (const [xa, xb, ya, yb] of [[x - hw + 0.23, x - hw + 0.3, y + 0.3, y + h - 0.28], [x + hw - 0.3, x + hw - 0.23, y + 0.3, y + h - 0.28], [x - hw + 0.23, x + hw - 0.23, y + h - 0.35, y + h - 0.28]]) bx(P.hi.metalDark, xa, xb, ya, yb, z + f, z + f + faceZ * 0.035);
  bx(P.hi.metalDark, x - 0.16, x + 0.16, y + h - 0.24, y + h - 0.13, z + f, z + f + faceZ * 0.1);
  bx(P.hi.light, x - 0.13, x + 0.13, y + h - 0.25, y + h - 0.24, z + f + faceZ * 0.02, z + f + faceZ * 0.08);
  bx(P.hi.metalDark, x - hw - 0.17, x + hw + 0.17, y + h - 0.04, y + h + 0.08, z - faceZ * (hd + 0.26), z - faceZ * (hd + 0.17));
  const px = x - hw + 0.22, pz = z - faceZ * (hd + 0.07);
  if (!backed) {
    b.add(P.hi.rail, place(cylGeo(0.04, 0.04, h - 0.05, 8, true), px, y + (h - 0.05) / 2, pz));
    bx(P.hi.metalDark, px - 0.06, px + 0.06, y + 0.9, y + 0.93, z - faceZ * hd, pz + faceZ * 0.05);
  }
  const lh = h > 3 ? 0.8 : 0.5, ly = y + h - 0.45 - lh;
  // a louvre: a dark frame with the slatted panel standing a little proud of it. u = centre along the wall,
  // face = the wall plane, n = the side it is seen from, along = true when the wall runs along z.
  const louvre = (u, face, n, along) => {
    const lw = Math.min(1.8, (along ? d : w) * 0.32), u0 = u - lw / 2, u1 = u + lw / 2;
    const fr = (mat, a, c, ya, yb, e) => (along
      ? bx(mat, face, face + n * e, ya, yb, a, c)
      : bx(mat, a, c, ya, yb, face, face + n * e));
    fr(P.hi.metalDark, u0 - 0.05, u1 + 0.05, ly - 0.05, ly + lh + 0.05, 0.02);
    fr(P.hi.louvre, u0, u1, ly, ly + lh, 0.035);
  };
  if (!backed) louvre(x, z - faceZ * hd, -faceZ, false);
  // The side that faces open ground takes the service door: the one facing away from the middle of the map,
  // unless that would put it against the edge of the play area.
  const edge = Math.abs(x) + hw > SC_PLAY.maxX - 1.5, sd = (edge ? -1 : 1) * Math.sign(x);
  if (d >= 2.6) {
    louvre(z, x - sd * hw, -sd, true);
    const dz = z - faceZ * Math.min(hd - 1.1, 1.6);
    scSteelDoor(b, P.hi, 'z', x + sd * hw, sd, dz, y, 1.0, 2.1, 0.05);
    if (d >= 5.6) {
      const cz = dz + faceZ * 1.05;
      bx(P.hi.leaf, x + sd * hw, x + sd * (hw + 0.16), y + 1.0, y + 1.75, cz - 0.28, cz + 0.28);
      bx(P.hi.rail, x + sd * hw, x + sd * (hw + 0.03), y + 1.75, y + h - 0.1, cz - 0.02, cz + 0.02);
    }
  }
}

// Basketball hoop on a post standing outside the court end at (x, z), backboard facing dir (+1 / -1 in x).
export function scHoop(b, P, x, y, z, dir) {
  b.add(P.metalDark, place(cylGeo(0.09, 0.11, 3.3, 10), x, y + 1.65, z));
  b.add(P.rail, place(cylGeo(0.15, 0.15, 0.14, 12), x, y + 0.07, z));                      // base sleeve
  boxAt(b, P.mat, x - 0.17, y + 0.16, z - 0.17, x + 0.17, y + 1.85, z + 0.17);               // post padding
  for (const py of [0.5, 1.5]) boxAt(b, P.metalDark, x - 0.175, y + py, z - 0.175, x + 0.175, y + py + 0.04, z + 0.175);
  b.add(P.net, place(cylGeo(0.22, 0.13, 0.42, 12, true), x + dir * 1.38, y + 2.83, z));  // the net, hanging slack
  b.box(P.metalDark, x + dir * 0.55, y + 3.15, z, 1.1, 0.1, 0.1, { collide: false });
  b.box(P.line, x + dir * 1.1, y + 3.35, z, 0.05, 1.05, 1.8, { collide: false });
  b.add(P.chairA, place(cylGeo(0.23, 0.23, 0.03, 16, true), x + dir * 1.38, y + 3.05, z));
  b.collider(x - 0.12, y, z - 0.12, x + 0.12, y + 3.3, z + 0.12, { surface: 'metal' });
}

// Plain parked school bus (generic white body, green stripe, dark window band), along x.
export function scBus(b, P, x, y, z, len, w, h) {
  if (vehicleModel(b, 'f4_coach', x, y, z, 0, len)) return paneShell(scBusCollider(b, x, y, z, len, w, h), 'f4_coach');
  const x0 = x - len / 2, x1 = x + len / 2, hw = w / 2;
  b.box(P.bus, x, y + 0.55 + (h - 0.55) / 2, z, len, h - 0.55, w, { collide: false, c: 0.08 });
  boxAt(b, P.metalDark, x0 + 0.05, y + 0.32, z - hw + 0.03, x1 - 0.05, y + 0.62, z + hw - 0.03);      // skirt and bumpers
  boxAt(b, P.plant, x - 1.6, y + h - 0.02, z - 0.7, x + 1.2, y + h + 0.22, z + 0.7);                 // roof air-conditioning pod
  for (const s of [-1, 1]) {
    const f = z + s * hw;
    boxAt(b, P.pane, x0 + 0.6, y + 1.75, f - 0.02, x1 - 0.4, y + 2.7, f + 0.02);
    for (let u = x0 + 0.6; u < x1 - 0.3; u += 1.42) boxAt(b, P.metalDark, u - 0.04, y + 1.72, f - 0.028, u + 0.04, y + 2.73, f + 0.028);
    for (const e of [1.7, 2.7]) boxAt(b, P.metalDark, x0 + 0.56, y + e, f - 0.028, x1 - 0.36, y + e + 0.05, f + 0.028);
    boxAt(b, P.busTrim, x0 + 0.1, y + 1.05, f - 0.025, x1 - 0.1, y + 1.3, f + 0.025);
    boxAt(b, P.tyre, x0 + 0.08, y + 0.72, f - 0.026, x1 - 0.08, y + 0.78, f + 0.026);
    boxAt(b, P.metalDark, x1 - 0.7, y + 2.2, f, x1 - 0.62, y + 2.6, f + s * 0.3);                      // mirror arm
    boxAt(b, P.light, x1, y + 0.95, z + s * (hw - 0.45) - 0.14, x1 + 0.025, y + 1.13, z + s * (hw - 0.45) + 0.14); // head lamps
    boxAt(b, P.chairA, x0 - 0.02, y + 0.88, z + s * (hw - 0.36) - 0.16, x0 + 0.01, y + 1.04, z + s * (hw - 0.36) + 0.16); // rear lamps
    boxAt(b, P.chairA, x1 - 0.02, y + 0.95, z + s * (hw - 0.18) - 0.06, x1 + 0.025, y + 1.13, z + s * (hw - 0.18) + 0.06); // indicators
    boxAt(b, P.metalDark, x1 - 0.01, y + 1.50, z + s * 0.42 - 0.015, x1 + 0.03, y + 2.02, z + s * 0.42 + 0.015); // wipers
  }
  boxAt(b, P.metalDark, x1 - 0.01, y + 0.84, z - 0.62, x1 + 0.025, y + 1.24, z + 0.62);                  // front grille
  for (const gy of [0.92, 1.02, 1.12]) boxAt(b, P.rail, x1 + 0.01, y + gy, z - 0.56, x1 + 0.032, y + gy + 0.025, z + 0.56);
  boxAt(b, P.metalDark, x1 - 0.01, y + 2.84, z - 0.65, x1 + 0.025, y + 3.06, z + 0.65);                  // destination hood
  boxAt(b, P.metalDark, x1 - 2.0, y + 0.62, z + hw, x1 - 1.05, y + 2.75, z + hw + 0.03);            // door, kerb side
  boxAt(b, P.pane, x1 - 1.92, y + 1.2, z + hw + 0.03, x1 - 1.13, y + 2.65, z + hw + 0.04);
  boxAt(b, P.pane, x1 - 0.02, y + 1.5, z - hw + 0.15, x1 + 0.02, y + 2.8, z + hw - 0.15);          // windscreen
  boxAt(b, P.metalDark, x1 - 0.03, y + 1.44, z - hw + 0.1, x1 + 0.03, y + 1.5, z + hw - 0.1);
  boxAt(b, P.metalDark, x0 - 0.025, y + 1.78, z - hw + 0.24, x0 + 0.02, y + 2.64, z + hw - 0.24);
  boxAt(b, P.pane, x0 - 0.032, y + 1.83, z - hw + 0.30, x0 + 0.02, y + 2.59, z + hw - 0.30);         // rear window
  boxAt(b, P.busTrim, x0 - 0.022, y + 1.05, z - hw + 0.04, x0 + 0.02, y + 1.30, z + hw - 0.04);      // rear stripe
  for (const ax of [x0 + 2.2, x1 - 2.4]) for (const s of [-1, 1]) {
    b.add(P.tyre, place(cylGeo(0.5, 0.5, 0.3, 14), ax, y + 0.5, z + s * (hw - 0.12), 0, Math.PI / 2));
    b.add(P.rail, place(cylGeo(0.26, 0.26, 0.31, 10), ax, y + 0.5, z + s * (hw - 0.12), 0, Math.PI / 2));
    b.add(P.metalDark, place(cylGeo(0.09, 0.09, 0.32, 8), ax, y + 0.5, z + s * (hw - 0.12), 0, Math.PI / 2));
    boxAt(b, P.tyre, ax - 0.56, y + 0.55, z + s * (hw - 0.18), ax + 0.56, y + 1.04, z + s * hw);
    boxAt(b, P.metalDark, ax - 0.62, y + 0.55, z + s * hw - 0.03, ax + 0.62, y + 1.08, z + s * hw + 0.03);    // wheel arch
  }
  scBusCollider(b, x, y, z, len, w, h);
}
const scBusCollider = (b, x, y, z, len, w, h) => b.collider(x - len / 2, y, z - w / 2, x + len / 2, y + h, z + w / 2, { surface: 'metal' });

// A shut steel service door on a wall face: frame, leaf, a louvre at the foot, lever handle, kick plate and a
// threshold. axis 'x': the face is the plane z = w and the door is centred at x = c; axis 'z' the other way
// round. n = +1 / -1 is the side the door is seen from. o = how far the whole door stands off the wall (it
// clears a plinth or a kerb that is proud of the same wall).
export function scSteelDoor(b, P, axis, w, n, c, y, wd = 1.0, h = 2.1, o = 0) {
  const box = (mat, p0, p1, y0, y1, d0, d1) => {
    const lo = Math.min(w + n * (o + d0), w + n * (o + d1)), hi = Math.max(w + n * (o + d0), w + n * (o + d1));
    if (axis === 'x') boxAt(b, mat, c + p0, y + y0, lo, c + p1, y + y1, hi); else boxAt(b, mat, lo, y + y0, c + p0, hi, y + y1, c + p1);
  };
  const hw = wd / 2;
  box(P.metalDark, -hw - 0.07, hw + 0.07, 0, h + 0.07, 0, 0.03);
  box(P.plant, -hw, hw, 0.015, h, 0.03, 0.045);
  box(P.rail, -hw, hw, 0.015, 0.22, 0.045, 0.049);
  for (let k = 0; k < 5; k++) box(P.metalDark, -hw + 0.18, hw - 0.18, 0.34 + k * 0.05, 0.36 + k * 0.05, 0.045, 0.05);
  box(P.rail, hw - 0.2, hw - 0.07, 1.02, 1.045, 0.045, 0.085);
  box(P.rail, hw - 0.09, hw - 0.07, 0.96, 1.1, 0.045, 0.055);
  for (const hy of [0.25, 1.05, 1.85]) box(P.metalDark, -hw - 0.03, -hw + 0.02, hy, hy + 0.11, 0.045, 0.06);
  box(P.kerb, -hw - 0.1, hw + 0.1, 0, 0.015, 0, 0.12);
}

// Closed pavilion block with a deep roof overhang on columns (the island shelter). A steel door on its
// front, and one on each long side when the block is long.
export function scPavilion(b, P, x0, x1, z0, z1, y, h, over = 1.6, wall = P.retain) {
  const L = SURFACE.lightSeal;
  b.box(wall, (x0 + x1) / 2, y + h / 2, (z0 + z1) / 2, x1 - x0, h, z1 - z0, { surface: 'concrete' });
  b.box(wall, (x0 + x1) / 2, y + (L.overlap - L.skirt) / 2, (z0 + z1) / 2, Math.max(0.1, x1 - x0 - 2 * L.inset), L.skirt + L.overlap, Math.max(0.1, z1 - z0 - 2 * L.inset), { collide: false, lightSkirt: true });
  b.box(P.soffit0, (x0 + x1) / 2, y + h + 0.15, (z0 + z1 + over) / 2, x1 - x0 + 0.6, 0.3, z1 - z0 + over, { collide: false });
  for (const x of [x0 + 0.2, (x0 + x1) / 2, x1 - 0.2]) b.box(P.metalDark, x, y + h / 2, z1 + over - 0.2, 0.16, h, 0.16, { collide: false });
  scSteelDoor(b, P, 'x', over > 0.5 ? z1 : z0, over > 0.5 ? 1 : -1, x0 + (x1 - x0) * 0.3, y);
  if (z1 - z0 > 8) for (const [w, n] of [[x0, -1], [x1, 1]]) scSteelDoor(b, P, 'z', w, n, (z0 + z1) / 2 + n * 2, y);
}

// Flat canopy roof on round columns (columns collide, the roof too).
export function scCanopy(b, P, x0, x1, z0, z1, y0, y1, colStep = 6) {
  b.box(P.ceiling, (x0 + x1) / 2, y1 + 0.15, (z0 + z1) / 2, x1 - x0, 0.3, z1 - z0, { surface: 'metal' });
  boxAt(b, P.metalDark, x0 - 0.05, y1 + 0.3, z0 - 0.05, x1 + 0.05, y1 + 0.42, z1 + 0.05);
  const nx = Math.max(1, Math.round((x1 - x0) / colStep));
  for (let i = 0; i <= nx; i++) for (const z of [z0 + 0.4, z1 - 0.4]) {
    const x = x0 + 0.4 + ((x1 - x0 - 0.8) * i) / nx;
    b.add(P.rail, place(cylGeo(0.14, 0.14, y1 - y0, 10), x, (y0 + y1) / 2, z));
    b.collider(x - 0.14, y0, z - 0.14, x + 0.14, y1, z + 0.14, { surface: 'metal' });
  }
}
