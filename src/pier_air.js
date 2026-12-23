// Forward scattering in the last few metres of rain haze. Integrate only the part of the camera
// ray illuminated by the real sun shadow map. The ultra path already owns volumetric shafts.
// So an ultra program (#define UX, src/gi_shader.js) compiles the march without the shadow map's sampler: every
// map's ultra tier marches no steps (Pier, Central, Nam Wai, School, Peak, Ocean Park: their tier tables), and a
// world material on Central's road has no texture unit to spare (test/shader_units.test.mjs).
import * as THREE from 'three';
import { pierEffects } from './config_pier.js';
import { PRESETS } from './weather_presets.js';
import { updateLamps } from './pier_light.js';
import { applyPierTier } from './pier_tiers.js';
import { wetU } from './wet_ground.js';
import { wetSurfaceU } from './wet_surfaces.js';

// Pier's own CLEAR: no rain falls (the menu says Clear); the deck's damp look is the map's daylight, not the weather
export const pierClear={...PRESETS.clear, audio:{rain:0,wind:.18}};
export const airU={pierMist:{value:0},pierSteps:{value:0},pierDepth:{value:null},pierToShadow:{value:new THREE.Matrix4()},pierSun:{value:new THREE.Vector3()},pierShaft:{value:0},pierDust:{value:0}};
export function updateDaylightAir(game) {
  const s=game.lighting.sun, shadow=s.shadow;
  // A map's daylight may carry its own tablet budget (Old Town pays for its lamp and wear terms with shorter shafts).
  const effects=pierEffects(game.qualityLevel), steps=(game.qualityLevel==='tablet' && game.lighting.daylight.tabletMist) || effects.mistSteps;
  if(game.lighting.harbour) { updateLamps(effects,game.lighting.daylight,game.lighting.sunDir); applyPierTier(game.world,game.qualityLevel); wetU.wetFx.value.set(effects.wetTaps||1,effects.ripples||0); wetSurfaceU.wetSurface.value.set(game.lighting.daylight.damp||0,effects.ripples||0); }
  airU.pierSteps.value=steps;
  // the air pass of the post chain (src/air_volume.js) carries the air where it runs: this march stands down, mirrors included
  airU.pierMist.value=shadow.map && steps && !game.post?.air?.active ? game.weather.p.sun * game.lighting.daylight.mist : 0;
  airU.pierDepth.value=shadow.map?.texture || null;
  airU.pierToShadow.value.copy(shadow.matrix);
  airU.pierSun.value.copy(game.lighting.sunDir);
  airU.pierShaft.value=game.lighting.daylight.shaft || 0; // Pier: the shadowed march of pierShafts below
  airU.pierDust.value=game.weather.shelter || 0; // more dust in the air under a roof (the weather's own cover estimate at the eye)
}
export const scattering=`
uniform float pierMist,pierSteps,pierShaft,pierDust; uniform mat4 pierToShadow; uniform vec3 pierSun;
#ifdef UX
#define pierSunDepth(q) 1.
#else
uniform sampler2D pierDepth;
#define pierSunDepth(q) unpackRGBAToDepth(texture2D(pierDepth,q))
#endif
vec3 pierShafts(vec3 dir,float dist);
vec3 saltAir(vec3 dir,float dist) {
  if(pierShaft>0.) return pierShafts(dir,dist);
  float mu=max(0.,dot(dir,pierSun)), phase=pow(mu,7.)+pierShaft*mu*mu;
  if(pierMist<.015 || phase<.006) return vec3(0.);
  float L=min(dist,45.);
  L=min(L,mix(L,37.8,min(pierShaft*5.,1.))); // Pier gathers over a shorter reach, so a far figure is not veiled twice
  // (Central rewrites the line above by text: src/hk_materials.js; keep it as it is)
  vec3 uv=(pierToShadow*vec4(cameraPosition,1.)).xyz;
  vec3 stride=(pierToShadow*vec4(dir*L/pierSteps,0.)).xyz;
  float jitter=fract(dot(gl_FragCoord.xy,vec2(.75488,.56984)));
  float air=0.;
  for(int i=0;i<8;i++){
    if(float(i)>=pierSteps)break;
    float u=float(i)+jitter;
    vec3 p=uv+stride*u;
    float vis=step(p.z-.0003,pierSunDepth(clamp(p.xy,0.,1.)));
    air+=vis*exp(-max(0.,cameraPosition.y+dir.y*L*u/pierSteps-1.)*.105);
  }
  // Shafts: the far stack walls and crane booms cut the low sun into beams that fan out from its bearing.
  // They are fixed in direction space (the sun is at infinity), so a periodic field round the solar axis draws them.
  vec3 ax=normalize(cross(pierSun,vec3(0.,1.,0.))), ay=cross(ax,pierSun);
  float phi=atan(dot(dir,ay),dot(dir,ax));
  float beams=.5+.27*sin(5.*phi+1.3)+.19*sin(11.*phi+4.1)+.10*sin(23.*phi+.7);
  float on=min(pierShaft*4.,1.);
  air=mix(air,pierSteps*smoothstep(.22,.80,air/pierSteps),on)*mix(1.,.50+1.25*smoothstep(.34,.80,beams),on);
  return vec3(.51,.34,.21)*phase*(1.-exp(-L*.016))*air*(pierMist/pierSteps);
}
// (defined after saltAir: Central rewrites the first function of this text, src/hk_materials.js)
// Sun shafts (a map with daylight.shaft): the same shadow-map march, with the samples drawn toward the eye
// (quadratic spacing), dust thinning with height and thicker under a roof, and a phase with a wide lobe so
// beams read across the sun as well as into it. No pattern is painted: a beam is where the map says light is.
vec3 pierShafts(vec3 dir,float dist) {
  if(pierMist<.015) return vec3(0.);
  float fw=max(0.,dot(dir,pierSun));
  float phase=.34*fw*fw+.80*pow(fw,9.);
  if(phase<.006) return vec3(0.); // nothing is marched for the half of the view that looks away from the sun
  float L=min(dist,58.);
  vec3 uv=(pierToShadow*vec4(cameraPosition,1.)).xyz, span=(pierToShadow*vec4(dir*L,0.)).xyz;
  float jitter=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  // near surfaces dither the sample depth; far ones and the sky share fixed depths, so their beams have clean edges, not grain
  float air=0., amp=.9*(1.-smoothstep(22.,50.,dist));
  for(int i=0;i<8;i++){
    if(float(i)>=pierSteps)break;
    float u=(float(i)+.5+amp*(jitter-.5))/pierSteps, t=u*u;
    vec3 p=uv+span*t;
    float vis=step(p.z-.0003,pierSunDepth(clamp(p.xy,0.,1.)));
    float h=cameraPosition.y+dir.y*L*t;
    float dust=exp(-max(0.,h-.8)*.17)*(1.+.45*pierDust*exp(-t*L*.2));
    air+=vis*dust*u*exp(-t*L*.021);
  }
  return vec3(.60,.40,.23)*pierShaft*phase*air*(2.*L/pierSteps)*.0056*pierMist;
}`;

// Apply the same shadow integral to receiver fragments and the visible dome.
export function scatterSurface(s) {
  Object.assign(s.uniforms, airU);
  s.fragmentShader=s.fragmentShader.replace('#include <packing>','#include <packing>\n'+scattering)
      .replace('#include <fog_fragment>', '#include <fog_fragment>\ngl_FragColor.rgb+=saltAir(normalize(vWPosAO-cameraPosition),length(vViewPosition));');
}
