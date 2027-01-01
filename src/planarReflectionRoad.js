import * as THREE from 'three';

/**
 * Real-time Planar Reflections on the PBR Wet Asphalt Road.
 * Renders the scene from a mirrored virtual camera across Y = planeY into a render target,
 * then blends the reflection into the wet road's MeshStandardMaterial using normal-map
 * distortion, Fresnel grazing angle, and puddle roughness masking.
 */
export class PlanarReflectionRoad {
  constructor(track, asphaltPBR, width = 512, height = 512) {
    this.planeY = 0.02;
    this.reflectionStrength = 0.62;

    this.renderTarget = new THREE.WebGLRenderTarget(width, height, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.HalfFloatType
    });

    this.virtualCamera = new THREE.PerspectiveCamera();
    this.textureMatrix = new THREE.Matrix4();

    // Shared uniforms updated every frame
    this.uniforms = {
      uReflectionMap: { value: this.renderTarget.texture },
      uTextureMatrix: { value: this.textureMatrix },
      uReflectionStrength: { value: this.reflectionStrength }
    };

    const roadGeom = track.createRoadGeometry(480);

    const roadMat = new THREE.MeshStandardMaterial({
      map: asphaltPBR.map,
      normalMap: asphaltPBR.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: asphaltPBR.roughnessMap,
      roughness: 1.0,
      metalness: 0.18
    });

    roadMat.onBeforeCompile = (shader) => {
      shader.uniforms.uReflectionMap = this.uniforms.uReflectionMap;
      shader.uniforms.uTextureMatrix = this.uniforms.uTextureMatrix;
      shader.uniforms.uReflectionStrength = this.uniforms.uReflectionStrength;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform mat4 uTextureMatrix;
          varying vec4 vReflectUv;
          varying vec3 vWorldPos;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vec4 wp = modelMatrix * vec4(transformed, 1.0);
          vWorldPos = wp.xyz;
          vReflectUv = uTextureMatrix * wp;`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uReflectionMap;
          uniform float uReflectionStrength;
          varying vec4 vReflectUv;
          varying vec3 vWorldPos;`
        )
        .replace(
          '#include <dithering_fragment>',
          `
          // Real-time Planar Reflection with PBR normal ripple & puddle roughness masking
          vec2 projUv = vReflectUv.xy / max(vReflectUv.w, 0.0001);
          // Subtle ripple distortion from asphalt normal map
          vec2 distort = normal.xz * (0.018 * roughnessFactor + 0.004);
          vec2 reflUv = clamp(projUv + distort, 0.002, 0.998);
          vec3 reflColor = texture2D(uReflectionMap, reflUv).rgb;

          // Schlick Fresnel grazing angle boost
          vec3 viewDirW = normalize(cameraPosition - vWorldPos);
          float ndotv = clamp(dot(vec3(0.0, 1.0, 0.0), viewDirW), 0.0, 1.0);
          float fresnel = 0.22 + 0.78 * pow(1.0 - ndotv, 3.2);

          // Glossy wet puddles (low roughnessFactor) reflect much more strongly than drier asphalt
          float wetnessMask = clamp(1.0 - roughnessFactor * 1.15, 0.12, 1.0);
          float reflMix = clamp(fresnel * wetnessMask * uReflectionStrength, 0.0, 0.92);

          gl_FragColor.rgb = mix(gl_FragColor.rgb, max(gl_FragColor.rgb, reflColor * 1.25), reflMix);
          #include <dithering_fragment>`
        );
    };

    this.mesh = new THREE.Mesh(roadGeom, roadMat);
    this.mesh.receiveShadow = false;
  }

  setStrength(val) {
    this.reflectionStrength = val;
    this.uniforms.uReflectionStrength.value = val;
  }

  /**
   * Renders the mirrored scene into the planar reflection render target.
   */
  update(renderer, scene, mainCamera) {
    if (this.reflectionStrength <= 0.01) return;

    const vCam = this.virtualCamera;
    vCam.fov = mainCamera.fov;
    vCam.aspect = mainCamera.aspect;
    vCam.near = mainCamera.near;
    vCam.far = mainCamera.far;
    vCam.updateProjectionMatrix();

    // Mirror camera position across horizontal plane Y = this.planeY
    vCam.position.copy(mainCamera.position);
    vCam.position.y = 2 * this.planeY - mainCamera.position.y;

    // Mirror look target across Y = this.planeY
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(mainCamera.quaternion);
    const target = mainCamera.position.clone().add(forward);
    target.y = 2 * this.planeY - target.y;

    // Mirror up vector
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(mainCamera.quaternion);
    up.y = -up.y;

    vCam.up.copy(up);
    vCam.lookAt(target);
    vCam.updateMatrixWorld();

    // Build projective texture matrix mapping world pos -> virtualCamera UV
    this.textureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    );
    this.textureMatrix.multiply(vCam.projectionMatrix);
    this.textureMatrix.multiply(vCam.matrixWorldInverse);

    // Hide road mesh during reflection pass to avoid self-reflection
    this.mesh.visible = false;

    const prevTarget = renderer.getRenderTarget();
    const prevXr = renderer.xr.enabled;
    renderer.xr.enabled = false;

    renderer.setRenderTarget(this.renderTarget);
    renderer.clear();
    renderer.render(scene, vCam);

    renderer.setRenderTarget(prevTarget);
    renderer.xr.enabled = prevXr;
    this.mesh.visible = true;
  }

  dispose() {
    this.renderTarget.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
