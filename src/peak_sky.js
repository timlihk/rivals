// The Peak's own sky plate: a hazy subtropical afternoon over a harbour city, rendered once into an HDR
// panorama (the dome and the image-based lighting both read it, so the two always agree).
//   - clear air: a humid column scatters white light into the blue, so the sky is pale overhead and milky at the
//     horizon instead of the deep blue of dry air
//   - a warm haze band just above the horizon, strongest towards the sun
//   - thin high cloud (a broad veil, fibrous streaks along the upper wind, a fine break-up) with soft edges:
//     no cumulus banks, nothing with a hard rim
//   - the sun's disc and aureole stay where PEAK_SUN puts them
// The shared cloud plate of src/pier_sky.js is left alone for the maps that use it.
import * as THREE from 'three';

const PLATE_FS = `
varying vec2 st;
uniform vec3 sun;
float hash3(vec3 p) {
  p = fract(p * vec3(.1031,.1030,.0973));
  p += dot(p,p.yxz+33.33);
  return fract((p.x+p.y)*p.z);
}
float noise3(vec3 p) {
  vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+1.),f.x),f.y),f.z);
}
// px: the size of one plate texel in the noise's own units. An octave finer than a couple of texels is faded
// out and the rest re-weighted, so the cloud keeps its mean brightness everywhere and never turns to grain.
float fbm(vec3 q, float px) {
  float v=0., a=.5, f=1., w=0.;
  for(int i=0;i<5;i++){
    float k=a*smoothstep(2.,5.,f/px);
    v+=k*noise3(q); w+=k;
    q=q*2.03+vec3(7.1,3.3,5.7); a*=.5; f*=2.03;
  }
  return v/max(w,1e-4);
}
void main() {
  float az=(st.x-.5)*6.2831853, el=(st.y-.5)*3.14159265;
  vec3 d=vec3(cos(el)*cos(az),sin(el),cos(el)*sin(az));
  if(d.y<-.12){gl_FragColor=vec4(.10,.125,.13,1.);return;}
  float h=max(0.,d.y), mu=clamp(dot(sun,d),0.,1.);
  float azK=.5+.5*dot(normalize(d.xz+1e-5),normalize(sun.xz)); // 1 looking towards the sun's bearing, 0 away
  // clear air
  vec3 hor=mix(vec3(.60,.65,.70),vec3(.90,.79,.63),azK*azK*.6);
  vec3 sky=mix(hor,vec3(.33,.44,.57),1.-exp(-h*6.));
  sky=mix(sky,vec3(.15,.22,.33),1.-exp(-h*2.2));
  // thin high cloud on a sheet that stays finite at the horizon
  vec2 p=d.xz/(h+.13);
  vec2 w=vec2(.83,.56);
  float fp=length(fwidth(p)); // plate texels in sheet units: the horizon compresses the sheet, so the fine octaves fade there
  float veil=fbm(vec3(p*1.5+vec2(1.7,.3),2.1),fp*1.5);
  vec2 q=vec2(dot(p,w)*1.5,dot(p,vec2(-w.y,w.x))*3.2);
  q.x+=(fbm(vec3(q*.35+vec2(4.,9.),5.3),fp*1.5)-.5)*1.6;
  float streak=fbm(vec3(q+vec2(11.,4.),1.9),fp*3.2);
  float fine=fbm(vec3(p*4.2+vec2(5.,9.),7.7),fp*4.2);
  float body=smoothstep(.42,.68,veil*.5+streak*.5); // where the cloud is at all
  float tex=smoothstep(.30,.72,fine);              // the tufts inside it
  float dens=body*(.35+.65*tex);
  dens*=smoothstep(.02,.30,h); // the haze takes the cloud near the horizon
  float thick=smoothstep(.35,.85,dens);
  vec3 cl=mix(vec3(.84,.88,.95),vec3(.72,.77,.86),thick);
  cl+=vec3(.50,.34,.16)*pow(mu,4.)*(1.-.5*thick);
  cl=mix(cl,hor,exp(-h*6.)*.8);
  sky=mix(sky,cl,dens*.85);
  // sun: aureole, tight glow, disc (softened by the haze)
  sky+=vec3(1.05,.64,.30)*pow(mu,42.)*(1.-.5*dens);
  sky+=vec3(2.4,1.7,.9)*pow(mu,650.);
  sky+=vec3(26.,18.,9.)*smoothstep(.99988,.99996,mu)*(1.-.8*dens);
  // warm haze band over the horizon, then the horizon itself
  float band=exp(-h*9.)*(.42+.58*azK*azK);
  sky=mix(sky,vec3(.96,.83,.65),band*.55);
  sky=mix(sky,hor,.45*exp(-h*18.));
  sky=mix(vec3(.10,.125,.13),sky,smoothstep(-.11,-.008,d.y));
  gl_FragColor=vec4(sky,1.);
}`;

// dir: unit vector towards the sun (PEAK_SUN). Returns the render target the dome and the IBL bake read.
export function peakPlate(renderer, width, dir) {
  const target = new THREE.WebGLRenderTarget(width, width / 2, {
    type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping,
    generateMipmaps: false, minFilter: THREE.LinearFilter,
  });
  target.texture.name = 'Peak sky radiance';
  const mat = new THREE.ShaderMaterial({ uniforms: { sun: { value: dir } },
    vertexShader: 'varying vec2 st; void main(){ st=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: PLATE_FS, depthTest: false, depthWrite: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  const previous = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.render(quad, new THREE.Camera());
  renderer.setRenderTarget(previous);
  quad.geometry.dispose(); mat.dispose();
  return target;
}
