import * as THREE from 'three';
import {
  AI_RIVAL_COUNT,
  TRAFFIC_COUNT,
  NEAR_MISS_DIST,
  NEAR_MISS_MIN_MPH
} from './config.js';
import { createSupercarMesh } from './carBuilder.js';

/**
 * Competitive Street-Racing AI Rival with strategic Nitro bursts & Knockdown wrecking!
 */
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
    this.totalProgress = startT;
    this.lap = 1;

    // Knockdown wreck state
    this.wreckedTimer = 0;
    this.wreckSpinVel = 0;
    this.reset();
  }

  setTrack(newTrack) {
    this.track = newTrack;
    this.reset();
  }

  reset() {
    this.trackT = this.startT;
    this.totalProgress = this.startT;
    this.lap = 1;
    this.speed = 0;
    this.wreckedTimer = 0;
    this.wreckSpinVel = 0;
    this.visual.root.visible = true;
    const frame = this.track.getFrameAt(this.trackT);
    this.position.copy(frame.point).addScaledVector(frame.right, this.laneOffset);
    this.heading = Math.atan2(frame.tangent.x, frame.tangent.z);
    this.visual.root.position.copy(this.position);
    this.visual.root.rotation.set(0, this.heading, 0);
  }

  triggerKnockdown(spinDir = 1) {
    if (this.wreckedTimer > 0) return false;
    this.wreckedTimer = 3.2;
    this.wreckSpinVel = spinDir * 9.5;
    this.speed *= 0.25;
    return true;
  }

  update(dt, canDrive, playerProgress) {
    if (!canDrive) return;

    if (this.wreckedTimer > 0) {
      this.wreckedTimer -= dt;
      this.heading += this.wreckSpinVel * dt;
      this.wreckSpinVel *= Math.pow(0.25, dt);
      this.visual.root.rotation.y = this.heading;
      this.visual.bodyGroup.rotation.z = Math.sin(this.wreckedTimer * 10) * 0.16;
      if (this.wreckedTimer <= 0) {
        // Respawn rival back onto the track smoothly
        const frame = this.track.getFrameAt(this.trackT);
        this.heading = Math.atan2(frame.tangent.x, frame.tangent.z);
        this.visual.bodyGroup.rotation.z = 0;
      }
      return;
    }

    const prevPos = this.position.clone();
    const currFrame = this.track.getFrameAt(this.trackT);
    const aheadFrame = this.track.getFrameAt((this.trackT + 0.025) % 1);
    const cornerDot = currFrame.tangent.dot(aheadFrame.tangent);
    const cornerSlowdown = THREE.MathUtils.clamp((cornerDot - 0.85) / 0.15, 0.58, 1.0);

    // Fair light rubber-banding
    const gap = playerProgress - this.totalProgress;
    const rubberBand = THREE.MathUtils.clamp(gap * 12.0, -7.0, 9.5);
    const targetSpeed = (this.baseSpeed + rubberBand) * cornerSlowdown;

    this.speed = THREE.MathUtils.lerp(this.speed, targetSpeed, Math.min(1, dt * 2.2));
    const deltaT = (this.speed * dt) / this.track.totalLength;
    this.trackT = (this.trackT + deltaT) % 1;
    this.totalProgress += deltaT;
    this.lap = Math.max(1, Math.floor(this.totalProgress) + 1);

    const frame = this.track.getFrameAt(this.trackT);
    const wobble = Math.sin(this.totalProgress * 10.0 + this.laneOffset) * 1.6;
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

    const aiBoost = cornerDot > 0.99 && this.speed > 58;
    for (const f of this.visual.flames) {
      f.visible = aiBoost;
      if (aiBoost) f.scale.set(0.85, 0.85, 0.75 + Math.random() * 0.45);
    }
  }
}

/**
 * Spawns 6 competitive AI Rivals with varied automotive colors.
 */
