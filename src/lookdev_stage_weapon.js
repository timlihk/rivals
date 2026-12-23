// Stage `weapon`: one first-person weapon (&w=<id>, default ar) at the hip and aimed, side-lit and into the sun,
// through the game's own first-person camera and viewmodel lighting, plus a soldier holding the same weapon seen
// from 3 m. __lookdev.set({ w }) changes the weapon without a reload; __lookdev.list('weapons') lists the ids.
import { addGround, addSoldier, updateSoldiers, soldiersReady, equipWeapon } from './lookdev_world.js';

const SETTLE = { hold: 0.6 }; // s for a raise / aim to finish (the shots tool steps more than this)
const SOLDIER_AT = [0, -14], EYE = 1.6, TP = 3;

function horizontal(v) { const h = Math.hypot(v[0], v[2]) || 1; return [v[0] / h, 0, v[2] / h]; }

function equip(ctx, id) {
  const w = equipWeapon(ctx.game, id);
  if (w !== id && id !== 'all') console.warn('lookdev: no weapon "' + id + '", showing ar');
  ctx.weapon = w;
  for (const s of ctx.weaponSoldiers) s.model.setGun(w);
}

export const stage = {
  name: 'weapon',
  world(ctx, b) { addGround(b); },
  setup(ctx) {
    const sun = horizontal(ctx.game.lighting.sunDir.toArray());
    ctx.sunH = sun;
    const side = [-sun[2], 0, sun[0]]; // looking across the sun: the gun is side-lit
    ctx.weaponLook = side;
    const yaw = Math.atan2(-side[0], -side[2]);
    ctx.weaponSoldiers = [addSoldier(ctx.game, SOLDIER_AT[0], SOLDIER_AT[1], yaw)];
    equip(ctx, ctx.P.w);
  },
  ready: (ctx) => soldiersReady(ctx.weaponSoldiers),
  update(ctx, dt) {
    const g = ctx.game, v = ctx.view.current(), aim = !!(v && v.ads);
    g.input.btn[2] = aim;
    g.arsenal.update(dt, g.input, g.player, true);
    updateSoldiers(ctx.weaponSoldiers, dt);
  },
  onParams(ctx, before, after) {
    if (after.w !== before.w) equip(ctx, after.w);
  },
  cams(ctx) {
    const s = ctx.weaponLook, sun = ctx.sunH, far = 20;
    const p = [0, 0, 0];
    const look = (d) => [d[0] * far, EYE - 1.2, d[2] * far];
    const [sx, sz] = SOLDIER_AT, f = ctx.weaponLook;
    const r = [-f[2], 0, f[0]];
    const tpPos = (k) => [sx + (f[0] * Math.cos(k) + r[0] * Math.sin(k)) * TP, 1.45, sz + (f[2] * Math.cos(k) + r[2] * Math.sin(k)) * TP];
    return [
      { id: 'hip', mode: 'player', player: { pos: p, look: look(s) }, ads: 0, note: 'hip, side light' },
      { id: 'aim', mode: 'player', player: { pos: p, look: look(s) }, ads: 1, note: 'aimed, side light' },
      { id: 'hip-sun', mode: 'player', player: { pos: p, look: look(sun) }, ads: 0, note: 'hip, into the sun' },
      { id: 'hip-back', mode: 'player', player: { pos: p, look: look([-sun[0], 0, -sun[2]]) }, ads: 0, note: 'hip, sun behind' },
      { id: 'tp', pos: tpPos(-0.8), look: [sx, 1.2, sz], fov: 45, note: 'soldier holding it, 3 m, three-quarter' },
      { id: 'tp-side', pos: tpPos(-Math.PI / 2), look: [sx, 1.2, sz], fov: 45, note: 'soldier holding it, 3 m, side' },
    ];
  },
  plan(ctx) {
    const ids = ctx.P.w === 'all' ? Object.keys(ctx.game.arsenal.models) : [ctx.weapon];
    return ids.flatMap((w) => ctx.view.list().map((c) => ({ set: { w }, cam: c.id, group: w, settle: SETTLE.hold })));
  },
  info: (ctx) => ({ weapon: ctx.weapon, ads: +ctx.game.arsenal.ads.toFixed(3), weapons: Object.keys(ctx.game.arsenal.models) }),
  list: (ctx, kind) => (kind === 'weapons' || !kind ? Object.keys(ctx.game.arsenal.models) : []),
};
