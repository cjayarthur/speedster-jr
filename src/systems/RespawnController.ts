import * as THREE from 'three';
import {
  WRECK_IMPULSE_THRESHOLD,
  WRECK_HOLD_SEC,
  UPSIDE_DOWN_UP_Y_THRESHOLD,
  UPSIDE_DOWN_TIMEOUT_SEC,
  KILL_PLANE_OFFSET,
  STUCK_SPEED_THRESHOLD,
  STUCK_TIMEOUT_SEC,
  MANUAL_RESET_COOLDOWN_SEC,
  WRONG_WAY_DOT_THRESHOLD,
  WRONG_WAY_WARN_SEC,
  WRONG_WAY_RESPAWN_SEC,
  WRONG_WAY_MAX_DIST,
  RESPAWN_GHOST_SEC,
  RESPAWN_ROLLING_SPEED,
  SAFE_SPLINE_FALLBACK_OFFSET,
  RESPAWN_ELEVATION_OFFSET,
  WRECK_NITRO_PENALTY
} from '../config/tuning';
import { COLLISION_MASKS, CollisionLayer, maskCollidesWith } from './CollisionMatrix';

export type RecoveryState = 'DRIVING' | 'WRECKED' | 'RESPAWNING' | 'GHOST_RECOVERY';

export type RecoveryReason =
  | 'HARD_IMPACT'
  | 'CLIFF_FALL'
  | 'BAD_LANDING'
  | 'UPSIDE_DOWN'
  | 'STUCK'
  | 'WRONG_WAY'
  | 'MANUAL_RESET'
  | 'KNOCKDOWN';

export interface RespawnHooks {
  onWrongWayWarning?: (active: boolean, elapsedSec: number) => void;
  onWreckStart?: (vehicleId: string, reason: RecoveryReason, isPlayer: boolean) => void;
  onRespawnComplete?: (vehicleId: string, reason: RecoveryReason, isPlayer: boolean) => void;
}

export interface VehicleRecoveryRecord {
  id: string;
  isPlayer: boolean;
  vehicle: any; // PlayerCar | AIRacer
  state: RecoveryState;
  collisionMask: number;
  lastSafeSplineT: number;
  lastSafeLateral: number;
  wreckTimer: number;
  ghostTimer: number;
  stuckTimer: number;
  upsideDownTimer: number;
  wrongWayTimer: number;
  wrongWayDist: number;
  wrongWayWarnActive: boolean;
  manualResetCooldown: number;
  lastReason: RecoveryReason;
}

/**
 * Modular Respawn & Track Recovery State Machine for Player Hellcat & all AI Rivals.
 * States: DRIVING -> WRECKED -> RESPAWNING -> GHOST_RECOVERY -> DRIVING
 */
export class RespawnController {
  private track: any;
  private hooks: RespawnHooks;
  private records = new Map<string, VehicleRecoveryRecord>();
  private tmpUp = new THREE.Vector3();

  constructor(track: any, hooks: RespawnHooks = {}) {
    this.track = track;
    this.hooks = hooks;
  }

  setTrack(newTrack: any) {
    this.track = newTrack;
    for (const rec of this.records.values()) {
      this.resetRecord(rec, 0.03, rec.isPlayer ? -2.5 : (rec.vehicle.laneOffset || 0));
    }
  }

  registerVehicle(id: string, vehicle: any, isPlayer: boolean) {
    const rec: VehicleRecoveryRecord = {
      id,
      isPlayer,
      vehicle,
      state: 'DRIVING',
      collisionMask: COLLISION_MASKS.DRIVING,
      lastSafeSplineT: vehicle.trackT ?? 0.03,
      lastSafeLateral: isPlayer ? -2.5 : (vehicle.laneOffset ?? 0),
      wreckTimer: 0,
      ghostTimer: 0,
      stuckTimer: 0,
      upsideDownTimer: 0,
      wrongWayTimer: 0,
      wrongWayDist: 0,
      wrongWayWarnActive: false,
      manualResetCooldown: 0,
      lastReason: 'MANUAL_RESET'
    };
    this.records.set(id, rec);
    return rec;
  }

  resetAll() {
    for (const rec of this.records.values()) {
      this.resetRecord(rec, rec.isPlayer ? 0.03 : (rec.vehicle.startT ?? 0.036), rec.isPlayer ? -2.5 : (rec.vehicle.laneOffset ?? 0));
    }
  }

