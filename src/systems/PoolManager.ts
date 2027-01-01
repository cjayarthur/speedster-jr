import * as THREE from 'three';
import { TUNING } from '../config/tuning';
import { COLLISION_MASKS } from './CollisionMatrix';

export type PropMaterialKind = 'WOOD' | 'METAL' | 'GLASS' | 'PLASTIC';

interface SparkSlot {
  active: boolean;
  age: number;
  lifetime: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  scale: number;
}

interface DebrisSlot {
  active: boolean;
  age: number;
  lifetime: number;
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  angVel: THREE.Vector3;
  baseScale: THREE.Vector3;
  floorY: number;
  collisionMask: number;
}

/**
 * Zero-Allocation Runtime Pool Manager:
 * Pre-allocates instanced spark ribbons, shattered destructible prop chunks,
 * and detached vehicle body panels (bumper, hood, mirrors, wheels).
 * All debris uses COLLISION_MASKS.DEBRIS (road & solid walls only — never snags car wheels).
 */
export class PoolManager {
  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly sparks: SparkSlot[] = [];
  private sparkCursor = 0;

  private readonly debrisSlots: DebrisSlot[] = [];
  private debrisCursor = 0;
  private readonly defaultChunkGeo: THREE.BoxGeometry;
  private readonly propMaterials: Record<PropMaterialKind, THREE.MeshStandardMaterial>;

  private readonly _dummyObj = new THREE.Object3D();
  private readonly _lookTarget = new THREE.Vector3();

  constructor(scene: THREE.Scene, isMobile = false) {
    const maxSparks = isMobile ? 120 : TUNING.MAX_ACTIVE_SPARKS;
    const maxDebris = isMobile ? 36 : TUNING.MAX_ACTIVE_DEBRIS;

    // 1. Pre-allocate Instanced Spark Ribbons (single draw call)
    const sparkGeo = new THREE.BoxGeometry(0.04, 0.04, 0.48);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffb84d,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, maxSparks);
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sparkMesh.frustumCulled = false;

