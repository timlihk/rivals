// Nam Wai sky: the hour after a summer shower has blown through, late in the afternoon. The sun is low
// (16 degrees) in the west-north-west under a broken cloud deck, so it rakes down the lanes between the
// houses: the upper storeys and the west gables are lit warm, the lanes and courts lie in cool shade with
// blades of sun where a gap between two houses lines up with it, and the wet paving mirrors the bright sky
// for anyone looking up-sun. The sky itself is the shared cloud plate (src/pier_sky.js) rendered under this
// sun; the directional light, fog, exposure and grade below are this map's own (applied in src/sky.js).
import * as THREE from 'three';

// Towards the sun: azimuth west-north-west (the summer evening sun of Hong Kong), 16 degrees above the horizon.
// The duel's sight lines run east-west, so the east end looks 35 degrees to the left of the disc and the
// west end has it behind the right shoulder.
export const NW_SUN = new THREE.Vector3(-0.783, 0.276, -0.557).normalize();
// Everything the lighting rig needs besides the plate (src/sky.js applies it).
// sightFog (what bots and the range rules see through) is unchanged; fog / fogDensity are the picture only.
export const NW_LOOK = {
  sunColor: [1.0, 0.75, 0.49], sunIntensity: 8.8,
  fog: [0.60, 0.67, 0.76], fogDensity: 0.0034, shadowBias: 1.4, sightFog: 0.0013,
  env: 1.25, exposure: 0.72, grade: [1.012, 1.0, 0.985, 0.92],
  film: { shadows: [.74, .97, 1.14], highlights: [1.15, 1, .78], lift: [.006, .009, .013],
    gain: .61, saturation: .80, bloom: .096, curve: .30 },
  ground: [0.34, 0.33, 0.29], skyE: [0.66, 0.74, 0.86],
  hemi: [0.62, 0.72, 0.90], hemiGround: [0.33, 0.30, 0.25],
  clouds: 0, deck: 1, // the grown-together deck of the hour after rain (src/pier_sky.js deckFS)
  curve: 0.30, toe: 1.5, meter: { ref: 0.165 }, aoAmbient: 0.88, glare: 0.7,
  shadow: { reach: 45, casterTop: 30 }, // three-storey houses throw 35 m shadows at this hour
};
