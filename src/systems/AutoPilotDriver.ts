import * as THREE from 'three';

/**
 * Pro Street-Racing Autopilot / Showcase Driver:
 * Drives the player's Dodge Challenger SRT Hellcat Widebody automatically so you can
 * sit back and watch the full gameplay (drifts, stunt ramps, near-misses, tunnels,
 * knockdowns, manual-tap Nitro + Perfect Nitro, and rival reactions!).
 */
export class AutoPilotDriver {
  public enabled = false;
  private targetLane = 0;
  private laneDecisionTimer = 0;
  private reactTimer = 2.5;
  private nitroTapCooldown = 0;

  public toggle(forceState?: boolean): boolean {
    this.enabled = forceState !== undefined ? forceState : !this.enabled;
    return this.enabled;
  }

  public computeInput(
    dt: number,
    playerCar: any,
    track: any,
    trackWorld: any,
    trafficVehicles: any[],
    nitroSystem: any
  ) {
    if (this.nitroTapCooldown > 0) this.nitroTapCooldown -= dt;
    if (this.laneDecisionTimer > 0) this.laneDecisionTimer -= dt;
    if (this.reactTimer > 0) this.reactTimer -= dt;

    const closest = track.getClosestSample(playerCar.position, playerCar.lastSampleIndex);
    const lookAheadT = track.closed
      ? ((closest.t + 0.022) % 1)
      : Math.min(0.995, closest.t + 0.022);
    const farLookT = track.closed
      ? ((closest.t + 0.055) % 1)
      : Math.min(0.998, closest.t + 0.055);

    const nearFrame = track.getFrameAt(lookAheadT);
    const farFrame = track.getFrameAt(farLookT);

    // 1. Pick an exciting target lane (aim for stunt ramps or destructible props, dodge traffic & solid hazards!)
    if (this.laneDecisionTimer <= 0) {
      this.laneDecisionTimer = 0.35;
      let desiredLat = 0;

      // Look for an upcoming stunt ramp within 90m to launch off!
      for (const r of trackWorld.ramps || []) {
        const dist = r.position.distanceTo(playerCar.position);
        if (dist > 14 && dist < 85) {
          const toR = r.position.clone().sub(playerCar.position);
          const fwdDot = toR.x * closest.tangent.x + toR.z * closest.tangent.z;
          if (fwdDot > 10) {
            const rClosest = track.getClosestSample(r.position);
            desiredLat = rClosest.lateral;
            break;
          }
        }
      }

      // Otherwise hunt nearby intact destructible props to grind Nitro!
      if (desiredLat === 0) {
        for (const p of trackWorld.destructibles || []) {
          if (!p.intact) continue;
          const dist = p.position.distanceTo(playerCar.position);
          if (dist > 12 && dist < 70) {
            const toP = p.position.clone().sub(playerCar.position);
            const fwdDot = toP.x * closest.tangent.x + toP.z * closest.tangent.z;
            if (fwdDot > 8) {
              const pClosest = track.getClosestSample(p.position);
              desiredLat = THREE.MathUtils.clamp(pClosest.lateral, -(track.halfWidth - 3.2), track.halfWidth - 3.2);
              break;
            }
          }
        }
      }

      this.targetLane = desiredLat;
    }

    // 2. Urgent Obstacle Avoidance (Dodge Solid Hazards & Civilian Traffic cleanly!)
    let avoidLat = this.targetLane;
    const dangerCheck = (pos: THREE.Vector3, margin: number) => {
      const dx = pos.x - playerCar.position.x;
      const dz = pos.z - playerCar.position.z;
      const fwd = dx * closest.tangent.x + dz * closest.tangent.z;
      if (fwd > 4 && fwd < 58) {
        const lat = dx * closest.right.x + dz * closest.right.z;
        if (Math.abs(lat - avoidLat) < margin) {
          // Swerve cleanly to the open side (aiming for a close Near-Miss!)
          avoidLat = lat > 0 ? Math.max(-(track.halfWidth - 3.4), lat - (margin + 1.4)) : Math.min(track.halfWidth - 3.4, lat + (margin + 1.4));
        }
      }
    };

    for (const h of trackWorld.solidHazards || []) dangerCheck(h.position, 4.2);
    for (const tv of trafficVehicles || []) dangerCheck(tv.position, 3.6);

    const aimPoint = nearFrame.point.clone().addScaledVector(nearFrame.right, avoidLat);
    const toAimX = aimPoint.x - playerCar.position.x;
    const toAimZ = aimPoint.z - playerCar.position.z;
    const targetHeading = Math.atan2(toAimX, toAimZ);

    // Shortest signed angle error (-PI..+PI)
    let angleErr = targetHeading - playerCar.heading;
    while (angleErr > Math.PI) angleErr -= Math.PI * 2;
    while (angleErr < -Math.PI) angleErr += Math.PI * 2;

    // Invert sign because +steer turns RIGHT while +heading turns LEFT in Three.js Y-up
    const steer = THREE.MathUtils.clamp(-angleErr * 1.95, -1, 1);

    // 3. Corner Sharpness -> Throttle, Braking & Stylish Handbrake Drift!
    const cornerDot = closest.tangent.dot(farFrame.tangent);
    const isSharpCorner = cornerDot < 0.86;
    const isMediumCorner = cornerDot < 0.94;

    let throttle = 1.0;
    let brake = 0.0;
    let handbrake = false;

    if (isSharpCorner && playerCar.speedMph > 95) {
      brake = 0.45;
      throttle = 0.35;
      handbrake = Math.abs(steer) > 0.42;
    } else if (isMediumCorner && playerCar.speedMph > 135) {
      throttle = 0.72;
    }

    // 4. Smart Manual-Tap Nitro & Perfect Nitro Timing on Straights!
    let nitroJustPressed = false;
    if (this.nitroTapCooldown <= 0 && !isSharpCorner && !playerCar.isAirborne) {
      if (nitroSystem.state === 'idle' && nitroSystem.fuel >= 36 && cornerDot > 0.96) {
        nitroJustPressed = true;
        this.nitroTapCooldown = 0.55;
      } else if (nitroSystem.isInPerfectZone()) {
        // Nail the Perfect Nitro gold sweet-spot!
        nitroJustPressed = true;
        this.nitroTapCooldown = 0.65;
      }
    }

    // 5. Occasional Showboat High-Beam Flash / Horn
    let reactType: 'HORN' | 'FLASH' | 'TAUNT' | null = null;
    if (this.reactTimer <= 0 && playerCar.speedMph > 80) {
      this.reactTimer = 7.5 + Math.random() * 5.0;
      reactType = Math.random() > 0.5 ? 'FLASH' : 'TAUNT';
    }

    return {
      throttle,
      brake,
      steer,
      handbrake,
      nitro: nitroSystem.isBurning(),
      nitroJustPressed,
      reactType
    };
  }
}
