// The kill replay's actors: a few spare soldier models, built from the same model and shared
// materials as the bots (src/soldier.js), one per frame while a match runs, so no shader program and no long
// frame comes with the first replay. During a replay frame the live soldiers are hidden and the stand-ins are
// drawn at the recorded poses (the victim among them: the local player has no body of its own); after the
// frame everything is put back, so hit tests never see a replay pose. For the frame the far team-colour fill of
// the soldier shader is off (teamFadeGain): it goes by true distance, so a zoomed close-up would show a flat
// coloured figure; the replay shows normal soldiers.
// The stand-ins are in the scene only while a replay plays (attach() at its start, reset() at its end): between
// replays the scene graph is exactly the live game's, so nothing of the replay costs the live game a frame (every
// object in the scene, hidden or not, has its matrices walked each frame).
import { teamFadeGain } from './soldier_team_shader.js';

const SCALE = 0.95; // as src/bot.js: the soldiers' model scale

export class KillcamCast {
  // build(materials): one soldier model (src/killcam_play.js passes src/soldier.js buildSoldier; tests a stub)
  constructor(game, build) {
    this.g = game; this.build = build; this.list = []; this.scene = null; this.mm = null;
    this.hidden = []; this.dead = new Set();
  }

  // the arena changed (new scene or materials): the old stand-ins belong to it
  _check() {
    const g = this.g;
    if (this.scene === g.scene && this.mm === g.MM) return;
    this.detach();
    this.list = []; this.scene = g.scene; this.mm = g.MM;
  }

  // at most one new stand-in per call, until there are n
  grow(n) {
    const g = this.g;
    if (!g.scene || !g.MM) return;
    this._check();
    if (this.list.length >= n) return;
    try {
      const m = this.build(g.MM);
      m.root.scale.setScalar(SCALE);
      m.root.visible = false;
      m.kcTeam = -1; m.kcGun = 'ar';
      this.list.push(m);
    } catch (e) {
      this.list.length = Math.max(this.list.length, n); // never retried every frame: the replay goes without
    }
  }

  // stand-in i (one per recorded combatant for the whole replay), posed: p a pose of src/killcam_ring.js, gun a
  // weapon id, dt s since the last frame, look (optional): { face, kind } of the recorded soldier (killcam_play.js manOf)
  put(i, p, team, gun, dt, look = null) {
    const m = this.list[i];
    if (!m) return null;
    if (look && (m.kcFace !== look.face || m.kcKind !== look.kind) && m.setFaceNumber) {
      m.setFaceNumber(look.face); m.setKind(look.kind);
      m.kcFace = look.face; m.kcKind = look.kind;
    }
    if (m.kcTeam !== team) { m.setTeam(team); m.kcTeam = team; }
    if (m.kcGun !== gun && m.guns && m.guns[gun]) { m.setGun(gun); m.kcGun = gun; }
    m.root.position.set(p.x, p.y, p.z);
    m.update(dt, p.vx, p.vz, p.yaw, p.pitch, !!(p.flags & 4), p.crouch);
    m.root.visible = true;
    m.root.updateMatrixWorld(true);
    return m;
  }

  // a stand-in falls at its recorded death (the victim at the fatal hit; dx, dz: the push away from the killer)
  fall(m, dx, dz) {
    if (!m || m.dead) return;
    m.die({ x: dx, z: dz });
    this.dead.add(m);
  }

  // it was recorded alive again later in the window (a respawn): it stands up
  rise(m) {
    if (!m || !this.dead.has(m)) return;
    m.revive();
    this.dead.delete(m);
  }

  // hide every live soldier for the replay frame, remembering who was shown
  hideLive() {
    teamFadeGain.value = 0;
    const list = this.g.roster ? this.g.roster.list : [];
    this.hidden.length = 0;
    for (const c of list) {
      const root = c.ent && c.ent.model && c.ent.model.root;
      if (root && root.visible) { root.visible = false; this.hidden.push(root); }
    }
    // the live drones, hooks and beams (src/specials_draw.js) are where they are now, not where they were
    const sp = this.g.specials, draw = sp && sp.draw;
    if (draw && sp._view) for (const m of draw.prepare(sp._view)) if (m.visible) { m.visible = false; this.hidden.push(m); }
    // the live fight's grenades and rockets in flight (the recorded ones are drawn as glows)
    this._hideMeshes(this.g.nades && this.g.nades.list);
    this._hideMeshes(this.g.proj && this.g.proj.list);
  }

  // one more object hidden for this replay frame only (src/killcam_flags.js)
  hideOne(m) { if (m && m.visible) { m.visible = false; this.hidden.push(m); } }

  _hideMeshes(list) {
    if (list) for (const n of list) if (n.mesh && n.mesh.visible) { n.mesh.visible = false; this.hidden.push(n.mesh); }
  }

  // the replay starts: the stand-ins join the scene (hidden until posed)
  attach() {
    if (this.scene) for (const m of this.list) if (m && m.root.parent !== this.scene) this.scene.add(m.root);
  }

  // out of the scene again (the replay ended, or the arena changed)
  detach() {
    for (const m of this.list) if (m && m.root.parent) m.root.parent.remove(m.root);
  }

  // after the frame: the live soldiers back, the stand-ins away
  restore() {
    teamFadeGain.value = 1;
    for (const root of this.hidden) root.visible = true;
    this.hidden.length = 0;
    for (const m of this.list) if (m) m.root.visible = false;
  }

  // the replay is over: fallen stand-ins stand up again for the next one
  reset() {
    for (const m of this.dead) m.revive();
    this.dead.clear();
    this.restore();
    this.detach();
  }
}
