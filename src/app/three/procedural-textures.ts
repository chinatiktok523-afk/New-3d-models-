import * as THREE from 'three';
import {LiveryPattern} from './car-catalog';

const textureCache = new Map<string, THREE.Texture>();

function hasDomCanvas(): boolean {
  return typeof document !== 'undefined';
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function parseHexRgba(hex: string, alpha = 255): [number, number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [r, g, b, alpha];
  }
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return [r, g, b, alpha];
}

function makeDataTex(
  data: Uint8Array,
  width: number,
  height: number,
  colorSpace: THREE.ColorSpace,
  repeatX = 1,
  repeatY = 1,
  wrap = true,
): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.colorSpace = colorSpace;
  if (wrap) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

function fillRectRgba(
  buf: Uint8Array,
  width: number,
  height: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  rgba: [number, number, number, number],
): void {
  const x0 = Math.max(0, Math.floor(rx));
  const y0 = Math.max(0, Math.floor(ry));
  const x1 = Math.min(width, Math.ceil(rx + rw));
  const y1 = Math.min(height, Math.ceil(ry + rh));
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const idx = (y * width + x) * 4;
      buf[idx] = rgba[0];
      buf[idx + 1] = rgba[1];
      buf[idx + 2] = rgba[2];
      buf[idx + 3] = rgba[3];
    }
  }
}

export function getCarbonTexture(maxAnisotropy = 4): {
  map: THREE.Texture;
  bumpMap: THREE.Texture;
} {
  const mapKey = 'carbon-map';
  const bumpKey = 'carbon-bump';
  if (textureCache.has(mapKey) && textureCache.has(bumpKey)) {
    return {
      map: textureCache.get(mapKey)!,
      bumpMap: textureCache.get(bumpKey)!,
    };
  }

  const size = 128;
  if (!hasDomCanvas()) {
    const mData = new Uint8Array(size * size * 4);
    const bData = new Uint8Array(size * size * 4);
    fillRectRgba(mData, size, size, 0, 0, size, size, [20, 22, 26, 255]);
    fillRectRgba(bData, size, size, 0, 0, size, size, [128, 128, 128, 255]);
    const cell = 16;
    for (let y = 0; y < size; y += cell) {
      for (let x = 0; x < size; x += cell) {
        const alt = ((x + y) / cell) % 2 === 0;
        fillRectRgba(
          mData,
          size,
          size,
          x + 1,
          y + 1,
          cell - 2,
          cell - 2,
          alt ? [35, 39, 48, 255] : [16, 18, 22, 255],
        );
        fillRectRgba(
          bData,
          size,
          size,
          x + 1,
          y + 1,
          cell - 2,
          cell - 2,
          alt ? [192, 192, 192, 255] : [64, 64, 64, 255],
        );
      }
    }
    const map = makeDataTex(mData, size, size, THREE.SRGBColorSpace, 8, 8);
    const bumpMap = makeDataTex(bData, size, size, THREE.NoColorSpace, 8, 8);
    textureCache.set(mapKey, map);
    textureCache.set(bumpKey, bumpMap);
    return {map, bumpMap};
  }

  const cMap = makeCanvas(size, size);
  const ctx = cMap.getContext('2d')!;
  ctx.fillStyle = '#14161a';
  ctx.fillRect(0, 0, size, size);

  const cell = 16;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const alt = ((x + y) / cell) % 2 === 0;
      ctx.fillStyle = alt ? '#232730' : '#101216';
      ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
      ctx.fillStyle = alt ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.25)';
      ctx.fillRect(x + 2, y + 2, cell / 2 - 2, cell - 4);
    }
  }

  const map = new THREE.CanvasTexture(cMap);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(8, 8);
  map.anisotropy = maxAnisotropy;

  const cBump = makeCanvas(size, size);
  const bCtx = cBump.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const alt = ((x + y) / cell) % 2 === 0;
      bCtx.fillStyle = alt ? '#c0c0c0' : '#404040';
      bCtx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
    }
  }
  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(8, 8);
  bumpMap.anisotropy = maxAnisotropy;

  textureCache.set(mapKey, map);
  textureCache.set(bumpKey, bumpMap);
  return {map, bumpMap};
}

