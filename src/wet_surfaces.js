// Weather on every surface that is not the ground: up-facing faces fully wet, walls streaked where the rain
// runs, a splashed damp band along the lowest half metre, darker and more saturated colour and a lower
// roughness where wet, fine beads that fade with distance. Dry under cover (the weather's cover map in rain;
// a map may pass its own `open` expression for its standing dampness in clear weather).
// Hooked after the shared weather body (src/weather_surface.js), so it sees the final colour, roughness and
// the cover result. Needs the noise of src/surface_weathering.js (pn, ph) in the shader.
// To turn it on for another map's material: wetSurfaceHook(shader, { open: '1.' }) inside its compile hook,
// and set wetSurfaceU.wetSurface (x standing dampness 0..1 in clear weather, y beads 0 / 1).
import * as THREE from 'three';

export const WET_SURF = Object.freeze({ splash: [.18, .52], rough: .15, beadCell: 105, beadFar: 7.5 });
export const wetSurfaceU = { wetSurface: { value: new THREE.Vector2(0, 0) } };
const f = (n) => n.toFixed(3);
const body = (open, height = 'vWPosAO.y', gate = '') => `
{
  float pw=max(wetSurface.x,wxWet);
  if(${gate ? gate + '&&' : ''}pw>.01){
    pw*=wxWet>.001 ? wxOpenV : (${open});
    float up=clamp(wxWN.y,0.,1.), wall=1.-abs(wxWN.y), h=${height};
    vec2 ws=vec2(vWPosAO.x+vWPosAO.z,h);
    float lane=pn(vec2(ws.x*6.5,h*.45+2.)), thin=pn(vec2(ws.x*27.,h*1.3));
    float streak=wall*smoothstep(.46,.72,lane+.25*(thin-.5));
    float splash=wall*(1.-smoothstep(${f(WET_SURF.splash[0])},${f(WET_SURF.splash[1])},h-.14*(lane-.5)))*step(-.4,h);
    float flat_=smoothstep(.45,.9,up), film=pw*max(flat_,max(splash*.9,streak*(.30+.6*wxWet)));
    float bead=0., bd=dot(vViewPosition,vViewPosition);
    if(wetSurface.y>.5&&bd<${f(WET_SURF.beadFar * WET_SURF.beadFar)}){
      vec2 bp=(wall>.5?ws:vWPosAO.xz)*${f(WET_SURF.beadCell)}, bi=floor(bp);
      float bh=ph(bi), br=.16+.26*ph(bi+9.);
      bead=step(.52,bh)*(1.-smoothstep(br*.5,br,length(fract(bp)-.3-.4*vec2(bh,fract(bh*31.7)))))*pw*(1.-.7*film)*(1.-smoothstep(${f(WET_SURF.beadFar * WET_SURF.beadFar * .4)},${f(WET_SURF.beadFar * WET_SURF.beadFar)},bd));
    }
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*(.56+.42*diffuseColor.rgb),film*(1.-.6*metalnessFactor));
    roughnessFactor=mix(roughnessFactor,mix(.30,${f(WET_SURF.rough)},max(flat_,wxWet*.6)),film*.86);
    roughnessFactor=mix(roughnessFactor,.07,bead);
    diffuseColor.rgb*=1.+.35*bead;
  }
}
#include <lights_physical_fragment>`;
export function wetSurfaceHook(s, { open = '1.', height = 'vWPosAO.y', gate = '' } = {}) {
  if (!s.fragmentShader.includes('wxOpenV')) return; // a material without the shared weather body
  Object.assign(s.uniforms, wetSurfaceU);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 wetSurface;')
    .replace('#include <lights_physical_fragment>', body(open, height, gate));
}
