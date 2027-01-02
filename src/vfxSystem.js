import * as THREE from 'three';

/**
 * NFS (2015) Ventura Bay VFX Engine:
 * 1. Glowing Red Taillight Ribbon Light-Trails (long-exposure night streaks behind both taillights)
 * 2. 3D Midnight Rain Streaks whipping past the camera at speed
 * 3. Wet-Asphalt Tire Rain-Spray Roostertails + Drift Tire Smoke
 * 4. Seamless Connected Wet-Asphalt Skidmark Ribbons
 * 5. Emissive Crash Sparks & Tumbling Carbon/Glass Debris Shards
 */
export class RacingVFXSystem {
  constructor(scene, isMobile = false) {
    this.scene = scene;
    this.dummy = new THREE.Object3D();
    this.color = new THREE.Color();
    this._lookTarget = new THREE.Vector3();
    this._epLeft = new THREE.Vector3();
    this._epRight = new THREE.Vector3();

    // =========================================================================
    // 1. NFS 2015 TAILLIGHT RIBBON LIGHT-TRAILS (Left & Right glowing red streaks)
    // =========================================================================
    this.trailLength = isMobile ? 16 : 26;
    this.taillightTrails = [this.createTaillightRibbon(scene), this.createTaillightRibbon(scene)];

    // =========================================================================
    // 2. 3D MIDNIGHT RAIN STREAKS + PERIPHERAL AERODYNAMIC SPEED STREAKS
    // =========================================================================
    this.rainCount = isMobile ? 85 : 260;
    this.rainDrops = [];
    const rainGeom = new THREE.BoxGeometry(0.018, 1.35, 0.018);
    const rainMat = new THREE.MeshBasicMaterial({
      color: 0xaadfff,
      transparent: true,
      opacity: 0.30,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.rainMesh = new THREE.InstancedMesh(rainGeom, rainMat, this.rainCount);
    this.rainMesh.frustumCulled = false;

    for (let i = 0; i < this.rainCount; i++) {
      this.rainDrops.push({
        x: (Math.random() - 0.5) * 48,
        y: Math.random() * 22,
        z: (Math.random() - 0.5) * 48,
        speed: 26 + Math.random() * 14
      });
    }
    scene.add(this.rainMesh);

    // Peripheral High-Speed Wind / Aerodynamic Streaks (> 105 MPH & NOS!)
    this.streakCount = 48;
    this.streaks = [];
    const streakGeom = new THREE.BoxGeometry(0.022, 0.022, 3.8);
    this.streakMat = new THREE.MeshBasicMaterial({
      color: 0xd8ecff,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.streakMesh = new THREE.InstancedMesh(streakGeom, this.streakMat, this.streakCount);
    this.streakMesh.frustumCulled = false;
    for (let i = 0; i < this.streakCount; i++) {
      const ang = (i / this.streakCount) * Math.PI * 2 + Math.random() * 0.25;
      const rad = 4.6 + Math.random() * 5.2;
      this.streaks.push({
        ang,
        rad,
        zOff: Math.random() * 28
      });
    }
    scene.add(this.streakMesh);

    // =========================================================================
    // 3. EMISSIVE CRASH & WALL-SCRAPE SPARKS (triggers UnrealBloomPass!)
    // =========================================================================
    this.maxSparks = 240;
    this.sparks = [];
    this.sparkCursor = 0;

    const sparkGeom = new THREE.BoxGeometry(0.055, 0.055, 0.72);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeom, sparkMat, this.maxSparks);
    this.sparkMesh.frustumCulled = false;

    for (let i = 0; i < this.maxSparks; i++) {
      this.sparks.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.5
      });
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
      this.sparkMesh.setColorAt(i, new THREE.Color(0xffaa33));
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
    scene.add(this.sparkMesh);

    // =========================================================================
    // 4. TUMBLING CRASH DEBRIS SHARDS
    // =========================================================================
    this.maxDebris = 70;
    this.debris = [];
    this.debrisCursor = 0;

    const debrisGeom = new THREE.BoxGeometry(0.24, 0.04, 0.34);
    const debrisMat = new THREE.MeshStandardMaterial({
      color: 0x1a2232,
      metalness: 0.75,
      roughness: 0.25
    });
    this.debrisMesh = new THREE.InstancedMesh(debrisGeom, debrisMat, this.maxDebris);
    this.debrisMesh.frustumCulled = false;

    for (let i = 0; i < this.maxDebris; i++) {
      this.debris.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        rotVel: new THREE.Vector3(),
        life: 0,
        maxLife: 1.2,
        scale: 1
      });
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    scene.add(this.debrisMesh);

    // =========================================================================
    // 5. DRIFT TIRE SMOKE & WET RAIN-SPRAY MIST
    // =========================================================================
    this.maxSmoke = 180;
    this.smoke = [];
    this.smokeCursor = 0;
    this.smokeAccum = 0;
    this.sprayAccum = 0;

    const puffCanvas = document.createElement('canvas');
    puffCanvas.width = 64;
    puffCanvas.height = 64;
    const pCtx = puffCanvas.getContext('2d');
    const grad = pCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(225, 242, 255, 0.56)');
    grad.addColorStop(0.5, 'rgba(150, 200, 255, 0.22)');
    grad.addColorStop(1, 'rgba(100, 150, 220, 0.0)');
    pCtx.fillStyle = grad;
    pCtx.fillRect(0, 0, 64, 64);
    const puffTex = new THREE.CanvasTexture(puffCanvas);

    const smokeGeom = new THREE.PlaneGeometry(1.4, 1.4);
    const smokeMat = new THREE.MeshBasicMaterial({
      map: puffTex,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.smokeMesh = new THREE.InstancedMesh(smokeGeom, smokeMat, this.maxSmoke);
    this.smokeMesh.frustumCulled = false;

    for (let i = 0; i < this.maxSmoke; i++) {
      this.smoke.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.85,
        size: 0.7
      });
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.smokeMesh.instanceMatrix.needsUpdate = true;
    scene.add(this.smokeMesh);

    // =========================================================================
    // 6. SEAMLESS CONNECTED WET-ASPHALT SKIDMARKS (Ring Buffer)
    // =========================================================================
    this.maxSkids = 420;
    this.skidCursor = 0;
    this.prevTirePos = [null, null];

    const skidGeom = new THREE.PlaneGeometry(0.36, 1.0);
    skidGeom.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x04060c,
      transparent: true,
      opacity: 0.50,
      depthWrite: false
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeom, skidMat, this.maxSkids);
    this.skidMesh.frustumCulled = false;

    for (let i = 0; i < this.maxSkids; i++) {
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.skidMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
    scene.add(this.skidMesh);
  }

  /**
   * Builds a dynamic vertex-colored additive ribbon mesh for NFS 2015 taillight light-trails.
   */
  createTaillightRibbon(scene) {
    const count = this.trailLength;
    const positions = new Float32Array(count * 2 * 3);
    const colors = new Float32Array(count * 2 * 3);
    const indices = [];

    for (let i = 0; i < count - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.setIndex(indices);

    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    const mesh = new THREE.Mesh(geom, mat);
    mesh.frustumCulled = false;
    scene.add(mesh);

    const history = [];
    for (let i = 0; i < count; i++) {
      history.push(new THREE.Vector3(0, -10, 0));
    }

    return { mesh, geom, history, initialized: false };
  }

  resetTrails() {
    for (const tr of this.taillightTrails) {
      tr.initialized = false;
    }
    this.prevTirePos = [null, null];
  }

  /**
   * Updates the iconic NFS 2015 glowing red taillight light-trails behind the player car.
   */
  updateTaillightTrails(playerCar, isBraking) {
    const sinH = Math.sin(playerCar.heading);
    const cosH = Math.cos(playerCar.heading);
    const rightX = cosH;
    const rightZ = -sinH;
    const backX = -sinH * 2.58;
    const backZ = -cosH * 2.58;

    this._epLeft.set(
      playerCar.position.x + backX - rightX * 0.86,
      playerCar.position.y + 0.78 + playerCar.heave,
      playerCar.position.z + backZ - rightZ * 0.86
    );
    this._epRight.set(
      playerCar.position.x + backX + rightX * 0.86,
      playerCar.position.y + 0.78 + playerCar.heave,
      playerCar.position.z + backZ + rightZ * 0.86
    );
    const endpoints = [this._epLeft, this._epRight];

    // Trail intensity scales with speed and flares brightly under braking/drifting!
    const speedGlow = THREE.MathUtils.clamp((playerCar.speedMph - 22) / 110, 0, 1);
    const intensity = speedGlow * (isBraking ? 2.6 : (playerCar.isDrifting ? 1.85 : 1.25));

    for (let side = 0; side < 2; side++) {
      const tr = this.taillightTrails[side];
      const ep = endpoints[side];

      if (!tr.initialized || tr.history[0].distanceTo(ep) > 12) {
        for (let i = 0; i < this.trailLength; i++) tr.history[i].copy(ep);
        tr.initialized = true;
      } else {
        for (let i = this.trailLength - 1; i > 0; i--) {
          tr.history[i].copy(tr.history[i - 1]);
        }
        tr.history[0].copy(ep);
      }

      const posAttr = tr.geom.attributes.position;
      const colAttr = tr.geom.attributes.color;
      const halfH = isBraking ? 0.085 : 0.06;

      for (let i = 0; i < this.trailLength; i++) {
        const p = tr.history[i];
        const fade = Math.pow(1.0 - i / (this.trailLength - 1), 1.8) * intensity;

        const vIdx = i * 2;
        posAttr.setXYZ(vIdx, p.x, p.y + halfH * (1 - i / this.trailLength * 0.5), p.z);
        posAttr.setXYZ(vIdx + 1, p.x, p.y - halfH * (1 - i / this.trailLength * 0.5), p.z);

        // HDR crimson/red-pink glow (triggers selective bloom!)
        const r = 2.6 * fade;
        const g = 0.14 * fade;
        const b = 0.34 * fade;
        colAttr.setXYZ(vIdx, r, g, b);
        colAttr.setXYZ(vIdx + 1, r, g, b);
      }

      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
    }
  }

  spawnCrashEffect(position, normal, carVelocity, intensity = 0.6, isScrape = false) {
    const sparkCount = isScrape
      ? Math.ceil(3 + intensity * 6)
      : Math.ceil(18 + intensity * 36);

    for (let i = 0; i < sparkCount; i++) {
      const idx = this.sparkCursor;
      const s = this.sparks[idx];
      this.sparkCursor = (this.sparkCursor + 1) % this.maxSparks;

      s.active = true;
      s.pos.copy(position);
      s.pos.x += (Math.random() - 0.5) * 0.45;
      s.pos.y += Math.random() * 0.35;
      s.pos.z += (Math.random() - 0.5) * 0.45;

      const spread = isScrape ? 7.5 : 15.0;
      s.vel.set(
        carVelocity.x * 0.35 + normal.x * (5 + Math.random() * 12) + (Math.random() - 0.5) * spread,
        2.5 + Math.random() * (isScrape ? 5.5 : 9.5),
        carVelocity.z * 0.35 + normal.z * (5 + Math.random() * 12) + (Math.random() - 0.5) * spread
      );
      s.maxLife = 0.28 + Math.random() * (isScrape ? 0.26 : 0.48);
      s.life = s.maxLife;

      const hot = Math.random();
      if (hot > 0.6) this.color.setRGB(3.2, 2.5, 1.2);
      else if (hot > 0.2) this.color.setRGB(3.5, 1.4, 0.25);
      else this.color.setRGB(2.4, 2.8, 3.6);
      this.sparkMesh.setColorAt(idx, this.color);
    }
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;

    if (!isScrape && intensity > 0.32) {
      const debrisCount = Math.ceil(6 + intensity * 14);
      for (let i = 0; i < debrisCount; i++) {
        const d = this.debris[this.debrisCursor];
        this.debrisCursor = (this.debrisCursor + 1) % this.maxDebris;

        d.active = true;
        d.pos.copy(position);
        d.vel.set(
          carVelocity.x * 0.4 + normal.x * (4 + Math.random() * 10) + (Math.random() - 0.5) * 12,
          4.0 + Math.random() * 8.0,
          carVelocity.z * 0.4 + normal.z * (4 + Math.random() * 10) + (Math.random() - 0.5) * 12
        );
        d.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
        d.rotVel.set((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18);
        d.maxLife = 0.85 + Math.random() * 0.65;
        d.life = d.maxLife;
        d.scale = 0.55 + Math.random() * 0.9;
      }
    }
  }

  /**
   * Emits billowing drift smoke, wet-road rain spray roostertails, and continuous connected skidmarks.
   */
  emitTireEffects(dt, playerCar) {
    const rearTires = playerCar.getRearTireWorldPositions();

    // 1. High-speed Wet Asphalt Rain-Spray Mist (NFS 2015 signature wet roostertails!)
    if (playerCar.speedMph > 35 && !playerCar.isDrifting) {
      this.sprayAccum += dt * (playerCar.speedMph * 0.22);
      while (this.sprayAccum >= 1.0) {
        this.sprayAccum -= 1.0;
        for (const tirePos of rearTires) {
          const sm = this.smoke[this.smokeCursor];
          this.smokeCursor = (this.smokeCursor + 1) % this.maxSmoke;

          sm.active = true;
          sm.pos.copy(tirePos);
          sm.pos.y = 0.22;
          sm.vel.set(
            (Math.random() - 0.5) * 1.6 - playerCar.velocity.x * 0.14,
            1.1 + Math.random() * 1.2,
            (Math.random() - 0.5) * 1.6 - playerCar.velocity.z * 0.14
          );
          sm.maxLife = 0.34 + Math.random() * 0.2;
          sm.life = sm.maxLife;
          sm.size = 0.42 + (playerCar.speedMph / 220) * 0.35;
        }
      }
    }

    // 2. Drift OR Launch-Wheelspin Burnout Tire Smoke & Continuous Connected Skidmarks
    const burningRubber = playerCar.isDrifting || playerCar.wheelspin > 0.25;
    if (burningRubber) {
      const slipNorm = Math.min(1, Math.max(playerCar.absDriftAngle / 0.55, playerCar.wheelspin));

      this.smokeAccum += dt * (28 + slipNorm * 45);
      while (this.smokeAccum >= 1.0) {
        this.smokeAccum -= 1.0;
        for (const tirePos of rearTires) {
          const sm = this.smoke[this.smokeCursor];
          this.smokeCursor = (this.smokeCursor + 1) % this.maxSmoke;

          sm.active = true;
          sm.pos.copy(tirePos);
          sm.pos.y = 0.28;
          sm.vel.set(
            (Math.random() - 0.5) * 2.2 - playerCar.velocity.x * 0.08,
            1.2 + Math.random() * 1.4,
            (Math.random() - 0.5) * 2.2 - playerCar.velocity.z * 0.08
          );
          sm.maxLife = 0.55 + Math.random() * 0.4;
          sm.life = sm.maxLife;
          sm.size = 0.75 + slipNorm * 0.65;
        }
      }

      // Connect each rear tire's previous position to its current position seamlessly!
      for (let i = 0; i < 2; i++) {
        const curr = rearTires[i];
        const prev = this.prevTirePos[i];
        if (prev) {
          const dist = curr.distanceTo(prev);
          if (dist > 0.35 && dist < 8.0) {
            const midX = (curr.x + prev.x) * 0.5;
            const midZ = (curr.z + prev.z) * 0.5;
            const angle = Math.atan2(curr.x - prev.x, curr.z - prev.z);

            this.dummy.position.set(midX, 0.032, midZ);
            this.dummy.rotation.set(0, angle, 0);
            this.dummy.scale.set(1.0, 1.0, dist + 0.12);
            this.dummy.updateMatrix();
            this.skidMesh.setMatrixAt(this.skidCursor, this.dummy.matrix);
            this.skidCursor = (this.skidCursor + 1) % this.maxSkids;
            this.skidMesh.instanceMatrix.needsUpdate = true;
            prev.copy(curr);
          } else if (dist >= 8.0) {
            prev.copy(curr);
          }
        } else {
          this.prevTirePos[i] = curr.clone();
        }
      }
    } else {
      this.prevTirePos[0] = null;
      this.prevTirePos[1] = null;
    }
  }

  update(dt, camera, playerCar, isBraking) {
    // 1. Update Taillight Ribbon Light-Trails
    if (playerCar) {
      this.updateTaillightTrails(playerCar, isBraking);
    }

    // 2. Update 3D Falling Midnight Rain Streaks around Camera
    const camPos = camera.position;
    const speedTilt = playerCar ? THREE.MathUtils.clamp(playerCar.speed * 0.012, 0, 0.72) : 0;
    const carHeading = playerCar ? playerCar.heading : 0;

    for (let i = 0; i < this.rainCount; i++) {
      const r = this.rainDrops[i];
      r.y -= r.speed * dt;
      if (r.y < 0.2) {
        r.y = 18 + Math.random() * 8;
        r.x = (Math.random() - 0.5) * 48;
        r.z = (Math.random() - 0.5) * 48;
      }

      this.dummy.position.set(camPos.x + r.x, r.y, camPos.z + r.z);
      // Tilt rain streaks dynamically backward relative to driving direction
      this.dummy.rotation.set(speedTilt, carHeading, 0);
      this.dummy.scale.set(1, 0.85 + speedTilt * 1.4, 1);
      this.dummy.updateMatrix();
      this.rainMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.rainMesh.instanceMatrix.needsUpdate = true;

    // 2b. Update Peripheral High-Speed Aerodynamic Wind Streaks (> 58 MPH, amplified during hard acceleration & NOS!)
    const mph = playerCar ? playerCar.speedMph : 0;
    const accelBoost = playerCar ? playerCar.accelIntensity * 0.24 : 0;
    const streakAlpha =
      THREE.MathUtils.clamp((mph - 58) / 110, 0, 0.36) +
      (mph > 32 ? accelBoost : 0) +
      (playerCar && playerCar.isBoosting ? 0.20 : 0);
    this.streakMat.opacity = Math.min(0.65, streakAlpha);
    if (streakAlpha > 0.01 && playerCar) {
      const fwdX = Math.sin(carHeading);
      const fwdZ = Math.cos(carHeading);
      const rightX = Math.cos(carHeading);
      const rightZ = -Math.sin(carHeading);

      for (let i = 0; i < this.streakCount; i++) {
        const st = this.streaks[i];
        st.zOff -= (playerCar.speed * 1.45 + 30) * dt;
        if (st.zOff < -4) st.zOff = 24 + Math.random() * 6;

        const sideX = Math.cos(st.ang) * st.rad;
        const sideY = Math.max(0.45, Math.sin(st.ang) * st.rad * 0.55 + 2.2);

        this.dummy.position.set(
          playerCar.position.x + fwdX * st.zOff + rightX * sideX,
          sideY,
          playerCar.position.z + fwdZ * st.zOff + rightZ * sideX
        );
        this.dummy.rotation.set(0, carHeading, 0);
        this.dummy.scale.set(1, 1, 0.8 + (mph / 180) * 1.4);
        this.dummy.updateMatrix();
        this.streakMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.streakMesh.instanceMatrix.needsUpdate = true;
    }

    // 3. Update Sparks (reusing scratch _lookTarget — zero per-frame allocation!)
    let sparkDirty = false;
    const lookTarget = this._lookTarget;
    for (let i = 0; i < this.maxSparks; i++) {
      const s = this.sparks[i];
      if (!s.active) continue;
      sparkDirty = true;

      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      s.vel.y -= 24.0 * dt;
      s.pos.addScaledVector(s.vel, dt);

      if (s.pos.y < 0.05) {
        s.pos.y = 0.05;
        s.vel.y *= -0.45;
        s.vel.x *= 0.82;
        s.vel.z *= 0.82;
      }

      const lifeRatio = s.life / s.maxLife;
      const speedLen = Math.min(2.2, s.vel.length() * 0.08 + 0.35);

      this.dummy.position.copy(s.pos);
      lookTarget.copy(s.pos).add(s.vel);
      this.dummy.lookAt(lookTarget);
      this.dummy.scale.set(lifeRatio, lifeRatio, speedLen * lifeRatio);
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (sparkDirty) this.sparkMesh.instanceMatrix.needsUpdate = true;

    // 4. Update Debris
    let debrisDirty = false;
    for (let i = 0; i < this.maxDebris; i++) {
      const d = this.debris[i];
      if (!d.active) continue;
      debrisDirty = true;

      d.life -= dt;
      if (d.life <= 0) {
        d.active = false;
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      d.vel.y -= 22.0 * dt;
      d.pos.addScaledVector(d.vel, dt);
      if (d.pos.y < 0.06) {
        d.pos.y = 0.06;
        d.vel.y *= -0.42;
        d.vel.x *= 0.78;
        d.vel.z *= 0.78;
      }

      d.rot.x += d.rotVel.x * dt;
      d.rot.y += d.rotVel.y * dt;
      d.rot.z += d.rotVel.z * dt;

      const fade = Math.min(1, (d.life / d.maxLife) * 2.0);
      this.dummy.position.copy(d.pos);
      this.dummy.rotation.copy(d.rot);
      this.dummy.scale.setScalar(d.scale * fade);
      this.dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (debrisDirty) this.debrisMesh.instanceMatrix.needsUpdate = true;

    // 5. Update Smoke & Spray
    let smokeDirty = false;
    for (let i = 0; i < this.maxSmoke; i++) {
      const sm = this.smoke[i];
      if (!sm.active) continue;
      smokeDirty = true;

      sm.life -= dt;
      if (sm.life <= 0) {
        sm.active = false;
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      sm.pos.addScaledVector(sm.vel, dt);
      sm.vel.multiplyScalar(Math.pow(0.25, dt));

      const t = 1.0 - sm.life / sm.maxLife;
      const expand = sm.size * (0.65 + t * 2.4) * Math.sin(Math.min(1, (1 - t) * 1.4) * Math.PI * 0.5);

      this.dummy.position.copy(sm.pos);
      this.dummy.quaternion.copy(camera.quaternion);
      this.dummy.scale.set(expand, expand, expand);
      this.dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (smokeDirty) this.smokeMesh.instanceMatrix.needsUpdate = true;
  }
}
