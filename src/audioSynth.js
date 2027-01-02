import {
  MASTER_AUDIO_GAIN,
  ENGINE_CORE_GAIN,
  SUPERCHARGER_GAIN,
  EXHAUST_POP_GAIN,
  SHIFT_THUD_GAIN,
  TIRE_SCRUB_GAIN,
  WIND_WHOOSH_GAIN,
  OPEN_REVERB_WET_MIX,
  TUNNEL_REVERB_WET_MIX
} from './config.js';

/**
 * Multi-Layered Realistic 6.2L Supercharged HEMI V8 Audio Engine (Web Audio API):
 * 1. Choppy Cammed V8 Idle Rumble -> Aggressive Snarling V8 Roar (on-throttle vs off-throttle)
 * 2. Unfiltered Belt-Driven Hellcat Supercharger Whine + Intake Bypass-Valve Whoosh on lift-off
 * 3. Transmission Gearshift Thud, Overrun Exhaust Crackles/Pops & NOS Ignition Sub-Thump
 * 4. Asphalt Rolling -> Rubber Scrub -> Drift/Wheelspin Screech + >80 MPH Aerodynamic Wind Whoosh
 * 5. Dynamic Urban Canyon Slap-Back Reverb & Passing Rival S-Curve Doppler Shifts
 */
export class RacingAudioSynth {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.initialized = false;

    this.masterGain = null;
    this.dryBus = null;
    this.reverbSend = null;

    // 6.2L HEMI V8 Core
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineSub = null;
    this.idleLopeOsc = null;
    this.idleLopeGain = null;
    this.engineFilter = null;
    this.engineGain = null;

    // Belt-Driven Supercharger Whine (dual harmonic)
    this.scOsc1 = null;
    this.scOsc2 = null;
    this.scGain = null;

    // Tire, Road, Wind, NOS & Scrape Layers
    this.rollGain = null;
    this.scrubGain = null;
    this.screechGain = null;
    this.windFilter = null;
    this.windGain = null;
    this.nosGain = null;
    this.scrapeGain = null;
    this.noiseBuffer = null;

    // Dynamic Tracking
    this.boostPressure = 0;
    this.prevThrottle = 0;
    this.prevBoost = false;
    this.crackleTimer = 0;
    this.nextCrackleDelay = 0;

