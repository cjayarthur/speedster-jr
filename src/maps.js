import * as THREE from 'three';

/**
 * 5 Distinct Playable Maps for SPEEDSTER JR:
 * 1. Midnight Expressway (Straight)
 * 2. Apex Neon Ring (Round)
 * 3. Canyon Switchback (Irregular)
 * 4. Harbor Crossover (Figure-8 / Industrial)
 * 5. Skyline District (Mixed Urban Street)
 */
export const MAP_DEFINITIONS = [
  {
    id: 'expressway',
    name: 'Midnight Expressway',
    tag: 'STRAIGHT',
    laps: 2,
    lengthLabel: '2.4 KM SPRINT',
    description: 'Ultra-fast multi-lane highway sprint with toll gates, cone work zones, overpass cliff drop, underpass tunnel & dense traffic.',
    closed: false,
    roadWidth: 26,
    theme: {
      skyTop: 0x03060c,
      skyMid: 0x0a1322,
      skyHorizon: 0x172436,
      fogColor: 0x080d16,
      fogDensity: 0.0028,
      lampWarm: 0xffb154,
      lampCool: 0xd2e8ff,
      tunnelLight: 0xffa84c,
      sceneryStyle: 'city'
    },
    buildPoints() {
      const pts = [];
      for (let i = 0; i <= 20; i++) {
        const f = i / 20;
        const z = THREE.MathUtils.lerp(80, -2320, f);
        // Gentle highway elevation dips + elevated overpass cliff drop around f=0.44..0.52!
        let y = 0;
        if (f > 0.34 && f < 0.48) {
          y = Math.sin(((f - 0.34) / 0.14) * Math.PI * 0.5) * 9.5;
        } else if (f >= 0.48 && f < 0.54) {
          // Dramatic cliff-drop transition down to lower highway deck
          y = THREE.MathUtils.lerp(9.5, 0, (f - 0.48) / 0.06);
        }
        pts.push(new THREE.Vector3(0, y, z));
      }
      return pts;
    },
    tunnels: [{ startT: 0.62, endT: 0.78, style: 'concrete' }],
    cliffZones: [{ startT: 0.47, endT: 0.53 }],
    dirtZones: [],
    ramps: [
      { t: 0.18, lateral: -5.5, type: 'flat' },
      { t: 0.32, lateral: 5.5, type: 'barrel' },
      { t: 0.47, lateral: 0.0, type: 'cliff_kicker' },
      { t: 0.84, lateral: -4.5, type: 'flat' }
    ],
    propClusters: [
      { t: 0.10, lateral: -7.5, propType: 'cone', count: 5, spacing: 6 },
      { t: 0.24, lateral: 0.0, propType: 'toll', count: 3, spacing: 0.1 },
      { t: 0.40, lateral: 6.5, propType: 'barricade', count: 3, spacing: 9 },
      { t: 0.68, lateral: -9.5, propType: 'bollard', count: 5, spacing: 10 },
      { t: 0.88, lateral: 7.0, propType: 'crate', count: 4, spacing: 7 }
    ],
    solidHazards: [
      { t: 0.24, lateral: -10.5, type: 'pillar' },
      { t: 0.24, lateral: 10.5, type: 'pillar' },
      { t: 0.70, lateral: 0.0, type: 'pillar' }
    ]
  },
  {
    id: 'apex_ring',
    name: 'Apex Neon Ring',
    tag: 'ROUND',
    laps: 3,
    lengthLabel: '1.9 KM SPEEDWAY',
    description: 'Continuous high-speed circular urban speedway built for sustained 200+ MPH velocity, long sweeping drifts & barrel-roll ramps.',
    closed: true,
    roadWidth: 28,
    theme: {
      skyTop: 0x040612,
      skyMid: 0x0d1530,
      skyHorizon: 0x1e2646,
      fogColor: 0x090e1c,
      fogDensity: 0.0024,
      lampWarm: 0x6ce8ff,
      lampCool: 0xffc066,
      tunnelLight: 0x70ecff,
      sceneryStyle: 'neon_ring'
    },
    buildPoints() {
      const pts = [];
      const count = 20;
      const rx = 310;
      const rz = 250;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.sin(a) * rx, 0, -Math.cos(a) * rz));
      }
      return pts;
    },
    tunnels: [{ startT: 0.46, endT: 0.56, style: 'neon' }],
    cliffZones: [],
    dirtZones: [],
    ramps: [
      { t: 0.14, lateral: 7.5, type: 'barrel' },
      { t: 0.36, lateral: -7.5, type: 'flat' },
      { t: 0.66, lateral: 7.5, type: 'barrel' },
      { t: 0.86, lateral: -7.0, type: 'flat' }
    ],
    propClusters: [
      { t: 0.08, lateral: -10.5, propType: 'barricade', count: 4, spacing: 8 },
      { t: 0.25, lateral: 10.5, propType: 'cone', count: 5, spacing: 7 },
      { t: 0.50, lateral: -10.0, propType: 'bollard', count: 5, spacing: 9 },
      { t: 0.76, lateral: 10.0, propType: 'glass', count: 3, spacing: 9 }
    ],
    solidHazards: [
      { t: 0.51, lateral: 0.0, type: 'pillar' }
    ]
  },
  {
    id: 'canyon',
    name: 'Canyon Switchback',
    tag: 'IRREGULAR',
    laps: 3,
    lengthLabel: '2.1 KM MOUNTAIN',
    description: 'Nevada red-rock mountain pass with tight hairpins, S-curves, dramatic cliff-jump drops, dirt shortcuts & a rock-bored echo tunnel.',
    closed: true,
    roadWidth: 23,
    theme: {
      skyTop: 0x0b0812,
      skyMid: 0x1e131e,
      skyHorizon: 0x3b201c,
      fogColor: 0x171014,
      fogDensity: 0.0026,
      lampWarm: 0xff9e44,
      lampCool: 0xffcf88,
      tunnelLight: 0xff9838,
      sceneryStyle: 'canyon'
    },
    buildPoints() {
      return [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 2, -140),
        new THREE.Vector3(85, 8, -250),
        new THREE.Vector3(230, 14, -290),   // High cliff ridge
        new THREE.Vector3(340, 14, -195),   // Cliff jump launch!
        new THREE.Vector3(355, 2, -60),     // Lower ravine landing road
        new THREE.Vector3(250, 0, 45),
        new THREE.Vector3(295, 4, 175),
        new THREE.Vector3(195, 6, 285),
        new THREE.Vector3(55, 3, 275),
        new THREE.Vector3(-85, 1, 210),
        new THREE.Vector3(-125, 0, 95)
      ];
    },
    tunnels: [{ startT: 0.68, endT: 0.83, style: 'rock' }],
    cliffZones: [{ startT: 0.30, endT: 0.38 }],
    dirtZones: [{ startT: 0.50, endT: 0.62 }],
    ramps: [
      { t: 0.16, lateral: 5.0, type: 'flat' },
      { t: 0.31, lateral: 0.0, type: 'cliff_kicker' },
      { t: 0.55, lateral: -4.5, type: 'barrel' },
      { t: 0.90, lateral: 4.5, type: 'flat' }
    ],
    propClusters: [
      { t: 0.11, lateral: -7.0, propType: 'sign', count: 4, spacing: 8 },
      { t: 0.24, lateral: 6.5, propType: 'fence', count: 3, spacing: 7 },
      { t: 0.52, lateral: -6.5, propType: 'fence', count: 4, spacing: 8 },
      { t: 0.74, lateral: 7.5, propType: 'bollard', count: 5, spacing: 9 }
    ],
    solidHazards: [
      { t: 0.42, lateral: -8.5, type: 'container' },
      { t: 0.75, lateral: -8.0, type: 'pillar' }
    ]
  },
  {
    id: 'harbor',
    name: 'Harbor Crossover',
    tag: 'FIGURE-8',
    laps: 3,
    lengthLabel: '2.0 KM DOCKYARD',
    description: 'Industrial figure-8 dockyard with shipping-container chicanes, crate bays, multi-tier deck drops, barrel rolls & central crossover.',
    closed: true,
    roadWidth: 24,
    theme: {
      skyTop: 0x040810,
      skyMid: 0x0c1726,
      skyHorizon: 0x1b2d3e,
      fogColor: 0x09111a,
      fogDensity: 0.0026,
      lampWarm: 0xffb84d,
      lampCool: 0x99dcff,
      tunnelLight: 0xffb84d,
      sceneryStyle: 'harbor'
    },
    buildPoints() {
      // Smooth Figure-8 with elevated upper crossover at center!
      const pts = [];
      const count = 24;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const x = Math.sin(a) * 260;
        const z = Math.sin(a * 2) * 165;
        // Elevate one pass of the center crossover for a clean 2-tier jump/bridge feel
        const y = (i >= 10 && i <= 14) ? Math.sin(((i - 10) / 4) * Math.PI) * 8.5 : 0;
        pts.push(new THREE.Vector3(x, y, z));
      }
      return pts;
    },
    tunnels: [{ startT: 0.72, endT: 0.82, style: 'concrete' }],
    cliffZones: [{ startT: 0.54, endT: 0.60 }],
    dirtZones: [{ startT: 0.20, endT: 0.30 }],
    ramps: [
      { t: 0.12, lateral: 5.5, type: 'barrel' },
      { t: 0.38, lateral: -5.0, type: 'flat' },
      { t: 0.52, lateral: 0.0, type: 'cliff_kicker' },
      { t: 0.88, lateral: 5.5, type: 'barrel' }
    ],
    propClusters: [
      { t: 0.06, lateral: -7.5, propType: 'crate', count: 5, spacing: 6 },
      { t: 0.26, lateral: 6.5, propType: 'crate', count: 5, spacing: 6 },
      { t: 0.44, lateral: -6.5, propType: 'barricade', count: 4, spacing: 8 },
      { t: 0.66, lateral: 7.0, propType: 'crate', count: 4, spacing: 7 }
    ],
    solidHazards: [
      { t: 0.18, lateral: -8.0, type: 'container' },
      { t: 0.32, lateral: 8.0, type: 'container' },
      { t: 0.77, lateral: 0.0, type: 'pillar' }
    ]
  },
  {
    id: 'skyline',
    name: 'Skyline District',
    tag: 'MIXED URBAN',
    laps: 3,
    lengthLabel: '1.8 KM STREET',
    description: 'Classic NFS/Asphalt downtown street circuit with glass plaza barriers, overpass kickers, waterfront sweepers & under-harbor tunnel.',
    closed: true,
    roadWidth: 24,
    theme: {
      skyTop: 0x03060e,
      skyMid: 0x0a1428,
      skyHorizon: 0x18263d,
      fogColor: 0x080e1a,
      fogDensity: 0.0028,
      lampWarm: 0xffb154,
      lampCool: 0xc2e6ff,
      tunnelLight: 0x8ceeff,
      sceneryStyle: 'city'
    },
    buildPoints() {
      return [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0, -165),
        new THREE.Vector3(55, 4, -285),
        new THREE.Vector3(195, 7, -325),
        new THREE.Vector3(320, 4, -255),
        new THREE.Vector3(365, 0, -125),
        new THREE.Vector3(305, 0, 5),
        new THREE.Vector3(215, 0, 68),
        new THREE.Vector3(255, 2, 185),
        new THREE.Vector3(180, 0, 295),
        new THREE.Vector3(45, 0, 305),
        new THREE.Vector3(-85, 0, 235),
        new THREE.Vector3(-125, 0, 120),
        new THREE.Vector3(-55, 0, 45)
      ];
    },
    tunnels: [{ startT: 0.56, endT: 0.72, style: 'neon' }],
    cliffZones: [{ startT: 0.24, endT: 0.29 }],
    dirtZones: [],
    ramps: [
      { t: 0.12, lateral: 5.5, type: 'flat' },
      { t: 0.24, lateral: -4.5, type: 'cliff_kicker' },
      { t: 0.44, lateral: 6.0, type: 'barrel' },
      { t: 0.84, lateral: -5.5, type: 'flat' }
    ],
    propClusters: [
      { t: 0.07, lateral: -7.5, propType: 'glass', count: 4, spacing: 8 },
      { t: 0.34, lateral: 7.5, propType: 'sign', count: 4, spacing: 8 },
      { t: 0.62, lateral: -8.5, propType: 'bollard', count: 5, spacing: 9 },
      { t: 0.64, lateral: 8.5, propType: 'bollard', count: 5, spacing: 9 },
      { t: 0.90, lateral: 6.5, propType: 'barricade', count: 3, spacing: 8 }
    ],
    solidHazards: [
      { t: 0.64, lateral: 0.0, type: 'pillar' },
      { t: 0.78, lateral: -9.0, type: 'container' }
    ]
  }
];

