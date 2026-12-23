// Pier: a concrete quay apron on piles over open water. Flat, with a central gantry and plenty of cargo cover.
import { stationDetails } from './pier_station.js';
import { headlands } from './pier_headlands.js';
import { pierFittings } from './pier_fittings.js';
import { loadingRunway } from './pier_loader.js';
import { harbourBackdrop } from './pier_harbour.js';
import { pierMaterials } from './pier_materials.js';
import { harbourYard } from './pier_yard.js';
import { cargoFittings, reeferSet } from './pier_hardware.js';
import { harbourLife } from './pier_life.js';
import { quayside } from './pier_quayside.js';
import { cylGeo, place } from './geo.js';
import { plankDeck, waterPlane, boundary, woodRail, bollard, hut } from './prefabs.js';
import { container, crate, barrel, pallet, catwalk, stairs, lampPost, tyres, reel, barrier, CONT } from './world.js';
import { shed } from './props_industrial.js';
import { pierTintFamilies } from './pier_tint.js';

export function buildPier(b, base) {
  pierTintFamilies(b);
  const M = pierMaterials(base);
  plankDeck(b, M, 64, 44);
  waterPlane(b, M, 800, -1.6);
  boundary(b, -32, -22, 32, 22, 5);
  woodRail(b, M, -32, -22, 32, -22);
  woodRail(b, M, -32, 22, 32, 22);
  woodRail(b, M, -32, -22, -32, 22);
  woodRail(b, M, 32, -22, 32, 22);

  // central gantry with stairs at both ends
  catwalk(b, M, 0, -8, 0, 8, 2.4, { width: 2.0 });
  stairs(b, M, 0, -11.36, 0, 2.4, '+z', { width: 1.4 });
  stairs(b, M, 0, 11.36, 0, 2.4, '-z', { width: 1.4 });

  const sym = (fn) => { fn(1); fn(-1); };
  sym((m) => {
    container(b, M, -13 * m, -7 * m, { len: CONT.L20, axis: 'x', color: 'blue', seed: 2 });
    container(b, M, -9 * m, 13 * m, { len: CONT.L20, axis: 'z', color: 'red', seed: 3 }); // dark oxide: a sunlit figure at the far rail is seen against this side
    container(b, M, -19 * m, 6 * m, { len: CONT.L20, axis: 'x', color: 'ochre', seed: 5 });
    for (const [cx, cz, axis] of [[-13, -7, 'x'], [-9, 13, 'z'], [-19, 6, 'x']]) cargoFittings(b, M, cx * m, cz * m, axis);
    if (m > 0) reeferSet(b, M, -19, 6, 'x');
    hut(b, M, -24.5 * m, -16.5 * m, 3.4, 2.8, 2.4, m > 0 ? 0 : Math.PI);
    hut(b, M, -22 * m, 17 * m, 3.0, 2.6, 2.3, m > 0 ? Math.PI / 2 : -Math.PI / 2);

    crate(b, M, -5.8 * m, -6.2 * m, 1.2);
    crate(b, M, -5.6 * m, -7.5 * m, 1.0);
    crate(b, M, -5.8 * m, -6.4 * m, 0.8, { y: 1.2, ry: 0.3 });
    crate(b, M, -16 * m, 0.5 * m, 1.2);
    crate(b, M, -16.2 * m, 1.9 * m, 1.0, { ry: 0.15 });
    crate(b, M, -3.4 * m, 0.6 * m, 1.2);
    crate(b, M, -27 * m, 3 * m, 1.1, { ry: 0.4 });
    crate(b, M, -11 * m, -15 * m, 1.0);

    barrel(b, M, -17.6 * m, -17.6 * m, 'blue');
    barrel(b, M, -16.9 * m, -17.95 * m, 'red');
    barrel(b, M, -6.2 * m, 9.4 * m, 'red');
    barrel(b, M, -5.5 * m, 9.85 * m, 'teal');
    barrel(b, M, -28.6 * m, -8.4 * m, 'ochre');

    for (let i = 0; i < 4; i++) pallet(b, M, -12.4 * m, 6.0 * m, i * 0.145, i * 0.07);
    pallet(b, M, -12.4 * m, 6.0 * m, 0.58, 0.2);
    crate(b, M, -12.4 * m, 6.0 * m, 0.9, { y: 0.725, ry: 0.2 });
    tyres(b, M, -12 * m, 19.6 * m, 3);
    tyres(b, M, -27.2 * m, 19.6 * m, 4);
    reel(b, M, -22 * m, -18.2 * m, 'x');
    barrier(b, M, -23 * m, -3 * m, 3, 'z');
    barrier(b, M, -23 * m, 3 * m, 3, 'z');

    bollard(b, M, -30.6 * m, -12 * m);
    bollard(b, M, -30.6 * m, 0);
    bollard(b, M, -30.6 * m, 12 * m);
    bollard(b, M, -14 * m, -21 * m);
    bollard(b, M, -14 * m, 21 * m);
    lampPost(b, M, -30.6 * m, -20.6 * m, 8, m > 0 ? -0.8 : 2.34);
    lampPost(b, M, -30.6 * m, 20.6 * m, 8, m > 0 ? 0.8 : -2.34);
  });

  // mooring piles around the deck and a few boats in the water (visual only)
  for (let x = -30; x <= 30; x += 6) for (const z of [-22.7, 22.7]) {
    b.add(M.wood, place(cylGeo(0.2, 0.22, 3.2, 10), x, -0.9, z));
  }
  for (let z = -18; z <= 18; z += 6) for (const x of [-32.7, 32.7]) {
    b.add(M.wood, place(cylGeo(0.2, 0.22, 3.2, 10), x, -0.9, z));
  }
  pierFittings(b, M);
  farShore(b, M);
  harbourBackdrop(b, M);
  loadingRunway(b, M);
  headlands(b);
  stationDetails(b,M);
  harbourYard(b,M);
  quayside(b,M);
  harbourLife(b);
}

// Breakwaters with a light tower, and a far quay with sheds and container stacks (all visual only).
function farShore(b, near) {
  const M = near.as('far'); // beyond the shadow box and the mirrors: one pass each
  for (let i = -3; i <= 3; i++) b.box(M.wall, i * 46, -0.4, -150, 44, 3.2, 6, { collide: false, c: 0.2 });
  b.box(M.wall, 158, 4.5, -150, 2.2, 7.6, 2.2, { collide: false, c: 0.15 });
  b.box(M.paint(0.6, 0.1, 0.08), 158, 8.65, -150, 2.6, 1.2, 2.6, { collide: false, c: 0.1 });
  b.box(M.wall, 20, 0.2, 172, 300, 4.4, 14, { collide: false, c: 0.2 });
  shed(b, M, -40, 190, 44, 22, 10, { color: [0.58, 0.6, 0.62], rise: 2.4, doors: [{ x: -8, w: 7, h: 6 }, { x: 10, w: 7, h: 6 }], ry: Math.PI });
  shed(b, M, 50, 192, 36, 20, 9, { color: [0.62, 0.42, 0.3], rise: 2, doors: [{ x: 0, w: 8, h: 6 }], ry: Math.PI });
}