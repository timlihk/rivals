// Scanned-surface shader library (every map in src/real_maps.js; first used by the Peak's world-space surfaces,
// src/peak_materials.js worldSurface).
// Every scanned surface K has three maps (pkK_c albedo sRGB, pkK_n normal with X in rgb and Y in alpha,
// pkK_o = occlusion / roughness / height) and a fade pkK_on (0 = the procedural look, 1 = the scan).
// Sampling uses explicit gradients taken from the unbroken world coordinates (pkFrame), so the per-tile
// and per-cell offsets below never pick a coarse mip along their seams, and the calls are legal inside
// the bodies' branches.
import { REAL_LOD } from './peak_real_config.js';
import { surfaceSpec } from './real_maps.js';

const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(+v.toFixed(5)));
const v3 = (a) => `vec3(${a.map(f).join(',')})`;

export const realUniformNames = (key) => ['pk' + key + '_c', 'pk' + key + '_n', 'pk' + key + '_o', 'pk' + key + '_on', 'pk' + key + '_m'];

// Declarations, the tangent-space normal decode and the brightness calibration for the given surfaces.
export function realDecl(keys) {
  return keys.map((k) => {
    const s = surfaceSpec(k);
    return `uniform sampler2D pk${k}_c,pk${k}_n,pk${k}_o; uniform float pk${k}_on; uniform vec3 pk${k}_m;
// the scan brought to the procedural look's mean: its brightness always, its own hue in part
vec3 pk${k}Col(vec3 c){ vec3 m=${v3(s.mean)}; float lm=dot(m,vec3(.2126,.7152,.0722)), ls=dot(pk${k}_m,vec3(.2126,.7152,.0722))+1e-4;
  return mix(c*m/max(pk${k}_m,vec3(1e-4)), c*(lm/ls), ${f(s.hue)}); }
const float pk${k}T=${f(1 / s.tile)}, pk${k}N=${f(s.normal)}, pk${k}D=${f(s.depth / s.tile)};
const vec2 pk${k}R=vec2(${f(s.rough[0])},${f(s.rough[1])});`;
  }).join('\n') + REAL_COMMON;
}

// pkRS: one sample of a scanned surface. col (linear albedo after calibration), nrm (tangent xy, z),
// ao, rough, h (height 0..1).
const REAL_COMMON = `
// footprint (tile units per pixel) beyond which the hex blend and the parallax step are skipped: far off,
// one fetch per map hides the repeat as well under the procedural macro variation and the haze
const float pkHexFar=${f(REAL_LOD.hexFar)}, pkPxFar=${f(REAL_LOD.parallaxFar)}, pkTriMin=${f(REAL_LOD.triMin)};
float pkFoot(vec2 gx,vec2 gy){ return max(dot(gx,gx),dot(gy,gy)); }
struct pkRS { vec3 col; vec3 nrm; float ao; float rough; float h; };
vec3 pkDecN(vec4 t){ vec2 xy=vec2(t.r,t.a)*2.-1.; return vec3(xy,sqrt(max(0.,1.-dot(xy,xy)))); }
vec2 pkHash2(vec2 p){ return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453); }
// Hex tiling (triangle grid of randomly offset copies blended by barycentric weight sharpened by height):
// three fetches per map instead of one, and no tile repeat is visible at any distance.
void pkHexGrid(vec2 uv,out vec2 o0,out vec2 o1,out vec2 o2,out vec3 w){
  vec2 s=vec2(uv.x-.57735027*uv.y,1.15470054*uv.y)*1.7320508;
  vec2 b=floor(s); vec3 t=vec3(fract(s),0.); t.z=1.-t.x-t.y;
  vec2 v0,v1,v2;
  if(t.z>0.){ w=vec3(t.z,t.y,t.x); v0=b; v1=b+vec2(0.,1.); v2=b+vec2(1.,0.); }
  else { w=vec3(-t.z,1.-t.y,1.-t.x); v0=b+1.; v1=b+vec2(1.,0.); v2=b+vec2(0.,1.); }
  o0=pkHash2(v0)*7.31; o1=pkHash2(v1)*7.31; o2=pkHash2(v2)*7.31;
}
`;

