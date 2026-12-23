// Cameras of the lookdev stages. A view is { id, pos, look, fov } (a free camera) or { id, mode: 'player',
// player: { pos, look } } (the game's own first-person camera at that spot, with its fov, bob-free pose and the
// weapon in view unless weapon: false). ?cam= / __lookdev.set({ cam }) take a view id or "x,y,z,lx,ly,lz".
import { yawPitch } from './lookdev_cam.js';

const FREE_FOV = 50;

export function createView(game, ctx) {
  const player = game.player, arsenal = game.arsenal;
  const playerCam = player.applyCamera.bind(player);
  const feel = arsenal.applyFeel.bind(arsenal);
  let cams = [], cur = null;
  const baseFov = game.settings.fov;

  const weaponShown = () => cur && cur.mode === 'player' && cur.weapon !== false && !ctx.P.noweapon;
  // the first-person sight picture (red dot, scope) and the eye-in-shadow check run only "in a match"
  game._inMatch = () => !!(cur && cur.mode === 'player' && weaponShown());
  player.applyCamera = (cam, settings, time) => {
    if (cur && cur.mode === 'player') { playerCam(cam, settings, time); return; }
    const v = cur || { pos: [0, 2, 8], look: [0, 1, 0] };
    cam.position.set(v.pos[0], v.pos[1], v.pos[2]);
    cam.up.set(0, 1, 0);
    cam.lookAt(v.look[0], v.look[1], v.look[2]);
    const fov = ctx.P.fov || v.fov || FREE_FOV;
    if (Math.abs(cam.fov - fov) > 1e-3) { cam.fov = fov; cam.updateProjectionMatrix(); }
  };
  arsenal.applyFeel = (cam) => { if (cur && cur.mode === 'player') feel(cam); };

  const placePlayer = (v) => {
    const [x, y, z] = v.player.pos;
    const eye = [x, y + 1.6, z];
    const { yaw, pitch } = yawPitch(eye, v.player.look);
    player.reset(x, y, z, yaw);
    player.pitch = pitch;
    player.body.onGround = true;
  };

  const apply = (v) => {
    cur = v;
    if (v.mode === 'player') placePlayer(v);
    game.settings.fov = ctx.P.fov || baseFov; // not saved
    arsenal.root.visible = weaponShown();
  };

  const resolve = (spec) => {
    if (spec && spec.pos) return { id: 'custom', pos: spec.pos, look: spec.look };
    if (spec && spec.player) return { id: 'custom-player', mode: 'player', player: spec.player };
    if (spec && spec.id) {
      const hit = cams.find((c) => c.id === spec.id);
      if (hit) return hit;
      console.warn('lookdev: no camera "' + spec.id + '" on this stage');
    }
    return cams[0] || { id: 'default', pos: [0, 2, 8], look: [0, 1, 0] };
  };

  return {
    // (re)read the stage's camera list and apply ?cam=
    reset() { cams = ctx.safe('cams', () => ctx.impl.cams(ctx)) || []; apply(resolve(ctx.P.cam)); },
    list: () => cams,
    current: () => cur,
    apply,
    playerCam,
    placePlayer,
    onParams(before, after) {
      if (after.cam !== before.cam || after.fov !== before.fov || after.noweapon !== before.noweapon) apply(resolve(after.cam));
    },
  };
}
