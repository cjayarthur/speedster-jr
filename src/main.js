import * as THREE from 'three';
import {
  BASE_FOV,
  MAX_SPEED_FOV,
  NOS_FOV_BOOST,
  PERFECT_NOS_FOV_BOOST,
  CAM_LAG_ACCEL,
  CAM_BRAKE_PUSH,
  CAM_DRIFT_SWING,
  CAM_ACTION_ROLL,
  SPEED_SHAKE_AMP,
  TUNNEL_EXIT_BLOOM_INTENSITY,
  NITRO_PROP_SMALL,
  NITRO_PROP_MEDIUM,
  NITRO_NEAR_MISS,
  KNOCKDOWN_NITRO_REWARD,
  CLIFF_AIRTIME_NITRO_PER_SEC,
  BARREL_ROLL_NITRO_REWARD
} from './config.js';
import {
  createWetAsphaltPBR,
  createCarbonFiberPBR,
  createBuildingFacadePBR,
  createBarrierPBR
} from './pbrTextures.js';
import { MAP_DEFINITIONS, RaceTrack, saveBestTimeForMap } from './maps.js';
import { TrackWorldBuilder } from './trackWorld.js';
import { PlanarReflectionRoad } from './planarReflectionRoad.js';
import { VolumetricLightsManager } from './volumetricLights.js';
import { PostProcessingPipeline } from './postProcessing.js';
import { InputController } from './inputController.js';
import { createSupercarMesh } from './carBuilder.js';
import { PlayerCar } from './carPhysics.js';
import { NitroSystem } from './nitroSystem.js';
import { createAIRivals, TrafficManager } from './aiAndTraffic.js';
import { RacingAudioSynth } from './audioSynth.js';
import { GameHUD } from './hud.js';
import { RacingVFXSystem } from './vfxSystem.js';
import { createNightCityEnvironment } from './environmentIBL.js';
import { RespawnController } from './systems/RespawnController.ts';
import { CollisionLayer } from './systems/CollisionMatrix.ts';
import { PoolManager } from './systems/PoolManager.ts';
import { VehicleDamageRig } from './vehicles/VehicleDamageRig.ts';
import { CrashPhysics } from './systems/CrashPhysics.ts';
import { KnockdownSystem } from './systems/KnockdownSystem.ts';
import { RacerReactionSystem } from './systems/RacerReactionSystem.ts';
import { AutoPilotDriver } from './systems/AutoPilotDriver.ts';
import { GamepadMenuNavigator } from './gamepadMenuNav.js';

// ============================================================================
// 1. AUTOMATIC PHONE DETECTION, RENDERER, SCENE & NIGHT ATMOSPHERE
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
    return { width: Math.round(window.visualViewport.width), height: Math.round(window.visualViewport.height) };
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
  if (touchEl) touchEl.classList.toggle('hidden', !phone);
  return { phone, width, height };
}

const initialLayout = syncPhoneLayoutClasses();
const isMobileDevice = initialLayout.phone;

const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'default' });
renderer.setSize(initialLayout.width, initialLayout.height);
// Optimal Retina pixelRatio cap: 1.5x desktop / 1.0x mobile saves ~30-60% GPU fillrate with zero visible loss!
renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobileDevice ? 1.0 : 1.5));
renderer.toneMapping = THREE.NoToneMapping;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05080f);
scene.fog = new THREE.FogExp2(0x080d16, 0.0028);
scene.environment = createNightCityEnvironment(renderer);

const camera = new THREE.PerspectiveCamera(BASE_FOV, initialLayout.width / Math.max(1, initialLayout.height), 0.25, 1100);

