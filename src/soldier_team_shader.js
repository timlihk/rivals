// The soldier's own colour and light terms, in two looks chosen by one shared uniform (easySee below):
//   0, the default: the scene's own light, with an extra share of its indirect part (NATURAL_LOOK). The team wears
//      dyed cloth (arm and helmet bands, and from the middle distances the helmet cover, yoke and jacket), shaded
//      like the rest of him.
//   1, the "Easy to see enemies" setting: the visibility aids. A fill light the scene does not have, a pale torso
//      over dark legs at range, and beyond 18 m the bright team colour across the whole body.
import { FIGURE_AA as AA } from './config_render.js';
import { TAA } from './config_camera.js';
import { easySee, figureJitter, figureMsaaPad, figurePixelScale, trackFigureMaterial } from './soldier_aa.js';
import { CLOTH, HIT_REACT, NATURAL_LOOK as N, TEAMS } from './soldier_config.js';
import { flashDebug } from './soldier_flash_debug.js';
import { LOOK_LIGHT, LOOK_PAINT, LOOK_PARS, LOOK_VERTEX_HIDE, LOOK_VERTEX_PARS, LOOK_VERTEX_UV } from './soldier_look_shader.js';

const SHEEN = CLOTH.sheen.toFixed(3), BLUE_GREEN = TEAMS.blueGreen.toFixed(3);
const FILL = '0.62';
const { nearK: NEAR_K, markGrow: MARK_GROW, tape: TAPE_K, nightRim: RIM_NEAR } = TEAMS.near;

