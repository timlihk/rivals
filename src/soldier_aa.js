// The shaded scene is RGBA16F. Reserve negative alpha for visible, distant cloth.
// The weapon still writes its normal alpha over the world and opaque cover wins
// the usual depth test. No ID target, extra draw or screen-space bounding box.
import * as THREE from 'three';
import { FIGURE_AA } from './config_render.js';

// The "Easy to see enemies" setting (easySee, src/access_settings.js) as one shared uniform: 1 = the visibility
// aids, i.e. the outline pad, the tag and with it the FXAA mask and the figure sharpen below, and the fill light
// and far team colour of src/soldier_team_shader.js. 0 = none of them. A uniform: switching compiles nothing.
export const easySee = { value: 0 };
export function setEasySee(on) { easySee.value = on === true ? 1 : 0; }

const atlasMaterials = new Set();
let enabled = false, msaa = false, taaTag = false;
// Keep projected padding the same fraction of a scene pixel as dynamic resolution falls.
export const figurePixelScale = { value: 1 };
// Under MSAA only (MSAA_FIGURE): the pad grows from the tablet's to this many times it between FIGURE_AA.padFar
// and msaaPadFar, where the resolve would otherwise average a figure a few pixels wide away.
export const figureMsaaPad = { value: FIGURE_AA.msaaPad };
// The TAA's sub-pixel jitter of this frame in NDC (src/taa_pass.js): soldiers take it back out under TAA_FIGURE,
// so a figure that keeps no history does not crawl by half a pixel every frame.
export const figureJitter = { value: new THREE.Vector2() };

function setDefine(material) {
  if (enabled) material.defines.TABLET_FIGURE = 1;
  else delete material.defines.TABLET_FIGURE;
  if (enabled && msaa) material.defines.MSAA_FIGURE = 1;
  else delete material.defines.MSAA_FIGURE;
  if (taaTag) material.defines.TAA_FIGURE = 1;
  else delete material.defines.TAA_FIGURE;
  material.needsUpdate = true;
}

export function trackFigureMaterial(material) {
  atlasMaterials.add(material);
  if (enabled || taaTag) setDefine(material);
}

// Under the composer's TAA (src/taa_pass.js): soldiers tag their pixels (config_camera.js TAA.figureTag).
export function setFigureTaa(on) {
  if (on === taaTag) return;
  taaTag = on;
  for (const material of atlasMaterials) setDefine(material);
}

function setFigureAA(on, underMsaa) {
  if (on === enabled && underMsaa === msaa) return;
  enabled = on; msaa = underMsaa;
  for (const material of atlasMaterials) setDefine(material);
}

// What a quality preset does for distant soldiers. FXAA on the tablet: tag them and keep them out of FXAA.
// MSAA (the composer chain of 'high'): the resolve cannot be masked, so tag them, widen the pad beyond padFar
// and give the tagged pixels their own unsharp mask in the final pass (FIGURE_AA.msaaPad / msaaSharpen).
export function figureMode(name, q) {
  const msaa = !!q && !q.ultra && q.samples > 0;
  return {
    on: msaa || (name === 'tablet' && q?.aa === 'fxaa'),
    msaa,
    sharpen: msaa ? FIGURE_AA.msaaSharpen : 0,
  };
}

// Bloom adds to the HDR alpha. Bring the signed tag back into [0,1] while
// still in the output pass so even the tablet's 8-bit display target keeps it.
// FXAA scales only the subpixel shift, leaving all untagged samples untouched.
export function figurePost(output, fxaa) {
  const out = output.material, fx = fxaa.material;
  const originalOut = out.fragmentShader, originalFx = fx.fragmentShader;
  const read = /gl_FragColor = texture2D\([^;]+;/;
  const blend = /float finalBlend = max\([^;]+;/;
  const tagged = originalOut.replace(read, '$&\n gl_FragColor.a=clamp(1.+'+(2/FIGURE_AA.tag)+'*gl_FragColor.a,0.,1.);');
  const masked = originalFx.replace(blend, '$&\n finalBlend*=Sample(tex2D,uv).a;');
  return (on, underMsaa = false) => {
    setFigureAA(on, on && underMsaa);
    const next = on ? tagged : originalOut;
    if (out.fragmentShader === next) return;
    out.fragmentShader = next;
    fx.fragmentShader = on ? masked : originalFx;
    out.needsUpdate = fx.needsUpdate = true;
  };
}
