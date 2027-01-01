import { COLOR_GRADE_PRESETS } from './postProcessing.js';

export function formatRaceTime(seconds) {
  if (!isFinite(seconds) || seconds < 0) return '00:00.00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const ms = Math.floor((seconds - Math.floor(seconds)) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(2, '0')}`;
}

export class GameHUD {
  constructor(track, { postProcessing, reflectionRoad, volumetricLights, playerCar, totalInstances }) {
    this.track = track;
    this.postProcessing = postProcessing;
    this.reflectionRoad = reflectionRoad;
    this.volumetricLights = volumetricLights;
    this.playerCar = playerCar;

    // Elements
    this.hudEl = document.getElementById('hud');
    this.titleEl = document.getElementById('title-screen');
    this.finishEl = document.getElementById('finish-screen');
    this.countdownEl = document.getElementById('countdown-overlay');
    this.countdownText = document.getElementById('countdown-text');

    this.posEl = document.getElementById('hud-pos');
    this.lapEl = document.getElementById('hud-lap');
    this.timeEl = document.getElementById('hud-time');
    this.speedEl = document.getElementById('hud-speed');
    this.gearEl = document.getElementById('hud-gear');
    this.tachArc = document.getElementById('tach-arc');
    this.nosFill = document.getElementById('hud-nos-fill');
    this.nosPct = document.getElementById('hud-nos-pct');
    this.fpsEl = document.getElementById('hud-fps');

    // Drift elements
    this.driftBanner = document.getElementById('drift-banner');
    this.driftLive = document.getElementById('hud-drift-live');
    this.driftMult = document.getElementById('hud-drift-mult');
    this.driftTotal = document.getElementById('hud-drift-total');

    // Controller UI
    this.titlePadBanner = document.getElementById('title-controller-status');
    this.titlePadText = document.getElementById('title-controller-text');
    this.hudPadBadge = document.getElementById('hud-controller-badge');
    this.hudPadName = document.getElementById('hud-controller-name');
    this.telWrap = document.getElementById('controller-telemetry');
    this.telSteer = document.getElementById('tel-steer');
    this.telThrottle = document.getElementById('tel-throttle');
    this.telBrake = document.getElementById('tel-brake');

    // Minimap
    this.minimapCanvas = document.getElementById('minimap-canvas');
    this.minimapCtx = this.minimapCanvas.getContext('2d');

    // Graphics Lab Controls
    this.gfxPanel = document.getElementById('gfx-panel');
    this.bindGraphicsLab(totalInstances);
  }

