// Stage worlds of the lookdev harness. A stage is built with the game's WorldBuilder and goes in through the real
// loadMap path (old world out, colliders, navigation, breakables, the map's lighting preset, weather cover, the GI
// bake, shader prewarm), so a stage is lit exactly like a match on that map. The map definition's build is swapped
// for that one call and put back at once.
import * as THREE from 'three';
import { MAPS } from './maps.js';
import { withAO } from './materials.js';
import { buildSoldier } from './soldier.js';
import { botGaitClips } from './bot_pose.js';

export const STAGE_GROUND = Object.freeze({ size: 260, depth: 0.2, rgb: [0.42, 0.42, 0.41], roughness: 0.86 });

export function swapWorld(game, key, build) {
  const def = MAPS[key], real = def.build;
  def.build = build;
  try { game.loadMap(key); } finally { def.build = real; }
}

// The duel opponent of the arena is not part of any stage: hidden and parked far below the ground.
export function hideOpponent(game) {
  const bot = game.bot;
  if (!bot) return;
  bot.body.x = 0; bot.body.y = -400; bot.body.z = 0;
  if (bot.model) { bot.model.root.visible = false; bot.model.root.position.set(0, -400, 0); }
}

let neutral = null;
// Neutral mid-grey ground of every stage (albedo about 0.42 sRGB, matte), lit by the same shaders as the world.
export function neutralMaterial() {
  if (!neutral) {
    const [r, g, b] = STAGE_GROUND.rgb;
    neutral = withAO(new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace), roughness: STAGE_GROUND.roughness, metalness: 0 }), 'simple');
    neutral.name = 'lookdev.neutral';
  }
  return neutral;
}

export function addGround(b) {
  const s = STAGE_GROUND;
  b.box(neutralMaterial(), 0, -s.depth / 2, 0, s.size, s.depth, s.size, { surface: 'concrete' });
}

// A soldier as the game builds them (src/bot.js), standing at (x, z) facing yaw; returned for per-frame update.
export function addSoldier(game, x, z, yaw, gun = 'ar') {
  const s = buildSoldier(game.MM, { gaitClips: botGaitClips });
  s.root.scale.setScalar(0.95); // as bot.js
  s.root.position.set(x, 0, z);
  s.setGun(gun);
  game.scene.add(s.root);
  return { model: s, yaw, pitch: 0 };
}

export function updateSoldiers(list, dt) {
  for (const s of list) s.model.update(dt, 0, 0, s.yaw, s.pitch, true);
}

export const soldiersReady = (list) => list.every((s) => s.model.state.ready);

// Placeholder attributes so a material written for a geometry with extra attributes (vertex colours, wind
// weights) compiles on a stage's plain sphere / panel: white colour, zero elsewhere.
export function matchAttributes(geo, names) {
  const n = geo.getAttribute('position').count;
  for (const [name, size] of names) {
    if (geo.getAttribute(name)) continue;
    const a = new Float32Array(n * size);
    if (name === 'color') a.fill(1);
    geo.setAttribute(name, new THREE.BufferAttribute(a, size));
  }
  return geo;
}

// First-person weapon `id` in hand, raised, full magazine (an unknown id shows the carbine).
export function equipWeapon(game, id) {
  const a = game.arsenal, w = a.models[id] ? id : 'ar';
  a.slots = [w, ...a.slots.filter((s) => s !== w)].slice(0, 3);
  a.reset();
  a.switchT = 0; a.switchDir = 0;
  return w;
}
