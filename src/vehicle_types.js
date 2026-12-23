// Vehicle type specs in real-world metres (vehicle space: x forward, y up, ground at 0), each modelled
// on the proportions of a typical 2010s vehicle of its class (no real make). Each body is sized so
// its fascias, mirrors and roof stay inside the game's collision box for that placement: cars
// 4.40 x 1.84 x 1.46 m (prefabs.js car()).
//   L, W: lofted body length / width; plan: plan corner radii [front, rear], planN their squareness
//   top / belt / shoulder: roof-bonnet silhouette, beltline and character crease [x, y]
//   bot: rocker height and its rise to the ends; sill: how far the rocker tucks under; tuck: how far
//   the belt sits in from the crease; tumble: side-glass lean (rad); crown: roof crown; radii: section corners
//   (rocker edge, lower side, shoulder crease, belt, cant rail; the roof is one crowned sweep)
//   axles, tyre, archGap, flare: wheel centres, tyre size, tyre-to-arch gap and arch flare
//   glass: windscreen / rear screen x ranges, side window ranges, black pillar ranges
//   shut: door lines (sides), across lines (bonnet rear edge, tailgate hinge), bonnet and boot spans
//   front / rear: fascia panels (vehicle_fascia.js); dress: trim and cabin (vehicle_details.js)

// Front fascia: lower lip, intake with fog pockets, bumper bar with the plate, grille between swept
// headlamps that close under the bonnet edge. o: chin, intake [y0, y1], lamp [t0, t1] (below the edge),
// grille half-width curve, lamp inner edge curve, lamp outer angle, bulge profile.
const front = (o) => ({
  yRef: o.yRef ?? 0.6, bulge: o.bulge, slats: o.slats, grilleTop: o.grilleTop, intakeSlats: o.intakeSlats,
  rows: [['chin', o.chin], ['lip', o.chin + 0.045], ['in0', o.intake[0]], ['in1', o.intake[1]], ['p0', o.plate[0]], ['p1', o.plate[1]],
    ['l0', { t: o.lamp[0] }], ['l1', { t: o.lamp[1] }], ['top', { t: 0 }]],
  cols: [['c', 0], ['pl', 0.27], ['g', { z: o.grille }], ['li', { z: o.lampIn }], ['lo', { a: o.lampOut }], ['q', { a: 80 }], ['end', { a: 90 }]],
  cells: [['black', 'chin', 'lip', 'c', 'q'], ['intake', 'in0', 'in1', 'c', 'g', 'intake'], ...(o.fog === false ? [] : [['fog', 'in0', 'in1', 'li', 'lo', 'fog']]),
    ['paint', 'p0', 'p1', 'c', 'pl', 'plate'], ['grille', 'l0', 'l1', 'c', 'g', 'grille'], ['lamp', 'l0', 'l1', 'li', 'lo', 'head'], ...(o.cells || [])],
});
// Rear fascia: lower valance, reflectors, the bumper split line, boot / tailgate shut lines, tail lamps
// wrapping the corners and the plate recess. o: chin, split, lamp [t0, t1], lampIn, lampOut, plateRow.
const rear = (o) => ({
  yRef: o.yRef ?? 0.7, bulge: o.bulge,
  rows: [['chin', o.chin], ['lip', o.chin + 0.07], ['rf0', o.chin + 0.13], ['rf1', o.chin + 0.175], ['split', o.split], ['split1', o.split + 0.008],
    ['t0', { t: o.lamp[0] }], ['t1', { t: o.lamp[1] }], ['top', { t: 0 }]],
  cols: [['c', 0], ['pl', 0.28], ['bi', o.lampIn - 0.03], ['bi1', o.lampIn - 0.022], ['ti', o.lampIn], ['tm', o.lampIn + 0.16], ['to', { a: o.lampOut }], ['end', { a: 90 }]],
  cells: [['black', 'chin', 'lip', 'c', 'to'], ['tail', 'rf0', 'rf1', 'ti', 'tm', 'reflector'], ['gap', 'split', 'split1', 'c', 'end'],
    ...(o.lid === false ? [] : [['gap', 'split1', 'top', 'bi', 'bi1']]), ['tail', 't0', 't1', 'ti', 'to', 'tail'],
    [o.plateLow ? 'paint' : 'plate', o.plateLow ? 'rf1' : 't0', o.plateLow ? 'split' : 't1', 'c', 'pl', 'plate'], ...(o.cells || [])],
});
const CAR_FRONT = { chin: 0.2, intake: [0.27, 0.385], plate: [0.41, 0.522], lamp: [0.145, 0.035], lampOut: 68,
  grille: [[0.2, 0.52], [0.42, 0.48], [0.52, 0.3], [0.8, 0.27]], lampIn: [[0.2, 0.6], [0.45, 0.56], [0.55, 0.35], [0.8, 0.33]],
  bulge: [[0.2, -0.012], [0.3, 0.018], [0.46, 0.03], [0.56, 0.012], [0.7, 0]] };