export function createAIRivals(scene, track, carbonPBR, volumetricLights) {
  const palette = [
    { name: 'VEX', color: 0xb8141c, caliper: 0xffb800, lane: 5.2, speed: 69 },
    { name: 'SOLARIS', color: 0xb8c2cc, caliper: 0xd91828, lane: -5.2, speed: 66 },
    { name: 'PHANTOM', color: 0x1c3a6e, caliper: 0x52a8ff, lane: 0.4, speed: 72 },
    { name: 'VIPER', color: 0xd67c14, caliper: 0x111111, lane: -2.4, speed: 67.5 },
    { name: 'REAPER', color: 0x1f5e3e, caliper: 0xffcc00, lane: 2.8, speed: 70.5 },
    { name: 'APEX', color: 0x4f2b68, caliper: 0x00eeff, lane: -6.8, speed: 65 }
  ];

  const rivals = [];
  for (let i = 0; i < Math.min(AI_RIVAL_COUNT, palette.length); i++) {
    const cfg = palette[i];
    const visual = createSupercarMesh({
      bodyColor: cfg.color,
      underglowColor: cfg.caliper,
      carbonPBR,
      volumetricManager: i < 3 ? volumetricLights : null,
      isPlayer: false
    });
    scene.add(visual.root);
    rivals.push(
      new AIRacer(visual, track, {
        startT: 0.036 + Math.floor(i / 2) * 0.004,
        laneOffset: cfg.lane,
        baseSpeed: cfg.speed,
        name: cfg.name
      })
    );
  }
  return rivals;
}

/**
 * Moving Civilian Traffic Manager (Sedans, Vans & Box Trucks)
 * with headlights, taillights, blinking amber turn signals & Near-Miss detection!
 */
export class TrafficManager {
  constructor(scene, track) {
    this.scene = scene;
    this.track = track;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.vehicles = [];

    this.spawnTraffic();
  }

