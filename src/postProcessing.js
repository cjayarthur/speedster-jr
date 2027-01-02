import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * NFS-inspired Color Grading Presets (Lift / Gamma / Gain + Saturation + Contrast)
 */
export const COLOR_GRADE_PRESETS = {
  midnight: {
    name: 'Ventura Bay (NFS 2015)',
    lift: new THREE.Vector3(-0.015, 0.006, 0.018),    // Cool rainy slate-teal shadows
    gamma: new THREE.Vector3(0.99, 1.00, 1.02),
    gain: new THREE.Vector3(1.06, 1.01, 0.95),        // Warm sodium-vapor amber highlights
    contrast: 1.12,
    saturation: 0.96,                                 // Realistic grounded filmic saturation
    exposure: 1.10
  },
  underground: {
    name: 'Underground 2',
    lift: new THREE.Vector3(0.015, 0.008, -0.015),    // Warm sodium-vapor amber shadows
    gamma: new THREE.Vector3(1.04, 1.01, 0.94),
    gain: new THREE.Vector3(1.12, 1.04, 0.92),
    contrast: 1.12,
    saturation: 1.22,
    exposure: 1.06
  },
  heat: {
    name: 'Miami Heat',
    lift: new THREE.Vector3(0.035, -0.01, 0.055),     // Purple/synthwave shadows
    gamma: new THREE.Vector3(1.05, 0.95, 1.06),
    gain: new THREE.Vector3(1.14, 0.98, 1.10),
    contrast: 1.10,
    saturation: 1.32,
    exposure: 1.10
  },
  cyber: {
    name: 'Cyber Crisp',
    lift: new THREE.Vector3(-0.025, 0.005, 0.025),
    gamma: new THREE.Vector3(0.96, 1.02, 1.05),
    gain: new THREE.Vector3(1.04, 1.06, 1.10),
    contrast: 1.16,
    saturation: 1.10,
    exposure: 1.12
  }
};

