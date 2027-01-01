import * as THREE from 'three';

// ============================================================================
// TUNABLE HELLCAT 6.2L SUPERCHARGED V8 & HANDLING CONSTANTS
// ============================================================================
export const HORSEPOWER = 840;               // Hellcat Redeye / Demon-tuned supercharged V8!
export const TORQUE_LB_FT = 770;
export const CURB_WEIGHT_KG = 2015;
export const DRIFT_SLIP_FACTOR = 0.85;       // Higher = easier to hold longer power-over slides
export const LAUNCH_WHEELSPIN_MPH = 48;      // Below this speed, full throttle induces RWD wheelspin & burnout smoke
export const MAX_SPEED_NORMAL_MPH = 218;     // Screaming street-tuned top speed
export const MAX_SPEED_NOS_MPH = 255;        // With Nitrous Oxide injection
export const AERO_DOWNFORCE_FACTOR = 0.28;   // High-speed stability & grip scaling above 100 mph

// Authentic ZF 8HP90 8-Speed Transmission Shift Thresholds (MPH)
export const GEAR_THRESHOLDS_MPH = [0, 32, 54, 78, 104, 132, 160, 188, 240];

// Surface Friction Multipliers
export const SURFACE_GRIP = {
  dry: 1.00,
  wet: 0.86,
  curb: 0.76,
  shoulder: 0.65
};

/**
 * Skill-Based 717 hp / 656 lb-ft RWD 8-Speed Dodge Challenger SRT Hellcat Physics:
 * - Natural rear-wheel-drive traction limit (NO stiff scripted "on-rails" drift lock!)
 * - Hard launches induce realistic rear wheelspin & brief controllable fishtail
 * - Fast, planted grip cornering; kick the tail out via throttle-oversteer, steering snap,
 *   or brief handbrake/brake tap, then hold slides with counter-steering & throttle modulation
 * - 4-corner spring-damper suspension (launch squat, brake dive, body roll, curb bump rebound)
 * - Surface friction differentiation (asphalt, wet patches, curbs, shoulder) + high-speed downforce
 */
export class PlayerCar {
  constructor(carVisual, track) {
    this.visual = carVisual;
    this.track = track;

    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.heading = 0;
    this.angularVelocity = 0;

    // Live Tunable Handling Settings
    this.steeringSensitivity = 1.0;
    this.brakeToDrift = true;

    // Progressive steering
    this.filteredSteer = 0;
    this.visualWheelSteer = 0;

    // Traction, Wheelspin & Natural Drift State
    this.rearTraction = 1.0;     // 1.0 = full grip, drops toward 0.22 during wheelspin/drift
    this.wheelspin = 0;          // 0..1 rear tire spin excess (for smoke & audio!)
    this.tireScrub = 0;          // 0..1 lateral grip load near traction limit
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
    this.nitro = 100;
    this.isBoosting = false;
    this.accelIntensity = 0; // 0..1 smooth longitudinal acceleration punch for camera/VFX

    // 4-Corner Spring-Damper Suspension
    this.pitch = 0;
    this.pitchVel = 0;
    this.roll = 0;
    this.rollVel = 0;
    this.heave = 0;
    this.heaveVel = 0;
    this.brakeHeat = 0;
    this.backfireTimer = 0;
    this.prevThrottle = 0;
    this.fishtailPhase = 0;

    // Drift Scoring
    this.currentDriftScore = 0;
    this.driftMultiplier = 1.0;
    this.driftTimer = 0;
    this.totalDriftScore = 0;

    // Race Progress
    this.lap = 1;
    this.maxLaps = 3;
    this.trackT = 0;
    this.lastTrackT = 0;
    this.totalProgress = 0;
    this.lapStartTime = 0;
    this.bestLapTime = Infinity;
    this.finished = false;

    // Crash & Scrape Events
    this.crashEvents = [];
    this.justCollided = 0;
    this.isScraping = false;

    this.resetToTrack(0.033, -3.5);
  }

