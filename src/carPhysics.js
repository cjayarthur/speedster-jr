import * as THREE from 'three';
import {
  HORSEPOWER,
  CURB_WEIGHT_KG,
  DRIFT_SLIP_FACTOR,
  LAUNCH_WHEELSPIN_MPH,
  MAX_SPEED_NORMAL_MPH,
  MAX_SPEED_NOS_MPH,
  MAX_SPEED_PERFECT_NOS_MPH,
  AERO_DOWNFORCE_FACTOR,
  GEAR_THRESHOLDS_MPH,
  SURFACE_GRIP
} from './config.js';

/**
 * 717 hp / 656 lb-ft RWD 8-Speed Hellcat Physics with:
 * - Natural skill-based grip vs. power-over/counter-steer drifting
 * - Launch wheelspin & controllable fishtail
 * - 4-wheel spring-damper suspension (squat, dive, roll, curb bumps, mid-air wheel droop)
 * - 3D Ramp Launch, Cliff Jump drops, controlled 360-degree Barrel Rolls & landing evaluation
 * - Strictly manual-tap Nitro integration (ZERO passive auto-refill)
 */
export class PlayerCar {
  constructor(carVisual, track, nitroSystem) {
    this.visual = carVisual;
    this.track = track;
    this.nitroSystem = nitroSystem;

    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.heading = 0;
    this.angularVelocity = 0;

    // 3D Vertical, Ramp, Cliff & Barrel-Roll Physics
    this.velY = 0;
    this.isAirborne = false;
    this.airTime = 0;
    this.airPitch = 0;
    this.barrelRollAngle = 0;
    this.barrelRollVel = 0;
    this.completedBarrelRoll = false;
    this.landingEvent = null;

    // Handling Tuning
    this.steeringSensitivity = 1.0;
    this.brakeToDrift = true;

    this.filteredSteer = 0;
    this.visualWheelSteer = 0;

    // Traction & Surface State
    this.rearTraction = 1.0;
    this.wheelspin = 0;
    this.tireScrub = 0;
    this.isDrifting = false;
    this.driftAngle = 0;
    this.absDriftAngle = 0;
    this.currentSurface = 'dry';

    // 8-Speed Drivetrain & Telemetry
    this.speed = 0;
    this.speedMph = 0;
    this.topSpeedMph = 0;
    this.prevSpeed = 0;
    this.gear = 1;
    this.prevGear = 1;
    this.shiftCutTimer = 0;
    this.justShifted = false;
    this.rpm = 850;
    this.isBoosting = false;
    this.isPerfectBoosting = false;
    this.accelIntensity = 0;

    // 4-Corner Spring-Damper Suspension
    this.pitch = 0;
    this.pitchVel = 0;
    this.roll = 0;
    this.rollVel = 0;
    this.heave = 0;
    this.heaveVel = 0;
    this.wheelDroop = 0;
    this.brakeHeat = 0;
    this.backfireTimer = 0;
    this.prevThrottle = 0;
    this.fishtailPhase = 0;

    // Wreck / Respawn state
    this.wreckTimer = 0;

    // Drift Scoring
    this.currentDriftScore = 0;
    this.driftMultiplier = 1.0;
    this.driftTimer = 0;
    this.totalDriftScore = 0;

    // Race Progress
    this.lap = 1;
    this.maxLaps = track.laps;
    this.trackT = 0.03;
    this.lastTrackT = 0.03;
    this.lastSampleIndex = -1;
    this.totalProgress = 0.03;
    this.lapStartTime = 0;
    this.bestLapTime = Infinity;
    this.finished = false;

    // Per-frame events
    this.crashEvents = [];
    this.justCollided = 0;
    this.isScraping = false;

    this.resetToTrack(0.03, -2.5);
  }

  setTrack(newTrack) {
    this.track = newTrack;
    this.maxLaps = newTrack.laps;
    this.resetToTrack(0.03, -2.5);
  }

