// Hillside School scanned-surface GLSL: the shared part every hooked School program gets (src/school_real.js)
// and the per-body snippets src/school_surface.js lays into its bodies. A snippet runs only where its body's
// material bound that scan (#ifdef PK_REAL_<key>) and only once the scan's fade (pk<key>_on) has started, so
// until a pack arrives (and always under ?real=0, on low, in the single-file build) the School draws exactly
// what it drew before.
//
// A scan is a detail ratio (src/school_real_config.js): pk<key>Col of src/peak_real_glsl.js with mean [1, 1, 1]
// returns the scan's albedo over its own mean; `detail` of it multiplies the procedural colour. Its normal is
// handed to scRN in world space and added after the library's micro relief (SC_REAL_NORMAL); its roughness
// takes `rk` of the procedural one's place.
import { SC_SURFACES, SC_TILE_GRID } from './school_real_config.js';

const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(+v.toFixed(5)));

// Per bound key: its detail and roughness shares. With the library's declarations (realDecl / realSample).
export function scRealCommon(keys) {
  return keys.map((k) => `const float pk${k}A=${f(SC_SURFACES[k].detail)}, pk${k}Rk=${f(SC_SURFACES[k].rk)};\n#define SC_ON_${k} pk${k}_on\n`).join('') + `
vec3 scRN=vec3(0.);
// the frame nwSt runs in: along the wall and up it on walls, x and z on level faces
void scTB(vec3 n,out vec3 T,out vec3 B){ if(abs(n.y)>.7){T=vec3(1.,0.,0.);B=vec3(0.,0.,1.);} else {T=normalize(vec3(n.z,0.,-n.x)+vec3(1e-5,0.,0.));B=vec3(0.,1.,0.);} }
void scNrm(vec2 xy,vec3 n,float k){ vec3 T,B; scTB(n,T,B); scRN+=(T*xy.x+B*xy.y)*k; }
// the colour ratio laid over c: detail a of the scan, faded in by k
vec3 scLay(vec3 c,vec3 r,float a,float k){ return c*mix(vec3(1.),mix(vec3(1.),r,a),k); }
const float scCells=${f(SC_TILE_GRID.cells)}, scInset=${f(SC_TILE_GRID.inset)};
`;
}

// Screen gradients of the body's coordinates, taken right after the library's preamble (uniform control flow).
export const SC_REAL_GRAD = 'vec2 scGx=dFdx(nwSt),scGy=dFdy(nwSt),scPx=dFdx(nwPos.xz),scPy=dFdy(nwPos.xz);';
// The scans' relief, after the library's own (none where water stands).
export const SC_REAL_NORMAL = '{vec3 scRv=(viewMatrix*vec4(scRN,0.)).xyz; normal=normalize(normal+scRv*(1.-nwFilm));}\n';

// Fallbacks for a body whose material did not bind a scan (a fade of 0 compiles every use away).
const OFF = (keys) => '\n' + keys.map((k) => `#ifndef SC_ON_${k}\n#define SC_ON_${k} 0.\n#endif\n`).join('');

// scroom: painted plaster walls of every room. Hex-tiled (one scan over every wall would repeat at 1.5 m); its roller
// texture is full near the eye and a third of that from 14 m on, so a far wall is not a flat fill.
export const SC_ROOM = `
#ifdef PK_REAL_scpaint
{float k=pkscpaint_on*(1.-.7*smoothstep(5.,14.,length(nwPos-cameraPosition))); if(k>0.){ float T=pkscpaintT; pkRS r=pkscpaintHex(nwSt*T,scGx*T,scGy*T);
  diffuseColor.rgb=scLay(diffuseColor.rgb,r.col,pkscpaintA,k);
  nwRough=mix(nwRough,mix(nwRough,r.rough,pkscpaintRk),k); scNrm(r.nrm.xy,nwN,k*nwNear);}}
#endif
`;
// The share of the plaster body's own fine grain kept once the scan is in (the scan's grain takes its place).
export const SC_ROOM_GRAIN = OFF(['scpaint']) + 'float scGrainK=1.-.4*SC_ON_scpaint;\n';

// scprop kind 2: the terrazzo tile floors (corridors, classrooms, labs, art rooms): the scan is 8 x 8 tiles of
// 0.25 m, laid on the world grid the body's own joints follow (not hex-tiled: that would cut its joints up).
export const SC_VINYL = `
#ifdef PK_REAL_sclino
{float k=pksclino_on; if(k>0.){ float T=pksclinoT; pkRS r=pksclinoAt(nwPos.xz*T,scPx*T,scPy*T);
  base=scLay(base,r.col,pksclinoA,k); scNrm(r.nrm.xy,vec3(0.,1.,0.),k*nwNear); nwRough=mix(roughness,mix(roughness,r.rough,pksclinoRk),k);}}
#else
nwRough=roughness;
#endif
`;
// scprop kind 1: timber (desks, tables, shelves, benches): the veneer's grain (along its v) laid along the piece.
export const SC_TIMBER = `
#ifdef PK_REAL_scoak
{float k=pkscoak_on; if(k>0.){ float T=pkscoakT; vec2 gx=(up>.5?scPx:scGx).yx*T,gy=(up>.5?scPy:scGy).yx*T;
  pkRS r=pkscoakAt(gq.yx*T+vec2(nwP.w*3.7,nwP.w*1.3),gx,gy);
  base=scLay(base,r.col,pkscoakA,k); scNrm(r.nrm.yx,up>.5?vec3(0.,1.,0.):nwN,k*nwNear); nwRough=mix(nwRough,mix(nwRough,r.rough,pkscoakRk),k);}}
#endif
`;
// The share of the procedural grain (ring, fibre) kept once the veneer is in, at the same mean.
export const SC_TIMBER_GRAIN = OFF(['scoak', 'sclino']) + 'float scWoodK=1.-SC_ON_scoak, scFleckK=1.-.8*SC_ON_sclino, scSeamK=1.-.7*SC_ON_sclino;\n';

