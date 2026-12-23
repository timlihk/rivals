// Local sight assignments. The AI's scope flag, cone and settle time are independent.
import { OPTICS, getSight, stepZoom } from './aim_optics.js';

export const WEAPON_OPTICS = Object.freeze({
  m4a1: 'reddot', ak12: 'reddot', qbz191: 'prism3', mp7: 'reddot', m82: 'sniper', benelli: 'iron', qbu203: 'sniper',
  ar: 'holo', shotgun: 'iron', sniper: 'sniper', bazooka: 'acog', railgun: 'dmr',
  plasma: 'holo', revolver: 'iron', knife: 'iron', minigun: 'reddot', gl: 'reddot',
  crossbow: 'acog', flamer: 'iron', tesla: 'reddot', freeze: 'holo', sticky: 'iron',
  disc: 'reddot', homing: 'reddot',
  grapple: 'iron', drone: 'iron', dronegun: 'iron', shrink: 'iron',
});

export function zoomDirection(input) {
  return Math.sign((input.hit('Equal') || input.hit('BracketRight') || input.hit('zoomIn') ? 1 : 0)
    - (input.hit('Minus') || input.hit('BracketLeft') || input.hit('zoomOut') ? 1 : 0)
    - Math.sign(input.wheel));
}

export class WeaponOptics {
  constructor() { this.steps = Object.create(null); this.equip('ar'); }

  equip(id) {
    this.weapon = id;
    this.id = WEAPON_OPTICS[id];
    this.sight = getSight(this.id);
    this.mag = this.target;
  }

  get target() { return this.sight.mags[this.steps[this.weapon] || 0]; }

  adjust(dir) {
    this.steps[this.weapon] = stepZoom(this.id, this.steps[this.weapon] || 0, dir);
  }

  update(dt) {
    this.mag += (this.target - this.mag) * -Math.expm1(-OPTICS.zoomRate * dt);
    return this.mag;
  }
}
