// First-person hand poses: each weapon defines where each hand grips it; buildArm makes a proxy that
// carries that pose (and follows moving parts during reloads), viewmodel_body.js puts the real arms on it.
//
// Hand frame ("canonical", right hand): the gripped axis runs along +X through the origin, the palm lies
// on the +Y side of it, the fingers point to -Z and curl around the axis towards -Y, the wrist is at +Z,
// the thumb on the -X side. A left hand is the mirror image (thumb on +X).
// poseArm(arm, pose): pose = [grip point (3), elbow (3), grip axis index->little finger (3), palm side (3)]
// in gun space; the hand is oriented by the axis / palm directions, the forearm runs wrist -> elbow.
import * as THREE from 'three';

const _m = new THREE.Matrix4();
// Thumb side of each hand in the glove's frame (viewmodel_hand.js): the hand frame's X runs index -> little
// finger on the right hand and the other way on the left.
export const TS = { r: -1, l: 1 };
// Arm proxy for one weapon and side: carries the hand's grip point, orientation and elbow hint in gun space
// (set by placeArm). The visible arms are the skinned soldier arms in viewmodel_body.js, which read these.
export function buildArm(M, style = 'pistol', sideKey = 'r') {
  const arm = new THREE.Group();
  const hand = new THREE.Object3D();
  arm.add(hand);
  arm.userData = { hand, mirror: sideKey === 'l' ? -1 : 1, style, elbow: new THREE.Vector3() };
  return arm;
}

// Orientation of the hand frame -> out (quaternion). a: direction along the grip from the index finger
// to the little finger; p: direction from the gripped axis to the palm / back of the hand (gun space).
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
export function handQuat(out, ax, ay, az, px, py, pz, mirror = 1) {
  _x.set(ax, ay, az).normalize().multiplyScalar(mirror);
  _y.set(px, py, pz);
  _y.addScaledVector(_x, -_y.dot(_x)).normalize();
  _z.crossVectors(_x, _y);
  _m.makeBasis(_x, _y, _z);
  return out.setFromRotationMatrix(_m);
}

// Place the arm with its hand at h in orientation q and the forearm aimed at the elbow e.
export function placeArm(arm, hx, hy, hz, q, ex, ey, ez) {
  arm.position.set(hx, hy, hz);
  arm.userData.hand.quaternion.copy(q);
  arm.userData.elbow.set(ex, ey, ez);
}

// pose: [gripX, gripY, gripZ, elbowX, elbowY, elbowZ, axisX, axisY, axisZ, palmX, palmY, palmZ]
const _hq = new THREE.Quaternion();
export function poseArm(arm, pose) {
  handQuat(_hq, pose[6], pose[7], pose[8], pose[9], pose[10], pose[11], arm.userData.mirror || 1);
  placeArm(arm, pose[0], pose[1], pose[2], _hq, pose[3], pose[4], pose[5]);
}