const ColorGradingShader = {
  uniforms: {
    tDiffuse: { value: null },
    uExposure: { value: 1.10 },
    uContrast: { value: 1.12 },
    uSaturation: { value: 0.96 },
    uLift: { value: COLOR_GRADE_PRESETS.midnight.lift.clone() },
    uGamma: { value: COLOR_GRADE_PRESETS.midnight.gamma.clone() },
    uGain: { value: COLOR_GRADE_PRESETS.midnight.gain.clone() },
    uVignette: { value: 0.34 },
    uChromaticAberration: { value: 0.0016 },
    uCrashFlash: { value: 0.0 },
    uTime: { value: 0.0 },
    uSpeedNorm: { value: 0.0 },
    uRadialBlur: { value: 0.0 },
    uMobileFast: { value: 0.0 }
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uExposure;
    uniform float uContrast;
    uniform float uSaturation;
    uniform vec3 uLift;
    uniform vec3 uGamma;
    uniform vec3 uGain;
    uniform float uVignette;
    uniform float uChromaticAberration;
    uniform float uCrashFlash;
    uniform float uTime;
    uniform float uSpeedNorm;
    uniform float uRadialBlur;
    uniform float uMobileFast;

    varying vec2 vUv;

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    // NFS 2015 Camera Lens Water Droplet Refraction Layer
    vec2 rainDropsLayer(vec2 uv, float t) {
      vec2 aspect = vec2(1.77, 1.0);
      vec2 st = uv * aspect * vec2(6.5, 4.2);
      vec2 id = floor(st);
      vec2 gv = fract(st) - 0.5;
      float n = hash21(id);
      float dropTime = fract(t * (0.18 + n * 0.14) + n);
      float x = (n - 0.5) * 0.65;
      float y = 0.42 - dropTime * 0.85;
      vec2 d = gv - vec2(x, y);
      float dist = length(d * vec2(1.0, 0.72));
      float fade = smoothstep(0.0, 0.15, dropTime) * smoothstep(1.0, 0.65, dropTime);
      float mask = smoothstep(0.11, 0.03, dist) * fade;
      return d * mask * 0.14;
    }

    // ACES Filmic Tone Mapping Curve
    vec3 acesFilm(vec3 x) {
      float a = 2.51;
      float b = 0.03;
      float c = 2.43;
      float d = 0.59;
      float e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    void main() {
      vec2 dir = vUv - vec2(0.5);
      float dist = length(dir);
      vec2 uv = vUv;

      // Skip expensive raindrop refraction & 5-tap radial blur on mobile GPUs for silky 60 FPS!
      if (uMobileFast < 0.5) {
        float edgeMask = smoothstep(0.18, 0.58, dist);
        vec2 dropOffset = rainDropsLayer(vUv, uTime) * edgeMask * (0.75 + uSpeedNorm * 0.55);
        uv = clamp(vUv + dropOffset, 0.002, 0.998);
      }

      vec2 offset = dir * dist * uChromaticAberration;
      float r = texture2D(tDiffuse, uv + offset).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, uv - offset).b;
      vec3 col = vec3(r, g, b);

      if (uMobileFast < 0.5 && uRadialBlur > 0.001) {
        float periph = smoothstep(0.22, 0.72, dist);
        vec2 stepVec = dir * (uRadialBlur * periph);
        vec3 acc = col * 0.40;
        acc += texture2D(tDiffuse, clamp(uv - stepVec * 0.5, 0.002, 0.998)).rgb * 0.24;
        acc += texture2D(tDiffuse, clamp(uv - stepVec * 1.0, 0.002, 0.998)).rgb * 0.16;
        acc += texture2D(tDiffuse, clamp(uv - stepVec * 1.6, 0.002, 0.998)).rgb * 0.12;
        acc += texture2D(tDiffuse, clamp(uv - stepVec * 2.3, 0.002, 0.998)).rgb * 0.08;
        col = acc;
      }

      // Exposure & ACES Filmic Tone Mapping
      col *= uExposure;
      col = acesFilm(col);

      // Lift / Gamma / Gain Color Grading
      col = max(col + uLift * (1.0 - col), 0.0);
      col = pow(col, 1.0 / max(uGamma, vec3(0.01)));
      col *= uGain;

      // Contrast around mid-gray
      col = (col - 0.5) * uContrast + 0.5;

      // Saturation
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);

      // Cinematic Vignette + Subtle NFS 2015 Film Grain + Impact Edge Flash
      float vig = smoothstep(0.95, 0.25, dist);
      col *= mix(1.0 - uVignette, 1.0, vig);
      float grain = (hash21(vUv * 420.0 + fract(uTime)) - 0.5) * 0.028;
      col += grain;
      col += vec3(0.85, 0.16, 0.08) * uCrashFlash * smoothstep(0.2, 0.85, dist);

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `
};

/**
 * Composes RenderPass -> UnrealBloomPass (Emissive Bloom) -> Custom ColorGradingPass.
 */
export class PostProcessingPipeline {
  constructor(renderer, scene, camera, isMobile = false) {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.isMobile = isMobile;

    this.composer = new EffectComposer(renderer);
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    // AAA Half-Resolution Bloom on ALL devices (bloom is a soft glow — looks 100% identical, 75% less GPU fillrate!)
    const bloomScale = isMobile ? 0.42 : 0.50;
    const bloomW = Math.max(256, Math.floor(width * bloomScale));
    const bloomH = Math.max(144, Math.floor(height * bloomScale));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(bloomW, bloomH),
      0.52,
      0.42,
      1.05
    );
    this.composer.addPass(this.bloomPass);

    this.gradePass = new ShaderPass(ColorGradingShader);
    this.gradePass.uniforms.uMobileFast.value = isMobile ? 1.0 : 0.0;
    this.composer.addPass(this.gradePass);

    this.baseExposure = 1.10;
    this.baseBloomStrength = 0.52;
  }

  applyPreset(presetKey) {
    const p = COLOR_GRADE_PRESETS[presetKey];
    if (!p) return;
    this.gradePass.uniforms.uLift.value.copy(p.lift);
    this.gradePass.uniforms.uGamma.value.copy(p.gamma);
    this.gradePass.uniforms.uGain.value.copy(p.gain);
    this.gradePass.uniforms.uContrast.value = p.contrast;
    this.gradePass.uniforms.uSaturation.value = p.saturation;
    this.gradePass.uniforms.uExposure.value = p.exposure;
  }

  setBloomStrength(val) {
    this.baseBloomStrength = val;
    this.bloomPass.strength = val;
  }

  setExposure(val) {
    this.baseExposure = val;
    this.gradePass.uniforms.uExposure.value = val;
  }

  setSaturation(val) {
    this.gradePass.uniforms.uSaturation.value = val;
  }

  setDynamicFeedback(nitroFactor, crashFactor, elapsed = 0, speedNorm = 0, accelIntensity = 0, tunnelExitGlare = 0) {
    // Boost chromatic aberration & peripheral radial motion blur during hard acceleration, high speed & NOS!
    this.gradePass.uniforms.uChromaticAberration.value =
      0.0014 + speedNorm * 0.0028 + accelIntensity * 0.0055 + nitroFactor * 0.014 + crashFactor * 0.028;
    this.gradePass.uniforms.uCrashFlash.value = crashFactor * 0.65;
    this.gradePass.uniforms.uTime.value = elapsed;
    this.gradePass.uniforms.uSpeedNorm.value = speedNorm;
    const highSpeedBlur = Math.max(0, (speedNorm - 0.32) / 0.68) * 0.022;
    const accelBlur = accelIntensity * 0.016;
    this.gradePass.uniforms.uRadialBlur.value = highSpeedBlur + accelBlur + nitroFactor * 0.028;

    // Realistic Eye-Adaptation bright exposure & bloom glare when bursting out of a dark tunnel!
    this.gradePass.uniforms.uExposure.value = this.baseExposure + tunnelExitGlare * 0.85;
    this.bloomPass.strength = this.baseBloomStrength + tunnelExitGlare * 1.1;
  }

  resize(width, height) {
    this.composer.setSize(width, height);
    const bloomScale = this.isMobile ? 0.42 : 0.50;
    const bloomW = Math.max(256, Math.floor(width * bloomScale));
    const bloomH = Math.max(144, Math.floor(height * bloomScale));
    this.bloomPass.resolution.set(bloomW, bloomH);
  }

  render() {
    this.composer.render();
  }
}