const CAR_REAR = { chin: 0.24, split: 0.6, lamp: [0.22, 0.035], lampIn: 0.53, lampOut: 76, bulge: [[0.24, -0.01], [0.34, 0.02], [0.5, 0.03], [0.6, 0.008], [0.75, 0]] };
const SECTION = { yMaxW: 0.5, sill: 0.05, tuck: 0.055, tumble: 0.42, crown: 0.05, radii: [0.04, 0.2, 0.012, 0.012, 0.08], planN: 2.15, archGap: 0.035, flare: 0.016 };
const NOSE_TOP = [[2.12, 0.75], [2.04, 0.785], [1.7, 0.845], [1.2, 0.93], [0.97, 0.975], [0.9, 1.0]];
const NOSE_BELT = [[2.1, 0.725], [2.0, 0.757], [1.7, 0.805], [0.95, 0.9], [0.0, 0.945]];
const NOSE_SHOULDER = [[2.0, 0.64], [1.7, 0.7], [0.95, 0.8], [0.0, 0.845]];

// 2010s C-segment five-door hatchback: 4.36 m over the bumpers, 2.63 m wheelbase, 205/55 R16.
export const HATCH = {
  ...SECTION, kind: 'hatch', L: 4.30, W: 1.74, plan: [0.74, 0.5],
  axles: [1.28, -1.35], tyre: { r: 0.316, w: 0.205 }, wheel: 'alloy5',
  bot: { base: 0.17, front: 0.21, rear: 0.25, fLen: 0.5, rLen: 0.4 },
  top: [[2.15, 0.71], ...NOSE_TOP, [0.22, 1.385], [0.1, 1.42], [-0.3, 1.447], [-0.9, 1.44], [-1.5, 1.405], [-1.6, 1.385], [-1.68, 1.34],
    [-1.98, 1.03], [-2.08, 0.985], [-2.15, 0.94]],
  belt: [[2.15, 0.695], ...NOSE_BELT, [-1.2, 1.0], [-1.75, 1.03], [-2.0, 1.015], [-2.1, 0.965], [-2.15, 0.91]],
  shoulder: [[2.15, 0.52], ...NOSE_SHOULDER, [-1.2, 0.9], [-1.9, 0.93], [-2.15, 0.6]],
  glass: { ws: [0.2, 0.9], rs: [-1.95, -1.7], side: [[-0.27, 0.8], [-1.12, -0.37]], black: [[-0.37, -0.27], [-1.5, -1.12]] },
  shut: { doors: [0.86, -0.32, -0.97], across: [0.95, -1.62], bonnet: [0.95, 2.2], boot: null },
  front: front(CAR_FRONT), rear: rear(CAR_REAR),
  dress: { mirror: [0.72, 0.99], handles: [[0.0, 0.88], [-0.82, 0.93]], seats: [0.05, -0.8], dash: 0.62, wheelZ: 0.36, aerial: [-1.3, 1.42], exhaust: -0.5, wiperR: true, bodyMirror: true },
};

// 2010s compact three-box saloon: 4.38 m over the bumpers, 2.62 m wheelbase, a long raked rear screen
// and a short high boot deck.
export const SEDAN = {
  ...SECTION, kind: 'sedan', L: 4.30, W: 1.74, plan: [0.74, 0.5],
  axles: [1.29, -1.33], tyre: { r: 0.316, w: 0.205 }, wheel: 'alloy10',
  bot: { base: 0.17, front: 0.21, rear: 0.26, fLen: 0.5, rLen: 0.42 },
  top: [[2.15, 0.71], ...NOSE_TOP, [0.22, 1.38], [0.1, 1.412], [-0.3, 1.438], [-0.72, 1.43], [-0.95, 1.405], [-1.05, 1.375],
    [-1.6, 1.09], [-1.7, 1.066], [-2.0, 1.048], [-2.1, 1.01], [-2.15, 0.955]],
  belt: [[2.15, 0.695], ...NOSE_BELT, [-1.0, 0.985], [-1.6, 1.01], [-2.0, 1.0], [-2.1, 0.965], [-2.15, 0.925]],
  shoulder: [[2.15, 0.52], ...NOSE_SHOULDER, [-1.2, 0.895], [-1.9, 0.915], [-2.15, 0.6]],
  glass: { ws: [0.2, 0.9], rs: [-1.57, -1.09], side: [[-0.27, 0.8], [-1.02, -0.37]], black: [[-0.37, -0.27]] },
  shut: { doors: [0.86, -0.32, -0.95], across: [0.95, -1.66], bonnet: [0.95, 2.2], boot: [-2.2, -1.66] },
  front: front({ ...CAR_FRONT, lamp: [0.135, 0.035], grille: [[0.2, 0.5], [0.42, 0.46], [0.52, 0.36], [0.8, 0.34]], lampIn: [[0.2, 0.6], [0.45, 0.56], [0.55, 0.41], [0.8, 0.39]], slats: 4 }),
  rear: rear({ ...CAR_REAR, lamp: [0.2, 0.04], lampIn: 0.5, lampOut: 72 }),
  dress: { mirror: [0.72, 0.99], handles: [[0.0, 0.88], [-0.8, 0.92]], seats: [0.05, -0.78], dash: 0.62, wheelZ: 0.36, aerial: [-0.85, 1.415], exhaust: -0.5, bodyMirror: true, chromeHandles: true },
};

