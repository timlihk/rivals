// Shader helpers shared by the Headland Park surface families (src/oceanpark_surface*.js). Everything is
// laid out in world metres: a flat face maps on x / z, a wall on (distance along the wall, height), so
// courses, joints, stains and water runs line up across separate boxes and never stretch.
// The photo-scanned concrete set the map already loads is used as the micro-material only (grain, pores,
// normal relief): each stone or slab reads its own patch of the scan, so no two are alike.
export const COMMON = `
uniform sampler2D opNoise; uniform float opTime, opDetail, opCaustics, opFine; uniform vec3 opSun, opSunCol;
float opH1(vec2 p){vec3 a=fract(p.xyx*vec3(.1031,.11369,.13787));a+=dot(a,a.yzx+19.19);return fract((a.x+a.y)*a.z);}
vec2 opH2(vec2 p){return vec2(opH1(p),opH1(p+17.31));}
float opAA(float d,float r,float aa){return 1.-smoothstep(r,r+max(.0004,aa),d);}
vec3 opGN,opT,opB; vec2 opP; float opUp,opPx;
// frame of the face under this pixel, and its mapping in metres
void opFrame(vec3 pos){
  opGN=normalize(cross(dFdx(pos),dFdy(pos)));
  opUp=step(.7,abs(opGN.y));
  if(opUp>.5){opT=vec3(1.,0.,0.);opB=vec3(0.,0.,1.);opP=pos.xz;}
  else{opT=normalize(vec3(-opGN.z,0.,opGN.x));opB=vec3(0.,1.,0.);opP=vec2(dot(pos,opT),pos.y);}
  opPx=length(fwidth(opP))*.7;
}
vec3 opBump(vec3 pos,vec3 n,vec2 dh){
  vec3 a=dFdx(pos),b=dFdy(pos),r1=cross(b,n),r2=cross(n,a);
  float det=dot(a,r1);
  return normalize(n-sign(det)*(dh.x*r1+dh.y*r2)/max(abs(det),1.e-9));
}
// surface state written by a family body, read by the roughness and normal steps
float opRough=.8,opMetal=0.,opHgt=0.,opFlat=0.,opNK=1.; vec3 opMN=vec3(0.,0.,1.);
#ifdef USE_MAP
// patch of the scan at uv (metres / tile); returns albedo relative to the scan's mean (1 = average)
vec3 opMicro(vec2 uv,float tile){
  vec2 gx=dFdx(opP)/tile,gy=dFdy(opP)/tile;
  vec3 c=textureGrad(map,uv,gx,gy).rgb, mean=textureLod(map,uv,9.).rgb;
  #ifdef USE_NORMALMAP
  opMN=textureGrad(normalMap,uv,gx,gy).xyz*2.-1.;
  #endif
  return c/max(mean,vec3(.02));
}
#endif
// rain shelter from the weather system's cover map: 1 in the open, 0 under a roof
float opOpen(vec3 pos){
  float roof=texture2D(wxCover,(pos.xz-wxCoverXf.xy)*wxCoverXf.zw).r;
  return smoothstep(-.3,-.05,pos.y-roof);
}
`;

// After the family body: roughness, metalness and the shading normal (scan relief in the face's frame, then
// the body's height field as a screen-space bump, then flattening where standing water covers the surface).
export const ROUGH = 'float roughnessFactor = clamp(opRough, .03, 1.);';
export const METAL = 'float metalnessFactor = clamp(opMetal, 0., 1.);';
export const NORMAL = `
{ vec3 nW=normalize(opT*opMN.x*opNK+opB*opMN.y*opNK+opGN*max(opMN.z,.2));
  vec3 flatN=normalize((viewMatrix*vec4(opGN,0.)).xyz);
  normal=normalize((viewMatrix*vec4(nW,0.)).xyz);
  float near=1.-smoothstep(.012,.07,opPx);
  normal=opBump(-vViewPosition,normal,vec2(dFdx(opHgt),dFdy(opHgt))*near*opDetail);
  normal=normalize(mix(normal,flatN,opFlat)); }
`;