const F3 = (v) => v.toFixed(3);
const WEAVE = TEAMS.cloth;
const livery = TEAMS.distanceColour;
// Gain on that far team-colour fill, shared by every soldier program: 1 in play; the kill replay sets 0 for its
// frames (src/killcam_cast.js) so its zoomed close-ups show normal soldiers. A uniform: no extra program.
export const teamFadeGain = { value: 1 };
const inputs = 'varying vec4 vTeam, vKit, vPart; varying vec3 vLook; varying float vFigureRange, vTeamFade;';
const paint = `
  float rangeFade = smoothstep(9., 44., vFigureRange);
  float aidFade = rangeFade*uEasySee;
  // Close up the team marks are what real units wear: matte dyed tape and patches, nothing on the rest of the
  // kit. They take over the legibility look (wider, brighter, tinting the gear) along the first stretch of the
  // range ramp, so from about 21 m (rangeFade ${NEAR_K}) every term is the distance look unchanged.
  float nearK = smoothstep(0., ${NEAR_K}, rangeFade);
  float height = vKit.w * 2.;
  float boot = 1. - smoothstep(.23,.32,height);
  float jacket = (1.-vKit.x)*(1.-vKit.y)*(1.-vKit.z)*(1.-boot);
${LOOK_PAINT}  // The pale yoke canvas is a torso read: sleeves stay camouflage up close and catch the canvas back
  // only as the distance legibility ramp opens, keeping the 30 m pre-livery brightness unchanged.
  float sleeve = clamp(vPart.x + vPart.y, 0., 1.);
  float yoke = smoothstep(1.14,1.39,height)*jacket*(1.-sleeve*(1.-smoothstep(.08,.46,aidFade)));
  float teamOn = step(.001,dot(vTeam.rgb,vec3(1.)));
  float markAt = .5 - ${MARK_GROW}*nearK;
  float mark = smoothstep(markAt-max(.015,fwidth(vTeam.a)),markAt+max(.015,fwidth(vTeam.a)),vTeam.a);
  vec3 ink = diffuseColor.rgb;
  float value = dot(ink,vec3(.213,.715,.072));
  // Preserve seam shadows in the pale ripstop and use broad values that survive mip filtering.
  vec3 canvas = vec3(.40,.39,.32) * (.48 + 1.7*min(.6,value));
  float pad = clamp(yoke*nearK*uEasySee + vKit.y,0.,1.)*mix(smoothstep(.012,.10,value),1.,aidFade);
  // Up close the scanned camouflage keeps its own colour structure; the compact mid-grey value takes over
  // along the distance ramp so a far figure stays one readable shape.
  float fat = jacket*mix(.10,.98,smoothstep(0.,.62,aidFade));
  vec3 fatigues = mix(ink, vec3(.18,.225,.198)*(.14+1.65*value), fat);
  float washN = mod(floor(floor(vLook.y*255.+.5)*.5), 3.);
  fatigues *= washN < .5 ? vec3(${N.wash[0].map(F3).join(',')}) : washN < 1.5 ? vec3(${N.wash[1].map(F3).join(',')}) : vec3(${N.wash[2].map(F3).join(',')});
  diffuseColor.rgb = mix(fatigues,canvas,pad*(1.-kitHelmet.a*vKit.y)*mix(${F3(N.helmetCanvas)},mix(.72,.93,rangeFade),uEasySee));
  diffuseColor.rgb *= 1. - (.60+.24*aidFade)*vKit.x - .56*boot;
  float upper = smoothstep(.95,1.15,height); // the half of him that faces the sky
  diffuseColor.rgb *= mix(mix(${F3(N.albedo)},mix(${F3(N.far.legs)},${F3(N.albedo)},upper),rangeFade),1.,uEasySee);
  vec3 dye = vec3(.035,.043,.045) + vTeam.rgb*vec3(.70,1.04,.85);
  dye.g += ${BLUE_GREEN}*max(0.,vTeam.b-vTeam.r);
  // Dyed nylon seen close: a little of its own grey in the colour, and its brightness following the folds and
  // the print of the cloth under it more steeply than paint would (paint was one flat saturated value). From
  // nearK on the distance look takes over unchanged.
  vec3 clothDye = mix(dye, vec3(dot(dye, vec3(.213,.715,.072))), ${F3(WEAVE.grey)});
  vec3 tape = clothDye*${TAPE_K}*min(1.1, ${F3(WEAVE.shade[0])}+${F3(WEAVE.shade[1])}*value);
  float helmetBand = (1.-smoothstep(.014,.028,abs(height-1.765)))*nearK;
  mark = max(mark, teamOn*vKit.y*helmetBand);
  float strap = vKit.x*smoothstep(1.20,1.28,height)*(1.-smoothstep(1.43,1.50,height));
  float aided = (yoke + vKit.y*.84 + strap*.80)*(.22+.78*rangeFade)*nearK;
  // without the aids: dyed cloth only, so the team reads by hue under whatever light falls on it
  // without the aids the dyed cloth is the shoulders and the helmet cover, not the whole jacket
  float dyed = yoke*smoothstep(${F3(N.team.yokeFrom)},${F3(N.team.yokeTo)},height)*${F3(N.team.yoke)} + vKit.y*${F3(N.team.helmet)}
    + jacket*(1.-yoke)*mix(${F3(N.team.legs)},${F3(N.team.body)},smoothstep(.94,1.02,height));
  float worn = dyed*smoothstep(${F3(N.team.from)},${F3(N.team.to)},rangeFade)*KIT_DYE[lookKind];
  float recognition = min(1.,mark + teamOn*mix(worn,aided,uEasySee));
  vec3 farDye = dye*mix(${F3(N.team.dye)}*(.7+.9*value),.60+1.90*value,uEasySee);
  diffuseColor.rgb = mix(diffuseColor.rgb,mix(tape,farDye,nearK),recognition);
`;
const lighting = `
  vec3 n = normalize(nonPerturbedNormal), eye = normalize(vViewPosition);
  float graze = 1.-clamp(dot(n,eye),0.,1.);
  float up = dot(n,viewMatrix[1].xyz);
  #if NUM_DIR_LIGHTS > 0
    if (uEasySee > 0.) {
    vec3 sun = directionalLights[0].direction, key = directionalLights[0].color;
    float facing = dot(n,sun);
    float daylight = clamp(dot(key,vec3(.213,.715,.072))*.46,0.,1.);
    float openSky = mix(.28,1.,clamp(aoMix,0.,1.));
    vec3 bounce = vec3(.65,.51,.37) * (.72-.32*up) * (1.-smoothstep(-.3,.8,facing));
    vec3 sky = vec3(.30,.39,.48)*(.65+.35*up);
    float backlight = smoothstep(.12,.82,-dot(eye,sun));
    outgoingLight += diffuseColor.rgb*(sky+bounce)*daylight*openSky*(1.-.85*backlight*rangeFade)*${FILL};
    // At distance keep a dark core against the bright horizon. Only lit fabric catches the key.
    // Compact the finely mottled torso/trousers into one readable value. Preserve the
    // helmet, yoke and identification cloth as the larger light shapes.
    float trim = clamp(yoke + vKit.y + mark,0.,1.);
    outgoingLight *= mix(1.,mix(.14,1.08,trim),rangeFade);
    outgoingLight += mix(canvas,dye,recognition)*trim*rangeFade*daylight*openSky*(.52+.48*(1.-backlight))*.43;
    outgoingLight *= 1.-.48*backlight*rangeFade;
    float wrap = smoothstep(-.42,.76,facing);
    vec3 edge = key*(.13*wrap) + vec3(.13,.18,.23)*(.5+.5*up)*daylight;
    outgoingLight += dye*recognition*rangeFade*.58*openSky;
    outgoingLight += edge*graze*graze*(.75-.23*rangeFade)*openSky;
    }
    // The same terms at every range: cloth nap returns the light actually arriving from the map
    // at grazing angles, and skin picks up a little warm scattered fill.
    // Both ease off on the rangeFade ramp (none inside 9 m).
    vec3 clothLight = reflectedLight.indirectDiffuse + reflectedLight.directDiffuse;
    outgoingLight += clothLight*(.19*jacket+.09*vKit.x)*graze*graze*${SHEEN}*(1.-rangeFade);
    outgoingLight += reflectedLight.indirectDiffuse*vec3(.22,.15,.10)*vKit.z*(1.-rangeFade);
    #ifdef SOLDIER_HQ
      // Skin: warm scatter of the (shadowed) key, a little extra red bounce in the shade, and a soft
      // specular glance from the oilier skin, lips and eyes whose roughness the atlas now varies.
      float skin = skinMask;
      outgoingLight += reflectedLight.directDiffuse*vec3(.95,.62,.50)*(skin*.20);
      outgoingLight += reflectedLight.indirectDiffuse*vec3(.42,.30,.22)*(skin*.14);
    #endif
  #endif
  // The probes under-light an upright figure in shade. More of the light that is already there (its colour,
  // direction and occlusion kept), so a face and a team band stay readable and nothing glows in the dark.
  // With distance it moves to his upper half: one even brightness can match the haze or the wall behind him and
  // hide him whole, a lighter chest over dark legs cannot. Dyed cloth keeps the near share, for its hue.
${LOOK_LIGHT}  float lift = mix(${F3(N.ambient)}, mix(${F3(N.far.ambient)}*upper,${F3(N.ambient)},recognition), rangeFade);
  outgoingLight += reflectedLight.indirectDiffuse*(lift*(1.-uEasySee));
  outgoingLight += diffuseColor.rgb*uHitFlash + vTeam.rgb*mark*.12*nearK*uEasySee;
  if (vTeamFade > 0.) {
    float lit = dot(outgoingLight, vec3(.213,.715,.072));
    vec3 teamLight = vTeam.rgb * (${livery.fill} + lit + ${livery.rim} * graze * graze);
    outgoingLight = mix(outgoingLight, teamLight, vTeamFade);
  }
`;

