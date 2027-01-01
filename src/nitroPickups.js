import * as THREE from 'three';

const TARGET_JUMP_MPH = 200;
const TARGET_JUMP_MS = TARGET_JUMP_MPH / 2.23694; // ~89.41 m/s

/**
 * Glowing 3D Nitrous Oxide (N2O) Pickups placed down the straight highway.
 * Driving through one instantly rockets the car to 200+ MPH, refills N2O to 100%,
 * and triggers a hyper-boost shockwave!
 */
export class NitroPickupManager {
  constructor(scene, track) {
    this.scene = scene;
    this.pickups = [];

    // Shared glowing geometries & materials (HDR emissive triggers UnrealBloomPass & Planar Reflections!)
    const bottleGeom = new THREE.CylinderGeometry(0.42, 0.42, 1.35, 16);
    const capGeom = new THREE.CylinderGeometry(0.18, 0.36, 0.35, 14);
    const ringGeom = new THREE.TorusGeometry(1.15, 0.08, 12, 28);
    ringGeom.rotateX(Math.PI / 2);

    const bottleMat = new THREE.MeshStandardMaterial({
      color: 0x00d8ff,
      emissive: 0x00eaff,
      emissiveIntensity: 3.4,
      metalness: 0.5,
      roughness: 0.15
    });

    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x38f8ff,
      emissive: 0x00f0ff,
      emissiveIntensity: 4.2,
      roughness: 0.1
    });

    const capMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xa0f4ff,
      emissiveIntensity: 2.2,
      metalness: 0.85,
      roughness: 0.2
    });

    // Place 14 pickups along the 2.4 km straightaway across alternating lanes
    const laneOffsets = [0, -5.5, 5.5, -3.0, 4.5, 0, -6.0, 6.0, -2.5, 3.5, 0, -5.0, 5.0, 0];
    const startZ = -110;
    const spacingZ = 155;

    for (let i = 0; i < laneOffsets.length; i++) {
      const z = startZ - i * spacingZ;
      if (z < track.endZ + 80) break;
      const x = laneOffsets[i];

      const group = new THREE.Group();
      group.position.set(x, 1.25, z);

      const bottle = new THREE.Mesh(bottleGeom, bottleMat);
      bottle.rotation.z = 0.28; // tilted stylized N2O cylinder

      const cap = new THREE.Mesh(capGeom, capMat);
      cap.position.set(-0.22, 0.78, 0);
      cap.rotation.z = 0.28;

      const ring = new THREE.Mesh(ringGeom, ringMat);
      ring.position.y = -0.95; // hovering energy halo right above wet asphalt!

      group.add(bottle, cap, ring);
      scene.add(group);

      this.pickups.push({
        group,
        bottle,
        ring,
        baseX: x,
        baseZ: z,
        active: true,
        respawnTimer: 0,
        phase: i * 0.85
      });
    }
  }

  resetAll() {
    for (const p of this.pickups) {
      p.active = true;
      p.respawnTimer = 0;
      p.group.visible = true;
    }
  }

  /**
   * Animates pickups and checks collision with the player car.
   * Returns pickup event { position } if collected this frame, else null.
   */
  update(dt, elapsed, playerCar) {
    let collected = null;

    for (const p of this.pickups) {
      if (!p.active) {
        p.respawnTimer -= dt;
        if (p.respawnTimer <= 0) {
          p.active = true;
          p.group.visible = true;
        }
        continue;
      }

      // Spin & hover animation
      p.bottle.rotation.y = elapsed * 2.6 + p.phase;
      p.group.position.y = 1.25 + Math.sin(elapsed * 3.4 + p.phase) * 0.22;
      const pulse = 1.0 + Math.sin(elapsed * 5.0 + p.phase) * 0.12;
      p.ring.scale.set(pulse, pulse, 1);

      // Check pickup collection radius
      const dx = playerCar.position.x - p.baseX;
      const dz = playerCar.position.z - p.baseZ;
      if (dx * dx + dz * dz < 3.4 * 3.4) {
        p.active = false;
        p.respawnTimer = 8.0;
        p.group.visible = false;

        // INSTANTLY JUMP CAR TO 200+ MPH along current heading!
        const fwdX = Math.sin(playerCar.heading);
        const fwdZ = Math.cos(playerCar.heading);
        const currentSpeed = Math.hypot(playerCar.velocity.x, playerCar.velocity.z);
        const newSpeed = Math.min(255 / 2.23694, Math.max(TARGET_JUMP_MS, currentSpeed + 14.0));

        playerCar.velocity.x = fwdX * newSpeed;
        playerCar.velocity.z = fwdZ * newSpeed;
        playerCar.speed = newSpeed;
        playerCar.speedMph = newSpeed * 2.23694;
        if (playerCar.speedMph > playerCar.topSpeedMph) playerCar.topSpeedMph = playerCar.speedMph;

        playerCar.nitro = 100;
        playerCar.accelIntensity = 1.0;
        playerCar.pitchVel -= 0.95; // visceral rear squat punch!
        playerCar.backfireTimer = 0.25;

        collected = { position: new THREE.Vector3(p.baseX, 0.9, p.baseZ) };
      }
    }

    return collected;
  }
}
