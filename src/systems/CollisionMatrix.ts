/**
 * Bitmask Collision Layer System controlling what each vehicle state collides with.
 * During GHOST_RECOVERY, the vehicle passes harmlessly through TRAFFIC and RIVAL
 * while still colliding normally with ROAD, RAMP, and SOLID_HAZARD walls.
 */
export const CollisionLayer = {
  NONE:         0,
  ROAD:         1 << 0, // 1
  RAMP:         1 << 1, // 2
  SOLID_HAZARD: 1 << 2, // 4
  DESTRUCTIBLE: 1 << 3, // 8
  TRAFFIC:      1 << 4, // 16
  RIVAL:        1 << 5, // 32
  PLAYER:       1 << 6  // 64
} as const;

export const COLLISION_MASKS = {
  /** Standard active racing mask: collides with everything */
  DRIVING:
    CollisionLayer.ROAD |
    CollisionLayer.RAMP |
    CollisionLayer.SOLID_HAZARD |
    CollisionLayer.DESTRUCTIBLE |
    CollisionLayer.TRAFFIC |
    CollisionLayer.RIVAL,

  /** Wrecked hull mask: interacts only with static world geometry */
  WRECKED:
    CollisionLayer.ROAD |
    CollisionLayer.SOLID_HAZARD,

  /**
   * Post-respawn ghost invulnerability mask (RESPAWN_GHOST_SEC):
   * Passes harmlessly through TRAFFIC and RIVAL vehicles while still
   * colliding normally with ROAD, RAMP, DESTRUCTIBLE, and SOLID_HAZARD walls.
   */
  GHOST_RECOVERY:
    CollisionLayer.ROAD |
    CollisionLayer.RAMP |
    CollisionLayer.SOLID_HAZARD |
    CollisionLayer.DESTRUCTIBLE
} as const;

export function maskCollidesWith(mask: number, layer: number): boolean {
  return (mask & layer) !== 0;
}
