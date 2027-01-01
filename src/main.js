import * as THREE from 'three';
import {
  createWetAsphaltPBR,
  createCarbonFiberPBR,
  createBuildingFacadePBR,
  createBarrierPBR
} from './pbrTextures.js';
import { StreetTrack } from './track.js';
import { buildInstancedCity } from './cityWorld.js';
import { PlanarReflectionRoad } from './planarReflectionRoad.js';
import { VolumetricLightsManager } from './volumetricLights.js';
import { PostProcessingPipeline } from './postProcessing.js';
import { InputController } from './inputController.js';
import { createSupercarMesh } from './carBuilder.js';
import { PlayerCar, AIRacer } from './carPhysics.js';
import { RacingAudioSynth } from './audioSynth.js';
import { GameHUD } from './hud.js';
import { RacingVFXSystem } from './vfxSystem.js';
import { createNightCityEnvironment } from './environmentIBL.js';
import { NitroPickupManager } from './nitroPickups.js';

// ============================================================================
// TUNABLE NFS "SENSE OF SPEED" CAMERA RIG CONSTANTS
// ============================================================================
const BASE_FOV = 60;
const MAX_SPEED_FOV = 84;
const ACCEL_FOV_PUNCH = 6.5;
const NOS_FOV_BOOST = 13;
const CAM_LAG_ACCEL = 2.25;
const CAM_BRAKE_PUSH = 1.05;
const CAM_DRIFT_SWING = 5.0;
const CAM_ACTION_ROLL = 0.135;
const SPEED_SHAKE_AMP = 0.11;

// ============================================================================
// 1. RENDERER, SCENE & NIGHT ATMOSPHERE
// ============================================================================
function detectPhoneDevice() {
  return (
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    window.matchMedia('(pointer: coarse)').matches ||
    Math.min(window.innerWidth, window.innerHeight) <= 520
  );
}

function getViewportSize() {
  if (window.visualViewport) {
    return {
      width: Math.round(window.visualViewport.width),
      height: Math.round(window.visualViewport.height)
    };
  }
  return { width: window.innerWidth, height: window.innerHeight };
}

function syncPhoneLayoutClasses() {
  const phone = detectPhoneDevice();
  const { width, height } = getViewportSize();
  document.body.classList.toggle('is-phone', phone);
  document.body.classList.toggle('is-portrait', height >= width);
  document.body.classList.toggle('is-landscape', width > height);
  const touchEl = document.getElementById('touch-controls');
  if (touchEl) {
    touchEl.classList.toggle('hidden', !phone);
  }
  return { phone, width, height };
}

const initialLayout = syncPhoneLayoutClasses();
const isMobileDevice = initialLayout.phone;

const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false, // Post-processing composer handles AA/bloom smoothly
  powerPreference: 'high-performance'
});
renderer.setSize(initialLayout.width, initialLayout.height);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobileDevice ? 1.25 : 1.75));
// Tone mapping is handled inside our custom ColorGradingPass (ACES Filmic)
renderer.toneMapping = THREE.NoToneMapping;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05080f);
scene.fog = new THREE.FogExp2(0x080d16, 0.0032);
// Photorealistic HDR Night-Street IBL for clearcoat car paint, glass & chrome reflections!
scene.environment = createNightCityEnvironment(renderer);

const camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.25, 1100);

