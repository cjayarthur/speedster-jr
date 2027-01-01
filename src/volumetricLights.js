import * as THREE from 'three';

/**
 * Custom GLSL Volumetric Light Cone Shader supporting both single meshes and InstancedMesh.
 * Features view-angle Fresnel edge softening, longitudinal attenuation, and subtle animated mist.
 */
function createVolumetricMaterial({ color = 0x88eeff, opacity = 0.24, isInstanced = false } = {}) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
      uIntensity: { value: 1.0 },
      uTime: { value: 0.0 }
    },
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec2 vUv;
      varying vec3 vInstanceColor;

      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING_COLOR
          vInstanceColor = instanceColor;
        #else
          vInstanceColor = vec3(1.0);
        #endif

        vec4 mvPosition;
        #ifdef USE_INSTANCING
          mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        #else
          mvPosition = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
        #endif

        vViewPos = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uIntensity;
      uniform float uTime;

      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec2 vUv;
      varying vec3 vInstanceColor;

      void main() {
        vec3 viewDir = normalize(vViewPos);
        // Soft radial falloff at cone silhouette edges
        float edgeFade = pow(abs(dot(normalize(vNormalView), viewDir)), 1.65);

        // Longitudinal fade: bright near emitter (vUv.y = 1), softly fading to ground (vUv.y = 0)
        float lenFade = smoothstep(0.0, 0.85, vUv.y) * smoothstep(1.0, 0.92, vUv.y);

        // Subtle animated atmospheric mist shimmer
        float mist = 0.88 + 0.12 * sin(vUv.y * 14.0 - uTime * 2.2 + vUv.x * 6.2831);

        float alpha = edgeFade * lenFade * mist * uOpacity * uIntensity;
        vec3 col = uColor * vInstanceColor;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    defines: isInstanced ? { USE_INSTANCING: '', USE_INSTANCING_COLOR: '' } : {}
  });
}

/**
 * Builds the scene's volumetric lighting system:
 * 1. Instanced volumetric light cones beneath every streetlamp
 * 2. Sweeping midnight skyline searchlights
 * 3. Factory method for car twin headlight volumetric beams
 */
export class VolumetricLightsManager {
  constructor(scene, lampPositions) {
    this.materials = [];
    this.searchlights = [];
    this.intensity = 1.0;

    // 1. Instanced Streetlamp Volumetric Rain-Mist Cones (warm sodium-amber & cool highway haze)
    const coneHeight = 9.5;
    const coneRadius = 5.4;
    const coneGeom = new THREE.CylinderGeometry(0.32, coneRadius, coneHeight, 18, 1, true);
    const lampConeMat = createVolumetricMaterial({
      color: 0xffffff,
      opacity: 0.105,
      isInstanced: true
    });
    this.materials.push(lampConeMat);

    const lampCones = new THREE.InstancedMesh(coneGeom, lampConeMat, lampPositions.length);
    lampCones.frustumCulled = false;

    const dummy = new THREE.Object3D();
    const c = new THREE.Color();
    for (let i = 0; i < lampPositions.length; i++) {
      const lp = lampPositions[i];
      dummy.position.set(lp.position.x, lp.position.y - coneHeight * 0.5, lp.position.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lampCones.setMatrixAt(i, dummy.matrix);
      c.setHex(lp.color);
      lampCones.setColorAt(i, c);
    }
    lampCones.instanceMatrix.needsUpdate = true;
    if (lampCones.instanceColor) lampCones.instanceColor.needsUpdate = true;
    scene.add(lampCones);

    // 2. Subtle Distant City Sky Glow / Atmospheric Mist Shafts (realistic overcast night haze)
    const beamConfigs = [
      { pos: [110, 0, -140], color: 0x6ea0c8, speed: 0.12, phase: 0.0 },
      { pos: [260, 0, -50], color: 0xc89a68, speed: 0.10, phase: 1.7 }
    ];

    const skyBeamGeom = new THREE.CylinderGeometry(28, 3.0, 240, 20, 1, true);
    skyBeamGeom.translate(0, 120, 0);

    for (const cfg of beamConfigs) {
      const mat = createVolumetricMaterial({ color: cfg.color, opacity: 0.045 });
      this.materials.push(mat);
      const mesh = new THREE.Mesh(skyBeamGeom, mat);
      mesh.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
      scene.add(mesh);
      this.searchlights.push({ mesh, speed: cfg.speed, phase: cfg.phase });
    }
  }

  /**
   * Creates twin volumetric headlight beams to attach to a car chassis.
   */
  createHeadlightCones(color = 0xc8f4ff, length = 18, radius = 2.6) {
    const group = new THREE.Group();
    const geom = new THREE.CylinderGeometry(0.18, radius, length, 16, 1, true);
    // Orient cylinder along +Z (forward in car local space)
    geom.rotateX(Math.PI / 2);
    geom.translate(0, 0, length * 0.5);

    const mat = createVolumetricMaterial({ color, opacity: 0.22 });
    this.materials.push(mat);

    const leftBeam = new THREE.Mesh(geom, mat);
    leftBeam.position.set(-0.68, 0.58, 2.05);
    leftBeam.rotation.x = 0.04; // slight downward tilt onto wet road

    const rightBeam = new THREE.Mesh(geom, mat);
    rightBeam.position.set(0.68, 0.58, 2.05);
    rightBeam.rotation.x = 0.04;

    group.add(leftBeam, rightBeam);
    return group;
  }

  setIntensity(val) {
    this.intensity = val;
    for (const m of this.materials) {
      m.uniforms.uIntensity.value = val;
    }
  }

  update(elapsedTime) {
    for (const m of this.materials) {
      m.uniforms.uTime.value = elapsedTime;
    }
    for (const s of this.searchlights) {
      s.mesh.rotation.z = Math.sin(elapsedTime * s.speed + s.phase) * 0.42;
      s.mesh.rotation.x = Math.cos(elapsedTime * s.speed * 0.8 + s.phase) * 0.28;
    }
  }
}
