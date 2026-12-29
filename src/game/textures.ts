import * as THREE from 'three';

import { assetUrl } from './assetUrl';
const COBBLE_URL = '/assets/world/floor-Diffuse.webp';
const MASONRY_URL = '/assets/world/stone-Diffuse.webp';
const ASH_URL = '/assets/world/ash.webp';
const ARMOR_URL = '/assets/world/armor.webp';
const GOTHIC_WALL_URL = '/assets/world/wall-Diffuse.webp';
const BARK_URL = '/assets/world/forest.webp';
const CLOTH_URL = '/assets/world/cloth.webp';

export interface GameTextureSet {
  cobbleMap: THREE.Texture;
  cobbleNormal: THREE.Texture;
  cobbleRough: THREE.Texture;
  masonryMap: THREE.Texture;
  masonryNormal: THREE.Texture;
  masonryARM: THREE.Texture;
  gothicWallMap: THREE.Texture;
  gothicWallNormal: THREE.Texture;
  ashMap: THREE.Texture;
  armorMap: THREE.Texture;
  armorNormal: THREE.CanvasTexture;
  armorRough: THREE.CanvasTexture;
  barkMap: THREE.Texture;
  barkNormal: THREE.CanvasTexture;
  clothMap: THREE.Texture;
  stoneBump: THREE.CanvasTexture;
  stoneRough: THREE.Texture;
  contactShadow: THREE.CanvasTexture;
  softGlow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeNoiseCanvas(size: number, contrast: number, base: number, lines = false): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const hash = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const n1 = hash - Math.floor(hash);
      const n2 = 0.5 + 0.5 * Math.sin(x * 0.08 + Math.cos(y * 0.09) * 2.0);
      let v = base + (n1 * 0.65 + n2 * 0.35 - 0.5) * contrast;
      if (lines) {
        const mortarY = y % 32 < 2;
        const offset = Math.floor(y / 32) % 2 === 0 ? 0 : 32;
        const mortarX = (x + offset) % 64 < 2;
        if (mortarX || mortarY) v *= 0.45;
      }
      const c = Math.max(0, Math.min(255, Math.round(v)));
      d[i] = c;
      d[i + 1] = c;
      d[i + 2] = c;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function makeNeutralNormalCanvas(size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgb(128,128,255)';
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/**
 * Computes a tangent-space Sobel normal map and optional roughness map directly
 * from a loaded albedo image on an offscreen canvas so surfaces catch key/rim lights.
 */
function populateMapsFromImage(
  img: HTMLImageElement,
  normalTex: THREE.CanvasTexture,
  strength: number,
  roughTex?: THREE.CanvasTexture,
  roughMin = 0.35,
  roughMax = 0.92,
  invertRough = true
): void {
  const size = 256;
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = size;
  srcCanvas.height = size;
  const sCtx = srcCanvas.getContext('2d');
  if (!sCtx) return;
  sCtx.drawImage(img, 0, 0, size, size);
  const srcData = sCtx.getImageData(0, 0, size, size).data;

  const luma = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    const idx = i * 4;
    luma[i] = (srcData[idx] * 0.299 + srcData[idx + 1] * 0.587 + srcData[idx + 2] * 0.114) / 255;
  }

  const sample = (x: number, y: number) => {
    const wx = (x + size) % size;
    const wy = (y + size) % size;
    return luma[wy * size + wx];
  };

  const nCanvas = normalTex.image as HTMLCanvasElement;
  nCanvas.width = size;
  nCanvas.height = size;
  const nCtx = nCanvas.getContext('2d')!;
  const nImg = nCtx.createImageData(size, size);
  const nd = nImg.data;

  let rCtx: CanvasRenderingContext2D | null = null;
  let rImg: ImageData | null = null;
  if (roughTex) {
    const rCanvas = roughTex.image as HTMLCanvasElement;
    rCanvas.width = size;
    rCanvas.height = size;
    rCtx = rCanvas.getContext('2d');
    if (rCtx) rImg = rCtx.createImageData(size, size);
  }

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
      const dz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, dz);

      const i4 = (y * size + x) * 4;
      nd[i4] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      nd[i4 + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      nd[i4 + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      nd[i4 + 3] = 255;

      if (rImg) {
        const lum = luma[y * size + x];
        const rv = invertRough ? roughMax - lum * (roughMax - roughMin) : roughMin + lum * (roughMax - roughMin);
        const rc = Math.max(0, Math.min(255, Math.round(rv * 255)));
        rImg.data[i4] = rc;
        rImg.data[i4 + 1] = rc;
        rImg.data[i4 + 2] = rc;
        rImg.data[i4 + 3] = 255;
      }
    }
  }

