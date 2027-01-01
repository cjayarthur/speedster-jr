import * as THREE from 'three';
import { TUNING } from '../config/tuning';

export type DeformZone = 'FL' | 'FC' | 'FR' | 'SL' | 'SR' | 'REAR';
export type EngineStage = 'HEALTHY' | 'MODERATE' | 'CRITICAL' | 'WRECKED';

interface CachedDeformMesh {
  mesh: THREE.Mesh;
  basePositions: Float32Array;
  baseColors: Float32Array;
  cabinMin: THREE.Vector3;
  cabinMax: THREE.Vector3;
}

export interface DamageableVehicleState {
  id: string;
  position: THREE.Vector3;
  heading: number;
  halfExtents: THREE.Vector3;
  deformableMeshes: THREE.Mesh[];
  detachedParts: Set<string>;
  engineHealth: number;
  engineStage: EngineStage;
  powerMultiplier: number;
  steeringPull: number;
  hudGlitchIntensity: number;
  onDetachPart?: (partName: string, ejectVelWorld: THREE.Vector3) => void;
  onEngineStageChange?: (stage: EngineStage) => void;
}

const BARE_METAL_COLOR = new THREE.Color(0x8c929c);

/**
 * 6-Zone Mesh Vertex Deformation, Bare-Metal Paint Scuffing & 4-Stage Engine Health System:
 * - Deforms body panel vertices inward within DEFORM_RADIUS while protecting the cabin cage
 * - Scuffs paint vertex colors toward bare brushed steel on scraped/crumpled panels
 * - Detaches bumpers, mirrors, hood & front wheels above impulse thresholds
 * - Tracks 4-Stage Engine Health (HEALTHY -> MODERATE -> CRITICAL -> WRECKED)
 *   driving power loss, steering pull, and reactive HUD speedometer glitch jitter!
 */
export class CrashPhysics {
  private readonly deformCache = new Map<string, CachedDeformMesh[]>();

  private readonly _localPoint = new THREE.Vector3();
  private readonly _localDir = new THREE.Vector3();
  private readonly _worldQuat = new THREE.Quaternion();
  private readonly _invWorldQuat = new THREE.Quaternion();
  private readonly _vert = new THREE.Vector3();
  private readonly _baseVert = new THREE.Vector3();
  private readonly _disp = new THREE.Vector3();
  private readonly _tmpColor = new THREE.Color();
  private readonly _headingQuat = new THREE.Quaternion();
  private readonly _yAxis = new THREE.Vector3(0, 1, 0);

  public registerVehicle(v: DamageableVehicleState): void {
    const entries: CachedDeformMesh[] = [];
    for (const mesh of v.deformableMeshes) {
      const geo = mesh.geometry as THREE.BufferGeometry;
      const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
      if (!posAttr) continue;

      const basePositions = new Float32Array(posAttr.array.length);
      basePositions.set(posAttr.array);

      let colorAttr = geo.getAttribute('color') as THREE.BufferAttribute | undefined;
      if (!colorAttr) {
        const colors = new Float32Array(posAttr.count * 3).fill(1.0);
        colorAttr = new THREE.BufferAttribute(colors, 3);
        geo.setAttribute('color', colorAttr);
      }
      const baseColors = new Float32Array(colorAttr.array.length);
      baseColors.set(colorAttr.array);

      geo.computeBoundingBox();
      const box = geo.boundingBox ?? new THREE.Box3();
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const cabinMin = new THREE.Vector3(center.x - size.x * 0.36, center.y + size.y * 0.10, center.z - size.z * 0.24);
      const cabinMax = new THREE.Vector3(center.x + size.x * 0.36, center.y + size.y * 0.55, center.z + size.z * 0.22);

      entries.push({ mesh, basePositions, baseColors, cabinMin, cabinMax });
    }
    this.deformCache.set(v.id, entries);
  }

