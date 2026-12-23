// Cars wrecked by a heavy blast (src/destruct_heavy.js). Each kit car has one more breakable object after its
// parts: a 'wreck' (DESTRUCT.wreck), level 1 = wrecked. A heavy blast with any part of the car within
// DESTRUCT.heavy.wreckFrac of its radius (and in its line of sight) raises it; applying it, on every client
// alike, knocks out every window, flattens the tyres and puts out the lamps (the parts' own levels, raised
// locally without messages of their own) and chars the body: a per-instance value in the vehicle damage
// textures (src/vehicle_dx.js, the w channel) that darkens paint and trim, no new geometry or draw call. The
// car's collider and cover stay. The wreck is one id of the synchronised set (late joiners get it with the
// rest) and a reset clears it with the parts.
import { DESTRUCT as D } from './config_world.js';

const H = D.heavy;

export const boxDist2 = (b, p, out) => {
  out.x = Math.max(b.minX, Math.min(b.maxX, p.x)); out.y = Math.max(b.minY, Math.min(b.maxY, p.y)); out.z = Math.max(b.minZ, Math.min(b.maxZ, p.z));
  return (out.x - p.x) ** 2 + (out.y - p.y) ** 2 + (out.z - p.z) ** 2;
};
// line of sight from p to a point just short of q (q's own box must not count as cover), as src/destruct.js blast
export function seesPoint(ph, p, q) {
  const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, d = Math.hypot(dx, dy, dz);
  if (d < 0.3) return true;
  const back = 1 - Math.min(0.15, d * 0.5) / d;
  return ph.los(p.x, p.y, p.z, p.x + dx * back, p.y + dy * back, p.z + dz * back);
}


// one wreck def per car (cars: src/destruct_cars.js), appended after every other object: { kind, box, car }
export function wreckDefs(cars, defs) {
  const out = [];
  for (const car of cars.cars) {
    if (!car.ids || !car.ids.length) continue;
    const boxes = car.ids.map((i) => defs[i].box).concat(car.col ? [car.col] : []);
    const box = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
    for (const b of boxes) for (const k of ['X', 'Y', 'Z']) { box['min' + k] = Math.min(box['min' + k], b['min' + k]); box['max' + k] = Math.max(box['max' + k], b['max' + k]); }
    out.push({ kind: 'wreck', box, car, wreck: true });
  }
  return out;
}

// the cars a heavy blast at pos (radius) wrecks (hb: the HeavyBlasts of src/destruct_heavy.js)
export function wreckCars(hb, pos, radius) {
  const dx = hb.dx, ph = dx.game.physics, r2 = (radius * H.wreckFrac) ** 2, q = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < dx.defs.length; i++) {
    const d = dx.defs[i];
    if (d.kind !== 'wreck' || dx.state.level[i]) continue;
    if (!nearCar(d, pos, r2, q)) continue;
    if (!seesPoint(ph, pos, q)) continue;
    const l = Math.hypot(q.x - pos.x, q.y - pos.y, q.z - pos.z) || 1;
    hb.forceDamage(i, D.wreck.burnt, { x: q.x, y: q.y, z: q.z }, { x: (q.x - pos.x) / l, y: (q.y - pos.y) / l, z: (q.z - pos.z) / l });
  }
}
// is any part of the car (or its collider) within sqrt(r2) of pos? q: the nearest such point
function nearCar(d, pos, r2, q) {
  if (boxDist2(d.box, pos, q) >= r2) return false;
  const car = d.car, tmp = { x: 0, y: 0, z: 0 }, boxes = [...(car.partBoxes ? car.partBoxes.values() : [])];
  if (car.col) boxes.push(car.col);
  let best = Infinity;
  for (const b of boxes) {
    const e = boxDist2(b, pos, tmp);
    if (e < best) { best = e; q.x = tmp.x; q.y = tmp.y; q.z = tmp.z; }
  }
  return best < r2;
}

// apply a wreck (level 1) on this client: char the car and raise every part to its top level
export function applyWreck(dx, i, def, silent) {
  const car = def.car;
  dx.cars.setChar(car, H.char);
  dx.cars.startWreckSmoke?.(car, silent, dx.game?.qualityLevel);
  for (const id of car.ids) dx._raise(id, dx.state.maxLevel(id), null, null, silent);
}
// part boxes by id for nearCar (set once the defs exist)
export function indexParts(cars, defs) {
  for (const car of cars.cars) car.partBoxes = new Map((car.ids || []).map((i) => [i, defs[i].box]));
}
