// Central's sky: the hour after a summer shower. A low sun has come out under the cloud deck on the
// harbour side (north of the block), so it rakes across Statue Square and down Ice House Street while
// Prince's Building keeps the west half of Des Voeux Road in blue shade. The plate is rendered once into
// an HDR equirect; the dome, the image-based light and every glass reflection read the same picture.
// The dome material, the plate target format and the forward-scattering uniforms are Harbour Pier's
// (src/pier_sky.js, src/pier_air.js); only the cloud painting and the grade below belong to this map.
import * as THREE from 'three';

// az 98 deg from map west towards map north, 19.5 deg above the horizon (see tools/hk-sun-scan.mjs: about half
// of the open ground is sunlit, split along the length of the tram road; neither spawn end faces the disc)
export const CENTRAL_SUN = new THREE.Vector3(0.131, 0.334, -0.933).normalize();

const plateFS = `
varying vec2 st;
uniform vec3 sun;
float h3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+1.),f.x),f.y),f.z);}
float fbm(vec3 p){float v=0.,a=.5;for(int i=0;i<6;i++){v+=a*n3(p);p=p*2.03+vec3(7.3,-5.1,2.7);a*=.5;}return v;}
// Cloud sheet on a plane above the city: finite spacing at the horizon, perspective towards it.
float deck(vec3 d,float height,float scale,vec3 offs){
  vec2 p=d.xz/(d.y+.13)*height;
  vec3 q=vec3(p*scale,0.)+offs;
  q.xy+=.55*vec2(fbm(q*.7+3.),fbm(q*.7-9.))-.27;
  return fbm(q);
}
void main(){
  float az=(st.x-.5)*6.2831853, el=(st.y-.5)*3.14159265;
  vec3 d=vec3(cos(el)*cos(az),sin(el),cos(el)*sin(az));
  vec3 ground=vec3(.115,.118,.12);
  if(d.y<-.12){gl_FragColor=vec4(ground,1.);return;}
  float h=max(0.,d.y), mu=clamp(dot(sun,d),0.,1.);
  // washed air: deep blue overhead, a milky warm band of humidity low down that brightens towards the sun
  vec3 horizon=mix(vec3(.46,.60,.82),vec3(1.75,1.36,.92),pow(mu,5.));
  vec3 zenith=vec3(.075,.155,.31);
  vec3 sky=mix(horizon,zenith,1.-exp(-3.3*h));
  sky+=vec3(.80,.50,.24)*pow(mu,68.)+vec3(2.4,1.75,.95)*pow(mu,560.);
  // high ice veil left behind by the storm
  float veil=smoothstep(.46,.72,deck(d,1.,.9,vec3(4.,1.,8.)));
  sky=mix(sky,vec3(.74,.80,.90)+vec3(.85,.47,.2)*pow(mu,3.),veil*.2);
  // the broken cumulus deck: density, and the same field a step towards the sun for self-shadowing
  float dens=deck(d,1.,2.1,vec3(0.));
  float toSun=deck(normalize(d+sun*.07),1.,2.1,vec3(0.));
  float cover=smoothstep(.445,.585,dens+.05*(1.-h));
  float body=smoothstep(.50,.78,dens);
  float shade=clamp(.5+5.5*(dens-toSun),0.,1.);
  vec3 dark=mix(vec3(.155,.19,.255),vec3(.34,.375,.44),1.-body);
  vec3 lit=vec3(1.85,1.42,.98)*(.38+.62*pow(mu,2.))+vec3(.42,.50,.62);
  vec3 cloud=mix(dark,lit,shade*(1.-.55*body));
  cloud+=vec3(2.5,1.48,.64)*pow(mu,11.)*(1.-body)*cover*.62; // silver lining where thin cloud crosses the sun
  float lift=smoothstep(-.01,.10,d.y);
  sky=mix(sky,cloud,cover*lift*.96);
  // the disc itself, dimmed where cloud covers it, and the humid glare around it
  float T=1.-cover*lift;
  sky+=vec3(.76,.46,.20)*exp(-(1.-mu)*250.)*(.25+.75*T);
  sky+=vec3(30.,22.,12.5)*smoothstep(.99992,.99997,mu)*max(.12,T);
  sky=mix(sky,horizon,.62*exp(-h*13.));
  sky=mix(ground,sky,smoothstep(-.11,-.006,d.y));
  gl_FragColor=vec4(sky,1.);
}`;

export function centralSkyPlate(renderer, width) {
  const target = new THREE.WebGLRenderTarget(width, width / 2, {
    type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping,
    generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
  });
  target.texture.name = 'Central cloud radiance';
  const mat = new THREE.ShaderMaterial({ uniforms: { sun: { value: CENTRAL_SUN } },
    vertexShader: 'varying vec2 st; void main(){ st=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: plateFS, depthTest: false, depthWrite: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  const previous = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.render(quad, new THREE.Camera());
  renderer.setRenderTarget(previous);
  quad.geometry.dispose(); mat.dispose();
  centralSky.plate.value = target.texture;
  return target;
}

// The plate, shared with Central's glass and wet-road materials so they mirror the very same clouds.
export const centralSky = { plate: { value: null } };

// Everything src/sky.js needs to light a map from a generated plate (the generic "procedural sky" hook).
export const CENTRAL_SKY = {
  plate: centralSkyPlate,
  sunDir: CENTRAL_SUN, sunColor: [1.0, 0.70, 0.42], sunIntensity: 11.5,
  fogColor: [0.47, 0.54, 0.64], fogD: 0.0050,
  // bots and the range rules keep the sight distance of the sky this map had before (town, 0.0021)
  sightFog: 0.0021,
  envIntensity: 0.44, exposure: 0.88, grade: [1.015, 1.0, 0.98, 0.92],
  ground: [0.15, 0.135, 0.115], skyE: [0.60, 0.70, 0.84],
  hemi: [0.44, 0.58, 0.86], hemiGround: [0.19, 0.155, 0.115],
  film: { shadows: [.74, 1, 1.17], highlights: [1.10, .98, .79], lift: [.006, .0085, .0125],
    gain: .78, saturation: .88, bloom: .088, curve: .25 },
  grain: 0.38, ca: 0.42, curve: 0.32, toe: 2.3, meter: { ref: 0.095 }, glare: 1.0, damp: 0.55, aoAmbient: 0.85,
  // the sun is low: towers far up-sun shade the block, so the shadow box reaches that far for casters
  shadow: { reach: 520, casterTop: 60 },
};