  resetToTrack(t = null, lateralOffset = 0) {
    const targetT = t !== null ? t : this.trackT;
    const frame = this.track.getFrameAt(targetT);
    this.position.copy(frame.point).addScaledVector(frame.right, lateralOffset);
    this.heading = Math.atan2(frame.tangent.x, frame.tangent.z);
    this.velocity.set(0, 0, 0);
    this.velY = 0;
    this.isAirborne = false;
    this.airTime = 0;
    this.airPitch = 0;
    this.barrelRollAngle = 0;
    this.barrelRollVel = 0;
    this.completedBarrelRoll = false;
    this.angularVelocity = 0;
    this.filteredSteer = 0;
    this.rearTraction = 1.0;
    this.wheelspin = 0;
    this.tireScrub = 0;
    this.driftAngle = 0;
    this.absDriftAngle = 0;
    this.currentDriftScore = 0;
    this.driftMultiplier = 1.0;
    this.driftTimer = 0;
    this.pitch = 0;
    this.roll = 0;
    this.heave = 0;
    this.wheelDroop = 0;
    this.wreckTimer = 0;
    this.trackT = frame.t;
    this.lastTrackT = frame.t;
    this.lastSampleIndex = -1;
    this.syncVisual(0.016, 0, false, 0, 0);
  }

  triggerRampLaunch({ launchVelY, barrelRollDir }) {
    if (this.isAirborne) return;
    this.isAirborne = true;
    this.velY = launchVelY + Math.min(4.5, this.speed * 0.06);
    this.airTime = 0;
    this.airPitch = -0.22;
    this.barrelRollAngle = 0;
    this.completedBarrelRoll = false;
    this.barrelRollVel = barrelRollDir !== 0 ? barrelRollDir * 5.6 : 0; // crisp 360-deg roll!
  }

  triggerWreckPenalty() {
    this.nitroSystem.resetCombo();
    this.nitroSystem.cancel();
    this.velocity.multiplyScalar(0.32);
    this.wreckTimer = 0.65;
    this.heaveVel += 2.8;
  }

  getRearTireWorldPositions() {
    const sinH = Math.sin(this.heading);
    const cosH = Math.cos(this.heading);
    const rightX = cosH;
    const rightZ = -sinH;
    const backX = -sinH * 1.48;
    const backZ = -cosH * 1.48;
    return [
      new THREE.Vector3(this.position.x + backX - rightX * 1.06, this.position.y + 0.04, this.position.z + backZ - rightZ * 1.06),
      new THREE.Vector3(this.position.x + backX + rightX * 1.06, this.position.y + 0.04, this.position.z + backZ + rightZ * 1.06)
    ];
  }

  sampleSurface(closest) {
    if (this.track.isInDirtZone(closest.t)) return 'dirt';
    const absLat = Math.abs(closest.lateral);
    if (absLat > this.track.halfWidth - 1.1) return 'shoulder';
    if (absLat > this.track.halfWidth - 2.1) return 'curb';

    const puddleNoise =
      Math.sin(this.position.x * 0.085) * Math.cos(this.position.z * 0.085) +
      Math.sin((this.position.x + this.position.z) * 0.045) * 0.5;
    return puddleNoise > 0.38 ? 'wet' : 'dry';
  }

