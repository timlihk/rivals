// Hostile bots shout what they do: recorded lines placed at the bot in the world, so
// they are muffled by walls and fade with distance like any other sound. Derived on every machine from state it
// already has (reload flag, grenades, kills, the host's 'vo'), so there is no wire message of its own. Humans on the
// other side never shout. Off with the callouts setting or a silent voice volume.
//   say(line, id)             offer a line for a hostile bot; true when it is spoken
//   heard(kind, id)           a perception line of the other side (src/callouts.js raise)
//   onKill(k)   tick(dt)
import { FOE_LINES, FOE_FROM_KIND, FOE_VOICE as F } from './config_foe_voice.js';
import { shout } from './audio_shout.js';

const isReloading = (e) => {
  if (e.remote) return !!e.reloading;
  const st = e.weapons && e.current ? e.weapons[e.current] : null;
  return !!(st && st.reloading);
};

export class FoeVoice {
  constructor(game, rnd = Math.random) { this.g = game; this.rnd = rnd; this.reset(); }

  reset() {
    this.reload = new Map(); this.nades = new WeakSet();
    this.lineAt = new Map(); this.speakerAt = new Map();
    this.lastAt = -1e9; this.lastPrio = 0; this.acc = 0; this.said = 0;
  }

  on() {
    const s = this.g.settings || {};
    return !!s.callouts && (s.voiceVol ?? 0) > 0 && !(this.g.killcam && this.g.killcam.playing);
  }

  // the living hostile bot with this id, or null
  _bot(id) {
    const R = this.g.roster, me = R && R.local, c = R && R.get(id);
    if (!me || !c || c.kind !== 'bot' || !c.ent || !c.ent.body || c.ent.alive === false) return null;
    return R.hostile(me.id, c.id, false) ? c : null;
  }

  say(line, id) {
    const L = FOE_LINES[line], g = this.g, now = g.time || 0;
    if (!L || !this.on()) return false;
    const c = this._bot(id);
    if (!c || !this._free(L, line, id, now)) return false;
    const b = c.ent.body, W = g.audio && g.audio.world;
    if (!W || Math.hypot(b.x - W.x, b.y - W.y, b.z - W.z) > F.maxM) return false;
    if (this.rnd() >= L.chance) return false;
    const word = L.alt && this.rnd() < L.altShare ? L.alt : line, n = Math.abs(id | 0);
    const rate = F.rate[0] + ((n * 0.37) % 1) * (F.rate[1] - F.rate[0]);
    const delay = F.delay[0] + this.rnd() * (F.delay[1] - F.delay[0]);
    if (!shout(g.audio, `voice_${F.voices[n % F.voices.length]}_${word}`, { x: b.x, y: b.y + F.mouth, z: b.z }, (g.settings.voiceVol ?? 0) * F.gain, rate, delay)) return false;
    this.lineAt.set(line, now); this.speakerAt.set(id, now);
    this.lastAt = now; this.lastPrio = L.prio; this.said++;
    return true;
  }

  // may this line start now? A more important one may break the general gap, never a line's or speaker's own rest
  _free(L, line, id, now) {
    if (now - (this.lineAt.get(line) ?? -1e9) < L.cd) return false;
    if (now - (this.speakerAt.get(id) ?? -1e9) < F.speakerCd && L.prio < 80) return false;
    return now - this.lastAt >= F.gap || L.prio >= this.lastPrio + 20;
  }

  heard(kind, id) { return !!FOE_FROM_KIND[kind] && this.say(FOE_FROM_KIND[kind], id); }

  onKill(k) { if (k && k.s !== k.v) this.say('down', k.s); }

  tick(dt) {
    this.acc += dt;
    if (this.acc < 1 / F.pollHz) return;
    this.acc = 0;
    const g = this.g, R = g.roster;
    if (!R || !R.list) return;
    for (const c of R.list) {
      if (c.kind !== 'bot' || !c.ent) continue;
      const rl = c.ent.alive !== false && isReloading(c.ent), was = this.reload.get(c.id);
      this.reload.set(c.id, rl);
      if (rl && was === false) this.say('reload', c.id);
    }
    for (const n of (g.nades && g.nades.list) || []) {
      if (n.holder || n.def || this.nades.has(n)) continue;
      this.nades.add(n);
      this.say('grenade', n.owner);
    }
  }
}
