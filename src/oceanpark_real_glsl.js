// Ocean Park scanned-surface GLSL: the per-family snippets src/oceanpark_surface*.js and src/oceanpark_water.js
// lay into their bodies. A snippet compiles only where the family's material bound that scan (#ifdef
// PK_REAL_<key>, src/oceanpark_materials.js) and runs only once the scan's fade (pk<key>_on) has started.
// Names of the library: pk<key>At / Hex / Px (src/peak_real_glsl.js), with the park's frame (opP, opT, opB, opGN).
import { OP_PAINT_REAL } from './oceanpark_real_config.js';

const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));

// Lawn: the scanned turf, hex-tiled (no 2 m repeat), under the family's own broad tone, mowing bands and wear.
// In scope: gp (xz), col, worn, far, ga, gb.
export const OP_REAL_GRASS = `
#ifdef PK_REAL_opgrass
{ float k=pkopgrass_on; if(k>0.){ float T=pkopgrassT; pkRS r=pkopgrassHex(gp*T,dFdx(gp)*T,dFdy(gp)*T);
  vec3 sc=r.col*(.74+.52*texture2D(opNoise,gp*.0051+.3).g);
  sc*=1.+.07*sin(gp.x*1.85+gp.y*.9);                                   // the mower's bands
  sc=mix(sc,sc*vec3(1.25,1.12,.80),smoothstep(.50,.84,gb.r)*.35);      // sun-bleached drifts
  sc=mix(sc,vec3(.150,.118,.074)*(.6+.8*r.col.g/.165),worn*.7);
  sc*=.55+.45*r.ao;
  col=mix(col,sc,k); opMN=mix(opMN,r.nrm,k); opNK=mix(opNK,1.,k);
  opRough=mix(opRough,r.rough,k); opHgt*=1.-k; } }
#endif
`;

// Retaining walls: the scanned coursed blocks in place of the drawn ones, with one parallax step; the family's
// rain runs, damp foot, moss, weep holes and their tears stay on top. In scope: col, run, foot, tone, nz, tear,
// hole, nb.
export const OP_REAL_WALL = `
#ifdef PK_REAL_opwall
{ float k=pkopwall_on; if(k>0.){ float T=pkopwallT; vec3 V=normalize(cameraPosition-vWPosAO);
  pkRS r=pkopwallPx(opP*T,dFdx(opP)*T,dFdy(opP)*T,vec3(dot(V,opT),dot(V,opB),abs(dot(V,opGN))));
  vec3 sc=r.col*(.82+.34*tone)*(.6+.4*r.ao);
  sc*=1.-.40*run; sc=mix(sc,sc*vec3(.80,.92,.72),run*.5);
  float ms=clamp(foot*smoothstep(.40,.60,nz.g+foot*.25)+run*smoothstep(.62,.8,nz.g)*.5,0.,1.)*smoothstep(.75,.35,r.h);
  sc=mix(sc,mix(vec3(.060,.095,.030),vec3(.16,.19,.055),nb.g),ms*.8);
  sc*=1.-.26*foot;
  sc=mix(sc,vec3(.36,.17,.07),tear*.45); sc=mix(sc,vec3(.012),hole);
  col=mix(col,sc,k); opMN=mix(opMN,r.nrm,k); opNK=mix(opNK,1.,k);
  opRough=mix(opRough,r.rough-.25*run-.18*foot,k); opHgt=mix(opHgt,-hole*.02,k); } }
#endif
`;

// Lagoon bed: scanned river pebbles in place of the drawn tiles, with silt and algae from the family's fields.
// In scope: fp (the refracted floor point), tile, fl, silt, algae.
export const OP_REAL_BED = `
#ifdef PK_REAL_oppebble
{ float k=pkoppebble_on; if(k>0.){ float T=pkoppebbleT; pkRS r=pkoppebbleHex(fp*T,dFdx(lp)*T,dFdy(lp)*T);
  vec3 sc=r.col*(.55+.55*r.ao);
  sc=mix(sc,vec3(.070,.100,.040),algae*.45); sc=mix(sc,vec3(.21,.19,.15),silt*.45);
  tile=mix(tile,sc,k); } }
#endif
`;

// Painted steel: the scan's scratches, scuffs and sheet seams as a ratio over each paint colour, its relief
// under the paint and a share of its roughness. In scope: col, far.
export const OP_REAL_PAINT = `
#ifdef PK_REAL_oppaint
{ float k=pkoppaint_on*(1.-cloth); if(k>0.){ float T=pkoppaintT; pkRS r=pkoppaintAt(opP*T+floor(opP.y*T)*.37,gx*T,gy*T);
  col*=mix(vec3(1.),clamp(r.col,.35,1.6),${f(OP_PAINT_REAL.detail)}*k);
  opMN=normalize(vec3(opMN.xy+r.nrm.xy*k,opMN.z));
  opRealRough=mix(-1.,r.rough,k); } }
#endif
`;
// After the paint family set its roughness: the scan's share of it.
export const OP_REAL_PAINT_ROUGH = `
#ifdef PK_REAL_oppaint
if(opRealRough>=0.) opRough=mix(opRough,max(opRough-.12,opRealRough),${f(OP_PAINT_REAL.rk)}*pkoppaint_on);
opRough=mix(opRough,.85,cloth);
#endif
`;
export const OP_REAL_PAINT_DECL = 'float opRealRough=-1.;\n';