  bindGraphicsLab(totalInstances) {
    const presetSel = document.getElementById('gfx-grade-preset');
    const bloomSlider = document.getElementById('gfx-bloom');
    const reflSlider = document.getElementById('gfx-refl');
    const volSlider = document.getElementById('gfx-vol');
    const expSlider = document.getElementById('gfx-exp');
    const satSlider = document.getElementById('gfx-sat');

    const valBloom = document.getElementById('val-bloom');
    const valRefl = document.getElementById('val-refl');
    const valVol = document.getElementById('val-vol');
    const valExp = document.getElementById('val-exp');
    const valSat = document.getElementById('val-sat');
    const statsEl = document.getElementById('gfx-stats');

    statsEl.textContent = `Instanced Meshes: ${totalInstances.toLocaleString()} | Planar RT: 512² HalfFloat`;

    presetSel.addEventListener('change', (e) => {
      const key = e.target.value;
      this.postProcessing.applyPreset(key);
      const p = COLOR_GRADE_PRESETS[key];
      if (p) {
        expSlider.value = p.exposure;
        satSlider.value = p.saturation;
        valExp.textContent = p.exposure.toFixed(2);
        valSat.textContent = p.saturation.toFixed(2);
      }
    });

    bloomSlider.addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      valBloom.textContent = v.toFixed(2);
      this.postProcessing.setBloomStrength(v);
    });

    reflSlider.addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      valRefl.textContent = v.toFixed(2);
      this.reflectionRoad.setStrength(v);
    });

    volSlider.addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      valVol.textContent = v.toFixed(2);
      this.volumetricLights.setIntensity(v);
    });

    expSlider.addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      valExp.textContent = v.toFixed(2);
      this.postProcessing.setExposure(v);
    });

    satSlider.addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      valSat.textContent = v.toFixed(2);
      this.postProcessing.setSaturation(v);
    });

    const steerSlider = document.getElementById('gfx-steer');
    const valSteer = document.getElementById('val-steer');
    const driftModeSel = document.getElementById('gfx-drift-mode');

    if (steerSlider && this.playerCar) {
      steerSlider.addEventListener('input', (e) => {
        const v = parseFloat(e.target.value);
        valSteer.textContent = v.toFixed(2);
        this.playerCar.steeringSensitivity = v;
      });
    }
    if (driftModeSel && this.playerCar) {
      driftModeSel.addEventListener('change', (e) => {
        this.playerCar.brakeToDrift = (e.target.value === 'b2d');
      });
    }

    document.getElementById('btn-toggle-gfx').addEventListener('click', () => this.toggleGfxPanel());
    document.getElementById('btn-close-gfx').addEventListener('click', () => this.gfxPanel.classList.add('hidden'));
  }

  toggleGfxPanel() {
    this.gfxPanel.classList.toggle('hidden');
  }

  showTitle() {
    this.titleEl.classList.remove('hidden');
    this.hudEl.classList.add('hidden');
    this.finishEl.classList.add('hidden');
    this.countdownEl.classList.add('hidden');
  }

  showHUD() {
    this.titleEl.classList.add('hidden');
    this.finishEl.classList.add('hidden');
    this.hudEl.classList.remove('hidden');
  }

  setCountdown(text) {
    if (!text) {
      this.countdownEl.classList.add('hidden');
      return;
    }
    this.countdownEl.classList.remove('hidden');
    this.countdownText.textContent = text;
  }

  showFinish({ place, totalTime, bestLap, driftScore, topSpeed }) {
    const suffix = place === 1 ? 'ST' : place === 2 ? 'ND' : place === 3 ? 'RD' : 'TH';
    document.getElementById('finish-place').textContent = `${place}${suffix} PLACE`;
    document.getElementById('finish-time').textContent = formatRaceTime(totalTime);
    document.getElementById('finish-best-lap').textContent = isFinite(bestLap) ? formatRaceTime(bestLap) : '--:--.--';
    document.getElementById('finish-drift').textContent = driftScore.toLocaleString();
    document.getElementById('finish-top-speed').textContent = `${Math.round(topSpeed)} MPH`;
    this.finishEl.classList.remove('hidden');
  }

  updateControllerStatus(inputCtrl) {
    if (inputCtrl.isGamepadConnected) {
      this.titlePadBanner.classList.add('connected');
      this.titlePadText.textContent = `Bluetooth Controller Active: ${inputCtrl.gamepadName}`;
      this.hudPadBadge.classList.add('connected');
      this.hudPadName.textContent = inputCtrl.gamepadName;
      this.telWrap.classList.remove('hidden');

      const s = inputCtrl.state;
      // Steering bar centered at 50%
      if (s.steer >= 0) {
        this.telSteer.style.left = '50%';
        this.telSteer.style.width = `${Math.min(50, s.steer * 50)}%`;
      } else {
        const w = Math.min(50, -s.steer * 50);
        this.telSteer.style.left = `${50 - w}%`;
        this.telSteer.style.width = `${w}%`;
      }
      this.telThrottle.style.width = `${Math.round(s.throttle * 100)}%`;
      this.telBrake.style.width = `${Math.round(s.brake * 100)}%`;
    } else {
      this.titlePadBanner.classList.remove('connected');
      this.titlePadText.textContent = 'Bluetooth Controller: Press any button on your controller to pair & activate';
      this.hudPadBadge.classList.remove('connected');
      this.hudPadName.textContent = 'KEYBOARD';
      this.telWrap.classList.add('hidden');
    }
  }

  update({ playerCar, aiRacers, raceTime, position, mode, fps }) {
    this.speedEl.textContent = Math.round(playerCar.speedMph);
    this.gearEl.textContent = playerCar.gear;

    // Tachometer arc (max 433 stroke length out of 578 circumference)
    const rpmRatio = Math.max(0, Math.min(1, (playerCar.rpm - 800) / 7700));
    this.tachArc.setAttribute('stroke-dasharray', `${(rpmRatio * 433).toFixed(1)} 578`);

    // NOS bar
    const nosPct = Math.round(playerCar.nitro);
    this.nosFill.style.width = `${nosPct}%`;
    this.nosPct.textContent = `${nosPct}%`;

    // Position / Lap / Time
    if (mode === 'race') {
      this.posEl.innerHTML = `${position}<small>/${aiRacers.length + 1}</small>`;
      this.lapEl.innerHTML = `${Math.min(playerCar.lap, playerCar.maxLaps)}<small>/${playerCar.maxLaps}</small>`;
    } else {
      this.posEl.innerHTML = `FREE<small></small>`;
      this.lapEl.innerHTML = `${playerCar.lap}<small>&infin;</small>`;
    }
    this.timeEl.textContent = formatRaceTime(raceTime);

    // Drift HUD
    if (playerCar.currentDriftScore > 15) {
      this.driftBanner.classList.remove('hidden');
      this.driftLive.textContent = `+${Math.round(playerCar.currentDriftScore)}`;
      this.driftMult.textContent = `x${playerCar.driftMultiplier.toFixed(1)}`;
    } else {
      this.driftBanner.classList.add('hidden');
    }
    this.driftTotal.textContent = playerCar.totalDriftScore.toLocaleString();

    if (fps) this.fpsEl.textContent = `${fps} FPS`;

    this.drawMinimap(playerCar, aiRacers);
  }

  drawMinimap(playerCar, aiRacers) {
    const ctx = this.minimapCtx;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const b = this.track.bounds;
    const spanX = b.maxX - b.minX;
    const spanZ = b.maxZ - b.minZ;
    const scale = (w - 30) / Math.max(spanX, spanZ);
    const offsetX = (w - spanX * scale) * 0.5;
    const offsetY = (h - spanZ * scale) * 0.5;

    const toMap = (x, z) => [
      offsetX + (x - b.minX) * scale,
      offsetY + (z - b.minZ) * scale
    ];

    // Track straightaway glow
    ctx.beginPath();
    for (let i = 0; i < this.track.samples.length; i += 3) {
      const p = this.track.samples[i].point;
      const [mx, my] = toMap(p.x, p.z);
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    }
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.28)';
    ctx.lineWidth = 8;
    ctx.stroke();

    ctx.strokeStyle = '#6ad8ff';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Start/Finish marker
    const [sx, sy] = toMap(this.track.samples[0].point.x, this.track.samples[0].point.z);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(sx - 4, sy - 2, 8, 4);

    // AI Racers
    const aiColors = ['#ff1e8a', '#ffb800', '#38ff9c'];
    aiRacers.forEach((ai, i) => {
      const [ax, ay] = toMap(ai.position.x, ai.position.z);
      ctx.beginPath();
      ctx.arc(ax, ay, 3.8, 0, Math.PI * 2);
      ctx.fillStyle = aiColors[i % aiColors.length];
      ctx.fill();
    });

    // Player Car Arrow
    const [px, py] = toMap(playerCar.position.x, playerCar.position.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-playerCar.heading + Math.PI);
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fillStyle = '#00f0ff';
    ctx.shadowColor = '#00f0ff';
    ctx.shadowBlur = 8;
    ctx.fill();
    ctx.restore();
  }
}
