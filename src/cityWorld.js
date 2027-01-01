import * as THREE from 'three';

/**
 * Grounded Ventura Bay (NFS 2015) Midnight City using Procedural Instancing:
 * - Realistic glass & concrete skyscrapers with warm tungsten/fluorescent interior windows
 * - Rooftop mechanical penthouses + subtle red aviation warning beacons (no rainbow neon!)
 * - Authentic warm sodium-vapor amber & cool metal-halide streetlamps
 * - Weathered concrete Jersey highway barriers
 * - Subtle highway amber/white reflective delineator posts
 */
export function buildInstancedCity(scene, track, pbrTextures) {
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  let seed = 421337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // =========================================================================
  // 1. REALISTIC GLASS & CONCRETE SKYSCRAPERS ALONG THE STRAIGHT URBAN CANYON
  // =========================================================================
  const buildingData = [];
  const zStart = track.startZ + 80;
  const zEnd = track.endZ - 80;
  const stepZ = 42;

  for (let z = zStart; z >= zEnd; z -= stepZ) {
    // 3 rows of skyscrapers flanking both left & right sides of the straightaway
    for (const side of [-1, 1]) {
      for (const row of [0, 1, 2]) {
        const baseDist = track.halfWidth + 20 + row * 34;
        const jx = side * (baseDist + (rand() - 0.5) * 10);
        const jz = z + (rand() - 0.5) * 14;
        const w = 16 + rand() * 16;
        const depth = 16 + rand() * 18;
        const h = (row === 0 ? 28 : 46) + Math.pow(rand(), 1.35) * 95;
        const rotY = (rand() - 0.5) * 0.08;
        buildingData.push({ x: jx, z: jz, w, h, depth, rotY });
      }
    }
  }

  const buildingGeom = new THREE.BoxGeometry(1, 1, 1);
  const buildingMat = new THREE.MeshStandardMaterial({
    map: pbrTextures.building.map,
    normalMap: pbrTextures.building.normalMap,
    roughnessMap: pbrTextures.building.roughnessMap,
    emissiveMap: pbrTextures.building.emissiveMap,
    emissive: new THREE.Color(0xfff1dc),
    emissiveIntensity: 0.95,
    metalness: 0.55,
    roughness: 0.55
  });

  const buildingsInstanced = new THREE.InstancedMesh(buildingGeom, buildingMat, buildingData.length);
  buildingsInstanced.frustumCulled = false;

  // Rooftop mechanical penthouses & aviation red warning lights on tall towers
  const penthouseData = [];
  const beaconData = [];

  for (let i = 0; i < buildingData.length; i++) {
    const b = buildingData[i];
    dummy.position.set(b.x, b.h * 0.5, b.z);
    dummy.rotation.set(0, b.rotY, 0);
    dummy.scale.set(b.w, b.h, b.depth);
    dummy.updateMatrix();
    buildingsInstanced.setMatrixAt(i, dummy.matrix);

    // Subtle desaturated slate / steel / concrete building tints
    color.setHSL(0.58 + (rand() - 0.5) * 0.06, 0.12, 0.55 + rand() * 0.35);
    buildingsInstanced.setColorAt(i, color);

    if (rand() < 0.65) {
      penthouseData.push({
        x: b.x,
        y: b.h + 1.8,
        z: b.z,
        w: b.w * 0.58,
        h: 3.6,
        depth: b.depth * 0.58,
        rotY: b.rotY
      });
    }
    if (b.h > 64) {
      beaconData.push({ x: b.x, y: b.h + 4.0, z: b.z });
    }
  }
  buildingsInstanced.instanceMatrix.needsUpdate = true;
  if (buildingsInstanced.instanceColor) buildingsInstanced.instanceColor.needsUpdate = true;
  scene.add(buildingsInstanced);

  // Instanced Rooftop Mechanical Penthouses
  const pentMat = new THREE.MeshStandardMaterial({
    color: 0x161b24,
    roughness: 0.72,
    metalness: 0.35
  });
  const pentInstanced = new THREE.InstancedMesh(buildingGeom, pentMat, penthouseData.length);
  pentInstanced.frustumCulled = false;
  for (let i = 0; i < penthouseData.length; i++) {
    const p = penthouseData[i];
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.set(p.w, p.h, p.depth);
    dummy.updateMatrix();
    pentInstanced.setMatrixAt(i, dummy.matrix);
  }
  pentInstanced.instanceMatrix.needsUpdate = true;
  scene.add(pentInstanced);

  // Instanced Red Aviation Warning Beacons on Tall Skyscrapers
  const beaconGeom = new THREE.SphereGeometry(0.45, 8, 8);
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xff2211,
    emissive: 0xff1e10,
    emissiveIntensity: 3.8
  });
  const beaconsInstanced = new THREE.InstancedMesh(beaconGeom, beaconMat, beaconData.length);
  beaconsInstanced.frustumCulled = false;
  for (let i = 0; i < beaconData.length; i++) {
    const bc = beaconData[i];
    dummy.position.set(bc.x, bc.y, bc.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    beaconsInstanced.setMatrixAt(i, dummy.matrix);
  }
  beaconsInstanced.instanceMatrix.needsUpdate = true;
  scene.add(beaconsInstanced);

  // =========================================================================
  // 2. AUTHENTIC VENTURA BAY SODIUM-VAPOR & METAL-HALIDE STREETLAMPS
  // =========================================================================
  const lampCount = 110;
  const lampPositions = [];
  const poleGeom = new THREE.CylinderGeometry(0.12, 0.19, 9.8, 8);
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x222832,
    metalness: 0.82,
    roughness: 0.36
  });
  const polesInstanced = new THREE.InstancedMesh(poleGeom, poleMat, lampCount);

  const armGeom = new THREE.BoxGeometry(3.4, 0.15, 0.16);
  const armsInstanced = new THREE.InstancedMesh(armGeom, poleMat, lampCount);

  const bulbGeom = new THREE.BoxGeometry(0.95, 0.16, 0.36);
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 3.6,
    roughness: 0.15
  });
  const bulbsInstanced = new THREE.InstancedMesh(bulbGeom, bulbMat, lampCount);

  for (let i = 0; i < lampCount; i++) {
    const t = i / lampCount;
    const frame = track.getFrameAt(t);
    const side = i % 2 === 0 ? 1 : -1;
    const offset = track.halfWidth + 1.85;

    const basePos = frame.point.clone().addScaledVector(frame.right, side * offset);
    const yaw = Math.atan2(frame.tangent.x, frame.tangent.z);

    dummy.position.set(basePos.x, 4.9, basePos.z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    polesInstanced.setMatrixAt(i, dummy.matrix);

    const inward = frame.right.clone().multiplyScalar(-side * 1.5);
    dummy.position.set(basePos.x + inward.x, 9.65, basePos.z + inward.z);
    dummy.rotation.set(0, yaw, 0);
    dummy.updateMatrix();
    armsInstanced.setMatrixAt(i, dummy.matrix);

    const bulbInward = frame.right.clone().multiplyScalar(-side * 2.75);
    const bulbWorld = new THREE.Vector3(basePos.x + bulbInward.x, 9.5, basePos.z + bulbInward.z);
    dummy.position.copy(bulbWorld);
    dummy.rotation.set(0, yaw, 0);
    dummy.updateMatrix();
    bulbsInstanced.setMatrixAt(i, dummy.matrix);

    // Classic LA / Ventura Bay warm sodium-vapor amber mixed with cool highway metal-halide white
    const isCoolWhite = i % 4 === 0;
    const lampHex = isCoolWhite ? 0xd2e8ff : 0xffb154;
    color.setHex(lampHex);
    bulbsInstanced.setColorAt(i, color);

    lampPositions.push({ position: bulbWorld, color: lampHex });
  }

  polesInstanced.instanceMatrix.needsUpdate = true;
  armsInstanced.instanceMatrix.needsUpdate = true;
  bulbsInstanced.instanceMatrix.needsUpdate = true;
  if (bulbsInstanced.instanceColor) bulbsInstanced.instanceColor.needsUpdate = true;
  scene.add(polesInstanced, armsInstanced, bulbsInstanced);

  // =========================================================================
  // 3. WEATHERED CONCRETE JERSEY BARRIERS ALONG BOTH STRAIGHT EDGES
  // =========================================================================
  const barrierSteps = 260;
  const totalBarriers = barrierSteps * 2;
  const barrierGeom = new THREE.BoxGeometry(0.68, 1.05, 5.2);
  const barrierMat = new THREE.MeshStandardMaterial({
    map: pbrTextures.barrier.map,
    normalMap: pbrTextures.barrier.normalMap,
    roughness: 0.65,
    metalness: 0.12
  });
  const barriersInstanced = new THREE.InstancedMesh(barrierGeom, barrierMat, totalBarriers);
  barriersInstanced.frustumCulled = false;

  let bIdx = 0;
  for (let i = 0; i < barrierSteps; i++) {
    const t = i / barrierSteps;
    const frame = track.getFrameAt(t);
    const yaw = Math.atan2(frame.tangent.x, frame.tangent.z);

    for (const side of [-1, 1]) {
      const p = frame.point.clone().addScaledVector(frame.right, side * (track.halfWidth + 1.15));
      dummy.position.set(p.x, 0.52, p.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      barriersInstanced.setMatrixAt(bIdx++, dummy.matrix);
    }
  }
  barriersInstanced.instanceMatrix.needsUpdate = true;
  scene.add(barriersInstanced);

  // =========================================================================
  // 4. REALISTIC LOW-PROFILE HIGHWAY REFLECTOR DELINEATOR POSTS
  // =========================================================================
  const pylonCount = 96;
  const pylonGeom = new THREE.BoxGeometry(0.10, 0.24, 0.18);
  const pylonMat = new THREE.MeshStandardMaterial({
    color: 0xffc864,
    emissive: 0xffaa38,
    emissiveIntensity: 1.85,
    roughness: 0.25
  });
  const pylonsInstanced = new THREE.InstancedMesh(pylonGeom, pylonMat, pylonCount);

  for (let i = 0; i < pylonCount; i++) {
    const t = i / pylonCount;
    const frame = track.getFrameAt(t);
    const side = i % 2 === 0 ? -1 : 1;
    const p = frame.point.clone().addScaledVector(frame.right, side * (track.halfWidth + 0.92));
    dummy.position.set(p.x, 1.16, p.z);
    dummy.rotation.set(0, Math.atan2(frame.tangent.x, frame.tangent.z), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    pylonsInstanced.setMatrixAt(i, dummy.matrix);
  }
  pylonsInstanced.instanceMatrix.needsUpdate = true;
  scene.add(pylonsInstanced);

  // Dark rain-slicked urban ground plane spanning the full 2.4 km straightaway
  const groundMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1400, 3600),
    new THREE.MeshStandardMaterial({
      color: 0x06080d,
      roughness: 0.72,
      metalness: 0.18
    })
  );
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.position.set(0, -0.02, -1100);
  scene.add(groundMesh);

  const totalInstances =
    buildingData.length +
    penthouseData.length +
    beaconData.length +
    lampCount * 3 +
    totalBarriers +
    pylonCount;

  return {
    lampPositions,
    totalInstances
  };
}
