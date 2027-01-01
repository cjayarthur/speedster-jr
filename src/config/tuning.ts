// ============================================================================
// SPEEDSTER JR — UNIFIED TUNING & RESPAWN RECOVERY CONSTANTS
// ============================================================================
export * from '../config.js';

// --- RESPAWN & TRACK RECOVERY SYSTEM CONSTANTS ---
export const WRECK_IMPULSE_THRESHOLD = 16.5;     // Min steep-angle frontal impact speed (m/s) to wreck
export const WRECK_HOLD_SEC = 1.3;               // Camera hold on wreck before snapping to recovery
export const UPSIDE_DOWN_UP_Y_THRESHOLD = 0.25;  // Chassis local-up Y threshold for inverted car
export const UPSIDE_DOWN_TIMEOUT_SEC = 1.5;      // Seconds inverted before triggering wreck
export const KILL_PLANE_OFFSET = -25.0;          // Meters below trackFloorY before OOB fall wreck

export const STUCK_SPEED_THRESHOLD = 2.5;        // m/s below which throttle-held car counts as stuck
export const STUCK_TIMEOUT_SEC = 2.7;            // Seconds immobile before automatic stuck recovery
export const MANUAL_RESET_COOLDOWN_SEC = 3.0;    // Cooldown on manual R / HUD Reset button

export const WRONG_WAY_DOT_THRESHOLD = -0.35;    // dot(velocityDir, splineTangent) threshold
export const WRONG_WAY_WARN_SEC = 1.0;           // Seconds backward before flashing WRONG WAY banner
export const WRONG_WAY_RESPAWN_SEC = 3.0;        // Seconds backward before auto forward respawn
export const WRONG_WAY_MAX_DIST = 45.0;          // Meters traveled backward before auto respawn

export const RESPAWN_GHOST_SEC = 2.5;            // Post-respawn ghost invulnerability duration
export const RESPAWN_ROLLING_SPEED = 38.0;       // Snappy rolling start speed in MPH (~35-40 mph)
export const SAFE_SPLINE_FALLBACK_OFFSET = 0.018;// Spline t fallback if wrecked near cliff/pillar
export const RESPAWN_ELEVATION_OFFSET = 0.35;    // +0.35m drop so 4-wheel suspension settles cleanly
export const WRECK_NITRO_PENALTY = 0.0;          // Preserves banked Nitro by default (0 penalty)
