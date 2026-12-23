// Shared human / bot inventory and cooldown. For detachable magazines, ammo counts rounds in
// the gun (including the chamber), reserve counts rounds in the retained spare magazines.
import { WEAPONS } from './config.js';
import { HANDLING as H } from './config_handling.js';

const BOX_CUES = [[H.magOut, 'magOut'], [H.magIn, 'magIn']];

export class WeaponState {
  constructor(id) { this.id = id; this.def = WEAPONS[id]; this.reset(); }

  reset() {
    const d = this.def;
    this.ammo = d.mag; this.reserve = d.reserve;
    this.cooldown = 0; this.bloom = 0; this.reloading = false; this.reloadT = 0;
    this.reloadDur = d.reload; this.tactical = false;
    this.magStage = 'seated';
    if (d.chamber) {
      this.spares = [];
      for (let left = d.reserve; left > 0; left -= d.mag) this.spares.push(Math.min(left, d.mag));
    }
  }

  capacity() {
    return this.def.mag + (this.def.chamber && this.ammo > 0 ? 1 : 0);
  }

  get readyRound() { return this.ammo > 0 && this.magStage !== 'unchambered'; }

  startReload() {
    const d = this.def;
    if (d.melee || this.reloading) return false;
    if (this.magStage === 'seated') {
      if (this.reserve <= 0 || this.ammo >= this.capacity()) return false;
      if (d.chamber && Math.max(...this.spares) <= Math.max(0, this.ammo - 1)) return false;
      this.reloadT = 0;
      this.tactical = this.ammo > 0;
    } else if (this.magStage === 'out') {
      // The chamber could have been fired after removing the magazine.
      this.tactical = this.ammo > 0;
    }
    this.reloadDur = !this.tactical && d.reloadEmpty ? d.reloadEmpty : d.reload;
    if (this.magStage === 'out') this.reloadT = H.magOut * this.reloadDur;
    if (this.magStage === 'unchambered') this.reloadT = H.magIn * this.reloadDur;
    this.reloading = true;
    return true;
  }

  cancelReload() {
    this.reloading = false;
    if (this.magStage === 'ready') this.magStage = 'seated';
  }

  _advanceMagazine(onCue) {
    const f = this.reloadT / this.reloadDur;
    if (this.magStage === 'seated' && f >= H.magOut) {
      const kept = Math.max(0, this.ammo - 1);
      if (kept) this.spares.push(kept);
      this.reserve += kept; this.ammo -= kept;
      this.magStage = 'out';
      onCue?.('magOut');
    }
    if (this.magStage === 'out' && f >= H.magIn) {
      const n = Math.max(...this.spares);
      this.spares.splice(this.spares.indexOf(n), 1);
      this.magStage = this.ammo ? 'ready' : 'unchambered';
      this.ammo += n; this.reserve -= n;
      onCue?.('magIn');
    }
    if (this.magStage === 'unchambered' && f >= H.chamber) {
      this.magStage = 'ready';
      onCue?.('bolt');
    }
  }

  update(dt, onCue) {
    const d = this.def;
    if (this.cooldown > 0) this.cooldown -= dt;
    if (this.bloom > 0) this.bloom = Math.max(0, this.bloom - d.bloomRecover * dt);
    if (!this.reloading) return;
    const previous = this.reloadT;
    this.reloadT += dt;
    if (d.chamber) this._advanceMagazine(onCue);
    else if (!d.shellReload && onCue) {
      for (const [at, cue] of BOX_CUES) {
        const t = at * this.reloadDur;
        if (previous < t && this.reloadT >= t) onCue(cue);
      }
    }
    if (this.reloadT < this.reloadDur) return;
    if (d.shellReload) {
      this.ammo++; this.reserve--; this.reloadT = 0;
      onCue?.('shellIn');
      if (this.ammo >= d.mag || this.reserve <= 0) this.reloading = false;
    } else {
      if (!d.chamber) {
        const n = Math.min(d.mag - this.ammo, this.reserve);
        this.ammo += n; this.reserve -= n;
      }
      this.cancelReload();
    }
  }
}
