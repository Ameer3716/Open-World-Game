import * as THREE from 'three';

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix: number, iy: number, seed: number): number {
  let h = (Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1442695041)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2D(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const x0 = ((xi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y0 = ((yi % period) + period) % period;
  const y1 = (y0 + 1) % period;

  const a = hash2D(x0, y0, seed);
  const b = hash2D(x1, y0, seed);
  const c = hash2D(x0, y1, seed);
  const d = hash2D(x1, y1, seed);

  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function fbmTileable(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise2D(u * freq, v * freq, freq, seed + o * 97) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

function heightBufferToNormalCanvas(heights: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;

  const sample = (x: number, y: number) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heights[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * size + x) * 4;
      d[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export interface ProceduralPbrSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

/**
 * Clean seamless urban asphalt with crushed stone aggregate, weathered cracks,
 * tar seal repair patches, and subtle oil/puddle variation — NO baked road stripes.
 */
export function createAsphaltTextureSet(size = 512, maxAnisotropy = 8): ProceduralPbrSet {
  const rand = mulberry32(104729);
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const aCtx = aoCanvas.getContext('2d')!;

  const cImg = cCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const aImg = aCtx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      const macro = fbmTileable(u, v, 4, 4, 11);
      const puddleMask = fbmTileable(u, v, 3, 3, 73);
      const grit = (rand() - 0.5) * 0.24;
      const pebble = rand() > 0.94 ? 0.16 : 0;

      const patchSmooth = puddleMask > 0.62 ? (puddleMask - 0.62) * 1.9 : 0;
      const lum = Math.max(24, Math.min(82, 42 + macro * 22 + grit * 42 + pebble * 55 - patchSmooth * 18));

      cImg.data[idx] = lum;
      cImg.data[idx + 1] = lum + 1;
      cImg.data[idx + 2] = lum + 3;
      cImg.data[idx + 3] = 255;

      const rough = Math.max(92, Math.min(248, 220 - patchSmooth * 110 + grit * 45));
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;

      const ao = Math.max(155, Math.min(255, 224 + grit * 35));
      aImg.data[idx] = ao;
      aImg.data[idx + 1] = ao;
      aImg.data[idx + 2] = ao;
      aImg.data[idx + 3] = 255;

      heights[y * size + x] = 0.5 + macro * 0.22 + grit * 0.32 + pebble * 0.4;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  aCtx.putImageData(aImg, 0, 0);

  // Darker repaired asphalt patch slabs
  for (let p = 0; p < 3; p++) {
    const px = rand() * size * 0.72 + size * 0.08;
    const py = rand() * size * 0.72 + size * 0.08;
    const pw = 36 + rand() * 68;
    const ph = 24 + rand() * 54;
    cCtx.fillStyle = 'rgba(22, 24, 29, 0.42)';
    cCtx.fillRect(px, py, pw, ph);
    rCtx.fillStyle = 'rgba(135, 135, 135, 0.55)';
    rCtx.fillRect(px, py, pw, ph);
    cCtx.strokeStyle = 'rgba(12, 13, 16, 0.75)';
    cCtx.lineWidth = 2.2;
    cCtx.strokeRect(px, py, pw, ph);
  }

  // Tar-sealed cracks
  cCtx.strokeStyle = 'rgba(12, 13, 16, 0.72)';
  cCtx.lineWidth = 1.8;
  rCtx.strokeStyle = 'rgba(95, 95, 95, 0.8)';
  rCtx.lineWidth = 2.0;
  for (let c = 0; c < 8; c++) {
    let cx = rand() * size;
    let cy = rand() * size;
    cCtx.beginPath();
    rCtx.beginPath();
    cCtx.moveTo(cx, cy);
    rCtx.moveTo(cx, cy);
    for (let s = 0; s < 14; s++) {
      cx += (rand() - 0.5) * 32;
      cy += (rand() - 0.3) * 34;
      cCtx.lineTo(cx, cy);
      rCtx.lineTo(cx, cy);
      const ix = ((Math.round(cx) % size) + size) % size;
      const iy = ((Math.round(cy) % size) + size) % size;
      heights[iy * size + ix] *= 0.65;
    }
    cCtx.stroke();
    rCtx.stroke();
  }

  const normalCanvas = heightBufferToNormalCanvas(heights, size, 1.9);
  const bumpMap = finalizeTexture(aoCanvas, false, maxAnisotropy);
  return {
    map: finalizeTexture(colorCanvas, true, maxAnisotropy),
    normalMap: finalizeTexture(normalCanvas, false, maxAnisotropy),
    roughnessMap: finalizeTexture(roughCanvas, false, maxAnisotropy),
    aoMap: finalizeTexture(aoCanvas, false, maxAnisotropy),
    bumpMap,
  };
}

/**
 * Brushed coastal sidewalk concrete with subtle expansion seams, joint grime,
 * micro-pitting, and beveled joint normal/AO depth.
 */
export function createConcreteSidewalkSet(size = 512, maxAnisotropy = 8): ProceduralPbrSet {
  const rand = mulberry32(20491);
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const aCtx = aoCanvas.getContext('2d')!;

  const cImg = cCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const aImg = aCtx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  const gridCount = 5;
  const cellPx = size / gridCount;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const modY = y % cellPx;
    const jointDistY = Math.min(modY, cellPx - modY);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const modX = x % cellPx;
      const jointDistX = Math.min(modX, cellPx - modX);
      const jointDist = Math.min(jointDistX, jointDistY);

      const idx = (y * size + x) * 4;
      const slabX = Math.floor(x / cellPx);
      const slabY = Math.floor(y / cellPx);
      const slabTint = (hash2D(slabX, slabY, 313) - 0.5) * 16;
      const stain = (fbmTileable(u, v, 6, 3, 211) - 0.5) * 28;
      const brush = (rand() - 0.5) * 14;
      const pebble = rand() > 0.94 ? -12 : 0;

      const inJoint = jointDist < 1.15;
      const nearJoint = jointDist < 2.8 ? (2.8 - jointDist) / 2.8 : 0;

      const base = inJoint ? 124 : 168 + slabTint + stain + brush + pebble - nearJoint * 10;
      cImg.data[idx] = Math.max(78, Math.min(212, base));
      cImg.data[idx + 1] = Math.max(78, Math.min(212, base));
      cImg.data[idx + 2] = Math.max(76, Math.min(210, base - 2));
      cImg.data[idx + 3] = 255;

      const rough = Math.max(155, Math.min(248, 214 + stain * 0.65 + brush + (inJoint ? 22 : 0)));
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;

      const ao = inJoint ? 165 : Math.round(246 - nearJoint * 22);
      aImg.data[idx] = ao;
      aImg.data[idx + 1] = ao;
      aImg.data[idx + 2] = ao;
      aImg.data[idx + 3] = 255;

      heights[y * size + x] = inJoint ? 0.35 : 0.78 + stain * 0.004 + brush * 0.009 - nearJoint * 0.06;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  aCtx.putImageData(aImg, 0, 0);

  const normalCanvas = heightBufferToNormalCanvas(heights, size, 1.45);
  return {
    map: finalizeTexture(colorCanvas, true, maxAnisotropy),
    normalMap: finalizeTexture(normalCanvas, false, maxAnisotropy),
    roughnessMap: finalizeTexture(roughCanvas, false, maxAnisotropy),
    aoMap: finalizeTexture(aoCanvas, false, maxAnisotropy),
    bumpMap: finalizeTexture(aoCanvas, false, maxAnisotropy),
  };
}

/**
 * Rich coastal grass turf with blade micro-strokes, clover patches, and soil AO/normals.
 */
export function createGrassTextureSet(size = 512, maxAnisotropy = 8): ProceduralPbrSet {
  const rand = mulberry32(44921);
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const aCtx = aoCanvas.getContext('2d')!;

  const cImg = cCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const aImg = aCtx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      const patch = fbmTileable(u, v, 5, 4, 307);
      const blade = (rand() - 0.5) * 0.25;
      const dry = Math.max(0, patch - 0.58) * 1.4;

      const r = Math.round(52 + patch * 36 + dry * 48 + blade * 24);
      const g = Math.round(92 + patch * 44 - dry * 10 + blade * 34);
      const b = Math.round(38 + patch * 22 + dry * 16 + blade * 16);

      cImg.data[idx] = Math.max(25, Math.min(165, r));
      cImg.data[idx + 1] = Math.max(50, Math.min(185, g));
      cImg.data[idx + 2] = Math.max(20, Math.min(115, b));
      cImg.data[idx + 3] = 255;

      const rv = Math.round(218 + blade * 30 - patch * 16);
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;

      const ao = Math.round(185 + patch * 65);
      aImg.data[idx] = ao;
      aImg.data[idx + 1] = ao;
      aImg.data[idx + 2] = ao;
      aImg.data[idx + 3] = 255;

      heights[y * size + x] = 0.45 + patch * 0.28 + blade * 0.35;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  aCtx.putImageData(aImg, 0, 0);

  // Subtle organic grass blade streaks
  for (let i = 0; i < 2400; i++) {
    const gx = rand() * size;
    const gy = rand() * size;
    const len = 3 + rand() * 5;
    const tilt = (rand() - 0.5) * 2.5;
    cCtx.strokeStyle = rand() > 0.45 ? 'rgba(92, 138, 62, 0.38)' : 'rgba(38, 72, 28, 0.42)';
    cCtx.lineWidth = 1.1;
    cCtx.beginPath();
    cCtx.moveTo(gx, gy);
    cCtx.lineTo(gx + tilt, gy - len);
    cCtx.stroke();
  }

  const normalCanvas = heightBufferToNormalCanvas(heights, size, 2.4);
  return {
    map: finalizeTexture(colorCanvas, true, maxAnisotropy),
    normalMap: finalizeTexture(normalCanvas, false, maxAnisotropy),
    roughnessMap: finalizeTexture(roughCanvas, false, maxAnisotropy),
    aoMap: finalizeTexture(aoCanvas, false, maxAnisotropy),
    bumpMap: finalizeTexture(aoCanvas, false, maxAnisotropy),
  };
}

/**
 * Architectural running-bond brick & mortar PBR set for mid-rise city facades.
 */
export function createBrickTextureSet(size = 512, maxAnisotropy = 8): ProceduralPbrSet {
  const rand = mulberry32(71829);
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const aCtx = aoCanvas.getContext('2d')!;

  const cImg = cCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const aImg = aCtx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  const rows = 16;
  const cols = 8;
  const rowH = size / rows;
  const colW = size / cols;
  const mortar = 2.6;

  for (let y = 0; y < size; y++) {
    const rIdx = Math.floor(y / rowH);
    const ry = y - rIdx * rowH;
    const offset = rIdx % 2 === 1 ? colW * 0.5 : 0;
    for (let x = 0; x < size; x++) {
      const shiftedX = (x + offset) % size;
      const cIdx = Math.floor(shiftedX / colW);
      const rx = shiftedX - cIdx * colW;
      const idx = (y * size + x) * 4;

      const isMortar = ry < mortar || ry > rowH - mortar * 0.6 || rx < mortar || rx > colW - mortar * 0.6;
      const brickTone = hash2D(cIdx, rIdx, 501);
      const grain = (rand() - 0.5) * 16;

      if (isMortar) {
        const m = 158 + grain * 0.5;
        cImg.data[idx] = m;
        cImg.data[idx + 1] = m - 4;
        cImg.data[idx + 2] = m - 10;
        cImg.data[idx + 3] = 255;

        rImg.data[idx] = 240;
        rImg.data[idx + 1] = 240;
        rImg.data[idx + 2] = 240;
        rImg.data[idx + 3] = 255;

        aImg.data[idx] = 148;
        aImg.data[idx + 1] = 148;
        aImg.data[idx + 2] = 148;
        aImg.data[idx + 3] = 255;

        heights[y * size + x] = 0.22;
      } else {
        const base = 175 + (brickTone - 0.5) * 46 + grain;
        cImg.data[idx] = Math.max(115, Math.min(235, base));
        cImg.data[idx + 1] = Math.max(100, Math.min(220, base * 0.88));
        cImg.data[idx + 2] = Math.max(90, Math.min(210, base * 0.8));
        cImg.data[idx + 3] = 255;

        const rv = 195 + grain;
        rImg.data[idx] = rv;
        rImg.data[idx + 1] = rv;
        rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;

        aImg.data[idx] = 242;
        aImg.data[idx + 1] = 242;
        aImg.data[idx + 2] = 242;
        aImg.data[idx + 3] = 255;

        heights[y * size + x] = 0.78 + grain * 0.008;
      }
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  aCtx.putImageData(aImg, 0, 0);

  const normalCanvas = heightBufferToNormalCanvas(heights, size, 2.3);
  return {
    map: finalizeTexture(colorCanvas, true, maxAnisotropy),
    normalMap: finalizeTexture(normalCanvas, false, maxAnisotropy),
    roughnessMap: finalizeTexture(roughCanvas, false, maxAnisotropy),
    aoMap: finalizeTexture(aoCanvas, false, maxAnisotropy),
    bumpMap: finalizeTexture(aoCanvas, false, maxAnisotropy),
  };
}

/**
 * Skyscraper curtain-wall glazing texture with aluminum mullions, spandrel bands,
 * and subtle interior office depth variation.
 */
export function createCurtainGlassSet(size = 512, maxAnisotropy = 8): ProceduralPbrSet {
  const rand = mulberry32(60611);
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const aCtx = aoCanvas.getContext('2d')!;

  const heights = new Float32Array(size * size);
  const panesX = 8;
  const panesY = 6;
  const pw = size / panesX;
  const ph = size / panesY;

  for (let py = 0; py < panesY; py++) {
    for (let px = 0; px < panesX; px++) {
      const lit = rand() > 0.68;
      const shade = 0.75 + rand() * 0.45;
      const x0 = px * pw;
      const y0 = py * ph;

      // Glass interior tint with vertical sky gradient
      const grad = cCtx.createLinearGradient(x0, y0, x0, y0 + ph);
      if (lit) {
        grad.addColorStop(0, '#3e6d88');
        grad.addColorStop(0.55, '#728d88');
        grad.addColorStop(1, '#c49d68');
      } else {
        const b = Math.round(92 * shade);
        grad.addColorStop(0, `rgb(${Math.round(30 * shade)}, ${Math.round(64 * shade)}, ${b})`);
        grad.addColorStop(1, `rgb(${Math.round(18 * shade)}, ${Math.round(42 * shade)}, ${Math.round(68 * shade)})`);
      }
      cCtx.fillStyle = grad;
      cCtx.fillRect(x0, y0, pw, ph);

      rCtx.fillStyle = 'rgb(28, 28, 28)'; // glossy glazing
      rCtx.fillRect(x0, y0, pw, ph);
      aCtx.fillStyle = 'rgb(235, 235, 235)';
      aCtx.fillRect(x0, y0, pw, ph);

      // Spandrel band at bottom of each floor
      cCtx.fillStyle = 'rgba(26, 36, 48, 0.9)';
      cCtx.fillRect(x0, y0 + ph * 0.78, pw, ph * 0.22);
      rCtx.fillStyle = 'rgb(110, 110, 110)';
      rCtx.fillRect(x0, y0 + ph * 0.78, pw, ph * 0.22);
    }
  }

  // Mullion grid
  cCtx.strokeStyle = '#313944';
  cCtx.lineWidth = 4;
  rCtx.strokeStyle = 'rgb(145, 145, 145)';
  rCtx.lineWidth = 4;
  aCtx.strokeStyle = 'rgb(155, 155, 155)';
  aCtx.lineWidth = 4;

  for (let i = 0; i <= panesX; i++) {
    const x = i * pw;
    cCtx.beginPath();
    cCtx.moveTo(x, 0);
    cCtx.lineTo(x, size);
    cCtx.stroke();
    rCtx.beginPath();
    rCtx.moveTo(x, 0);
    rCtx.lineTo(x, size);
    rCtx.stroke();
    aCtx.beginPath();
    aCtx.moveTo(x, 0);
    aCtx.lineTo(x, size);
    aCtx.stroke();
  }
  for (let j = 0; j <= panesY; j++) {
    const y = j * ph;
    cCtx.beginPath();
    cCtx.moveTo(0, y);
    cCtx.lineTo(size, y);
    cCtx.stroke();
    rCtx.beginPath();
    rCtx.moveTo(0, y);
    rCtx.lineTo(size, y);
    rCtx.stroke();
    aCtx.beginPath();
    aCtx.moveTo(0, y);
    aCtx.lineTo(size, y);
    aCtx.stroke();
  }

  for (let y = 0; y < size; y++) {
    const onH = y % ph < 3 || y % ph > ph - 3;
    for (let x = 0; x < size; x++) {
      const onV = x % pw < 3 || x % pw > pw - 3;
      heights[y * size + x] = onH || onV ? 0.92 : 0.28;
    }
  }

  const normalCanvas = heightBufferToNormalCanvas(heights, size, 1.8);
  return {
    map: finalizeTexture(colorCanvas, true, maxAnisotropy),
    normalMap: finalizeTexture(normalCanvas, false, maxAnisotropy),
    roughnessMap: finalizeTexture(roughCanvas, false, maxAnisotropy),
    aoMap: finalizeTexture(aoCanvas, false, maxAnisotropy),
    bumpMap: finalizeTexture(aoCanvas, false, maxAnisotropy),
  };
}

/**
 * Corrugated architectural steel siding for industrial harbor warehouses.
 */
export function createCorrugatedMetalSet(size = 256, maxAnisotropy = 8): ProceduralPbrSet {
  const rand = mulberry32(88317);
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const aCtx = aoCanvas.getContext('2d')!;

  const cImg = cCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const aImg = aCtx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const rib = Math.sin((x / size) * Math.PI * 2 * 16) * 0.5 + 0.5;
      const grime = (rand() - 0.5) * 10;
      const base = 152 + rib * 46 + grime;
      cImg.data[idx] = base;
      cImg.data[idx + 1] = base + 2;
      cImg.data[idx + 2] = base + 5;
      cImg.data[idx + 3] = 255;

      const rv = 112 + (1 - rib) * 65 + grime;
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;

      const ao = 175 + rib * 80;
      aImg.data[idx] = ao;
      aImg.data[idx + 1] = ao;
      aImg.data[idx + 2] = ao;
      aImg.data[idx + 3] = 255;

      heights[y * size + x] = rib * 0.8 + 0.1;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  aCtx.putImageData(aImg, 0, 0);
  const normalCanvas = heightBufferToNormalCanvas(heights, size, 2.2);

  return {
    map: finalizeTexture(colorCanvas, true, maxAnisotropy),
    normalMap: finalizeTexture(normalCanvas, false, maxAnisotropy),
    roughnessMap: finalizeTexture(roughCanvas, false, maxAnisotropy),
    aoMap: finalizeTexture(aoCanvas, false, maxAnisotropy),
    bumpMap: finalizeTexture(aoCanvas, false, maxAnisotropy),
  };
}

/**
 * Crisp tropical foliage cluster texture (alpha-cutout for trees & bushes).
 */
export function createFoliageClusterTexture(size = 256): THREE.CanvasTexture {
  const rand = mulberry32(55103);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;
  for (let i = 0; i < 165; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = Math.sqrt(rand()) * size * 0.36;
    const lx = cx + Math.cos(angle) * dist;
    const ly = cy + Math.sin(angle) * dist;
    const leafLen = 14 + rand() * 16;
    const leafW = 7 + rand() * 7;

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(angle + (rand() - 0.5) * 0.8);
    const shade = Math.round(92 + rand() * 68);
    ctx.fillStyle = `rgb(${Math.round(shade * 0.48)}, ${shade}, ${Math.round(shade * 0.36)})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, leafLen, leafW, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(22, 48, 18, 0.38)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-leafLen * 0.8, 0);
    ctx.lineTo(leafLen * 0.8, 0);
    ctx.stroke();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Storefront / billboard signage texture atlas.
 */
export function createCitySignageTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(0.5, '#1e293b');
  grad.addColorStop(1, '#0f172a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 128);

  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 112);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 44px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SOLIS BAYFRONT', 256, 54);

  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('MOTORS · COFFEE · MARKET', 256, 94);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRadialContactShadowTexture(size = 128): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, size * 0.04, half, half, half);
  grad.addColorStop(0, 'rgba(6, 8, 12, 0.62)');
  grad.addColorStop(0.55, 'rgba(6, 8, 12, 0.26)');
  grad.addColorStop(1, 'rgba(6, 8, 12, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createStuccoBumpTexture(size = 256): THREE.CanvasTexture {
  const rand = mulberry32(99173);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let i = 0; i < size * size; i++) {
    const idx = i * 4;
    const v = 128 + (rand() - 0.5) * 44;
    data[idx] = v;
    data[idx + 1] = v;
    data[idx + 2] = v;
    data[idx + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createPalmBarkNormalTexture(size = 256): THREE.CanvasTexture {
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const ring = Math.sin((y / size) * Math.PI * 2 * 18) * 0.5 + 0.5;
    for (let x = 0; x < size; x++) {
      const grain = hash2D(x, y, 613) * 0.2;
      heights[y * size + x] = ring * 0.75 + grain;
    }
  }
  const normalCanvas = heightBufferToNormalCanvas(heights, size, 2.5);
  return finalizeTexture(normalCanvas, false, 4);
}
