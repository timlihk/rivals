// The six integration sightlines on the real Pier, plus a 2 m inspection from each end.
// Select the first clear pair on the road in town or the terraces at school.
export function enemySightlines(map, game = window.__game) {
  const ph = game.physics, lines = [];
  for (const side of [1,-1]) for (const distance of [2,10,30,60]) {
    const pier = { 2:[-29,-13.75,21],10:[-29,-13.75,21],30:[-29.5,-9.75,27.5],60:[-29.5,-9.25,17.5] };
    const candidates = map === 'pier' ? [pier[distance]] : [];
    if (map !== 'pier') {
      const zs = map === 'school' ? [-34,-36,-39,-30,-41,8,31] : [-2.7,3.5,-4.1,4.6,-1,1,0];
      for (const z of zs) for (const x of [-38,-35,-32,-30,-27,-43,-48]) for (const a of [0,2,-2]) candidates.push([x,z,a]);
    }
    let line;
    for (const [start,z0,a] of candidates) {
      const x=start*side,z=z0*(map==='school'?1:side), dx=side*distance*Math.cos(a*Math.PI/180),dz=side*distance*Math.sin(a*Math.PI/180);
      const ex=x+dx,ez=z+dz, probe=map==='school'?13:1;
      const y=ph.groundY(x,probe,z),ey=ph.groundY(ex,probe,ez);
      if (!ph.boxFree(x,y+.012,z,.32,1.8)||!ph.boxFree(ex,ey+.012,ez,.32,1.8)) continue;
      if (![.25,.9,1.65].every(h=>ph.los(x,y+1.58,z,ex,ey+h,ez))) continue;
      line={end:side===1?'west':'east',distance,x,y,z,ex,ey,ez}; break;
    }
    if (!line) throw Error('No clear '+map+' '+distance+' m line');
    lines.push(line);
  }
  return lines;
}

