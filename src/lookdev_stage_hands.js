// Inspect the grip, glove and cuff together under the weapon stage's map lighting.
import { stage as weapon } from './lookdev_stage_weapon.js';

export const stage = {
  ...weapon,
  name: 'hands',
  setup(ctx) {
    weapon.setup(ctx);
    // The same off-axis crop in both passes keeps the hands in their normal perspective.
    const { game } = ctx, { width, height } = game.renderer.domElement;
    for (const camera of [game.camera, game.vmCamera])
      camera.setViewOffset(width, height, width * 0.38, height * 0.48, width * 0.52, height * 0.52);
  },
  cams: ctx => weapon.cams(ctx).filter(c => c.mode === 'player' && !c.ads),
};