// scfloor: sprung boards (sports hall, library): each board takes its own stretch of the veneer, grain along it.
export const SC_BOARDS = `
#ifdef PK_REAL_scoak
{float k=pkscoak_on; if(k>0.){ float T=pkscoakT; vec2 lp=vec2(fract(bq.y)*.09,fract(bq.x)*1.8);
  pkRS r=pkscoakAt(lp*T+pkHash2(bi+nwP.w)*vec2(5.1,3.3),scPx.yx*T,scPy.yx*T);
  diffuseColor.rgb=scLay(diffuseColor.rgb,r.col,pkscoakA,k*(1.-bj)); scRN+=vec3(r.nrm.y,0.,r.nrm.x)*k*nwNear;
  nwRough=mix(nwRough,mix(nwRough,r.rough,pkscoakRk),k);}}
#endif
`;
export const SC_BOARDS_GRAIN = OFF(['scoak']) + 'float scBoardK=1.-SC_ON_scoak;\n';

// scconc: cast concrete (walls, stairs, kerbs, copings, the painted render). Hex-tiled on the face's plane;
// the School's formwork, ties, runs and scuffs were drawn before and stay in the colour it multiplies.
export const SC_CAST = `
#ifdef PK_REAL_sccast
{float k=pksccast_on; if(k>0.){ float T=pksccastT; pkRS r=pksccastHex(nwSt*T,scGx*T,scGy*T);
  diffuseColor.rgb=scLay(diffuseColor.rgb,r.col,pksccastA,k); scNrm(r.nrm.xy,nwN,k*nwNear);
  nwRough=mix(nwRough,mix(nwRough,r.rough,pksccastRk),k);}}
#endif
`;

// scpave / scpavein: outdoor paving (each slab or paver its own stretch of the concrete scan; the road hex-tiled)
// and the indoor tile floors (each tile one tile of the granite scan, clear of its joints). Dry ground only:
// standing water keeps the library's film.
export const SC_PAVE = `
#ifdef PK_REAL_scslab
{float k=pkscslab_on*step(.7,nwN.y)*(1.-pud); if(k>0.){ float T=pkscslabT; pkRS r;
  if(nwP.x>20.) r=pkscslabHex(q*T,scPx*T,scPy*T); else r=pkscslabAt(q*T+pkHash2(tid2+nwP.w)*4.1,scPx*T,scPy*T);
  diffuseColor.rgb=scLay(diffuseColor.rgb,r.col,pkscslabA,k); scNrm(r.nrm.xy,vec3(0.,1.,0.),k*nwNear);
  nwRough=mix(nwRough,mix(nwRough,r.rough,pkscslabRk),k*(1.-damp));}}
#endif
#ifdef PK_REAL_sctile
{float k=pksctile_on*step(.7,nwN.y)*(1.-pud); if(k>0.){ vec2 h=pkHash2(tid2+nwP.w*7.), cell=floor(h*scCells*.999);
  float S=(1.-2.*scInset)/scCells; vec2 fl=fract(tg);
  pkRS r=pksctileAt((cell+scInset)/scCells+fl*S,scPx/nwP.xy*S,scPy/nwP.xy*S);
  diffuseColor.rgb=scLay(diffuseColor.rgb,r.col,pksctileA,k); scNrm(r.nrm.xy,vec3(0.,1.,0.),k*nwNear);
  nwRough=mix(nwRough,mix(nwRough,r.rough,pksctileRk),k*(1.-damp));}}
#endif
`;

// sccourt: the acrylic court surface, hex-tiled on the ground plane (the grit of the coat and its roller marks);
// the markings, wear and puddles drawn before stay in the colour it multiplies. Dry ground only.
export const SC_COURT_REAL = `
#ifdef PK_REAL_scrub
{float k=pkscrub_on*step(.7,nwN.y)*(1.-pud); if(k>0.){ float T=pkscrubT; pkRS r=pkscrubHex(q*T,scPx*T,scPy*T);
  diffuseColor.rgb=scLay(diffuseColor.rgb,r.col,pkscrubA,k); scNrm(r.nrm.xy,vec3(0.,1.,0.),k*nwNear);
  nwRough=mix(nwRough,mix(nwRough,r.rough,pkscrubRk),k*(1.-damp));}}
#endif
`;
// scmulch: planter beds. The scanned soil and leaf litter takes the place of the drawn bark chips (which stay
// as a tone under it): its colour over its mean on the bed's own colour, lifted a little so a bed in shade
// is earth and not a black hole.
export const SC_MULCH_REAL = `
#ifdef PK_REAL_scsoil
{float k=pkscsoil_on; if(k>0.){ float T=pkscsoilT; pkRS r=pkscsoilHex(nwPos.xz*T,scPx*T,scPy*T);
  vec3 earth=mix(diffuseColor.rgb,vec3(.105,.078,.052),.6);
  diffuseColor.rgb=mix(diffuseColor.rgb,scLay(earth,r.col,pkscsoilA,1.),k); scNrm(r.nrm.xy,vec3(0.,1.,0.),k*nwNear);
  nwRough=mix(nwRough,r.rough,k*pkscsoilRk); nwHt*=1.-k;}}
#endif
`;
