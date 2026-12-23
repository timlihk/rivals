// Copies the methods of a helper class onto a target class, so code split out of main.js stays
// callable as game.<method>() (tools, steps and other modules use those names).
export function mixin(Target, Part) {
  for (const k of Object.getOwnPropertyNames(Part.prototype)) {
    if (k !== 'constructor') Object.defineProperty(Target.prototype, k, Object.getOwnPropertyDescriptor(Part.prototype, k));
  }
}
