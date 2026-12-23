// Small helpers for src/audio.js: world position of a sound source, the ground under a point (collider
// surface tag and impact material, src/impact_material.js), and the first-gesture unlock that iOS /
// Safari need before an AudioContext may play (also recovers an 'interrupted' context later).
import { materialOf } from './impact_material.js';

const _hit = {}, _g = { tag: '', material: '', foot: '', stair: 0, y: 0 };

// entity with a body (bot, soldier), THREE vector or {x,y,z}; dy lifts it (muzzle / chest height)
export function posOf(src, dy = 0) {
  const b = src && src.body ? src.body : src;
  return { x: b.x, y: b.y + (src && src.body ? dy : 0), z: b.z };
}

// collider surface right under (x, y, z) and its material; '' tag = the map's untagged ground
export function groundAt(physics, x, y, z) {
  _g.tag = ''; _g.material = ''; _g.foot = ''; _g.stair = 0; _g.y = y;
  if (physics && physics.raycast(x, y + 0.1, z, 0, -1, 0, 0.7, _hit) && _hit.solid) {
    const s = _hit.solid;
    _g.tag = s.surface || '';
    _g.material = _g.tag ? materialOf(_g.tag, s) : '';
    _g.foot = s.foot || (s.footAt ? s.footAt(x, z) : '') || '';
    _g.stair = s.stair ? 1 : 0;
    _g.y = y + 0.1 - _hit.t;
  }
  return _g;
}

const GESTURES = ['pointerdown', 'touchend', 'keydown', 'mousedown'];

function drop(n) { if (n) { try { n.disconnect(); } catch (e) { /* already */ } } }

export function unlockOnGesture(sys) {
  if (typeof window === 'undefined') return;
  const unlock = () => {
    if (!sys.ctx) {
      if (sys.game && (sys.game.state === 'menu' || sys.game.state === 'loading') && !sys.game.deploying) return;
      sys.init();
    }
    const c = sys.ctx;
    if (!c || sys.offline) return;
    if (c.state === 'running') { sys._unlocked = true; return; }
    c.resume().catch(() => {});
    // One silent source per gesture wave. iOS only unlocks if playback starts inside the gesture.
    // It is disconnected when it ends so repeated taps before `running` do not leak nodes.
    if (sys._unlocking) return;
    try {
      const s = c.createBufferSource(), g = c.createGain();
      g.gain.value = 0;
      s.buffer = c.createBuffer(1, 1, c.sampleRate);
      s.connect(g); g.connect(c.destination);
      sys._unlocking = true;
      s.onended = () => { sys._unlocking = false; drop(s); drop(g); };
      s.start();
    } catch (e) { sys._unlocking = false; /* closed */ }
  };
  for (const e of GESTURES) window.addEventListener(e, unlock, { capture: true, passive: true });
}
