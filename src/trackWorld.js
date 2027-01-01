import * as THREE from 'three';

/**
 * Dynamically builds the complete 3D environment for any of the 5 RaceTrack maps:
 * - Raised curbs, Start/Finish highway gantry, & instanced barriers/streetlamps
 * - Map-themed procedural instanced scenery (Downtown Skyscrapers, Red-Rock Canyon Mesas, Harbor Containers)
 * - Atmospheric Tunnels with rhythmic overhead sodium/cool-white light strips
 * - Brightly lit Asphalt-style Stunt Ramps (Flat, Curved Barrel-Roll, Cliff-Edge Kickers)
 * - Destructible Nitro-building Props (cones, bollards, crates, signs, barricades, glass, toll gates, fences)
 * - Solid Hazards (concrete pillars, shipping containers)
 */
export class TrackWorldBuilder {
  constructor(scene, track, pbrTextures) {
    this.scene = scene;
    this.track = track;
    this.group = new THREE.Group();
    scene.add(this.group);

    this.lampPositions = [];
    this.ramps = [];
    this.destructibles = [];
    this.solidHazards = [];
    this.totalInstances = 0;

    // Dynamic tunnel overhead specular light that follows player inside tunnels
    this.tunnelStripLight = new THREE.PointLight(track.def.theme.tunnelLight, 0, 26, 1.5);
    this.group.add(this.tunnelStripLight);

    this.buildCurbsAndGantry();
    this.buildStreetlampsAndBarriers(pbrTextures);
    this.buildThemedScenery(pbrTextures);
    this.buildTunnels();
    this.buildStuntRamps();
    this.buildARChevrons();
    this.buildDestructibleProps();
    this.buildSolidHazards();
  }

  buildCurbsAndGantry() {
    const track = this.track;
    const segments = 320;
    const up = new THREE.Vector3(0, 1, 0);

    const buildEdge = (sideSign) => {
      const positions = [];
      const indices = [];
      const inner = track.halfWidth + 0.05;
      const outer = track.halfWidth + 1.15;

      for (let i = 0; i <= segments; i++) {
        const t = track.closed ? ((i % segments) / segments) : (i / segments);
        const p = track.curve.getPointAt(t);
        const tan = track.curve.getTangentAt(t).normalize();
        const right = new THREE.Vector3().crossVectors(tan, up).normalize();
        const pIn = p.clone().addScaledVector(right, sideSign * inner);
        const pOut = p.clone().addScaledVector(right, sideSign * outer);

        positions.push(pIn.x, pIn.y + 0.14, pIn.z);
        positions.push(pOut.x, pOut.y + 0.14, pOut.z);

        if (i < segments) {
          const b = i * 2;
          if (sideSign > 0) indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
          else indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
        }
      }

      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geom.setIndex(indices);
      geom.computeVertexNormals();
      return new THREE.Mesh(
        geom,
        new THREE.MeshStandardMaterial({ color: 0x2a303a, roughness: 0.44, metalness: 0.15 })
      );
    };

    this.group.add(buildEdge(-1), buildEdge(1));

    // Start/Finish Highway Sign Gantry at t = 0.02
    const frame = track.getFrameAt(0.02);
    const gantry = new THREE.Group();
    gantry.position.copy(frame.point);
    gantry.rotation.y = Math.atan2(frame.tangent.x, frame.tangent.z);

    const steelMat = new THREE.MeshStandardMaterial({ color: 0x232934, metalness: 0.85, roughness: 0.32 });
    const span = track.roadWidth + 3.4;
    const pillarGeom = new THREE.BoxGeometry(0.95, 10.6, 1.2);
    const lp = new THREE.Mesh(pillarGeom, steelMat);
    lp.position.set(-span / 2, 5.3, 0);
    const rp = new THREE.Mesh(pillarGeom, steelMat);
    rp.position.set(span / 2, 5.3, 0);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(span + 1.2, 1.6, 1.3), steelMat);
    beam.position.set(0, 9.6, 0);

