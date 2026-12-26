// Inside the cable-car station hall of Headland Park. The hall was a bare concrete room under a dark steel
// soffit: now it has a pale lined ceiling with purlins and cable trays, lane dividers behind the ticket gates,
// keep-clear lines along the machinery pens, benches and a painted dado on the east wall, hanging signs, and two
// out-of-service cabins on trolleys at the north end of the boarding lane (solid: cover in the open hall).
// The cabins themselves are two fixed instances of the cableway's cabin mesh (src/oceanpark_cableway.js).
import { guardrail } from './hk_props.js';
import { lift, parkLibrary } from './oceanpark_look.js';
import { signFace } from './oceanpark_signs.js';
import { OP_HALL as K, OP_SOFFIT, OP_RIDES } from './oceanpark_config.js';

// Where the parked cabins stand: [{ x, z, y (the grip: the cabin hangs below it), base (floor), ry }].
export function parkedCabins(H) {
  const [, h] = OP_RIDES.gondola.cabin, drop = OP_RIDES.gondola.drop;
  return K.parked.map(([x, z, ry]) => ({ x, z, ry, base: H.y, y: H.y + K.clear + drop + h * 1.02 }));
}

export function furnishHall(b, M, P, H, S) {
  const y = H.y, top = y + H.h, t = S.wallT, W = H.x1 - H.x0, D = H.z1 - H.z0, cx = (H.x0 + H.x1) / 2, cz = (H.z0 + H.z1) / 2;
  const box = (mat, x, by, z, w, h, d) => b.box(mat, x, by, z, w, h, d, { collide: false });
  // ceiling: pale lining under the roof sheet, purlins across the trusses, a cable tray down each side
  box(parkLibrary(M).paint(...OP_SOFFIT.paint), cx, top - 0.15, cz, W - 2 * t, 0.04, D - 2 * t); // (under the roof's edge trim box, which spans the hall)
  for (let k = 1; k <= K.purlins; k++) box(P.galv, H.x0 + (W * k) / (K.purlins + 1), top - 0.26, cz, 0.12, 0.18, D - 2 * t);
  for (const x of [H.x0 + t + 0.5, H.x1 - t - 0.5]) {
    box(P.galv, x, y + K.trayY, (H.z0 + S.coreZ0) / 2, 0.42, 0.07, S.coreZ0 - H.z0 - 2 * t);
    for (let z = H.z0 + 3; z < S.coreZ0 - 1; z += 6) box(P.galv, x, (y + K.trayY + top) / 2, z, 0.04, top - y - K.trayY, 0.04);
  }
  // lane dividers behind the ticket gates (rails stop bullets no more than a rail does)
  const L = lift(b, y), gates = S.turnstiles[1], gx = S.turnstiles[0] + 0.9, half = (gates[1] - gates[0]) / 2;
  for (const z of [gates[0] - half, ...gates.map((g) => g + half)]) guardrail(L, P, 'x', z, gx, gx + K.lane, { h: 1.0 });
  // keep-clear lines along the two machinery pens
  const [bz0, bz1] = S.bayZ;
  for (const x of K.clearX) box(P.yellow, x, y + 0.036, (bz0 + bz1) / 2, 0.12, 0.03, bz1 - bz0 - 0.4);
  // east wall: dado and benches
  const ex = H.x1 - t;
  box(P.hallTrim, ex - 0.015, y + K.dado / 2, (H.z0 + S.coreZ0) / 2, 0.03, K.dado, S.coreZ0 - H.z0 - 2 * t);
  const [bl, bh, bd] = K.bench;
  for (let z = H.z0 + 4; z < S.coreZ0 - 3; z += K.benchStep) {
    box(P.hoist, ex - 0.1 - bd / 2, y + bh, z, bd, 0.06, bl);
    box(P.hoist, ex - 0.07, y + bh + 0.38, z, 0.05, 0.3, bl);
    for (const s of [-1, 1]) box(P.galv, ex - 0.1 - bd / 2, y + bh / 2, z + s * (bl / 2 - 0.2), bd - 0.06, bh, 0.06);
  }
  // signs: the cableway over the boarding lane (seen from the gates), the way out over the west door
  const [sw, sh] = K.sign, sy = y + K.signY, sx = (K.clearX[0] + K.clearX[1]) / 2, sz = S.platformZ + 0.3;
  box(P.dark, sx, sy, sz - 0.03, sw + 0.12, sh + 0.12, 0.05);
  signFace(b, M, 'cable', sx, sy, sz, sw, sh, 0);
  for (const s of [-1, 1]) box(P.galv, sx + s * (sw / 2 - 0.2), (sy + sh / 2 + top) / 2, sz - 0.03, 0.03, top - sy - sh / 2, 0.03);
  const dm = (S.westDoor[0] + S.westDoor[1]) / 2, dy = y + S.westDoor[2] + 0.7;
  box(P.dark, H.x0 + t + 0.02, dy, dm, 0.04, 0.82, 2.12);
  signFace(b, M, 'exit', H.x0 + t + 0.05, dy, dm, 2.0, 0.72, -Math.PI / 2);
  // column bands and the painted walkway from the west door through the gates to the platform line
  for (const [x, z] of S.columns) {
    box(P.hallTrim, x, y + K.dado / 2, z, S.column + 0.03, K.dado, S.column + 0.03);
    box(P.yellow, x, y + K.dado + 0.05, z, S.column + 0.04, 0.1, S.column + 0.04);
  }
  const [wz0, wz1] = [gates[0] - half + 0.3, gates[gates.length - 1] + half - 0.3], wx0 = H.x0 + t + 0.4;
  for (const z of [wz0, wz1]) box(P.kerb, (wx0 + gx + K.lane) / 2, y + 0.034, z, gx + K.lane - wx0, 0.026, 0.14);
  // notice boards on the north-west wall
  for (const [k, key] of K.boards.entries()) {
    const z = H.z0 + 6 + k * 5.2, x = H.x0 + t;
    box(P.galv, x + 0.03, y + 2.0, z, 0.06, 1.5, 2.6);
    signFace(b, M, key, x + 0.065, y + 2.0, z, 2.4, 1.3, -Math.PI / 2);
  }
  // out-of-service cabins hanging from a maintenance rail (solid: cover in the open hall), chocked on the floor
  const [cw, ch, cd] = OP_RIDES.gondola.cabin, cabins = parkedCabins(H);
  if (cabins.length) {
    const zs = cabins.map((c) => c.z), z0 = Math.min(...zs) - 2.2, z1 = Math.max(...zs) + 2.2, rx = cabins[0].x, ry2 = cabins[0].y + 0.2;
    box(P.steel, rx, ry2, (z0 + z1) / 2, 0.16, 0.24, z1 - z0);
    for (let z = z0 + 0.4; z <= z1 - 0.3; z += (z1 - z0 - 0.8) / 3) box(P.galv, rx, (ry2 + top) / 2, z, 0.06, top - ry2, 0.06);
  }
  for (const c of cabins) {
    for (const s of [-1, 1]) box(P.yellow, c.x, y + K.clear / 2, c.z + s * (cd / 2 - 0.2), cw * 0.7, K.clear, 0.16);
    b.collider(c.x - cw / 2, y, c.z - cd / 2, c.x + cw / 2, y + K.clear + ch, c.z + cd / 2, { surface: 'metal' });
  }
}
