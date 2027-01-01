import * as THREE from 'three';

// ============================================================================
// TUNABLE HELLCAT VISUAL & PROPORTION CONSTANTS
// ============================================================================
export const HELLCAT_VISUAL_CONFIG = {
  GROUND_CLEARANCE: 0.115,      // ~4.5 inches low muscle stance
  WHEEL_RADIUS: 0.40,           // 305/35ZR20 performance tire outer radius
  CLEARCOAT_INTENSITY: 1.0,
  ENV_REFLECTION_STRENGTH: 2.35,
  BRAKE_GLOW_MAX: 4.8,
  CONTACT_SHADOW_OPACITY: 0.78
};

/**
 * Creates a soft radial contact shadow texture placed directly beneath the chassis
 * so the car feels genuinely grounded on the wet asphalt.
 */
function createContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 512);
  const grad = ctx.createRadialGradient(128, 256, 36, 128, 256, 128);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.92)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.65)');
  grad.addColorStop(0.85, 'rgba(0, 0, 0, 0.18)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  ctx.save();
  ctx.scale(1, 2.0);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a procedural slotted/vented brake rotor texture so you see the disc spin!
 */
function createSlottedRotorTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#5c6470';
  ctx.fillRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;
  // Concentric metallic brushing
  for (let r = 38; r < 118; r += 4) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = r % 8 === 0 ? 'rgba(220,230,245,0.22)' : 'rgba(20,24,30,0.25)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  // Curved performance brake slots
  ctx.strokeStyle = '#141820';
  ctx.lineWidth = 4;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 52, cy + Math.sin(a) * 52);
    ctx.lineTo(cx + Math.cos(a + 0.35) * 114, cy + Math.sin(a + 0.35) * 114);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a smooth, compound-curvature 3D lofted BufferGeometry from longitudinal stations.
 * Eliminates flat "extruded block" walls by interpolating width, Coke-bottle waist pinch,
 * widebody fender swells, roof tumblehome, hood/roof crown arch, and rounded bumper corners!
 */
function buildLoftedBodyShell(stations, radialSegments = 36) {
  const numStations = stations.length;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < numStations; i++) {
    const st = stations[i];
    const z = st.z;
    const halfW = st.halfW;
    const yBot = st.yBot;
    const yBelt = st.yBelt;
    const yTop = st.yTop;
    const topHalfW = st.topHalfW;
    const crown = st.crown || 0.05;
    const hipCurve = st.hipCurve || 0.06;

    // Trace a closed smooth cross-section around the car (from bottom-center -> right side -> roof -> left side -> bottom-center)
    // Define key control points for the right half (x >= 0), then mirror for left half
    const rightProfile = [
      [0.0, yBot],                                            // 0: bottom center
      [halfW * 0.84, yBot + 0.02],                            // 1: lower rocker sill
      [halfW * 0.99, yBot + (yBelt - yBot) * 0.34],           // 2: lower door / fender flare bulge
      [halfW * (1.0 + hipCurve), yBot + (yBelt - yBot) * 0.68], // 3: muscular Coke-bottle shoulder hip
      [halfW * 0.95, yBelt],                                  // 4: beltline crease
      [THREE.MathUtils.lerp(halfW * 0.92, topHalfW, 0.45), THREE.MathUtils.lerp(yBelt, yTop, 0.52)], // 5: tumblehome side glass / C-pillar
      [topHalfW, yTop - 0.02],                                // 6: roof rail / hood edge
      [topHalfW * 0.52, yTop + crown * 0.78],                 // 7: outer roof/hood crown
      [0.0, yTop + crown]                                     // 8: top centerline crown
    ];

    // Mirror to form full closed cross-section (17 control points)
    const fullPts = [];
    for (let k = 0; k < rightProfile.length; k++) {
      fullPts.push(new THREE.Vector2(rightProfile[k][0], rightProfile[k][1]));
    }
    for (let k = rightProfile.length - 2; k >= 0; k--) {
      fullPts.push(new THREE.Vector2(-rightProfile[k][0], rightProfile[k][1]));
    }

    const spline = new THREE.SplineCurve(fullPts);
    const sampled = spline.getPoints(radialSegments);

    const vCoord = i / (numStations - 1);
    for (let j = 0; j <= radialSegments; j++) {
      const pt = sampled[j];
      positions.push(pt.x, pt.y, z);
      uvs.push(j / radialSegments, vCoord);
    }
  }

  const ringStride = radialSegments + 1;
  for (let i = 0; i < numStations - 1; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = (i + 1) * ringStride + (j + 1);
      const d = i * ringStride + (j + 1);
      indices.push(a, c, b);
      indices.push(a, d, c);
    }
  }

  // Cap front & rear ends cleanly
  const addCap = (stationIdx, flip) => {
    const st = stations[stationIdx];
    const centerIdx = positions.length / 3;
    const cy = (st.yBot + st.yTop) * 0.5;
    positions.push(0, cy, st.z);
    uvs.push(0.5, 0.5);

    const ringStart = stationIdx * ringStride;
    for (let j = 0; j < radialSegments; j++) {
      const p1 = ringStart + j;
      const p2 = ringStart + j + 1;
      if (flip) indices.push(centerIdx, p2, p1);
      else indices.push(centerIdx, p1, p2);
    }
  };
  addCap(0, false);
  addCap(numStations - 1, true);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds an authentic, smooth compound-curvature Dodge Challenger SRT Hellcat Widebody:
 * - Multi-station 3D lofted fuselage with true tumblehome, Coke-bottle waist pinch,
 *   bulging Widebody front & rear haunches, crowned hood/roof, and curved bumper wraps
 * - Flush curved dark-tinted front windshield, side windows & fastback rear glass
 * - Sculpted Dual-Snorkel SRT ram-air hood scoops & overhanging angry front brow
 * - Quad round LED Halo Headlights (outer bi-xenon projectors + inner hollow Air-Catcher® intakes)
 * - Gloss-black rear applique with twin hollow crimson "Racetrack" LED surround rings + DODGE emblem
 * - Satin-black SRT trunk lip spoiler, wide diffuser valence & dual rectangular SRT exhaust tips
 * - 20x11 "Devil's Rim" split-5-spoke forged wheels + 6-piston red Brembo calipers & glowing rotors
 */
