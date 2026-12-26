// Scope glint: the opponent's scope flashes towards you while they aim a scoped rifle your way (the AI
// once its aim has settled on you, the other LAN player while they are scoped in). A soft round glow plus
// a horizontal lens streak at the objective lens (the builder's glintAt point), strongest when the scope
// points straight at the camera. It is a sparkle, not a lamp: it marks the scope without hiding the man behind it
// (sizes and colours: GLINT_SEEN in src/fx_look.js). Walls hide it.
import * as THREE from 'three';
import { EFFECTS } from './config.js';
import { GLINT_SEEN, glintSeen } from './fx_look.js';

const _p = new THREE.Vector3(), _ax = new THREE.Vector3(), _to = new THREE.Vector3();
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class ScopeGlint {
  constructor(game) {
    this.game = game;
    const mk = (col) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: game.S.glow, color: col, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
      s.visible = false; s.userData.noAO = true; s.renderOrder = 10;
      game.scene.add(s);
      return s;
    };
    this.glow = mk(new THREE.Color(...GLINT_SEEN.glow));
    this.streak = mk(new THREE.Color(...GLINT_SEEN.bar));
    this.cosCone = Math.cos(EFFECTS.glintCone * Math.PI / 180);
  }

  hide() { this.glow.visible = false; this.streak.visible = false; }

  // model: the soldier (bot.model); gunId: weapon it holds; active: it is aiming scoped right now
  update(model, gunId, active) {
    const w = model.guns[gunId];
    if (!active || !w || !w.glintAt || model.dead || !w.group.visible) { this.hide(); return; }
    w.group.updateWorldMatrix(true, false);
    w.group.localToWorld(_p.copy(w.glintAt));
    _ax.set(0, 0, -1).transformDirection(w.group.matrixWorld);
    _to.subVectors(this.game.camera.position, _p);
    const dist = _to.length();
    _to.multiplyScalar(1 / Math.max(1e-6, dist));
    const k = smooth(this.cosCone, 1, _ax.dot(_to));
    if (k <= 0.01) { this.hide(); return; }
    const g = glintSeen(dist, k * (0.85 + Math.random() * 0.3));
    _p.addScaledVector(_to, 0.06);
    this.glow.position.copy(_p); this.glow.scale.set(g.size, g.size, 1);
    this.streak.position.copy(_p); this.streak.scale.set(g.streak[0], g.streak[1], 1);
    this.glow.material.opacity = k; this.streak.material.opacity = k * 0.8;
    this.glow.visible = true; this.streak.visible = true;
  }
}