export function getBestTimeForMap(mapId) {
  try {
    const v = localStorage.getItem(`speedster_best_${mapId}`);
    return v ? parseFloat(v) : null;
  } catch {
    return null;
  }
}

export function saveBestTimeForMap(mapId, timeSec) {
  try {
    const prev = getBestTimeForMap(mapId);
    if (prev === null || timeSec < prev) {
      localStorage.setItem(`speedster_best_${mapId}`, String(timeSec));
      return true;
    }
  } catch {}
  return false;
}

/**
 * Runtime Track instance built from any MAP_DEFINITIONS entry.
 * Provides 3D elevation queries, tunnel detection, surface-type lookup,
 * closest-point projection, and road geometry generation.
 */
export class RaceTrack {
  constructor(mapDef) {
    this.def = mapDef;
    this.id = mapDef.id;
    this.name = mapDef.name;
    this.closed = mapDef.closed;
    this.roadWidth = mapDef.roadWidth;
    this.halfWidth = this.roadWidth / 2;
    this.laps = mapDef.laps;

    const pts = mapDef.buildPoints();
    this.curve = new THREE.CatmullRomCurve3(pts, this.closed, 'catmullrom', 0.45);
    this.totalLength = this.curve.getLength();

    this.sampleCount = 600;
    this.samples = [];
    const up = new THREE.Vector3(0, 1, 0);

    for (let i = 0; i < this.sampleCount; i++) {
      const t = this.closed ? (i / this.sampleCount) : (i / (this.sampleCount - 1));
      const point = this.curve.getPointAt(t);
      const tangent = this.curve.getTangentAt(t).normalize();
      const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
      if (right.lengthSq() < 0.01) right.set(1, 0, 0);
      this.samples.push({ t, point, tangent, right });
    }

    this.bounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
    for (const s of this.samples) {
      if (s.point.x < this.bounds.minX) this.bounds.minX = s.point.x;
      if (s.point.x > this.bounds.maxX) this.bounds.maxX = s.point.x;
      if (s.point.z < this.bounds.minZ) this.bounds.minZ = s.point.z;
      if (s.point.z > this.bounds.maxZ) this.bounds.maxZ = s.point.z;
    }
    // Pad narrow straightaway bounds for clean minimap rendering
    if (this.bounds.maxX - this.bounds.minX < 200) {
      this.bounds.minX -= 120;
      this.bounds.maxX += 120;
    }
  }