    const signCanvas = document.createElement('canvas');
    signCanvas.width = 512;
    signCanvas.height = 128;
    const sCtx = signCanvas.getContext('2d');
    sCtx.fillStyle = '#0d3b2e';
    sCtx.fillRect(0, 0, 512, 128);
    sCtx.strokeStyle = '#d8e4e0';
    sCtx.lineWidth = 6;
    sCtx.strokeRect(8, 8, 496, 112);
    sCtx.fillStyle = '#eef6f2';
    sCtx.font = 'bold 36px sans-serif';
    sCtx.textAlign = 'center';
    sCtx.fillText(track.name.toUpperCase(), 256, 58);
    sCtx.font = 'bold 24px sans-serif';
    sCtx.fillStyle = '#ffd27a';
    sCtx.fillText(`START / FINISH  •  ${track.def.tag}`, 256, 98);

    const signTex = new THREE.CanvasTexture(signCanvas);
    signTex.colorSpace = THREE.SRGBColorSpace;
    const signMesh = new THREE.Mesh(
      new THREE.BoxGeometry(12.2, 2.5, 0.2),
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissiveMap: signTex,
        emissive: 0xffffff,
        emissiveIntensity: 0.5,
        roughness: 0.35
      })
    );
    signMesh.position.set(0, 9.6, 0.78);
    const signBack = signMesh.clone();
    signBack.position.z = -0.78;
    signBack.rotation.y = Math.PI;

    const lineMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(track.roadWidth - 2.2, 1.5),
      new THREE.MeshStandardMaterial({ color: 0xd0d8e0, roughness: 0.35, transparent: true, opacity: 0.7 })
    );
    lineMesh.rotation.x = -Math.PI / 2;
    lineMesh.position.y = 0.04;

    gantry.add(lp, rp, beam, signMesh, signBack, lineMesh);
    this.group.add(gantry);

    // Dark urban/desert ground slab beneath map
    const groundColor = track.def.theme.sceneryStyle === 'canyon' ? 0x1a110e : 0x06080d;
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(3400, 3600),
      new THREE.MeshStandardMaterial({ color: groundColor, roughness: 0.85, metalness: 0.12 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.05, track.closed ? 0 : -1100);
    this.group.add(ground);
  }

  buildStreetlampsAndBarriers(pbrTextures) {
    const track = this.track;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    const lampCount = track.closed ? 76 : 96;
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x222832, metalness: 0.82, roughness: 0.36 });
    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.19, 9.8, 8), poleMat, lampCount);
    const arms = new THREE.InstancedMesh(new THREE.BoxGeometry(3.4, 0.15, 0.16), poleMat, lampCount);
    const bulbs = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.95, 0.16, 0.36),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 3.4 }),
      lampCount
    );

    for (let i = 0; i < lampCount; i++) {
      const t = i / lampCount;
      // Skip placing outdoor streetlamps inside tunnels
      if (track.isInTunnel(t)) {
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        poles.setMatrixAt(i, dummy.matrix);
        arms.setMatrixAt(i, dummy.matrix);
        bulbs.setMatrixAt(i, dummy.matrix);
        continue;
      }
      const frame = track.getFrameAt(t);
      const side = i % 2 === 0 ? 1 : -1;
      const basePos = frame.point.clone().addScaledVector(frame.right, side * (track.halfWidth + 1.85));
      const yaw = Math.atan2(frame.tangent.x, frame.tangent.z);

      dummy.scale.set(1, 1, 1);
      dummy.position.set(basePos.x, basePos.y + 4.9, basePos.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);

      const inArm = frame.right.clone().multiplyScalar(-side * 1.5);
      dummy.position.set(basePos.x + inArm.x, basePos.y + 9.65, basePos.z + inArm.z);
      dummy.updateMatrix();
      arms.setMatrixAt(i, dummy.matrix);

      const inBulb = frame.right.clone().multiplyScalar(-side * 2.75);
      const bulbWorld = new THREE.Vector3(basePos.x + inBulb.x, basePos.y + 9.5, basePos.z + inBulb.z);
      dummy.position.copy(bulbWorld);
      dummy.updateMatrix();
      bulbs.setMatrixAt(i, dummy.matrix);

      const lampHex = (i % 4 === 0) ? track.def.theme.lampCool : track.def.theme.lampWarm;
      color.setHex(lampHex);
      bulbs.setColorAt(i, color);
      this.lampPositions.push({ position: bulbWorld, color: lampHex });
    }
    poles.instanceMatrix.needsUpdate = true;
    arms.instanceMatrix.needsUpdate = true;
    bulbs.instanceMatrix.needsUpdate = true;
    if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
    this.group.add(poles, arms, bulbs);
    this.totalInstances += lampCount * 3;

    // Concrete Jersey Barriers
    const barrierSteps = 200;
    const totalBarriers = barrierSteps * 2;
    const barriers = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.68, 1.05, 5.2),
      new THREE.MeshStandardMaterial({
        map: pbrTextures.barrier.map,
        normalMap: pbrTextures.barrier.normalMap,
        roughness: 0.65,
        metalness: 0.12
      }),
      totalBarriers
    );
    barriers.frustumCulled = false;

    let bIdx = 0;
    for (let i = 0; i < barrierSteps; i++) {
      const t = i / barrierSteps;
      const frame = track.getFrameAt(t);
      const yaw = Math.atan2(frame.tangent.x, frame.tangent.z);
      for (const side of [-1, 1]) {
        const p = frame.point.clone().addScaledVector(frame.right, side * (track.halfWidth + 1.15));
        dummy.position.set(p.x, p.y + 0.52, p.z);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        barriers.setMatrixAt(bIdx++, dummy.matrix);
      }
    }
    barriers.instanceMatrix.needsUpdate = true;
    this.group.add(barriers);
    this.totalInstances += totalBarriers;
  }

  buildThemedScenery(pbrTextures) {
    const track = this.track;
    const style = track.def.theme.sceneryStyle;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    let seed = 1337 + track.id.length * 919;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const items = [];
    if (!track.closed) {
      // Straight highway canyon flanks
      for (let z = 120; z >= -2360; z -= 44) {
        for (const side of [-1, 1]) {
          for (const row of [0, 1]) {
            const dist = track.halfWidth + 22 + row * 36;
            items.push({
              x: side * (dist + (rand() - 0.5) * 10),
              z: z + (rand() - 0.5) * 14,
              w: 16 + rand() * 16,
              h: (row === 0 ? 28 : 48) + Math.pow(rand(), 1.35) * 90,
              d: 16 + rand() * 18,
              rotY: (rand() - 0.5) * 0.08
            });
          }
        }
      }
    } else {
      const b = track.bounds;
      const pad = 160;
      const step = 38;
      for (let x = b.minX - pad; x <= b.maxX + pad; x += step) {
        for (let z = b.minZ - pad; z <= b.maxZ + pad; z += step) {
          const jx = x + (rand() - 0.5) * 16;
          const jz = z + (rand() - 0.5) * 16;
          const d = track.distanceToRoad(jx, jz);
          if (d > track.halfWidth + 18 && d < 210) {
            items.push({
              x: jx,
              z: jz,
              w: 15 + rand() * 18,
              h: (style === 'harbor' ? 14 : 28) + Math.pow(rand(), 1.4) * (style === 'harbor' ? 32 : 85),
              d: 15 + rand() * 18,
              rotY: Math.floor(rand() * 4) * (Math.PI / 2) + (rand() - 0.5) * 0.16
            });
          }
        }
      }
    }

    let geom, mat;
    if (style === 'canyon') {
      // Nevada red-rock mesas & rugged canyon cliffs
      geom = new THREE.CylinderGeometry(0.65, 1.0, 1.0, 7);
      mat = new THREE.MeshStandardMaterial({ color: 0x6b3a2c, roughness: 0.92, metalness: 0.05 });
    } else if (style === 'harbor') {
      // Industrial dockyard warehouses & stacked shipping containers
      geom = new THREE.BoxGeometry(1, 1, 1);
      mat = new THREE.MeshStandardMaterial({ color: 0x2a3c4e, roughness: 0.68, metalness: 0.45 });
    } else {
      // Downtown glass & concrete skyscrapers
      geom = new THREE.BoxGeometry(1, 1, 1);
      mat = new THREE.MeshStandardMaterial({
        map: pbrTextures.building.map,
        normalMap: pbrTextures.building.normalMap,
        roughnessMap: pbrTextures.building.roughnessMap,
        emissiveMap: pbrTextures.building.emissiveMap,
        emissive: new THREE.Color(0xfff1dc),
        emissiveIntensity: style === 'neon_ring' ? 1.15 : 0.92,
        metalness: 0.55,
        roughness: 0.55
      });
    }

    const inst = new THREE.InstancedMesh(geom, mat, items.length);
    inst.frustumCulled = false;

    const harborColors = [0x8c2f24, 0x224c78, 0x2a6648, 0x996b24, 0x384350];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      dummy.position.set(it.x, it.h * 0.5, it.z);
      dummy.rotation.set(0, it.rotY, 0);
      dummy.scale.set(it.w, it.h, it.d);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);

      if (style === 'canyon') {
        color.setHSL(0.04 + (rand() - 0.5) * 0.03, 0.42, 0.25 + rand() * 0.16);
      } else if (style === 'harbor') {
        color.setHex(harborColors[Math.floor(rand() * harborColors.length)]);
      } else {
        color.setHSL(0.58 + (rand() - 0.5) * 0.06, 0.12, 0.55 + rand() * 0.35);
      }
      inst.setColorAt(i, color);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    this.group.add(inst);
    this.totalInstances += items.length;
  }

  /**
   * Builds atmospheric enclosed tunnels with rhythmic overhead sodium/cool-white light strips!
   */
  buildTunnels() {
    const track = this.track;
    const dummy = new THREE.Object3D();

    for (const tun of track.def.tunnels) {
      const steps = 26;
      const wallColor = tun.style === 'rock' ? 0x2c201b : 0x181d26;
      const shellMat = new THREE.MeshStandardMaterial({
        color: wallColor,
        roughness: tun.style === 'rock' ? 0.92 : 0.65,
        metalness: 0.2
      });
      const lightColor = track.def.theme.tunnelLight;
      const stripMat = new THREE.MeshStandardMaterial({
        color: lightColor,
        emissive: lightColor,
        emissiveIntensity: 4.5
      });

      const segLen = ((tun.endT - tun.startT) * track.totalLength) / steps + 1.2;
      const wallGeom = new THREE.BoxGeometry(1.4, 9.2, segLen);
      const roofGeom = new THREE.BoxGeometry(track.roadWidth + 4.2, 1.4, segLen);
      const stripGeom = new THREE.BoxGeometry(track.roadWidth * 0.55, 0.24, 1.6);

      const leftWalls = new THREE.InstancedMesh(wallGeom, shellMat, steps);
      const rightWalls = new THREE.InstancedMesh(wallGeom, shellMat, steps);
      const roofs = new THREE.InstancedMesh(roofGeom, shellMat, steps);
      const strips = new THREE.InstancedMesh(stripGeom, stripMat, steps);

      for (let i = 0; i < steps; i++) {
        const t = THREE.MathUtils.lerp(tun.startT, tun.endT, (i + 0.5) / steps);
        const frame = track.getFrameAt(t);
        const yaw = Math.atan2(frame.tangent.x, frame.tangent.z);

        const lPos = frame.point.clone().addScaledVector(frame.right, -(track.halfWidth + 1.6));
        dummy.position.set(lPos.x, lPos.y + 4.6, lPos.z);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        leftWalls.setMatrixAt(i, dummy.matrix);

        const rPos = frame.point.clone().addScaledVector(frame.right, track.halfWidth + 1.6);
        dummy.position.set(rPos.x, rPos.y + 4.6, rPos.z);
        dummy.updateMatrix();
        rightWalls.setMatrixAt(i, dummy.matrix);

        dummy.position.set(frame.point.x, frame.point.y + 9.2, frame.point.z);
        dummy.updateMatrix();
        roofs.setMatrixAt(i, dummy.matrix);

        // Rhythmic overhead light strips every 2nd segment
        if (i % 2 === 0) {
          dummy.position.set(frame.point.x, frame.point.y + 8.35, frame.point.z);
          dummy.scale.set(1, 1, 1);
        } else {
          dummy.scale.set(0, 0, 0);
        }
        dummy.updateMatrix();
        strips.setMatrixAt(i, dummy.matrix);
      }

      leftWalls.instanceMatrix.needsUpdate = true;
      rightWalls.instanceMatrix.needsUpdate = true;
      roofs.instanceMatrix.needsUpdate = true;
      strips.instanceMatrix.needsUpdate = true;
      this.group.add(leftWalls, rightWalls, roofs, strips);
      this.totalInstances += steps * 4;
    }
  }

  /**
   * Builds brightly lit yellow/cyan Asphalt-style Stunt Ramps:
   * - Flat Launch Ramps
   * - Curved Barrel-Roll Ramps (triggers 360-degree mid-air roll!)
   * - Cliff-Edge Kickers (visual hazard markers before ravine/overpass drops)
   */
  buildStuntRamps() {
    const track = this.track;

    const yellowGlow = new THREE.MeshStandardMaterial({
      color: 0xffc800,
      emissive: 0xffaa00,
      emissiveIntensity: 2.6,
      roughness: 0.25
    });
    const cyanGlow = new THREE.MeshStandardMaterial({
      color: 0x00eeff,
      emissive: 0x00d8ff,
      emissiveIntensity: 3.0,
      roughness: 0.2
    });
    const rampDeckMat = new THREE.MeshStandardMaterial({
      color: 0x1d2432,
      metalness: 0.72,
      roughness: 0.35
    });

    for (const rDef of track.def.ramps) {
      const frame = track.getFrameAt(rDef.t);
      const pos = frame.point.clone().addScaledVector(frame.right, rDef.lateral);
      const yaw = Math.atan2(frame.tangent.x, frame.tangent.z);

      const rampGroup = new THREE.Group();
      rampGroup.position.copy(pos);
      rampGroup.rotation.y = yaw;

      const isBarrel = rDef.type === 'barrel';
      const isCliff = rDef.type === 'cliff_kicker';
      const width = isCliff ? 8.5 : 5.4;
      const length = isCliff ? 11.0 : 9.5;
      const height = isBarrel ? 2.4 : (isCliff ? 2.6 : 1.9);

      // Wedge ramp deck
      const wedgeShape = new THREE.Shape();
      wedgeShape.moveTo(0, 0);
      wedgeShape.lineTo(length, 0);
      wedgeShape.lineTo(length, height);
      wedgeShape.closePath();

      const wedgeGeom = new THREE.ExtrudeGeometry(wedgeShape, { depth: width, bevelEnabled: false });
      wedgeGeom.translate(-length * 0.5, 0, -width * 0.5);
      wedgeGeom.rotateY(-Math.PI / 2);

      const rampMesh = new THREE.Mesh(wedgeGeom, rampDeckMat);
      if (isBarrel) {
        // Asymmetric bank on barrel-roll ramps so players immediately recognize it!
        rampMesh.rotation.z = 0.24;
      }
      rampGroup.add(rampMesh);

      // Bright yellow / cyan glowing Asphalt-style side rails & chevron bars
      const railMat = isBarrel ? cyanGlow : yellowGlow;
      const railGeom = new THREE.BoxGeometry(0.24, 0.28, length);
      for (const sx of [-width * 0.48, width * 0.48]) {
        const rail = new THREE.Mesh(railGeom, railMat);
        rail.position.set(sx, height * 0.52, 0);
        rail.rotation.x = -Math.atan2(height, length);
        rampGroup.add(rail);
      }

      // Illuminated launch lip bar
      const lip = new THREE.Mesh(new THREE.BoxGeometry(width, 0.26, 0.35), isBarrel ? cyanGlow : yellowGlow);
      lip.position.set(0, height + 0.05, length * 0.48);
      rampGroup.add(lip);

      this.group.add(rampGroup);
      this.ramps.push({
        position: pos,
        forward: frame.tangent.clone(),
        right: frame.right.clone(),
        width,
        length,
        height,
        type: rDef.type,
        cooldown: 0
      });
    }
  }

  /**
   * Builds diegetic illuminated AR checkpoint chevrons floating over cliff-jump lips
   * and sharp hairpins so players read upcoming stunts & corners at 200+ MPH!
   */
  buildARChevrons() {
    const track = this.track;
    const chevMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const cliffMat = new THREE.MeshBasicMaterial({
      color: 0xffb800,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    const chevShape = new THREE.Shape();
    chevShape.moveTo(-2.4, -0.5);
    chevShape.lineTo(0, 1.4);
    chevShape.lineTo(2.4, -0.5);
    chevShape.lineTo(1.7, -0.5);
    chevShape.lineTo(0, 0.82);
    chevShape.lineTo(-1.7, -0.5);
    chevShape.closePath();
    const chevGeom = new THREE.ShapeGeometry(chevShape);

    // Place floating AR chevrons over cliff zones and every 25% checkpoint
    const markers = [0.25, 0.50, 0.75];
    for (const cz of track.def.cliffZones) markers.push(cz.startT);

    for (const t of markers) {
      const frame = track.getFrameAt(t);
      const isCliff = track.isInCliffZone(t);
      const m = new THREE.Mesh(chevGeom, isCliff ? cliffMat : chevMat);
      m.position.set(frame.point.x, frame.point.y + (isCliff ? 5.2 : 6.4), frame.point.z);
      m.rotation.y = Math.atan2(frame.tangent.x, frame.tangent.z);
      this.group.add(m);
    }
  }

  /**
   * Builds destructible Nitro-building props along apexes, toll plazas & shoulders.
   */
  buildDestructibleProps() {
    const track = this.track;

    const mats = {
      cone: new THREE.MeshStandardMaterial({ color: 0xff5a00, emissive: 0xff4400, emissiveIntensity: 0.6, roughness: 0.4 }),
      bollard: new THREE.MeshStandardMaterial({ color: 0xffcc00, emissive: 0xffaa00, emissiveIntensity: 1.4, roughness: 0.3 }),
      crate: new THREE.MeshStandardMaterial({ color: 0x8a623c, roughness: 0.85, metalness: 0.05 }),
      sign: new THREE.MeshStandardMaterial({ color: 0x22aa55, emissive: 0x115522, emissiveIntensity: 0.4, metalness: 0.6, roughness: 0.35 }),
      barricade: new THREE.MeshStandardMaterial({ color: 0xff7700, emissive: 0xaa3300, emissiveIntensity: 0.5, roughness: 0.45 }),
      glass: new THREE.MeshPhysicalMaterial({ color: 0x88e8ff, emissive: 0x00aaff, emissiveIntensity: 0.8, roughness: 0.08, transparent: true, opacity: 0.65 }),
      toll: new THREE.MeshStandardMaterial({ color: 0xff2233, emissive: 0xff1122, emissiveIntensity: 1.2, roughness: 0.3 }),
      fence: new THREE.MeshStandardMaterial({ color: 0x7c5c3c, roughness: 0.88 })
    };

    const geoms = {
      cone: new THREE.ConeGeometry(0.36, 0.95, 10),
      bollard: new THREE.CylinderGeometry(0.14, 0.16, 1.15, 8),
      crate: new THREE.BoxGeometry(1.25, 1.25, 1.25),
      sign: new THREE.BoxGeometry(1.1, 1.8, 0.15),
      barricade: new THREE.BoxGeometry(2.6, 1.1, 0.45),
      glass: new THREE.BoxGeometry(3.2, 1.8, 0.18),
      toll: new THREE.BoxGeometry(4.2, 0.22, 0.22),
      fence: new THREE.BoxGeometry(3.4, 1.5, 0.24)
    };

    const smallTypes = new Set(['cone', 'bollard', 'crate', 'sign']);

    track.def.propClusters.forEach((cluster, cIdx) => {
      const clusterId = `${track.id}_cluster_${cIdx}`;
      for (let i = 0; i < cluster.count; i++) {
        let t = cluster.t;
        let lat = cluster.lateral;
        if (cluster.propType === 'toll') {
          // Spread 3 breakable toll gates across the highway lanes!
          lat = (i - 1) * 7.2;
        } else {
          t = (cluster.t + (i * cluster.spacing) / track.totalLength) % 1;
        }

        const frame = track.getFrameAt(t);
        const pos = frame.point.clone().addScaledVector(frame.right, lat);
        const yaw = Math.atan2(frame.tangent.x, frame.tangent.z);

        const pType = cluster.propType;
        const mesh = new THREE.Mesh(geoms[pType], mats[pType]);
        const yOff = pType === 'toll' ? 1.15 : (pType === 'cone' ? 0.48 : 0.72);
        mesh.position.set(pos.x, pos.y + yOff, pos.z);
        mesh.rotation.y = yaw;
        this.group.add(mesh);

        this.destructibles.push({
          mesh,
          position: new THREE.Vector3(pos.x, pos.y + yOff, pos.z),
          propType: pType,
          sizeClass: smallTypes.has(pType) ? 'small' : 'medium',
          radius: smallTypes.has(pType) ? 1.85 : 2.55,
          clusterId,
          intact: true,
          respawnTimer: 0
        });
      }
    });
  }

  /**
   * Builds solid penalty hazards (concrete pillars, shipping containers).
   */
  buildSolidHazards() {
    const track = this.track;
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x38404c, roughness: 0.75, metalness: 0.2 });
    const containerMat = new THREE.MeshStandardMaterial({ color: 0x8f2e24, roughness: 0.65, metalness: 0.45 });

    for (const hDef of track.def.solidHazards) {
      const frame = track.getFrameAt(hDef.t);
      const pos = frame.point.clone().addScaledVector(frame.right, hDef.lateral);
      const yaw = Math.atan2(frame.tangent.x, frame.tangent.z);

      const isContainer = hDef.type === 'container';
      const w = isContainer ? 2.6 : 1.5;
      const h = isContainer ? 2.8 : 9.4;
      const d = isContainer ? 6.2 : 1.5;

      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), isContainer ? containerMat : pillarMat);
      mesh.position.set(pos.x, pos.y + h * 0.5, pos.z);
      mesh.rotation.y = yaw;
      this.group.add(mesh);

      this.solidHazards.push({
        position: new THREE.Vector3(pos.x, pos.y + 1.0, pos.z),
        radius: isContainer ? 2.6 : 1.45,
        type: hDef.type
      });
    }
  }

  resetProps() {
    for (const d of this.destructibles) {
      d.intact = true;
      d.respawnTimer = 0;
      d.mesh.visible = true;
    }
    for (const r of this.ramps) r.cooldown = 0;
  }

  /**
   * Updates moving tunnel overhead specular lights, ramp cooldowns, prop respawns,
   * and returns any smashed props, solid hazard hits, or ramp launches this frame!
   */
  update(dt, playerCar) {
    const events = {
      smashedProps: [],
      rampLaunch: null,
      solidHit: null,
      inTunnel: false
    };

    // 1. Tunnel detection + moving rhythmic overhead light casting specular streaks across Hellcat hood!
    const tun = this.track.isInTunnel(playerCar.trackT);
    events.inTunnel = !!tun;
    if (tun) {
      const pulse = 0.55 + 0.45 * Math.sin(playerCar.trackT * 420.0);
      this.tunnelStripLight.intensity = 14.0 * pulse;
      this.tunnelStripLight.position.set(
        playerCar.position.x,
        playerCar.position.y + 7.2,
        playerCar.position.z
      );
    } else {
      this.tunnelStripLight.intensity = 0;
    }

    // 2. Check Stunt Ramp Launches
    for (const r of this.ramps) {
      if (r.cooldown > 0) {
        r.cooldown -= dt;
        continue;
      }
      const dx = playerCar.position.x - r.position.x;
      const dz = playerCar.position.z - r.position.z;
      if (dx * dx + dz * dz < (r.length * 0.52) * (r.length * 0.52) && !playerCar.isAirborne && playerCar.speedMph > 42) {
        // Check lateral alignment within ramp width
        const lat = Math.abs(dx * r.right.x + dz * r.right.z);
        if (lat < r.width * 0.58) {
          r.cooldown = 1.6;
          events.rampLaunch = {
            type: r.type,
            launchVelY: r.type === 'cliff_kicker' ? 14.5 : (r.type === 'barrel' ? 13.8 : 11.8),
            barrelRollDir: r.type === 'barrel' ? 1 : 0
          };
          break;
        }
      }
    }

    // 3. Check Destructible Props
    for (const d of this.destructibles) {
      if (!d.intact) {
        d.respawnTimer -= dt;
        if (d.respawnTimer <= 0) {
          d.intact = true;
          d.mesh.visible = true;
        }
        continue;
      }
      const dx = playerCar.position.x - d.position.x;
      const dz = playerCar.position.z - d.position.z;
      const dy = Math.abs(playerCar.position.y - (d.position.y - 0.6));
      if (dy < 2.4 && dx * dx + dz * dz < d.radius * d.radius) {
        d.intact = false;
        d.respawnTimer = 18.0;
        d.mesh.visible = false;
        events.smashedProps.push(d);
      }
    }

    // 4. Check Solid Hazards
    for (const h of this.solidHazards) {
      const dx = playerCar.position.x - h.position.x;
      const dz = playerCar.position.z - h.position.z;
      const dy = Math.abs(playerCar.position.y - (h.position.y - 0.6));
      const minD = h.radius + 1.1;
      if (dy < 2.8 && dx * dx + dz * dz < minD * minD) {
        const dist = Math.max(0.01, Math.sqrt(dx * dx + dz * dz));
        events.solidHit = {
          position: h.position.clone(),
          normal: new THREE.Vector3(dx / dist, 0, dz / dist),
          overlap: minD - dist
        };
        break;
      }
    }

    return events;
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
  }
}
