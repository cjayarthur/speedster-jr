import * as THREE from 'three';
import { TUNING } from '../config/tuning';

export type KnockdownReason = 'WALL_SLAM' | 'NITRO_RAM' | 'PIT_MANEUVER';

export interface KnockdownResult {
  reason: KnockdownReason;
  nitroReward: number;
  hudTitle: string;
}

/**
 * AI Rival Knockdown & Smooth Tactical Slow-Mo Pulse Controller:
 * - Tracks Wall Slams, Nitro Rams & PIT Maneuvers with per-rival cooldowns
 * - Drives a smooth 0.35x slow-motion enter -> hold -> cubic ease-out time scale
 * - Tracks total race Takedown count for the reactive HUD
 */
export class KnockdownSystem {
  public takedownCount = 0;

  private elapsedSec = 0;
  private slomoActive = false;
  private slomoTimer = 0;
  private currentTimeScale = 1.0;
  private readonly rivalCooldowns = new Map<string, number>();

  public reset(): void {
    this.takedownCount = 0;
    this.slomoActive = false;
    this.slomoTimer = 0;
    this.currentTimeScale = 1.0;
    this.rivalCooldowns.clear();
  }

  public update(rawDt: number): number {
    this.elapsedSec += rawDt;
    if (!this.slomoActive) {
      this.currentTimeScale = 1.0;
      return rawDt;
    }

    this.slomoTimer += rawDt;
    const {
      KNOCKDOWN_SLOMO_SCALE: minScale,
      KNOCKDOWN_SLOMO_ENTER_SEC: enterSec,
      KNOCKDOWN_SLOMO_HOLD_SEC: holdSec,
      KNOCKDOWN_SLOMO_EXIT_SEC: exitSec
    } = TUNING;

    if (this.slomoTimer < enterSec) {
      const t = this.slomoTimer / enterSec;
      this.currentTimeScale = THREE.MathUtils.lerp(1.0, minScale, t * t);
    } else if (this.slomoTimer < enterSec + holdSec) {
      this.currentTimeScale = minScale;
    } else if (this.slomoTimer < enterSec + holdSec + exitSec) {
      const t = (this.slomoTimer - enterSec - holdSec) / exitSec;
      this.currentTimeScale = THREE.MathUtils.lerp(minScale, 1.0, 1 - Math.pow(1 - t, 3));
    } else {
      this.slomoActive = false;
      this.slomoTimer = 0;
      this.currentTimeScale = 1.0;
    }

    return rawDt * this.currentTimeScale;
  }

  public triggerKnockdown(rivalId: string, reason: KnockdownReason): KnockdownResult | null {
    if (this.elapsedSec < (this.rivalCooldowns.get(rivalId) ?? 0)) return null;
    this.rivalCooldowns.set(rivalId, this.elapsedSec + TUNING.KNOCKDOWN_COOLDOWN_SEC);

    this.takedownCount += 1;
    this.slomoActive = true;
    this.slomoTimer = 0;

    const nitroReward =
      reason === 'PIT_MANEUVER'
        ? TUNING.ASSISTED_PIT_NITRO_REWARD
        : TUNING.KNOCKDOWN_NITRO_REWARD;

    const titles: Record<KnockdownReason, string> = {
      WALL_SLAM: 'WALL SLAM KNOCKDOWN!',
      NITRO_RAM: 'NITRO TAKEDOWN!',
      PIT_MANEUVER: 'PIT KNOCKDOWN!'
    };

    return {
      reason,
      nitroReward,
      hudTitle: titles[reason]
    };
  }
}
