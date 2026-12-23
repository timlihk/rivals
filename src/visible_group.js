import { Group } from 'three';

// Only for switchable, presentation-only subtrees. Three updates matrices even
// below a hidden parent. The next visible update must include any motion of
// ancestors while hidden, including when a parent has matrixAutoUpdate off.
export function updateVisibleGroup(force) {
  if (!this.visible) {
    this.matrixWorldNeedsUpdate = true;
    return;
  }
  Group.prototype.updateMatrixWorld.call(this, force);
}
