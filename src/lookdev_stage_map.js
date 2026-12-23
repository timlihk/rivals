// Stage `map`: the real map of &map= with no HUD, no opponent and a free camera. Cameras: the menu's orbit view,
// the eye at each side's first spawn (the game's first-person camera, weapon hidden) and a high overview. With
// the mouse: drag to look, W A S D / Q E to move, Shift for speed (lookdev_fly.js); scripts use set({ cam }).
import { attachFly } from './lookdev_fly.js';

export const stage = {
  name: 'map',
  world: null,
  setup(ctx) { ctx.fly = attachFly(ctx); },
  update(ctx, dt) {
    ctx.fly.update(dt);
    // a player camera with the weapon in view ("p,x,y,z,lx,ly,lz"): the weapon raises and settles at the hip
    const v = ctx.view.current();
    if (v && v.mode === 'player' && v.weapon !== false && !ctx.P.noweapon) { const g = ctx.game; g.input.btn[2] = false; g.arsenal.update(dt, g.input, g.player, true); }
  },
  cams(ctx) {
    const m = ctx.game.map, b = m.bounds, mc = m.cam || [30, 23, 6.2], fc = m.focus || [0, 1.7, 0];
    const a = 0.9, out = [{ id: 'menu', pos: [fc[0] + Math.cos(a) * mc[0], mc[2], fc[2] + Math.sin(a) * mc[1]], look: fc, fov: 50, note: 'the menu orbit view' }];
    const side = (list, yaw, tag) => {
      if (!list || !list[0]) return;
      const [x, y, z] = list[0];
      out.push({ id: 'spawn' + tag, mode: 'player', weapon: false, player: { pos: [x, y, z], look: [x - Math.sin(yaw) * 20, y + 1.4, z - Math.cos(yaw) * 20] }, note: 'eye at spawn ' + tag });
    };
    side(m.spawnsA, m.yawA ?? -Math.PI / 2, 'A');
    side(m.spawnsB, m.yawB ?? Math.PI / 2, 'B');
    const w = b.maxX - b.minX, d = b.maxZ - b.minZ, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
    out.push({ id: 'top', pos: [cx, Math.max(w, d) * 0.75, cz + d * 0.75], look: [cx, 0, cz], fov: 50, note: 'overview' });
    return out;
  },
  info: (ctx) => ({ map: ctx.mapKey, bounds: ctx.game.map.bounds }),
};
