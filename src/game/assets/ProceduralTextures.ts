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

export interface ProceduralPbrSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

export function createAsphaltTextureSet(size = 1024, maxAnisotropy = 8): ProceduralPbrSet {
  const rand = mulberry32(104729);
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const cImg = ctx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const cData = cImg.data;
  const rData = rImg.data;
  const bData = bImg.data;

  // Single-pass fast pixel buffer synthesis for aggregate, tire wear & roughness
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const u = x / size;

      // Tire wear darkening in lane centers
      const wear1 = Math.exp(-Math.pow((u - 0.24) / 0.05, 2));
      const wear2 = Math.exp(-Math.pow((u - 0.38) / 0.05, 2));
      const wear3 = Math.exp(-Math.pow((u - 0.62) / 0.05, 2));
      const wear4 = Math.exp(-Math.pow((u - 0.76) / 0.05, 2));
      const wear = (wear1 + wear2 + wear3 + wear4) * 8;

      const grain = (rand() - 0.5) * 26;
      const base = Math.max(18, Math.min(82, 42 - wear + grain));

      cData[idx] = base;
      cData[idx + 1] = base + 2;
      cData[idx + 2] = base + 5;
      cData[idx + 3] = 255;

      const rv = Math.max(150, Math.min(248, 212 - wear * 2 + grain * 1.4));
      rData[idx] = rv;
      rData[idx + 1] = rv;
      rData[idx + 2] = rv;
      rData[idx + 3] = 255;

      const bv = Math.max(60, Math.min(195, 128 + grain * 1.6));
      bData[idx] = bv;
      bData[idx + 1] = bv;
      bData[idx + 2] = bv;
      bData[idx + 3] = 255;
    }
  }

  ctx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // Subtle weathered hairline cracks
  ctx.strokeStyle = 'rgba(14, 15, 18, 0.48)';
  ctx.lineWidth = 1.2;
  bCtx.strokeStyle = 'rgba(42, 42, 42, 0.72)';
  bCtx.lineWidth = 1.4;
  for (let c = 0; c < 6; c++) {
    let cx = rand() * size;
    let cy = rand() * size;
    ctx.beginPath();
    bCtx.beginPath();
    ctx.moveTo(cx, cy);
    bCtx.moveTo(cx, cy);
    for (let s = 0; s < 14; s++) {
      cx += (rand() - 0.5) * 26;
      cy += 16 + rand() * 34;
      ctx.lineTo(cx, cy);
      bCtx.lineTo(cx, cy);
    }
    ctx.stroke();
    bCtx.stroke();
  }

  // Center double amber line
  const midX = size * 0.5;
  ctx.fillStyle = 'rgba(224, 170, 56, 0.92)';
  ctx.fillRect(midX - 9, 0, 5, size);
  ctx.fillRect(midX + 4, 0, 5, size);

  // Crisp edge shoulder lines
  ctx.fillStyle = 'rgba(228, 232, 238, 0.84)';
  ctx.fillRect(size * 0.045, 0, 6, size);
  ctx.fillRect(size * 0.955 - 6, 0, 6, size);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  return { map, roughnessMap, bumpMap };
}

export function createConcreteSidewalkSet(size = 1024, maxAnisotropy = 8): ProceduralPbrSet {
  const rand = mulberry32(20491);
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const cImg = ctx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const cData = cImg.data;
  const rData = rImg.data;
  const bData = bImg.data;

  const total = size * size;
  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    const grain = (rand() - 0.5) * 18;
    const v = 182 + grain;
    cData[idx] = v;
    cData[idx + 1] = v - 4;
    cData[idx + 2] = v - 11;
    cData[idx + 3] = 255;

    const rv = 216 + grain * 0.8;
    rData[idx] = rv;
    rData[idx + 1] = rv;
    rData[idx + 2] = rv;
    rData[idx + 3] = 255;

    const bv = 136 + grain * 1.1;
    bData[idx] = bv;
    bData[idx + 1] = bv;
    bData[idx + 2] = bv;
    bData[idx + 3] = 255;
  }

  ctx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // Expansion slab joints (4x4 grid)
  const step = size / 4;
  ctx.strokeStyle = 'rgba(92, 88, 80, 0.55)';
  ctx.lineWidth = 3;
  bCtx.strokeStyle = 'rgba(42, 42, 42, 0.85)';
  bCtx.lineWidth = 4;

  for (let g = 0; g <= 4; g++) {
    const pos = g * step;
    ctx.beginPath();
    ctx.moveTo(0, pos);
    ctx.lineTo(size, pos);
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, size);
    ctx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(0, pos);
    bCtx.lineTo(size, pos);
    bCtx.moveTo(pos, 0);
    bCtx.lineTo(pos, size);
    bCtx.stroke();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  return { map, roughnessMap, bumpMap };
}

export function createRadialContactShadowTexture(size = 128): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, size * 0.04, half, half, half);
  grad.addColorStop(0, 'rgba(6, 8, 12, 0.58)');
  grad.addColorStop(0.55, 'rgba(6, 8, 12, 0.24)');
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