  resetToTrack(t = null, lateralOffset = 0) {
    const targetT = t !== null ? t : this.trackT;
    const frame = this.track.getFrameAt(targetT);
    this.position.copy(frame.point).addScaledVector(frame.right, lateralOffset);
    this.position.y = 0;
    this.heading = Math.atan2(frame.tangent.x, frame.tangent.z);
    this.velocity.set(0, 0, 0);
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
    this.syncVisual(0.016, 0, false, 0, 0);
  }

  getRearTireWorldPositions() {
    const sinH = Math.sin(this.heading);
    const cosH = Math.cos(this.heading);
    const rightX = cosH;
    const rightZ = -sinH;
    const backX = -sinH * 1.48;
    const backZ = -cosH * 1.48;

    return [
      new THREE.Vector3(this.position.x + backX - rightX * 1.06, 0.04, this.position.z + backZ - rightZ * 1.06),
      new THREE.Vector3(this.position.x + backX + rightX * 1.06, 0.04, this.position.z + backZ + rightZ * 1.06)
    ];
  }

  /**
   * Determines surface friction at current car location (dry asphalt, wet puddle, curb, or shoulder).
   */
  sampleSurface(closest) {
    const absLat = Math.abs(closest.lateral);
    if (absLat > this.track.halfWidth - 1.1) return 'shoulder';
    if (absLat > this.track.halfWidth - 2.1) return 'curb';

    // Deterministic wet puddle patches across the midnight highway
    const puddleNoise =
      Math.sin(this.position.x * 0.085) * Math.cos(this.position.z * 0.085) +
      Math.sin((this.position.x + this.position.z) * 0.045) * 0.5;
    return puddleNoise > 0.38 ? 'wet' : 'dry';
  }