// Dynamic Sky Dome Shader (re-tinted per map!)
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  uniforms: {
    uTopColor: { value: new THREE.Color(0x03060c) },
    uMidColor: { value: new THREE.Color(0x0a1322) },
    uHorizonColor: { value: new THREE.Color(0x172436) }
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

const hemiLight = new THREE.HemisphereLight(0x526d8a, 0x141820, 0.72);
const moonLight = new THREE.DirectionalLight(0xa8c6e8, 1.05);
moonLight.position.set(120, 220, -140);
const cityBounce = new THREE.DirectionalLight(0xffb468, 0.45);
cityBounce.position.set(-140, 80, 160);
scene.add(hemiLight, moonLight, cityBounce);

// ============================================================================
// 2. PROCEDURAL PBR TEXTURES, VFX, AUDIO & DYNAMIC 5-MAP WORLD LOADER
// ============================================================================
const pbrTextures = {
  asphalt: createWetAsphaltPBR(1, 95),
  carbon: createCarbonFiberPBR(),
  building: createBuildingFacadePBR(),
  barrier: createBarrierPBR()
};

const vfxSystem = new RacingVFXSystem(scene, isMobileDevice);
const poolManager = new PoolManager(scene, isMobileDevice);
const crashPhysics = new CrashPhysics();
const knockdownSystem = new KnockdownSystem();
const racerReactions = new RacerReactionSystem();
const autoPilot = new AutoPilotDriver();
const postProcessing = new PostProcessingPipeline(renderer, scene, camera, isMobileDevice);
const nitroSystem = new NitroSystem();
const inputController = new InputController();
const gamepadMenuNav = new GamepadMenuNavigator();
const audioSynth = new RacingAudioSynth();

let track = new RaceTrack(MAP_DEFINITIONS[0]);
const reflSize = isMobileDevice ? 256 : 512;
let reflectionRoad = new PlanarReflectionRoad(track, pbrTextures.asphalt, reflSize, reflSize);
scene.add(reflectionRoad.mesh);

let trackWorld = new TrackWorldBuilder(scene, track, pbrTextures);
let volumetricLights = new VolumetricLightsManager(scene, trackWorld.lampPositions);

// Player Dodge Challenger SRT Hellcat Widebody
const playerVisual = createSupercarMesh({
  bodyColor: 0x7a8594,       // Iconic Hellcat Destroyer Grey
  underglowColor: 0xd91828,  // Red 6-Piston Brembo Calipers
  carbonPBR: pbrTextures.carbon,
  volumetricManager: volumetricLights,
  isPlayer: true
});
scene.add(playerVisual.root);
const playerCar = new PlayerCar(playerVisual, track, nitroSystem);
const playerDamageRig = new VehicleDamageRig(playerVisual.detachableParts);
const playerDamageState = {
  id: 'player',
  position: playerCar.position,
  heading: playerCar.heading,
  halfExtents: new THREE.Vector3(1.02, 0.72, 2.52),
  deformableMeshes: playerVisual.deformableMeshes || [],
  detachedParts: new Set(),
  engineHealth: 100,
  engineStage: 'HEALTHY',
  powerMultiplier: 1.0,
  steeringPull: 0,
  hudGlitchIntensity: 0,
  onDetachPart: (partName, ejectVel) => {
    playerDamageRig.detachPartToPool(partName, ejectVel, poolManager, playerCar.position.y);
  },
  onEngineStageChange: (stage) => {
    if (hud && stage === 'CRITICAL') hud.spawnActionPopup('ENGINE CRITICAL!', 'knockdown');
  }
};
crashPhysics.registerVehicle(playerDamageState);

// 6 Competitive AI Rivals + Moving Civilian Traffic
const aiRacers = createAIRivals(scene, track, pbrTextures.carbon, volumetricLights);
const trafficManager = new TrafficManager(scene, track);

let hud = null;
let lastWrongWayBeepMs = 0;

// Modular Respawn & Track Recovery System (Player Hellcat + all 6 AI Rivals)
const respawnController = new RespawnController(track, {
  onWrongWayWarning(active) {
    if (hud) hud.setWrongWayWarning(active);
    if (active) {
      const nowMs = performance.now();
      if (nowMs - lastWrongWayBeepMs > 620) {
        lastWrongWayBeepMs = nowMs;
        audioSynth.playWrongWayBeep();
      }
    }
  },
  onWreckStart(_id, reason, isPlayer) {
    if (isPlayer) {
      if (hud) hud.setWreckBanner(true, reason === 'CLIFF_FALL' ? 'OUT OF BOUNDS' : 'WRECKED');
      hitStopTimer = 0.12;
      crashFlash = 0.95;
    }
  },
  onRespawnComplete(_id, reason, isPlayer) {
    if (isPlayer) {
      vfxSystem.resetTrails();
      crashPhysics.resetVehicleDamage(playerDamageState);
      playerDamageRig.restoreAllParts();
      if (hud) {
        hud.setWreckBanner(false);
        hud.setWrongWayWarning(false);
        const label =
          reason === 'WRONG_WAY' ? 'BACK ON TRACK' :
          reason === 'STUCK' ? 'UNSTUCK RECOVERY' :
          reason === 'MANUAL_RESET' ? 'TRACK RESET' : 'RECOVERED';
        hud.spawnActionPopup(label, 'nitro');
      }
    }
  }
});

respawnController.registerVehicle('player', playerCar, true);
aiRacers.forEach((ai, idx) => respawnController.registerVehicle(`rival_${idx}`, ai, false));

function getAllDynamicObstacles() {
  const list = [{ id: 'player', position: playerCar.position }];
  aiRacers.forEach((ai, idx) => {
    if (ai.visual.root.visible) list.push({ id: `rival_${idx}`, position: ai.position });
  });
  for (const tv of trafficManager.vehicles) {
    list.push({ id: 'traffic', position: tv.position });
  }
  return list;
}

function applyMapTheme(mapDef) {
  const th = mapDef.theme;
  skyMat.uniforms.uTopColor.value.setHex(th.skyTop);
  skyMat.uniforms.uMidColor.value.setHex(th.skyMid);
  skyMat.uniforms.uHorizonColor.value.setHex(th.skyHorizon);
  scene.background.setHex(th.fogColor);
  scene.fog.color.setHex(th.fogColor);
  scene.fog.density = th.fogDensity;
}

function loadMap(mapId) {
  const mapDef = MAP_DEFINITIONS.find((m) => m.id === mapId) || MAP_DEFINITIONS[0];
  track = new RaceTrack(mapDef);
  applyMapTheme(mapDef);

  // Swap Planar Reflection Road
  scene.remove(reflectionRoad.mesh);
  reflectionRoad.dispose();
  reflectionRoad = new PlanarReflectionRoad(track, pbrTextures.asphalt, reflSize, reflSize);
  scene.add(reflectionRoad.mesh);

  // Swap Track World (Scenery, Tunnels, Ramps, Destructibles, Solid Hazards)
  trackWorld.dispose();
  trackWorld = new TrackWorldBuilder(scene, track, pbrTextures);

  // Update Player, AI Rivals, Traffic & RespawnController to the new map
  playerCar.setTrack(track);
  vfxSystem.resetTrails();
  for (const ai of aiRacers) ai.setTrack(track);
  trafficManager.setTrack(track);
  respawnController.setTrack(track);

  if (hud) {
    hud.setActiveTrack(track, {
      reflectionRoad,
      volumetricLights,
      totalInstances: trackWorld.totalInstances
    });
  }
}

applyMapTheme(MAP_DEFINITIONS[0]);

hud = new GameHUD(track, {
  postProcessing,
  reflectionRoad,
  volumetricLights,
  playerCar,
  totalInstances: trackWorld.totalInstances,
  onSelectMap: (mapId) => loadMap(mapId)
});

// ============================================================================
// 3. GAME STATE, CAMERA RIG & COLLISIONS / KNOCKDOWNS
// ============================================================================
let gameState = 'menu'; // 'menu' | 'countdown' | 'playing' | 'finished'
let gameMode = 'race';  // 'race' | 'freeroam'
let raceTime = 0;
let countdownTimer = 0;
let lastCountdownNum = 4;
let cameraMode = 0;     // 0 = Action Cam, 1 = Classic Chase, 2 = Hood, 3 = Bumper

const camPosSmooth = new THREE.Vector3(0, 6, 14);
const camLookSmooth = new THREE.Vector3(0, 1, 0);
const camImpactOffset = new THREE.Vector3();
let crashFlash = 0;
let hitStopTimer = 0;
let driftCamSwing = 0;
let accelCamLag = 0;
let actionCamRoll = 0;
let tunnelFactor = 0;
let wasInTunnel = false;
let tunnelExitGlare = 0;

function startSession(mode) {
  audioSynth.init();
  inputController.keys.clear();
  gameMode = mode;
  raceTime = 0;

  // Strictly earned grind Nitro (starts at 0 — smash props, drift, near-miss, ramps & knockdowns!)
  nitroSystem.reset(0);
  knockdownSystem.reset();
  racerReactions.reset();
  crashPhysics.resetVehicleDamage(playerDamageState);
  playerDamageRig.restoreAllParts();
  trackWorld.resetProps();
  respawnController.resetAll();
  if (hud) {
    hud.setWrongWayWarning(false);
    hud.setWreckBanner(false);
  }

  playerCar.lap = 1;
  playerCar.maxLaps = track.laps;
  playerCar.totalProgress = 0.03;
  playerCar.lapStartTime = 0;
  playerCar.bestLapTime = Infinity;
  playerCar.totalDriftScore = 0;
  playerCar.topSpeedMph = 0;
  playerCar.finished = false;
  playerCar.resetToTrack(0.03, -2.5);
  vfxSystem.resetTrails();

  const fwd = new THREE.Vector3(Math.sin(playerCar.heading), 0, Math.cos(playerCar.heading));
  camPosSmooth.copy(playerCar.position).addScaledVector(fwd, -7.5).add(new THREE.Vector3(0, 3.0, 0));
  camLookSmooth.copy(playerCar.position).addScaledVector(fwd, 12);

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

window.addEventListener('touchstart', () => audioSynth.init(), { once: true, passive: true });

const autoBtn = document.getElementById('btn-toggle-auto');
function syncAutoButton() {
  if (!autoBtn) return;
  autoBtn.classList.toggle('auto-active', autoPilot.enabled);
  autoBtn.textContent = autoPilot.enabled ? 'AUTO ON [P]' : 'AUTO [P]';
}

document.getElementById('btn-start-race').addEventListener('click', () => {
  autoPilot.toggle(false);
  syncAutoButton();
  startSession('race');
});
document.getElementById('btn-start-demo').addEventListener('click', () => {
  autoPilot.toggle(true);
  syncAutoButton();
  startSession('race');
});
document.getElementById('btn-start-freeroam').addEventListener('click', () => {
  autoPilot.toggle(false);
  syncAutoButton();
  startSession('freeroam');
});
document.getElementById('btn-race-again').addEventListener('click', () => startSession('race'));
document.getElementById('btn-to-menu').addEventListener('click', () => {
  autoPilot.toggle(false);
  syncAutoButton();
  gameState = 'menu';
  hud.showTitle();
});

if (autoBtn) {
  autoBtn.addEventListener('click', () => {
    autoPilot.toggle();
    syncAutoButton();
    if (hud) hud.spawnActionPopup(autoPilot.enabled ? 'AUTOPILOT ENGAGED' : 'MANUAL CONTROL', 'nitro');
  });
}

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
      respawnController.requestManualReset('player', getAllDynamicObstacles());
    }
  });
}

