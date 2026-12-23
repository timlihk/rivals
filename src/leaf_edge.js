// Antialiased leaf cut-outs. With alphaToCoverage on a multisampled target the cut edge is resolved per sample.
// three's own formula starts the edge at the cut value (coverage 0 there, full only one pixel-step of alpha
// above it), so minified leaves lose about half a pixel all round and a crown thins out. Here the edge is centred
// on the cut: coverage 0.5 where the alpha test would have cut, so a leaf keeps the area the plain test gives it.
// Without multisampling (tablet, medium, low, ultra) the same line is a plain cut at the same value.

const CHUNK = '#include <alphatest_fragment>';
export const LEAF_EDGE = `#ifdef USE_ALPHATEST
  #ifdef ALPHA_TO_COVERAGE
  diffuseColor.a = clamp((diffuseColor.a - alphaTest) / max(fwidth(diffuseColor.a), 1e-4) + 0.5, 0.0, 1.0);
  if (diffuseColor.a == 0.0) discard;
  #else
  if (diffuseColor.a < alphaTest) discard;
  #endif
#endif`;

// Shader hook (use as a withAO extra hook, or call from an onBeforeCompile).
export function leafEdgeShader(shader) {
  if (shader.fragmentShader.includes(CHUNK)) shader.fragmentShader = shader.fragmentShader.replace(CHUNK, LEAF_EDGE);
}

// Turns the antialiased edge on for a cut-out material; returns the hook to chain into its shader.
export function leafEdge(mat) {
  if (!mat || !(mat.alphaTest > 0)) return null;
  mat.alphaToCoverage = true;
  return leafEdgeShader;
}
