// The atlas supplies broad folds and recesses. Microstructure stays in garment UV space through
// animation, and cuts off at a pixel footprint before it can sparkle on a moving limb.
import * as THREE from 'three';
import { CLOTH } from './soldier_config.js';
import { droplets, pierDamp } from './pier_outfit.js';

const H = CLOTH.hq;
const F = (v) => v.toFixed(3);
const V = (a) => `vec2(${a.map(F).join(',')})`;

// Value noise for fold fields: two hash-free lattice lookups is still too heavy, so a 4-corner hash mix.
const NOISE = `
  float anHash(vec2 p){ p=fract(p*vec2(127.1,311.7)); p+=dot(p,p+34.45); return fract(p.x*p.y*95.43); }
  float anNoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(anHash(i),anHash(i+vec2(1.,0.)),f.x),mix(anHash(i+vec2(0.,1.)),anHash(i+vec2(1.,1.)),f.x),f.y); }
`;

const response = `
  float atlasRough = roughnessFactor;
  float lens = vKit.y*(1.-smoothstep(.25,.52,atlasRough));
  float shell = vKit.y-lens;
  float textile = jacket*(1.-boot);
  // The fine garment weave and webbing rib are subpixel beyond 1 m and are only kept where the
  // full-detail path already pays for the mid-scale cloth and gear fields; lower tiers skip them.
#ifdef SOLDIER_HQ
  vec2 weaveUV = vNormalMapUv*uCloth.xy;
  vec2 footprint = fwidth(weaveUV);
  vec2 thread = sin(weaveUV*6.283185);
  vec2 weave = thread*(1.-smoothstep(vec2(.15),vec2(.48),footprint))*textile;
  vec2 webUV = vNormalMapUv*vec2(210.,300.);
  float rib = sin(webUV.y*6.283185)*(1.-smoothstep(.18,.48,fwidth(webUV.y)))*vKit.x;
#else
  vec2 weave = vec2(0.);
  float rib = 0.;
#endif
  // Dry nylon has a broad lobe. Skin, rubber soles, leather uppers and the visor have different widths.
  float sole = 1.-smoothstep(.035,.070,height);
  roughnessFactor = mix(atlasRough, .76+.08*rib+(atlasRough-.88)*.55, vKit.x);
  roughnessFactor = mix(roughnessFactor, clamp(atlasRough*(.92+.16*value), .5, .96), shell);
  roughnessFactor = mix(roughnessFactor, clamp(atlasRough+.035*(1.-value), .22, .90), vKit.z);
  roughnessFactor = mix(roughnessFactor, atlasRough, glass); // wet eye, goggle lens (soldier_face.js)
  roughnessFactor = mix(roughnessFactor,.47+.34*sole,boot);
  diffuseColor.rgb = mix(diffuseColor.rgb,ink,lens);
  diffuseColor.rgb *= 1.+.04*rib;
  // Use the creases in the scanned leather to hold dust above the sole. Wet
  // leather keeps a darker edge. All variation follows the feet through skinning.
  float dust = (1.-rangeFade)*boot*(1.-sole)*(1.-smoothstep(.10,.30,height))
    * (.28+.72*(1.-smoothstep(.025,.19,value))) * (1.-.75*max(wxWet,pierDamp));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.16,.115,.073)*(.5+value),dust*.46);
  roughnessFactor = mix(roughnessFactor,.89,dust);
  // The dark fasteners in the roughness atlas are smoother than the woven straps.
  float fastener = vKit.x*(1.-smoothstep(.43,.62,atlasRough));
  roughnessFactor = mix(roughnessFactor,.34,fastener);
  roughnessFactor = mix(roughnessFactor, clamp(atlasRough*(1.+.045*(weave.x+weave.y)), .58, .98), textile);
  vec2 cells = vNormalMapUv*vec2(370.,278.);
  float beadAA = 1.-smoothstep(.16,.55,max(fwidth(cells.x),fwidth(cells.y)));
  float wet = pierDamp*(.15*textile+.26*vKit.x+.58*shell+.48*boot*(1.-sole));
  float bead = 0.;
  if (wet>.15 && beadAA>.001) bead = pierBead(cells)*beadAA;
  diffuseColor.rgb *= 1.-.22*wet;
  roughnessFactor = mix(roughnessFactor,max(.18,roughnessFactor-.28),wet);
  roughnessFactor = max(.14,roughnessFactor-bead*.26);
  roughnessFactor = mix(roughnessFactor,max(.64,roughnessFactor),rangeFade);
#ifdef SOLDIER_HQ
  // Full-detail garment response: aperiodic mid-scale drape folds and wear that survive 2-10 m.
  // No regular ripstop/weave grid: at 1-3 m it read as plaid. The part mask comes from the bind
  // skin weights (soldier_atlas.js partAttribute).
  float sleeveW = clamp(vPart.x,0.,1.);
  float gloveW = clamp(vPart.y,0.,1.);
  float clothW = jacket*(1.-gloveW);
  float fade = 1.-rangeFade;
  vec2 cuv = vNormalMapUv;
  vec2 fp = cuv*${V(H.foldUV)};
  float n0 = anNoise(fp);
  float nGx = anNoise(fp+vec2(.29,0.));
  float nGy = anNoise(fp+vec2(0.,.29));
  vec2 foldG = vec2(nGx-n0, nGy-n0)*clothW*fade;
  float n2 = anNoise(fp*${F(H.foldDetail)}+vec2(3.7,1.9));
  float crease = smoothstep(.22,.78, n0*.72+n2*.28);
  float lowLeg = (vPart.w*.9+vPart.z*.35)*(1.-smoothstep(.34,.82,height));
  float cuff = sleeveW*(1.-smoothstep(1.02,1.14,height));
  float grime = (lowLeg*.72+cuff*.5+vPart.z*.15)*(.35+.65*anNoise(fp*.47+vec2(5.1,2.3)));
  grime = clamp(grime,0.,1.)*clothW*fade;
  diffuseColor.rgb *= mix(${F(H.crease[0])},${F(H.crease[1])},crease);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${H.grimeColour.map(F).join(',')})*(.62+.55*n2), grime*${F(H.grime)});
  roughnessFactor = mix(roughnessFactor, clamp(roughnessFactor+(n2-.5)*${F(H.rough)}+(crease-.5)*${F(H.rough * 0.55)}+grime*.14, .45, .98), clothW);
  // Cordura gear and the helmet cover: the same fabric language, with their own crease field, dusty
  // rims and lower pouch wear so webbing, pouches and the shell finish do not read as moulded plastic.
  float gearW = vKit.x*(1.-fastener);
  float coverW = shell;
  float hardW = clamp(gearW+coverW, 0., 1.)*fade;
  vec2 fp2 = cuv*vec2(34.,44.);
  float g0 = anNoise(fp2);
  vec2 gearG = vec2(anNoise(fp2+vec2(.31,0.))-g0, anNoise(fp2+vec2(0.,.31))-g0)*hardW;
  float gCrease = smoothstep(.24,.78, g0*.58+anNoise(fp2*2.2+vec2(4.7,1.3))*.42);
  diffuseColor.rgb *= mix(.88,1.075,gCrease);
  float rim = coverW*(1.-smoothstep(1.56,1.72,height));
  float lowGear = gearW*(1.-smoothstep(.96,1.34,height));
  float dustG = clamp((rim*.85+lowGear*.7)*(.35+.65*anNoise(cuv*92.+vec2(3.1,7.7))),0.,1.)*fade;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.33,.29,.23)*(.62+.5*gCrease), dustG*.42);
  float scuff = coverW*smoothstep(.60,.86,anNoise(cuv*vec2(47.,37.)+vec2(9.,2.)))*fade;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*1.18+vec3(.03), scuff*.42);
  roughnessFactor = mix(roughnessFactor, clamp(roughnessFactor+(gCrease-.5)*.13+dustG*.15, .28, .98), hardW);
  roughnessFactor = mix(roughnessFactor, .27+.10*anNoise(cuv*vec2(150.,96.)), fastener);
  // Gloves: worn leather/fabric grain, knuckle creases and grime in the folds.
  float gloveK = gloveW*fade;
  vec2 gBase = cuv*vec2(52.,40.)+vec2(1.3,4.2);
  float gn0 = anNoise(gBase), gn1 = anNoise(gBase+vec2(.30,0.)), gn2 = anNoise(gBase+vec2(0.,.30));
  vec2 glG = vec2(gn1-gn0, gn2-gn0)*gloveK*1.35;
  float glCrease = smoothstep(.22,.80, gn0*.6+anNoise(gBase*2.2+vec2(4.,2.))*.4);
  diffuseColor.rgb *= mix(.85,1.075,glCrease);
  float glDirt = gloveK*smoothstep(.42,.86,anNoise(cuv*vec2(30.,24.)+vec2(7.,3.)));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.27,.25,.20)*(.7+.4*glCrease), glDirt*.30);
  roughnessFactor = mix(roughnessFactor, clamp(.70+.16*(glCrease-.5)+(atlasRough-.80)*.4, .5, .93), gloveK);
  // Boots: suede grain and creases, abraded toe box, dusty cuff, dark rubber sole edge.
  float bootK = boot*fade;
  vec2 bp = cuv*vec2(76.,58.)+vec2(2.1,5.3);
  float bn0 = anNoise(bp), bn1 = anNoise(bp+vec2(.28,0.)), bn2 = anNoise(bp+vec2(0.,.28));
  vec2 bootG = vec2(bn1-bn0, bn2-bn0)*bootK*1.5;
  float bCrease = smoothstep(.22,.80, bn0*.55+anNoise(bp*2.4+vec2(1.,7.))*.45);
  diffuseColor.rgb *= mix(.81,1.10,bCrease);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.085,.08,.072)*(.75+.5*bCrease), sole*bootK*.9);
  float scuffB = bootK*smoothstep(.58,.86,anNoise(cuv*vec2(38.,31.)+vec2(5.2,1.1)));
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*1.14+vec3(.025,.02,.012), scuffB*.58);
  float dustB = bootK*(1.-smoothstep(.08,.26,height))*(.35+.65*anNoise(cuv*vec2(120.,92.)));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.28,.24,.18), dustB*.40);
  roughnessFactor = mix(roughnessFactor, clamp(mix(.58+.18*bCrease, .84, sole)+(atlasRough-.94)*.5, .42, .95), bootK);
#endif
`;

export function clothShader(shader) {
  const source = THREE.ShaderChunk.normal_fragment_maps;
  const scale = 'mapN.xy *= normalScale;';
  shader.uniforms.uCloth = { value: new THREE.Vector3(...CLOTH.threads, CLOTH.depth) };
  shader.uniforms.pierDamp = pierDamp;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform vec3 uCloth;\n'+droplets+'\n#ifdef SOLDIER_HQ\n'+NOISE+'\n#endif\n')
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n'+response)
    .replace('#include <normal_fragment_maps>', source.replace(scale, scale+`
      mapN.xy *= 1.-.81*rangeFade;
      mapN.xy += weave*uCloth.z + vec2(0.,.12*rib);
      #ifdef SOLDIER_HQ
        mapN.xy += foldG*${F(H.foldDepth)} + gearG*1.9 + glG*1.6 + bootG*1.7;
      #endif
    `));
}
