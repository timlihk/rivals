// Old Town's stone walls were rendered once. Sheets of the old lime render still hold on the upper wall and under
// the coping; the ashlar shows where they have fallen, most of all near the damp foot. Drawn in the ashlar program
// (src/town_history.js stoneHistory) from the wall's own world position, so a sheet runs on across piers and from
// one wall section to the next; no geometry, no texture. The high tiers add the sheet's thickness: a shadow under
// its lower edge and a lit upper edge. Kerbs and other low stone stay bare.
const f = (v) => v.toFixed(4);

// scale: 1 / metres of the largest sheets; keep: the noise level above which the render still holds; up: how much
// better it holds high on the wall; foot: how much worse near the ground (below footTop m); bare: no render below
// this height (m); lip: the sheet's thickness as drawn (m); colour: linear RGB of the aged, dirty lime; stone: the tone
// spread from one stone to the next on the bared wall (high tiers).
export const TOWN_RENDER = Object.freeze({
  scale: 0.36, keep: 0.5, up: 0.07, foot: 0.3, footTop: 0.7, bare: 0.14, lip: 0.016,
  holes: 0.2,            // how far the level drops in the fallen patches inside a sheet (about half a metre across)
  under: 0.3,            // share of the wall's own light and dark that shows through the coat (stones, joints)
  colour: Object.freeze([0.47, 0.42, 0.32]), stone: 0.16,
});
const R = TOWN_RENDER;

// Global scope: the level of the render at a point of the wall (p: metres along and up).
export const renderDecl = `
float trKeep(vec2 p){
  float n=pn(p*${f(R.scale)}+vec2(3.1,7.7))*.50+pn(p*${f(R.scale * 3.1)}+9.3)*.26+wxNoise(p*${f(R.scale * 9)}+2.)*.14+wxNoise(p*${f(R.scale * 27)}+5.)*.10;
  n-=${f(R.holes)}*smoothstep(.55,.85,pn(p*2.1+31.));
  return n+${f(R.up)}*smoothstep(.3,1.8,p.y)-${f(R.foot)}*(1.-smoothstep(0.,${f(R.footTop)},p.y));
}`;

// In main, before the stone is drawn: trOn (0 bare stone, 1 render) and the share of light the lip takes or gives.
export const renderMask = `
    float trWall=1.-smoothstep(.35,.7,abs(inverseTransformDirection(normalize(vNormal),viewMatrix).y));
    float trK=trKeep(coatUV), trAA=max(fwidth(trK),.003);
    float trOn=smoothstep(${f(R.keep)}-trAA,${f(R.keep)}+trAA,trK)*trWall*smoothstep(${f(R.bare)},${f(R.bare * 2.2)},vWPosAO.y);
    float trLip=0.;
    if(townDetail>.9){
      float trAbove=smoothstep(${f(R.keep)}-trAA,${f(R.keep)}+trAA,trKeep(coatUV+vec2(0.,${f(R.lip)})))*trWall;
      trLip=trAbove-trOn; // > 0: stone just under a sheet's lower edge; < 0: the sheet's own upper edge
    }`;

// In main, after the stone: `stain` is the product of the wall's damp and runs, which lie on the render as well.
// The coat is uneven in tone, lets the stones under it show a little, is stained by the rain that runs down it, and
// is down to its grey first coat along its broken edges.
export const renderCoat = (stain) => `
    {
      float trTone=.74+.34*pn(coatUV*1.3+5.)+.2*(pn(coatUV*7.1+2.)-.5)+.12*(wxNoise(coatUV*55.)-.5);
      float trUnder=clamp(dot(diffuseColor.rgb,vec3(.333))/.3,.55,1.3);
      float trRain=1.-.3*smoothstep(.35,.85,wxNoise(vec2(coatUV.x*5.3,coatUV.y*.22+4.)))*wxNoise(vec2(coatUV.x*27.,coatUV.y*.7));
      vec3 trCol=vec3(${R.colour.map(f).join(',')})*trTone*trRain*mix(1.,trUnder,${f(R.under)})*(${stain});
      float trThin=1.-smoothstep(${f(R.keep)},${f(R.keep + 0.06)},trK);
      trCol=mix(trCol,vec3(dot(trCol,vec3(.333)))*vec3(.86,.85,.82),.75*trThin);
      diffuseColor.rgb=mix(diffuseColor.rgb*(1.-.42*max(trLip,0.)),trCol*(1.+.16*max(-trLip,0.)),trOn);
    }`;
