/**
 * Universal Input Controller supporting:
 * - Bluetooth & USB Gamepads on Windows (HP/Dell/etc.), macOS, iOS & Android
 *   (XInput, DualSense, DualShock 4, Switch Pro, 8BitDo, & DirectInput non-standard mappings)
 * - Smart active-slot switching (never gets stuck on phantom Windows HID devices!)
 * - Full UI menu navigation (D-pad / Left Stick + A/Cross confirm + B/Circle back)
 * - Keyboard + Multi-touch mobile controls
 */
export class InputController {
  constructor() {
    this.keys = new Set();
    this.activeGamepadIndex = null;
    this.gamepadName = '';
    this.isGamepadConnected = false;

    // Normalized live control state
    this.state = {
      throttle: 0,
      brake: 0,
      steer: 0,
      handbrake: false,
      nitro: false,
      nitroJustPressed: false,
      cameraJustPressed: false,
      resetJustPressed: false,
      gfxJustPressed: false,
      muteJustPressed: false,
      autoJustPressed: false,
      startJustPressed: false,
      backJustPressed: false,
      // Menu navigation edge triggers (D-pad / Left Stick / A confirm / B back)
      uiUp: false,
      uiDown: false,
      uiLeft: false,
      uiRight: false,
      uiConfirm: false,
      uiBack: false,
      // Quick-reaction triggers (Horn, Flash, Taunt, Respect)
      reactType: null
    };

    this.prevPadButtons = {
      cam: false,
      reset: false,
      start: false,
      back: false,
      nitro: false,
      confirm: false,
      uiBack: false,
      l3: false,
      r3: false
    };

    // UI stick/dpad repeat cooldown so menu selection feels crisp, not hyper-fast
    this.uiNavCooldown = 0;

    // Per-controller resting trigger calibration (fixes Windows DirectInput -1..+1 / 0.5 bias)
    this.padCalibrations = new Map();
    this.lastRumbleTime = 0;

    // Multi-touch mobile phone controls state
    this.touchState = {
      left: false,
      right: false,
      gas: false,
      brake: false,
      nitro: false,
      handbrake: false
    };
    this.isTouchDevice =
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
      ('ontouchstart' in window) ||
      (navigator.maxTouchPoints > 0) ||
      window.matchMedia('(pointer: coarse)').matches ||
      Math.min(window.innerWidth, window.innerHeight) <= 520;

    this.bindTouchControls();

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.clearTouchState();
    });

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (!this.keys.has(e.code)) {
        if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyN') {
          this.state.nitroJustPressed = true;
        }
        if (e.code === 'KeyC') this.state.cameraJustPressed = true;
        if (e.code === 'KeyR') this.state.resetJustPressed = true;
        if (e.code === 'KeyG') this.state.gfxJustPressed = true;
        if (e.code === 'KeyM') this.state.muteJustPressed = true;
        if (e.code === 'KeyP') this.state.autoJustPressed = true;
        if (e.code === 'KeyH' || e.code === 'Digit1') this.state.reactType = 'HORN';
        if (e.code === 'KeyF' || e.code === 'Digit2') this.state.reactType = 'FLASH';
        if (e.code === 'KeyT' || e.code === 'Digit3') this.state.reactType = 'TAUNT';
        if (e.code === 'KeyY' || e.code === 'Digit4') this.state.reactType = 'RESPECT';
      }
      this.keys.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('gamepadconnected', (e) => {
      // Only auto-select if it has enough buttons/axes to be a real game controller
      if (e.gamepad.buttons.length >= 8) {
        this.activeGamepadIndex = e.gamepad.index;
        this.gamepadName = this.formatGamepadName(e.gamepad.id);
        this.isGamepadConnected = true;
        this.rumble(100, 0.25, 0.4);
      }
    });

    window.addEventListener('gamepaddisconnected', (e) => {
      this.padCalibrations.delete(e.gamepad.index);
      if (this.activeGamepadIndex === e.gamepad.index) {
        this.activeGamepadIndex = null;
        this.gamepadName = '';
        this.isGamepadConnected = false;
      }
    });
  }

  clearTouchState() {
    this.touchState.left = false;
    this.touchState.right = false;
    this.touchState.gas = false;
    this.touchState.brake = false;
    this.touchState.nitro = false;
    this.touchState.handbrake = false;
  }

  bindTouchControls() {
    const container = document.getElementById('touch-controls');
    if (!container) return;
    if (this.isTouchDevice) {
      container.classList.remove('hidden');
    }

    const bindBtn = (id, key) => {
      const el = document.getElementById(id);
      if (!el) return;
      const setOn = (e) => {
        e.preventDefault();
        if (el.setPointerCapture && e.pointerId !== undefined) {
          try { el.setPointerCapture(e.pointerId); } catch {}
        }
        if (key === 'nitro' && !this.touchState.nitro) {
          this.state.nitroJustPressed = true;
        }
        this.touchState[key] = true;
        el.classList.add('active');
      };
      const setOff = (e) => {
        e.preventDefault();
        this.touchState[key] = false;
        el.classList.remove('active');
      };
      el.addEventListener('pointerdown', setOn, { passive: false });
      el.addEventListener('pointerup', setOff, { passive: false });
      el.addEventListener('pointercancel', setOff, { passive: false });
      el.addEventListener('lostpointercapture', setOff);
    };

    bindBtn('touch-left', 'left');
    bindBtn('touch-right', 'right');
    bindBtn('touch-gas', 'gas');
    bindBtn('touch-brake', 'brake');
    bindBtn('touch-nos', 'nitro');
    bindBtn('touch-drift', 'handbrake');
  }

  formatGamepadName(rawId) {
    if (!rawId) return 'BLUETOOTH CONTROLLER';
    const clean = rawId.replace(/\s*\(.*?\)\s*/g, ' ').trim();
    return clean.length > 28 ? clean.slice(0, 28) + '…' : clean.toUpperCase();
  }

  applyDeadzone(val, deadzone = 0.10) {
    if (Math.abs(val) < deadzone) return 0;
    const sign = Math.sign(val);
    const norm = (Math.abs(val) - deadzone) / (1 - deadzone);
    return sign * Math.pow(norm, 1.35);
  }

  rumble(durationMs = 100, weakMagnitude = 0.3, strongMagnitude = 0.5) {
    const now = performance.now();
    if (now - this.lastRumbleTime < 55) return;
    if (!navigator.getGamepads || this.activeGamepadIndex === null) return;

    const pads = navigator.getGamepads();
    const gp = pads[this.activeGamepadIndex];
    if (!gp || !gp.vibrationActuator) return;

    try {
      gp.vibrationActuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration: durationMs,
        weakMagnitude: Math.min(1, Math.max(0, weakMagnitude)),
        strongMagnitude: Math.min(1, Math.max(0, strongMagnitude))
      });
      this.lastRumbleTime = now;
    } catch {
      // Ignore on browsers/controllers without rumble support
    }
  }

  /**
   * Checks if a gamepad has active user input (prevents Windows phantom HID devices
   * from hijacking slot 0 on HP/Windows laptops!).
   */
  hasActiveInput(gp) {
    if (!gp || !gp.connected) return false;
    for (let i = 0; i < gp.buttons.length; i++) {
      if (gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.35)) return true;
    }
    if (gp.axes.length > 0 && Math.abs(gp.axes[0]) > 0.25) return true;
    if (gp.axes.length > 1 && Math.abs(gp.axes[1]) > 0.25) return true;
    return false;
  }

  /**
   * Reads trigger value across BOTH W3C standard (XInput/macOS) AND Windows DirectInput
   * non-standard controllers (which often map R2/L2 onto axes[5]/axes[4] or axes[2]).
   */
  readTriggers(gp) {
    let cal = this.padCalibrations.get(gp.index);
    if (!cal) {
      cal = {
        r2Rest: gp.buttons[7] ? gp.buttons[7].value : 0,
        l2Rest: gp.buttons[6] ? gp.buttons[6].value : 0,
        axis5Rest: gp.axes.length > 5 ? gp.axes[5] : 0,
        axis4Rest: gp.axes.length > 4 ? gp.axes[4] : 0
      };
      this.padCalibrations.set(gp.index, cal);
    }

    const DEADZONE = 0.12;
    let r2 = 0;
    let l2 = 0;

    // 1. Standard W3C buttons[7] (R2/RT) & buttons[6] (L2/LT)
    if (gp.buttons[7]) {
      const v = gp.buttons[7].value;
      if (v < cal.r2Rest) cal.r2Rest = v; // Track true resting minimum
      const delta = v - cal.r2Rest;
      if (delta > DEADZONE) r2 = Math.min(1, (delta - DEADZONE) / Math.max(0.2, 1 - cal.r2Rest - DEADZONE));
      else if (gp.buttons[7].pressed) r2 = 1;
    }

    if (gp.buttons[6]) {
      const v = gp.buttons[6].value;
      if (v < cal.l2Rest) cal.l2Rest = v;
      const delta = v - cal.l2Rest;
      if (delta > DEADZONE) l2 = Math.min(1, (delta - DEADZONE) / Math.max(0.2, 1 - cal.l2Rest - DEADZONE));
      else if (gp.buttons[6].pressed) l2 = 1;
    }

    // 2. Windows DirectInput fallback: some controllers report triggers on axes[5] / axes[4] (-1 at rest -> +1 pressed)
    if (gp.mapping !== 'standard' && gp.axes.length > 5) {
      const a5 = gp.axes[5];
      if (a5 < cal.axis5Rest) cal.axis5Rest = a5;
      if (cal.axis5Rest < -0.5) {
        const norm5 = (a5 - cal.axis5Rest) / (1 - cal.axis5Rest);
        if (norm5 > DEADZONE) r2 = Math.max(r2, Math.min(1, (norm5 - DEADZONE) / (1 - DEADZONE)));
      }
      const a4 = gp.axes[4];
      if (a4 < cal.axis4Rest) cal.axis4Rest = a4;
      if (cal.axis4Rest < -0.5) {
        const norm4 = (a4 - cal.axis4Rest) / (1 - cal.axis4Rest);
        if (norm4 > DEADZONE) l2 = Math.max(l2, Math.min(1, (norm4 - DEADZONE) / (1 - DEADZONE)));
      }
    }

    // 3. Universal D-Pad Up / Down throttle/brake fallback for older DirectInput gamepads
    const dpadUp = !!(gp.buttons[12] && gp.buttons[12].pressed);
    const dpadDown = !!(gp.buttons[13] && gp.buttons[13].pressed);
    if (dpadUp) r2 = Math.max(r2, 1);
    if (dpadDown) l2 = Math.max(l2, 1);

    return { padThrottle: r2, padBrake: l2 };
  }

  update(dt = 0.016) {
    if (this.uiNavCooldown > 0) this.uiNavCooldown = Math.max(0, this.uiNavCooldown - dt);

    // 1. Read keyboard + mobile multi-touch buttons
    const kThrottle = (this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.touchState.gas) ? 1 : 0;
    const kBrake = (this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.touchState.brake) ? 1 : 0;
    const kLeft = (this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.touchState.left) ? 1 : 0;
    const kRight = (this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.touchState.right) ? 1 : 0;
    const kSteer = kRight - kLeft;
    const kHandbrake = this.keys.has('Space') || this.touchState.handbrake;
    const kNitro = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('KeyN') || this.touchState.nitro;

    let throttle = kThrottle;
    let brake = kBrake;
    let steer = kSteer;
    let handbrake = kHandbrake;
    let nitro = kNitro;

    // 2. Poll ALL Gamepads (Smart Active-Slot Switching fixes Windows/HP phantom HID devices!)
    if (navigator.getGamepads) {
      const pads = navigator.getGamepads();

      // If any connected gamepad with >= 8 buttons has active input, switch to it immediately!
      for (let i = 0; i < pads.length; i++) {
        const cand = pads[i];
        if (cand && cand.connected && cand.buttons.length >= 8 && this.hasActiveInput(cand)) {
          this.activeGamepadIndex = i;
          break;
        }
      }

      let gp = this.activeGamepadIndex !== null ? pads[this.activeGamepadIndex] : null;
      if (!gp || !gp.connected) {
        gp = null;
        for (let i = 0; i < pads.length; i++) {
          if (pads[i] && pads[i].connected && pads[i].buttons.length >= 8) {
            gp = pads[i];
            this.activeGamepadIndex = i;
            break;
          }
        }
      }

      if (gp && gp.connected) {
        this.isGamepadConnected = true;
        this.gamepadName = this.formatGamepadName(gp.id);

        const pressed = (idx) => !!(gp.buttons[idx] && (gp.buttons[idx].pressed || gp.buttons[idx].value > 0.4));

        const stickX = this.applyDeadzone(gp.axes[0] || 0, 0.12);
        const stickY = this.applyDeadzone(gp.axes[1] || 0, 0.18);
        const dpadLeft = pressed(14);
        const dpadRight = pressed(15);
        const dpadUp = pressed(12);
        const dpadDown = pressed(13);

        const dpadSteer = (dpadRight ? 1 : 0) - (dpadLeft ? 1 : 0);
        const combinedPadSteer = Math.abs(stickX) > 0.01 ? stickX : dpadSteer;

        const { padThrottle, padBrake } = this.readTriggers(gp);

        if (Math.abs(combinedPadSteer) > 0.01) steer = combinedPadSteer;
        if (padThrottle > 0) throttle = Math.max(throttle, padThrottle);
        if (padBrake > 0) brake = Math.max(brake, padBrake);

        // Driving action buttons
        const nitroNow = pressed(0) || pressed(2);          // A/Cross or X/Square -> Manual Tap NOS
        if (nitroNow) nitro = true;
        if (nitroNow && !this.prevPadButtons.nitro) this.state.nitroJustPressed = true;
        this.prevPadButtons.nitro = nitroNow;

        if (pressed(1) || pressed(5)) handbrake = true;     // B/Circle or RB/R1 -> Handbrake Drift

        const camNow = pressed(3);                          // Y/Triangle -> Camera
        const resetNow = pressed(4);                        // LB/L1 -> Reset
        const startNow = pressed(9);                        // Start / Options
        const backNow = pressed(8);                         // Back / Select / View
        const l3Now = pressed(10);                          // Left Stick Click -> Flash High-Beams
        const r3Now = pressed(11);                          // Right Stick Click -> Horn

        if (camNow && !this.prevPadButtons.cam) this.state.cameraJustPressed = true;
        if (resetNow && !this.prevPadButtons.reset) this.state.resetJustPressed = true;
        if (startNow && !this.prevPadButtons.start) this.state.startJustPressed = true;
        if (backNow && !this.prevPadButtons.back) this.state.backJustPressed = true;
        if (l3Now && !this.prevPadButtons.l3) this.state.reactType = 'FLASH';
        if (r3Now && !this.prevPadButtons.r3) this.state.reactType = 'HORN';

        this.prevPadButtons.cam = camNow;
        this.prevPadButtons.reset = resetNow;
        this.prevPadButtons.start = startNow;
        this.prevPadButtons.back = backNow;
        this.prevPadButtons.l3 = l3Now;
        this.prevPadButtons.r3 = r3Now;

        // Menu Navigation (D-pad or Left Stick with crisp repeat delay)
        if (this.uiNavCooldown <= 0) {
          if (dpadLeft || stickX < -0.55) {
            this.state.uiLeft = true;
            this.uiNavCooldown = 0.22;
          } else if (dpadRight || stickX > 0.55) {
            this.state.uiRight = true;
            this.uiNavCooldown = 0.22;
          } else if (dpadUp || stickY < -0.55) {
            this.state.uiUp = true;
            this.uiNavCooldown = 0.22;
          } else if (dpadDown || stickY > 0.55) {
            this.state.uiDown = true;
            this.uiNavCooldown = 0.22;
          }
        }

        const confirmNow = pressed(0); // A / Cross confirms menu selection
        const uiBackNow = pressed(1);  // B / Circle backs out
        if (confirmNow && !this.prevPadButtons.confirm) this.state.uiConfirm = true;
        if (uiBackNow && !this.prevPadButtons.uiBack) this.state.uiBack = true;
        this.prevPadButtons.confirm = confirmNow;
        this.prevPadButtons.uiBack = uiBackNow;
      } else {
        this.isGamepadConnected = false;
      }
    }

    this.state.throttle = throttle;
    this.state.brake = brake;
    this.state.steer = steer;
    this.state.handbrake = handbrake;
    this.state.nitro = nitro;

    return this.state;
  }

  consumeTriggers() {
    this.state.nitroJustPressed = false;
    this.state.cameraJustPressed = false;
    this.state.resetJustPressed = false;
    this.state.gfxJustPressed = false;
    this.state.muteJustPressed = false;
    this.state.autoJustPressed = false;
    this.state.startJustPressed = false;
    this.state.backJustPressed = false;
    this.state.uiUp = false;
    this.state.uiDown = false;
    this.state.uiLeft = false;
    this.state.uiRight = false;
    this.state.uiConfirm = false;
    this.state.uiBack = false;
    this.state.reactType = null;
  }
}