  update(dt, input, canDrive, raceTime) {
    this.crashEvents.length = 0;
    this.justCollided = 0;
    this.isScraping = false;
    this.justShifted = false;

    const throttle = canDrive ? input.throttle : 0;
    const brake = canDrive ? input.brake : 0;
    const rawSteer = canDrive ? input.steer : 0;
    const handbrake = canDrive ? input.handbrake : false;
    const wantNitro = canDrive && input.nitro && this.nitro > 1.5 && throttle > 0.1;

    // Track surface sampling
    const closestPre = this.track.getClosestSample(this.position);
    this.currentSurface = this.sampleSurface(closestPre);
    const surfaceGrip = SURFACE_GRIP[this.currentSurface] || 1.0;

    // Curb / uneven asphalt bump suspension impulse
    if (this.currentSurface === 'curb' && this.speed > 10) {
      const rumblePulse = Math.sin(performance.now() * 0.065) * Math.min(1.1, this.speed * 0.018);
      this.heaveVel += rumblePulse * 4.5 * dt;
      this.rollVel += Math.sign(closestPre.lateral) * rumblePulse * 2.2 * dt;
    }

    // =========================================================================
    // 1. SPEED-SENSITIVE PROGRESSIVE STEERING
    // =========================================================================
    const mphNorm = THREE.MathUtils.clamp(this.speedMph / 195, 0, 1);
    const isReturning = Math.abs(rawSteer) < Math.abs(this.filteredSteer);
    const steerRate = isReturning
      ? (14.0 * this.steeringSensitivity)
      : (THREE.MathUtils.lerp(11.0, 5.2, mphNorm) * this.steeringSensitivity);

    this.filteredSteer = THREE.MathUtils.lerp(this.filteredSteer, rawSteer, Math.min(1, dt * steerRate));
    const steerCmd = -this.filteredSteer; // +heading is left in Three.js Y-up

    const fwdX = Math.sin(this.heading);
    const fwdZ = Math.cos(this.heading);
    const rightX = Math.cos(this.heading);
    const rightZ = -Math.sin(this.heading);

    let vForward = this.velocity.x * fwdX + this.velocity.z * fwdZ;
    let vLateral = this.velocity.x * rightX + this.velocity.z * rightZ;

    // =========================================================================
    // 2. 717 HP / 656 LB-FT RWD 8-SPEED POWER DELIVERY & LAUNCH WHEELSPIN
    // =========================================================================
    this.isBoosting = wantNitro;
    if (this.shiftCutTimer > 0) this.shiftCutTimer = Math.max(0, this.shiftCutTimer - dt);

    const maxSpeedMs = (this.isBoosting ? MAX_SPEED_NOS_MPH : MAX_SPEED_NORMAL_MPH) / 2.23694;
    // Explosive supercharged V8 acceleration with extra low-gear torque punch!
    const powerScale = (HORSEPOWER / 717) * (2015 / CURB_WEIGHT_KG);
    const lowGearTorque = this.speedMph < 95 ? 1.26 : 1.0;
    const baseAccel = (this.isBoosting ? 84.0 : 54.0) * powerScale * lowGearTorque;

    if (this.isBoosting) {
      this.nitro = Math.max(0, this.nitro - 22.0 * dt);
    } else {
      const regen = this.isDrifting ? 18.0 : 4.5;
      this.nitro = Math.min(100, this.nitro + regen * dt);
    }

    // Hard launch RWD wheelspin (blasts burnout tire smoke off the line!)
    const launchSlip =
      throttle > 0.68 && this.speedMph < LAUNCH_WHEELSPIN_MPH && vForward >= -0.5
        ? THREE.MathUtils.clamp((throttle - 0.60) * 2.5 * (1.0 - this.speedMph / (LAUNCH_WHEELSPIN_MPH + 8)), 0, 1)
        : 0;

    if (throttle > 0.01 && this.shiftCutTimer <= 0) {
      const speedRatio = Math.max(0, vForward / maxSpeedMs);
      const tractionEff = (1.0 - launchSlip * 0.14) * (0.82 + 0.18 * surfaceGrip);
      const accel = baseAccel * throttle * tractionEff * (1.0 - Math.pow(speedRatio, 2.3) * 0.82);
      vForward += accel * dt;
    }

    if (brake > 0.01) {
      if (vForward > 1.2) {
        vForward -= 62.0 * brake * surfaceGrip * dt;
      } else {
        vForward = Math.max(-22.0, vForward - 24.0 * brake * dt);
      }
    }

    // Aerodynamic drag & rolling resistance + strict standstill park lock
    const drag = handbrake ? 0.36 : 0.125;
    vForward -= vForward * drag * dt;
    if (throttle < 0.05 && brake < 0.05) {
      vForward *= Math.pow(0.55, dt);
      if (Math.abs(vForward) < 0.35 && Math.abs(vLateral) < 0.35) {
        vForward = 0;
        vLateral = 0;
        this.angularVelocity = 0;
      }
    }

    // =========================================================================
    // 3. NATURAL SKILL-BASED GRIP vs. POWER-OVER / COUNTER-STEER DRIFTING
    // =========================================================================
    const absForward = Math.abs(vForward);
    const speedFactor = THREE.MathUtils.clamp(absForward / 10.0, 0, 1);
    const dirSign = vForward >= -0.2 ? 1 : -1;

    // Aerodynamic downforce plants the chassis at high speeds (> 100 MPH)
    const downforceBonus = 1.0 + Math.pow(mphNorm, 2.0) * AERO_DOWNFORCE_FACTOR;

    // Compute rear-axle traction loss organically from:
    // (a) Launch wheelspin, (b) Handbrake, (c) Brake-tap weight shift into corner, (d) High-torque power-oversteer
    const steerMag = Math.abs(this.filteredSteer);
    const brakeShiftKick = (this.brakeToDrift && brake > 0.14 && steerMag > 0.25 && vForward > 15) ? 0.52 : 0;
    const powerOverKick = (throttle > 0.78 && steerMag > 0.45 && vForward > 14 && vForward < 62) ? 0.36 * DRIFT_SLIP_FACTOR : 0;
    const hbKick = handbrake ? 0.78 : 0;

    const currentSlipAngle = Math.abs(Math.atan2(vLateral, Math.max(5, absForward)));
    const slipSustain = currentSlipAngle > 0.14 ? Math.min(0.65, currentSlipAngle * 1.15 * DRIFT_SLIP_FACTOR) * (0.35 + throttle * 0.65) : 0;

    const desiredTractionLoss = Math.min(0.78, Math.max(launchSlip * 0.55, brakeShiftKick, powerOverKick, hbKick, slipSustain));
    const targetTraction = THREE.MathUtils.clamp((1.0 - desiredTractionLoss) * surfaceGrip, 0.22, 1.0);

    // Smooth recovery when lifting throttle or straightening wheel
    const tracRate = targetTraction < this.rearTraction ? 8.5 : 4.2;
    this.rearTraction = THREE.MathUtils.lerp(this.rearTraction, targetTraction, Math.min(1, dt * tracRate));

    // Steering authority scales naturally with speed & downforce
    const highSpeedLock = THREE.MathUtils.lerp(1.0, 0.36, Math.pow(mphNorm, 0.85));
    const turnAuthority = (2.38 * highSpeedLock * this.steeringSensitivity) * (1.0 + (1.0 - this.rearTraction) * 0.38);
    let targetYawRate = steerCmd * turnAuthority * speedFactor * dirSign;

    // Realistic launch fishtail wiggle when lighting up the rear tires off the line!
    if (launchSlip > 0.25) {
      this.fishtailPhase += dt * 11.0;
      targetYawRate += Math.sin(this.fishtailPhase) * launchSlip * 0.45;
    }

    // Natural counter-steer stabilization: steering against the slide smoothly catches & holds the drift!
    const slideDir = Math.sign(vLateral);
    if (currentSlipAngle > 0.14 && throttle > 0.25) {
      // RWD torque naturally nudges yaw outward while sliding; counter-steering balances it cleanly
      const counterSteerAlign = this.filteredSteer * slideDir; // negative when counter-steering!
      if (counterSteerAlign < -0.15) {
        // Holding a controlled counter-steer drift!
        targetYawRate *= 0.62;
      }
    }

    const yawInertia = THREE.MathUtils.lerp(6.5, 12.0, this.rearTraction);
    this.angularVelocity = THREE.MathUtils.lerp(this.angularVelocity, targetYawRate, Math.min(1, dt * yawInertia));
    this.heading += this.angularVelocity * dt;

    // Lateral Tire Grip (High grip when planted -> smooth controllable slide when traction breaks)
    const lateralDamping = THREE.MathUtils.lerp(1.75, 10.2, this.rearTraction) * downforceBonus * surfaceGrip;
    if ((hbKick > 0 || brakeShiftKick > 0 || powerOverKick > 0) && absForward > 14 && steerMag > 0.2) {
      // Kick tail out naturally in proportion to steering & torque
      vLateral += Math.sign(this.filteredSteer) * (hbKick ? 13.5 : 8.5) * dt;
    }
    vLateral *= Math.exp(-lateralDamping * dt);

    // Reconstruct world velocity
    const nFwdX = Math.sin(this.heading);
    const nFwdZ = Math.cos(this.heading);
    const nRightX = Math.cos(this.heading);
    const nRightZ = -Math.sin(this.heading);

    this.velocity.x = nFwdX * vForward + nRightX * vLateral;
    this.velocity.z = nFwdZ * vForward + nRightZ * vLateral;

    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;

    // Seamless highway wrap-around at far end of the 2.4 km straightaway (preserves 255 MPH speed!)
    if (this.position.z < this.track.endZ + 25) {
      this.position.z += (this.track.startZ - this.track.endZ - 50);
    } else if (this.position.z > this.track.startZ - 5) {
      this.position.z = this.track.startZ - 5;
      if (this.velocity.z > 0) this.velocity.z = 0;
    }

    // =========================================================================
    // 4. GUARDRAIL COLLISION & WALL-SCRAPE TELEMETRY
    // =========================================================================
    const closest = this.track.getClosestSample(this.position);
    const maxLat = this.track.halfWidth - 1.35;

    if (Math.abs(closest.lateral) > maxLat) {
      const sign = Math.sign(closest.lateral);
      const clampedLat = sign * maxLat;
      this.position.x = closest.point.x + closest.right.x * clampedLat;
      this.position.z = closest.point.z + closest.right.z * clampedLat;

      const vOut = this.velocity.x * closest.right.x * sign + this.velocity.z * closest.right.z * sign;
      const contactPoint = new THREE.Vector3(
        this.position.x + closest.right.x * sign * 1.05,
        0.55,
        this.position.z + closest.right.z * sign * 1.05
      );
      const wallNormal = new THREE.Vector3(-closest.right.x * sign, 0, -closest.right.z * sign);

      if (vOut > 2.2) {
        const impactStrength = THREE.MathUtils.clamp(vOut / 24.0, 0.15, 1.0);
        this.velocity.x -= closest.right.x * sign * vOut * 1.38;
        this.velocity.z -= closest.right.z * sign * vOut * 1.38;
        this.velocity.multiplyScalar(THREE.MathUtils.lerp(0.92, 0.72, impactStrength));

        if (impactStrength > 0.42) {
          this.heaveVel += impactStrength * 2.4;
          this.rollVel += sign * impactStrength * 3.0;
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

    // =========================================================================
    // 5. LAP TRACKING, 8-SPEED GEARBOX, RPM, WHEELSPIN & DRIFT SCORE
    // =========================================================================
    const newT = closest.t;
    let deltaT = newT - this.lastTrackT;
    if (deltaT < -0.5) {
      deltaT += 1.0;
      if (canDrive && this.totalProgress > 0.5) {
        const lapDuration = raceTime - this.lapStartTime;
        if (lapDuration > 8 && lapDuration < this.bestLapTime) this.bestLapTime = lapDuration;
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

    // 8-Speed TorqueFlite Automatic Gearbox
    let g = 1;
    for (let i = 1; i <= 8; i++) {
      if (this.speedMph >= GEAR_THRESHOLDS_MPH[i - 1]) g = i;
    }
    this.gear = vForward < -1 ? 'R' : g;

    if (typeof this.gear === 'number' && typeof this.prevGear === 'number' && this.gear > this.prevGear) {
      this.justShifted = true;
      this.shiftCutTimer = 0.065; // crisp 65ms ZF 8-speed shift cut!
      this.backfireTimer = 0.11;
      this.pitchVel -= 0.48;      // tactile shift squat!
    } else if (this.prevThrottle > 0.65 && throttle < 0.1 && this.rpm > 4800) {
      this.backfireTimer = 0.10;
    }
    this.prevGear = this.gear;
    this.prevThrottle = throttle;
    if (this.backfireTimer > 0) this.backfireTimer = Math.max(0, this.backfireTimer - dt);

    const gMin = GEAR_THRESHOLDS_MPH[g - 1] || 0;
    const gMax = GEAR_THRESHOLDS_MPH[g] || 240;
    const gearFrac = THREE.MathUtils.clamp((this.speedMph - gMin) / Math.max(1, gMax - gMin), 0, 1);
    const wheelspinRpm = launchSlip * 1850;
    const targetRpm = 820 + gearFrac * 5680 + wheelspinRpm + (this.isBoosting ? 420 : 0);
    this.rpm = THREE.MathUtils.lerp(this.rpm, Math.min(6800, targetRpm), Math.min(1, dt * 15));

    // Wheelspin, Tire Scrub & Drift Telemetry
    this.driftAngle = Math.atan2(vLateral, Math.max(5, absForward));
    this.absDriftAngle = Math.abs(this.driftAngle);
    this.wheelspin = Math.max(launchSlip, this.absDriftAngle > 0.18 ? Math.min(1, this.absDriftAngle * 1.4) : 0);
    this.tireScrub = THREE.MathUtils.clamp((Math.abs(vLateral) / 6.5) * (this.speedMph > 25 ? 1 : 0), 0, 1);
    this.isDrifting = this.speedMph > 22 && this.absDriftAngle > 0.17;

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

    // Smooth acceleration intensity (0..1) driving camera pullback, FOV punch, radial blur & wind streaks!
    const rawAccelPunch = throttle > 0.2 ? THREE.MathUtils.clamp((accelG - 0.35) / 2.2, 0, 1) : 0;
    this.accelIntensity = THREE.MathUtils.lerp(this.accelIntensity, rawAccelPunch, Math.min(1, dt * 8.5));

    this.syncVisual(dt, brake, handbrake, accelG, latG);
  }

  syncVisual(dt, brake, handbrake, accelG, latG) {
    const v = this.visual;
    v.root.position.copy(this.position);
    v.root.rotation.y = this.heading;

    // 4-Corner Spring-Damper Chassis Weight Transfer (dramatic Hellcat rear squat on hard acceleration!)
    const targetPitch = THREE.MathUtils.clamp(
      -accelG * 0.024 - (this.isBoosting ? 0.030 : 0) + brake * 0.038,
      -0.088,
      0.072
    );
    const targetRoll = THREE.MathUtils.clamp(-latG * 0.028, -0.11, 0.11);

    const kSpring = 70.0;
    const cDamp = 10.2;

    this.pitchVel += ((targetPitch - this.pitch) * kSpring - this.pitchVel * cDamp) * dt;
    this.pitch += this.pitchVel * dt;

    this.rollVel += ((targetRoll - this.roll) * kSpring - this.rollVel * cDamp) * dt;
    this.roll += this.rollVel * dt;

    this.heaveVel += ((0 - this.heave) * 88.0 - this.heaveVel * 11.5) * dt;
    this.heave += this.heaveVel * dt;

    const roadVib = Math.sin(performance.now() * 0.048) * Math.min(0.013, this.speed * 0.00015);
    v.bodyGroup.rotation.x = this.pitch;
    v.bodyGroup.rotation.z = this.roll;
    v.bodyGroup.position.y = this.heave + roadVib;

    // Front Wheel Steering + Authentic Drift Counter-Steer Visualization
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
        // Rear tires spin faster during RWD wheelspin burnouts!
        w.spinGroup.rotation.x += baseSpin + this.wheelspin * 22.0 * dt;
      }
      w.steerPivot.position.y = w.baseY + Math.max(-0.045, Math.min(0.045, -this.roll * w.side * 0.24));
    }

    // Active Rear Lip Spoiler subtle pitch under heavy braking
    if (v.activeWingPivot) {
      const airbrakeAngle = (brake > 0.2 && this.speedMph > 45) ? 0.14 : 0.0;
      v.activeWingPivot.rotation.x = THREE.MathUtils.lerp(v.activeWingPivot.rotation.x, airbrakeAngle, Math.min(1, dt * 12));
    }

    // Thermal Orange-Red Brake Rotor Glow under sustained heavy braking
    if (v.rotorMat) {
      const heatRate = (brake > 0.15 && this.speedMph > 25) ? 3.4 : -0.75;
      this.brakeHeat = THREE.MathUtils.clamp(this.brakeHeat + heatRate * dt, 0, 1);
      v.rotorMat.emissiveIntensity = this.brakeHeat * 4.8;
    }

    // Dynamic Taillight Intensity & Dual-Layer Exhaust Flames
    v.taillightMat.emissiveIntensity = (brake > 0.1 || handbrake) ? 8.2 : 3.4;

    for (const f of v.flames) {
      f.visible = this.isBoosting;
      if (this.isBoosting) f.scale.set(1.0, 1.0, 0.85 + Math.random() * 0.65);
    }

    if (v.backfires) {
      const showPop = !this.isBoosting && this.backfireTimer > 0;
      for (const bf of v.backfires) {
        bf.visible = showPop;
        if (showPop) {
          const s = 0.72 + Math.random() * 0.68;
          bf.scale.set(1.0, 1.0, s);
        }
      }
    }
  }
}

export class AIRacer {
  constructor(carVisual, track, { startT, laneOffset, baseSpeed, name }) {
    this.visual = carVisual;
    this.track = track;
    this.name = name;

    this.startT = startT;
    this.laneOffset = laneOffset;
    this.baseSpeed = baseSpeed;

    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.heading = 0;
    this.speed = 0;
    this.trackT = startT;
    this.totalProgress = startT > 0.5 ? startT - 1 : startT;
    this.lap = 1;

    this.reset();
  }

  reset() {
    this.trackT = this.startT;
    this.totalProgress = this.startT > 0.5 ? this.startT - 1 : this.startT;
    this.lap = 1;
    this.speed = 0;
    const frame = this.track.getFrameAt(this.trackT);
    this.position.copy(frame.point).addScaledVector(frame.right, this.laneOffset);
    this.heading = Math.atan2(frame.tangent.x, frame.tangent.z);
    this.visual.root.position.copy(this.position);
    this.visual.root.rotation.y = this.heading;
  }

  update(dt, canDrive, playerProgress) {
    if (!canDrive) return;

    const prevPos = this.position.clone();
    const currFrame = this.track.getFrameAt(this.trackT);
    const aheadFrame = this.track.getFrameAt(this.trackT + 0.025);
    const cornerDot = currFrame.tangent.dot(aheadFrame.tangent);
    const cornerSlowdown = THREE.MathUtils.clamp((cornerDot - 0.85) / 0.15, 0.58, 1.0);

    const gap = playerProgress - this.totalProgress;
    const rubberBand = THREE.MathUtils.clamp(gap * 14.0, -7.5, 9.5);
    const targetSpeed = (this.baseSpeed + rubberBand) * cornerSlowdown;

    this.speed = THREE.MathUtils.lerp(this.speed, targetSpeed, Math.min(1, dt * 2.2));

    const deltaT = (this.speed * dt) / this.track.totalLength;
    this.trackT = (this.trackT + deltaT) % 1;
    this.totalProgress += deltaT;
    this.lap = Math.max(1, Math.floor(this.totalProgress) + 1);

    const frame = this.track.getFrameAt(this.trackT);
    const wobble = Math.sin(this.totalProgress * 12.0 + this.laneOffset) * 1.4;
    const lat = THREE.MathUtils.clamp(this.laneOffset + wobble, -(this.track.halfWidth - 2.6), this.track.halfWidth - 2.6);

    const targetPos = frame.point.clone().addScaledVector(frame.right, lat);
    this.position.lerp(targetPos, Math.min(1, dt * 9));
    this.velocity.subVectors(this.position, prevPos).divideScalar(Math.max(dt, 0.008));

    const targetYaw = Math.atan2(frame.tangent.x, frame.tangent.z);
    let diff = targetYaw - this.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.heading += diff * Math.min(1, dt * 8);

    this.visual.root.position.copy(this.position);
    this.visual.root.rotation.y = this.heading;
    this.visual.bodyGroup.rotation.z = THREE.MathUtils.lerp(
      this.visual.bodyGroup.rotation.z,
      THREE.MathUtils.clamp(-diff * 0.25, -0.07, 0.07),
      Math.min(1, dt * 8)
    );

    const spin = (this.speed / 0.40) * dt;
    for (const w of this.visual.wheels) w.spinGroup.rotation.x += spin;

    const aiBoost = cornerDot > 0.992 && this.speed > 55;
    for (const f of this.visual.flames) {
      f.visible = aiBoost;
      if (aiBoost) f.scale.set(0.85, 0.85, 0.75 + Math.random() * 0.45);
    }
  }
}