export function getQuiltedLeatherBump(maxAnisotropy = 4): THREE.Texture {
  const key = 'leather-quilt-bump';
  if (textureCache.has(key)) {
    return textureCache.get(key)!;
  }

  const size = 128;
  if (!hasDomCanvas()) {
    const data = new Uint8Array(size * size * 4);
    fillRectRgba(data, size, size, 0, 0, size, size, [176, 176, 176, 255]);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const d1 = (x + y) % 32;
        const d2 = (x - y + size * 4) % 32;
        if (d1 < 2 || d2 < 2) {
          const idx = (y * size + x) * 4;
          data[idx] = 56;
          data[idx + 1] = 56;
          data[idx + 2] = 56;
        }
      }
    }
    const tex = makeDataTex(data, size, size, THREE.NoColorSpace, 4, 4);
    textureCache.set(key, tex);
    return tex;
  }

  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#b0b0b0';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#383838';
  ctx.lineWidth = 3;
  const step = 32;
  for (let i = -size; i < size * 2; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i, size);
    ctx.lineTo(i + size, 0);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.anisotropy = maxAnisotropy;
  textureCache.set(key, tex);
  return tex;
}

export function getTireTreadBump(maxAnisotropy = 4): THREE.Texture {
  const key = 'tire-tread-bump';
  if (textureCache.has(key)) {
    return textureCache.get(key)!;
  }

  const size = 128;
  if (!hasDomCanvas()) {
    const data = new Uint8Array(size * size * 4);
    fillRectRgba(data, size, size, 0, 0, size, size, [160, 160, 160, 255]);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const distFromMid = Math.abs(x - size / 2);
        const wave = (y + Math.floor(distFromMid * 0.16)) % 16;
        if (wave < 4) {
          const idx = (y * size + x) * 4;
          data[idx] = 37;
          data[idx + 1] = 37;
          data[idx + 2] = 37;
        }
      }
    }
    const tex = makeDataTex(data, size, size, THREE.NoColorSpace, 2, 6);
    textureCache.set(key, tex);
    return tex;
  }

  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#a0a0a0';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#252525';
  ctx.lineWidth = 5;
  for (let y = 0; y < size; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size / 2, y + 10);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 6);
  tex.anisotropy = maxAnisotropy;
  textureCache.set(key, tex);
  return tex;
}

export function getGaugeClusterTexture(
  accentHex: string,
  maxAnisotropy = 4,
): THREE.Texture {
  const key = `gauge-${accentHex}`;
  if (textureCache.has(key)) {
    return textureCache.get(key)!;
  }

  const w = 512;
  const h = 256;
  if (!hasDomCanvas()) {
    const dw = 256;
    const dh = 128;
    const data = new Uint8Array(dw * dh * 4);
    const accent = parseHexRgba(accentHex);
    fillRectRgba(data, dw, dh, 0, 0, dw, dh, [7, 9, 14, 255]);
    // Outer frame & center readout frame
    fillRectRgba(data, dw, dh, 102, 24, 52, 2, accent);
    fillRectRgba(data, dw, dh, 102, 102, 52, 2, accent);
    fillRectRgba(data, dw, dh, 102, 24, 2, 80, accent);
    fillRectRgba(data, dw, dh, 152, 24, 2, 80, accent);
    // Dial arcs approximated cleanly
    for (const cx of [58, 198]) {
      const cy = 64;
      for (let y = 24; y < 104; y++) {
        for (let x = cx - 34; x <= cx + 34; x++) {
          const r = Math.hypot(x - cx, y - cy);
          if (r >= 26 && r <= 31) {
            const idx = (y * dw + x) * 4;
            const active = y < cy + 8 || x < cx;
            const col = active ? accent : [45, 52, 68, 255];
            data[idx] = col[0];
            data[idx + 1] = col[1];
            data[idx + 2] = col[2];
          }
        }
      }
    }
    const tex = makeDataTex(data, dw, dh, THREE.SRGBColorSpace, 1, 1, false);
    textureCache.set(key, tex);
    return tex;
  }

  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#07090e';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }

  const drawDial = (cx: number, cy: number, r: number, label: string, val: string) => {
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI * 0.75, Math.PI * 2.25);
    ctx.stroke();

    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI * 0.75, Math.PI * 1.65);
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 28px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(val, cx, cy + 8);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText(label, cx, cy + 28);
  };

  drawDial(115, 98, 60, 'RPM x1000', '4.8');
  drawDial(397, 98, 60, 'BOOST BAR', '1.6');

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 2;
  ctx.strokeRect(204, 34, 104, 124);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 42px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('0', 256, 98);
  ctx.fillStyle = accentHex;
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('KM/H · GEAR N', 256, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  textureCache.set(key, tex);
  return tex;
}