  private resetRecord(rec: VehicleRecoveryRecord, safeT: number, safeLat: number) {
    rec.state = 'DRIVING';
    rec.collisionMask = COLLISION_MASKS.DRIVING;
    rec.lastSafeSplineT = safeT;
    rec.lastSafeLateral = safeLat;
    rec.wreckTimer = 0;
    rec.ghostTimer = 0;
    rec.stuckTimer = 0;
    rec.upsideDownTimer = 0;
    rec.wrongWayTimer = 0;
    rec.wrongWayDist = 0;
    rec.manualResetCooldown = 0;
    if (rec.wrongWayWarnActive && rec.isPlayer) {
      rec.wrongWayWarnActive = false;
      this.hooks.onWrongWayWarning?.(false, 0);
    }
    this.applyGhostVisual(rec.vehicle.visual, false, 1.0);
  }

  getRecord(id: string): VehicleRecoveryRecord | undefined {
    return this.records.get(id);
  }

  canCollideWith(id: string, layer: number): boolean {
    const rec = this.records.get(id);
    if (!rec) return true;
    return maskCollidesWith(rec.collisionMask, layer);
  }

  isWrecked(id: string): boolean {
    return this.records.get(id)?.state === 'WRECKED';
  }

  isGhost(id: string): boolean {
    return this.records.get(id)?.state === 'GHOST_RECOVERY';
  }

  /**
   * Evaluates a collision against a SOLID_HAZARD or TRAFFIC vehicle.
   * Only steep frontal impacts above WRECK_IMPULSE_THRESHOLD trigger a wreck;
   * shallow glancing wall scrapes only spark & scrub speed.
   */
  reportHardImpact(id: string, impactSpeedMs: number, impactNormal: THREE.Vector3, isTrafficOrSolid = true): boolean {
    const rec = this.records.get(id);
    if (!rec || rec.state === 'WRECKED' || rec.state === 'RESPAWNING') return false;
    if (!isTrafficOrSolid) return false;

    const v = rec.vehicle;
    const fwdX = Math.sin(v.heading);
    const fwdZ = Math.cos(v.heading);
    // Frontal alignment: -1 = dead head-on into normal, 0 = parallel wall scrape
    const frontalDot = -(fwdX * impactNormal.x + fwdZ * impactNormal.z);

    if (impactSpeedMs >= WRECK_IMPULSE_THRESHOLD && frontalDot > 0.45) {
      this.triggerWreck(id, 'HARD_IMPACT');
      return true;
    }
    return false;
  }

  /**
   * Transitions a vehicle into WRECKED state (brief camera hold + sparks before recovery).
   */
  triggerWreck(id: string, reason: RecoveryReason) {
    const rec = this.records.get(id);
    if (!rec || rec.state === 'WRECKED' || rec.state === 'RESPAWNING') return;

    rec.state = 'WRECKED';
    rec.collisionMask = COLLISION_MASKS.WRECKED;
    rec.wreckTimer = rec.isPlayer ? WRECK_HOLD_SEC : 2.4;
    rec.lastReason = reason;

    if (rec.isPlayer) {
      if (rec.wrongWayWarnActive) {
        rec.wrongWayWarnActive = false;
        this.hooks.onWrongWayWarning?.(false, 0);
      }
      // Nitro economy rule: cancel active burn & reset combo, preserve banked Nitro (minus tunable penalty)
      if (rec.vehicle.nitroSystem) {
        rec.vehicle.nitroSystem.cancel();
        rec.vehicle.nitroSystem.resetCombo();
        if (WRECK_NITRO_PENALTY > 0) {
          rec.vehicle.nitroSystem.fuel = Math.max(0, rec.vehicle.nitroSystem.fuel - WRECK_NITRO_PENALTY);
        }
      }
      rec.vehicle.velocity.multiplyScalar(0.28);
      rec.vehicle.wreckTimer = WRECK_HOLD_SEC;
    }

    this.hooks.onWreckStart?.(id, reason, rec.isPlayer);
  }

