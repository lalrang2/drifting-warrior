import { TILE_SIZE, VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from '../../ui/theme';
import type { Camera, CameraSnapshot } from '../core/Camera';

export const PARALLAX_SCROLL_FACTORS = {
  sky: 0.05,
  distantHorizon: 0.15,
  midFarArchitecture: 0.35,
  nearBackground: 0.65,
  world: 1.0,
  foreground: 1.15,
} as const;

export type ParallaxLayerId =
  | 'sky'
  | 'distantHorizon'
  | 'midFarArchitecture'
  | 'nearBackground'
  | 'world';

export interface ParallaxLayerSpec {
  id: ParallaxLayerId;
  layerIndex: 0 | 1 | 2 | 3 | 4;
  scrollFactor: number;
  horizonTintRatio: number;
  label: string;
}

export const PARALLAX_LAYER_SPECS: readonly ParallaxLayerSpec[] = [
  {
    id: 'sky',
    layerIndex: 0,
    scrollFactor: PARALLAX_SCROLL_FACTORS.sky,
    horizonTintRatio: 0,
    label: 'Sky Gradient & Celestial Body',
  },
  {
    id: 'distantHorizon',
    layerIndex: 1,
    scrollFactor: PARALLAX_SCROLL_FACTORS.distantHorizon,
    horizonTintRatio: 0.45,
    label: 'Distant Horizon Silhouettes',
  },
  {
    id: 'midFarArchitecture',
    layerIndex: 2,
    scrollFactor: PARALLAX_SCROLL_FACTORS.midFarArchitecture,
    horizonTintRatio: 0.25,
    label: 'Mid-Far Architecture',
  },
  {
    id: 'nearBackground',
    layerIndex: 3,
    scrollFactor: PARALLAX_SCROLL_FACTORS.nearBackground,
    horizonTintRatio: 0,
    label: 'Near-Background Ruins',
  },
  {
    id: 'world',
    layerIndex: 4,
    scrollFactor: PARALLAX_SCROLL_FACTORS.world,
    horizonTintRatio: 0,
    label: 'Gameplay Foreground',
  },
] as const;

export interface ParallaxPaletteConfig {
  deepIndigo: string;
  outlineIndigo: string;
  skyTop: string;
  skyMid1: string;
  skyMid2: string;
  skyMid3: string;
  skyHorizon: string;
  terrainLight: string;
  terrainMid: string;
  terrainShadow: string;
  ancientStone: string;
  ancientAccent: string;
  regimeMetal: string;
  regimeHazard: string;
  ambientGlow: string;
}

export const LOW_CROWN_PARALLAX_PALETTE: ParallaxPaletteConfig = {
  deepIndigo: '#14182B',
  outlineIndigo: '#1A1E33',
  skyTop: '#2B3359',
  skyMid1: '#3B4570',
  skyMid2: '#4C5886',
  skyMid3: '#5C6C98',
  skyHorizon: '#6A7AA6',
  terrainLight: '#A89F91',
  terrainMid: '#7C7267',
  terrainShadow: '#4A433D',
  ancientStone: '#D8C7A8',
  ancientAccent: '#5CA4A9',
  regimeMetal: '#4F5D75',
  regimeHazard: '#E07A5F',
  ambientGlow: '#F2CC8F',
};

export interface ParallaxOffset {
  x: number;
  y: number;
}

export interface ParallaxLayerOffsets {
  sky: ParallaxOffset;
  distantHorizon: ParallaxOffset;
  midFarArchitecture: ParallaxOffset;
  nearBackground: ParallaxOffset;
  world: ParallaxOffset;
}

export interface ParallaxCameraInput {
  x: number;
  y: number;
}

export interface ParallaxRendererOptions {
  palette?: ParallaxPaletteConfig;
}

const BAYER_2X2: readonly [readonly [number, number], readonly [number, number]] = [
  [0, 2],
  [3, 1],
];

const FLOOR_TOP_Y = 19 * TILE_SIZE;

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [43, 51, 89];
  }
  const parsed = Number.parseInt(clean, 16);
  return [(parsed >> 16) & 255, (parsed >> 8) & 255, parsed & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clampChannel = (value: number): number => {
    if (!Number.isFinite(value)) {
      return 26;
    }
    return Math.max(0, Math.min(255, Math.round(value)));
  };
  const toHex = (value: number): string => clampChannel(value).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function mixHexColors(baseHex: string, targetHex: string, ratio: number): string {
  const t = Number.isFinite(ratio) ? Math.max(0, Math.min(1, ratio)) : 0;
  const [r1, g1, b1] = hexToRgb(baseHex);
  const [r2, g2, b2] = hexToRgb(targetHex);
  return rgbToHex(
    r1 + (r2 - r1) * t,
    g1 + (g2 - g1) * t,
    b1 + (b2 - b1) * t,
  );
}

export function computeParallaxOffset(
  cameraX: number,
  cameraY: number,
  scrollFactor: number,
): ParallaxOffset {
  const safeX = Number.isFinite(cameraX) ? cameraX : 0;
  const safeY = Number.isFinite(cameraY) ? cameraY : 0;
  const safeFactor = Number.isFinite(scrollFactor) ? scrollFactor : 1;
  const rx = Math.round(safeX * safeFactor);
  const ry = Math.round(safeY * safeFactor);
  return {
    x: rx === 0 ? 0 : rx,
    y: ry === 0 ? 0 : ry,
  };
}

export function computeWrappedOffset(offset: number, span: number): number {
  if (!Number.isFinite(offset) || !Number.isFinite(span) || span <= 0) {
    return 0;
  }
  const wrapped = ((offset % span) + span) % span;
  return wrapped === 0 ? 0 : wrapped;
}

function isCameraInstance(
  source: Camera | CameraSnapshot | ParallaxCameraInput,
): source is Camera {
  return typeof (source as Camera).getSnapshot === 'function';
}

function createOffscreenCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = VIRTUAL_WIDTH;
  canvas.height = VIRTUAL_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

function createSkyGradientCanvas(palette: ParallaxPaletteConfig): HTMLCanvasElement | null {
  const created = createOffscreenCanvas();
  if (!created) {
    return null;
  }
  const { canvas, ctx } = created;
  const bands = [
    palette.skyTop,
    palette.skyMid1,
    palette.skyMid2,
    palette.skyMid3,
    palette.skyHorizon,
  ];
  const bandRgb = bands.map(hexToRgb);
  const skyImage = ctx.createImageData(VIRTUAL_WIDTH, FLOOR_TOP_Y);
  const pixels = skyImage.data;
  const maxBandIndex = bandRgb.length - 1;

  for (let y = 0; y < FLOOR_TOP_Y; y += 1) {
    const bandPos = (y / Math.max(1, FLOOR_TOP_Y - 1)) * maxBandIndex;
    const baseIndex = Math.min(maxBandIndex - 1, Math.floor(bandPos));
    const frac = bandPos - baseIndex;
    const rowParity = (y >> 1) & 1;
    const lower = bandRgb[baseIndex];
    const upper = bandRgb[baseIndex + 1];

    for (let x = 0; x < VIRTUAL_WIDTH; x += 1) {
      const colParity = (x >> 1) & 1;
      const threshold = (BAYER_2X2[rowParity][colParity] + 0.5) / 4;
      const chosen = frac > threshold ? upper : lower;
      const offset = (y * VIRTUAL_WIDTH + x) * 4;
      pixels[offset] = chosen[0];
      pixels[offset + 1] = chosen[1];
      pixels[offset + 2] = chosen[2];
      pixels[offset + 3] = 255;
    }
  }
  ctx.putImageData(skyImage, 0, 0);
  ctx.fillStyle = palette.terrainShadow;
  ctx.fillRect(0, FLOOR_TOP_Y, VIRTUAL_WIDTH, VIRTUAL_HEIGHT - FLOOR_TOP_Y);
  return canvas;
}

function createCelestialCanvas(palette: ParallaxPaletteConfig): HTMLCanvasElement | null {
  const created = createOffscreenCanvas();
  if (!created) {
    return null;
  }
  const { canvas, ctx } = created;

  const stars: ReadonlyArray<readonly [number, number, boolean]> = [
    [44, 26, true], [96, 52, false], [134, 18, false], [188, 44, true],
    [238, 22, false], [292, 62, false], [336, 30, true], [388, 16, false],
    [432, 48, false], [478, 24, true], [568, 32, false], [608, 60, false],
    [72, 82, false], [216, 86, false], [362, 74, false], [548, 88, false],
  ];
  for (let i = 0; i < stars.length; i += 1) {
    const [sx, sy, cross] = stars[i];
    ctx.fillStyle = i % 2 === 0 ? palette.ancientStone : palette.ambientGlow;
    ctx.fillRect(sx, sy, 1, 1);
    if (cross) {
      ctx.fillStyle = palette.skyMid3;
      ctx.fillRect(sx - 1, sy, 1, 1);
      ctx.fillRect(sx + 1, sy, 1, 1);
      ctx.fillRect(sx, sy - 1, 1, 1);
      ctx.fillRect(sx, sy + 1, 1, 1);
    }
  }

  const moonX = 518;
  const moonY = 38;
  ctx.fillStyle = palette.skyMid2;
  ctx.fillRect(moonX - 1, moonY + 1, 16, 14);
  ctx.fillRect(moonX + 1, moonY - 1, 12, 18);
  ctx.fillStyle = palette.ambientGlow;
  ctx.fillRect(moonX + 1, moonY, 12, 16);
  ctx.fillRect(moonX, moonY + 2, 14, 12);
  ctx.fillStyle = palette.ancientStone;
  ctx.fillRect(moonX + 2, moonY + 2, 10, 12);
  ctx.clearRect(moonX + 6, moonY + 1, 8, 12);
  ctx.fillStyle = palette.skyMid1;
  ctx.fillRect(moonX + 6, moonY + 1, 8, 11);
  ctx.clearRect(moonX + 7, moonY + 1, 7, 10);

  return canvas;
}

function createCloudWispCanvas(palette: ParallaxPaletteConfig): HTMLCanvasElement | null {
  const created = createOffscreenCanvas();
  if (!created) {
    return null;
  }
  const { canvas, ctx } = created;
  const wisps: ReadonlyArray<readonly [number, number, number, number]> = [
    [28, 86, 84, 8],
    [172, 118, 96, 7],
    [340, 94, 78, 8],
    [490, 126, 104, 7],
  ];
  for (const [wx, wy, ww, wh] of wisps) {
    ctx.fillStyle = palette.skyMid2;
    ctx.fillRect(wx + 6, wy, ww - 12, 2);
    ctx.fillStyle = palette.skyMid3;
    ctx.fillRect(wx, wy + 2, ww, wh - 4);
    ctx.fillStyle = palette.skyHorizon;
    for (let dx = 4; dx < ww - 4; dx += 4) {
      ctx.fillRect(wx + dx, wy + wh - 2, 2, 1);
    }
  }
  return canvas;
}

function createDistantHorizonCanvas(palette: ParallaxPaletteConfig): HTMLCanvasElement | null {
  const created = createOffscreenCanvas();
  if (!created) {
    return null;
  }
  const { canvas, ctx } = created;
  const ratio = 0.45;
  const shadow = mixHexColors(palette.terrainShadow, palette.skyHorizon, ratio);
  const mid = mixHexColors(palette.terrainMid, palette.skyHorizon, ratio);
  const light = mixHexColors(palette.terrainLight, palette.skyHorizon, ratio);
  const metal = mixHexColors(palette.regimeMetal, palette.skyHorizon, ratio);

  const ridgeSegments: ReadonlyArray<readonly [number, number, number, boolean]> = [
    [0, 64, 214, false],
    [64, 48, 196, true],
    [112, 56, 174, true],
    [168, 60, 206, false],
    [228, 72, 224, false],
    [300, 64, 192, true],
    [364, 52, 212, false],
    [416, 68, 182, true],
    [484, 58, 200, false],
    [542, 50, 220, false],
    [592, 48, 214, false],
  ];

  for (const [rx, rw, ry, isCitadel] of ridgeSegments) {
    ctx.fillStyle = shadow;
    ctx.fillRect(rx, ry, rw, VIRTUAL_HEIGHT - ry);
    ctx.fillStyle = isCitadel ? metal : mid;
    ctx.fillRect(rx, ry, rw, 8);
    ctx.fillStyle = light;
    ctx.fillRect(rx, ry, Math.max(4, rw - 2), 2);

    if (isCitadel) {
      const spireW = Math.max(12, Math.floor(rw * 0.45));
      const spireX = rx + Math.floor((rw - spireW) * 0.5);
      ctx.fillStyle = shadow;
      ctx.fillRect(spireX, ry - 16, spireW, 16);
      ctx.fillStyle = light;
      ctx.fillRect(spireX, ry - 16, spireW - 2, 2);
    }
  }

  for (let archX = 238; archX <= 284; archX += 16) {
    ctx.clearRect(archX, 232, 8, 24);
  }

  ctx.fillStyle = palette.skyHorizon;
  for (let y = 264; y < FLOOR_TOP_Y; y += 2) {
    const offset = (y >> 1) & 1;
    for (let x = offset * 2; x < VIRTUAL_WIDTH; x += 4) {
      if (y > 282 || (x + y) % 8 === 0) {
        ctx.fillRect(x, y, 2, 1);
      }
    }
  }

  return canvas;
}

function createMidFarArchCanvas(palette: ParallaxPaletteConfig): HTMLCanvasElement | null {
  const created = createOffscreenCanvas();
  if (!created) {
    return null;
  }
  const { canvas, ctx } = created;
  const ratio = 0.25;
  const shadow = mixHexColors(palette.terrainShadow, palette.skyHorizon, ratio);
  const mid = mixHexColors(palette.terrainMid, palette.skyHorizon, ratio);
  const light = mixHexColors(palette.terrainLight, palette.skyHorizon, ratio);
  const ancient = mixHexColors(palette.ancientStone, palette.skyHorizon, ratio);
  const metal = mixHexColors(palette.regimeMetal, palette.skyHorizon, ratio);
  const glow = mixHexColors(palette.ambientGlow, palette.skyHorizon, ratio);

  ctx.fillStyle = shadow;
  ctx.fillRect(0, 246, 28, VIRTUAL_HEIGHT - 246);
  ctx.fillRect(612, 246, 28, VIRTUAL_HEIGHT - 246);
  ctx.fillStyle = mid;
  ctx.fillRect(0, 246, 28, 3);
  ctx.fillRect(612, 246, 28, 3);

  // Multi-arch stepped aqueduct
  ctx.fillStyle = shadow;
  ctx.fillRect(28, 206, 184, VIRTUAL_HEIGHT - 206);
  ctx.fillStyle = mid;
  ctx.fillRect(28, 206, 180, 14);
  ctx.fillStyle = light;
  ctx.fillRect(28, 206, 184, 2);
  ctx.fillStyle = ancient;
  ctx.fillRect(28, 212, 184, 2);
  for (let ax = 42; ax <= 178; ax += 34) {
    ctx.clearRect(ax, 232, 20, 48);
    ctx.clearRect(ax + 3, 226, 14, 6);
    ctx.fillStyle = mid;
    ctx.fillRect(ax + 3, 224, 14, 2);
  }

  // Archive bell-tower with regime signal mast
  ctx.fillStyle = shadow;
  ctx.fillRect(232, 174, 68, VIRTUAL_HEIGHT - 174);
  ctx.fillStyle = mid;
  ctx.fillRect(234, 176, 56, 128);
  ctx.fillStyle = ancient;
  ctx.fillRect(240, 160, 52, 16);
  ctx.fillStyle = light;
  ctx.fillRect(248, 150, 36, 10);
  ctx.fillStyle = glow;
  ctx.fillRect(256, 188, 6, 10);
  ctx.fillRect(270, 188, 6, 10);
  ctx.fillRect(262, 214, 8, 12);
  ctx.fillStyle = metal;
  ctx.fillRect(288, 152, 6, 56);

  // Tiered Low Crown rooftops
  const houses: ReadonlyArray<readonly [number, number, number, number]> = [
    [322, 198, 56, 106],
    [382, 214, 64, 90],
  ];
  for (const [hx, hy, hw, hh] of houses) {
    ctx.fillStyle = shadow;
    ctx.fillRect(hx, hy, hw, hh + (VIRTUAL_HEIGHT - FLOOR_TOP_Y));
    ctx.fillStyle = mid;
    ctx.fillRect(hx + 2, hy + 2, hw - 10, hh - 2);
    ctx.fillStyle = light;
    ctx.fillRect(hx - 2, hy - 4, hw + 4, 4);
    ctx.fillStyle = glow;
    ctx.fillRect(hx + 10, hy + 14, 6, 8);
    ctx.fillRect(hx + hw - 22, hy + 14, 6, 8);
  }

  // Regime steel relay pylon + catenary span
  ctx.fillStyle = shadow;
  ctx.fillRect(468, 168, 56, VIRTUAL_HEIGHT - 168);
  ctx.fillStyle = metal;
  ctx.fillRect(470, 170, 48, 134);
  ctx.fillStyle = light;
  ctx.fillRect(466, 166, 60, 4);
  ctx.clearRect(482, 186, 26, 22);
  ctx.clearRect(482, 220, 26, 24);
  ctx.fillStyle = metal;
  ctx.fillRect(482, 196, 26, 2);
  ctx.fillRect(494, 186, 2, 22);

  // Stepped viaduct linking to wrap boundary
  ctx.fillStyle = shadow;
  ctx.fillRect(546, 222, 66, VIRTUAL_HEIGHT - 222);
  ctx.fillStyle = mid;
  ctx.fillRect(546, 222, 62, 10);
  ctx.fillStyle = light;
  ctx.fillRect(546, 222, 66, 2);
  ctx.clearRect(564, 244, 28, 38);

  return canvas;
}

function drawRuinedArch(
  ctx: CanvasRenderingContext2D,
  x: number,
  topY: number,
  width: number,
  palette: ParallaxPaletteConfig,
  withRegimePlate: boolean,
): void {
  const height = FLOOR_TOP_Y - topY;
  ctx.fillStyle = palette.outlineIndigo;
  ctx.fillRect(x, topY, width, height);
  ctx.fillStyle = palette.terrainShadow;
  ctx.fillRect(x + 1, topY + 1, width - 2, height - 1);
  ctx.fillStyle = palette.terrainMid;
  ctx.fillRect(x + 2, topY + 2, width - 8, 14);
  ctx.fillStyle = palette.terrainLight;
  ctx.fillRect(x + 2, topY + 2, width - 4, 2);

  ctx.fillStyle = palette.ancientStone;
  ctx.fillRect(x + Math.floor(width * 0.5) - 6, topY + 4, 12, 8);
  ctx.fillStyle = palette.ancientAccent;
  ctx.fillRect(x + 6, topY + 11, width - 12, 2);

  const innerW = width - 28;
  const innerX = x + 14;
  ctx.clearRect(innerX, topY + 20, innerW, height - 20);
  ctx.clearRect(innerX + 4, topY + 16, innerW - 8, 4);
  ctx.fillStyle = palette.outlineIndigo;
  ctx.fillRect(innerX - 1, topY + 20, 1, height - 20);
  ctx.fillRect(innerX + innerW, topY + 20, 1, height - 20);

  if (withRegimePlate) {
    ctx.fillStyle = palette.regimeMetal;
    ctx.fillRect(x + 2, topY + 38, 10, 28);
    ctx.fillStyle = palette.outlineIndigo;
    ctx.fillRect(x + 4, topY + 40, 2, 2);
    ctx.fillRect(x + 4, topY + 62, 2, 2);
  }
}

function createNearRuinsCanvas(palette: ParallaxPaletteConfig): HTMLCanvasElement | null {
  const created = createOffscreenCanvas();
  if (!created) {
    return null;
  }
  const { canvas, ctx } = created;

  drawRuinedArch(ctx, 44, 198, 88, palette, true);
  drawRuinedArch(ctx, 368, 204, 84, palette, false);

  // Near-background Low Crown courtyard house
  ctx.fillStyle = palette.outlineIndigo;
  ctx.fillRect(198, 208, 88, FLOOR_TOP_Y - 208);
  ctx.fillStyle = palette.terrainShadow;
  ctx.fillRect(199, 209, 86, FLOOR_TOP_Y - 209);
  ctx.fillStyle = palette.terrainMid;
  ctx.fillRect(201, 211, 74, FLOOR_TOP_Y - 211);
  ctx.fillStyle = palette.ancientStone;
  ctx.fillRect(194, 202, 96, 6);
  ctx.fillStyle = palette.terrainLight;
  ctx.fillRect(194, 202, 94, 2);
  ctx.fillStyle = palette.outlineIndigo;
  ctx.fillRect(216, 226, 16, 20);
  ctx.fillRect(248, 226, 16, 20);
  ctx.fillStyle = palette.ambientGlow;
  ctx.fillRect(218, 228, 12, 16);
  ctx.fillRect(250, 228, 12, 16);

  // Bolted regime steel conduit housing over ancient stone stairs
  ctx.fillStyle = palette.outlineIndigo;
  ctx.fillRect(514, 230, 74, FLOOR_TOP_Y - 230);
  ctx.fillStyle = palette.terrainShadow;
  ctx.fillRect(515, 231, 72, FLOOR_TOP_Y - 231);
  ctx.fillStyle = palette.regimeMetal;
  ctx.fillRect(517, 233, 66, 44);
  ctx.fillStyle = palette.terrainLight;
  ctx.fillRect(517, 233, 66, 2);
  ctx.fillStyle = palette.regimeHazard;
  ctx.fillRect(524, 242, 6, 3);
  ctx.fillRect(566, 242, 6, 3);

  // Low stepped balustrade & parapet base
  const wallRuns: ReadonlyArray<readonly [number, number, number]> = [
    [0, 44, 286],
    [132, 66, 288],
    [286, 82, 286],
    [452, 62, 288],
    [588, 52, 286],
  ];
  for (const [wx, ww, wy] of wallRuns) {
    ctx.fillStyle = palette.outlineIndigo;
    ctx.fillRect(wx, wy, ww, FLOOR_TOP_Y - wy);
    ctx.fillStyle = palette.terrainShadow;
    ctx.fillRect(wx, wy + 1, ww, FLOOR_TOP_Y - wy - 1);
    ctx.fillStyle = palette.terrainMid;
    ctx.fillRect(wx, wy + 2, ww, 6);
    ctx.fillStyle = palette.terrainLight;
    ctx.fillRect(wx, wy + 1, ww, 2);
  }

  ctx.fillStyle = palette.terrainShadow;
  ctx.fillRect(0, FLOOR_TOP_Y, VIRTUAL_WIDTH, VIRTUAL_HEIGHT - FLOOR_TOP_Y);

  return canvas;
}

function drawWrappedStrip(
  ctx: CanvasRenderingContext2D,
  strip: HTMLCanvasElement,
  scrollX: number,
  scrollY: number,
  bottomFillHex?: string,
): void {
  const w = strip.width;
  const h = strip.height;
  const wrapX = computeWrappedOffset(scrollX, w);
  const clampedDestY = Math.max(-48, Math.min(48, -scrollY));
  const firstW = w - wrapX;

  ctx.drawImage(strip, wrapX, 0, firstW, h, 0, clampedDestY, firstW, h);
  if (wrapX > 0) {
    ctx.drawImage(strip, 0, 0, wrapX, h, firstW, clampedDestY, wrapX, h);
  }
  if (clampedDestY < 0 && bottomFillHex) {
    ctx.fillStyle = bottomFillHex;
    ctx.fillRect(0, h + clampedDestY, w, -clampedDestY);
  }
}

export class ParallaxRenderer {
  private readonly palette: ParallaxPaletteConfig;
  private baked = false;
  private skyGradientCanvas: HTMLCanvasElement | null = null;
  private celestialCanvas: HTMLCanvasElement | null = null;
  private cloudWispCanvas: HTMLCanvasElement | null = null;
  private distantHorizonCanvas: HTMLCanvasElement | null = null;
  private midFarArchCanvas: HTMLCanvasElement | null = null;
  private nearRuinsCanvas: HTMLCanvasElement | null = null;

  constructor(options: ParallaxRendererOptions = {}) {
    this.palette = { ...(options.palette ?? LOW_CROWN_PARALLAX_PALETTE) };
    this.ensureBaked();
  }

  public ensureBaked(): void {
    if (this.baked || typeof document === 'undefined') {
      return;
    }
    this.skyGradientCanvas = createSkyGradientCanvas(this.palette);
    this.celestialCanvas = createCelestialCanvas(this.palette);
    this.cloudWispCanvas = createCloudWispCanvas(this.palette);
    this.distantHorizonCanvas = createDistantHorizonCanvas(this.palette);
    this.midFarArchCanvas = createMidFarArchCanvas(this.palette);
    this.nearRuinsCanvas = createNearRuinsCanvas(this.palette);
    this.baked = true;
  }

  public getPalette(): ParallaxPaletteConfig {
    return { ...this.palette };
  }

  public getLayerSpecs(): readonly ParallaxLayerSpec[] {
    return PARALLAX_LAYER_SPECS;
  }

  public getLayerOffsets(
    camera?: Camera | CameraSnapshot | ParallaxCameraInput | null,
  ): ParallaxLayerOffsets {
    const camPos = this.resolveCameraPosition(camera);
    return {
      sky: computeParallaxOffset(camPos.x, camPos.y, PARALLAX_SCROLL_FACTORS.sky),
      distantHorizon: computeParallaxOffset(
        camPos.x,
        camPos.y,
        PARALLAX_SCROLL_FACTORS.distantHorizon,
      ),
      midFarArchitecture: computeParallaxOffset(
        camPos.x,
        camPos.y,
        PARALLAX_SCROLL_FACTORS.midFarArchitecture,
      ),
      nearBackground: computeParallaxOffset(
        camPos.x,
        camPos.y,
        PARALLAX_SCROLL_FACTORS.nearBackground,
      ),
      world: computeParallaxOffset(camPos.x, camPos.y, PARALLAX_SCROLL_FACTORS.world),
    };
  }

  public renderBackdropLayers(
    ctx: CanvasRenderingContext2D,
    camera: Camera | CameraSnapshot | ParallaxCameraInput | null,
    elapsedSec = 0,
  ): ParallaxLayerOffsets {
    this.ensureBaked();
    ctx.imageSmoothingEnabled = false;
    const offsets = this.getLayerOffsets(camera);

    // Layer 0 (0.05x): Bayer-dithered sky gradient, drifting cloud wisps & celestial body
    if (this.skyGradientCanvas) {
      ctx.drawImage(this.skyGradientCanvas, 0, 0);
    } else {
      ctx.fillStyle = this.palette.skyTop;
      ctx.fillRect(0, 0, VIRTUAL_WIDTH, FLOOR_TOP_Y);
      ctx.fillStyle = this.palette.terrainShadow;
      ctx.fillRect(0, FLOOR_TOP_Y, VIRTUAL_WIDTH, VIRTUAL_HEIGHT - FLOOR_TOP_Y);
    }

    const cloudDrift = Number.isFinite(elapsedSec) ? Math.round(elapsedSec * 2) : 0;
    if (this.cloudWispCanvas) {
      drawWrappedStrip(
        ctx,
        this.cloudWispCanvas,
        offsets.sky.x + cloudDrift,
        offsets.sky.y,
      );
    }
    if (this.celestialCanvas) {
      drawWrappedStrip(ctx, this.celestialCanvas, offsets.sky.x, offsets.sky.y);
    }

    // Layer 1 (0.15x): Distant horizon silhouettes tinted 45% toward horizon
    if (this.distantHorizonCanvas) {
      const l1Bottom = mixHexColors(
        this.palette.terrainShadow,
        this.palette.skyHorizon,
        0.45,
      );
      drawWrappedStrip(
        ctx,
        this.distantHorizonCanvas,
        offsets.distantHorizon.x,
        offsets.distantHorizon.y,
        l1Bottom,
      );
    }

    // Layer 2 (0.35x): Mid-far architecture tinted 25% toward horizon
    if (this.midFarArchCanvas) {
      const l2Bottom = mixHexColors(
        this.palette.terrainShadow,
        this.palette.skyHorizon,
        0.25,
      );
      drawWrappedStrip(
        ctx,
        this.midFarArchCanvas,
        offsets.midFarArchitecture.x,
        offsets.midFarArchitecture.y,
        l2Bottom,
      );
    }

    // Layer 3 (0.65x): Near-background weathered stone ruins & regime conduits
    if (this.nearRuinsCanvas) {
      drawWrappedStrip(
        ctx,
        this.nearRuinsCanvas,
        offsets.nearBackground.x,
        offsets.nearBackground.y,
        this.palette.terrainShadow,
      );
    }

    return offsets;
  }

  private resolveCameraPosition(
    camera?: Camera | CameraSnapshot | ParallaxCameraInput | null,
  ): ParallaxCameraInput {
    if (!camera) {
      return { x: 0, y: 0 };
    }
    const source = isCameraInstance(camera) ? camera.getSnapshot() : camera;
    return {
      x: Number.isFinite(source.x) ? source.x : 0,
      y: Number.isFinite(source.y) ? source.y : 0,
    };
  }
}

export function createParallaxRenderer(
  options?: ParallaxRendererOptions,
): ParallaxRenderer {
  return new ParallaxRenderer(options);
}
