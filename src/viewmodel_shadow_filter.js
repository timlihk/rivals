// First-person parts sit within a metre of their own directional shadow camera.
// Four depth comparisons give sub-texel coverage at a contact edge, using the
// existing shadow map and its normal bias. Other shadow types keep three's filter.
export function contactShadows(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <shadowmap_pars_fragment>', `
    #include <shadowmap_pars_fragment>
    #if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF_SOFT)
    float viewContact(sampler2D depths, vec2 size, float intensity, float bias, float radius, vec4 coord) {
      vec3 p=coord.xyz/coord.w;
      if(any(lessThan(p.xy,vec2(0.))) || any(greaterThan(p,vec3(1.)))) return 1.;
      vec2 stepUv=1./size, texel=p.xy*size-.5, t=fract(texel);
      vec2 uv=(floor(texel)+.5)*stepUv;
      float z=p.z+bias;
      float a=mix(texture2DCompare(depths,uv,z),texture2DCompare(depths,uv+vec2(stepUv.x,0.),z),t.x);
      float b=mix(texture2DCompare(depths,uv+vec2(0.,stepUv.y),z),texture2DCompare(depths,uv+stepUv,z),t.x);
      return mix(1.,mix(a,b,t.y),intensity);
    }
    #define getShadow viewContact
    #endif
  `);
}