// Nam Wai: the road in open sun (east, and west into the low sun), the main lane in the houses' shade,
// and across the verge with the shore trees and grass behind the figure. 10, 30 and 60 m where they fit.
const NAMWAI_LINES = [
  { end: 'road-sun', from: [-40, 0], dir: [1, 0], d: [10, 30, 60] },
  { end: 'road-glare', from: [32, 0], dir: [-1, 0], d: [10, 30, 60] },
  { end: 'lane-shade', from: [-41, 25.8], dir: [1, -0.05], d: [10] },
  { end: 'lane-shade', from: [-50, 50], dir: [1, 0], d: [30] },                   // the north lane between the house rows
  { end: 'lane-east', from: [17, 23.5], dir: [-1, 0.04], d: [30] },
  { end: 'lane-shade', from: [-82, 49.5], dir: [1, 0], d: [60] },      // the north lane under the banyan, 0.7 m clear each side
  { end: 'puddle', from: [-46, 27], dir: [1, -0.12], d: [10] },             // a figure beyond a lane puddle, for the mirror
  { end: 'foliage', from: [-34, 2.5], dir: [0.5, -0.87], d: [10] },
  { end: 'hedge', from: [-20, 4], dir: [-0.82, -0.57], d: [10] },
  { end: 'foliage', from: [-47.4, 20.3], dir: [-0.22, -0.977], d: [30] },  // to the verge under the shore trees
  { end: 'foliage', from: [10.1, 6.8], dir: [-0.968, -0.247], d: [60] },   // along the road edge to the same verge
];
// Hillside School: the top plaza and the sea terrace in open sun (east, and west towards the sun's side), the
// covered walkway and the court in shade, the apron under the retaining wall, and figures standing in front of
// the plaza trees and the slope planting. y: the terrace the line is on.
const SCHOOL_LINES = [
  { end: 'plaza-shade', from: [-40, -35], dir: [1, 0], d: [10, 30], y: 12 },
  { end: 'plaza-shade', from: [6.75, -44.25], to: [57.25, -33.75], dir: [1, 0.2], d: [52], y: 12 },   // the plaza's longest lines are 52 m (in the blocks' shade at this hour)
  { end: 'sea-terrace-glare', from: [45, 30], dir: [-1, 0.02], d: [10, 30], y: 0 }, // no clear 60 m line on this level
  { end: 'deck-sun', from: [-14, 42], dir: [1, 0.08], d: [10, 30, 34], y: 0 },            // the open pool deck, in the sun
  { end: 'deck-sun-west', from: [15, 43.5], dir: [-1, -0.05], d: [30], y: 0 },
  { end: 'roofdeck-sun', from: [-44, 4], dir: [1, 0.3], d: [10], y: 8 },
  { end: 'sea-terrace-into-sun', from: [10, 20], dir: [-0.33, 0.94], d: [10], y: 0 },
  { end: 'walkway-shade', from: [-40, -6], dir: [1, 0], d: [10, 30], y: 8 },
  { end: 'walkway-shade', from: [-29.25, -4.75], to: [29.25, -4.75], dir: [1, 0], d: [60], y: 8 },   // the map's only 60 m line with 0.45 m clear each side
  { end: 'puddle', from: [-30, -33], dir: [0.2, -1], d: [10], y: 12 },                    // a figure beyond standing water on the road, for the mirror
  { end: 'court-shade', from: [-12, 11], dir: [1, 0], d: [10], y: 4 },
  { end: 'apron-shade', from: [-56, 19], dir: [1, 0], d: [10, 30], y: 0 },
  { end: 'foliage', from: [-13, -34], dir: [-0.42, -0.91], d: [10], y: 12 },
  { end: 'foliage', from: [0, -30], dir: [-0.97, -0.24], d: [30], y: 12 },
  { end: 'foliage', from: [-8.75, -44.25], to: [-59.25, -33.75], dir: [-1, 0.2], d: [52], y: 12 },
  // interiors: 10 and 20 m where the room is long enough (the classrooms and labs allow 5 to 7 m between the
  // furniture; the longest indoor line is 30 m, across the sports hall); the 40 m line looks into the west
  // corridor from the terrace outside its west door
  { end: 'in-corridor', from: [-44.6, -18], dir: [1, 0], d: [10, 20], y: 8 },
  { end: 'in-corridor-from-outside', from: [-63.2, -18], to: [-23.2, -18], dir: [1, 0], d: [40], y: 8 },
  { end: 'in-corridor-west', from: [-23.4, -18.4], dir: [-1, 0], d: [10, 20], y: 8 },
  { end: 'in-class', from: [-45.2, -12.8], dir: [1, 0], d: [6], y: 8 },
  { end: 'in-class-north', from: [-37.6, -23.7], dir: [1, 0], d: [6], y: 8 },
  { end: 'in-lab', from: [41.9, -15.2], dir: [0, 1], d: [5], y: 8 },
  { end: 'in-atrium', from: [-11.6, -12.9], dir: [1, 0], d: [10, 20], y: 8 },
  { end: 'in-atrium-gallery', from: [-11.5, -22.2], dir: [1, 0], d: [10, 20], y: 8 },
  { end: 'in-art', from: [-44.6, 6.4], dir: [1, 0], d: [10, 19], y: 4 },
  { end: 'in-library', from: [44.6, 10.8], dir: [-1, 0], d: [10, 19], y: 4 },
  { end: 'in-gym', from: [-44.6, 33.5], dir: [1, 0], d: [10, 20], y: 0 },
  { end: 'in-gym', from: [-44.6, 25.2], dir: [0.82, 0.57], d: [30], y: 0 },
  { end: 'in-pool', from: [19.4, 25], dir: [1, 0], d: [10, 20], y: 0 },
];
// Harbour Pier: figures standing in the long shadows of the boxes and the north hut, seen towards the low sun
// ('shade-glare') and with it behind the viewer ('shade'). Found by a shadow-ray search over the deck.
const PIER_SHADE = [
  { end: 'shade-glare', from: [-24.8, 13.7], dir: [9.8, -1.7], d: [10] },
  { end: 'shade-glare', from: [-27, -13], dir: [1, 0], d: [30] },
  { end: 'shade', from: [4.6, 9.2], dir: [-24.6, -17.2], d: [30] },
  { end: 'shade', from: [30, -19], dir: [-1, 0], d: [60] },
  { end: 'wet-glare', from: [-16, -20.2], dir: [28, 7.7], d: [20] },   // into the sun's glare, the lane pool and its glint between
  { end: 'wet-mirror', from: [0, -16], dir: [-9.5, -1.5], d: [14] },   // sun behind the viewer, the figure beyond standing water
];
export const pierShadeLines = (game) => namwaiSightlines(game, PIER_SHADE);
// Old Town at its late-afternoon sun (from the south-west): the north pavement in open sun looking away from it, the
// west lane looking towards it with the figure lit, and the lane behind the west depot wall, which lies in the
// wall's shade end to end, looked along both ways (away from the sun and towards it).
const TOWN_LINES = [
  { end: 'street-sun', from: [-35, 7.5], dir: [1, 0], d: [10, 30, 60] },
  { end: 'lane-glare', from: [-23, 36], dir: [0, -1], d: [10, 30, 60] },
  { end: 'depot-shade', from: [-53, -22.5], dir: [0, 1], d: [10, 30, 60] },
  { end: 'depot-shade-glare', from: [-53, 24], dir: [0, -1], d: [10, 30, 60] },
  // town4: a figure under the market sail seen from the sunlit square, and one against the sun down the main street
  { end: 'sail-shade', from: [-4, 1.5], dir: [8.6, 7.7], d: [12] },
  { end: 'street-into-sun', from: [34, 1.5], dir: [-1, 0], d: [30, 60] },
];
export const townSightlines = (game) => namwaiSightlines(game, TOWN_LINES);
export const schoolSightlines = (game) => namwaiSightlines(game, SCHOOL_LINES);
export function namwaiSightlines(game = window.__game, table = NAMWAI_LINES) {
  const ph = game.physics, lines = [];
  for (const s of table) for (const distance of s.d) {
    const l = Math.hypot(s.dir[0], s.dir[1]), ux = s.dir[0] / l, uz = s.dir[1] / l;
    search: for (const back of [0, 2, -2, 4, -4, 7, -7]) for (const side of [0, 0.8, -0.8, 1.6, -1.6, 2.6, -2.6]) {
      const x = s.from[0] - ux * back - uz * side, z = s.from[1] - uz * back + ux * side, ex = s.to ? s.to[0] : x + ux * distance, ez = s.to ? s.to[1] : z + uz * distance;
      const y = ph.groundY(x, (s.y || 5) + 1, z), ey = ph.groundY(ex, (s.y || 5) + 1, ez);
      // Feet on the ground, not on a car roof or a wall top: nothing 1.6 m around may lie a step lower (Nam Wai's table).
      const perched = (px, py, pz) => table === NAMWAI_LINES && [[1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]].some(([dx, dz]) => ph.groundY(px + dx, py + 0.5, pz + dz) < py - 0.9);
      if (perched(x, y, z) || perched(ex, ey, ez)) continue;
      // Nam Wai's ground is 0.1 m slabs under a smooth surface: the slab next to the feet can stand that much above them.
      const lift = table === NAMWAI_LINES ? 0.14 : 0.012;
      if (!ph.boxFree(x, y + lift, z, 0.32, 1.8) || !ph.boxFree(ex, ey + lift, ez, 0.32, 1.8)) continue;
      if (![0.25, 0.9, 1.65].every((h) => ph.los(x, y + 1.58, z, ex, ey + h, ez))) continue;
      lines.push({ end: s.end, distance, x, y, z, ex, ey, ez });
      break search;
    }
  }
  if (!lines.length) throw Error('No clear sightline');
  return lines;
}