// Overcast Ventura Bay Midnight Sky Dome (deep indigo zenith -> misty steel-teal horizon)
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  uniforms: {
    uTopColor: { value: new THREE.Color(0x03060c) },
    uMidColor: { value: new THREE.Color(0x0a1220) },
    uHorizonColor: { value: new THREE.Color(0x162230) }
  },
  vertexShader: `
    varying vec3 vWorldPos;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: `
    uniform vec3 uTopColor;
    uniform vec3 uMidColor;
    uniform vec3 uHorizonColor;
    varying vec3 vWorldPos;
    void main() {
      float h = normalize(vWorldPos).y;
      vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.22, max(h, 0.0)));
      col = mix(col, uTopColor, smoothstep(0.18, 0.72, max(h, 0.0)));
      gl_FragColor = vec4(col, 1.0);
    }
  `
});
scene.add(new THREE.Mesh(new THREE.SphereGeometry(850, 24, 16), skyMat));

// Grounded Ventura Bay Night Lighting (cool overcast sky + subtle warm city bounce)
scene.add(new THREE.HemisphereLight(0x526d8a, 0x141820, 0.72));
const moonLight = new THREE.DirectionalLight(0xa8c6e8, 1.05);
moonLight.position.set(120, 220, -140);
scene.add(moonLight);

const cityBounce = new THREE.DirectionalLight(0xffb468, 0.45);
cityBounce.position.set(-140, 80, 160);
scene.add(cityBounce);

// ============================================================================
// 2. PROCEDURAL PBR TEXTURES, TRACK, PLANAR REFLECTIONS & INSTANCED CITY
// ============================================================================
const pbrTextures = {
  asphalt: createWetAsphaltPBR(1, 95),
  carbon: createCarbonFiberPBR(),
  building: createBuildingFacadePBR(),
  barrier: createBarrierPBR()
};

const track = new StreetTrack();

// Real-time Planar Reflection Wet Asphalt Road (256² on mobile for 60 FPS, 512² on desktop)
const reflSize = isMobileDevice ? 256 : 512;
const reflectionRoad = new PlanarReflectionRoad(track, pbrTextures.asphalt, reflSize, reflSize);
scene.add(reflectionRoad.mesh);
scene.add(track.createNeonCurbMeshes());
scene.add(track.createStartGantry());

// Procedurally Instanced City (Skyscrapers, Neon Crowns, Streetlamps, Barriers, Pylons)
const city = buildInstancedCity(scene, track, pbrTextures);

// Volumetric Lights (Instanced Streetlamp Cones, Skyline Searchlights, Car Headlight Beams)
const volumetricLights = new VolumetricLightsManager(scene, city.lampPositions);

// Crash Sparks, Debris, Drift Tire Smoke & Persistent Wet Skidmarks
const vfxSystem = new RacingVFXSystem(scene);

// 200 MPH Nitro Overdrive Pickups along the straightaway
const nitroPickups = new NitroPickupManager(scene, track);
let pickupBoostTimer = 0;
const nitroPopupEl = document.getElementById('nitro-pickup-banner');

// Post-Processing: Emissive Bloom + Color Grading
const postProcessing = new PostProcessingPipeline(renderer, scene, camera);

// ============================================================================
// 3. PLAYER DODGE CHALLENGER SRT HELLCAT WIDEBODY & AI RIVALS
// ============================================================================
const playerVisual = createSupercarMesh({
  bodyColor: 0x7a8594,       // Iconic Hellcat Destroyer Grey (gleams under streetlights!)
  underglowColor: 0xd91828,  // Red 6-Piston Brembo Calipers
  carbonPBR: pbrTextures.carbon,
  volumetricManager: volumetricLights,
  isPlayer: true
});
scene.add(playerVisual.root);
const playerCar = new PlayerCar(playerVisual, track);

const aiConfigs = [
  { name: 'VEX', bodyColor: 0xb8141c, underglowColor: 0xffb800, startT: 0.036, laneOffset: 5.5, baseSpeed: 74.0 },
  { name: 'SOLARIS', bodyColor: 0xb8c2cc, underglowColor: 0xd91828, startT: 0.036, laneOffset: -5.5, baseSpeed: 70.0 },
  { name: 'PHANTOM', bodyColor: 0x1c3a6e, underglowColor: 0x52a8ff, startT: 0.036, laneOffset: 0.0, baseSpeed: 78.0 }
];

const aiRacers = aiConfigs.map((cfg) => {
  const visual = createSupercarMesh({
    bodyColor: cfg.bodyColor,
    underglowColor: cfg.underglowColor,
    carbonPBR: pbrTextures.carbon,
    volumetricManager: volumetricLights,
    isPlayer: false
  });
  scene.add(visual.root);
  return new AIRacer(visual, track, cfg);
});

// ============================================================================
// 4. INPUT (BLUETOOTH CONTROLLER + KEYBOARD), AUDIO & HUD
// ============================================================================
const inputController = new InputController();
const audioSynth = new RacingAudioSynth();
const hud = new GameHUD(track, {
  postProcessing,
  reflectionRoad,
  volumetricLights,
  playerCar,
  totalInstances: city.totalInstances
});

// ============================================================================
// 5. GAME STATE, CAMERA RIG & RACE LOOP
// ============================================================================
let gameState = 'menu'; // 'menu' | 'countdown' | 'playing' | 'finished'
let gameMode = 'race';  // 'race' | 'freeroam'
let raceTime = 0;
let countdownTimer = 0;
let lastCountdownNum = 4;
let cameraMode = 0; // 0 = NFS 2015 Action Cam, 1 = Classic Chase, 2 = Hood, 3 = Bumper

const camPosSmooth = new THREE.Vector3(0, 6, 14);
const camLookSmooth = new THREE.Vector3(0, 1, 0);
const camImpactOffset = new THREE.Vector3();
let crashFlash = 0;
let hitStopTimer = 0;
let driftCamSwing = 0;
let accelCamLag = 0;
let actionCamRoll = 0;

function startSession(mode) {
  audioSynth.init();
  inputController.keys.clear();
  gameMode = mode;
  raceTime = 0;

  playerCar.lap = 1;
  playerCar.totalProgress = 0.033;
  playerCar.lastTrackT = 0.033;
  playerCar.trackT = 0.033;
  playerCar.lapStartTime = 0;
  playerCar.bestLapTime = Infinity;
  playerCar.totalDriftScore = 0;
  playerCar.topSpeedMph = 0;
  playerCar.nitro = 100;
  playerCar.finished = false;
  playerCar.resetToTrack(0.033, -2.5);
  vfxSystem.resetTrails();
  nitroPickups.resetAll();
  pickupBoostTimer = 0;

  // Snap camera behind car immediately
  const fwd = new THREE.Vector3(Math.sin(playerCar.heading), 0, Math.cos(playerCar.heading));
  camPosSmooth.copy(playerCar.position).addScaledVector(fwd, -8.5).add(new THREE.Vector3(0, 3.4, 0));
  camLookSmooth.copy(playerCar.position).addScaledVector(fwd, 10);

  for (const ai of aiRacers) {
    ai.reset();
    ai.visual.root.visible = (mode === 'race');
  }

  hud.showHUD();

  if (mode === 'race') {
    gameState = 'countdown';
    countdownTimer = 3.2;
    lastCountdownNum = 4;
  } else {
    gameState = 'playing';
    hud.setCountdown(null);
  }
}

// Unlock Web Audio cleanly on first mobile tap (required by iOS Safari)
window.addEventListener('touchstart', () => audioSynth.init(), { once: true, passive: true });

// Button bindings
document.getElementById('btn-start-race').addEventListener('click', () => startSession('race'));
document.getElementById('btn-start-freeroam').addEventListener('click', () => startSession('freeroam'));
document.getElementById('btn-race-again').addEventListener('click', () => startSession('race'));
document.getElementById('btn-to-menu').addEventListener('click', () => {
  gameState = 'menu';
  hud.showTitle();
});

const audioBtn = document.getElementById('btn-toggle-audio');
audioBtn.addEventListener('click', () => {
  audioSynth.init();
  const on = audioSynth.toggleMute();
  audioBtn.textContent = on ? 'SFX ON' : 'SFX OFF';
});

document.getElementById('btn-toggle-cam').addEventListener('click', () => {
  cameraMode = (cameraMode + 1) % 4;
});

const mobileResetBtn = document.getElementById('btn-mobile-reset');
if (mobileResetBtn) {
  mobileResetBtn.addEventListener('click', () => {
    if (gameState === 'playing') {
      playerCar.resetToTrack(playerCar.trackT, 0);
      vfxSystem.resetTrails();
    }
  });
}

function computePlayerPosition() {
  let pos = 1;
  for (const ai of aiRacers) {
    if (ai.totalProgress > playerCar.totalProgress) pos++;
  }
  return pos;
}

function resolveCarCollisions() {
  if (gameMode !== 'race') return;
  const minDist = 2.65;
  for (const ai of aiRacers) {
    const dx = playerCar.position.x - ai.position.x;
    const dz = playerCar.position.z - ai.position.z;
    const dSq = dx * dx + dz * dz;
    if (dSq > 0.001 && dSq < minDist * minDist) {
      const dist = Math.sqrt(dSq);
      const nx = dx / dist;
      const nz = dz / dist;
      const overlap = (minDist - dist) * 0.55;
      playerCar.position.x += nx * overlap;
      playerCar.position.z += nz * overlap;
      playerCar.velocity.x += nx * 8.5;
      playerCar.velocity.z += nz * 8.5;

      const intensity = THREE.MathUtils.clamp(playerCar.speed / 45.0, 0.35, 1.0);
      playerCar.justCollided = Math.max(playerCar.justCollided, intensity);
      playerCar.crashEvents.push({
        position: new THREE.Vector3(
          (playerCar.position.x + ai.position.x) * 0.5,
          0.6,
          (playerCar.position.z + ai.position.z) * 0.5
        ),
        normal: new THREE.Vector3(nx, 0, nz),
        intensity,
        isScrape: false
      });
    }
  }
}

function updateCamera(dt, elapsed) {
  if (gameState === 'menu') {
    camera.up.set(0, 1, 0);
    const angle = elapsed * 0.28;
    const r = 8.4;
    camera.position.set(
      playerCar.position.x + Math.sin(angle) * r,
      2.65 + Math.sin(elapsed * 0.6) * 0.3,
      playerCar.position.z + Math.cos(angle) * r
    );
    camera.lookAt(playerCar.position.x, 0.9, playerCar.position.z);
    camera.fov = THREE.MathUtils.lerp(camera.fov, 54, Math.min(1, dt * 4));
    camera.updateProjectionMatrix();
    return;
  }

  const fwdX = Math.sin(playerCar.heading);
  const fwdZ = Math.cos(playerCar.heading);
  const rightX = Math.cos(playerCar.heading);
  const rightZ = -Math.sin(playerCar.heading);

  // Decay directional crash camera recoil
  camImpactOffset.multiplyScalar(Math.exp(-10.0 * dt));

  // Dynamic FOV Scaling: auto-widens on portrait phones so the Hellcat & both lanes stay cleanly framed!
  const portraitBonus = camera.aspect < 1.0 ? 15 : 0;
  const speedRatio = THREE.MathUtils.clamp(playerCar.speedMph / 215, 0, 1);
  const targetFov =
    BASE_FOV +
    portraitBonus +
    speedRatio * (MAX_SPEED_FOV - BASE_FOV) +
    playerCar.accelIntensity * ACCEL_FOV_PUNCH +
    (playerCar.isBoosting ? NOS_FOV_BOOST : 0) -
    crashFlash * 5;
  camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 7.2));
  camera.updateProjectionMatrix();

  if (cameraMode === 0 || cameraMode === 1) {
    const isActionCam = (cameraMode === 0);

    // 1. Reactive Chase Camera Inertia (elastic stretch-back on hard acceleration & NOS!)
    const accelDelta = (playerCar.speed - playerCar.prevSpeed) * (isActionCam ? CAM_LAG_ACCEL : 1.1);
    const targetLag =
      (playerCar.isBoosting ? (isActionCam ? 1.85 : 1.25) : 0) +
      playerCar.accelIntensity * (isActionCam ? 0.95 : 0.55) +
      THREE.MathUtils.clamp(accelDelta, -CAM_BRAKE_PUSH, 1.45);
    accelCamLag = THREE.MathUtils.lerp(accelCamLag, targetLag, Math.min(1, dt * 5.6));

    // 2. Horizontal Yaw/Lean into corners to highlight drift angles
    const swingFactor = isActionCam ? CAM_DRIFT_SWING : 3.5;
    const targetSwing = playerCar.isDrifting
      ? THREE.MathUtils.clamp(playerCar.driftAngle * swingFactor, -3.1, 3.1)
      : THREE.MathUtils.clamp(-playerCar.angularVelocity * (isActionCam ? 0.55 : 0.25), -1.1, 1.1);
    driftCamSwing = THREE.MathUtils.lerp(driftCamSwing, targetSwing, Math.min(1, dt * 4.8));

    // 3. Action Camera Dutch Roll / Horizon Tilt
    const targetRoll = isActionCam
      ? THREE.MathUtils.clamp(-playerCar.angularVelocity * 0.068 - (playerCar.isDrifting ? playerCar.driftAngle * 0.14 : 0), -CAM_ACTION_ROLL, CAM_ACTION_ROLL)
      : 0;
    actionCamRoll = THREE.MathUtils.lerp(actionCamRoll, targetRoll, Math.min(1, dt * 5.5));

    const dist = (isActionCam ? 5.85 : 7.45) + accelCamLag;
    const height = (isActionCam ? 2.02 : 2.75) + (playerCar.isDrifting ? 0.22 : 0);

    const desiredPos = new THREE.Vector3(
      playerCar.position.x - fwdX * dist + rightX * driftCamSwing,
      height,
      playerCar.position.z - fwdZ * dist + rightZ * driftCamSwing
    );
    const desiredLook = new THREE.Vector3(
      playerCar.position.x + fwdX * 14 - rightX * (driftCamSwing * 0.52),
      isActionCam ? 0.98 : 1.15,
      playerCar.position.z + fwdZ * 14 - rightZ * (driftCamSwing * 0.52)
    );

    camPosSmooth.lerp(desiredPos, Math.min(1, dt * (isActionCam ? 8.8 : 10.5)));
    camLookSmooth.lerp(desiredLook, Math.min(1, dt * 13));

    // Speed-scaled micro-shake + hard acceleration torque rumble + high-RPM & curb bump jitter
    const rpmJitter = playerCar.rpm > 5600 ? 0.022 : 0;
    const accelJitter = playerCar.accelIntensity * 0.042 + playerCar.wheelspin * 0.035;
    const curbJitter = playerCar.currentSurface === 'curb' && playerCar.speed > 10 ? 0.045 : 0;
    const shakeAmp =
      (playerCar.isBoosting ? SPEED_SHAKE_AMP : 0) +
      (crashFlash * 0.30) +
      (playerCar.isScraping ? 0.07 : 0) +
      accelJitter +
      rpmJitter +
      curbJitter +
      Math.max(0, (playerCar.speedMph - 105) / 850);

    camera.position.copy(camPosSmooth).add(camImpactOffset);
    if (shakeAmp > 0.001) {
      camera.position.x += (Math.random() - 0.5) * shakeAmp;
      camera.position.y += (Math.random() - 0.5) * shakeAmp;
    }

    // Apply horizon Dutch Roll tilt cleanly via camera.up vector
    camera.up.set(Math.sin(actionCamRoll), Math.cos(actionCamRoll), 0);
    camera.lookAt(camLookSmooth);
  } else if (cameraMode === 2) {
    camera.up.set(0, 1, 0);
    camera.position.set(
      playerCar.position.x + fwdX * 0.45,
      1.32,
      playerCar.position.z + fwdZ * 0.45
    );
    camera.lookAt(
      playerCar.position.x + fwdX * 26,
      1.05,
      playerCar.position.z + fwdZ * 26
    );
  } else {
    camera.up.set(0, 1, 0);
    camera.position.set(
      playerCar.position.x + fwdX * 2.25,
      0.72,
      playerCar.position.z + fwdZ * 2.25
    );
    camera.lookAt(
      playerCar.position.x + fwdX * 30,
      0.65,
      playerCar.position.z + fwdZ * 30
    );
  }
}

// ============================================================================
// 6. MAIN ANIMATION LOOP
// ============================================================================
const clock = new THREE.Clock();
let frameCount = 0;
let fpsAccum = 0;
let currentFps = 60;
let nitroEffectSmooth = 0;

function animate() {
  requestAnimationFrame(animate);

  const rawDt = Math.min(0.05, clock.getDelta());
  const elapsed = clock.getElapsedTime();

  // NFS Kinetic Crash Hit-Stop / Micro Slow-Mo recovery
  if (hitStopTimer > 0) hitStopTimer = Math.max(0, hitStopTimer - rawDt);
  const timeScale = hitStopTimer > 0 ? 0.36 : 1.0;
  const dt = rawDt * timeScale;

  // FPS counter
  frameCount++;
  fpsAccum += rawDt;
  if (fpsAccum >= 0.5) {
    currentFps = Math.round(frameCount / fpsAccum);
    frameCount = 0;
    fpsAccum = 0;
  }

  // Poll Bluetooth Controller + Keyboard
  const input = inputController.update();
  hud.updateControllerStatus(inputController);

  // Quick triggers
  if (input.cameraJustPressed) cameraMode = (cameraMode + 1) % 4;
  if (input.gfxJustPressed) hud.toggleGfxPanel();
  if (input.muteJustPressed) {
    audioSynth.init();
    const on = audioSynth.toggleMute();
    audioBtn.textContent = on ? 'SFX ON' : 'SFX OFF';
  }
  if (input.resetJustPressed && gameState === 'playing') {
    playerCar.resetToTrack(playerCar.trackT, 0);
    vfxSystem.resetTrails();
  }
  if (input.startJustPressed && gameState === 'menu') {
    startSession('race');
  }

  // Countdown Logic
  if (gameState === 'countdown') {
    countdownTimer -= dt;
    const sec = Math.ceil(countdownTimer);
    if (sec > 0 && sec !== lastCountdownNum) {
      lastCountdownNum = sec;
      hud.setCountdown(String(sec));
      audioSynth.playCountdownBeep(false);
    }
    if (countdownTimer <= 0) {
      gameState = 'playing';
      hud.setCountdown('GO!');
      audioSynth.playCountdownBeep(true);
      setTimeout(() => hud.setCountdown(null), 700);
    }
  }

  // Physics & AI Update
  const canDrive = gameState === 'playing';
  if (canDrive) {
    raceTime += dt;
  }

  if (gameState === 'playing' || gameState === 'countdown') {
    playerCar.update(dt, input, canDrive, raceTime);

    if (gameMode === 'race') {
      for (const ai of aiRacers) {
        ai.update(dt, canDrive, playerCar.totalProgress);
      }
      resolveCarCollisions();

      // Check 3-Lap Finish
      if (canDrive && playerCar.lap > playerCar.maxLaps && !playerCar.finished) {
        playerCar.finished = true;
        gameState = 'finished';
        hud.showFinish({
          place: computePlayerPosition(),
          totalTime: raceTime,
          bestLap: playerCar.bestLapTime,
          driftScore: playerCar.totalDriftScore,
          topSpeed: playerCar.topSpeedMph
        });
      }
    }

    // Process Crash & Scrape Events -> Sparks, Debris, Hit-Stop, Camera Recoil, Flash & Audio
    for (const ev of playerCar.crashEvents) {
      vfxSystem.spawnCrashEffect(ev.position, ev.normal, playerCar.velocity, ev.intensity, ev.isScrape);
      if (!ev.isScrape) {
        audioSynth.playCrashImpact(ev.intensity);
        crashFlash = Math.max(crashFlash, ev.intensity);
        camImpactOffset.addScaledVector(ev.normal, ev.intensity * 1.15);
        if (ev.intensity > 0.52) {
          hitStopTimer = 0.095; // visceral NFS crash hit-stop punch!
        }
      }
    }

    // Check 200 MPH Nitro Pickups along the straight highway!
    if (canDrive) {
      const picked = nitroPickups.update(dt, elapsed, playerCar);
      if (picked) {
        pickupBoostTimer = 1.15;
        audioSynth.playNosIgnition();
        audioSynth.playBackfirePop(1.0);
        vfxSystem.spawnCrashEffect(picked.position, new THREE.Vector3(0, 1, 0), playerCar.velocity, 0.85, false);
        if (inputController.isGamepadConnected) inputController.rumble(180, 0.65, 0.85);
        if (nitroPopupEl) {
          nitroPopupEl.classList.remove('hidden');
        }
      }
    }

    if (pickupBoostTimer > 0) {
      pickupBoostTimer = Math.max(0, pickupBoostTimer - rawDt);
      playerCar.isBoosting = true;
      playerCar.accelIntensity = Math.max(playerCar.accelIntensity, 0.9);
      if (pickupBoostTimer === 0 && nitroPopupEl) {
        nitroPopupEl.classList.add('hidden');
      }
    }

    // Emit Drift Tire Smoke, Wet Rain-Spray & Continuous Wet-Asphalt Skidmarks
    if (canDrive) {
      vfxSystem.emitTireEffects(dt, playerCar);
    }

    // DualSense / Xbox Bluetooth Controller Haptic Feedback
    if (inputController.isGamepadConnected && canDrive) {
      if (playerCar.justCollided > 0.15) {
        inputController.rumble(160, 0.5, Math.min(1, playerCar.justCollided));
      } else if (playerCar.isScraping) {
        inputController.rumble(60, 0.38, 0.18);
      } else if (playerCar.isBoosting) {
        inputController.rumble(65, 0.25, 0.35);
      } else if (playerCar.isDrifting) {
        inputController.rumble(65, 0.30, 0.14);
      }
    }
  }

  inputController.consumeTriggers();

  // Audio (with Spatial Urban Reverb & Passing Rival Doppler), Camera, VFX & Post-Processing
  audioSynth.update(playerCar, gameState === 'playing' || gameState === 'countdown', input.throttle, rawDt, aiRacers);
  updateCamera(rawDt, elapsed);
  vfxSystem.update(dt, camera, playerCar, input.brake > 0.1 || input.handbrake);

  crashFlash = Math.max(0, crashFlash - rawDt * 2.8);
  nitroEffectSmooth = THREE.MathUtils.lerp(nitroEffectSmooth, playerCar.isBoosting ? 1 : 0, Math.min(1, rawDt * 7));
  const speedNorm = THREE.MathUtils.clamp(playerCar.speedMph / 210, 0, 1);
  postProcessing.setDynamicFeedback(nitroEffectSmooth, crashFlash, elapsed, speedNorm, playerCar.accelIntensity);
  volumetricLights.update(elapsed);

  // Update HUD
  if (gameState === 'playing' || gameState === 'countdown') {
    hud.update({
      playerCar,
      aiRacers,
      raceTime,
      position: computePlayerPosition(),
      mode: gameMode,
      fps: currentFps
    });
  }

  // 1. Planar Reflection Render Pass (mirrors scene onto wet asphalt)
  reflectionRoad.update(renderer, scene, camera);

  // 2. Main Scene + Emissive Bloom + Color Grading Render Pass
  postProcessing.render();
}

function handleViewportResize() {
  const { phone, width: w, height: h } = syncPhoneLayoutClasses();
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, phone ? 1.25 : 1.75));
  postProcessing.resize(w, h);
}

window.addEventListener('resize', handleViewportResize);
window.addEventListener('orientationchange', () => setTimeout(handleViewportResize, 120));
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', handleViewportResize);
}

animate();