  nCtx.putImageData(nImg, 0, 0);
  normalTex.needsUpdate = true;
  if (roughTex && rCtx && rImg) {
    rCtx.putImageData(rImg, 0, 0);
    roughTex.needsUpdate = true;
  }
}

function makeRadialCanvas(size: number, innerColor: string, outerColor: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, innerColor);
  g.addColorStop(1, outerColor);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

export function createGameTextures(renderer: THREE.WebGLRenderer): GameTextureSet {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const loader = new THREE.TextureLoader();

  const makeDataTex = (canvas: HTMLCanvasElement, rx: number, ry: number) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.anisotropy = maxAniso;
    return tex;
  };

  const armorNormal = makeDataTex(makeNeutralNormalCanvas(256), 2, 2);
  const armorRough = makeDataTex(makeNoiseCanvas(256, 70, 110, false), 2, 2);
  const barkNormal = makeDataTex(makeNeutralNormalCanvas(256), 2, 4);

  const loadColor = (
    url: string,
    rx: number,
    ry: number,
    onLoaded?: (img: HTMLImageElement) => void
  ) => {
    const tex = loader.load(assetUrl(url), (loaded) => {
      if (onLoaded && loaded.image instanceof HTMLImageElement) {
        onLoaded(loaded.image);
      }
    });
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.anisotropy = maxAniso;
    return tex;
  };

  function linear(url:string){
    const t=loader.load(assetUrl('/assets/world/'+url+'.webp'));
    t.wrapS=t.wrapT=THREE.RepeatWrapping;
    t.anisotropy=maxAniso;
    return t;
  }
  const cobbleMap=loadColor(COBBLE_URL,1,1);
  const cobbleNormal=linear('floor-nor_gl'),cobbleRough=linear('floor-arm');
  const masonryMap=loadColor(MASONRY_URL,1,1);
  const masonryNormal=linear('stone-nor_gl'),masonryARM=linear('stone-arm');
  const gothicWallMap=loadColor(GOTHIC_WALL_URL,1,1);
  const gothicWallNormal=linear('wall-nor_gl');
  const ashMap = loadColor(ASH_URL, 14, 14);
  const armorMap = loadColor(ARMOR_URL, 2, 2, (img) =>
    populateMapsFromImage(img, armorNormal, 2.4, armorRough, 0.24, 0.62, true)
  );
  const barkMap = loadColor(BARK_URL, 2, 4, (img) =>
    populateMapsFromImage(img, barkNormal, 3.8)
  );
  const clothMap = loadColor(CLOTH_URL, 2, 3);

  const stoneBump = makeDataTex(makeNoiseCanvas(256, 130, 128, true), 6, 6);
  const stoneRough = linear('wall-arm');

  const contactShadow = new THREE.CanvasTexture(
    makeRadialCanvas(128, 'rgba(0,0,0,0.72)', 'rgba(0,0,0,0)')
  );
  const softGlow = new THREE.CanvasTexture(
    makeRadialCanvas(128, 'rgba(255,255,255,1)', 'rgba(255,255,255,0)')
  );

  return {
    cobbleMap,
    cobbleNormal,
    cobbleRough,
    masonryMap, masonryNormal, masonryARM,
    gothicWallMap,
    gothicWallNormal,
    ashMap,
    armorMap,
    armorNormal,
    armorRough,
    barkMap,
    barkNormal,
    clothMap,
    stoneBump,
    stoneRough,
    contactShadow,
    softGlow,
    dispose: () => {
      cobbleMap.dispose();
      cobbleNormal.dispose();
      cobbleRough.dispose();
      masonryMap.dispose(); masonryNormal.dispose(); masonryARM.dispose();
      gothicWallMap.dispose();
      gothicWallNormal.dispose();
      ashMap.dispose();
      armorMap.dispose();
      armorNormal.dispose();
      armorRough.dispose();
      barkMap.dispose();
      barkNormal.dispose();
      clothMap.dispose();
      stoneBump.dispose();
      stoneRough.dispose();
      contactShadow.dispose();
      softGlow.dispose();
    },
  };
}
