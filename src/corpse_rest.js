// One visual rest pose per death. The host draws everyone except its own
// first-person body. For that body, the first other member draws the pose.
const JOINT_VALUES = 13 * 3, VALUES = JOINT_VALUES + 3 + 4;
const MM = 1000;

export function restOwner(victim, host, members) {
  return victim === host ? members?.find(m => m.id !== host)?.id : host;
}

export function packRest(joints, p, q) {
  return [...joints,p.x,p.y,p.z,q.x,q.y,q.z,q.w].map(n => Math.round(n * MM));
}

export function validRest(a) {
  if (!Array.isArray(a) || a.length !== VALUES) return false;
  if (!a.every((n,i) => Number.isInteger(n) && Math.abs(n) <= (i < VALUES-4 ? 512*MM : MM))) return false;
  // One connected body, with a unit quaternion for the dropped gun.
  for (let i=3;i<JOINT_VALUES;i++) if (Math.abs(a[i]-a[i%3]) > 3*MM) return false;
  return Math.abs(Math.hypot(...a.slice(-4)) / MM - 1) < 0.002;
}

export function unpackRest(a, joints, p, q) {
  for (let i=0;i<JOINT_VALUES;i++) joints[i] = a[i] / MM;
  p.set(a[39]/MM,a[40]/MM,a[41]/MM);
  q.set(a[42]/MM,a[43]/MM,a[44]/MM,a[45]/MM).normalize();
}