export function teamShader(shader) {
  shader.uniforms.uHitFlash = { value: 0 };
  shader.uniforms.uFigurePixelScale = figurePixelScale;
  shader.uniforms.uFigureMsaaPad = figureMsaaPad;
  shader.uniforms.uFigureJitter = figureJitter;
  shader.uniforms.uTeamFadeGain = teamFadeGain;
  shader.uniforms.uEasySee = easySee;
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uFigurePixelScale, uFigureMsaaPad, uTeamFadeGain, uEasySee; uniform vec2 uFigureJitter;\nattribute vec4 team, kit, part;\nattribute vec4 look;\n'+LOOK_VERTEX_PARS+'\n'+inputs)
    .replace('#include <uv_vertex>', '#include <uv_vertex>\n'+LOOK_VERTEX_UV)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTeam=team; vKit=kit; vPart=part; vLook=look.xyz;')
    // Keep detailed relief when a scope magnifies a distant rig. Normalize to the match FOV (80°).
    .replace('#include <project_vertex>', `#include <project_vertex>
      vFigureRange=-mvPosition.z*1.192/projectionMatrix[1][1];
      #ifdef TABLET_FIGURE
        // Subpixel coverage along the skinned surface normal. Leave depth, the shadow mesh and all hit volumes at their physical positions.
        vec2 pad = normalize(transformedNormal).xy * vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
        #ifdef MSAA_FIGURE
          pad *= mix(1., uFigureMsaaPad, smoothstep(${AA.near}., ${AA.msaaPadFar}., vFigureRange));
        #endif
        gl_Position.xy += uEasySee*uFigurePixelScale*pad*min(${AA.maxPad},${AA.padPerMetre}*vFigureRange)*smoothstep(${AA.near}.,${AA.padFar}.,vFigureRange);
      #endif
      #ifdef TAA_FIGURE
        gl_Position.xy -= uFigureJitter * gl_Position.w; // unjittered: the resolve keeps no history for soldiers
      #endif
      ${LOOK_VERTEX_HIDE}
      vTeamFade=uTeamFadeGain * uEasySee * step(.001, dot(team.rgb, vec3(1.))) * smoothstep(${livery.from}., ${livery.to}., length(mvPosition.xyz));`);
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>',
    '#include <common>\n'+inputs+'\nuniform float uHitFlash, uEasySee;\n'+LOOK_PARS)
    .replace('#include <color_fragment>', '#include <color_fragment>\n'+paint)
    // The night rim and flat night light (src/weather_surface.js) keep a dark figure findable; up close the rim
    // read as a glowing outline, and without the aids he gets only a share of the flat light (N.night).
    .replace('wxK.z * (wxRimCol', `wxK.z * mix(${RIM_NEAR}, 1., nearK*uEasySee) * (mix(${F3(N.night.rim)}, 1., uEasySee) * wxRimCol`)
    .replace('diffuseColor.rgb * wxSolAmb', `mix(mix(${F3(N.night.near)}, ${F3(N.night.far)}, rangeFade), 1., uEasySee) * diffuseColor.rgb * wxSolAmb`)
    .replace('#include <opaque_fragment>', lighting+'\n#include <opaque_fragment>')
    .replace('#include <dithering_fragment>', `#include <dithering_fragment>
      #ifdef TABLET_FIGURE
        gl_FragColor.a -= uEasySee*${AA.tag}.*smoothstep(${AA.near}.,${AA.maskFar}.,vFigureRange);
      #endif
      #ifdef TAA_FIGURE
        gl_FragColor.a = min(gl_FragColor.a, ${TAA.figureTag.toFixed(3)});
      #endif`)
    .replace('#include <fog_fragment>', `#include <fog_fragment>
      #ifdef USE_FOG
        gl_FragColor.rgb += vTeam.rgb * (vTeamFade * fogFactor * ${livery.fogKeep});
      #endif`);
}
// A copy of the soldier material that is lit up for a hit flash (swapped in for HIT_REACT.flashTime s).
// It compiles to the same program; only the flash uniform differs, so its defines must be the base's at every
// compile. They are the base's own object, read through an accessor that ignores writes: the detail tier
// (SOLDIER_HQ, soldier_asset.js) and the figure AA defines (soldier_aa.js) change on the base after the copy
// exists, and MeshStandardMaterial.copy resets defines to STANDARD alone. A copy that held its own defines
// compiled a program of its own in play, even with a resync at every hit (soldier_atlas programs
// with only STANDARD, 183-283 ms frames). A flash copy passed back as the base stands for its own base.
// The copy's version is bumped when the base's defines changed since the last call, so the program is re-picked.
const flashMats = new WeakMap(), flashBase = new WeakMap(), flashKey = new WeakMap();
const definesKey = (d) => Object.keys(d || {}).sort().map((k) => k + '=' + d[k]).join(',');
// The shader hooks of a flash copy of mat: mat's own, plus the flash uniform (src/soldier_flash_warm.js uses them too).
export function flashHooks(mat, f) {
  const hook = mat.onBeforeCompile;
  f.onBeforeCompile = (shader, r) => { hook(shader, r); shader.uniforms.uHitFlash = { value: HIT_REACT.flash }; };
  f.customProgramCacheKey = mat.customProgramCacheKey;
  return f;
}
function makeFlash(mat) {
  const f = flashHooks(mat, mat.clone());
  flashDebug?.note(f, mat);
  Object.defineProperty(f, 'defines', { get: () => mat.defines, set: () => {}, configurable: true });
  trackFigureMaterial(f);
  flashMats.set(mat, f);
  flashBase.set(f, mat);
  flashKey.set(f, definesKey(mat.defines));
  return f;
}
export function flashMaterial(mat) {
  mat = flashBase.get(mat) || mat;
  const f = flashMats.get(mat) || makeFlash(mat);
  const key = definesKey(mat.defines);
  if (flashKey.get(f) !== key) { flashKey.set(f, key); f.needsUpdate = true; }
  return f;
}

// The material a body goes back to: a flash copy saved mid-flash (src/match_prep.js) or picked up as the body's
// material (src/soldier.js) stands for its base. Left in place, a copy is drawn as the body's own material and its
// defines are only resynced at the next hit; after a detail-tier change it compiled a program of its own in play
// (a soldier_atlas program without SOLDIER_HQ, 200 ms frame, hkcentral at auto).
export function baseMaterial(mat) {
  return flashBase.get(mat) || mat;
}
