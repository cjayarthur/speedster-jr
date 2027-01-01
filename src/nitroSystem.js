import {
  AUTO_NITRO,
  NITRO_MAX,
  NITRO_MIN_ACTIVATE,
  NITRO_DRAIN_RATE,
  NITRO_PERFECT_DRAIN_RATE,
  NITRO_DRIFT_PER_SEC,
  COMBO_WINDOW_SEC,
  COMBO_MAX_MULT,
  CLUSTER_NITRO_CAP
} from './config.js';

/**
 * Grind-Based Asphalt Nitro Economy & Strictly Manual-Tap Activation State Machine:
 * - ZERO passive regeneration over time (AUTO_NITRO = false).
 * - Every bar is earned through destructible props, near-misses, clean drifts,
 *   ramp/cliff airtime, 360-degree barrel rolls, and AI rival knockdowns.
 * - Anti-cheese combo (up to 1.5x max) for chaining DISTINCT actions within 2.5s,
 *   plus per-cluster cap so scraping a row of cones cannot insta-max the tank.
 * - Strictly Manual-Tap:
 *   * Tap 1 (>= 20% fuel): Ignites Standard Nitro burn.
 *   * Tap 2 inside the highlighted Perfect Nitro zone: Triggers Perfect Nitro overdrive!
 *   * Tap outside the zone OR press Brake/Handbrake: Cancels immediately to save fuel.
 */
export class NitroSystem {
  constructor() {
    this.fuel = 0;            // 0..100 (ZERO starting auto-fill; earned by grinding!)
    this.state = 'idle';      // 'idle' | 'active' | 'perfect'
    this.perfectZoneMin = 0;  // 0..100 highlighted sweet-spot bottom
    this.perfectZoneMax = 0;  // 0..100 highlighted sweet-spot top
    this.perfectUsed = false;

    // Anti-cheese combo & cluster caps
    this.comboMult = 1.0;
    this.comboTimer = 0;
    this.lastActionType = '';
    this.clusterEarned = new Map();

    // Floating HUD popup events queue
    this.popups = [];
    this.justIgnited = false;
    this.justPerfect = false;
  }

  reset(initialFuel = 0) {
    this.fuel = initialFuel;
    this.state = 'idle';
    this.perfectZoneMin = 0;
    this.perfectZoneMax = 0;
    this.perfectUsed = false;
    this.comboMult = 1.0;
    this.comboTimer = 0;
    this.lastActionType = '';
    this.clusterEarned.clear();
    this.popups.length = 0;
  }

  isBurning() {
    return this.state === 'active' || this.state === 'perfect';
  }

  isPerfect() {
    return this.state === 'perfect';
  }

  canActivate() {
    return this.fuel >= NITRO_MIN_ACTIVATE;
  }

  isInPerfectZone() {
    return (
      this.state === 'active' &&
      !this.perfectUsed &&
      this.fuel >= this.perfectZoneMin &&
      this.fuel <= this.perfectZoneMax
    );
  }

  /**
   * Resets active combo (called on heavy solid hazard / traffic wreck).
   */
  resetCombo() {
    this.comboMult = 1.0;
    this.comboTimer = 0;
    this.lastActionType = '';
  }

  /**
   * Awards earned Nitro with anti-cheese combo & per-cluster caps.
   */
  award(baseAmount, actionType, label, clusterId = null) {
    if (baseAmount <= 0) return 0;

    // Anti-cheese per-cluster cap
    let allowed = baseAmount;
    if (clusterId) {
      const prev = this.clusterEarned.get(clusterId) || 0;
      const rem = Math.max(0, CLUSTER_NITRO_CAP - prev);
      if (rem <= 0.05) return 0;
      allowed = Math.min(allowed, rem);
    }

    // Combo multiplier only increases when chaining DISTINCT action types within COMBO_WINDOW_SEC
    if (this.comboTimer > 0 && actionType !== this.lastActionType) {
      this.comboMult = Math.min(COMBO_MAX_MULT, +(this.comboMult + 0.15).toFixed(2));
    } else if (this.comboTimer <= 0) {
      this.comboMult = 1.0;
    }
    this.comboTimer = COMBO_WINDOW_SEC;
    this.lastActionType = actionType;

    const gained = Math.min(NITRO_MAX - this.fuel, allowed * this.comboMult);
    if (gained > 0.05) {
      this.fuel = Math.min(NITRO_MAX, this.fuel + gained);
      if (clusterId) {
        this.clusterEarned.set(clusterId, (this.clusterEarned.get(clusterId) || 0) + gained);
      }
      if (label) {
        this.popups.push({
          text: `${label} +${Math.round(gained)} NITRO`,
          kind: actionType
        });
      }
    }
    return gained;
  }

  /**
   * Handles strictly manual-tap Nitro button press.
   */
  handleManualTap() {
    if (AUTO_NITRO) return; // Enforces manual-tap contract

    if (this.state === 'idle') {
      if (this.fuel >= NITRO_MIN_ACTIVATE) {
        this.state = 'active';
        this.perfectUsed = false;
        // Place Perfect Nitro sweet-spot highlight zone at 38%..62% of current fuel!
        this.perfectZoneMax = Math.max(8, this.fuel * 0.64);
        this.perfectZoneMin = Math.max(2, this.fuel * 0.36);
        this.justIgnited = true;
      }
    } else if (this.state === 'active') {
      if (this.isInPerfectZone()) {
        // Clean second manual tap inside the highlighted Perfect zone!
        this.state = 'perfect';
        this.perfectUsed = true;
        this.justPerfect = true;
        this.popups.push({ text: 'PERFECT NITRO!', kind: 'perfect' });
      } else {
        // Manual cancel outside Perfect zone -> save remaining fuel for straights!
        this.state = 'idle';
      }
    } else if (this.state === 'perfect') {
      // Manual cancel
      this.state = 'idle';
    }
  }

  cancel() {
    if (this.state !== 'idle') {
      this.state = 'idle';
    }
  }

  update(dt, { isDrifting, brake, handbrake, manualTap }) {
    this.justIgnited = false;
    this.justPerfect = false;

    // Combo decay timer
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer === 0) {
        this.comboMult = 1.0;
        this.lastActionType = '';
      }
    }

    // Pressing brake or handbrake cancels active Nitro immediately so fuel isn't wasted!
    if ((brake > 0.18 || handbrake) && this.isBurning()) {
      this.cancel();
    }

    if (manualTap) {
      this.handleManualTap();
    }

    // Sustained clean drifting slow trickle (+5 Nitro/sec, ZERO passive regen!)
    if (isDrifting && !this.isBurning()) {
      const trickle = NITRO_DRIFT_PER_SEC * dt;
      this.fuel = Math.min(NITRO_MAX, this.fuel + trickle);
    }

    // Drain fuel while burning
    if (this.state === 'active') {
      this.fuel = Math.max(0, this.fuel - NITRO_DRAIN_RATE * dt);
      if (this.fuel <= 0.1) {
        this.fuel = 0;
        this.state = 'idle';
      }
    } else if (this.state === 'perfect') {
      this.fuel = Math.max(0, this.fuel - NITRO_PERFECT_DRAIN_RATE * dt);
      if (this.fuel <= 0.1) {
        this.fuel = 0;
        this.state = 'idle';
      }
    }
  }

  consumePopups() {
    if (this.popups.length === 0) return [];
    const copy = this.popups.slice();
    this.popups.length = 0;
    return copy;
  }
}
