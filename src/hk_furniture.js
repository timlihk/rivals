// Street furniture of the Hong Kong Central map placed from the data and from the street's usual layout:
// bus shelters and stop flags at the mapped stops, street lamps along the kerbs, red taxis, litter bins,
// the mapped utility cabinets, pedestrian railings beside the crossing, and the bilingual street name plates.
import { hkData } from './hk_data.js';
import { HK_BOUNDS as B, HK_STREET as S, HK_FURNITURE } from './hk_config.js';
import { propMaterials, streetLamp, litterBin, guardrail } from './hk_props.js';
import { vehicleMaterials, taxi, TAXI_LEN } from './hk_vehicles.js';
import { vehicleModel } from './vehicle_models.js';
import { centralCar } from './hk_car.js';
import { centralBench } from './hk_plaza.js';
import { buildSignals, shelterDress, railFixings } from './hk_signals.js';
import { signFace, signPost } from './hk_signs.js';
import { hkTint as tint } from './hk_geo.js';

// Bus shelter: roof on four posts, a solid back panel away from the road, a bench. Open towards faceZ.
function busShelter(b, M, mat, x, z, faceZ) {
  const F = HK_FURNITURE, w = F.shelterW, d = F.shelterD, H = F.shelterH, back = z - faceZ * d / 2;
  shelterDress(b, M, x, z, faceZ, w, d, H);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(mat.steel, x + sx * w / 2, H / 2, z + sz * d / 2, 0.08, H, 0.08, { surface: 'metal' });
  b.box(mat.panel, x, 1.25, back, w, 1.7, 0.06, { surface: 'metal' });
  b.box(M.glass, x, 2.25, back, w - 0.2, 0.3, 0.03, { collide: false });
  centralBench(b, M, x, back + faceZ * 0.42, 'x');
}

export function buildFurniture(b, M, o = {}) {
  const D = hkData(), F = HK_FURNITURE, R = propMaterials(M), V = vehicleMaterials(M);
  const mat = { steel: M.paint(0.34, 0.36, 0.37), roof: tint(M.wall, 0.86, 0.86, 0.84), panel: M.paint(0.16, 0.3, 0.24), cab: M.paint(0.42, 0.44, 0.43) };
  const inPlay = (p) => p.x > B.minX && p.x < B.maxX && p.z > B.minZ && p.z < B.maxZ;
  // mapped stops: a shelter where the stop has one (unless a footbridge stair occupies that pavement),
  // otherwise a flag; stops closer than 4.5 m share one
  const hitsStair = (sx, sz, hw, hd) => b.colliders.some((c) => c.stair && sx + hw > c.minX && sx - hw < c.maxX && sz + hd > c.minZ && sz - hd < c.maxZ);
  const placed = [];
  for (const p of D.points) {
    if (p.kind !== 'bus_stop' || !inPlay(p)) continue;
    if (placed.some((q) => Math.hypot(q[0] - p.x, q[1] - p.z) < F.stopGap)) continue;
    placed.push([p.x, p.z]);
    const north = p.z < 30, z = north ? p.z - 0.9 : p.z + 0.9;
    if (p.extra === 1 && !hitsStair(p.x, z, F.shelterW / 2 + 0.15, F.shelterD / 2 + 0.15)) busShelter(b, M, mat, p.x, z, north ? 1 : -1);
    else signPost(b, M, 'bus', p.x, north ? p.z - 0.4 : p.z + 0.4, Math.PI / 2, 0.7, 0.4, 2.7);
  }
  // A closed news counter inset into the street-facing arcade and signal heads on existing posts.
  const [kx,kz]=F.news;
  b.box(mat.steel,kx,1.08,kz,2.5,2.16,.95,{collide:false});
  b.box(mat.panel,kx,2.2,kz+.12,2.74,.16,1.35,{collide:false});
  for (let i=0;i<14;i++) b.box(mat.cab,kx,.44+i*.1,kz+.48,2.28,.082,.04,{collide:false});
  signFace(b,M,'news',kx,1.98,kz+.5,1.1,.31);
  buildSignals(b, M);
  for (const [x, z, dx, dz, h, y0] of F.lamps) streetLamp(b, R, x, z, dx, dz, h || 8.5, y0 || 0);
  for (const [x, z, ry, rgb] of F.taxis) taxi(b, M, V, x, z, ry, { visual: !o.skipTaxiVisuals, rgb });
  for (const [x, z] of F.bins) litterBin(b, R, x, z);
  for (const [x, z] of F.railings) { guardrail(b, R, 'x', S.dvrc.northKerb - 0.15, x, z, { y: S.kerbH }); railFixings(b, M, 'x', S.dvrc.northKerb - 0.15, x, z, S.kerbH); }
  for (const p of D.points) {
    if (p.kind !== 'cabinet' || !inPlay(p)) continue;
    b.box(mat.cab, p.x, 0.65, p.z, 0.9, 1.3, 0.5, { surface: 'metal', c: 0.02 });
  }
  for (const [name, x, z, ry] of F.signs) signPost(b, M, 'street:' + name, x, z, ry);
}

export function buildTaxiVisuals(b, M) {
  // the shared vehicle kit (src/hk_car.js) on the rank and, outside the play area, at the kerbs. The roof sign is a
  // piece of this map's own: only the rank's taxis carry it (those beyond the railings are never seen that close).
  // the rank's taxis are the modelled saloon with its breakable glass where the page has it (packs)
  for (const [x, z, ry, rgb] of HK_FURNITURE.taxis) if (rgb || !vehicleModel(b, 'f4_taxi', x, 0, z, ry, TAXI_LEN)) centralCar(b, M, x, z, ry, rgb, { taxi: !rgb, sign: true });
  for (const [x, z, ry, rgb] of HK_FURNITURE.cars) centralCar(b, M, x, z, ry, rgb, { taxi: !rgb });
  for (const [x, z, ry, rgb] of HK_FURNITURE.queue) centralCar(b, M, x, z, ry, rgb, { taxi: !rgb, plain: true });
}
