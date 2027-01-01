/**
 * Strict Bitmask Collision Layer Matrix:
 * - DEBRIS collides ONLY with ROAD & SOLID_HAZARD (never snags PLAYER, RIVAL, or TRAFFIC wheels!)
 * - GHOST_RECOVERY passes harmlessly through TRAFFIC & RIVAL while colliding with ROAD, RAMP & SOLID_HAZARD.
 */
export const CollisionLayer = {
  NONE:                 0,
  ROAD:                 1 << 0,
  RAMP_SURFACE:         1 << 1,
  SOLID_HAZARD:         1 << 2,
  DESTRUCTIBLE_TRIGGER: 1 << 3,
  ZONE_TRIGGER:         1 << 4,
  TRAFFIC:              1 << 5,
  RIVAL:                1 << 6,
  PLAYER:               1 << 7,
  DEBRIS:               1 << 8,
  // Legacy aliases for backward compatibility
  RAMP:                 1 << 1,
  DESTRUCTIBLE:         1 << 3
} as const;

export const COLLISION_MASKS = {
  DRIVING:
    CollisionLayer.ROAD |
    CollisionLayer.RAMP_SURFACE |
    CollisionLayer.SOLID_HAZARD |
    CollisionLayer.DESTRUCTIBLE_TRIGGER |
    CollisionLayer.ZONE_TRIGGER |
    CollisionLayer.TRAFFIC |
    CollisionLayer.RIVAL,

  WRECKED:
    CollisionLayer.ROAD |
    CollisionLayer.SOLID_HAZARD,

  GHOST_RECOVERY:
    CollisionLayer.ROAD |
    CollisionLayer.RAMP_SURFACE |
    CollisionLayer.SOLID_HAZARD |
    CollisionLayer.DESTRUCTIBLE_TRIGGER |
    CollisionLayer.ZONE_TRIGGER,

  /** Shattered crates, cones & detached bumpers ONLY hit road & solid walls — NEVER vehicle wheels! */
  DEBRIS:
    CollisionLayer.ROAD |
    CollisionLayer.SOLID_HAZARD
} as const;

export function maskCollidesWith(mask: number, layer: number): boolean {
  return (mask & layer) !== 0;
}