  public resetVehicleDamage(v: DamageableVehicleState): void {
    const entries = this.deformCache.get(v.id);
    if (entries) {
      for (const entry of entries) {
        const geo = entry.mesh.geometry as THREE.BufferGeometry;
        const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
        const colAttr = geo.getAttribute('color') as THREE.BufferAttribute | undefined;
        (posAttr.array as Float32Array).set(entry.basePositions);
        posAttr.needsUpdate = true;
        if (colAttr) {
          (colAttr.array as Float32Array).set(entry.baseColors);
          colAttr.needsUpdate = true;
        }
        geo.computeVertexNormals();
      }
    }

    v.engineHealth = TUNING.ENGINE_HEALTH_MAX;
    v.engineStage = 'HEALTHY';
    v.powerMultiplier = 1.0;
    v.steeringPull = 0;
    v.hudGlitchIntensity = 0;
    v.detachedParts.clear();
    v.onEngineStageChange?.('HEALTHY');
  }

  public classifyZone(v: DamageableVehicleState, worldPoint: THREE.Vector3): DeformZone {
    this._localPoint.subVectors(worldPoint, v.position);
    this._headingQuat.setFromAxisAngle(this._yAxis, -v.heading);
    this._localPoint.applyQuaternion(this._headingQuat);

    const zRatio = this._localPoint.z / Math.max(v.halfExtents.z, 0.1);
    const xRatio = this._localPoint.x / Math.max(v.halfExtents.x, 0.1);
    if (zRatio > 0.35) return xRatio > 0.38 ? 'FR' : xRatio < -0.38 ? 'FL' : 'FC';
    if (zRatio < -0.40) return 'REAR';
    return xRatio >= 0 ? 'SR' : 'SL';
  }

  /**
   * Applies impact impulse (kg*m/s) -> 6-zone vertex crumple, bare-metal scuffing,
   * panel detachment, and 4-stage engine health degradation.
   * Returns true if engine health hit 0 (WRECKED).
   */
  public applyImpactDamage(
    v: DamageableVehicleState,
    worldPoint: THREE.Vector3,
    inwardNormal: THREE.Vector3,
    impulseKgMs: number
  ): boolean {
    if (impulseKgMs < TUNING.SCRAPE_MIN_IMPULSE) return false;

    const zone = this.classifyZone(v, worldPoint);
    this.deformVehicleMesh(v, worldPoint, inwardNormal, impulseKgMs);

    const zoneMult: Record<DeformZone, number> = {
      FC: 1.35, FL: 1.15, FR: 1.15, SL: 0.75, SR: 0.75, REAR: 0.60
    };
    v.engineHealth = Math.max(0, v.engineHealth - (impulseKgMs / 460) * zoneMult[zone]);

    if (impulseKgMs >= TUNING.MEDIUM_SLAM_IMPULSE) {
      if (zone === 'FC' || zone === 'FL' || zone === 'FR') this.tryDetach(v, 'front_bumper', inwardNormal, impulseKgMs);
      else if (zone === 'REAR') this.tryDetach(v, 'rear_bumper', inwardNormal, impulseKgMs);
      else if (zone === 'SL') this.tryDetach(v, 'mirror_left', inwardNormal, impulseKgMs);
      else if (zone === 'SR') this.tryDetach(v, 'mirror_right', inwardNormal, impulseKgMs);
    }

    if (impulseKgMs >= TUNING.SUSPENSION_BEND_IMPULSE && (zone === 'FL' || zone === 'FR')) {
      v.steeringPull = THREE.MathUtils.clamp(v.steeringPull + (zone === 'FL' ? -0.06 : 0.06), -0.18, 0.18);
      this.tryDetach(v, 'hood', inwardNormal, impulseKgMs);
    }

    if (impulseKgMs >= TUNING.WHEEL_DETACH_IMPULSE) {
      if (zone === 'FL') this.tryDetach(v, 'wheel_FL', inwardNormal, impulseKgMs);
      if (zone === 'FR') this.tryDetach(v, 'wheel_FR', inwardNormal, impulseKgMs);
    }

    if (v.engineHealth <= 0) {
      v.engineStage = 'WRECKED';
      v.powerMultiplier = 0;
      v.hudGlitchIntensity = 1.0;
      v.onEngineStageChange?.('WRECKED');
      return true;
    }

    const nextStage: EngineStage =
      v.engineHealth >= TUNING.ENGINE_STAGE_HEALTHY_MIN ? 'HEALTHY'
      : v.engineHealth >= TUNING.ENGINE_STAGE_MODERATE_MIN ? 'MODERATE'
      : 'CRITICAL';

    if (nextStage !== v.engineStage) {
      v.engineStage = nextStage;
      v.onEngineStageChange?.(nextStage);
    }
    v.powerMultiplier =
      nextStage === 'HEALTHY' ? 1.0
      : nextStage === 'MODERATE' ? TUNING.ENGINE_POWER_MODERATE
      : TUNING.ENGINE_POWER_CRITICAL;
    v.hudGlitchIntensity =
      nextStage === 'HEALTHY' ? 0
      : nextStage === 'MODERATE' ? 0.15
      : 0.88;

    return false;
  }