// Quick-React Strip Buttons (Horn, Flash High-Beams, Taunt, Respect)
const bindReactBtn = (id, type) => {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener('click', () => {
    if (gameState === 'playing') {
      audioSynth.init();
      racerReactions.triggerPlayerReaction(type, playerCar, aiRacers, trafficManager.vehicles, audioSynth);
    }
  });
};
bindReactBtn('btn-react-horn', 'HORN');
bindReactBtn('btn-react-flash', 'FLASH');
bindReactBtn('btn-react-taunt', 'TAUNT');
bindReactBtn('btn-react-respect', 'RESPECT');

function computePlayerPosition() {
  let pos = 1;
  for (const ai of aiRacers) {
    if (ai.totalProgress > playerCar.totalProgress) pos++;
  }
  return pos;
}

/**
 * Resolves AI Rival collisions & Asphalt-style KNOCKDOWNS!
 * Slamming a rival hard or ramming them while burning manual Nitro wrecks them for +11 Nitro!
 */
function resolveCarCollisions() {
  if (gameMode !== 'race') return;
  // During GHOST_RECOVERY, player passes harmlessly through RIVAL vehicles!
  if (!respawnController.canCollideWith('player', CollisionLayer.RIVAL)) return;

  const minDist = 2.75;

  aiRacers.forEach((ai, idx) => {
    const aiId = `rival_${idx}`;
    if (ai.wreckedTimer > 0 || !respawnController.canCollideWith(aiId, CollisionLayer.PLAYER)) return;
    const dx = playerCar.position.x - ai.position.x;
    const dz = playerCar.position.z - ai.position.z;
    const dy = Math.abs(playerCar.position.y - ai.position.y);
    const dSq = dx * dx + dz * dz;

    if (dy < 2.2 && dSq > 0.001 && dSq < minDist * minDist) {
      const dist = Math.sqrt(dSq);
      const nx = dx / dist;
      const nz = dz / dist;
      const overlap = (minDist - dist) * 0.55;
      playerCar.position.x += nx * overlap;
      playerCar.position.z += nz * overlap;

      const relSpeed = Math.hypot(playerCar.velocity.x - ai.velocity.x, playerCar.velocity.z - ai.velocity.z);
      const isKnockdownHit = playerCar.isBoosting || relSpeed > 14.5 || playerCar.speedMph > 135;
      const contactPos = new THREE.Vector3(
        (playerCar.position.x + ai.position.x) * 0.5,
        playerCar.position.y + 0.7,
        (playerCar.position.z + ai.position.z) * 0.5
      );

      if (isKnockdownHit && ai.triggerKnockdown(Math.sign(nx) || 1)) {
        // ASPHALT-STYLE KNOCKDOWN -> Tactical 0.35x Slow-Mo Pulse + Takedown Counter + AI Auto-Recovery!
        const kdReason = playerCar.isBoosting ? 'NITRO_RAM' : (Math.abs(ai.position.x) > track.halfWidth - 4.5 ? 'WALL_SLAM' : 'PIT_MANEUVER');
        const kd = knockdownSystem.triggerKnockdown(aiId, kdReason);
        respawnController.triggerWreck(aiId, 'KNOCKDOWN');
        poolManager.spawnSparkRibbon(contactPos, new THREE.Vector3(nx, 0.3, nz), 2.2);
        vfxSystem.spawnCrashEffect(contactPos, new THREE.Vector3(nx, 0.3, nz), playerCar.velocity, 1.0, false);
        audioSynth.playKnockdown();
        crashFlash = Math.max(crashFlash, 0.65);
        camImpactOffset.addScaledVector(new THREE.Vector3(nx, 0, nz), 0.9);
        nitroSystem.award(kd ? kd.nitroReward : KNOCKDOWN_NITRO_REWARD, 'knockdown', kd ? kd.hudTitle : 'KNOCKDOWN!');
        racerReactions.triggerRivalEvent(ai, 'KNOCKDOWN', audioSynth);
        if (inputController.isGamepadConnected) inputController.rumble(200, 0.75, 0.95);
      } else {
        playerCar.velocity.x += nx * 7.5;
        playerCar.velocity.z += nz * 7.5;
        racerReactions.triggerRivalEvent(ai, 'RUB', audioSynth);
        const intensity = THREE.MathUtils.clamp(playerCar.speed / 48.0, 0.32, 0.9);
        playerCar.justCollided = Math.max(playerCar.justCollided, intensity);
        playerCar.crashEvents.push({ position: contactPos, normal: new THREE.Vector3(nx, 0, nz), intensity, isScrape: false });
      }
    }
  });
}

