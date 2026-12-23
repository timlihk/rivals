// Stage `fx`: the six original 1.5 m calibration blocks, 8 m from the shooter. Keep their spacing and
// positions stable for historical frame comparisons. __lookdev.shoot({ block, angleDeg, weapon,
// dist }) fires a real shot through the weapon code (muzzle flash, tracer, casing, ballistics, impact, decal);
// __lookdev.explode({ block }) sets off an explosion; with &fxage= (or set({ fxage })) every effect is frozen at
// that age after the trigger, so a script can photograph an exact moment. __lookdev.act({ reset: true }) clears.
import { Vector3 } from 'three';
import { addGround, equipWeapon } from './lookdev_world.js';

const RANGE = 8, SIZE = 1.5, GAP = 2.6, D2R = Math.PI / 180;
export const FX_BLOCKS = Object.freeze(['concrete','metal','wood','dirt','glass','rubber']);

const blockMaterial = (M, id) => ({
  concrete: M.wall, metal: M.paint(0.32, 0.34, 0.36), wood: M.wood, dirt: M.gravel, glass: M.glass, rubber: M.rubber,
}[id] || M.wall);

// The range points away from the sun (k = -1 or +1 along z) so the faces the shooter hits are sun-lit.
let k = -1;
const blockAt = (i) => [(i - (FX_BLOCKS.length - 1) / 2) * GAP, k * RANGE];

function findBlock(ctx, b) {
  const i = typeof b === 'number' ? b : FX_BLOCKS.indexOf(String(b || 'concrete'));
  if (i < 0 || i >= FX_BLOCKS.length) throw new Error('no block ' + b + ' (blocks: ' + FX_BLOCKS.join(', ') + ')');
  const [x, z] = blockAt(i);
  return { id: FX_BLOCKS[i], x, z, face: [x, SIZE / 2, z - k * SIZE / 2] };
}

function afterTrigger(ctx) {
  if (ctx.P.fxage === null) { ctx.frozen = false; return; }
  ctx.frozen = false;
  ctx.loop.advanceBy(ctx.P.fxage);
  ctx.frozen = true;
}

function shoot(ctx, o) {
  const g = ctx.game, bl = findBlock(ctx, o.block), a = (o.angleDeg || 0) * D2R, dist = o.dist || RANGE;
  const target = [bl.face[0], bl.face[1] + (o.height || 0), bl.face[2]];
  const pos = [target[0] + Math.sin(a) * dist, 0, target[2] - k * Math.cos(a) * dist];
  if (o.weapon || !ctx.fxWeapon) ctx.fxWeapon = equipWeapon(g, o.weapon || ctx.P.w);
  const shooter = { ...ctx.shooterCam, player: { pos, look: target } };
  ctx.shooterCam = shooter;
  ctx.view.placePlayer(shooter);
  const arsenal = g.arsenal, st = arsenal.states[arsenal.current];
  st.reset(); st.cooldown = 0;
  ctx.view.playerCam(g.camera, g.settings, g.time); // the muzzle position is taken through the eye camera
  g.camera.updateMatrixWorld();
  arsenal.update(0, g.input, g.player, false);
  const spread = arsenal.spread;
  arsenal.spread = () => (o.spread ? spread.call(arsenal, g.player) : 0);
  try { arsenal.tryFire(g.player); } finally { arsenal.spread = spread; }
  if (ctx.view.current().id === 'shooter') ctx.view.apply(shooter);
  afterTrigger(ctx);
  return { block: bl.id, from: pos, at: target, weapon: arsenal.current };
}

function explode(ctx, o) {
  const bl = findBlock(ctx, o.block ?? 'dirt');
  const pos = o.pos || [bl.x, 0.15, bl.z - k * (SIZE / 2 + 1.5)];
  ctx.game.fx.explosion(new Vector3(pos[0], pos[1], pos[2]));
  afterTrigger(ctx);
  return { at: pos };
}

function reset(ctx) {
  const g = ctx.game;
  g.fx.reset(); g.ballistics.reset(); g.trails.reset();
  ctx.frozen = false;
}

