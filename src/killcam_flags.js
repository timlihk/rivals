// Capture the Flag in the kill replay: the flags as they were at the replayed moment, not where
// the live match has them now. A soldier the recording shows carrying a flag (F_FLAG, the enemy team's flag) wears
// it on its back as src/ctf_view.js draws it; once that soldier falls (the victim after the hit, or another
// carrier killed in the replayed seconds) the flag lies where it fell, as the rules dropped it, even if someone
// has picked it up since. A flag nobody carried in the recording keeps its live place only when that place is its
// base; any other live place (carried by someone now, lying where a later death dropped it) is hidden for the
// replay frame.
// The live view puts every flag back in place on its next frame (CtfView.frame sets them each frame);
// KillcamCast.restore() shows again what was hidden here.
import { CTF } from './config_ctf.js';
import { FLAG } from './ctf_rules.js';

const L = CTF.look;

export class KillcamFlags {
  constructor() { this.carried = [null, null]; this._at = [0, 1].map(() => ({ x: 0, y: 0, z: 0, yaw: 0, down: false })); }

  // before the actors of a frame are posed
  clear() { this.carried[0] = this.carried[1] = null; }

  // a stand-in of team `team` posed at p carries the other team's flag; down: it has fallen, the flag lies there
  carry(team, p, down = false) {
    const f = 1 - team;
    if (f !== 0 && f !== 1) return;
    const a = this._at[f];
    a.x = p.x; a.y = p.y; a.z = p.z; a.yaw = p.yaw; a.down = !!down;
    this.carried[f] = a;
  }

  // view: the match's CtfView (game._ctfView), st: its rules state; hide(mesh) hides one for this frame only
  place(view, st, hide) {
    if (!view || !view.flags || !st || !st.flags) return;
    for (let t = 0; t < 2; t++) {
      const F = view.flags[t], mk = view.beams && view.beams[t], c = this.carried[t], s = st.flags[t].s;
      if (c) {
        F.root.visible = true;
        if (c.down) { // lying where the carrier fell, as src/ctf_view.js lays a dropped flag
          F.root.position.set(c.x, c.y, c.z);
          F.root.rotation.set(0, t * 1.3 + 0.4, L.droppedTilt);
        } else {
          F.root.position.set(c.x + Math.sin(c.yaw) * L.backBehind, c.y + L.backUp, c.z + Math.cos(c.yaw) * L.backBehind);
          F.root.rotation.set(0, c.yaw - Math.PI / 2, -0.12);
        }
        if (mk) { hide(mk.drop); hide(mk.ring); hide(mk.carry); }
      } else if (s !== FLAG.home) {
        hide(F.root);
        if (mk) { hide(mk.drop); hide(mk.ring); hide(mk.carry); }
      }
    }
  }
}