  getFrameAt(t) {
    const wt = this.closed ? (((t % 1) + 1) % 1) : THREE.MathUtils.clamp(t, 0, 0.9999);
    const point = this.curve.getPointAt(wt);
    const tangent = this.curve.getTangentAt(wt).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();
    if (right.lengthSq() < 0.01) right.set(1, 0, 0);
    return { point, tangent, right, t: wt };
  }

  getClosestSample(pos, hintIndex = -1) {
    let bestIdx = 0;
    let bestDistSq = Infinity;
    const n = this.sampleCount;

    // Fast O(1) local window search around last known sample index (cuts CPU work by ~95%!)
    if (hintIndex >= 0 && hintIndex < n) {
      const windowRadius = 18;
      for (let offset = -windowRadius; offset <= windowRadius; offset++) {
        const idx = this.closed ? ((hintIndex + offset + n) % n) : Math.max(0, Math.min(n - 1, hintIndex + offset));
        const p = this.samples[idx].point;
        const dx = pos.x - p.x;
        const dz = pos.z - p.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
      // If car teleported/respawned far away (> 45m), fall back to full track scan
      if (bestDistSq > 45 * 45) {
        bestDistSq = Infinity;
      }
    }

    if (bestDistSq === Infinity) {
      for (let i = 0; i < n; i++) {
        const p = this.samples[i].point;
        const dx = pos.x - p.x;
        const dz = pos.z - p.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
    }

    const s = this.samples[bestIdx];
    const relX = pos.x - s.point.x;
    const relZ = pos.z - s.point.z;
    const lateral = relX * s.right.x + relZ * s.right.z;

    return {
      index: bestIdx,
      t: s.t,
      point: s.point,
      tangent: s.tangent,
      right: s.right,
      lateral,
      groundY: s.point.y,
      dist: Math.sqrt(bestDistSq)
    };
  }

  distanceToRoad(x, z) {
    let bestDistSq = Infinity;
    for (let i = 0; i < this.sampleCount; i += 2) {
      const p = this.samples[i].point;
      const dx = x - p.x;
      const dz = z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) bestDistSq = dSq;
    }
    return Math.sqrt(bestDistSq);
  }

  isInTunnel(t) {
    for (const tun of this.def.tunnels) {
      if (t >= tun.startT && t <= tun.endT) return tun;
    }
    return null;
  }

  isInDirtZone(t) {
    for (const dz of this.def.dirtZones) {
      if (t >= dz.startT && t <= dz.endT) return true;
    }
    return false;
  }

  isInCliffZone(t) {
    for (const cz of this.def.cliffZones) {
      if (t >= cz.startT && t <= cz.endT) return true;
    }
    return false;
  }

  createRoadGeometry(segments = 420) {
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    const up = new THREE.Vector3(0, 1, 0);

    for (let i = 0; i <= segments; i++) {
      const t = this.closed ? ((i % segments) / segments) : (i / segments);
      const p = this.curve.getPointAt(t);
      const tangent = this.curve.getTangentAt(t).normalize();
      const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
      const roadUp = new THREE.Vector3().crossVectors(right, tangent).normalize();

      const leftEdge = p.clone().addScaledVector(right, -this.halfWidth);
      const rightEdge = p.clone().addScaledVector(right, this.halfWidth);

      positions.push(leftEdge.x, leftEdge.y + 0.02, leftEdge.z);
      positions.push(rightEdge.x, rightEdge.y + 0.02, rightEdge.z);
      normals.push(roadUp.x, roadUp.y, roadUp.z, roadUp.x, roadUp.y, roadUp.z);

      const v = i / segments;
      uvs.push(0, v, 1, v);

      if (i < segments) {
        const base = i * 2;
        indices.push(base, base + 1, base + 2);
        indices.push(base + 1, base + 3, base + 2);
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geom.setIndex(indices);
    return geom;
  }
}
