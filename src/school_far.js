import { WorldBuilder } from './geo.js';

// A builder for backdrop geometry (colliders added to it are handed on to the main builder).
export function farBuilder() {
  return new WorldBuilder();
}

// Merges the backdrop builder and hangs its meshes, shadow casting off, under the main builder's group.
export function flushFar(b, far) {
  const group = far.build();
  group.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  b.group.add(group);
  for (const c of far.colliders) b.colliders.push(c);
  return group;
}
