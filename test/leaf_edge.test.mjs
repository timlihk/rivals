// Leaf cut-outs: alpha-to-coverage centred on the cut value, plain cut without multisampling.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { leafEdge, leafEdgeShader, LEAF_EDGE } from '../src/leaf_edge.js';

test('only cut-out materials are switched', () => {
  const solid = new THREE.MeshStandardMaterial();
  assert.equal(leafEdge(solid), null);
  assert.equal(solid.alphaToCoverage, false);
  const leaf = new THREE.MeshStandardMaterial({ alphaTest: 0.4 });
  assert.equal(leafEdge(leaf), leafEdgeShader);
  assert.equal(leaf.alphaToCoverage, true);
  assert.equal(leaf.alphaTest, 0.4);
  assert.equal(leaf.transparent, false);
});

test('the hook replaces the alpha test chunk once and keeps the plain cut as the fallback', () => {
  const shader = { fragmentShader: 'void main(){\n#include <map_fragment>\n#include <alphatest_fragment>\n}' };
  leafEdgeShader(shader);
  assert.ok(!shader.fragmentShader.includes('#include <alphatest_fragment>'));
  assert.ok(shader.fragmentShader.includes('#include <map_fragment>'));
  assert.match(LEAF_EDGE, /\(diffuseColor\.a - alphaTest\) \/ max\(fwidth\(diffuseColor\.a\), 1e-4\) \+ 0\.5/);
  assert.match(LEAF_EDGE, /#else\s+if \(diffuseColor\.a < alphaTest\) discard;/);
  const before = shader.fragmentShader;
  leafEdgeShader(shader);
  assert.equal(shader.fragmentShader, before);
});