  update(dt, input, canDrive, raceTime) {
    this.crashEvents.length = 0;
    this.landingEvent = null;
    this.justCollided = 0;
    this.isScraping = false;
    this.justShifted = false;

    if (this.wreckTimer > 0) {
      this.wreckTimer = Math.max(0, this.wreckTimer - dt);
    }

    const activeDrive = canDrive && this.wreckTimer <= 0;
    const throttle = activeDrive ? input.throttle : 0;
    const brake = activeDrive ? input.brake : 0;
    const rawSteer = activeDrive ? input.steer : 0;
    const handbrake = activeDrive ? input.handbrake : false;

    // Update strictly manual-tap Nitro System (ZERO passive regen!)
    this.nitroSystem.update(dt, {
      isDrifting: this.isDrifting && !this.isAirborne,
      brake,
      handbrake,
      manualTap: activeDrive && input.nitroJustPressed
    });
    this.isBoosting = this.nitroSystem.isBurning();
    this.isPerfectBoosting = this.nitroSystem.isPerfect();

    const closestPre = this.track.getClosestSample(this.position, this.lastSampleIndex);
    this.lastSampleIndex = closestPre.index;
    this.currentSurface = this.sampleSurface(closestPre);
    const surfaceGrip = SURFACE_GRIP[this.currentSurface] || 1.0;

    if (!this.isAirborne && (this.currentSurface === 'curb' || this.currentSurface === 'dirt') && this.speed > 10) {
      const rumble = Math.sin(performance.now() * 0.065) * Math.min(1.1, this.speed * 0.018);
      this.heaveVel += rumble * 4.2 * dt;
      this.rollVel += Math.sign(closestPre.lateral) * rumble * 2.0 * dt;
    }

    // 1. Speed-Sensitive Steering
    const mphNorm = THREE.MathUtils.clamp(this.speedMph / 205, 0, 1);
    const isReturning = Math.abs(rawSteer) < Math.abs(this.filteredSteer);
    const steerRate = isReturning
      ? (14.0 * this.steeringSensitivity)
      : (THREE.MathUtils.lerp(11.0, 5.2, mphNorm) * this.steeringSensitivity);
    this.filteredSteer = THREE.MathUtils.lerp(this.filteredSteer, rawSteer, Math.min(1, dt * steerRate));
    const steerCmd = -this.filteredSteer;

    const fwdX = Math.sin(this.heading);
    const fwdZ = Math.cos(this.heading);
    const rightX = Math.cos(this.heading);
    const rightZ = -Math.sin(this.heading);

    let vForward = this.velocity.x * fwdX + this.velocity.z * fwdZ;
    let vLateral = this.velocity.x * rightX + this.velocity.z * rightZ;

    // 2. 717 hp RWD 8-Speed Power Delivery + Manual Nitro Boost
    if (this.shiftCutTimer > 0) this.shiftCutTimer = Math.max(0, this.shiftCutTimer - dt);

    const topMph = this.isPerfectBoosting
      ? MAX_SPEED_PERFECT_NOS_MPH
      : (this.isBoosting ? MAX_SPEED_NOS_MPH : MAX_SPEED_NORMAL_MPH);
    const maxSpeedMs = topMph / 2.23694;
    const powerScale = (HORSEPOWER / 717) * (2015 / CURB_WEIGHT_KG);
    const lowGearTorque = this.speedMph < 90 ? 1.24 : 1.0;
    const baseAccel = (this.isPerfectBoosting ? 92.0 : (this.isBoosting ? 74.0 : 48.0)) * powerScale * lowGearTorque;

    const launchSlip =
      !this.isAirborne && throttle > 0.70 && this.speedMph < LAUNCH_WHEELSPIN_MPH && vForward >= -0.5
        ? THREE.MathUtils.clamp((throttle - 0.62) * 2.5 * (1.0 - this.speedMph / (LAUNCH_WHEELSPIN_MPH + 8)), 0, 1)
        : 0;

    if (!this.isAirborne) {
      if ((throttle > 0.01 || this.isBoosting) && this.shiftCutTimer <= 0) {
        const effThrottle = this.isBoosting ? Math.max(throttle, 0.92) : throttle;
        const speedRatio = Math.max(0, vForward / maxSpeedMs);
        const tractionEff = (1.0 - launchSlip * 0.16) * (0.80 + 0.20 * surfaceGrip);
        const accel = baseAccel * effThrottle * tractionEff * (1.0 - Math.pow(speedRatio, 2.25) * 0.83);
        vForward += accel * dt;
      }

      if (brake > 0.01) {
        if (vForward > 1.2) vForward -= 62.0 * brake * surfaceGrip * dt;
        else vForward = Math.max(-22.0, vForward - 24.0 * brake * dt);
      }

      const drag = handbrake ? 0.36 : 0.12;
      vForward -= vForward * drag * dt;
      if (throttle < 0.05 && brake < 0.05 && !this.isBoosting) {
        vForward *= Math.pow(0.55, dt);
        if (Math.abs(vForward) < 0.35 && Math.abs(vLateral) < 0.35) {
          vForward = 0;
          vLateral = 0;
          this.angularVelocity = 0;
        }
      }
    } else {
      // Mid-air slight aero drag only
      vForward *= Math.pow(0.96, dt);
    }

    // 3. Natural Skill-Based Grip vs. Drifting
    const absForward = Math.abs(vForward);
    const speedFactor = THREE.MathUtils.clamp(absForward / 10.0, 0, 1);
    const dirSign = vForward >= -0.2 ? 1 : -1;
    const downforceBonus = 1.0 + Math.pow(mphNorm, 2.0) * AERO_DOWNFORCE_FACTOR;

    const steerMag = Math.abs(this.filteredSteer);
    const brakeShiftKick = (!this.isAirborne && this.brakeToDrift && brake > 0.14 && steerMag > 0.25 && vForward > 15) ? 0.52 : 0;
    const powerOverKick = (!this.isAirborne && throttle > 0.78 && steerMag > 0.45 && vForward > 14 && vForward < 64) ? 0.36 * DRIFT_SLIP_FACTOR : 0;
    const hbKick = (!this.isAirborne && handbrake) ? 0.78 : 0;

    const currentSlipAngle = Math.abs(Math.atan2(vLateral, Math.max(5, absForward)));
    const slipSustain = (!this.isAirborne && currentSlipAngle > 0.14)
      ? Math.min(0.65, currentSlipAngle * 1.15 * DRIFT_SLIP_FACTOR) * (0.35 + throttle * 0.65)
      : 0;

    const desiredTractionLoss = Math.min(0.78, Math.max(launchSlip * 0.55, brakeShiftKick, powerOverKick, hbKick, slipSustain));
    const targetTraction = THREE.MathUtils.clamp((1.0 - desiredTractionLoss) * surfaceGrip, 0.22, 1.0);
    this.rearTraction = THREE.MathUtils.lerp(this.rearTraction, targetTraction, Math.min(1, dt * (targetTraction < this.rearTraction ? 8.5 : 4.2)));

    if (!this.isAirborne) {
      const highSpeedLock = THREE.MathUtils.lerp(1.0, 0.36, Math.pow(mphNorm, 0.85));
      const turnAuthority = (2.38 * highSpeedLock * this.steeringSensitivity) * (1.0 + (1.0 - this.rearTraction) * 0.38);
      let targetYawRate = steerCmd * turnAuthority * speedFactor * dirSign;

      if (launchSlip > 0.25) {
        this.fishtailPhase += dt * 11.0;
        targetYawRate += Math.sin(this.fishtailPhase) * launchSlip * 0.42;
      }

      const slideDir = Math.sign(vLateral);
      if (currentSlipAngle > 0.14 && throttle > 0.25 && this.filteredSteer * slideDir < -0.15) {
        targetYawRate *= 0.62;
      }

      this.angularVelocity = THREE.MathUtils.lerp(this.angularVelocity, targetYawRate, Math.min(1, dt * THREE.MathUtils.lerp(6.5, 12.0, this.rearTraction)));
      this.heading += this.angularVelocity * dt;

      const lateralDamping = THREE.MathUtils.lerp(1.75, 10.2, this.rearTraction) * downforceBonus * surfaceGrip;
      if ((hbKick > 0 || brakeShiftKick > 0 || powerOverKick > 0) && absForward > 14 && steerMag > 0.2) {
        vLateral += Math.sign(this.filteredSteer) * (hbKick ? 13.5 : 8.5) * dt;
      }
      vLateral *= Math.exp(-lateralDamping * dt);
    } else {
      // Preserve angular momentum cleanly in mid-air
      this.heading += this.angularVelocity * 0.35 * dt;
    }

    const nFwdX = Math.sin(this.heading);
    const nFwdZ = Math.cos(this.heading);
    const nRightX = Math.cos(this.heading);
    const nRightZ = -Math.sin(this.heading);

    this.velocity.x = nFwdX * vForward + nRightX * vLateral;
    this.velocity.z = nFwdZ * vForward + nRightZ * vLateral;
    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;

    // 4. Open Straightaway Wrap-Around (for Midnight Expressway)
    if (!this.track.closed) {
      const startZ = this.track.samples[0].point.z;
      const endZ = this.track.samples[this.track.samples.length - 1].point.z;
      if (this.position.z < endZ + 25) {
        this.position.z += (startZ - endZ - 50);
      } else if (this.position.z > startZ - 5) {
        this.position.z = startZ - 5;
        if (this.velocity.z > 0) this.velocity.z = 0;
      }
    }

    // 5. 3D Elevation, Cliff-Drop & Mid-Air / Landing Physics!
    const closest = this.track.getClosestSample(this.position, this.lastSampleIndex);
    this.lastSampleIndex = closest.index;
    const groundY = closest.groundY;

    if (!this.isAirborne) {
      // Drop off high cliff edge if ground suddenly falls away underneath at speed!
      if (this.position.y - groundY > 0.75 && this.speed > 18) {
        this.isAirborne = true;
        this.velY = 1.5;
        this.airTime = 0;
        this.airPitch = -0.10;
      } else {
        this.position.y = groundY;
        this.velY = 0;
      }
    }

    if (this.isAirborne) {
      this.airTime += dt;
      this.velY -= 26.0 * dt; // weighty Hellcat gravity
      this.position.y += this.velY * dt;
      this.airPitch = THREE.MathUtils.lerp(this.airPitch, THREE.MathUtils.clamp(-this.velY * 0.024, -0.35, 0.30), Math.min(1, dt * 4));

      // Controlled 360-degree barrel roll rotation
      if (Math.abs(this.barrelRollVel) > 0.1) {
        this.barrelRollAngle += this.barrelRollVel * dt;
        if (Math.abs(this.barrelRollAngle) >= Math.PI * 2 - 0.18) {
          this.barrelRollAngle = 0;
          this.barrelRollVel = 0;
          this.completedBarrelRoll = true;
        }
      }

      // Touchdown!
      if (this.position.y <= groundY) {
        this.position.y = groundY;
        const impactSpeed = Math.abs(this.velY);
        this.velY = 0;
        this.isAirborne = false;

        // Heavy suspension compression + rebound upon landing!
        this.heaveVel -= Math.min(3.8, impactSpeed * 0.24);
        this.pitchVel += Math.min(1.6, impactSpeed * 0.08);

        const landedSideways = this.absDriftAngle > 0.72 || Math.abs(this.barrelRollAngle) > 0.85;
        if (landedSideways) {
          this.velocity.multiplyScalar(0.55);
          this.nitroSystem.resetCombo();
        }

        this.landingEvent = {
          airTime: this.airTime,
          isClean: !landedSideways,
          didBarrelRoll: this.completedBarrelRoll,
          impactStrength: THREE.MathUtils.clamp(impactSpeed / 18.0, 0.25, 1.0)
        };

        this.airTime = 0;
        this.airPitch = 0;
        this.barrelRollAngle = 0;
        this.barrelRollVel = 0;
        this.completedBarrelRoll = false;
      }
    }

    // 6. Guardrail Boundary Containment
    const maxLat = this.track.halfWidth - 1.35;
    if (Math.abs(closest.lateral) > maxLat) {
      const sign = Math.sign(closest.lateral);
      const clampedLat = sign * maxLat;
      this.position.x = closest.point.x + closest.right.x * clampedLat;
      this.position.z = closest.point.z + closest.right.z * clampedLat;

      const vOut = this.velocity.x * closest.right.x * sign + this.velocity.z * closest.right.z * sign;
      const contactPoint = new THREE.Vector3(
        this.position.x + closest.right.x * sign * 1.05,
        this.position.y + 0.55,
        this.position.z + closest.right.z * sign * 1.05
      );
      const wallNormal = new THREE.Vector3(-closest.right.x * sign, 0, -closest.right.z * sign);

      if (vOut > 2.2) {
        const impactStrength = THREE.MathUtils.clamp(vOut / 24.0, 0.15, 1.0);
        this.velocity.x -= closest.right.x * sign * vOut * 1.38;
        this.velocity.z -= closest.right.z * sign * vOut * 1.38;
        this.velocity.multiplyScalar(THREE.MathUtils.lerp(0.92, 0.70, impactStrength));

        if (impactStrength > 0.48) {
          this.heaveVel += impactStrength * 2.4;
          this.rollVel += sign * impactStrength * 3.0;
          this.nitroSystem.resetCombo();
        }
        this.justCollided = Math.max(this.justCollided, impactStrength);
        this.crashEvents.push({ position: contactPoint, normal: wallNormal, intensity: impactStrength, isScrape: false });
      } else if (this.speed > 10.0) {
        this.isScraping = true;
        this.velocity.multiplyScalar(Math.pow(0.84, dt));
        this.crashEvents.push({
          position: contactPoint,
          normal: wallNormal,
          intensity: THREE.MathUtils.clamp(this.speed / 65.0, 0.2, 0.75),
          isScrape: true
        });
      }
    }

    // 7. Lap Progress, 8-Speed Gearbox & Telemetry
    const newT = closest.t;
    let deltaT = newT - this.lastTrackT;
    if (deltaT < -0.5) {
      deltaT += 1.0;
      if (canDrive && this.totalProgress > 0.5) {
        const lapDuration = raceTime - this.lapStartTime;
        if (lapDuration > 6 && lapDuration < this.bestLapTime) this.bestLapTime = lapDuration;
        this.lapStartTime = raceTime;
        this.lap += 1;
      }
    } else if (deltaT > 0.5) {
      deltaT -= 1.0;
    }
    this.totalProgress += deltaT;
    this.lastTrackT = newT;
    this.trackT = newT;

    this.prevSpeed = this.speed;
    this.speed = Math.hypot(this.velocity.x, this.velocity.z);
    this.speedMph = this.speed * 2.23694;
    if (this.speedMph > this.topSpeedMph) this.topSpeedMph = this.speedMph;

    let g = 1;
    for (let i = 1; i <= 8; i++) {
      if (this.speedMph >= GEAR_THRESHOLDS_MPH[i - 1]) g = i;
    }
    this.gear = vForward < -1 ? 'R' : g;

    if (typeof this.gear === 'number' && typeof this.prevGear === 'number' && this.gear > this.prevGear) {
      this.justShifted = true;
      this.shiftCutTimer = 0.06;
      this.backfireTimer = 0.11;
      this.pitchVel -= 0.50;
    } else if (this.prevThrottle > 0.65 && throttle < 0.1 && this.rpm > 4800) {
      this.backfireTimer = 0.10;
    }
    this.prevGear = this.gear;
    this.prevThrottle = throttle;
    if (this.backfireTimer > 0) this.backfireTimer = Math.max(0, this.backfireTimer - dt);

    const gMin = GEAR_THRESHOLDS_MPH[g - 1] || 0;
    const gMax = GEAR_THRESHOLDS_MPH[g] || 260;
    const gearFrac = THREE.MathUtils.clamp((this.speedMph - gMin) / Math.max(1, gMax - gMin), 0, 1);
    const targetRpm = 820 + gearFrac * 5680 + launchSlip * 1850 + (this.isBoosting ? 420 : 0);
    this.rpm = THREE.MathUtils.lerp(this.rpm, Math.min(6800, targetRpm), Math.min(1, dt * 15));

    this.driftAngle = Math.atan2(vLateral, Math.max(5, absForward));
    this.absDriftAngle = Math.abs(this.driftAngle);
    this.wheelspin = this.isAirborne ? 0 : Math.max(launchSlip, this.absDriftAngle > 0.18 ? Math.min(1, this.absDriftAngle * 1.4) : 0);
    this.tireScrub = this.isAirborne ? 0 : THREE.MathUtils.clamp((Math.abs(vLateral) / 6.5) * (this.speedMph > 25 ? 1 : 0), 0, 1);
    this.isDrifting = !this.isAirborne && this.speedMph > 22 && this.absDriftAngle > 0.17;

    if (this.isDrifting) {
      this.driftTimer += dt;
      this.driftMultiplier = Math.min(5.0, 1.0 + Math.floor(this.driftTimer * 1.15) * 0.5);
      this.currentDriftScore += this.speedMph * this.absDriftAngle * 15.0 * dt;
    } else if (this.currentDriftScore > 0) {
      this.totalDriftScore += Math.round(this.currentDriftScore * this.driftMultiplier);
      this.currentDriftScore = 0;
      this.driftMultiplier = 1.0;
      this.driftTimer = 0;
    }

    const accelG = (this.speed - this.prevSpeed) / Math.max(dt, 0.008) / 9.81;
    const latG = (this.angularVelocity * vForward) / 9.81;
    const rawAccelPunch = (throttle > 0.2 || this.isBoosting) ? THREE.MathUtils.clamp((accelG - 0.3) / 2.0, 0, 1) : 0;
    this.accelIntensity = THREE.MathUtils.lerp(this.accelIntensity, rawAccelPunch, Math.min(1, dt * 8.5));

    this.syncVisual(dt, brake, handbrake, accelG, latG);
  }

