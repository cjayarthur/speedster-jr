import { COLOR_GRADE_PRESETS } from './postProcessing.js';
import { MAP_DEFINITIONS, getBestTimeForMap, RaceTrack } from './maps.js';

export function formatRaceTime(seconds) {
  if (!isFinite(seconds) || seconds < 0) return '00:00.00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const ms = Math.floor((seconds - Math.floor(seconds)) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(2, '0')}`;
}

export class GameHUD {
  constructor(track, { postProcessing, reflectionRoad, volumetricLights, playerCar, totalInstances, onSelectMap }) {
    this.track = track;
    this.postProcessing = postProcessing;
    this.reflectionRoad = reflectionRoad;
    this.volumetricLights = volumetricLights;
    this.playerCar = playerCar;
    this.onSelectMap = onSelectMap;
    this.selectedMapId = track.id;

    // Overlays
    this.hudEl = document.getElementById('hud');
    this.titleEl = document.getElementById('title-screen');
    this.finishEl = document.getElementById('finish-screen');
    this.countdownEl = document.getElementById('countdown-overlay');
    this.countdownText = document.getElementById('countdown-text');

    // Race HUD
    this.posEl = document.getElementById('hud-pos');
    this.lapEl = document.getElementById('hud-lap');
    this.kdEl = document.getElementById('hud-kd');
    this.timeEl = document.getElementById('hud-time');
    this.speedEl = document.getElementById('hud-speed');
    this.gearEl = document.getElementById('hud-gear');
    this.tachArc = document.getElementById('tach-arc');
    this.fpsEl = document.getElementById('hud-fps');

    // 3-Segment Manual Nitro HUD + Floating Popups
    this.nosContainer = document.getElementById('nos-container');
    this.nosFill = document.getElementById('hud-nos-fill');
    this.nosPct = document.getElementById('hud-nos-pct');
    this.nosPerfectZone = document.getElementById('hud-nos-perfect-zone');
    this.nosHint = document.getElementById('hud-nos-hint');
    this.comboBadge = document.getElementById('hud-combo-badge');
    this.popupsEl = document.getElementById('action-popups');
    this.wrongWayEl = document.getElementById('wrong-way-banner');
    this.wreckBannerEl = document.getElementById('wreck-banner');
    this.touchNosBtn = document.getElementById('touch-nos');

    // Drift HUD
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

    // Graphics & Handling Lab
    this.gfxPanel = document.getElementById('gfx-panel');
    this.statsEl = document.getElementById('gfx-stats');
    this.bindGraphicsLab(totalInstances);
    this.buildMapSelector();
  }

  setActiveTrack(track, { reflectionRoad, volumetricLights, totalInstances }) {
    this.track = track;
    this.selectedMapId = track.id;
    this.reflectionRoad = reflectionRoad;
    this.volumetricLights = volumetricLights;
    if (this.statsEl) {
      this.statsEl.textContent = `Instanced Meshes: ${totalInstances.toLocaleString()} | Map: ${track.name}`;
    }
    this.refreshMapCards();
  }

  buildMapSelector() {
    const grid = document.getElementById('map-selector-grid');
    if (!grid) return;
    grid.innerHTML = '';

    for (const mDef of MAP_DEFINITIONS) {
      const card = document.createElement('div');
      card.className = `map-card${mDef.id === this.selectedMapId ? ' selected' : ''}`;
      card.dataset.mapId = mDef.id;

      const preview = document.createElement('canvas');
      preview.className = 'map-preview-canvas';
      preview.width = 160;
      preview.height = 68;
      this.drawSilhouette(preview, mDef);

      const best = getBestTimeForMap(mDef.id);
      const bestLabel = best ? formatRaceTime(best) : '--:--.--';

      card.innerHTML = `
        <div class="map-card-tag">${mDef.tag}</div>
        <div class="map-card-name">${mDef.name}</div>
        <div class="map-card-meta"><span>${mDef.lengthLabel}</span><span class="map-best">${bestLabel}</span></div>
      `;
      card.prepend(preview);

      card.addEventListener('click', () => {
        if (this.onSelectMap) this.onSelectMap(mDef.id);
      });
      grid.appendChild(card);
    }
  }

