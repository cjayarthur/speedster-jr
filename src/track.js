import * as THREE from 'three';

/**
 * Laser-Straight 2.4 km Midnight Urban Highway / Drag Strip.
 * Runs straight along -Z from z = +80 to z = -2320 (flat Y = 0 for crisp planar reflections),
 * with seamless wrap-around at the far end so you can run 1/4-mile pulls or flat-out 255 MPH top-speed runs!
 */
export class StreetTrack {
  constructor() {
    this.roadWidth = 26;
    this.halfWidth = this.roadWidth / 2;
    this.startZ = 80;
    this.endZ = -2320;
    this.totalLength = this.startZ - this.endZ; // 2400 meters straight!

    const pts = [];
    const numCtrl = 16;
    for (let i = 0; i <= numCtrl; i++) {
      const f = i / numCtrl;
      pts.push(new THREE.Vector3(0, 0, THREE.MathUtils.lerp(this.startZ, this.endZ, f)));
    }

    this.curve = new THREE.CatmullRomCurve3(pts, false);

    // Dense sample table for physics, AI, and minimap
    this.sampleCount = 400;
    this.samples = [];
    const tangent = new THREE.Vector3(0, 0, -1);
    const right = new THREE.Vector3(1, 0, 0);

    for (let i = 0; i < this.sampleCount; i++) {
      const t = i / (this.sampleCount - 1);
      const z = THREE.MathUtils.lerp(this.startZ, this.endZ, t);
      this.samples.push({
        t,
        point: new THREE.Vector3(0, 0, z),
        tangent: tangent.clone(),
        right: right.clone()
      });
    }

    // Minimap bounds (padded horizontally so the straight strip centers cleanly)
    this.bounds = {
      minX: -120,
      maxX: 120,
      minZ: this.endZ,
      maxZ: this.startZ
    };
  }

  getFrameAt(t) {
    const wt = ((t % 1) + 1) % 1;
    const z = THREE.MathUtils.lerp(this.startZ, this.endZ, wt);
    return {
      point: new THREE.Vector3(0, 0, z),
      tangent: new THREE.Vector3(0, 0, -1),
      right: new THREE.Vector3(1, 0, 0),
      t: wt
    };
  }

  /**
   * Analytic O(1) closest point on the straight highway!
   */
  getClosestSample(pos) {
    const clampedZ = THREE.MathUtils.clamp(pos.z, this.endZ, this.startZ);
    const t = (this.startZ - clampedZ) / this.totalLength;
    return {
      index: Math.floor(t * (this.sampleCount - 1)),
      t,
      point: new THREE.Vector3(0, 0, clampedZ),
      tangent: new THREE.Vector3(0, 0, -1),
      right: new THREE.Vector3(1, 0, 0),
      lateral: pos.x,
      dist: Math.abs(pos.x)
    };
  }

  /**
   * O(1) distance from any XZ point to the straight highway centerline.
   */
  distanceToRoad(x, z) {
    if (z <= this.startZ && z >= this.endZ) return Math.abs(x);
    const dz = z > this.startZ ? (z - this.startZ) : (this.endZ - z);
    return Math.hypot(x, dz);
  }

  /**
   * Builds the flat straight asphalt highway ribbon at Y = 0.02.
   */
  createRoadGeometry(segments = 240) {
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i <= segments; i++) {
      const f = i / segments;
      const z = THREE.MathUtils.lerp(this.startZ, this.endZ, f);

      positions.push(-this.halfWidth, 0.02, z);
      positions.push(this.halfWidth, 0.02, z);
      normals.push(0, 1, 0, 0, 1, 0);
      uvs.push(0, f, 1, f);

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

  /**
   * Builds realistic wet concrete raised roadside curbs along both straight edges.
   */
  createNeonCurbMeshes() {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: 0x2a303a,
      roughness: 0.42,
      metalness: 0.15
    });

    const curbW = 1.15;
    const curbGeom = new THREE.BoxGeometry(curbW, 0.16, this.totalLength);
    const midZ = (this.startZ + this.endZ) * 0.5;