function updateCamera(dt, elapsed) {
  if (gameState === 'menu') {
    camera.up.set(0, 1, 0);
    const angle = elapsed * 0.28;
    const r = 8.4;
    camera.position.set(
      playerCar.position.x + Math.sin(angle) * r,
      playerCar.position.y + 2.65 + Math.sin(elapsed * 0.6) * 0.3,
      playerCar.position.z + Math.cos(angle) * r
    );
    camera.lookAt(playerCar.position.x, playerCar.position.y + 0.9, playerCar.position.z);
    camera.fov = THREE.MathUtils.lerp(camera.fov, 54, Math.min(1, dt * 4));
    camera.updateProjectionMatrix();
    return;
  }

  const fwdX = Math.sin(playerCar.heading);
  const fwdZ = Math.cos(playerCar.heading);
  const rightX = Math.cos(playerCar.heading);
  const rightZ = -Math.sin(playerCar.heading);

  camImpactOffset.multiplyScalar(Math.exp(-10.0 * dt));

  const portraitBonus = camera.aspect < 1.0 ? 15 : 0;
  const speedRatio = THREE.MathUtils.clamp(playerCar.speedMph / 210, 0, 1);
  const nosBoostFov = playerCar.isPerfectBoosting ? PERFECT_NOS_FOV_BOOST : (playerCar.isBoosting ? NOS_FOV_BOOST : 0);
  const targetFov =
    BASE_FOV +
    portraitBonus +
    speedRatio * (MAX_SPEED_FOV - BASE_FOV) +
    playerCar.accelIntensity * 4.5 +
    nosBoostFov -
    crashFlash * 5;
  camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 7.0));
  camera.updateProjectionMatrix();

  if (cameraMode === 0 || cameraMode === 1) {
    const isActionCam = (cameraMode === 0);

    const accelDelta = (playerCar.speed - playerCar.prevSpeed) * (isActionCam ? CAM_LAG_ACCEL : 1.0);
    const targetLag =
      (playerCar.isBoosting ? (isActionCam ? 1.65 : 1.15) : 0) +
      playerCar.accelIntensity * (isActionCam ? 0.75 : 0.45) +
      THREE.MathUtils.clamp(accelDelta, -CAM_BRAKE_PUSH, 1.35);
    accelCamLag = THREE.MathUtils.lerp(accelCamLag, targetLag, Math.min(1, dt * 5.4));

    const swingFactor = isActionCam ? CAM_DRIFT_SWING : 3.4;
    const targetSwing = playerCar.isDrifting
      ? THREE.MathUtils.clamp(playerCar.driftAngle * swingFactor, -3.1, 3.1)
      : THREE.MathUtils.clamp(-playerCar.angularVelocity * (isActionCam ? 0.55 : 0.25), -1.1, 1.1);
    driftCamSwing = THREE.MathUtils.lerp(driftCamSwing, targetSwing, Math.min(1, dt * 4.8));

    const targetRoll = isActionCam
      ? THREE.MathUtils.clamp(-playerCar.angularVelocity * 0.068 - (playerCar.isDrifting ? playerCar.driftAngle * 0.14 : 0), -CAM_ACTION_ROLL, CAM_ACTION_ROLL)
      : 0;
    actionCamRoll = THREE.MathUtils.lerp(actionCamRoll, targetRoll, Math.min(1, dt * 5.5));

    // Slight downward pitch tilt during high cliff/ramp jumps so the landing road stays visible!
    const airLookDrop = playerCar.isAirborne ? Math.min(3.4, playerCar.airTime * 3.8) : 0;

    const dist = (isActionCam ? 5.9 : 7.45) + accelCamLag;
    const height = playerCar.position.y + (isActionCam ? 2.08 : 2.75) + (playerCar.isDrifting ? 0.22 : 0) + (playerCar.isAirborne ? 0.9 : 0);

    const desiredPos = new THREE.Vector3(
      playerCar.position.x - fwdX * dist + rightX * driftCamSwing,
      height,
      playerCar.position.z - fwdZ * dist + rightZ * driftCamSwing
    );
    const desiredLook = new THREE.Vector3(
      playerCar.position.x + fwdX * 14 - rightX * (driftCamSwing * 0.52),
      playerCar.position.y + (isActionCam ? 0.98 : 1.15) - airLookDrop,
      playerCar.position.z + fwdZ * 14 - rightZ * (driftCamSwing * 0.52)
    );

    camPosSmooth.lerp(desiredPos, Math.min(1, dt * (isActionCam ? 8.8 : 10.5)));
    camLookSmooth.lerp(desiredLook, Math.min(1, dt * 13));

    const rpmJitter = playerCar.rpm > 5600 ? 0.020 : 0;
    const accelJitter = playerCar.accelIntensity * 0.036 + playerCar.wheelspin * 0.030;
    const roughJitter = (!playerCar.isAirborne && (playerCar.currentSurface === 'curb' || playerCar.currentSurface === 'dirt') && playerCar.speed > 10) ? 0.045 : 0;
    const shakeAmp =
      (playerCar.isBoosting ? SPEED_SHAKE_AMP : 0) +
      (crashFlash * 0.30) +
      (playerCar.isScraping ? 0.07 : 0) +
      accelJitter +
      rpmJitter +
      roughJitter +
      Math.max(0, (playerCar.speedMph - 108) / 880);

    camera.position.copy(camPosSmooth).add(camImpactOffset);
    if (shakeAmp > 0.001) {
      camera.position.x += (Math.random() - 0.5) * shakeAmp;
      camera.position.y += (Math.random() - 0.5) * shakeAmp;
    }

    camera.up.set(Math.sin(actionCamRoll), Math.cos(actionCamRoll), 0);
    camera.lookAt(camLookSmooth);
  } else if (cameraMode === 2) {
    camera.up.set(0, 1, 0);
    camera.position.set(playerCar.position.x + fwdX * 0.45, playerCar.position.y + 1.32, playerCar.position.z + fwdZ * 0.45);
    camera.lookAt(playerCar.position.x + fwdX * 26, playerCar.position.y + 1.05, playerCar.position.z + fwdZ * 26);
  } else {
    camera.up.set(0, 1, 0);
    camera.position.set(playerCar.position.x + fwdX * 2.25, playerCar.position.y + 0.72, playerCar.position.z + fwdZ * 2.25);
    camera.lookAt(playerCar.position.x + fwdX * 30, playerCar.position.y + 0.65, playerCar.position.z + fwdZ * 30);
  }
}