  private tryDetach(v: DamageableVehicleState, partName: string, inwardDir: THREE.Vector3, impulse: number): void {
    if (v.detachedParts.has(partName)) return;
    v.detachedParts.add(partName);
    const ejectVel = inwardDir
      .clone()
      .negate()
      .multiplyScalar(Math.min(18, impulse * 0.0011))
      .add(new THREE.Vector3(0, 4.8, 0));
    v.onDetachPart?.(partName, ejectVel);
  }

  private deformVehicleMesh(
    v: DamageableVehicleState,
    worldPoint: THREE.Vector3,
    worldInwardDir: THREE.Vector3,
    impulse: number
  ): void {
    const entries = this.deformCache.get(v.id);
    if (!entries?.length) return;
    const rawStrength = Math.min(impulse * TUNING.DEFORM_INTENSITY, TUNING.MAX_DEFORM_DEPTH);
    if (rawStrength < 0.014) return;

    const radiusSq = TUNING.DEFORM_RADIUS * TUNING.DEFORM_RADIUS;
    for (const entry of entries) {
      const { mesh, basePositions, cabinMin, cabinMax } = entry;
      mesh.updateWorldMatrix(true, false);
      this._localPoint.copy(worldPoint);
      mesh.worldToLocal(this._localPoint);

      mesh.getWorldQuaternion(this._worldQuat);
      this._invWorldQuat.copy(this._worldQuat).invert();
      this._localDir.copy(worldInwardDir).applyQuaternion(this._invWorldQuat).normalize();

      const geo = mesh.geometry as THREE.BufferGeometry;
      const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
      const colAttr = geo.getAttribute('color') as THREE.BufferAttribute | undefined;
      let modified = false;

      for (let i = 0; i < posAttr.count; i++) {
        this._vert.fromBufferAttribute(posAttr, i);
        const distSq = this._vert.distanceToSquared(this._localPoint);
        if (distSq > radiusSq) continue;

        const t = 1 - Math.sqrt(distSq) / TUNING.DEFORM_RADIUS;
        let weight = t * t * (3 - 2 * t);
        if (
          this._vert.x >= cabinMin.x && this._vert.x <= cabinMax.x &&
          this._vert.y >= cabinMin.y && this._vert.y <= cabinMax.y &&
          this._vert.z >= cabinMin.z && this._vert.z <= cabinMax.z
        ) {
          weight *= TUNING.CABIN_PROTECTION_SCALE;
        }

        const crinkle = 1 + 0.14 * Math.sin(this._vert.x * 19 + this._vert.z * 23);
        this._vert.addScaledVector(this._localDir, rawStrength * weight * crinkle);

        this._baseVert.set(basePositions[i * 3], basePositions[i * 3 + 1], basePositions[i * 3 + 2]);
        this._disp.subVectors(this._vert, this._baseVert);
        if (this._disp.length() > TUNING.MAX_DEFORM_DEPTH) {
          this._disp.setLength(TUNING.MAX_DEFORM_DEPTH);
          this._vert.copy(this._baseVert).add(this._disp);
        }
        posAttr.setXYZ(i, this._vert.x, this._vert.y, this._vert.z);

        if (colAttr && weight > 0.22) {
          this._tmpColor.fromBufferAttribute(colAttr, i);
          this._tmpColor.lerp(BARE_METAL_COLOR, Math.min(1, weight * 0.78));
          colAttr.setXYZ(i, this._tmpColor.r, this._tmpColor.g, this._tmpColor.b);
        }
        modified = true;
      }

      if (modified) {
        posAttr.needsUpdate = true;
        if (colAttr) colAttr.needsUpdate = true;
        geo.computeVertexNormals();
      }
    }
  }
}