    const zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < maxSparks; i++) {
      this.sparkMesh.setMatrixAt(i, zeroMatrix);
      this.sparks.push({
        active: false,
        age: 0,
        lifetime: 0.35,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        scale: 1
      });
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    scene.add(this.sparkMesh);

    // 2. Pre-allocate Pooled Debris & Detached Panel Slots
    this.defaultChunkGeo = new THREE.BoxGeometry(0.30, 0.14, 0.38);
    this.propMaterials = {
      WOOD: new THREE.MeshStandardMaterial({ color: 0x9b6b3f, roughness: 0.88, metalness: 0.05 }),
      METAL: new THREE.MeshStandardMaterial({ color: 0x707882, roughness: 0.42, metalness: 0.82 }),
      GLASS: new THREE.MeshPhysicalMaterial({
        color: 0xbce6ff,
        roughness: 0.08,
        metalness: 0.1,
        transparent: true,
        opacity: 0.72
      }),
      PLASTIC: new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.48, metalness: 0.05 })
    };

    for (let i = 0; i < maxDebris; i++) {
      const mesh = new THREE.Mesh(this.defaultChunkGeo, this.propMaterials.WOOD);
      mesh.visible = false;
      scene.add(mesh);
      this.debrisSlots.push({
        active: false,
        age: 0,
        lifetime: TUNING.DEBRIS_LIFETIME_SEC,
        mesh,
        vel: new THREE.Vector3(),
        angVel: new THREE.Vector3(),
        baseScale: new THREE.Vector3(1, 1, 1),
        floorY: 0,
        collisionMask: COLLISION_MASKS.DEBRIS
      });
    }
  }

  public spawnSparkRibbon(point: THREE.Vector3, normal: THREE.Vector3, intensity = 1.0): void {
    const count = Math.min(28, Math.max(5, Math.round(intensity * 11)));
    for (let i = 0; i < count; i++) {
      const slot = this.sparks[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % this.sparks.length;

      slot.active = true;
      slot.age = 0;
      slot.lifetime = 0.22 + Math.random() * 0.28;
      slot.pos.copy(point);
      slot.scale = 0.7 + Math.random() * 0.9 * Math.min(intensity, 1.8);

      const speed = (6 + Math.random() * 14) * Math.min(intensity, 1.8);
      slot.vel.set(
        normal.x * speed + (Math.random() - 0.5) * 9,
        Math.abs(normal.y) * speed * 0.5 + 2.5 + Math.random() * 6.5,
        normal.z * speed + (Math.random() - 0.5) * 9
      );
    }
  }

  public spawnPropShatter(
    point: THREE.Vector3,
    carVelocity: THREE.Vector3,
    kind: PropMaterialKind,
    count = 6,
    floorY = 0
  ): void {
    const mat = this.propMaterials[kind];
    for (let i = 0; i < count; i++) {
      const slot = this.claimDebrisSlot();
      slot.mesh.geometry = this.defaultChunkGeo;
      slot.mesh.material = mat;
      slot.mesh.position.set(
        point.x + (Math.random() - 0.5) * 0.7,
        point.y + Math.random() * 0.5,
        point.z + (Math.random() - 0.5) * 0.7
      );
      slot.mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      slot.baseScale.set(0.6 + Math.random() * 0.9, 0.5 + Math.random() * 0.8, 0.6 + Math.random() * 1.1);
      slot.mesh.scale.copy(slot.baseScale);
      slot.mesh.visible = true;

      slot.vel.copy(carVelocity).multiplyScalar(0.55);
      slot.vel.x += (Math.random() - 0.5) * 11;
      slot.vel.y += 3.5 + Math.random() * 6.5;
      slot.vel.z += (Math.random() - 0.5) * 11;
      slot.angVel.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
      slot.floorY = floorY;
      slot.lifetime = TUNING.DEBRIS_LIFETIME_SEC;
    }
  }

  public spawnDetachedPart(
    sourceMesh: THREE.Mesh,
    worldPos: THREE.Vector3,
    worldQuat: THREE.Quaternion,
    ejectVelocity: THREE.Vector3,
    floorY = 0
  ): void {
    const slot = this.claimDebrisSlot();
    slot.mesh.geometry = sourceMesh.geometry;
    slot.mesh.material = sourceMesh.material;
    slot.mesh.position.copy(worldPos);
    slot.mesh.quaternion.copy(worldQuat);
    slot.baseScale.copy(sourceMesh.scale);
    slot.mesh.scale.copy(slot.baseScale);
    slot.mesh.visible = true;

    slot.vel.copy(ejectVelocity);
    slot.angVel.set((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10);
    slot.floorY = floorY;
    slot.lifetime = TUNING.DEBRIS_LIFETIME_SEC + 1.0;
  }

  public update(dt: number): void {
    let sparksDirty = false;
    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i];
      if (!s.active) continue;
      sparksDirty = true;

      s.age += dt;
      if (s.age >= s.lifetime) {
        s.active = false;
        this._dummyObj.scale.set(0, 0, 0);
        this._dummyObj.updateMatrix();
        this.sparkMesh.setMatrixAt(i, this._dummyObj.matrix);
        continue;
      }

      s.vel.y += TUNING.GRAVITY * 0.55 * dt;
      s.pos.addScaledVector(s.vel, dt);

      const fade = 1 - s.age / s.lifetime;
      this._dummyObj.position.copy(s.pos);
      this._lookTarget.copy(s.pos).add(s.vel);
      this._dummyObj.lookAt(this._lookTarget);
      this._dummyObj.scale.set(fade * s.scale, fade * s.scale, fade * s.scale * 1.4);
      this._dummyObj.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this._dummyObj.matrix);
    }
    if (sparksDirty) this.sparkMesh.instanceMatrix.needsUpdate = true;

    for (const d of this.debrisSlots) {
      if (!d.active) continue;
      d.age += dt;
      if (d.age >= d.lifetime) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }

      d.vel.y += TUNING.GRAVITY * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      d.mesh.rotation.x += d.angVel.x * dt;
      d.mesh.rotation.y += d.angVel.y * dt;
      d.mesh.rotation.z += d.angVel.z * dt;

      if (d.mesh.position.y < d.floorY + 0.1) {
        d.mesh.position.y = d.floorY + 0.1;
        d.vel.y = Math.abs(d.vel.y) * 0.35;
        d.vel.x *= 0.72;
        d.vel.z *= 0.72;
        d.angVel.multiplyScalar(0.75);
      }

      const remaining = d.lifetime - d.age;
      if (remaining < TUNING.DEBRIS_FADE_SEC) {
        const f = Math.max(0, remaining / TUNING.DEBRIS_FADE_SEC);
        d.mesh.scale.copy(d.baseScale).multiplyScalar(f);
      }
    }
  }

  private claimDebrisSlot(): DebrisSlot {
    const slot = this.debrisSlots[this.debrisCursor];
    this.debrisCursor = (this.debrisCursor + 1) % this.debrisSlots.length;
    slot.active = true;
    slot.age = 0;
    return slot;
  }
}
