// Free camera of the `map` stage for a person at the page: drag to look, W A S D move, Q / E down / up, Shift x4.
// Only acts while the current view is a free camera; scripts move the camera with __lookdev.set({ cam }).
import { yawPitch, dirOf } from './lookdev_cam.js';

const SPEED = 6, FAST = 4, LOOK = 0.004, LIMIT = 1.5;

export function attachFly(ctx) {
  const keys = new Set();
  let drag = null;
  const view = () => ctx.view.current();
  const free = () => view() && view().mode !== 'player';
  window.addEventListener('keydown', (e) => keys.add(e.code));
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());
  window.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; });
  window.addEventListener('pointerup', () => { drag = null; });
  window.addEventListener('pointermove', (e) => {
    if (!drag || !free()) return;
    const v = view(), yp = yawPitch(v.pos, v.look);
    const yaw = yp.yaw - (e.clientX - drag[0]) * LOOK, pitch = Math.max(-LIMIT, Math.min(LIMIT, yp.pitch - (e.clientY - drag[1]) * LOOK));
    drag = [e.clientX, e.clientY];
    const d = dirOf(yaw, pitch);
    ctx.view.apply({ ...v, id: 'free', look: [v.pos[0] + d[0], v.pos[1] + d[1], v.pos[2] + d[2]] });
  });
  return {
    update(dt) {
      if (!keys.size || !free()) return;
      const v = view(), { yaw, pitch } = yawPitch(v.pos, v.look), d = dirOf(yaw, pitch), r = [Math.cos(yaw), 0, -Math.sin(yaw)];
      const k = SPEED * dt * (keys.has('ShiftLeft') || keys.has('ShiftRight') ? FAST : 1);
      const f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0), s = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
      const u = (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);
      if (!f && !s && !u) return;
      const m = [d[0] * f + r[0] * s, d[1] * f + u, d[2] * f + r[2] * s].map((c) => c * k);
      ctx.view.apply({ ...v, id: 'free', pos: v.pos.map((c, i) => c + m[i]), look: v.look.map((c, i) => c + m[i]) });
    },
  };
}