  refreshMapCards() {
    const cards = document.querySelectorAll('.map-card');
    cards.forEach((c) => {
      const id = c.dataset.mapId;
      c.classList.toggle('selected', id === this.selectedMapId);
      const bestEl = c.querySelector('.map-best');
      if (bestEl) {
        const best = getBestTimeForMap(id);
        bestEl.textContent = best ? formatRaceTime(best) : '--:--.--';
      }
    });
  }

  drawSilhouette(canvas, mapDef) {
    const ctx = canvas.getContext('2d');
    const tempTrack = new RaceTrack(mapDef);
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const b = tempTrack.bounds;
    const spanX = Math.max(10, b.maxX - b.minX);
    const spanZ = Math.max(10, b.maxZ - b.minZ);
    const scale = Math.min((w - 22) / spanX, (h - 16) / spanZ);
    const offX = (w - spanX * scale) * 0.5;
    const offY = (h - spanZ * scale) * 0.5;

    ctx.beginPath();
    for (let i = 0; i < tempTrack.samples.length; i += 6) {
      const p = tempTrack.samples[i].point;
      const mx = offX + (p.x - b.minX) * scale;
      const my = offY + (p.z - b.minZ) * scale;
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    }
    if (mapDef.closed) ctx.closePath();
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.35)';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.strokeStyle = '#00f0ff';
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }

  setWrongWayWarning(active) {
    if (this.wrongWayEl) this.wrongWayEl.classList.toggle('hidden', !active);
  }

  setWreckBanner(active, text = 'WRECKED') {
    if (!this.wreckBannerEl) return;
    this.wreckBannerEl.textContent = text;
    this.wreckBannerEl.classList.toggle('hidden', !active);
  }

  spawnActionPopup(text, kind = 'nitro') {
    if (!this.popupsEl) return;
    const el = document.createElement('div');
    el.className = `action-popup ${kind}`;
    el.textContent = text;
    this.popupsEl.appendChild(el);
    // Cap simultaneous popups so HUD stays crisp
    while (this.popupsEl.children.length > 3) {
      this.popupsEl.removeChild(this.popupsEl.firstChild);
    }
    setTimeout(() => el.remove(), 1180);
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

    this.statsEl.textContent = `Instanced Meshes: ${totalInstances.toLocaleString()} | Map: ${this.track.name}`;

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
      if (this.reflectionRoad) this.reflectionRoad.setStrength(v);
    });

    volSlider.addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      valVol.textContent = v.toFixed(2);
      if (this.volumetricLights) this.volumetricLights.setIntensity(v);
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

    const fpsModeSel = document.getElementById('gfx-fps-mode');
    if (fpsModeSel) {
      fpsModeSel.addEventListener('change', (e) => {
        window.__SPEEDSTER_FPS_CAP = parseInt(e.target.value, 10) || 0;
      });
    }

    document.getElementById('btn-toggle-gfx').addEventListener('click', () => this.toggleGfxPanel());
    document.getElementById('btn-close-gfx').addEventListener('click', () => this.gfxPanel.classList.add('hidden'));
  }

  toggleGfxPanel() {
    this.gfxPanel.classList.toggle('hidden');
  }

  showTitle() {
    this.refreshMapCards();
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
      this.hudPadName.textContent = inputCtrl.isTouchDevice ? 'TOUCH CONTROLS' : 'KEYBOARD';
      this.telWrap.classList.add('hidden');
    }
  }

  update({ playerCar, nitroSystem, aiRacers, raceTime, position, mode, fps, takedownCount = 0, engineGlitch = 0 }) {
    this.speedEl.textContent = Math.round(playerCar.speedMph);
    this.speedEl.classList.toggle('speed-glitch', engineGlitch > 0.5);
    if (this.kdEl) this.kdEl.textContent = String(takedownCount);
    this.gearEl.textContent = playerCar.gear;

    const rpmRatio = Math.max(0, Math.min(1, (playerCar.rpm - 800) / 6000));
    this.tachArc.setAttribute('stroke-dasharray', `${(rpmRatio * 433).toFixed(1)} 578`);

    // 3-Segment Strictly Manual-Tap Nitro Bar + Perfect Zone Highlight
    const nosPct = Math.round(nitroSystem.fuel);
    this.nosFill.style.width = `${nosPct}%`;
    this.nosPct.textContent = `${nosPct}%`;

    this.nosContainer.classList.toggle('ready', nitroSystem.canActivate() && !nitroSystem.isBurning());
    this.nosContainer.classList.toggle('perfect-window', nitroSystem.isInPerfectZone());
    if (this.touchNosBtn) {
      this.touchNosBtn.classList.toggle('ready', nitroSystem.canActivate() && !nitroSystem.isBurning());
      this.touchNosBtn.classList.toggle('perfect-window', nitroSystem.isInPerfectZone());
    }

    if (nitroSystem.state === 'active' && !nitroSystem.perfectUsed) {
      this.nosPerfectZone.classList.remove('hidden');
      this.nosPerfectZone.style.left = `${nitroSystem.perfectZoneMin}%`;
      this.nosPerfectZone.style.width = `${Math.max(4, nitroSystem.perfectZoneMax - nitroSystem.perfectZoneMin)}%`;
      this.nosHint.textContent = nitroSystem.isInPerfectZone() ? 'TAP NOW: PERFECT NITRO!' : 'TAP AGAIN IN GOLD ZONE';
    } else if (nitroSystem.state === 'perfect') {
      this.nosPerfectZone.classList.add('hidden');
      this.nosHint.textContent = 'PERFECT NITRO OVERDRIVE!';
    } else if (nitroSystem.canActivate()) {
      this.nosPerfectZone.classList.add('hidden');
      this.nosHint.textContent = 'TAP SHIFT / N2O TO IGNITE';
    } else {
      this.nosPerfectZone.classList.add('hidden');
      this.nosHint.textContent = 'SMASH PROPS / DRIFT / NEAR MISS';
    }

    if (nitroSystem.comboMult > 1.01) {
      this.comboBadge.classList.remove('hidden');
      this.comboBadge.textContent = `x${nitroSystem.comboMult.toFixed(1)}`;
    } else {
      this.comboBadge.classList.add('hidden');
    }

    // Drain & render floating action popups
    for (const pop of nitroSystem.consumePopups()) {
      this.spawnActionPopup(pop.text, pop.kind);
    }

    if (mode === 'race') {
      this.posEl.innerHTML = `${position}<small>/${aiRacers.length + 1}</small>`;
      this.lapEl.innerHTML = `${Math.min(playerCar.lap, playerCar.maxLaps)}<small>/${playerCar.maxLaps}</small>`;
    } else {
      this.posEl.innerHTML = `FREE<small></small>`;
      this.lapEl.innerHTML = `${playerCar.lap}<small>&infin;</small>`;
    }
    this.timeEl.textContent = formatRaceTime(raceTime);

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
    const spanX = Math.max(10, b.maxX - b.minX);
    const spanZ = Math.max(10, b.maxZ - b.minZ);
    const scale = (w - 30) / Math.max(spanX, spanZ);
    const offsetX = (w - spanX * scale) * 0.5;
    const offsetY = (h - spanZ * scale) * 0.5;

    const toMap = (x, z) => [offsetX + (x - b.minX) * scale, offsetY + (z - b.minZ) * scale];

    ctx.beginPath();
    for (let i = 0; i < this.track.samples.length; i += 3) {
      const p = this.track.samples[i].point;
      const [mx, my] = toMap(p.x, p.z);
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    }
    if (this.track.closed) ctx.closePath();
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.28)';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = '#6ad8ff';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    const aiColors = ['#ff1e8a', '#ffb800', '#38ff9c', '#ff7722', '#66ccff', '#c266ff'];
    aiRacers.forEach((ai, i) => {
      if (!ai.visual.root.visible) return;
      const [ax, ay] = toMap(ai.position.x, ai.position.z);
      ctx.beginPath();
      ctx.arc(ax, ay, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = aiColors[i % aiColors.length];
      ctx.fill();
    });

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