// GLSL expression text for one surface: a single sample at uv (tile coordinates) with gradients gx / gy.
export function realSample(k) {
  return `
pkRS pk${k}At(vec2 uv,vec2 gx,vec2 gy){
  pkRS r; vec4 c=textureGrad(pk${k}_c,uv,gx,gy), n=textureGrad(pk${k}_n,uv,gx,gy), o=textureGrad(pk${k}_o,uv,gx,gy);
  r.col=pk${k}Col(c.rgb); r.nrm=pkDecN(n); r.nrm.xy*=pk${k}N; r.ao=o.r; r.rough=mix(pk${k}R.x,pk${k}R.y,o.g); r.h=o.b; return r; }
// parallax: one step along the view direction in the surface's tangent frame (vt: view vector, tangent space)
pkRS pk${k}Px(vec2 uv,vec2 gx,vec2 gy,vec3 vt){
  if(pkFoot(gx,gy)>pkPxFar*pkPxFar) return pk${k}At(uv,gx,gy);
  float h=textureGrad(pk${k}_o,uv,gx,gy).b;
  uv+=vt.xy/max(vt.z,.35)*(h-.5)*pk${k}D;
  return pk${k}At(uv,gx,gy); }
pkRS pk${k}Hex(vec2 uv,vec2 gx,vec2 gy){
  vec2 o0,o1,o2; vec3 w; pkHexGrid(uv,o0,o1,o2,w);
  if(pkFoot(gx,gy)>pkHexFar*pkHexFar){ vec2 o=w.x>w.y?(w.x>w.z?o0:o2):(w.y>w.z?o1:o2); return pk${k}At(uv+o,gx,gy); }
  // weights from the height maps first; a cell well inside one copy fetches only that copy
  vec3 hh=vec3(textureGrad(pk${k}_o,uv+o0,gx,gy).b,textureGrad(pk${k}_o,uv+o1,gx,gy).b,textureGrad(pk${k}_o,uv+o2,gx,gy).b);
  w*=.35+hh; w=pow(w,vec3(6.)); w/=w.x+w.y+w.z;
  if(max(w.x,max(w.y,w.z))>.97){ vec2 o=w.x>w.y?(w.x>w.z?o0:o2):(w.y>w.z?o1:o2); return pk${k}At(uv+o,gx,gy); }
  pkRS a=pk${k}At(uv+o0,gx,gy), b=pk${k}At(uv+o1,gx,gy), c=pk${k}At(uv+o2,gx,gy);
  pkRS r; r.col=a.col*w.x+b.col*w.y+c.col*w.z; r.nrm=normalize(vec3(a.nrm.xy*w.x+b.nrm.xy*w.y+c.nrm.xy*w.z,1.));
  r.ao=dot(vec3(a.ao,b.ao,c.ao),w); r.rough=dot(vec3(a.rough,b.rough,c.rough),w); r.h=dot(vec3(a.h,b.h,c.h),w); return r; }
`;
}

// Triplanar rock: the three axis projections of world position p (m), weighted by the surface normal n,
// each with its own one-step parallax, plus a broad albedo variation from the same scan at a quarter
// scale so the 3 m repeat never lines up across a cut. Returns a world-space normal in r.nrm.
export function realTriplanar(k) {
  return `
pkRS pk${k}Tri(vec3 p,vec3 n,vec3 dpx,vec3 dpy,vec3 V){
  vec3 a=abs(n); vec3 w=pow(a,vec3(8.)); w/=w.x+w.y+w.z; w=max(w-pkTriMin,0.); w/=w.x+w.y+w.z;
  pkRS r; r.col=vec3(0.); r.ao=0.; r.rough=0.; r.h=0.; vec3 nw=vec3(0.);
  float T=pk${k}T;
  if(w.x>0.){ vec2 uv=p.zy*T; vec3 vt=vec3(V.z,V.y,abs(V.x));
    pkRS s=pk${k}Px(uv,dpx.zy*T,dpy.zy*T,vt); r.col+=s.col*w.x; r.ao+=s.ao*w.x; r.rough+=s.rough*w.x; r.h+=s.h*w.x;
    nw+=w.x*normalize(vec3(s.nrm.z*sign(n.x),s.nrm.y,s.nrm.x)); }
  if(w.y>0.){ vec2 uv=p.xz*T; vec3 vt=vec3(V.x,V.z,abs(V.y));
    pkRS s=pk${k}Px(uv,dpx.xz*T,dpy.xz*T,vt); r.col+=s.col*w.y; r.ao+=s.ao*w.y; r.rough+=s.rough*w.y; r.h+=s.h*w.y;
    nw+=w.y*normalize(vec3(s.nrm.x,s.nrm.z*sign(n.y),s.nrm.y)); }
  if(w.z>0.){ vec2 uv=p.xy*T; vec3 vt=vec3(V.x,V.y,abs(V.z));
    pkRS s=pk${k}Px(uv,dpx.xy*T,dpy.xy*T,vt); r.col+=s.col*w.z; r.ao+=s.ao*w.z; r.rough+=s.rough*w.z; r.h+=s.h*w.z;
    nw+=w.z*normalize(vec3(s.nrm.x,s.nrm.y,s.nrm.z*sign(n.z))); }
  float sw=1.;
  r.col/=sw; r.ao/=sw; r.rough/=sw; r.h/=sw;
  // broad variation: the dominant projection at a quarter scale, as a gentle luminance and hue drift
  vec2 mu=(a.x>a.y&&a.x>a.z)?p.zy:(a.y>a.z?p.xz:p.xy);
  vec3 big=textureLod(pk${k}_c,mu*T*.23+.37,5.).rgb/max(pk${k}_m,vec3(1e-4));
  r.col*=mix(vec3(1.),clamp(big,.72,1.35),.3);
  r.nrm=normalize(nw+n*(1.-pk${k}N*.25)); return r; }
`;
}
