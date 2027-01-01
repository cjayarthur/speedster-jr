import * as THREE from 'three';

/**
 * Generates a Tangent-Space Normal Map from a grayscale height canvas using a Sobel filter.
 */
function heightToNormalCanvas(heightCanvas, strength = 2.0) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d');
  const src = hCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const oCtx = outCanvas.getContext('2d');
  const out = oCtx.createImageData(w, h);
  const dst = out.data;

  const sample = (x, y) => {
    const cx = ((x % w) + w) % w;
    const cy = ((y % h) + h) % h;
    return src[(cy * w + cx) * 4] / 255.0;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * w + x) * 4;
      dst[idx] = Math.floor((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.floor((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.floor((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  oCtx.putImageData(out, 0, 0);
  return outCanvas;
}

function makeTexture(canvas, { repeatX = 1, repeatY = 1, srgb = false, anisotropy = 8 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function smoothNoise(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x, y, octaves = 4) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * smoothNoise(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

/**
 * Photorealistic Ventura Bay Wet Bitumen Asphalt PBR Set:
 * - Dark rain-soaked aggregate grain, organic puddles, weathered road markings, & subtle tire wear.
 */
export function createWetAsphaltPBR(repeatX = 1, repeatY = 95) {
  const size = 512;

  const albedoC = document.createElement('canvas');
  albedoC.width = size;
  albedoC.height = size;
  const aCtx = albedoC.getContext('2d');

  const heightC = document.createElement('canvas');
  heightC.width = size;
  heightC.height = size;
  const hCtx = heightC.getContext('2d');

  const roughC = document.createElement('canvas');
  roughC.width = size;
  roughC.height = size;
  const rCtx = roughC.getContext('2d');

  const aImg = aCtx.createImageData(size, size);
  const hImg = hCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;

      const puddle = fbm(u * 5.2, v * 5.2, 4);
      const grain = hash2(x * 1.13, y * 1.71);
      const micro = smoothNoise(u * 56, v * 56);
      const wearNoise = smoothNoise(u * 22, v * 22);

      const wetness = THREE.MathUtils.smoothstep(puddle, 0.42, 0.60);
      const isPuddle = puddle > 0.55;

      // Realistic dark charcoal wet bitumen
      let base = 20 + grain * 15 + micro * 9;
      base *= (1.0 - wetness * 0.42);

      // Subtle darker rubber tire-track grooves in each lane
      const laneWear =
        Math.exp(-Math.pow((u - 0.27) / 0.09, 2)) +
        Math.exp(-Math.pow((u - 0.73) / 0.09, 2));
      base -= laneWear * 5.5;

      let r = base * 0.96;
      let g = base * 0.98;
      let b = base * 1.04;

      // Weathered shoulder white lines (slightly worn by rain & tires)
      const paintAlpha = 0.65 + wearNoise * 0.35;
      if ((u > 0.042 && u < 0.062) || (u > 0.938 && u < 0.958)) {
        r = THREE.MathUtils.lerp(r, 192, paintAlpha);
        g = THREE.MathUtils.lerp(g, 198, paintAlpha);
        b = THREE.MathUtils.lerp(b, 206, paintAlpha);
      }

      // Realistic weathered California double-yellow center divider
      if ((u > 0.484 && u < 0.494) || (u > 0.506 && u < 0.516)) {
        r = THREE.MathUtils.lerp(r, 205, paintAlpha);
        g = THREE.MathUtils.lerp(g, 152, paintAlpha);
        b = THREE.MathUtils.lerp(b, 38, paintAlpha);
      }

      // Dashed inner lane markings
      if (((u > 0.266 && u < 0.274) || (u > 0.726 && u < 0.734)) && (v % 0.25) < 0.11) {
        r = THREE.MathUtils.lerp(r, 175, paintAlpha * 0.85);
        g = THREE.MathUtils.lerp(g, 182, paintAlpha * 0.85);
        b = THREE.MathUtils.lerp(b, 190, paintAlpha * 0.85);
      }

      const idx = (y * size + x) * 4;
      aImg.data[idx] = Math.max(0, Math.min(255, r));
      aImg.data[idx + 1] = Math.max(0, Math.min(255, g));
      aImg.data[idx + 2] = Math.max(0, Math.min(255, b));
      aImg.data[idx + 3] = 255;

      // Height: standing water puddles are glass-smooth; exposed asphalt is gritty
      const hVal = Math.floor((grain * 0.52 + micro * 0.48) * (1.0 - wetness * 0.88) * 255);
      hImg.data[idx] = hVal;
      hImg.data[idx + 1] = hVal;
      hImg.data[idx + 2] = hVal;
      hImg.data[idx + 3] = 255;

      // Roughness: glossy puddles (0.05) vs damp asphalt (0.42)
      const roughVal = Math.floor((isPuddle ? 0.05 : (0.44 - wetness * 0.34 + grain * 0.07)) * 255);
      rImg.data[idx] = roughVal;
      rImg.data[idx + 1] = roughVal;
      rImg.data[idx + 2] = roughVal;
      rImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const normalC = heightToNormalCanvas(heightC, 2.4);

  return {
    map: makeTexture(albedoC, { repeatX, repeatY, srgb: true }),
    normalMap: makeTexture(normalC, { repeatX, repeatY }),
    roughnessMap: makeTexture(roughC, { repeatX, repeatY })
  };
}

/**
 * Woven Carbon Fiber PBR textures for hood, splitter, diffuser & GT wing.
 */
export function createCarbonFiberPBR() {
  const size = 128;
  const albedoC = document.createElement('canvas');
  albedoC.width = size;
  albedoC.height = size;
  const aCtx = albedoC.getContext('2d');

  const heightC = document.createElement('canvas');
  heightC.width = size;
  heightC.height = size;
  const hCtx = heightC.getContext('2d');

  const cell = 16;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const alt = ((x / cell + y / cell) % 2) === 0;
      const gA = aCtx.createLinearGradient(x, y, alt ? x + cell : x, alt ? y : y + cell);
      gA.addColorStop(0, '#0f1218');
      gA.addColorStop(0.5, '#242934');
      gA.addColorStop(1, '#0e1015');
      aCtx.fillStyle = gA;
      aCtx.fillRect(x, y, cell, cell);

      const gH = hCtx.createLinearGradient(x, y, alt ? x + cell : x, alt ? y : y + cell);
      gH.addColorStop(0, '#303030');
      gH.addColorStop(0.5, '#dcdcdc');
      gH.addColorStop(1, '#303030');
      hCtx.fillStyle = gH;
      hCtx.fillRect(x, y, cell, cell);
    }
  }

  const normalC = heightToNormalCanvas(heightC, 1.8);
  return {
    map: makeTexture(albedoC, { repeatX: 6, repeatY: 6, srgb: true }),
    normalMap: makeTexture(normalC, { repeatX: 6, repeatY: 6 })
  };
}

/**
 * Photorealistic Downtown Architectural Glass & Concrete Skyscraper Facade (1024x1024):
 * - Fine structural mullions & floor slabs
 * - Realistic warm tungsten & cool fluorescent office interiors (NO neon disco squares!)
 * - Subtle interior blind/ceiling gradients for genuine depth
 */
export function createBuildingFacadePBR() {
  const size = 1024;
  const albedoC = document.createElement('canvas');
  albedoC.width = size;
  albedoC.height = size;
  const aCtx = albedoC.getContext('2d');

  const emissiveC = document.createElement('canvas');
  emissiveC.width = size;
  emissiveC.height = size;
  const eCtx = emissiveC.getContext('2d');

  const roughC = document.createElement('canvas');
  roughC.width = size;
  roughC.height = size;
  const rCtx = roughC.getContext('2d');

  const heightC = document.createElement('canvas');
  heightC.width = size;
  heightC.height = size;
  const hCtx = heightC.getContext('2d');

  // Dark rain-damp architectural concrete / steel curtain frame
  aCtx.fillStyle = '#151921';
  aCtx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#9c9c9c';
  rCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#d0d0d0';
  hCtx.fillRect(0, 0, size, size);

  const cols = 24;
  const rows = 44;
  const cw = size / cols;
  const ch = size / rows;

  // Realistic interior office/apartment light temperatures (tungsten warm, neutral white, cool fluorescent)
  const warmPalette = ['#ffcf8c', '#ffe2b8', '#f5b86e'];
  const coolPalette = ['#c6dcff', '#dceaff', '#b4d0f5'];

  for (let r = 0; r < rows; r++) {
    // Horizontal concrete floor spandrel band
    aCtx.fillStyle = '#1c212b';
    aCtx.fillRect(0, r * ch, size, 5);

    const floorActivity = hash2(r * 4.3, 2.1) > 0.58 ? 0.34 : 0.11;
    const floorIsWarm = hash2(r * 1.9, 8.7) > 0.45;

    for (let c = 0; c < cols; c++) {
      const padX = 4;
      const padY = 5;
      const wx = c * cw + padX;
      const wy = r * ch + padY;
      const ww = cw - padX * 2;
      const wh = ch - padY - 2;

      // Dark reflective architectural glass pane
      aCtx.fillStyle = '#101620';
      aCtx.fillRect(wx, wy, ww, wh);
      rCtx.fillStyle = '#1a1a1a'; // glossy glass reflects night sky & streetlamps!
      rCtx.fillRect(wx, wy, ww, wh);
      hCtx.fillStyle = '#383838'; // recessed behind mullions
      hCtx.fillRect(wx, wy, ww, wh);

      const n = hash2(c * 17.3 + r * 6.1, r * 11.7);
      if (n < floorActivity) {
        const pal = floorIsWarm ? warmPalette : coolPalette;
        const hex = pal[Math.floor(hash2(c * 3.1, r * 7.7) * pal.length)];

        // Subtle vertical gradient inside room (brighter ceiling light, softer floor)
        const roomGrad = eCtx.createLinearGradient(wx, wy, wx, wy + wh);
        roomGrad.addColorStop(0, hex);
        roomGrad.addColorStop(0.65, hex);
        roomGrad.addColorStop(1, '#181412');

        eCtx.fillStyle = roomGrad;
        eCtx.globalAlpha = 0.28 + hash2(c, r * 5) * 0.48;
        eCtx.fillRect(wx, wy, ww, wh);

        // Occasional horizontal blinds across top third of window
        if (hash2(c * 5.7, r * 2.3) > 0.55) {
          eCtx.fillStyle = '#080a0e';
          eCtx.globalAlpha = 0.65;
          eCtx.fillRect(wx, wy, ww, wh * 0.35);
        }
        eCtx.globalAlpha = 1.0;
      }
    }
  }

  const normalC = heightToNormalCanvas(heightC, 1.4);
  return {
    map: makeTexture(albedoC, { repeatX: 1, repeatY: 2, srgb: true }),
    emissiveMap: makeTexture(emissiveC, { repeatX: 1, repeatY: 2, srgb: true }),
    roughnessMap: makeTexture(roughC, { repeatX: 1, repeatY: 2 }),
    normalMap: makeTexture(normalC, { repeatX: 1, repeatY: 2 })
  };
}

/**
 * Photorealistic Weathered Concrete Highway Jersey Barrier PBR Texture
 * (Gritty wet concrete with subtle amber/white reflective highway markers).
 */
export function createBarrierPBR() {
  const w = 256;
  const h = 128;
  const albedoC = document.createElement('canvas');
  albedoC.width = w;
  albedoC.height = h;
  const aCtx = albedoC.getContext('2d');

  const heightC = document.createElement('canvas');
  heightC.width = w;
  heightC.height = h;
  const hCtx = heightC.getContext('2d');

  // Rain-darkened poured concrete base
  const grad = aCtx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#3a404a');
  grad.addColorStop(0.6, '#2b3038');
  grad.addColorStop(1, '#181c22'); // wet splash grime at road base
  aCtx.fillStyle = grad;
  aCtx.fillRect(0, 0, w, h);

  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, w, h);

  // Subtle concrete joint seams & tire scuff marks
  aCtx.fillStyle = '#15181e';
  aCtx.fillRect(0, 0, 4, h);
  aCtx.fillRect(w - 4, 0, 4, h);

  // Small realistic highway reflector tab near top
  aCtx.fillStyle = '#e8b038';
  aCtx.fillRect(w * 0.5 - 12, 16, 24, 10);

  // Concrete aggregate texture
  for (let i = 0; i < 1800; i++) {
    const x = Math.floor(hash2(i, 1) * w);
    const y = Math.floor(hash2(i, 2) * h);
    const v = 70 + Math.floor(hash2(i, 3) * 110);
    hCtx.fillStyle = `rgb(${v},${v},${v})`;
    hCtx.fillRect(x, y, 2, 2);
  }

  const normalC = heightToNormalCanvas(heightC, 1.6);
  return {
    map: makeTexture(albedoC, { repeatX: 1, repeatY: 1, srgb: true }),
    normalMap: makeTexture(normalC, { repeatX: 1, repeatY: 1 })
  };
}