// 2010s compact estate: the hatchback's nose with a long roof, a third side window, a near-upright
// tailgate and roof rails.
export const ESTATE = {
  ...SECTION, kind: 'estate', L: 4.30, W: 1.74, plan: [0.74, 0.42],
  axles: [1.29, -1.33], tyre: { r: 0.316, w: 0.205 }, wheel: 'alloy5',
  bot: { base: 0.17, front: 0.21, rear: 0.25, fLen: 0.5, rLen: 0.4 },
  top: [[2.15, 0.71], ...NOSE_TOP, [0.22, 1.37], [0.1, 1.4], [-0.3, 1.42], [-1.2, 1.415], [-1.75, 1.39], [-1.86, 1.37], [-1.93, 1.33],
    [-2.07, 1.05], [-2.12, 0.99], [-2.15, 0.94]],
  belt: [[2.15, 0.695], ...NOSE_BELT, [-1.2, 0.99], [-1.85, 1.02], [-2.05, 1.01], [-2.12, 0.955], [-2.15, 0.91]],
  shoulder: [[2.15, 0.52], ...NOSE_SHOULDER, [-1.2, 0.895], [-1.95, 0.925], [-2.15, 0.6]],
  glass: { ws: [0.2, 0.9], rs: [-2.05, -1.95], side: [[-0.27, 0.8], [-1.12, -0.37], [-1.84, -1.22]], black: [[-0.37, -0.27], [-1.22, -1.12]] },
  shut: { doors: [0.86, -0.32, -0.95], across: [0.95, -1.88], bonnet: [0.95, 2.2], boot: null },
  front: front({ ...CAR_FRONT, slats: 2 }), rear: rear({ ...CAR_REAR, lampOut: 78 }),
  dress: { mirror: [0.72, 0.99], handles: [[0.0, 0.88], [-0.82, 0.925]], seats: [0.05, -0.8], dash: 0.62, wheelZ: 0.36, exhaust: -0.5, wiperR: true, bodyMirror: true, rails: [-1.7, 0.05] },
};

