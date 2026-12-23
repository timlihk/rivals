// Reduce the bright pass's existing 8 x 9 alpha patch entirely on the GPU.
// RG = adapted EV and sun visibility, BA = latest targets. The composer uses
// the previous result (including on a cut), so there is no texture feedback.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { RENDER } from './config_render.js';

const M = RENDER.meter;
const glsl = n => n.toFixed(7);
const reduce = `
uniform sampler2D patchTex, previous;
uniform vec3 stepK; // x toward a brighter scene, y sun visibility, z toward a darker scene
uniform vec2 range; // clamp of the correction, stops
uniform float logRef;
uniform bool refresh, cut;
void main() {
  vec4 old = cut ? vec4(0.) : texelFetch(previous, ivec2(0), 0);
  vec2 goal = old.ba;
  if (refresh) {
    const int n = ${M.grid};
    float total = 0., weights = 0., sun = 0.;
    for (int x = 0; x < n; ++x) {
      for (int y = 0; y < n; ++y) {
        vec2 d = (vec2(x,y) + .5) / float(n) - .5;
        float w = 1. + ${glsl(M.centre)} * exp(-${glsl(M.centreWidth)} * dot(d,d));
        total += w * clamp(texelFetch(patchTex, ivec2(x,y), 0).a, logRef - ${glsl(M.shadowClip)}, logRef + ${glsl(M.highClip)});
        weights += w;
      }
      sun += clamp(texelFetch(patchTex, ivec2(x,n), 0).a / ${glsl(M.sunLevel)}, 0., 1.);
    }
    goal = vec2(clamp((logRef-total/weights)*${glsl(M.strength)}, range.x, range.y), sun/float(n));
  }
  vec2 k = vec2(goal.x < old.r ? stepK.x : stepK.z, stepK.y);
  gl_FragColor = vec4(cut ? goal : mix(old.rg, goal, k), goal);
}`;

export function gpuExposure(renderer, bloom, output, final) {
  const target = () => new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
  });
  let front = target(), back = target();
  const u = {
    previous: { value: null }, patchTex: { value: bloom.renderTargetBright.texture },
    stepK: { value: new THREE.Vector3() }, range: { value: new THREE.Vector2(M.minEv, M.maxEv) }, logRef: { value: 0 }, refresh: { value: false }, cut: { value: true },
  };
  const pass = new FullScreenQuad(new THREE.ShaderMaterial({
    name: 'Exposure', uniforms: u, depthTest: false, depthWrite: false,
    vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: reduce,
  }));
  const tex = { value: null }, use = { value: false };
  // Install before figurePost captures the untagged shader. The EV multiplier
  // belongs on linear RGB only, leaving the signed figure tag untouched.
  const out = output.material, lens = final.material;
  const uniforms = { exposureTex: tex, useExposure: use };
  Object.assign(out.uniforms, uniforms);
  Object.assign(lens.uniforms, uniforms);
  const decl = 'uniform sampler2D exposureTex; uniform bool useExposure;\n';
  out.fragmentShader = out.fragmentShader.replace('uniform sampler2D tDiffuse;', decl + 'uniform sampler2D tDiffuse;')
    .replace('// tone mapping', 'if(useExposure) gl_FragColor.rgb *= exp2(texture2D(exposureTex,vec2(.5)).r);');
  lens.fragmentShader = decl + lens.fragmentShader.replace('col += sunGlare.z *',
    'float seen = useExposure ? texture2D(exposureTex,vec2(.5)).g : 1.;\n    col += (seen*sunGlare.z > .004 ? seen*sunGlare.z : 0.) *');
  return {
    reset() { use.value = false; tex.value = null; },
    get target() { return use.value ? front : null; }, // the 1 x 1 result (RG adapted EV and sun, BA targets): probes and tools
    sample(ref, dt, cut, refresh, range = null) {
      const prev = renderer.getRenderTarget();
      u.previous.value = use.value ? front.texture : null;
      u.logRef.value = Math.log2(ref);
      u.stepK.value.set(1 - Math.exp(-dt / M.tauBright), 1 - Math.exp(-dt / M.sunTau), 1 - Math.exp(-dt / M.tau));
      if (range) u.range.value.set(range[0], range[1]); else u.range.value.set(M.minEv, M.maxEv);
      u.cut.value = cut || !use.value;
      u.refresh.value = refresh || u.cut.value;
      try {
        if (!use.value) renderer.initRenderTarget(front);
        renderer.setRenderTarget(back);
        pass.render(renderer);
        const old = front; front = back; back = old;
        tex.value = front.texture;
        use.value = true;
      } finally { renderer.setRenderTarget(prev); }
    },
  };
}
