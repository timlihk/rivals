// Stage `soldier`: readability of the soldier at 2, 10, 30 and 60 m, one facing the camera and one at three-quarter
// for each distance, seen through the game's own first-person camera (eye height and field of view of a match,
// weapon hidden). Pairs stand on one line across the view; the `-back` cameras look from the other side (the light
// then comes from the opposite direction).
import { addGround, addSoldier, updateSoldiers, soldiersReady } from './lookdev_world.js';

export const SOLDIER_DISTANCES = Object.freeze([2, 10, 30, 60]);
const LINE_Z = -8, PAIR_GAP = 1.1, SPREAD = 9;

const pairX = (i) => (i - (SOLDIER_DISTANCES.length - 1) / 2) * SPREAD;

export const stage = {
  name: 'soldier',
  world(ctx, b) { addGround(b); },
  setup(ctx) {
    const g = ctx.game;
    ctx.soldiers = SOLDIER_DISTANCES.flatMap((d, i) => {
      const x = pairX(i);
      return [addSoldier(g, x - PAIR_GAP / 2, LINE_Z, Math.PI), addSoldier(g, x + PAIR_GAP / 2, LINE_Z, Math.PI - Math.PI / 4)];
    });
  },
  ready: (ctx) => soldiersReady(ctx.soldiers),
  update(ctx, dt) { updateSoldiers(ctx.soldiers, dt); },
  cams(ctx) {
    const front = SOLDIER_DISTANCES.map((d, i) => ({ id: 'd' + d, mode: 'player', weapon: false, player: { pos: [pairX(i), 0, LINE_Z + d], look: [pairX(i), 1.25, LINE_Z] }, note: d + ' m, facing' }));
    const back = SOLDIER_DISTANCES.map((d, i) => ({ id: 'd' + d + '-back', mode: 'player', weapon: false, player: { pos: [pairX(i), 0, LINE_Z - d], look: [pairX(i), 1.25, LINE_Z] }, note: d + ' m, from behind the line' }));
    const sun=ctx.game.lighting.sunDir, length=Math.hypot(sun.x,sun.z);
    const solar=SOLDIER_DISTANCES.filter(d=>d>=10).flatMap((d,i)=>[1,-1].map(side=>{
      const x=pairX(i+1);
      return {id:'d'+d+(side===1?'-sun':'-away'),mode:'player',weapon:false,
        player:{pos:[x-side*d*sun.x/length,0,LINE_Z-side*d*sun.z/length],look:[x,1.1,LINE_Z]},
        note:side===1?'toward the sun':'away from the sun'};
    }));
    return [...front, ...back, ...solar, { id: 'line', pos: [0, 3, LINE_Z + 12], look: [0, 1, LINE_Z], fov: 60, labels: false, note: 'all pairs' }];
  },
  info: (ctx) => ({ soldiers: ctx.soldiers.length, ready: soldiersReady(ctx.soldiers), distances: SOLDIER_DISTANCES }),
};