export function getLiveryPaintTexture(
  primaryHex: string,
  secondaryHex: string,
  accentHex: string,
  livery: LiveryPattern,
  racingNumber?: string,
  maxAnisotropy = 4,
): THREE.Texture | null {
  if (livery === 'solid') return null;

  const key = `livery-${primaryHex}-${secondaryHex}-${accentHex}-${livery}-${racingNumber ?? ''}`;
  if (textureCache.has(key)) {
    return textureCache.get(key)!;
  }

  if (livery === 'exposed-carbon') {
    const carbon = getCarbonTexture(maxAnisotropy);
    return carbon.map;
  }

  if (!hasDomCanvas()) {
    const size = 256;
    const data = new Uint8Array(size * size * 4);
    const prim = parseHexRgba(primaryHex);
    const sec = parseHexRgba(secondaryHex);
    const acc = parseHexRgba(accentHex);

    fillRectRgba(data, size, size, 0, 0, size, size, prim);

    if (livery === 'center-stripe') {
      fillRectRgba(data, size, size, size * 0.43, 0, size * 0.14, size, sec);
      fillRectRgba(data, size, size, size * 0.41, 0, size * 0.015, size, acc);
      fillRectRgba(data, size, size, size * 0.575, 0, size * 0.015, size, acc);
    } else if (livery === 'tricolore') {
      fillRectRgba(data, size, size, size * 0.44, 0, size * 0.04, size, [22, 163, 74, 255]);
      fillRectRgba(data, size, size, size * 0.48, 0, size * 0.04, size, [248, 250, 252, 255]);
      fillRectRgba(data, size, size, size * 0.52, 0, size * 0.04, size, [220, 38, 38, 255]);
    } else if (livery === 'two-tone' || livery === 'racing-number') {
      fillRectRgba(data, size, size, 0, size * 0.64, size, size * 0.36, sec);
      fillRectRgba(data, size, size, 0, size * 0.61, size, size * 0.03, acc);
    } else if (livery === 'supervan-fp') {
      fillRectRgba(data, size, size, 0, 0, size, size, [30, 41, 59, 255]);
      fillRectRgba(data, size, size, 0, size * 0.25, size * 0.5, size * 0.6, [249, 115, 22, 255]);
      fillRectRgba(data, size, size, size * 0.5, size * 0.3, size * 0.5, size * 0.4, [236, 72, 153, 255]);
    } else if (livery === 'elf-f1') {
      fillRectRgba(data, size, size, 0, size * 0.45, size, size * 0.08, [250, 204, 21, 255]);
    } else if (livery === 'tet-dragon') {
      fillRectRgba(data, size, size, 0, 0, size, size, [248, 250, 252, 255]);
      fillRectRgba(data, size, size, 0, size * 0.65, size, size * 0.35, [220, 38, 38, 255]);
      fillRectRgba(data, size, size, 0, size * 0.61, size, size * 0.04, [234, 179, 8, 255]);
    } else if (livery === 'winter-holiday') {
      fillRectRgba(data, size, size, 0, 0, size, size, [248, 250, 252, 255]);
      fillRectRgba(data, size, size, 0, size * 0.68, size, size * 0.32, [185, 28, 28, 255]);
    }

    const tex = makeDataTex(data, size, size, THREE.SRGBColorSpace, 1, 1);
    textureCache.set(key, tex);
    return tex;
  }

  const size = 512;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = primaryHex;
  ctx.fillRect(0, 0, size, size);

  if (livery === 'center-stripe') {
    ctx.fillStyle = secondaryHex;
    ctx.fillRect(size * 0.43, 0, size * 0.14, size);
    ctx.fillStyle = accentHex;
    ctx.fillRect(size * 0.41, 0, size * 0.015, size);
    ctx.fillRect(size * 0.575, 0, size * 0.015, size);
  } else if (livery === 'tricolore') {
    ctx.fillStyle = '#16a34a';
    ctx.fillRect(size * 0.44, 0, size * 0.04, size);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(size * 0.48, 0, size * 0.04, size);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(size * 0.52, 0, size * 0.04, size);
  } else if (livery === 'two-tone') {
    ctx.fillStyle = secondaryHex;
    ctx.fillRect(0, size * 0.62, size, size * 0.38);
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, size * 0.6, size, size * 0.025);
  } else if (livery === 'racing-number') {
    ctx.fillStyle = secondaryHex;
    ctx.fillRect(0, size * 0.68, size, size * 0.32);
    ctx.fillStyle = accentHex;
    ctx.fillRect(size * 0.46, 0, size * 0.08, size);
    if (racingNumber) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(size * 0.24, size * 0.48, 54, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#111827';
      ctx.font = 'bold 48px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(racingNumber, size * 0.24, size * 0.48);
    }
  } else if (livery === 'supervan-fp') {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(0, size * 0.3);
    ctx.lineTo(size * 0.55, size * 0.12);
    ctx.lineTo(size * 0.45, size * 0.85);
    ctx.lineTo(0, size);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ec4899';
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size * 0.4);
    ctx.lineTo(size, size * 0.25);
    ctx.lineTo(size, size * 0.65);
    ctx.lineTo(size * 0.5, size * 0.78);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 84px sans-serif';
    ctx.fillText('FP', size * 0.55, size * 0.62);
  } else if (livery === 'elf-f1') {
    ctx.fillStyle = primaryHex;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, size * 0.45, size, size * 0.08);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 72px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('elf 4', size * 0.5, size * 0.34);
  } else if (livery === 'tet-dragon') {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#f8fafc');
    grad.addColorStop(0.55, '#f8fafc');
    grad.addColorStop(1, '#dc2626');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 10;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(size * 0.72, size * 0.55, 60 + i * 24, Math.PI * 0.8, Math.PI * 1.9);
      ctx.stroke();
    }
    ctx.fillStyle = '#f43f5e';
    for (let i = 0; i < 18; i++) {
      const bx = ((i * 89) % (size - 40)) + 20;
      const by = ((i * 53) % (size - 40)) + 20;
      ctx.beginPath();
      ctx.arc(bx, by, 9, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (livery === 'winter-holiday') {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(0, size * 0.68, size, size * 0.32);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 4;
    for (let i = 0; i < 14; i++) {
      const fx = ((i * 73) % (size - 60)) + 30;
      const fy = ((i * 97) % (size * 0.6)) + 30;
      for (let a = 0; a < 3; a++) {
        const ang = (a * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(fx - Math.cos(ang) * 16, fy - Math.sin(ang) * 16);
        ctx.lineTo(fx + Math.cos(ang) * 16, fy + Math.sin(ang) * 16);
        ctx.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  textureCache.set(key, tex);
  return tex;
}

export function getAsphaltTextures(maxAnisotropy = 4): {
  map: THREE.Texture;
  bumpMap: THREE.Texture;
} {
  const mapKey = 'asphalt-map';
  const bumpKey = 'asphalt-bump';
  if (textureCache.has(mapKey) && textureCache.has(bumpKey)) {
    return {
      map: textureCache.get(mapKey)!,
      bumpMap: textureCache.get(bumpKey)!,
    };
  }

  const size = 256;
  const cMap = makeCanvas(size, size);
  const ctx = cMap.getContext('2d')!;
  ctx.fillStyle = '#252830';
  ctx.fillRect(0, 0, size, size);

  const cBump = makeCanvas(size, size);
  const bCtx = cBump.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  let seed = 1337;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let i = 0; i < 3200; i++) {
    const x = Math.floor(nextRand() * size);
    const y = Math.floor(nextRand() * size);
    const v = 32 + Math.floor(nextRand() * 28);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    ctx.fillRect(x, y, 2, 2);

    const bv = 90 + Math.floor(nextRand() * 80);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, 2, 2);
  }

  const map = new THREE.CanvasTexture(cMap);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(36, 36);
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(36, 36);
  bumpMap.anisotropy = maxAnisotropy;

  textureCache.set(mapKey, map);
  textureCache.set(bumpKey, bumpMap);
  return {map, bumpMap};
}

export function getContactShadowTexture(): THREE.Texture {
  const key = 'contact-shadow';
  if (textureCache.has(key)) {
    return textureCache.get(key)!;
  }
  const size = 128;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.1,
    size / 2,
    size / 2,
    size * 0.5,
  );
  grad.addColorStop(0, 'rgba(0,0,0,0.75)');
  grad.addColorStop(0.6, 'rgba(0,0,0,0.35)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(key, tex);
  return tex;
}
