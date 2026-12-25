// Nam Wai scanned surfaces: the GLSL the map's bodies carry for them and the hook that binds a scan to a material.
// A snippet sits in its body between #ifdef PK_REAL_<key> and #endif (src/namwai_surface.js, src/namwai_pack.js),
// so a material that did not bind the scan (every other map's, and the far scenery's) compiles exactly what it
// compiled before; a bound one draws the procedural look until the scan's fade (pk<key>_on) starts.
// The hook adds the scan library (src/peak_real_glsl.js), the shared scan uniforms (src/peak_real_state.js), the
// screen gradients of the body's coordinates and the scans' relief after the body's own. The program cache key
// changes with it ('-real'), so a hooked program is never shared with an unhooked one.
import { withAO } from './materials.js';
import { realDecl, realSample } from './peak_real_glsl.js';
import { bindSurfaces } from './peak_real_state.js';
import { NW_SURFACES, NW_REAL_KINDS } from './namwai_real_config.js';

const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(+v.toFixed(5)));

export const nwRealKeys = (kind) => (Object.hasOwn(NW_REAL_KINDS, kind) ? NW_REAL_KINDS[kind] : []);

// Shared by every hooked program: per bound key its detail and roughness shares, the relief accumulator (world
// space) and the frame a wall's coordinates run in.
// lite (the tablet): the scan's albedo only, one fetch a surface where the full sampler takes three; the body keeps
// its own relief and roughness there (measured at the first spawn, tablet: 12.6 -> 14.0 ms with all three maps).
export function nwRealCommon(keys, lite = false) {
  return keys.map((k) => `const float pk${k}A=${f(NW_SURFACES[k].detail)}, pk${k}Rk=${lite ? '0.0' : f(NW_SURFACES[k].rk)};
${lite ? `pkRS nrLite${k}(vec2 uv,vec2 gx,vec2 gy){ pkRS r; r.col=pk${k}Col(textureGrad(pk${k}_c,uv,gx,gy).rgb); r.nrm=vec3(0.,0.,1.); r.ao=1.; r.rough=1.; r.h=.5; return r; }
#define NR_AT_${k} nrLite${k}` : `#define NR_AT_${k} pk${k}At`}
`).join('') + `
vec3 nrRN=vec3(0.);
void nrNrm(vec2 xy,vec3 n,float k){ vec3 T,B; if(abs(n.y)>.7){T=vec3(1.,0.,0.);B=vec3(0.,0.,1.);} else {T=normalize(vec3(n.z,0.,-n.x)+vec3(1e-5,0.,0.));B=vec3(0.,1.,0.);} nrRN+=(T*xy.x+B*xy.y)*k; }
vec3 nrLay(vec3 c,vec3 r,float a,float k){ return c*mix(vec3(1.),mix(vec3(1.),r,a),k); }
`;
}
const PRE_END = 'vec2 nwStPert=V2(0.);';
const GRAD = 'vec2 nrGx=dFdx(nwSt),nrGy=dFdy(nwSt),nrPx=dFdx(nwPos.xz),nrPy=dFdy(nwPos.xz);';
const NORMAL = '{vec3 nrRv=(viewMatrix*vec4(nrRN,0.)).xyz; normal=normalize(normal+nrRv*(1.-nwFilm));}\n';

// Painted render of the house walls (the wall variant only: steel, plastic and glass ride in the same batch). The
// scan's grime and moss take hold with the house's age and in patches a few metres across (laid evenly at full
// strength every wall of the village wore the same mottle); a newly painted house shows little more than its
// trowel marks. One fetch a map (the patches hide the repeat; hex tiling cost three), each house starting
// somewhere else in the scan.
export const NW_RENDER = `
#ifdef PK_REAL_nwrender
{float k=pknwrender_on*step(nwVar,.5)*ss(.7,.4,abs(nwN.y)); if(k>0.){ float T=pknwrenderT; pkRS r=NR_AT_nwrender(nwSt*T+nwQ.w*17.,nrGx*T,nrGy*T);
  float nrPatch=mix(.3,1.,ss(.38,.66,pf(nwSt*.21+nwQ.w*5.)))*mix(.45,1.,nwAge);
  dC.rgb=nrLay(dC.rgb,r.col,pknwrenderA*nrPatch,k); nrNrm(r.nrm.xy,nwN,k*nwNear);
  nwRough=mix(nwRough,mix(nwRough,r.rough,pknwrenderRk),k);}}
#endif
`;
// Cast concrete: garden walls, kerbs, copings, the stream's channel. On the face's own plane.
export const NW_CONC = `
#ifdef PK_REAL_nwconc
{float k=pknwconc_on; if(k>0.){ float T=pknwconcT;
  // a long wall showed the scan's 3 m repeat: the scan is drawn along a slow wander (up to 0.4 m) and its
  // strength comes and goes over a few metres, so the same stain never lines up twice
  vec2 nrW=vec2(pn(nwSt*.23+3.),pn(nwSt*.19+11.))-.5; float nrK=mix(.5,1.,pn(nwSt*.31+nwP.w*5.));
  pkRS r=NR_AT_nwconc((nwSt+nrW*.8)*T+nwP.w*9.,nrGx*T,nrGy*T);
  base=nrLay(base,r.col,pknwconcA*nrK,k); nrNrm(r.nrm.xy,nwN,k*nwNear);
  nwRough=mix(nwRough,mix(nwRough,r.rough,pknwconcRk),k);}}
#endif
`;
// The footpaths: the same concrete laid flat.
export const NW_LANE = `
#ifdef PK_REAL_nwconc
{float k=pknwconc_on; if(k>0.){ float T=pknwconcT; pkRS r=NR_AT_nwconc(q*T,nrPx*T,nrPy*T);
  base=nrLay(base,r.col,pknwconcA,k); nrNrm(r.nrm.xy,vec3(0.,1.,0.),k*nwNear);}}
#endif
`;
// Turf: the scanned grass and fallen leaves take the place of the two-noise "blade" pattern (which read as a
// carpet); the turf keeps its own mean colour, worn patches and edges. turfN carries the relief to where the
// body knows how much of the pixel is grass.
export const NW_TURF = `
#ifdef PK_REAL_nwgrass
{float k=pknwgrass_on; if(k>0.){ float T=pknwgrassT; pkRS r=NR_AT_nwgrass(q*T,nrPx*T,nrPy*T);
  turf=mix(turf,nrLay(turf/(.55+1.5*blade)*.92,r.col,pknwgrassA,1.),k); nrTurf=r.nrm.xy*k;}}
#endif
`;
export const NW_TURF_END = `
#ifdef PK_REAL_nwgrass
nrRN+=vec3(nrTurf.x,0.,nrTurf.y)*grass*nwNear;
#endif
`;

// The fragment-shader text of the hook (exported for the tests).
export function nwRealPatch(fs, keys, lite = false) {
  const head = keys.map((k) => '#define PK_REAL_' + k + '\n').join('') + realDecl(keys) + keys.map(realSample).join('') + nwRealCommon(keys, lite);
  if (!fs.includes(PRE_END) || !fs.includes('#include <emissivemap_fragment>')) throw new Error('namwai_real: the surface library changed shape');
  return fs.replace('#include <common>', '#include <common>\n' + head)
    .replace(PRE_END, PRE_END + '\n' + GRAD + 'vec2 nrTurf=vec2(0.);')
    .replace('#include <emissivemap_fragment>', NORMAL + '#include <emissivemap_fragment>');
}

// mat: a Nam Wai surface material (src/namwai_mats.js nwMat); kind: its body.
export function nwReal(mat, kind) {
  const keys = nwRealKeys(kind);
  if (!keys.length || mat.userData.nwReal) return mat;
  mat.userData.nwReal = keys;
  const lite = globalThis.__game?.qualityLevel === 'tablet';
  withAO(mat, mat.userData.aoKey + (lite ? '-real-lite' : '-real'), (s) => {
    bindSurfaces(s, keys);
    s.fragmentShader = nwRealPatch(s.fragmentShader, keys, lite);
  });
  return mat;
}
