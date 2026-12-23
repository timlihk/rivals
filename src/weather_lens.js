// Screen-edge weather: a few rain drops that bead and slowly run down near the screen edges, or a
// thin frost rim in snow. A full-screen quad in the first-person scene (drawn over the weapon), shown
// only outdoors and switchable off in the settings ("Weather on screen").
import * as THREE from 'three';

const FS = [
  'uniform float uRain, uFrost, uTime; uniform vec2 uRes; uniform vec3 uTint;',
  'float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }',
  'float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
  '  return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }',
  'void main() {',
  '  vec2 uv = gl_FragCoord.xy / uRes;',
  '  vec2 c = uv - 0.5; c.x *= uRes.x / uRes.y;',
  '  float edge = smoothstep(0.5, 0.78, length(c * vec2(0.8, 1.2)));',
  '  vec3 col = vec3(0.0); float a = 0.0;',
  '  if (uRain > 0.0) {',
  '    vec2 p = gl_FragCoord.xy / uRes.y * 9.0;',
  '    vec2 cell = floor(p);',
  '    float r = h2(cell);',
  '    float life = fract(uTime * (0.05 + 0.08 * r) + r * 7.0);',
  '    vec2 ctr = vec2(0.2 + 0.6 * h2(cell + 3.1), 0.85 - life * 0.7);',
  '    vec2 q = fract(p) - ctr; q.y *= 0.8;',
  '    float rad = 0.07 + 0.11 * h2(cell + 9.7);',
  '    float dd = length(q) / rad;',
  '    float drop = (1.0 - smoothstep(0.75, 1.0, dd)) * step(0.7, r) * (1.0 - life * 0.6);',
  '    float trail = (1.0 - smoothstep(0.0, rad * 0.35, abs(q.x))) * step(0.0, q.y) * step(q.y, 0.7 * life) * step(0.7, r) * 0.35;',
  '    float rim = smoothstep(0.55, 0.95, dd) * drop;',
  '    float m = max(drop, trail) * edge * uRain;',
  '    col = uTint * (0.35 + 0.9 * rim);',
  '    a = m * (0.1 + 0.16 * rim);',
  '  }',
  '  if (uFrost > 0.0) {',
  '    vec2 p = gl_FragCoord.xy / uRes.y * 60.0;',
  '    float n = vn(p) * 0.5 + vn(p * 2.7) * 0.3 + vn(p * 7.3) * 0.2;',
  '    float rimF = smoothstep(0.7, 0.98, length(c * vec2(0.78, 1.1)) + (n - 0.5) * 0.15);',
  '    float fa = rimF * smoothstep(0.4, 0.8, n) * uFrost * 0.09;',
  '    col = mix(col, uTint * 1.4, fa / max(a + fa, 1e-4));',
  '    a = max(a, fa);',
  '  }',
  '  if (a < 0.003) discard;',
  '  gl_FragColor = vec4(col, a);',
  '}',
].join('\n');

export function makeLens(vmScene) {
  const uniforms = { uRain: { value: 0 }, uFrost: { value: 0 }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uTint: { value: new THREE.Color(1, 1, 1) } };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthTest: false, depthWrite: false, fog: false,
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FS,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  quad.renderOrder = 999;
  quad.visible = false;
  vmScene.add(quad);
  return { quad, u: uniforms };
}