export function createSupercarMesh({
  bodyColor = 0x8e99a8,      // Classic Hellcat Destroyer Grey
  underglowColor = 0xd91828, // Red 6-piston Brembo calipers
  carbonPBR,
  volumetricManager,
  isPlayer = false
}) {
  const root = new THREE.Group();
  const suspensionPivot = new THREE.Group();
  root.add(suspensionPivot);

  // Grounded Contact Shadow Quad beneath the chassis (anchors car to asphalt!)
  const shadowTex = createContactShadowTexture();
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(2.65, 5.55),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: HELLCAT_VISUAL_CONFIG.CONTACT_SHADOW_OPACITY,
      depthWrite: false
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.036;
  root.add(shadowPlane);

  // Automotive Metallic Clearcoat Paint (vertexColors enabled for bare-metal crash scuffing!)
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: bodyColor,
    vertexColors: true,
    metalness: 0.72,
    roughness: 0.14,
    clearcoat: HELLCAT_VISUAL_CONFIG.CLEARCOAT_INTENSITY,
    clearcoatRoughness: 0.04,
    envMapIntensity: HELLCAT_VISUAL_CONFIG.ENV_REFLECTION_STRENGTH
  });

  // Satin Black SRT Trim (Hood scoops, lip spoiler, front splitter, diffuser, rocker skirts)
  const satinBlackMat = new THREE.MeshStandardMaterial({
    color: 0x151921,
    roughness: 0.42,
    metalness: 0.32,
    envMapIntensity: 1.25
  });

  // Gloss Black Rear Applique & Grille Cavity
  const glossBlackMat = new THREE.MeshPhysicalMaterial({
    color: 0x080a0f,
    roughness: 0.06,
    metalness: 0.25,
    clearcoat: 1.0,
    envMapIntensity: 2.0
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0a1320,
    metalness: 0.22,
    roughness: 0.025,
    clearcoat: 1.0,
    envMapIntensity: 2.5,
    transparent: true,
    opacity: 0.92
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0x3b4452, // Black Vapor-chromed Hellcat SRT exhaust finish
    metalness: 0.96,
    roughness: 0.14,
    envMapIntensity: 2.4
  });

  // =========================================================================
  // 1. SMOOTH 3D LOFTED CHALLENGER HELLCAT WIDEBODY SHELL (Rear -> Front)
  // =========================================================================
  const stations = [
    // Rear bumper tuck-in -> vertical fascia -> widebody rear haunches -> Coke-bottle waist -> front haunches -> angry nose
    { z: -2.54, halfW: 0.90, yBot: 0.34, yBelt: 0.86, yTop: 0.92, topHalfW: 0.82, crown: 0.025, hipCurve: 0.02 },
    { z: -2.42, halfW: 0.98, yBot: 0.28, yBelt: 0.92, yTop: 0.96, topHalfW: 0.88, crown: 0.035, hipCurve: 0.04 },
    { z: -2.10, halfW: 1.04, yBot: 0.26, yBelt: 0.96, yTop: 0.99, topHalfW: 0.86, crown: 0.040, hipCurve: 0.06 },
    { z: -1.72, halfW: 1.08, yBot: 0.26, yBelt: 0.97, yTop: 1.03, topHalfW: 0.80, crown: 0.045, hipCurve: 0.07 }, // Widebody rear flare peak
    { z: -1.32, halfW: 1.07, yBot: 0.26, yBelt: 0.96, yTop: 1.24, topHalfW: 0.72, crown: 0.055, hipCurve: 0.07 }, // Sweeping C-pillar
    { z: -0.92, halfW: 0.99, yBot: 0.25, yBelt: 0.94, yTop: 1.38, topHalfW: 0.67, crown: 0.062, hipCurve: 0.04 }, // Rear roof crown
    { z: -0.28, halfW: 0.95, yBot: 0.25, yBelt: 0.93, yTop: 1.40, topHalfW: 0.66, crown: 0.065, hipCurve: 0.03 }, // Coke-bottle door waist pinch
    { z:  0.24, halfW: 0.96, yBot: 0.25, yBelt: 0.93, yTop: 1.37, topHalfW: 0.67, crown: 0.060, hipCurve: 0.03 }, // Front windshield header
    { z:  0.86, halfW: 1.01, yBot: 0.25, yBelt: 0.92, yTop: 0.96, topHalfW: 0.85, crown: 0.048, hipCurve: 0.05 }, // Windshield cowl base
    { z:  1.48, halfW: 1.06, yBot: 0.25, yBelt: 0.89, yTop: 0.94, topHalfW: 0.88, crown: 0.052, hipCurve: 0.06 }, // Widebody front fender peak
    { z:  2.08, halfW: 1.02, yBot: 0.24, yBelt: 0.85, yTop: 0.89, topHalfW: 0.86, crown: 0.040, hipCurve: 0.04 }, // Hood nose taper
    { z:  2.46, halfW: 0.96, yBot: 0.25, yBelt: 0.78, yTop: 0.83, topHalfW: 0.82, crown: 0.030, hipCurve: 0.02 }, // Angry overhanging brow
    { z:  2.56, halfW: 0.86, yBot: 0.30, yBelt: 0.68, yTop: 0.73, topHalfW: 0.76, crown: 0.020, hipCurve: 0.01 }  // Nose tuck
  ];

  const mainShellGeom = buildLoftedBodyShell(stations, 36);
  // Initialize white vertex colors so CrashPhysics can scuff crumpled areas to bare steel!
  const shellPos = mainShellGeom.getAttribute('position');
  mainShellGeom.setAttribute('color', new THREE.BufferAttribute(new Float32Array(shellPos.count * 3).fill(1.0), 3));
  const mainShell = new THREE.Mesh(mainShellGeom, paintMat);
  suspensionPivot.add(mainShell);

  const deformableMeshes = [mainShell];
  const detachableParts = new Map();

  // =========================================================================
  // 2. CURVED FLUSH CABIN GLASS (Windshield, Side Windows & Fastback Rear Window)
  // =========================================================================
  // Curved raked front windshield
  const wsGeom = new THREE.PlaneGeometry(1.36, 0.76, 12, 4);
  const wsPos = wsGeom.attributes.position;
  for (let i = 0; i < wsPos.count; i++) {
    const x = wsPos.getX(i);
    // Subtle wrap-around curvature
    wsPos.setZ(i, -x * x * 0.14);
  }
  wsGeom.computeVertexNormals();
  const windshield = new THREE.Mesh(wsGeom, glassMat);
  windshield.position.set(0, 1.18, 0.56);
  windshield.rotation.x = -0.94;
  suspensionPivot.add(windshield);

  // Curved raked fastback rear window (recessed cleanly between the muscular C-pillars!)
  const rwGeom = new THREE.PlaneGeometry(1.32, 0.84, 12, 4);
  const rwPos = rwGeom.attributes.position;
  for (let i = 0; i < rwPos.count; i++) {
    const x = rwPos.getX(i);
    rwPos.setZ(i, -x * x * 0.12);
  }
  rwGeom.computeVertexNormals();
  const rearWindow = new THREE.Mesh(rwGeom, glassMat);
  rearWindow.position.set(0, 1.19, -1.26);
  rearWindow.rotation.x = 1.04;
  rearWindow.rotation.y = Math.PI;
  suspensionPivot.add(rearWindow);

  // Side tinted window inlays (centered at beltline so tilt sits flush with tumblehome!)
  const sideWinShape = new THREE.Shape();
  sideWinShape.moveTo(0.70, -0.18);
  sideWinShape.lineTo(0.24, 0.19);
  sideWinShape.lineTo(-0.74, 0.19);
  sideWinShape.lineTo(-0.98, -0.16);
  sideWinShape.closePath();
  const sideWinGeom = new THREE.ShapeGeometry(sideWinShape);
  sideWinGeom.rotateY(-Math.PI / 2);

  glassMat.side = THREE.DoubleSide;
  const sideWinL = new THREE.Mesh(sideWinGeom, glassMat);
  sideWinL.position.set(-0.78, 1.16, -0.05);
  sideWinL.rotation.z = -0.34;
  const sideWinR = new THREE.Mesh(sideWinGeom, glassMat);
  sideWinR.position.set(0.78, 1.16, -0.05);
  sideWinR.rotation.z = 0.34;
  suspensionPivot.add(sideWinL, sideWinR);

  // =========================================================================
  // 3. DUAL-SNORKEL SRT PERFORMANCE HOOD SCOOPS & SATIN-BLACK ACCENT
  // =========================================================================
  // Subtle sculpted twin hood nostrils + satin-black center hood recess (detachable hood group!)
  const hoodGroup = new THREE.Group();
  for (const sx of [-0.26, 0.26]) {
    const scoopBody = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.08, 0.64), paintMat);
    scoopBody.position.set(sx, 0.98, 1.78);
    scoopBody.rotation.x = 0.06;
    const scoopVent = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.055, 0.06), glossBlackMat);
    scoopVent.position.set(sx, 0.97, 2.10);
    hoodGroup.add(scoopBody, scoopVent);
  }
  suspensionPivot.add(hoodGroup);
  detachableParts.set('hood', hoodGroup);

  // =========================================================================
  // 4. INTEGRATED WIDEBODY FENDER FLARES, ROCKER SKIRTS & CHIN SPLITTER
  // =========================================================================
  const archGeom = new THREE.TorusGeometry(0.46, 0.095, 12, 24, Math.PI * 1.06);
  archGeom.rotateY(Math.PI / 2);

  const wheelDefs = [
    { x: -1.04, y: 0.40, z: 1.48, front: true },
    { x: 1.04, y: 0.40, z: 1.48, front: true },
    { x: -1.07, y: 0.40, z: -1.48, front: false },
    { x: 1.07, y: 0.40, z: -1.48, front: false }
  ];

  // Recessed dark wheel-well tubs so tires sit deep inside authentic arches
  const tubGeom = new THREE.CylinderGeometry(0.45, 0.45, 0.42, 18);
  tubGeom.rotateZ(Math.PI / 2);
  for (const wd of wheelDefs) {
    const flare = new THREE.Mesh(archGeom, paintMat);
    flare.position.set(Math.sign(wd.x) * 1.03, wd.y + 0.02, wd.z);
    const tub = new THREE.Mesh(tubGeom, glossBlackMat);
    tub.position.set(Math.sign(wd.x) * 0.92, wd.y + 0.02, wd.z);
    suspensionPivot.add(flare, tub);
  }

  // Satin-black widebody side skirts & menacing front chin splitter + yellow guards
  const skirtGeom = new THREE.BoxGeometry(0.14, 0.09, 2.18);
  const skirtL = new THREE.Mesh(skirtGeom, satinBlackMat);
  skirtL.position.set(-1.02, 0.24, 0.0);
  const skirtR = skirtL.clone();
  skirtR.position.x = 1.02;
  suspensionPivot.add(skirtL, skirtR);

  const frontSplitter = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.06, 0.46), satinBlackMat);
  frontSplitter.position.set(0, 0.22, 2.48);
  suspensionPivot.add(frontSplitter);
  detachableParts.set('front_bumper', frontSplitter);

  const guardMat = new THREE.MeshStandardMaterial({ color: 0xf2c200, roughness: 0.35 });
  const guardL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.065, 0.09), guardMat);
  guardL.position.set(-0.88, 0.225, 2.68);
  const guardR = guardL.clone();
  guardR.position.x = 0.88;
  suspensionPivot.add(guardL, guardR);

  // Aerodynamic contoured side mirrors (detachable!)
  const mirrorGeom = new THREE.SphereGeometry(0.11, 12, 10);
  mirrorGeom.scale(1.2, 0.58, 0.85);
  const mirrorL = new THREE.Mesh(mirrorGeom, paintMat);
  mirrorL.position.set(-1.02, 1.02, 0.54);
  const mirrorR = mirrorL.clone();
  mirrorR.position.x = 1.02;
  suspensionPivot.add(mirrorL, mirrorR);
  detachableParts.set('mirror_left', mirrorL);
  detachableParts.set('mirror_right', mirrorR);

  // =========================================================================
  // 5. FRONT FASCIA: ANGRY GRILLE + QUAD ROUND LED HALO / AIR-CATCHER HEADLIGHTS
  // =========================================================================
  const upperGrille = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.24, 0.12), glossBlackMat);
  upperGrille.position.set(0, 0.62, 2.54);
  const lowerAirDam = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.18, 0.12), glossBlackMat);
  lowerAirDam.position.set(0, 0.36, 2.54);
  suspensionPivot.add(upperGrille, lowerAirDam);

  // Subtle Red "SRT" Grille Emblem on driver side
  const srtCanvas = document.createElement('canvas');
  srtCanvas.width = 128;
  srtCanvas.height = 48;
  const srtCtx = srtCanvas.getContext('2d');
  srtCtx.fillStyle = '#080a0f';
  srtCtx.fillRect(0, 0, 128, 48);
  srtCtx.fillStyle = '#e01b24';
  srtCtx.font = 'italic bold 34px sans-serif';
  srtCtx.textAlign = 'center';
  srtCtx.fillText('SRT', 64, 36);
  const srtTex = new THREE.CanvasTexture(srtCanvas);
  srtTex.colorSpace = THREE.SRGBColorSpace;
  const srtBadge = new THREE.Mesh(
    new THREE.PlaneGeometry(0.18, 0.068),
    new THREE.MeshStandardMaterial({ map: srtTex, emissiveMap: srtTex, emissive: 0xff2222, emissiveIntensity: 0.35 })
  );
  srtBadge.position.set(-0.28, 0.62, 2.605);
  suspensionPivot.add(srtBadge);

  const haloMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xeef8ff,
    emissiveIntensity: 4.5
  });
  const amberRingMat = new THREE.MeshStandardMaterial({
    color: 0xffb833,
    emissive: 0xff9d1a,
    emissiveIntensity: 3.4
  });

  const ringGeom = new THREE.TorusGeometry(0.085, 0.016, 10, 22);
  const coreGeom = new THREE.CircleGeometry(0.052, 14);

  for (const side of [-1, 1]) {
    const outerHalo = new THREE.Mesh(ringGeom, haloMat);
    outerHalo.position.set(side * 0.74, 0.62, 2.61);
    const outerCore = new THREE.Mesh(coreGeom, haloMat);
    outerCore.position.set(side * 0.74, 0.62, 2.605);

    const innerHalo = new THREE.Mesh(ringGeom, amberRingMat);
    innerHalo.position.set(side * 0.53, 0.62, 2.61);

    suspensionPivot.add(outerHalo, outerCore, innerHalo);
  }

  // =========================================================================
  // 6. ICONIC CHALLENGER REAR: CURVED GLOSS-BLACK APPLIQUE + TWIN "RACETRACK" LEDs
  // =========================================================================
  const rearApplique = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.25, 0.10), glossBlackMat);
  rearApplique.position.set(0, 0.76, -2.53);
  suspensionPivot.add(rearApplique);

  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xff1022,
    emissive: 0xff1228,
    emissiveIntensity: 3.6
  });

  const buildRacetrackRing = (centerX) => {
    const group = new THREE.Group();
    const w = 0.66;
    const h = 0.15;
    const t = 0.026;
    const d = 0.036;

    const topBar = new THREE.Mesh(new THREE.BoxGeometry(w, t, d), taillightMat);
    topBar.position.set(0, h / 2, 0);
    const botBar = new THREE.Mesh(new THREE.BoxGeometry(w, t, d), taillightMat);
    botBar.position.set(0, -h / 2, 0);
    const leftBar = new THREE.Mesh(new THREE.BoxGeometry(t, h + t, d), taillightMat);
    leftBar.position.set(-w / 2, 0, 0);
    const rightBar = new THREE.Mesh(new THREE.BoxGeometry(t, h + t, d), taillightMat);
    rightBar.position.set(w / 2, 0, 0);

    const innerLens = new THREE.Mesh(
      new THREE.PlaneGeometry(w - t * 2, h - t),
      new THREE.MeshStandardMaterial({ color: 0x240308, roughness: 0.12, metalness: 0.2 })
    );
    innerLens.rotation.y = Math.PI;
    innerLens.position.z = -0.004;

    group.add(topBar, botBar, leftBar, rightBar, innerLens);
    group.position.set(centerX, 0.76, -2.585);
    return group;
  };

  suspensionPivot.add(buildRacetrackRing(-0.54));
  suspensionPivot.add(buildRacetrackRing(0.54));

  // Center "DODGE" silver lettering
  const badgeCanvas = document.createElement('canvas');
  badgeCanvas.width = 256;
  badgeCanvas.height = 64;
  const bCtx = badgeCanvas.getContext('2d');
  bCtx.fillStyle = '#080a0f';
  bCtx.fillRect(0, 0, 256, 64);
  bCtx.fillStyle = '#dce4ee';
  bCtx.font = 'bold 34px sans-serif';
  bCtx.textAlign = 'center';
  bCtx.fillText('D O D G E', 128, 44);
  const badgeTex = new THREE.CanvasTexture(badgeCanvas);
  badgeTex.colorSpace = THREE.SRGBColorSpace;
  const badgeMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.30, 0.075),
    new THREE.MeshStandardMaterial({ map: badgeTex, emissiveMap: badgeTex, emissive: 0xffffff, emissiveIntensity: 0.28 })
  );
  badgeMesh.position.set(0, 0.76, -2.585);
  badgeMesh.rotation.y = Math.PI;
  suspensionPivot.add(badgeMesh);

  // Satin-Black Contoured SRT Ducktail Trunk Lip Spoiler
  const activeWingPivot = new THREE.Group();
  activeWingPivot.position.set(0, 0.96, -2.44);
  const lipSpoiler = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.09, 0.24), satinBlackMat);
  lipSpoiler.rotation.x = 0.24;
  activeWingPivot.add(lipSpoiler);
  suspensionPivot.add(activeWingPivot);

  // Rear Satin-Black Lower Diffuser Valence + 4 Vertical Aero Diffuser Fins (detachable rear bumper!)
  const rearValence = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.22, 0.14), satinBlackMat);
  rearValence.position.set(0, 0.34, -2.52);
  suspensionPivot.add(rearValence);
  detachableParts.set('rear_bumper', rearValence);
  for (const fx of [-0.36, -0.12, 0.12, 0.36]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.19, 0.18), satinBlackMat);
    fin.position.set(fx, 0.31, -2.56);
    suspensionPivot.add(fin);
  }

  // Crisp Illuminated Rear License Plate ("SRT-717")
  const plateCanvas = document.createElement('canvas');
  plateCanvas.width = 256;
  plateCanvas.height = 128;
  const pCtx = plateCanvas.getContext('2d');
  pCtx.fillStyle = '#141820';
  pCtx.fillRect(0, 0, 256, 128);
  pCtx.strokeStyle = '#e0b84c';
  pCtx.lineWidth = 6;
  pCtx.strokeRect(6, 6, 244, 116);
  pCtx.fillStyle = '#e0b84c';
  pCtx.font = 'bold 20px sans-serif';
  pCtx.textAlign = 'center';
  pCtx.fillText('VENTURA BAY', 128, 34);
  pCtx.fillStyle = '#f4f8ff';
  pCtx.font = 'bold 52px monospace';
  pCtx.fillText(isPlayer ? 'SRT-717' : 'HEMI-8', 128, 96);
  const plateTex = new THREE.CanvasTexture(plateCanvas);
  plateTex.colorSpace = THREE.SRGBColorSpace;
  const plateMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.44, 0.21),
    new THREE.MeshStandardMaterial({
      map: plateTex,
      emissiveMap: plateTex,
      emissive: 0xfff0d4,
      emissiveIntensity: 0.72,
      roughness: 0.3
    })
  );
  plateMesh.position.set(0, 0.50, -2.58);
  plateMesh.rotation.y = Math.PI;
  suspensionPivot.add(plateMesh);

  // Dual Wide Rectangular Chrome-Bezel SRT Exhaust Tips
  const exTipGeom = new THREE.BoxGeometry(0.28, 0.11, 0.16);
  const exInnerGeom = new THREE.BoxGeometry(0.22, 0.07, 0.18);
  for (const ex of [-0.62, 0.62]) {
    const tip = new THREE.Mesh(exTipGeom, chromeMat);
    tip.position.set(ex, 0.32, -2.57);
    const hole = new THREE.Mesh(exInnerGeom, glossBlackMat);
    hole.position.set(ex, 0.32, -2.58);
    suspensionPivot.add(tip, hole);
  }

  // Player Car Lights: Bi-Xenon Headlights + Subtle Rim/Taillight Bounce + Overhead Specular Fill
  if (isPlayer) {
    const rearGlow = new THREE.PointLight(0xff1a2b, 2.2, 7.5, 2.0);
    rearGlow.position.set(0, 0.66, -3.15);
    suspensionPivot.add(rearGlow);

    // Subtle overhead cool streetlight rim-fill so the curved rear haunches & roof gleam cleanly!
    const carFill = new THREE.PointLight(0xb8d4f4, 3.2, 8.5, 1.7);
    carFill.position.set(0, 3.1, -2.1);
    suspensionPivot.add(carFill);

    const headSpot = new THREE.SpotLight(0xf0f7ff, 58, 95, Math.PI * 0.26, 0.52, 1.32);
    headSpot.position.set(0, 0.72, 2.4);
    headSpot.target.position.set(0, 0.0, 32);
    suspensionPivot.add(headSpot, headSpot.target);
  }

  if (volumetricManager) {
    const cones = volumetricManager.createHeadlightCones(
      isPlayer ? 0xcceeff : 0xd8ecff,
      isPlayer ? 21 : 13,
      isPlayer ? 2.8 : 2.1
    );
    suspensionPivot.add(cones);
  }

  // =========================================================================
  // 7. NOS & DUAL-LAYER BLUE-ORANGE V8 BACKFIRE EXHAUST FLAMES
  // =========================================================================
  const flameGeom = new THREE.ConeGeometry(0.12, 1.55, 10, 1, true);
  flameGeom.rotateX(-Math.PI / 2);
  flameGeom.translate(0, 0, -0.78);

  const nosFlameMat = new THREE.MeshBasicMaterial({
    color: 0x00eeff,
    transparent: true,
    opacity: 0.90,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const backfireOuterMat = new THREE.MeshBasicMaterial({
    color: 0xff6e14,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const backfireCoreMat = new THREE.MeshBasicMaterial({
    color: 0x38aaff,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const flameL = new THREE.Mesh(flameGeom, nosFlameMat);
  flameL.position.set(-0.62, 0.32, -2.64);
  flameL.visible = false;
  const flameR = new THREE.Mesh(flameGeom, nosFlameMat);
  flameR.position.set(0.62, 0.32, -2.64);
  flameR.visible = false;

  const makeBackfirePair = (xPos) => {
    const g = new THREE.Group();
    const outer = new THREE.Mesh(flameGeom, backfireOuterMat);
    outer.scale.set(0.95, 0.95, 0.56);
    const core = new THREE.Mesh(flameGeom, backfireCoreMat);
    core.scale.set(0.55, 0.55, 0.38);
    g.add(outer, core);
    g.position.set(xPos, 0.32, -2.62);
    g.visible = false;
    return g;
  };
  const backfireL = makeBackfirePair(-0.62);
  const backfireR = makeBackfirePair(0.62);
  suspensionPivot.add(flameL, flameR, backfireL, backfireR);

  // =========================================================================
  // 8. "DEVIL'S RIM" 20x11 BRONZE-SATIN SPLIT-5-SPOKE WHEELS + SPINNING SLOTTED ROTORS
  // =========================================================================
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x0d1015, roughness: 0.88, metalness: 0.06 });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x625648, // Satin Brass Monkey / Dark Bronze Hellcat forged aluminum!
    roughness: 0.24,
    metalness: 0.90,
    envMapIntensity: 2.1
  });
  const caliperMat = new THREE.MeshStandardMaterial({
    color: underglowColor,
    emissive: underglowColor,
    emissiveIntensity: 0.65,
    roughness: 0.25,
    metalness: 0.45
  });
  const rotorTex = createSlottedRotorTexture();
  const rotorMat = new THREE.MeshStandardMaterial({
    map: rotorTex,
    color: 0x86909e,
    emissive: 0xff3b00,
    emissiveIntensity: 0.0,
    metalness: 0.88,
    roughness: 0.28
  });

  const tireGeom = new THREE.CylinderGeometry(0.40, 0.40, 0.35, 22);
  tireGeom.rotateZ(Math.PI / 2);
  const rimBarrelGeom = new THREE.CylinderGeometry(0.29, 0.29, 0.36, 18);
  rimBarrelGeom.rotateZ(Math.PI / 2);
  const spokeGeom = new THREE.BoxGeometry(0.365, 0.52, 0.036);
  const rotorGeom = new THREE.CylinderGeometry(0.255, 0.255, 0.055, 18);
  rotorGeom.rotateZ(Math.PI / 2);

  const wheels = [];
  for (const wd of wheelDefs) {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(wd.x, wd.y, wd.z);

    const spinGroup = new THREE.Group();
    spinGroup.add(new THREE.Mesh(tireGeom, tireMat));
    spinGroup.add(new THREE.Mesh(rimBarrelGeom, rimMat));

    // Slotted brake rotor spins WITH the wheel!
    const rotor = new THREE.Mesh(rotorGeom, rotorMat);
    rotor.position.x = wd.x < 0 ? 0.07 : -0.07;
    spinGroup.add(rotor);

    for (let s = 0; s < 5; s++) {
      const baseAngle = (s / 5) * Math.PI * 2;
      for (const delta of [-0.14, 0.14]) {
        const spoke = new THREE.Mesh(spokeGeom, rimMat);
        spoke.rotation.x = baseAngle + delta;
        spinGroup.add(spoke);
      }
    }

    // Giant 6-Piston Red Brembo Caliper remains STATIONARY while wheel & rotor spin!
    const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.16), caliperMat);
    caliper.position.set(wd.x < 0 ? 0.09 : -0.09, 0.05, -0.15);

    steerPivot.add(spinGroup, caliper);
    root.add(steerPivot);

    if (wd.front) {
      detachableParts.set(wd.x < 0 ? 'wheel_FL' : 'wheel_FR', steerPivot);
    }

    wheels.push({ steerPivot, spinGroup, isFront: wd.front, baseY: wd.y, side: Math.sign(wd.x) });
  }

  return {
    root,
    bodyGroup: suspensionPivot,
    activeWingPivot,
    wheels,
    taillightMat,
    rotorMat,
    flames: [flameL, flameR],
    backfires: [backfireL, backfireR],
    deformableMeshes,
    detachableParts
  };
}