  syncVisual(dt, brake, handbrake, accelG, latG) {
    const v = this.visual;
    v.root.position.copy(this.position);
    v.root.rotation.y = this.heading;

    const targetPitch = this.isAirborne
      ? this.airPitch
      : THREE.MathUtils.clamp(-accelG * 0.022 - (this.isBoosting ? 0.028 : 0) + brake * 0.038, -0.085, 0.072);
    const targetRoll = this.isAirborne
      ? 0
      : THREE.MathUtils.clamp(-latG * 0.028, -0.11, 0.11);

    const kSpring = 70.0;
    const cDamp = 10.2;
    this.pitchVel += ((targetPitch - this.pitch) * kSpring - this.pitchVel * cDamp) * dt;
    this.pitch += this.pitchVel * dt;
    this.rollVel += ((targetRoll - this.roll) * kSpring - this.rollVel * cDamp) * dt;
    this.roll += this.rollVel * dt;
    this.heaveVel += ((0 - this.heave) * 86.0 - this.heaveVel * 11.0) * dt;
    this.heave += this.heaveVel * dt;

    const roadVib = this.isAirborne ? 0 : Math.sin(performance.now() * 0.048) * Math.min(0.013, this.speed * 0.00015);
    v.bodyGroup.rotation.x = this.pitch;
    v.bodyGroup.rotation.z = this.roll + this.barrelRollAngle;
    v.bodyGroup.position.y = this.heave + roadVib;

    // Visible wheel droop on full suspension extension while airborne!
    const targetDroop = this.isAirborne ? -0.14 : 0;
    this.wheelDroop = THREE.MathUtils.lerp(this.wheelDroop, targetDroop, Math.min(1, dt * 11));

    const desiredWheelAngle = this.isDrifting
      ? THREE.MathUtils.clamp(this.driftAngle * 0.85 - this.filteredSteer * 0.25, -0.58, 0.58)
      : -this.filteredSteer * 0.48;
    this.visualWheelSteer = THREE.MathUtils.lerp(this.visualWheelSteer, desiredWheelAngle, Math.min(1, dt * 14));

    const baseSpin = (this.speed / 0.40) * dt;
    for (const w of v.wheels) {
      if (w.isFront) {
        w.steerPivot.rotation.y = this.visualWheelSteer;
        w.spinGroup.rotation.x += baseSpin;
      } else {
        w.spinGroup.rotation.x += baseSpin + this.wheelspin * 22.0 * dt;
      }
      const loadOffset = this.isAirborne ? 0 : Math.max(-0.045, Math.min(0.045, -this.roll * w.side * 0.24));
      w.steerPivot.position.y = w.baseY + this.wheelDroop + loadOffset;
    }

    if (v.activeWingPivot) {
      const airbrakeAngle = (!this.isAirborne && brake > 0.2 && this.speedMph > 45) ? 0.14 : 0.0;
      v.activeWingPivot.rotation.x = THREE.MathUtils.lerp(v.activeWingPivot.rotation.x, airbrakeAngle, Math.min(1, dt * 12));
    }

    if (v.rotorMat) {
      const heatRate = (!this.isAirborne && brake > 0.15 && this.speedMph > 25) ? 3.4 : -0.75;
      this.brakeHeat = THREE.MathUtils.clamp(this.brakeHeat + heatRate * dt, 0, 1);
      v.rotorMat.emissiveIntensity = this.brakeHeat * 4.8;
    }

    v.taillightMat.emissiveIntensity = (brake > 0.1 || handbrake) ? 8.2 : 3.4;

    for (const f of v.flames) {
      f.visible = this.isBoosting;
      if (this.isBoosting) {
        const sc = this.isPerfectBoosting ? 1.45 : 1.0;
        f.scale.set(sc, sc, (0.85 + Math.random() * 0.65) * sc);
      }
    }

    if (v.backfires) {
      const showPop = !this.isBoosting && this.backfireTimer > 0;
      for (const bf of v.backfires) {
        bf.visible = showPop;
        if (showPop) bf.scale.set(1.0, 1.0, 0.72 + Math.random() * 0.68);
      }
    }
  }
}
