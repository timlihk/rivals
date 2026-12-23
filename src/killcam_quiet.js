// The kill replay shows one recorded moment, so the ongoing fight must not show through it:
//   effects   while a replay plays, the effect primitives that every live shot, impact and blast goes through
//             (particles, tracers, muzzle flashes, lights, debris, casings, vapour trails) drop their calls
//             unless the replay itself makes them (own()). Wrapped here, once per effects instance, so src/fx.js
//             keeps no replay code. The transient live effects already on screen are cleared when it starts;
//             bullet holes, scorch and broken glass stay (they are the world's state, not effects).
//   sounds    the world's sound bus ('sfx') is muted; the replay's own sounds go to the UI bus (audio._toUi); the
//             team voice's line in progress is cut and no new one is said while it plays (src/callouts.js)
//   HUD       body.kc-on hides the live HUD events (src/killcam_hud.js)
// Grenades and rockets of the live fight are hidden for the replay's frames by src/killcam_cast.js.
// The wrappers take a fixed argument count (no rest arrays: nothing is allocated per call).

// [object path on the effects instance, method]: every primitive the live fight's visuals reach
const FX_PRIMITIVES = [['particles', 'spawn'], ['streaks', 'put'], ['shots', 'fire'], ['casings', 'eject'], ['', 'flash'], ['', 'addDebris']];

export class KillcamQuiet {
  constructor(game) {
    this.g = game; this.on = false; this.owned = 0; this.fx = null; this.trails = null; this._sfx = false;
  }

  // wrap the primitives of this effects instance (and the vapour trails) once; a new arena brings new ones
  install(fx, trails) {
    if (fx && fx !== this.fx) { this.fx = fx; for (const [path, name] of FX_PRIMITIVES) this._wrap(path ? fx[path] : fx, name); }
    if (trails && trails !== this.trails) { this.trails = trails; this._wrap(trails, 'add'); }
  }

  _wrap(o, name) {
    const f = o && o[name];
    if (typeof f !== 'function') return;
    const q = this;
    o[name] = function quietable(a, b, c, d, e, f2, g, h, i) {
      return q.on && !q.owned ? null : f.call(this, a, b, c, d, e, f2, g, h, i);
    };
  }

  // runs fn as the replay's own effect or sound (not dropped, and heard on the UI bus)
  own(fn) {
    this.owned++;
    try { return fn(); } finally { this.owned--; }
  }

  sound(fn) {
    const a = this.g.audio;
    return this.own(() => (a && a._toUi ? a._toUi(fn) : fn()));
  }

  begin() {
    if (this.on) return;
    this.on = true;
    const fx = this.fx;
    if (fx) { fx.particles?.clear?.(); fx.streaks?.clear?.(); fx.shots?.clear?.(); }
    const a = this.g.audio;
    if (a && a.muteCategory) { this._sfx = !!(a._mute && a._mute.sfx); a.muteCategory('sfx', true); }
    if (this.g.callouts && this.g.callouts.hush) this.g.callouts.hush(); // the team voice's line in progress
  }

  end() {
    if (!this.on) return;
    this.on = false;
    const a = this.g.audio;
    if (a && a.muteCategory) a.muteCategory('sfx', this._sfx);
  }
}
