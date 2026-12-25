// Vehicles of the Hong Kong Central map: double-decker trams (with trolley pole), double-decker buses and
// red urban taxis (the shared car kit, src/vehicle_car.js, with a silver roof and a roof sign). Liveries
// are invented plain colours, no operator or brand markings. Each adds a solid box collider.
import { boxGeo, place, rodGeo } from './geo.js';
import { coachTemplate } from './hk_coach.js';
import { stand } from './hk_car.js';
import { nearOf, farOf, vehicleOf } from './hk_near.js';
import { vehicleModel, modelPlaced, paneShell, busLivery } from './vehicle_models.js';

export const TAXI_LEN = 4.45; // the modelled taxi (src/vehicle_models.js) in the 4.4 m box

export const TRAM = { L: 12.0, W: 2.05, H: 4.55, pole: 5.85 };
export const BUS = { L: 12.0, W: 2.5, H: 4.4 };
const TRAM_LIVERY = [[0.1, 0.3, 0.22], [0.42, 0.1, 0.12], [0.12, 0.2, 0.42], [0.78, 0.5, 0.12]];
const CREAM = [0.88, 0.85, 0.76];
const BUS_LIVERY = [[0.82, 0.8, 0.74], [0.16, 0.3, 0.55], [0.75, 0.2, 0.14]];

export function vehicleMaterials(M) {
  return { dark: M.paint(0.08, 0.08, 0.09), steel: M.paint(0.35, 0.36, 0.37) };
}

const collide = (b, x, z, ry, L, W, H) => {
  const along = Math.abs(Math.cos(ry)) > 0.5, ex = (along ? L : W) / 2, ez = (along ? W : L) / 2;
  return b.collider(x - ex, 0.25, z - ez, x + ex, H, z + ez, { surface: 'metal' });
};

// One coach body (src/hk_coach.js) stood at (x, z): the near version and the far one, switched per map cell.
// Its materials are the vehicles' shared twins (src/hk_near.js), cut sooner than small dressing.
function coach(b, M, kind, x, z, ry, body, second) {
  for (const far of [false, true]) {
    const t = coachTemplate(kind, far), of = far ? farOf : nearOf;
    t.meshes.forEach((m, i) => { if (m.i.length) b.add(of(vehicleOf(i ? M.carPane : M.carCoat), x, z), stand(m, x, z, ry, body, second)); });
  }
}

// Hong Kong double-decker tram centred at (x, z), along x (ry = 0) or turned. livery: index or [r, g, b].
// The body is a lofted shell with its glazing, platforms, trucks and saloon (src/hk_coach.js); the trolley
// pole reaches the overhead wire. One collider, unchanged.
export function tram(b, M, V, x, z, ry = 0, livery = 0) {
  const T = TRAM;
  coach(b, M, 'tram', x, z, ry, Array.isArray(livery) ? livery : TRAM_LIVERY[livery % TRAM_LIVERY.length], CREAM);
  const cs = Math.cos(ry), sn = Math.sin(ry), px = x - 1.0 * cs, pz = z + 1.0 * sn, tx = x - 3.6 * cs, tz = z + 3.6 * sn;
  b.add(V.steel, rodGeo(px, T.H - 0.15, pz, tx, T.pole - 0.05, tz, 0.035, 6));
  b.add(V.dark, place(boxGeo(0.4, 0.15, 0.4), px, T.H - 0.12, pz));
  collide(b, x, z, ry, T.L, T.W, T.H);
}

// Double-decker bus centred at (x, z), along x (ry = 0): the same kind of shell with wheel arches, a raked
// front, glazed doors, lamps, mirrors and a blank lit destination box. No lettering, no plate. One collider.
export function bus(b, M, V, x, z, ry = 0, livery = 0) {
  // the modelled bus with its breakable glass where the page has it (packs); the shell built here otherwise.
  // Livery 0 is the pale one: the first bus stands in the flyover's shade, where the dark red one read as black.
  const model = vehicleModel(b, 'f4_bus', x, 0, z, ry, BUS.L, busLivery(livery)), rgb = BUS_LIVERY[livery % BUS_LIVERY.length];
  if (!model) coach(b, M, 'bus', x, z, ry, rgb, rgb.map((v) => v * 0.5));
  const col = collide(b, x, z, ry, BUS.L, BUS.W, BUS.H);
  if (model) paneShell(col, 'f4_bus');
}

// Red urban taxi (silver roof, roof sign) from the car kit; length along x when ry = 0.
export function taxi(b, M, V, x, z, ry = 0, o = {}) {
  // the model is Central's own (src/hk_car.js, drawn by buildTaxiVisuals); this keeps the collider
  if (o.collide !== false) {
    const along = Math.abs(Math.cos(ry)) > 0.5, ex = along ? 2.2 : 0.92, ez = along ? 0.92 : 2.2;
    const col = b.collider(x - ex, 0, z - ez, x + ex, 1.46, z + ez, { surface: 'metal' });
    // a taxi (no colour of its own) is the modelled one where the page has it: its glass breaks
    if (!o.rgb && modelPlaced(b, 'f4_taxi')) paneShell(col, 'f4_taxi');
  }
}

