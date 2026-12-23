// Arena coordinates and velocities are bounded. Fixed-arity lengths avoid a variadic
// Math.hypot call for every movement, separation and aim update on the host.
export function length2(x, z) { return Math.sqrt(x * x + z * z); }
export function length3(x, y, z) { return Math.sqrt(x * x + y * y + z * z); }