    this.lastCrashSfx = 0;
    this.lastBypassSfx = 0;
    this.lastBackfireSfx = 0;
    this.lastDopplerSfx = 0;
  }

  makeDistortionCurve(amount = 32) {
    const samples = 256;
    const curve = new Float32Array(samples);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  init() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.enabled ? MASTER_AUDIO_GAIN : 0;
    this.masterGain.connect(this.ctx.destination);

    this.dryBus = this.ctx.createGain();
    this.dryBus.gain.value = 1.0;
    this.dryBus.connect(this.masterGain);

    // =========================================================================
    // SPATIAL ACOUSTICS: Urban Canyon Metallic Slap-Back Reverb Loop
    // =========================================================================
    this.reverbSend = this.ctx.createGain();
    this.reverbSend.gain.value = OPEN_REVERB_WET_MIX;

    const delayL = this.ctx.createDelay(0.5);
    delayL.delayTime.value = 0.068; // tight urban canyon slap-back
    const delayR = this.ctx.createDelay(0.5);
    delayR.delayTime.value = 0.115;

    const fbGain = this.ctx.createGain();
    fbGain.gain.value = 0.34;
    const revFilter = this.ctx.createBiquadFilter();
    revFilter.type = 'bandpass';
    revFilter.frequency.value = 980;
    revFilter.Q.value = 0.85;

    this.reverbSend.connect(delayL);
    delayL.connect(revFilter);
    revFilter.connect(delayR);
    delayR.connect(fbGain);
    fbGain.connect(delayL);
    revFilter.connect(this.masterGain);

    // =========================================================================
    // 1. 6.2L HEMI V8 CORE + CAMMED CHOPPY IDLE LOPE
    // =========================================================================
    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc1.frequency.value = 42;

    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'sawtooth';
    this.engineOsc2.frequency.value = 63; // 1.5x cross-plane V8 growl harmonic

    this.engineSub = this.ctx.createOscillator();
    this.engineSub.type = 'triangle';
    this.engineSub.frequency.value = 22;

    // Choppy low-RPM muscle-car cam lope LFO (~7.5 Hz pulse at idle, fades out above 2000 RPM)
    this.idleLopeOsc = this.ctx.createOscillator();
    this.idleLopeOsc.type = 'sine';
    this.idleLopeOsc.frequency.value = 7.8;
    this.idleLopeGain = this.ctx.createGain();
    this.idleLopeGain.gain.value = 0.08;

    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this.makeDistortionCurve(30);
    shaper.oversample = '2x';

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 260;
    this.engineFilter.Q.value = 3.0;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;

    this.idleLopeOsc.connect(this.idleLopeGain);
    this.idleLopeGain.connect(this.engineGain.gain);

    this.engineOsc1.connect(shaper);
    this.engineOsc2.connect(shaper);
    this.engineSub.connect(this.engineFilter);
    shaper.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.dryBus);
    this.engineGain.connect(this.reverbSend);

    this.engineOsc1.start();
    this.engineOsc2.start();
    this.engineSub.start();
    this.idleLopeOsc.start();

    // =========================================================================
    // 2. SIGNATURE HELLCAT BELT-DRIVEN SUPERCHARGER WHINE (Dual Harmonic)
    // =========================================================================
    this.scOsc1 = this.ctx.createOscillator();
    this.scOsc1.type = 'sine';
    this.scOsc1.frequency.value = 1450;

    this.scOsc2 = this.ctx.createOscillator();
    this.scOsc2.type = 'triangle';
    this.scOsc2.frequency.value = 2900; // crisp upper whine overtone

    const scHarmonicGain = this.ctx.createGain();
    scHarmonicGain.gain.value = 0.28;

    this.scGain = this.ctx.createGain();
    this.scGain.gain.value = 0.0;

    this.scOsc1.connect(this.scGain);
    this.scOsc2.connect(scHarmonicGain);
    scHarmonicGain.connect(this.scGain);
    this.scGain.connect(this.dryBus);
    this.scGain.connect(this.reverbSend);

    this.scOsc1.start();
    this.scOsc2.start();

    // =========================================================================
    // 3. TIRE, ROAD, AERODYNAMIC WIND, NOS & SCRAPE NOISE LAYERS
    // =========================================================================
    const bufferSize = this.ctx.sampleRate * 2;
    this.noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

    // Low Asphalt Rolling + Wet Spray Hiss
    const rollSrc = this.ctx.createBufferSource();
    rollSrc.buffer = this.noiseBuffer;
    rollSrc.loop = true;
    const rollFilter = this.ctx.createBiquadFilter();
    rollFilter.type = 'bandpass';
    rollFilter.frequency.value = 420;
    rollFilter.Q.value = 0.7;
    this.rollGain = this.ctx.createGain();
    this.rollGain.gain.value = 0;
    rollSrc.connect(rollFilter);
    rollFilter.connect(this.rollGain);
    this.rollGain.connect(this.dryBus);
    rollSrc.start();

    // High-Friction Rubber Scrub (near grip limit)
    const scrubSrc = this.ctx.createBufferSource();
    scrubSrc.buffer = this.noiseBuffer;
    scrubSrc.loop = true;
    const scrubFilter = this.ctx.createBiquadFilter();
    scrubFilter.type = 'bandpass';
    scrubFilter.frequency.value = 920;
    scrubFilter.Q.value = 3.2;
    this.scrubGain = this.ctx.createGain();
    this.scrubGain.gain.value = 0;
    scrubSrc.connect(scrubFilter);
    scrubFilter.connect(this.scrubGain);
    this.scrubGain.connect(this.dryBus);
    scrubSrc.start();

    // Aggressive Drift / Wheelspin Screech
    const screechSrc = this.ctx.createBufferSource();
    screechSrc.buffer = this.noiseBuffer;
    screechSrc.loop = true;
    const screechFilter = this.ctx.createBiquadFilter();
    screechFilter.type = 'bandpass';
    screechFilter.frequency.value = 1580;
    screechFilter.Q.value = 8.2;
    this.screechGain = this.ctx.createGain();
    this.screechGain.gain.value = 0;
    screechSrc.connect(screechFilter);
    screechFilter.connect(this.screechGain);
    this.screechGain.connect(this.dryBus);
    this.screechGain.connect(this.reverbSend);
    screechSrc.start();

    // Speed-Scaled Aerodynamic Wind Whoosh (grows past 80 MPH!)
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = this.noiseBuffer;
    windSrc.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 520;
    this.windFilter.Q.value = 0.9;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.dryBus);
    windSrc.start();

    // NOS Pressurized Jet Rush
    const nosSrc = this.ctx.createBufferSource();
    nosSrc.buffer = this.noiseBuffer;
    nosSrc.loop = true;
    const nosFilter = this.ctx.createBiquadFilter();
    nosFilter.type = 'bandpass';
    nosFilter.frequency.value = 740;
    nosFilter.Q.value = 1.5;
    this.nosGain = this.ctx.createGain();
    this.nosGain.gain.value = 0;
    nosSrc.connect(nosFilter);
    nosFilter.connect(this.nosGain);
    this.nosGain.connect(this.dryBus);
    nosSrc.start();

    // Metallic Wall Scrape
    const scrapeSrc = this.ctx.createBufferSource();
    scrapeSrc.buffer = this.noiseBuffer;
    scrapeSrc.loop = true;
    const scrapeFilter = this.ctx.createBiquadFilter();
    scrapeFilter.type = 'bandpass';
    scrapeFilter.frequency.value = 2750;
    scrapeFilter.Q.value = 3.2;
    this.scrapeGain = this.ctx.createGain();
    this.scrapeGain.gain.value = 0;
    scrapeSrc.connect(scrapeFilter);
    scrapeFilter.connect(this.scrapeGain);
    this.scrapeGain.connect(this.dryBus);
    scrapeSrc.start();

    this.initialized = true;
  }

  toggleMute() {
    this.enabled = !this.enabled;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.enabled ? MASTER_AUDIO_GAIN : 0, this.ctx.currentTime, 0.04);
    }
    return this.enabled;
  }

  /**
   * Crisp Intake / Supercharger Bypass-Valve Whoosh on throttle lift-off or gear shifts.
   */
  playBypassValveWhoosh(boostAmt = 0.8) {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const nowMs = performance.now();
    if (nowMs - this.lastBypassSfx < 280) return;
    this.lastBypassSfx = nowMs;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(3800, now);
    bp.frequency.exponentialRampToValueAtTime(1400, now + 0.19);
    bp.Q.value = 3.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24 * boostAmt, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.dryBus);
    g.connect(this.reverbSend);
    src.start(now);
    src.stop(now + 0.24);
  }

  /**
   * Punchy 8-Speed Transmission Mechanical Gearshift Thud.
   */
  playGearshiftThud() {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(105, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.09);
    g.gain.setValueAtTime(SHIFT_THUD_GAIN, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(this.dryBus);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  /**
   * Smooth S-Curve Pitch/Volume Doppler Pass-By Whoosh for passing AI rivals!
   */
  playDopplerPassBy(relSpeedMs = 35) {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const nowMs = performance.now();
    if (nowMs - this.lastDopplerSfx < 950) return;
    this.lastDopplerSfx = nowMs;

    const now = this.ctx.currentTime;
    const dur = 0.55;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    const startFreq = 480 + Math.min(600, relSpeedMs * 10);
    bp.frequency.setValueAtTime(startFreq, now);
    bp.frequency.exponentialRampToValueAtTime(startFreq * 0.42, now + dur);
    bp.Q.value = 1.8;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + dur * 0.42);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.dryBus);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  playNosIgnition() {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.30);
    g.gain.setValueAtTime(0.46, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(g);
    g.connect(this.dryBus);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  playBackfirePop(strength = 1.0) {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const nowMs = performance.now();
    if (nowMs - this.lastBackfireSfx < 65) return;
    this.lastBackfireSfx = nowMs;

    const now = this.ctx.currentTime;
    const pop = this.ctx.createBufferSource();
    pop.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 340 + Math.random() * 440;
    bp.Q.value = 1.1;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(EXHAUST_POP_GAIN * strength, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08 + Math.random() * 0.04);
    pop.connect(bp);
    bp.connect(g);
    g.connect(this.dryBus);
    g.connect(this.reverbSend);
    pop.start(now);
    pop.stop(now + 0.14);
  }

  /**
   * Smoothly ramps tight metallic slap-back reverb inside tunnels vs open highway acoustics.
   */
  setTunnelFactor(factor) {
    if (!this.initialized || !this.ctx || !this.reverbSend) return;
    const wet = OPEN_REVERB_WET_MIX + (TUNNEL_REVERB_WET_MIX - OPEN_REVERB_WET_MIX) * factor;
    this.reverbSend.gain.setTargetAtTime(wet, this.ctx.currentTime, 0.12);
  }

  /**
   * Distinct Wood / Glass / Metal Prop Smash SFX!
   */
  playPropSmash(propType = 'cone') {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    if (propType === 'glass') {
      filter.type = 'highpass';
      filter.frequency.value = 3200;
    } else if (propType === 'crate' || propType === 'fence') {
      filter.type = 'bandpass';
      filter.frequency.value = 620;
      filter.Q.value = 1.4;
    } else {
      filter.type = 'bandpass';
      filter.frequency.value = 1650;
      filter.Q.value = 2.2;
    }

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (propType === 'glass' ? 0.24 : 0.15));
    src.connect(filter);
    filter.connect(g);
    g.connect(this.dryBus);
    g.connect(this.reverbSend);
    src.start(now);
    src.stop(now + 0.26);
  }

  /**
   * Heavy Asphalt-style AI Rival Knockdown Boom + Metallic Crunch!
   */
  playKnockdown() {
    this.playCrashImpact(1.0);
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.35);
    g.gain.setValueAtTime(0.55, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(g);
    g.connect(this.dryBus);
    osc.start(now);
    osc.stop(now + 0.40);
  }

  /**
   * Metallic Suspension Bottom-Out Thud + Tire-Bite Chirp on Ramp/Cliff Landings!
   */
  playLandingThud(strength = 0.7) {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const thud = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(98, now);
    thud.frequency.exponentialRampToValueAtTime(28, now + 0.20);
    tg.gain.setValueAtTime(0.48 * strength, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    thud.connect(tg);
    tg.connect(this.dryBus);
    thud.start(now);
    thud.stop(now + 0.24);

    // Quick tire-bite chirp on touchdown
    const chirp = this.ctx.createBufferSource();
    chirp.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1750;
    bp.Q.value = 6.5;
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(0.20 * strength, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    chirp.connect(bp);
    bp.connect(cg);
    cg.connect(this.dryBus);
    chirp.start(now);
    chirp.stop(now + 0.13);
  }

  playCrashImpact(intensity = 0.6) {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const nowMs = performance.now();
    if (nowMs - this.lastCrashSfx < 140) return;
    this.lastCrashSfx = nowMs;

    const now = this.ctx.currentTime;
    const thump = this.ctx.createOscillator();
    const thumpGain = this.ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(125, now);
    thump.frequency.exponentialRampToValueAtTime(28, now + 0.26);
    thumpGain.gain.setValueAtTime(0.52 * intensity, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    thump.connect(thumpGain);
    thumpGain.connect(this.dryBus);
    thump.start(now);
    thump.stop(now + 0.30);

    const crunch = this.ctx.createBufferSource();
    crunch.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 950 + intensity * 1300;
    filter.Q.value = 1.3;
    const cGain = this.ctx.createGain();
    cGain.gain.setValueAtTime(0.45 * intensity, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24 + intensity * 0.15);
    crunch.connect(filter);
    filter.connect(cGain);
    cGain.connect(this.dryBus);
    cGain.connect(this.reverbSend);
    crunch.start(now);
    crunch.stop(now + 0.42);
  }

  update(playerCar, active, throttleInput = 0, dt = 0.016, aiRacers = []) {
    if (!this.initialized || !this.ctx || !this.enabled) return;

    const now = this.ctx.currentTime;
    if (!active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.1);
      this.scGain.gain.setTargetAtTime(0, now, 0.1);
      this.rollGain.gain.setTargetAtTime(0, now, 0.1);
      this.scrubGain.gain.setTargetAtTime(0, now, 0.1);
      this.screechGain.gain.setTargetAtTime(0, now, 0.1);
      this.windGain.gain.setTargetAtTime(0, now, 0.1);
      this.nosGain.gain.setTargetAtTime(0, now, 0.1);
      this.scrapeGain.gain.setTargetAtTime(0, now, 0.1);
      return;
    }

    const rpmNorm = Math.max(0, Math.min(1, (playerCar.rpm - 800) / 6000));
    const baseFreq = 38 + rpmNorm * 168;

    // 1. 6.2L HEMI V8 Core: distinct ON-throttle snarling load vs OFF-throttle hollow decel!
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.032);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.5, now, 0.032);
    this.engineSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.032);

    const idleLopeAmp = Math.max(0, 1.0 - rpmNorm * 3.8) * 0.045;
    this.idleLopeGain.gain.setTargetAtTime(idleLopeAmp, now, 0.06);

    const onThrottleCutoff = 260 + rpmNorm * 1780 + (playerCar.isBoosting ? 850 : 0);
    const offThrottleCutoff = 165 + rpmNorm * 680; // deeper hollow decel resonance
    const targetCutoff = offThrottleCutoff + (onThrottleCutoff - offThrottleCutoff) * Math.min(1, throttleInput * 1.3);

    this.engineFilter.frequency.setTargetAtTime(targetCutoff, now, 0.04);
    this.engineGain.gain.setTargetAtTime(
      ENGINE_CORE_GAIN * (0.48 + rpmNorm * 0.52 + throttleInput * 0.22),
      now,
      0.04
    );

    // 2. Signature Hellcat Supercharger Whine (scales sharply with RPM x throttle!)
    const targetBoost = throttleInput > 0.12
      ? Math.min(1, (0.25 + rpmNorm * 0.75) * throttleInput + (playerCar.isBoosting ? 0.30 : 0))
      : 0;
    this.boostPressure += (targetBoost - this.boostPressure) * Math.min(1, dt * (targetBoost > this.boostPressure ? 8.5 : 11.0));

    const scFreq = 1350 + rpmNorm * 5600 + this.boostPressure * 650;
    this.scOsc1.frequency.setTargetAtTime(scFreq, now, 0.03);
    this.scOsc2.frequency.setTargetAtTime(scFreq * 2.0, now, 0.03);
    this.scGain.gain.setTargetAtTime(this.boostPressure * SUPERCHARGER_GAIN, now, 0.035);

    // 3. Gearshift Thud + Bypass-Valve Whoosh + Overrun Exhaust Crackles
    if (playerCar.justShifted) {
      this.playGearshiftThud();
      this.playBackfirePop(0.95);
      if (this.boostPressure > 0.32) this.playBypassValveWhoosh(this.boostPressure);
    }

    const liftedOff = this.prevThrottle > 0.55 && throttleInput < 0.12 && this.boostPressure > 0.35;
    if (liftedOff) {
      this.playBypassValveWhoosh(this.boostPressure);
      this.playBackfirePop(1.0);
      if (rpmNorm > 0.40) {
        this.crackleTimer = 0.72;
        this.nextCrackleDelay = 0.085;
      }
    }

    if (this.crackleTimer > 0 && throttleInput < 0.15) {
      this.crackleTimer -= dt;
      this.nextCrackleDelay -= dt;
      if (this.nextCrackleDelay <= 0) {
        this.playBackfirePop(0.50 + Math.random() * 0.50);
        this.nextCrackleDelay = 0.075 + Math.random() * 0.13;
      }
    } else if (throttleInput > 0.25) {
      this.crackleTimer = 0;
    }

    if (playerCar.isBoosting && !this.prevBoost) {
      this.playNosIgnition();
    }

    this.prevThrottle = throttleInput;
    this.prevBoost = playerCar.isBoosting;

    // 4. Tire Rolling -> Rubber Scrub -> Screech (muted cleanly while airborne!) + >80 MPH Wind Whoosh
    const groundMask = playerCar.isAirborne ? 0.0 : 1.0;
    const speedNorm = Math.min(1, playerCar.speedMph / 195);
    this.rollGain.gain.setTargetAtTime(speedNorm * 0.095 * groundMask, now, 0.05);

    const scrubLevel = playerCar.tireScrub * TIRE_SCRUB_GAIN * 0.55 * groundMask;
    this.scrubGain.gain.setTargetAtTime(scrubLevel, now, 0.045);

    const screechSource = Math.max(
      playerCar.isDrifting ? Math.min(1, playerCar.absDriftAngle * 1.9) : 0,
      playerCar.wheelspin * 0.85
    ) * groundMask;
    this.screechGain.gain.setTargetAtTime(screechSource * TIRE_SCRUB_GAIN, now, 0.045);

    // Wind Whoosh kicks in past 80 MPH and roars past 160 MPH
    const windNorm = Math.max(0, (playerCar.speedMph - 80) / 140);
    this.windFilter.frequency.setTargetAtTime(380 + windNorm * 950, now, 0.06);
    this.windGain.gain.setTargetAtTime(windNorm * WIND_WHOOSH_GAIN, now, 0.06);

    this.nosGain.gain.setTargetAtTime(playerCar.isBoosting ? 0.36 : 0, now, 0.05);
    this.scrapeGain.gain.setTargetAtTime(playerCar.isScraping ? 0.24 : 0, now, 0.04);

    // 5. Spatial Passing Doppler for nearby AI rivals
    for (const ai of aiRacers) {
      if (!ai.visual.root.visible) continue;
      const dist = playerCar.position.distanceTo(ai.position);
      if (dist < 11.0 && Math.abs(playerCar.speed - ai.speed) > 8.0) {
        this.playDopplerPassBy(Math.abs(playerCar.speed - ai.speed) + 18);
        break;
      }
    }
  }

  /**
   * Realistic Dual-Tone Automotive Muscle-Car Horn (400 Hz + 500 Hz chord).
   */
  playHorn(isRival = false) {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const freqs = isRival ? [460, 580] : [392, 494];
    const dur = isRival ? 0.24 : 0.34;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = isRival ? 1100 : 900;
    filter.Q.value = 1.6;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(isRival ? 0.14 : 0.24, now + 0.02);
    g.gain.setValueAtTime(isRival ? 0.14 : 0.24, now + dur - 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    filter.connect(g);
    g.connect(this.dryBus);
    g.connect(this.reverbSend);

    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = f;
      osc.connect(filter);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }
  }

  playWrongWayBeep() {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(680, now);
    osc.frequency.setValueAtTime(520, now + 0.08);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(g);
    g.connect(this.dryBus);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  playCountdownBeep(isGo = false) {
    if (!this.initialized || !this.ctx || !this.enabled) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = isGo ? 880 : 440;
    g.gain.setValueAtTime(0.25, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + (isGo ? 0.45 : 0.22));
    osc.connect(g);
    g.connect(this.dryBus);
    osc.start();
    osc.stop(this.ctx.currentTime + (isGo ? 0.46 : 0.24));
  }
}