export const stage = {
  name: 'fx',
  world(ctx, b, M) {
    k = ctx.game.lighting.sunDir.z > 0 ? -1 : 1; // the map's sun (already applied to the arena)
    addGround(b);
    FX_BLOCKS.forEach((id, i) => {
      const [x, z] = blockAt(i);
      b.box(blockMaterial(M, id), x, SIZE / 2, z, SIZE, SIZE, SIZE, { surface: id });
    });
  },
  setup(ctx) {
    ctx.shooterCam = { id: 'shooter', mode: 'player', player: { pos: [0, 0, 0], look: [0, SIZE / 2, k * (RANGE - SIZE / 2)] }, ads: 0, note: 'the shooter\'s eye, weapon in view' };
    ctx.fxWeapon = equipWeapon(ctx.game, ctx.P.w);
    FX_BLOCKS.forEach((id, i) => { const [x, z] = blockAt(i); ctx.ui.label(id, 'IMPACT.' + id, [x, SIZE + 0.35, z], 30); });
  },
  update(ctx, dt) {
    const g = ctx.game;
    g.input.btn[2] = false;
    g.arsenal.update(dt, g.input, g.player, false); // muzzle flash, kick and casing timing of the last shot
  },
  act(ctx, a) {
    if (a.reset) reset(ctx);
    if (a.shoot) return shoot(ctx, a.shoot);
    if (a.explode) return explode(ctx, a.explode);
    return null;
  },
  cams(ctx) {
    const blocks = FX_BLOCKS.map((id, i) => {
      const [x, z] = blockAt(i);
      return { id: 'block:' + id, pos: [x + 1.5, 1.25, z - k * (SIZE / 2 + 2.4)], look: [x, SIZE / 2, z - k * SIZE / 2], fov: 40, note: 'close-up' };
    });
    return [
      { id: 'range', pos: [0, 2.6, -k * 4.5], look: [0, 0.7, k * RANGE], fov: 50, note: 'the whole range from behind the shooter' },
      ctx.shooterCam,
      { id: 'side', pos: [10, 1.7, k * 3.5], look: [0, 0.9, k * 4.5], fov: 50, labels: false, note: 'across the line of fire' },
      ...blocks,
    ];
  },
  plan(ctx) {
    const w = ctx.P.w, out = [];
    for (const id of FX_BLOCKS) {
      for (const age of [0.03, 0.12, 0.5]) out.push({ group: id, reset: true, set: { fxage: age }, act: { shoot: { block: id, weapon: w } }, cam: 'block:' + id, label: id + ' t=' + age });
      out.push({ group: id, reset: true, set: { fxage: 0.03 }, act: { shoot: { block: id, angleDeg: 60, weapon: w } }, cam: 'block:' + id, label: id + ' 60deg t=0.03' });
      out.push({ group: id, reset: false, set: { fxage: 2.5 }, act: { shoot: { block: id, weapon: w, height: 0.3 } }, cam: 'block:' + id, label: id + ' holes t=2.5' });
    }
    out.push({ group: 'shooter', reset: true, set: { fxage: 0.016 }, act: { shoot: { block: 'concrete', weapon: w } }, cam: 'shooter', label: 'muzzle t=0.016' });
    out.push({ group: 'shooter', reset: true, set: { fxage: 0.05 }, act: { shoot: { block: 'metal', weapon: w } }, cam: 'side', label: 'tracer t=0.05' });
    out.push({ group: 'shooter', reset: false, set: { fxage: 0.4 }, act: { shoot: { block: 'metal', weapon: w } }, cam: 'shooter', label: 'casing t=0.4' });
    for (const age of [0.05, 0.2, 0.8, 2.5]) out.push({ group: 'explosion', reset: true, set: { fxage: age }, act: { explode: { block: 'dirt' } }, cam: 'range', label: 'explosion t=' + age });
    out.push({ group: 'range', reset: false, set: { fxage: null }, cam: 'range', label: 'range after' });
    return out;
  },
  info: (ctx) => ({ blocks: FX_BLOCKS, rangeDir: k, weapon: ctx.fxWeapon, frozen: ctx.frozen, fxage: ctx.P.fxage }),
  list: (ctx, kind) => (kind === 'weapons' ? Object.keys(ctx.game.arsenal.models) : FX_BLOCKS),
};