// 2010s compact single-cab pickup (coupe-utility class, the only kind that fits the car box): 4.38 m,
// taller tyres and ride height, an open load bed with a drop tailgate and a steel rear bumper.
export const PICKUP = {
  ...SECTION, kind: 'pickup', L: 4.30, W: 1.74, plan: [0.6, 0.16], yMaxW: 0.56, tumble: 0.36, flare: 0.028,
  axles: [1.3, -1.3], tyre: { r: 0.335, w: 0.215 }, archGap: 0.045, wheel: 'steel',
  bot: { base: 0.23, front: 0.27, rear: 0.33, fLen: 0.45, rLen: 0.2 },
  top: [[2.15, 0.77], [2.12, 0.815], [2.04, 0.86], [1.6, 0.925], [1.05, 1.0], [0.93, 1.03], [0.86, 1.06], [0.3, 1.4], [0.18, 1.438], [-0.1, 1.455],
    [-0.45, 1.45], [-0.55, 1.43], [-0.6, 1.39], [-0.66, 1.08], [-0.7, 1.05], [-0.78, 1.045], [-2.08, 1.045], [-2.15, 1.03]],
  belt: [[2.15, 0.755], [2.1, 0.79], [2.0, 0.825], [1.6, 0.875], [0.9, 0.96], [-0.6, 1.0], [-0.72, 1.03], [-2.1, 1.03], [-2.15, 1.01]],
  shoulder: [[2.15, 0.56], [2.0, 0.7], [1.6, 0.77], [0.9, 0.85], [-0.6, 0.89], [-2.0, 0.9], [-2.15, 0.7]],
  glass: { ws: [0.3, 0.85], rs: [-0.655, -0.61], side: [[-0.52, 0.75]], black: [] },
  shut: { doors: [0.82, -0.6], across: [0.93], bonnet: [0.93, 2.2], boot: null },
  bed: [-2.06, -0.8],
  front: front({ ...CAR_FRONT, chin: 0.27, intake: [0.33, 0.43], plate: [0.46, 0.575], lamp: [0.17, 0.04], lampOut: 66, fog: false, slats: 3, grilleTop: 'chrome',
    grille: [[0.2, 0.5], [0.5, 0.48], [0.6, 0.42], [0.9, 0.4]], lampIn: [[0.2, 0.6], [0.5, 0.56], [0.62, 0.47], [0.9, 0.45]],
    bulge: [[0.27, -0.005], [0.36, 0.02], [0.52, 0.03], [0.62, 0.01], [0.75, 0]] }),
  rear: rear({ chin: 0.33, split: 0.52, lamp: [0.34, 0.03], lampIn: 0.72, lampOut: 84, lid: false, plateLow: true, bulge: [[0.33, 0.0], [0.38, 0.025], [0.5, 0.025], [0.53, 0.0], [0.8, 0]],
    cells: [['steel', 'lip', 'rf0', 'c', 'to'], ['steel', 'rf0', 'split', 'pl', 'to']] }),
  dress: { mirror: [0.68, 1.04], handles: [[-0.3, 0.94]], seats: [-0.15], dash: 0.56, wheelZ: 0.36, exhaust: -0.45, chromeHandles: true, bedFloor: 0.66, cabRear: -0.6 },
};

// 2010s compact panel van: 4.76 m, 2.9 m wheelbase, sliding side door, twin rear doors. Too tall for
// the car box in the maps; kept in the kit for placements with a van-sized collider.
export const VAN = {
  ...SECTION, kind: 'van', L: 4.70, W: 1.80, plan: [0.62, 0.18], tumble: 0.14, crown: 0.045, yMaxW: 0.56,
  axles: [1.48, -1.42], tyre: { r: 0.325, w: 0.215 }, archGap: 0.04, wheel: 'steel',
  bot: { base: 0.2, front: 0.24, rear: 0.3, fLen: 0.45, rLen: 0.15 },
  top: [[2.35, 0.8], [2.32, 0.85], [2.24, 0.895], [1.9, 0.96], [1.55, 1.04], [1.45, 1.08], [0.92, 1.76], [0.8, 1.84], [0.5, 1.885], [-0.5, 1.9],
    [-2.2, 1.895], [-2.3, 1.87], [-2.35, 1.78]],
  belt: [[2.35, 0.785], [2.28, 0.83], [2.18, 0.865], [1.9, 0.905], [1.45, 1.02], [1.3, 1.06], [-2.25, 1.08], [-2.35, 1.0]],
  shoulder: [[2.35, 0.56], [2.18, 0.72], [1.9, 0.79], [1.45, 0.9], [1.2, 0.94], [-2.2, 0.96], [-2.35, 0.8]],
  glass: { ws: [0.88, 1.42], rs: null, side: [[0.2, 1.34]], black: [] },
  shut: { doors: [1.3, 0.14, -0.9], across: [1.45], bonnet: [1.45, 2.4], boot: null },
  front: front({ ...CAR_FRONT, chin: 0.24, intake: [0.3, 0.42], plate: [0.45, 0.565], lamp: [0.19, 0.04], lampOut: 66, slats: 2, grilleTop: null,
    grille: [[0.2, 0.55], [0.5, 0.5], [0.6, 0.36], [0.9, 0.34]], lampIn: [[0.2, 0.62], [0.5, 0.58], [0.62, 0.42], [0.9, 0.4]],
    bulge: [[0.24, -0.005], [0.34, 0.025], [0.5, 0.035], [0.6, 0.01], [0.75, 0]] }),
  rear: rear({ chin: 0.3, split: 0.56, lamp: [0.42, 0.04], lampIn: 0.78, lampOut: 86, lid: false, plateLow: true, bulge: [[0.3, 0], [0.38, 0.025], [0.52, 0.03], [0.56, 0.0], [0.8, 0]] }),
  dress: { mirror: [1.26, 1.14], handles: [[0.3, 1.0], [-0.75, 1.0]], seats: [0.6], dash: 1.08, wheelZ: 0.4, exhaust: -0.5, cabRear: 0.1,
    track: [-2.1, -0.9, 1.04], rearDoors: [1.1, 1.82] },
};

export const CAR_TYPES = { sedan: SEDAN, hatch: HATCH, estate: ESTATE, pickup: PICKUP, van: VAN };