  /**
   * Manual instant-reset (R key / mobile RESET button) with 3-second cooldown.
   */
  requestManualReset(id: string, obstacles: { position: THREE.Vector3 }[]): boolean {
    const rec = this.records.get(id);
    if (!rec || rec.manualResetCooldown > 0 || rec.state === 'RESPAWNING') return false;
    rec.manualResetCooldown = MANUAL_RESET_COOLDOWN_SEC;
    rec.lastReason = 'MANUAL_RESET';
    if (rec.isPlayer && rec.vehicle.nitroSystem) {
      rec.vehicle.nitroSystem.cancel();
      rec.vehicle.nitroSystem.resetCombo();
    }
    this.executeSafeRespawn(rec, obstacles);
    return true;
  }

  /**
   * Main per-frame recovery tick for both Player Hellcat and all AI Rivals.
   */
  update(
    dt: number,
    elapsed: number,
    canDrive: boolean,
    playerInput: { throttle: number; brake: number; handbrake: boolean },
    allDynamicVehicles: { id?: string; position: THREE.Vector3 }[]
  ) {
    if (!canDrive) return;

    for (const rec of this.records.values()) {
      const v = rec.vehicle;
      if (rec.manualResetCooldown > 0) {
        rec.manualResetCooldown = Math.max(0, rec.manualResetCooldown - dt);
      }

      // -----------------------------------------------------------------------
      // STATE: WRECKED -> Hold camera briefly on wreck, then snap to RESPAWNING
      // -----------------------------------------------------------------------
      if (rec.state === 'WRECKED') {
        rec.wreckTimer -= dt;
        if (rec.wreckTimer <= 0) {
          rec.state = 'RESPAWNING';
          this.executeSafeRespawn(rec, allDynamicVehicles);
        }
        continue;
      }

      // -----------------------------------------------------------------------
      // STATE: GHOST_RECOVERY -> Semi-transparent blinking invulnerability
      // -----------------------------------------------------------------------
      if (rec.state === 'GHOST_RECOVERY') {
        rec.ghostTimer -= dt;
        const blinkAlpha = 0.38 + 0.32 * Math.abs(Math.sin(elapsed * 14.0));
        this.applyGhostVisual(v.visual, true, blinkAlpha);

        if (rec.ghostTimer <= 0) {
          rec.state = 'DRIVING';
          rec.collisionMask = COLLISION_MASKS.DRIVING;
          this.applyGhostVisual(v.visual, false, 1.0);
        }
      }

      // -----------------------------------------------------------------------
      // TRACKING & TRIGGERS (Active during DRIVING and GHOST_RECOVERY)
      // -----------------------------------------------------------------------
      const closest = this.track.getClosestSample(v.position);
      const isAirborne = !!v.isAirborne;

      // 1. Out-of-Bounds Kill Plane Check (trackFloorY - 25m)
      if (v.position.y < closest.groundY + KILL_PLANE_OFFSET) {
        this.triggerWreck(rec.id, 'CLIFF_FALL');
        continue;
      }

      // 2. Upside-Down Roll Check (chassis local up.y < 0.25 for > 1.5s)
      if (v.visual?.bodyGroup) {
        this.tmpUp.set(0, 1, 0).applyQuaternion(v.visual.bodyGroup.quaternion);
        if (!isAirborne && this.tmpUp.y < UPSIDE_DOWN_UP_Y_THRESHOLD) {
          rec.upsideDownTimer += dt;
          if (rec.upsideDownTimer >= UPSIDE_DOWN_TIMEOUT_SEC) {
            rec.upsideDownTimer = 0;
            this.triggerWreck(rec.id, 'UPSIDE_DOWN');
            continue;
          }
        } else {
          rec.upsideDownTimer = 0;
        }
      }

      // 3. Wrong-Way Detector (Player primarily; ignores airborne barrel rolls & < 1s reverse)
      let isMovingWrongWay = false;
      if (rec.isPlayer && !isAirborne && v.speed > 4.0) {
        const vx = v.velocity.x / v.speed;
        const vz = v.velocity.z / v.speed;
        const dirDot = vx * closest.tangent.x + vz * closest.tangent.z;
        const fwdDot = Math.sin(v.heading) * closest.tangent.x + Math.cos(v.heading) * closest.tangent.z;

        // Only count as wrong-way if moving backward along spline AND not a brief reverse-out
        if (dirDot < WRONG_WAY_DOT_THRESHOLD && fwdDot < 0.15) {
          isMovingWrongWay = true;
          rec.wrongWayTimer += dt;
          rec.wrongWayDist += v.speed * dt;

          if (rec.wrongWayTimer >= WRONG_WAY_WARN_SEC) {
            if (!rec.wrongWayWarnActive) {
              rec.wrongWayWarnActive = true;
            }
            this.hooks.onWrongWayWarning?.(true, rec.wrongWayTimer);
          }

          if (rec.wrongWayTimer >= WRONG_WAY_RESPAWN_SEC || rec.wrongWayDist >= WRONG_WAY_MAX_DIST) {
            rec.lastReason = 'WRONG_WAY';
            this.executeSafeRespawn(rec, allDynamicVehicles);
            continue;
          }
        }
      }

      if (!isMovingWrongWay) {
        rec.wrongWayTimer = Math.max(0, rec.wrongWayTimer - dt * 2.5);
        rec.wrongWayDist = Math.max(0, rec.wrongWayDist - dt * 25.0);
        if (rec.wrongWayWarnActive && rec.wrongWayTimer < 0.2) {
          rec.wrongWayWarnActive = false;
          this.hooks.onWrongWayWarning?.(false, 0);
        }
      }

      // 4. Last Safe Ground Checkpoint Tracker
      // ONLY record when grounded on valid drivable road, not on a cliff lip, and not wrong-way!
      const onCliffZone = this.track.isInCliffZone ? this.track.isInCliffZone(closest.t) : false;
      const onRoad = Math.abs(closest.lateral) < this.track.halfWidth - 2.0;
      if (!isAirborne && onRoad && !onCliffZone && !isMovingWrongWay && rec.upsideDownTimer === 0) {
        rec.lastSafeSplineT = closest.t;
        rec.lastSafeLateral = THREE.MathUtils.clamp(closest.lateral, -(this.track.halfWidth - 3.5), this.track.halfWidth - 3.5);
      }

      // 5. Stuck / Cannot Move Detection
      if (rec.isPlayer) {
        const tryingToMove = (playerInput.throttle > 0.2 || playerInput.brake > 0.2) && !playerInput.handbrake;
        if (tryingToMove && !isAirborne && v.speed < STUCK_SPEED_THRESHOLD) {
          rec.stuckTimer += dt;
          if (rec.stuckTimer >= STUCK_TIMEOUT_SEC) {
            rec.stuckTimer = 0;
            rec.lastReason = 'STUCK';
            this.executeSafeRespawn(rec, allDynamicVehicles);
            continue;
          }
        } else {
          rec.stuckTimer = Math.max(0, rec.stuckTimer - dt * 2.0);
        }
      } else {
        // AI Rival Stuck Detection (2.5s)
        if (v.wreckedTimer <= 0 && v.speed < STUCK_SPEED_THRESHOLD) {
          rec.stuckTimer += dt;
          if (rec.stuckTimer >= 2.5) {
            rec.stuckTimer = 0;
            rec.lastReason = 'STUCK';
            this.executeSafeRespawn(rec, allDynamicVehicles);
            continue;
          }
        } else {
          rec.stuckTimer = 0;
        }
      }
    }
  }

