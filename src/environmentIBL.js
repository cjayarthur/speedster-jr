import * as THREE from 'three';

/**
 * Generates a procedural HDR Night-Street Image-Based Lighting (IBL) Environment Map
 * using PMREMGenerator. This gives metallic clearcoat car paint, tinted cabin glass,
 * chrome alloy rims, and wet concrete realistic night-city streetlamp & sky reflections.
 */
export function createNightCityEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x04070e);

  // Sky gradient dome (deep overcast midnight blue -> misty steel horizon)
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(50, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vPos;
        void main() {
          vec3 d = normalize(vPos);
          float h = clamp(d.y, -1.0, 1.0);
          vec3 ground = vec3(0.02, 0.03, 0.045);
          vec3 horizon = vec3(0.11, 0.16, 0.24);
          vec3 zenith = vec3(0.02, 0.04, 0.09);
          vec3 col = h < 0.0
            ? mix(horizon, ground, smoothstep(0.0, -0.35, h))
            : mix(horizon, zenith, smoothstep(0.0, 0.75, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `
    })
  );
  envScene.add(skyDome);

  // Overhead Sodium-Vapor Streetlamp Light Strips (HDR > 1.0 for crisp specular streaks on car hood/roof!)
  const warmLampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(5.5, 3.6, 1.7) });
  const coolLampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 3.4, 4.8) });
  const softCityMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.8, 2.5) });

  const stripGeom = new THREE.PlaneGeometry(18, 2.2);
  const stripPositions = [
    { pos: [0, 18, 12], rot: [Math.PI / 2, 0, 0], mat: warmLampMat },
    { pos: [0, 18, -12], rot: [Math.PI / 2, 0, 0], mat: coolLampMat },
    { pos: [16, 12, 0], rot: [0, -Math.PI / 2, 0], mat: warmLampMat },
    { pos: [-16, 12, 0], rot: [0, Math.PI / 2, 0], mat: coolLampMat },
    { pos: [14, 5, 14], rot: [0, -Math.PI * 0.75, 0], mat: softCityMat },
    { pos: [-14, 5, -14], rot: [0, Math.PI * 0.25, 0], mat: softCityMat }
  ];

  for (const sp of stripPositions) {
    const m = new THREE.Mesh(stripGeom, sp.mat);
    m.position.set(sp.pos[0], sp.pos[1], sp.pos[2]);
    m.rotation.set(sp.rot[0], sp.rot[1], sp.rot[2]);
    envScene.add(m);
  }

  const renderTarget = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();
  return renderTarget.texture;
}