  createTrafficMesh(kind) {
    const g = new THREE.Group();
    const colors = [0x3b4452, 0x707b8a, 0x1e2c3e, 0x6e2828, 0x425248, 0x9aa4b0];
    const bodyCol = colors[Math.floor(Math.random() * colors.length)];
    const bodyMat = new THREE.MeshStandardMaterial({ color: bodyCol, metalness: 0.5, roughness: 0.35 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x0a1018, metalness: 0.3, roughness: 0.1 });
    const hlMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4d6, emissiveIntensity: 3.2 });
    const tlMat = new THREE.MeshStandardMaterial({ color: 0xff1122, emissive: 0xff1122, emissiveIntensity: 2.8 });
    const blinkMat = new THREE.MeshStandardMaterial({ color: 0xffaa00, emissive: 0xff9900, emissiveIntensity: 2.2 });

    let length = 4.4, width = 1.9, height = 1.45;
    if (kind === 'van') {
      length = 5.0; width = 2.05; height = 2.05;
      const body = new THREE.Mesh(new THREE.BoxGeometry(width, 1.55, length), bodyMat);
      body.position.y = 1.05;
      g.add(body);
    } else if (kind === 'truck') {
      length = 6.8; width = 2.35; height = 2.95;
      const cab = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.9, 2.0), bodyMat);
      cab.position.set(0, 1.25, 2.1);
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(width, 2.4, 4.6),
        new THREE.MeshStandardMaterial({ color: 0xc2c8d0, roughness: 0.65 })
      );
      box.position.set(0, 1.65, -1.0);
      g.add(cab, box);
    } else {
      // Sedan
      const lower = new THREE.Mesh(new THREE.BoxGeometry(width, 0.72, length), bodyMat);
      lower.position.y = 0.62;
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.56, 2.1), glassMat);
      cabin.position.set(0, 1.18, -0.15);
      g.add(lower, cabin);
    }

    // Headlights & Taillights
    const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.08), hlMat);
    hlL.position.set(-width * 0.34, 0.72, length * 0.5 + 0.02);
    const hlR = hlL.clone();
    hlR.position.x = width * 0.34;
    const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.08), tlMat);
    tlL.position.set(-width * 0.34, 0.76, -length * 0.5 - 0.02);
    const tlR = tlL.clone();
    tlR.position.x = width * 0.34;

    // Blinking amber turn signal
    const blinker = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.09), blinkMat);
    blinker.position.set(width * 0.44, 0.76, -length * 0.5 - 0.03);

    g.add(hlL, hlR, tlL, tlR, blinker);
    return { mesh: g, blinker, halfL: length * 0.5, halfW: width * 0.5 };
  }

  spawnTraffic() {
    this.disposeChildren();
    const kinds = ['sedan', 'sedan', 'van', 'truck'];

    for (let i = 0; i < TRAFFIC_COUNT; i++) {
      const kind = kinds[i % kinds.length];
      const built = this.createTrafficMesh(kind);
      this.group.add(built.mesh);

      const oncoming = i % 3 === 0; // Mix of same-way & oncoming two-way traffic!
      const laneOffset = oncoming
        ? -(3.8 + (i % 2) * 3.8)
        : (3.8 + (i % 2) * 3.8);

      const startT = 0.12 + (i / TRAFFIC_COUNT) * 0.82;
      this.vehicles.push({
        mesh: built.mesh,
        blinker: built.blinker,
        halfL: built.halfL,
        halfW: built.halfW,
        t: startT,
        laneOffset,
        speed: oncoming ? -(18 + (i % 3) * 4) : (20 + (i % 3) * 4.5),
        position: new THREE.Vector3(),
        nearMissCooldown: 0,
        hasBlinker: i % 2 === 0
      });
    }
  }

  setTrack(newTrack) {
    this.track = newTrack;
    this.spawnTraffic();
  }

  update(dt, elapsed, playerCar) {
    const events = {
      nearMiss: null,
      trafficCrash: null
    };

    const blinkOn = Math.floor(elapsed * 2.8) % 2 === 0;

    for (const v of this.vehicles) {
      const deltaT = (v.speed * dt) / this.track.totalLength;
      v.t = ((v.t + deltaT) % 1 + 1) % 1;

      const frame = this.track.getFrameAt(v.t);
      const lat = THREE.MathUtils.clamp(v.laneOffset, -(this.track.halfWidth - 2.6), this.track.halfWidth - 2.6);
      v.position.copy(frame.point).addScaledVector(frame.right, lat);
      v.mesh.position.copy(v.position);

      let yaw = Math.atan2(frame.tangent.x, frame.tangent.z);
      if (v.speed < 0) yaw += Math.PI;
      v.mesh.rotation.y = yaw;
      v.blinker.visible = v.hasBlinker && blinkOn;

      if (v.nearMissCooldown > 0) v.nearMissCooldown -= dt;

      // Player proximity check (skip while airborne clearing traffic over a ramp!)
      if (playerCar.isAirborne && playerCar.position.y > v.position.y + 2.4) continue;

      const dx = playerCar.position.x - v.position.x;
      const dz = playerCar.position.z - v.position.z;
      const dist = Math.hypot(dx, dz);

      const hitRadius = v.halfW + 1.15;
      if (dist < hitRadius) {
        const nx = dx / Math.max(0.01, dist);
        const nz = dz / Math.max(0.01, dist);
        events.trafficCrash = {
          position: v.position.clone().add(new THREE.Vector3(0, 0.8, 0)),
          normal: new THREE.Vector3(nx, 0, nz)
        };
        v.nearMissCooldown = 2.0;
      } else if (
        dist < NEAR_MISS_DIST &&
        v.nearMissCooldown <= 0 &&
        playerCar.speedMph >= NEAR_MISS_MIN_MPH
      ) {
        v.nearMissCooldown = 2.5;
        events.nearMiss = {
          relSpeed: Math.abs(playerCar.speed - v.speed)
        };
      }
    }

    return events;
  }

  disposeChildren() {
    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.vehicles.length = 0;
  }
}
