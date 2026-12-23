// Three r170 negates the Euler components before sampling the PMREM. Compose the
// world's sampling rotation with the eye orientation, then encode it for the view scene.
import { Euler, Quaternion } from 'three';

const rotation = new Euler(), sample = new Quaternion();

export function orientViewEnvironment(out, world, eye) {
  rotation.set(-world.x, -world.y, -world.z, world.order);
  sample.setFromEuler(rotation).multiply(eye);
  rotation.setFromQuaternion(sample);
  out.set(-rotation.x, -rotation.y, -rotation.z, rotation.order);
}

// Both parallel reflex panes subtend a small angle. Evaluate their shared
// incidence at the centre in optic space, once while placing the viewmodel.
export function sightOpacity(cosine) {
  const grazing = 1 - Math.min(1, Math.abs(cosine));
  return 0.07 + 0.59 * grazing * grazing;
}

