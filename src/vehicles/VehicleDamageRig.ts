import * as THREE from 'three';
import { PoolManager } from '../systems/PoolManager';

/**
 * Manages detachable vehicle panels (hood, front/rear bumpers, mirrors, wheel hubs)
 * and routes detached meshes directly into the zero-allocation PoolManager.
 */
export class VehicleDamageRig {
  public readonly detachableParts: Map<string, THREE.Object3D>;
  private readonly _tmpPos = new THREE.Vector3();
  private readonly _tmpQuat = new THREE.Quaternion();

  constructor(detachableParts: Map<string, THREE.Object3D>) {
    this.detachableParts = detachableParts;
  }

  public detachPartToPool(
    partName: string,
    ejectVel: THREE.Vector3,
    pool: PoolManager,
    floorY: number
  ): void {
    const obj = this.detachableParts.get(partName);
    if (!obj || !obj.visible) return;

    obj.updateWorldMatrix(true, false);
    obj.getWorldPosition(this._tmpPos);
    obj.getWorldQuaternion(this._tmpQuat);
    obj.visible = false;

    let meshToLaunch: THREE.Mesh | null = obj instanceof THREE.Mesh ? obj : null;
    if (!meshToLaunch) {
      obj.traverse((child) => {
        if (!meshToLaunch && child instanceof THREE.Mesh) meshToLaunch = child;
      });
    }
    if (meshToLaunch) {
      pool.spawnDetachedPart(meshToLaunch, this._tmpPos, this._tmpQuat, ejectVel, floorY);
    }
  }

  public restoreAllParts(): void {
    for (const part of this.detachableParts.values()) {
      part.visible = true;
    }
  }
}