// ============================================================================
// 4. MAIN ANIMATION LOOP
// ============================================================================
const clock = new THREE.Clock();
let frameCount = 0;
let fpsAccum = 0;
let currentFps = 60;
let nitroEffectSmooth = 0;

let totalFramesRendered = 0;
let lastRenderTimestamp = 0;
let isTabHidden = document.hidden;
window.__SPEEDSTER_FPS_CAP = 60; // Default 60 FPS cap (cuts GPU & battery drain in half on 120Hz displays!)

document.addEventListener('visibilitychange', () => {
  isTabHidden = document.hidden;
  if (!isTabHidden) {
    clock.getDelta(); // flush paused delta so physics never jumps on tab return
    lastRenderTimestamp = performance.now();
  }
});

function animate(nowMs = performance.now()) {
  requestAnimationFrame(animate);

  // Zero GPU / battery usage when browser tab is hidden or minimized!
  if (isTabHidden) return;

  // Smart FPS Pacing (60 FPS default, 30 FPS Battery Saver, or 0 = uncapped)
  const fpsCap = window.__SPEEDSTER_FPS_CAP ?? 60;
  if (fpsCap > 0) {
    const minFrameMs = (1000 / fpsCap) - 1.5;
    if (nowMs - lastRenderTimestamp < minFrameMs) return;
    lastRenderTimestamp = nowMs;
  }

  totalFramesRendered++;

  const rawDt = Math.min(0.05, clock.getDelta());
  const elapsed = clock.getElapsedTime();

  if (hitStopTimer > 0) hitStopTimer = Math.max(0, hitStopTimer - rawDt);
  // Smooth Knockdown Tactical Slow-Mo Pulse (0.35x enter/hold/exit curve)
  const kdScaledDt = knockdownSystem.update(rawDt);
  const dt = hitStopTimer > 0 ? rawDt * 0.36 : kdScaledDt;

  frameCount++;
  fpsAccum += rawDt;
  if (fpsAccum >= 0.5) {
    currentFps = Math.round(frameCount / fpsAccum);
    frameCount = 0;
    fpsAccum = 0;
  }

  const input = inputController.update(rawDt);
  hud.updateControllerStatus(inputController);

  // Full Bluetooth / USB Controller Menu Navigation & Selection
  gamepadMenuNav.update(gameState, input, inputController.isGamepadConnected);

  if (input.cameraJustPressed && gameState === 'playing') cameraMode = (cameraMode + 1) % 4;
  if (input.gfxJustPressed) hud.toggleGfxPanel();
  if (input.muteJustPressed) {
    audioSynth.init();
    const on = audioSynth.toggleMute();
    audioBtn.textContent = on ? 'SFX ON' : 'SFX OFF';
  }
  if (input.autoJustPressed && gameState === 'playing') {
    autoPilot.toggle();
    syncAutoButton();
    if (hud) hud.spawnActionPopup(autoPilot.enabled ? 'AUTOPILOT ENGAGED' : 'MANUAL CONTROL', 'nitro');
  }
  if (input.resetJustPressed && gameState === 'playing') {
    respawnController.requestManualReset('player', getAllDynamicObstacles());
  }
  if (input.reactType && gameState === 'playing') {
    audioSynth.init();
    racerReactions.triggerPlayerReaction(input.reactType, playerCar, aiRacers, trafficManager.vehicles, audioSynth);
  }
  if (input.startJustPressed && gameState === 'menu') {
    startSession('race');
  }
  if (input.backJustPressed && (gameState === 'playing' || gameState === 'countdown')) {
    gameState = 'menu';
    hud.showTitle();
  }

  if (gameState === 'countdown') {
    countdownTimer -= rawDt;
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

  const canDrive = gameState === 'playing';
  if (canDrive) raceTime += dt;

  if (gameState === 'playing' || gameState === 'countdown') {
    let driveInput = input;
    if (canDrive && autoPilot.enabled) {
      const aiCmd = autoPilot.computeInput(dt, playerCar, track, trackWorld, trafficManager.vehicles, nitroSystem);
      driveInput = { ...input, ...aiCmd };
      if (aiCmd.reactType) {
        racerReactions.triggerPlayerReaction(aiCmd.reactType, playerCar, aiRacers, trafficManager.vehicles, audioSynth);
      }
    }
    playerCar.update(dt, driveInput, canDrive, raceTime);

    // Track World: Tunnels, Stunt Ramps, Destructible Props & Solid Hazards
    const worldEvents = trackWorld.update(dt, playerCar);

    // Tunnel Lighting Darkening + Eye-Adaptation Glare on Exit + Tunnel Slap-Back Reverb!
    tunnelFactor = THREE.MathUtils.lerp(tunnelFactor, worldEvents.inTunnel ? 1 : 0, Math.min(1, rawDt * 5.0));
    hemiLight.intensity = THREE.MathUtils.lerp(0.72, 0.14, tunnelFactor);
    moonLight.intensity = THREE.MathUtils.lerp(1.05, 0.10, tunnelFactor);
    audioSynth.setTunnelFactor(tunnelFactor);

    if (wasInTunnel && !worldEvents.inTunnel) {
      tunnelExitGlare = TUNNEL_EXIT_BLOOM_INTENSITY * 0.55; // Eye-adaptation burst!
    }
    wasInTunnel = worldEvents.inTunnel;
    tunnelExitGlare = Math.max(0, tunnelExitGlare - rawDt * 1.45);

    if (canDrive) {
      // Stunt Ramp Launch (Flat, Barrel-Roll, or Cliff Kicker)
      if (worldEvents.rampLaunch) {
        playerCar.triggerRampLaunch(worldEvents.rampLaunch);
        audioSynth.playBackfirePop(0.8);
      }

      // Ramp / Cliff Landing Nitro Rewards, Bad Landing Wreck & Suspension Bottom-Out SFX!
      if (playerCar.landingEvent) {
        const le = playerCar.landingEvent;
        audioSynth.playLandingThud(le.impactStrength);
        if (inputController.isGamepadConnected) inputController.rumble(140, 0.5, le.impactStrength);
        if (!le.isClean && le.impactStrength > 0.62) {
          respawnController.triggerWreck('player', 'BAD_LANDING');
        } else {
          if (le.isClean && le.airTime > 0.35) {
            const airNitro = THREE.MathUtils.clamp(le.airTime * CLIFF_AIRTIME_NITRO_PER_SEC, 6, 12);
            nitroSystem.award(airNitro, 'airtime', le.airTime > 1.0 ? 'CLIFF JUMP' : 'AIRTIME');
          }
          if (le.didBarrelRoll && le.isClean) {
            nitroSystem.award(BARREL_ROLL_NITRO_REWARD, 'barrel_roll', '360° BARREL ROLL');
          }
        }
      }

      // Destructible Prop Smashes -> Zero-Alloc PoolManager Debris, Crunch SFX, 3% Speed Scrub & Grind Nitro!
      for (const prop of worldEvents.smashedProps) {
        const matKind = prop.propType === 'glass' ? 'GLASS' : (prop.propType === 'crate' || prop.propType === 'fence' ? 'WOOD' : (prop.propType === 'cone' ? 'PLASTIC' : 'METAL'));
        poolManager.spawnPropShatter(prop.position, playerCar.velocity, matKind, 6, playerCar.position.y);
        poolManager.spawnSparkRibbon(prop.position, new THREE.Vector3(0, 1, 0), 0.9);
        audioSynth.playPropSmash(prop.propType);
        playerCar.velocity.multiplyScalar(prop.sizeClass === 'small' ? 0.975 : 0.955);
        camImpactOffset.y += 0.14;
        const reward = prop.sizeClass === 'small' ? NITRO_PROP_SMALL : NITRO_PROP_MEDIUM;
        nitroSystem.award(reward, `prop_${prop.propType}`, prop.propType.toUpperCase(), prop.clusterId);
        if (inputController.isGamepadConnected) inputController.rumble(75, 0.35, 0.30);
      }

      // Sync player damage state heading & apply 6-Zone Mesh Deformation on Solid Hazard / Traffic / Wall hits!
      playerDamageState.heading = playerCar.heading;

      if (worldEvents.solidHit) {
        const sh = worldEvents.solidHit;
        playerCar.position.addScaledVector(sh.normal, sh.overlap + 0.25);
        poolManager.spawnSparkRibbon(sh.position, sh.normal, 1.8);
        audioSynth.playCrashImpact(1.0);
        const engineWrecked = crashPhysics.applyImpactDamage(playerDamageState, sh.position, sh.normal, playerCar.speed * 420);
        const wrecked = engineWrecked || respawnController.reportHardImpact('player', playerCar.speed, sh.normal, true);
        if (!wrecked) {
          playerCar.velocity.multiplyScalar(0.55);
          crashFlash = 0.6;
        }
      }

      // Civilian Traffic: Near-Miss Nitro (+4) & Hard Traffic Wrecks (skipped during GHOST_RECOVERY!)
      const trafficEvents = trafficManager.update(dt, elapsed, playerCar);
      if (trafficEvents.nearMiss) {
        audioSynth.playDopplerPassBy(trafficEvents.nearMiss.relSpeed);
        nitroSystem.award(NITRO_NEAR_MISS, 'near_miss', 'NEAR MISS');
      }
      if (trafficEvents.trafficCrash && respawnController.canCollideWith('player', CollisionLayer.TRAFFIC)) {
        const tc = trafficEvents.trafficCrash;
        poolManager.spawnSparkRibbon(tc.position, tc.normal, 2.0);
        audioSynth.playCrashImpact(1.0);
        const engineWrecked = crashPhysics.applyImpactDamage(playerDamageState, tc.position, tc.normal, playerCar.speed * 480);
        const wrecked = engineWrecked || respawnController.reportHardImpact('player', playerCar.speed, tc.normal, true);
        if (!wrecked) {
          playerCar.triggerWreckPenalty();
          crashFlash = 0.85;
        }
      }

      // Update RespawnController State Machine (Wrecked, Stuck, Wrong-Way, Cliff Fall, Ghost Phase)
      respawnController.update(dt, elapsed, canDrive, input, getAllDynamicObstacles());

      // AI Rivals & Knockdowns
      if (gameMode === 'race') {
        for (const ai of aiRacers) ai.update(dt, canDrive, playerCar.totalProgress);
        resolveCarCollisions();

        if (playerCar.lap > playerCar.maxLaps && !playerCar.finished) {
          playerCar.finished = true;
          gameState = 'finished';
          saveBestTimeForMap(track.id, raceTime);
          hud.showFinish({
            place: computePlayerPosition(),
            totalTime: raceTime,
            bestLap: playerCar.bestLapTime,
            driftScore: playerCar.totalDriftScore,
            topSpeed: playerCar.topSpeedMph
          });
        }
      }

      // Process Wall Crash & Scrape Events -> Sparks + 6-Zone Mesh Crumpling & Scuffing!
      for (const ev of playerCar.crashEvents) {
        poolManager.spawnSparkRibbon(ev.position, ev.normal, ev.intensity * 1.4);
        if (!ev.isScrape) {
          crashPhysics.applyImpactDamage(playerDamageState, ev.position, ev.normal, ev.intensity * 10500);
          audioSynth.playCrashImpact(ev.intensity);
          crashFlash = Math.max(crashFlash, ev.intensity);
          camImpactOffset.addScaledVector(ev.normal, ev.intensity * 1.15);
          if (ev.intensity > 0.52) hitStopTimer = 0.085;
        }
      }

      vfxSystem.emitTireEffects(dt, playerCar);

      // Bluetooth Controller Haptic Feedback
      if (inputController.isGamepadConnected) {
        if (playerCar.justCollided > 0.15) inputController.rumble(160, 0.5, Math.min(1, playerCar.justCollided));
        else if (playerCar.isScraping) inputController.rumble(60, 0.38, 0.18);
        else if (playerCar.isBoosting) inputController.rumble(65, 0.25, 0.35);
        else if (playerCar.isDrifting) inputController.rumble(65, 0.30, 0.14);
      }
    }
  }

  inputController.consumeTriggers();

  audioSynth.update(playerCar, gameState === 'playing' || gameState === 'countdown', input.throttle, rawDt, aiRacers);
  updateCamera(rawDt, elapsed);
  racerReactions.update(rawDt, camera, playerCar, aiRacers, audioSynth);
  vfxSystem.update(dt, camera, playerCar, input.brake > 0.1 || input.handbrake);
  poolManager.update(dt);

  crashFlash = Math.max(0, crashFlash - rawDt * 2.8);
  nitroEffectSmooth = THREE.MathUtils.lerp(
    nitroEffectSmooth,
    playerCar.isPerfectBoosting ? 1.45 : (playerCar.isBoosting ? 1.0 : 0),
    Math.min(1, rawDt * 7)
  );
  const speedNorm = THREE.MathUtils.clamp(playerCar.speedMph / 210, 0, 1);
  postProcessing.setDynamicFeedback(nitroEffectSmooth, crashFlash, elapsed, speedNorm, playerCar.accelIntensity, tunnelExitGlare);
  volumetricLights.update(elapsed);

  if (gameState === 'playing' || gameState === 'countdown') {
    hud.update({
      playerCar,
      nitroSystem,
      aiRacers,
      raceTime,
      position: computePlayerPosition(),
      mode: gameMode,
      fps: currentFps,
      takedownCount: knockdownSystem.takedownCount,
      engineGlitch: playerDamageState.hudGlitchIntensity
    });
  }

  // Update planar reflections at half-rate on desktop (30Hz) & quarter-rate on phones (15Hz):
  // Wet normal-rippled asphalt looks 100% identical while cutting double-scene GPU wattage by 50-75%!
  const reflInterval = isMobileDevice ? 4 : 2;
  if (totalFramesRendered % reflInterval === 0) {
    reflectionRoad.update(renderer, scene, camera);
  }
  postProcessing.render();
}

function handleViewportResize() {
  const { phone, width: w, height: h } = syncPhoneLayoutClasses();
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, phone ? 1.0 : 1.5));
  postProcessing.resize(w, h);
}

window.addEventListener('resize', handleViewportResize);
window.addEventListener('orientationchange', () => setTimeout(handleViewportResize, 120));
if (window.visualViewport) window.visualViewport.addEventListener('resize', handleViewportResize);

animate();
