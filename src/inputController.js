/**
 * Unified Input Controller supporting Bluetooth Gamepads (Web Gamepad API)
 * — PS5 DualSense, Xbox Wireless, Switch Pro, 8BitDo, Generic HID —
 * with analog triggers, steering deadzone/response curve, dual-rumble haptics,
 * and seamless Keyboard fallback.
 */
export class InputController {
  constructor() {
    this.keys = new Set();
    this.activeGamepadIndex = null;
    this.gamepadName = '';
    this.isGamepadConnected = false;

    // Normalized live control state
    this.state = {
      throttle: 0,      // 0..1
      brake: 0,         // 0..1
      steer: 0,         // -1 (left) .. +1 (right)
      handbrake: false,
      nitro: false,
      nitroJustPressed: false,
      cameraJustPressed: false,
      resetJustPressed: false,
      gfxJustPressed: false,
      muteJustPressed: false,
      startJustPressed: false
    };

    // Previous button states for edge detection
    this.prevPadButtons = {
      cam: false,
      reset: false,
      start: false,
      nitro: false
    };

    // Baseline resting trigger calibration (prevents macOS Bluetooth controller trigger drift!)
    this.triggerUnlocked = { r2: false, l2: false };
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
      }
      this.keys.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('gamepadconnected', (e) => {
      this.activeGamepadIndex = e.gamepad.index;
      this.gamepadName = this.formatGamepadName(e.gamepad.id);
      this.isGamepadConnected = true;
      this.rumble(120, 0.25, 0.45);
    });

    window.addEventListener('gamepaddisconnected', (e) => {
      if (this.activeGamepadIndex === e.gamepad.index) {
        this.activeGamepadIndex = null;
        this.gamepadName = '';
        this.isGamepadConnected = false;
        this.triggerUnlocked.r2 = false;
        this.triggerUnlocked.l2 = false;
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

  applyDeadzone(val, deadzone = 0.08) {
    if (Math.abs(val) < deadzone) return 0;
    const sign = Math.sign(val);
    const norm = (Math.abs(val) - deadzone) / (1 - deadzone);
    // Slight non-linear response curve for precise high-speed steering
    return sign * Math.pow(norm, 1.35);
  }

  /**
   * Triggers Dual-Rumble haptic feedback on supported Bluetooth controllers.
   */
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
   * Polls keyboard + Bluetooth gamepad each frame.
   */
  update() {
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

    // 2. Poll Bluetooth Gamepads
    if (navigator.getGamepads) {
      const pads = navigator.getGamepads();
      let gp = this.activeGamepadIndex !== null ? pads[this.activeGamepadIndex] : null;

      if (!gp) {
        for (let i = 0; i < pads.length; i++) {
          if (pads[i] && pads[i].connected) {
            gp = pads[i];
            this.activeGamepadIndex = i;
            this.gamepadName = this.formatGamepadName(gp.id);
            this.isGamepadConnected = true;
            break;
          }
        }
      }

      if (gp && gp.connected) {
        this.isGamepadConnected = true;
        this.gamepadName = this.formatGamepadName(gp.id);

        // Standard Gamepad Mapping:
        // Axes[0] = Left Stick X, Buttons[7] = R2/RT, Buttons[6] = L2/LT
        // Buttons[0] = Cross/A (NOS), Buttons[1] = Circle/B or Buttons[5] = RB/R1 (Handbrake)
        // Buttons[3] = Triangle/Y (Camera), Buttons[4] = LB/L1 (Reset), Buttons[9] = Start/Options
        const btn = (idx) => (gp.buttons[idx] ? gp.buttons[idx].value : 0);
        const pressed = (idx) => !!(gp.buttons[idx] && (gp.buttons[idx].pressed || gp.buttons[idx].value > 0.35));

        const padSteer = this.applyDeadzone(gp.axes[0] || 0, 0.08);
        // D-pad left/right fallback
        const dpadSteer = (pressed(15) ? 1 : 0) - (pressed(14) ? 1 : 0);
        const combinedPadSteer = Math.abs(padSteer) > 0.01 ? padSteer : dpadSteer;

        const rawR2 = btn(7);
        const rawL2 = btn(6);

        // Unlock each analog trigger only after it has been observed at rest (< 0.12)
        // or actively pressed (> 0.65), preventing resting 0.5 bias on some Bluetooth controllers.
        if (rawR2 < 0.12 || rawR2 > 0.65) this.triggerUnlocked.r2 = true;
        if (rawL2 < 0.12 || rawL2 > 0.65) this.triggerUnlocked.l2 = true;

        const TRIGGER_DEADZONE = 0.14;
        const padThrottle = this.triggerUnlocked.r2 && rawR2 > TRIGGER_DEADZONE
          ? (rawR2 - TRIGGER_DEADZONE) / (1 - TRIGGER_DEADZONE)
          : 0;
        const padBrake = this.triggerUnlocked.l2 && rawL2 > TRIGGER_DEADZONE
          ? (rawL2 - TRIGGER_DEADZONE) / (1 - TRIGGER_DEADZONE)
          : 0;

        if (Math.abs(combinedPadSteer) > 0.01) steer = combinedPadSteer;
        if (padThrottle > 0) throttle = Math.max(throttle, padThrottle);
        if (padBrake > 0) brake = Math.max(brake, padBrake);

        const nitroNow = pressed(0) || pressed(2);          // Cross/A or Square/X -> Manual Tap NOS
        if (nitroNow) nitro = true;
        if (nitroNow && !this.prevPadButtons.nitro) this.state.nitroJustPressed = true;
        this.prevPadButtons.nitro = nitroNow;

        if (pressed(1) || pressed(5)) handbrake = true;      // Circle/B or R1/RB -> Handbrake Drift

        const camNow = pressed(3);                           // Triangle/Y -> Camera
        const resetNow = pressed(4);                         // L1/LB -> Reset
        const startNow = pressed(9);                         // Start/Options

        if (camNow && !this.prevPadButtons.cam) this.state.cameraJustPressed = true;
        if (resetNow && !this.prevPadButtons.reset) this.state.resetJustPressed = true;
        if (startNow && !this.prevPadButtons.start) this.state.startJustPressed = true;

        this.prevPadButtons.cam = camNow;
        this.prevPadButtons.reset = resetNow;
        this.prevPadButtons.start = startNow;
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
    this.state.startJustPressed = false;
  }
}