  /**
   * Places vehicle cleanly on lastSafeSplineT (with cliff fallback & traffic/rival clearance check),
   * zeroes spin, applies snappy rolling start, and enters GHOST_RECOVERY for RESPAWN_GHOST_SEC.
   */
  private executeSafeRespawn(
    rec: VehicleRecoveryRecord,
    allDynamicVehicles: { id?: string; position: THREE.Vector3 }[]
  ) {
    const v = rec.vehicle;

    // Step slightly back along spline if wrecked near a cliff edge or solid obstacle
    let spawnT = rec.lastSafeSplineT;
    if (rec.lastReason === 'CLIFF_FALL' || rec.lastReason === 'HARD_IMPACT' || rec.lastReason === 'BAD_LANDING') {
      spawnT = this.track.closed
        ? ((spawnT - SAFE_SPLINE_FALLBACK_OFFSET + 1) % 1)
        : Math.max(0.03, spawnT - SAFE_SPLINE_FALLBACK_OFFSET);
    }

    const frame = this.track.getFrameAt(spawnT);

    // Traffic & Rival Clearance Check: test candidate lateral lanes so we never spawn inside a truck or rival!
    const candidateLanes = [
      rec.lastSafeLateral,
      0,
      -4.2,
      4.2,
      -7.5,
      7.5
    ];
    let chosenLat = 0;
    const candidatePos = new THREE.Vector3();

    for (const lat of candidateLanes) {
      const clampedLat = THREE.MathUtils.clamp(lat, -(this.track.halfWidth - 3.2), this.track.halfWidth - 3.2);
      candidatePos.copy(frame.point).addScaledVector(frame.right, clampedLat);

      let blocked = false;
      for (const other of allDynamicVehicles) {
        if (other.id === rec.id) continue;
        const dx = candidatePos.x - other.position.x;
        const dz = candidatePos.z - other.position.z;
        if (dx * dx + dz * dz < 6.2 * 6.2) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        chosenLat = clampedLat;
        break;
      }
    }

    // Position aligned to spline forward tangent, elevated +0.35m for smooth suspension settle
    v.position.copy(frame.point).addScaledVector(frame.right, chosenLat);
    v.position.y += RESPAWN_ELEVATION_OFFSET;
    v.heading = Math.atan2(frame.tangent.x, frame.tangent.z);

    // Zero out all spin, angular velocity, drift & mid-air states
    if (rec.isPlayer) {
      v.velY = 0;
      v.isAirborne = false;
      v.airTime = 0;
      v.airPitch = 0;
      v.barrelRollAngle = 0;
      v.barrelRollVel = 0;
      v.completedBarrelRoll = false;
      v.angularVelocity = 0;
      v.filteredSteer = 0;
      v.rearTraction = 1.0;
      v.pitch = 0;
      v.pitchVel = 0;
      v.roll = 0;
      v.rollVel = 0;
      v.heave = 0;
      v.heaveVel = 0;
      v.wreckTimer = 0;
      v.trackT = frame.t;
      v.lastTrackT = frame.t;

      // Snappy rolling start (~38 mph) unless literally parked at the starting grid!
      const nearStart = frame.t < 0.032 && v.speed < 2.0;
      const rollingMs = nearStart ? 0 : (RESPAWN_ROLLING_SPEED / 2.23694);
      v.velocity.set(frame.tangent.x * rollingMs, 0, frame.tangent.z * rollingMs);
      v.speed = rollingMs;
      v.speedMph = rollingMs * 2.23694;

      if (v.nitroSystem) {
        v.nitroSystem.cancel();
        v.nitroSystem.resetCombo();
      }
    } else {
      // AI Rival respawn
      v.trackT = frame.t;
      v.wreckedTimer = 0;
      v.wreckSpinVel = 0;
      v.speed = RESPAWN_ROLLING_SPEED / 2.23694;
      v.visual.bodyGroup.rotation.z = 0;
    }

    // Clear warning banners & transition into GHOST_RECOVERY
    rec.wrongWayTimer = 0;
    rec.wrongWayDist = 0;
    rec.stuckTimer = 0;
    rec.upsideDownTimer = 0;
    if (rec.wrongWayWarnActive && rec.isPlayer) {
      rec.wrongWayWarnActive = false;
      this.hooks.onWrongWayWarning?.(false, 0);
    }

    rec.state = 'GHOST_RECOVERY';
    rec.collisionMask = COLLISION_MASKS.GHOST_RECOVERY;
    rec.ghostTimer = RESPAWN_GHOST_SEC;

    this.hooks.onRespawnComplete?.(rec.id, rec.lastReason, rec.isPlayer);
  }

  /**
   * Toggles semi-transparent blinking ghost visual during GHOST_RECOVERY.
   */
  private applyGhostVisual(visual: any, isGhost: boolean, opacity: number) {
    if (!visual?.root) return;
    visual.root.traverse((obj: any) => {
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m.blending === THREE.AdditiveBlending) continue; // skip exhaust flames / headlight cones
        if (m.userData._origTransparent === undefined) {
          m.userData._origTransparent = m.transparent;
          m.userData._origOpacity = m.opacity;
        }
        const nextTransparent = isGhost ? true : m.userData._origTransparent;
        if (m.transparent !== nextTransparent) {
          m.transparent = nextTransparent;
          m.needsUpdate = true; // Recompile shader for alpha blending!
        }
        m.opacity = isGhost ? Math.min(m.userData._origOpacity, opacity) : m.userData._origOpacity;
      }
    });
  }
}
