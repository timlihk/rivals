// Events the soldiers raise for other systems (sound, dust): subscribe with onSoldier(type, fn).
//   'footstep'  fn(root, pos, foot, speed)   a foot comes down. root: the soldier's root Object3D (its
//               userData.id is the combatant id when bot.js set one), pos: world THREE.Vector3 of the sole
//               (reused: copy it if kept), foot: 'l' | 'r', speed: ground speed in m/s
//   'bodyFall'  fn(root, pos, speed)         a dead body's torso hits the ground at speed m/s (once per death)
//   'land'      fn(root, pos, speed)         a living soldier lands from a jump or drop at speed m/s
// The surface is not known here: ask the collision world at pos (surfaceAt in src/slide_fx.js).
// Handlers must be cheap and must not keep the vector.
const handlers = { footstep: [], bodyFall: [], land: [] };

export function onSoldier(type, fn) {
  if (!handlers[type]) throw new Error('Unknown soldier event: ' + type);
  handlers[type].push(fn);
  return () => { const i = handlers[type].indexOf(fn); if (i >= 0) handlers[type].splice(i, 1); };
}

export function emitSoldier(type, a, b, c, d) {
  const list = handlers[type];
  for (let i = 0; i < list.length; i++) list[i](a, b, c, d);
}
