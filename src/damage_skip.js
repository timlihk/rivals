// Colliders a vehicle prefab adds are flagged noMarks: building damage (src/damage_marks.js) never lands on a
// parked car or truck, whose own look owns its damage. Bullet decals and the destructible-car code are unchanged.
export function withoutMarks(b, build) {
  const list = b && Array.isArray(b.colliders) ? b.colliders : null;
  const n = list ? list.length : 0;
  const out = build();
  if (list) for (let i = n; i < list.length; i++) if (list[i]) list[i].noMarks = true;
  return out;
}