    const leftCurb = new THREE.Mesh(curbGeom, mat);
    leftCurb.position.set(-(this.halfWidth + curbW * 0.5), 0.08, midZ);
    const rightCurb = new THREE.Mesh(curbGeom, mat);
    rightCurb.position.set(this.halfWidth + curbW * 0.5, 0.08, midZ);

    group.add(leftCurb, rightCurb);
    return group;
  }

  /**
   * Builds the Ventura Bay overhead steel highway gantries at the Start & Finish lines.
   */
  createStartGantry() {
    const root = new THREE.Group();

    const makeGantry = (zPos, titleText, subText) => {
      const group = new THREE.Group();
      group.position.set(0, 0, zPos);

      const steelMat = new THREE.MeshStandardMaterial({
        color: 0x242a34,
        metalness: 0.85,
        roughness: 0.32
      });

      const span = this.roadWidth + 3.4;
      const pillarGeom = new THREE.BoxGeometry(0.95, 10.6, 1.2);
      const leftPillar = new THREE.Mesh(pillarGeom, steelMat);
      leftPillar.position.set(-span / 2, 5.3, 0);
      const rightPillar = new THREE.Mesh(pillarGeom, steelMat);
      rightPillar.position.set(span / 2, 5.3, 0);

      const beam = new THREE.Mesh(new THREE.BoxGeometry(span + 1.2, 1.6, 1.3), steelMat);
      beam.position.set(0, 9.6, 0);

      const signCanvas = document.createElement('canvas');
      signCanvas.width = 512;
      signCanvas.height = 128;
      const sCtx = signCanvas.getContext('2d');
      sCtx.fillStyle = '#0d3b2e';
      sCtx.fillRect(0, 0, 512, 128);
      sCtx.strokeStyle = '#d8e4e0';
      sCtx.lineWidth = 6;
      sCtx.strokeRect(8, 8, 496, 112);
      sCtx.fillStyle = '#eef6f2';
      sCtx.font = 'bold 40px sans-serif';
      sCtx.textAlign = 'center';
      sCtx.fillText(titleText, 256, 62);
      sCtx.font = 'bold 26px sans-serif';
      sCtx.fillStyle = '#ffd27a';
      sCtx.fillText(subText, 256, 102);

      const signTex = new THREE.CanvasTexture(signCanvas);
      signTex.colorSpace = THREE.SRGBColorSpace;
      const signMesh = new THREE.Mesh(
        new THREE.BoxGeometry(12.2, 2.5, 0.2),
        new THREE.MeshStandardMaterial({
          map: signTex,
          emissiveMap: signTex,
          emissive: 0xffffff,
          emissiveIntensity: 0.48,
          roughness: 0.35
        })
      );
      signMesh.position.set(0, 9.6, 0.78);

      const lampMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffe4b5,
        emissiveIntensity: 3.2
      });
      for (const lx of [-4.2, 0, 4.2]) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, 0.25), lampMat);
        lamp.position.set(lx, 8.2, 0.9);
        group.add(lamp);
      }

      const lineMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(this.roadWidth - 2.2, 1.5),
        new THREE.MeshStandardMaterial({
          color: 0xd0d8e0,
          roughness: 0.35,
          transparent: true,
          opacity: 0.68
        })
      );
      lineMesh.rotation.x = -Math.PI / 2;
      lineMesh.position.y = 0.036;

      group.add(leftPillar, rightPillar, beam, signMesh, lineMesh);
      return group;
    };

    root.add(makeGantry(0, 'VENTURA BAY  •  DRAG STRIP', 'START LINE  —  2.4 KM STRAIGHT'));
    root.add(makeGantry(-1150, 'MIDWAY SPEED TRAP', 'HALFWAY MARK  —  FULL THROTTLE'));
    root.add(makeGantry(-2260, 'VENTURA BAY  •  FINISH', 'CHECKERED LINE  —  HIGHWAY LOOP'));
    return root;
  }
}
