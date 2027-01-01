// ============================================================================
// SPEEDSTER JR — MASTER TUNABLE CONFIGURATION BLOCK
// Fine-tune Hellcat power, drift feel, camera FOV, Nitro grind economy,
// tunnel acoustics/adaptation, and AI/traffic density from this single file.
// ============================================================================

// --- 1. DODGE CHALLENGER SRT HELLCAT WIDEBODY DRIVETRAIN & HANDLING ---
export const HORSEPOWER = 717;                // 6.2L Supercharged HEMI V8 output (hp)
export const TORQUE_LB_FT = 656;              // Peak torque (lb-ft)
export const CURB_WEIGHT_KG = 2015;           // Heavy muscle coupe mass
export const DRIFT_SLIP_FACTOR = 0.86;        // Higher = easier to hold controllable slides
export const LAUNCH_WHEELSPIN_MPH = 38;       // Standstill launch wheelspin & fishtail zone
export const MAX_SPEED_NORMAL_MPH = 204;      // Standard top speed
export const MAX_SPEED_NOS_MPH = 242;         // Manual Nitro top speed
export const MAX_SPEED_PERFECT_NOS_MPH = 258; // Perfect Nitro pulse top speed
export const AERO_DOWNFORCE_FACTOR = 0.30;    // High-speed stability scaling > 150 mph
export const GEAR_THRESHOLDS_MPH = [0, 32, 54, 78, 106, 134, 162, 190, 260]; // ZF 8HP90 8-speed

export const SURFACE_GRIP = {
  dry: 1.00,
  wet: 0.85,
  dirt: 0.72,
  curb: 0.78,
  shoulder: 0.66
};

// --- 2. CAMERA, FOV & TUNNEL LIGHTING ---
export const BASE_FOV = 60;
export const MAX_SPEED_FOV = 82;
export const NOS_FOV_BOOST = 11;
export const PERFECT_NOS_FOV_BOOST = 16;
export const CAM_LAG_ACCEL = 1.65;
export const CAM_BRAKE_PUSH = 0.95;
export const CAM_DRIFT_SWING = 4.8;
export const CAM_ACTION_ROLL = 0.13;
export const SPEED_SHAKE_AMP = 0.095;
export const TUNNEL_EXIT_BLOOM_INTENSITY = 1.85; // Brief eye-adaptation exposure/bloom glare

// --- 3. MULTI-LAYERED AUDIO & TUNNEL ACOUSTICS ---
export const MASTER_AUDIO_GAIN = 0.30;
export const ENGINE_CORE_GAIN = 0.28;
export const SUPERCHARGER_GAIN = 0.088;
export const EXHAUST_POP_GAIN = 0.38;
export const SHIFT_THUD_GAIN = 0.42;
export const TIRE_SCRUB_GAIN = 0.24;
export const WIND_WHOOSH_GAIN = 0.14;
export const OPEN_REVERB_WET_MIX = 0.12;
export const TUNNEL_REVERB_WET_MIX = 0.62;    // Tight slap-back metallic echo inside tunnels

// --- 4. GRIND-BASED NITRO ECONOMY & STRICTLY MANUAL-TAP CONTROLS ---
export const AUTO_NITRO = false;              // Strictly manual-tap only!
export const NITRO_MAX = 100;
export const NITRO_MIN_ACTIVATE = 20;         // Minimum 20% fuel required to ignite Nitro
export const NITRO_DRAIN_RATE = 24.0;         // Fuel drained per second on standard Nitro
export const NITRO_PERFECT_DRAIN_RATE = 32.0; // Fuel drained per second during Perfect Nitro
export const NITRO_PROP_SMALL = 3.2;          // Cone, bollard, crate, street sign (+2.5..+4)
export const NITRO_PROP_MEDIUM = 6.0;         // Barricade, glass barrier, toll arm, fence (+5..+7)
export const NITRO_NEAR_MISS = 4.0;           // Civilian traffic high-speed near-miss
export const NITRO_DRIFT_PER_SEC = 5.0;       // Sustained clean drift slow trickle (+4..+6/sec)
export const CLIFF_AIRTIME_NITRO_PER_SEC = 7.5; // Scaled airtime reward (+6..+12 on clean landing)
export const BARREL_ROLL_NITRO_REWARD = 10.0; // Clean 360-degree barrel-roll landing
export const KNOCKDOWN_NITRO_REWARD = 11.0;   // AI Rival Knockdown (+10..+12)
export const COMBO_WINDOW_SEC = 2.5;          // Chain distinct actions within 2.5s
export const COMBO_MAX_MULT = 1.5;            // Anti-cheese combo cap (max 1.5x)
export const CLUSTER_NITRO_CAP = 14.0;        // Max Nitro earnable from a single prop cluster

// --- 5. AI RIVALS & CIVILIAN TRAFFIC ---
export const AI_RIVAL_COUNT = 6;              // 5 to 7 competitive AI rivals
export const TRAFFIC_COUNT = 10;              // Moving civilian sedans, vans & box trucks
export const NEAR_MISS_DIST = 4.2;            // Meters for near-miss trigger
export const NEAR_MISS_MIN_MPH = 70;          // Minimum speed for near-miss reward
