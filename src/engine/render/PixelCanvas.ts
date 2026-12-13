import type { UserSettings } from '../../data/schemas';
import { TILE_SIZE, VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from '../../ui/theme';

export const LOW_CROWN_PALETTE = {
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
} as const;

export interface CanvasDisplayMetrics {
  virtualWidth: number;
  virtualHeight: number;
  displayWidth: number;
  displayHeight: number;
  integerScale: number;
  fittedScale: number;
}

const SKY_BAND_HEX = [
  LOW_CROWN_PALETTE.skyTop,
  LOW_CROWN_PALETTE.skyMid1,
  LOW_CROWN_PALETTE.skyMid2,
  LOW_CROWN_PALETTE.skyMid3,
  LOW_CROWN_PALETTE.skyHorizon,
] as const;

const BAYER_2X2: readonly [readonly [number, number], readonly [number, number]] = [
  [0, 2],
  [3, 1],
];

const FLOOR_TOP_Y = 19 * TILE_SIZE;

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const parsed = Number.parseInt(clean, 16);
  if (!Number.isFinite(parsed)) {
    return [43, 51, 89];
  }
  return [(parsed >> 16) & 255, (parsed >> 8) & 255, parsed & 255];
}

export function computeIntegerCanvasMetrics(
  viewportWidth: number,
  viewportHeight: number,
  pixelScale: UserSettings['pixelScale'] = 'auto',
): CanvasDisplayMetrics {
  const safeWidth = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : VIRTUAL_WIDTH;
  const safeHeight = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : VIRTUAL_HEIGHT;

  const maxFitScale = Math.min(safeWidth / VIRTUAL_WIDTH, safeHeight / VIRTUAL_HEIGHT);
  if (maxFitScale >= 1) {
    const maxIntegerScale = Math.max(1, Math.floor(maxFitScale));
    const chosenScale =
      pixelScale === 'auto'
        ? maxIntegerScale
        : Math.max(1, Math.min(pixelScale, maxIntegerScale));
    return {
      virtualWidth: VIRTUAL_WIDTH,
      virtualHeight: VIRTUAL_HEIGHT,
      displayWidth: VIRTUAL_WIDTH * chosenScale,
      displayHeight: VIRTUAL_HEIGHT * chosenScale,
      integerScale: chosenScale,
      fittedScale: chosenScale,
    };
  }

  const displayWidth = Math.max(1, Math.floor(VIRTUAL_WIDTH * maxFitScale));
  const displayHeight = Math.max(1, Math.floor(VIRTUAL_HEIGHT * maxFitScale));
  return {
    virtualWidth: VIRTUAL_WIDTH,
    virtualHeight: VIRTUAL_HEIGHT,
    displayWidth,
    displayHeight,
    integerScale: 1,
    fittedScale: maxFitScale,
  };
}

function drawStoneTile(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  isTopRow: boolean,
  tileCol: number,
): void {
  ctx.fillStyle = LOW_CROWN_PALETTE.terrainShadow;
  ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

  ctx.fillStyle = LOW_CROWN_PALETTE.terrainMid;
  ctx.fillRect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);

  if (isTopRow) {
    ctx.fillStyle = LOW_CROWN_PALETTE.terrainLight;
    ctx.fillRect(px + 1, py + 1, TILE_SIZE - 2, 3);
    ctx.fillStyle = LOW_CROWN_PALETTE.ancientStone;
    for (let dx = 2; dx < TILE_SIZE - 2; dx += 3) {
      ctx.fillRect(px + dx, py + 1, 2, 1);
    }
    ctx.fillStyle = LOW_CROWN_PALETTE.outlineIndigo;
    ctx.fillRect(px, py, TILE_SIZE, 1);
  } else {
    ctx.fillStyle = LOW_CROWN_PALETTE.terrainLight;
    ctx.fillRect(px + 1, py + 1, TILE_SIZE - 3, 1);
    ctx.fillStyle = LOW_CROWN_PALETTE.outlineIndigo;
    ctx.fillRect(px, py + TILE_SIZE - 1, TILE_SIZE, 1);
  }

  ctx.fillStyle = LOW_CROWN_PALETTE.outlineIndigo;
  const seamOffset = isTopRow ? 8 : (tileCol % 2 === 0 ? 4 : 11);
  ctx.fillRect(px + seamOffset, py + 4, 1, TILE_SIZE - 5);

  if (isTopRow && tileCol >= 17 && tileCol <= 22) {
    ctx.fillStyle = LOW_CROWN_PALETTE.ancientAccent;
    ctx.fillRect(px + 2, py + 7, TILE_SIZE - 4, 2);
  }
}

function drawLanternPost(ctx: CanvasRenderingContext2D, baseX: number, floorY: number): void {
  ctx.fillStyle = LOW_CROWN_PALETTE.outlineIndigo;
  ctx.fillRect(baseX - 2, floorY - 30, 5, 30);
  ctx.fillStyle = LOW_CROWN_PALETTE.regimeMetal;
  ctx.fillRect(baseX - 1, floorY - 29, 3, 29);
  ctx.fillStyle = LOW_CROWN_PALETTE.terrainLight;
  ctx.fillRect(baseX - 1, floorY - 29, 1, 28);

  ctx.fillStyle = LOW_CROWN_PALETTE.outlineIndigo;
  ctx.fillRect(baseX - 4, floorY - 37, 9, 8);
  ctx.fillStyle = LOW_CROWN_PALETTE.ancientStone;
  ctx.fillRect(baseX - 3, floorY - 36, 7, 1);
  ctx.fillStyle = LOW_CROWN_PALETTE.ambientGlow;
  ctx.fillRect(baseX - 2, floorY - 35, 5, 5);
}

function createLowCrownBackdrop(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const offscreen = document.createElement('canvas');
  offscreen.width = VIRTUAL_WIDTH;
  offscreen.height = VIRTUAL_HEIGHT;
  const ctx = offscreen.getContext('2d', { alpha: false }) ?? offscreen.getContext('2d');
  if (!ctx) {
    return null;
  }
  ctx.imageSmoothingEnabled = false;

  const bandRgb = SKY_BAND_HEX.map(hexToRgb);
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

  const starPositions: ReadonlyArray<readonly [number, number]> = [
    [54, 34], [118, 22], [186, 48], [262, 28], [344, 42],
    [422, 19], [496, 52], [588, 30], [88, 74], [308, 66],
  ];
  for (let i = 0; i < starPositions.length; i += 1) {
    const [sx, sy] = starPositions[i];
    ctx.fillStyle = i % 2 === 0 ? LOW_CROWN_PALETTE.ancientStone : LOW_CROWN_PALETTE.ambientGlow;
    ctx.fillRect(sx, sy, 1, 1);
  }

  ctx.fillStyle = LOW_CROWN_PALETTE.ambientGlow;
  ctx.fillRect(524, 42, 14, 14);
  ctx.fillStyle = LOW_CROWN_PALETTE.ancientStone;
  ctx.fillRect(526, 44, 10, 10);
  ctx.fillStyle = LOW_CROWN_PALETTE.skyMid1;
  ctx.fillRect(529, 43, 10, 10);

  const spires: ReadonlyArray<readonly [number, number, number]> = [
    [0, 56, 220], [56, 48, 196], [104, 68, 234], [172, 52, 212],
    [224, 72, 184], [296, 92, 170], [388, 60, 206], [448, 84, 224],
    [532, 58, 198], [590, 50, 214],
  ];
  for (const [rx, rw, ry] of spires) {
    ctx.fillStyle = LOW_CROWN_PALETTE.skyMid1;
    ctx.fillRect(rx, ry, rw, FLOOR_TOP_Y - ry);
    ctx.fillStyle = LOW_CROWN_PALETTE.regimeMetal;
    ctx.fillRect(rx + 2, ry + 2, Math.max(4, rw - 6), 2);
  }

  ctx.fillStyle = LOW_CROWN_PALETTE.outlineIndigo;
  ctx.fillRect(142, 218, 28, 86);
  ctx.fillStyle = LOW_CROWN_PALETTE.terrainShadow;
  ctx.fillRect(143, 219, 26, 85);
  ctx.fillStyle = LOW_CROWN_PALETTE.terrainMid;
  ctx.fillRect(145, 221, 18, 83);
  ctx.fillStyle = LOW_CROWN_PALETTE.regimeMetal;
  ctx.fillRect(144, 236, 24, 18);
  ctx.fillStyle = LOW_CROWN_PALETTE.outlineIndigo;
  ctx.fillRect(146, 238, 2, 2);
  ctx.fillRect(164, 238, 2, 2);
  ctx.fillRect(146, 250, 2, 2);
  ctx.fillRect(164, 250, 2, 2);

  ctx.fillStyle = LOW_CROWN_PALETTE.outlineIndigo;
  ctx.fillRect(468, 228, 34, 76);
  ctx.fillStyle = LOW_CROWN_PALETTE.terrainShadow;
  ctx.fillRect(469, 229, 32, 75);
  ctx.fillStyle = LOW_CROWN_PALETTE.terrainMid;
  ctx.fillRect(471, 231, 24, 73);
  ctx.fillStyle = LOW_CROWN_PALETTE.ancientStone;
  ctx.fillRect(471, 231, 24, 2);

  drawLanternPost(ctx, 240, FLOOR_TOP_Y);
  drawLanternPost(ctx, 400, FLOOR_TOP_Y);

  const cols = VIRTUAL_WIDTH / TILE_SIZE;
  for (let rowY = FLOOR_TOP_Y; rowY < VIRTUAL_HEIGHT; rowY += TILE_SIZE) {
    const isTopRow = rowY === FLOOR_TOP_Y;
    for (let col = 0; col < cols; col += 1) {
      drawStoneTile(ctx, col * TILE_SIZE, rowY, isTopRow, col);
    }
  }

  return offscreen;
}

export class PixelCanvas {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private backdropCanvas: HTMLCanvasElement | null = null;
  private metrics: CanvasDisplayMetrics = computeIntegerCanvasMetrics(
    VIRTUAL_WIDTH,
    VIRTUAL_HEIGHT,
    'auto',
  );

  constructor(canvas?: HTMLCanvasElement | null) {
    if (canvas) {
      this.attachCanvas(canvas);
    }
  }

  public attachCanvas(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;
    if (canvas.width !== VIRTUAL_WIDTH) {
      canvas.width = VIRTUAL_WIDTH;
    }
    if (canvas.height !== VIRTUAL_HEIGHT) {
      canvas.height = VIRTUAL_HEIGHT;
    }
    canvas.style.imageRendering = 'pixelated';
    this.ctx = canvas.getContext('2d', { alpha: false }) ?? canvas.getContext('2d');
    if (this.ctx) {
      this.ctx.imageSmoothingEnabled = false;
    }
    if (!this.backdropCanvas) {
      this.backdropCanvas = createLowCrownBackdrop();
    }
  }

  public detachCanvas(): void {
    this.canvas = null;
    this.ctx = null;
  }

  public getCanvas(): HTMLCanvasElement | null {
    return this.canvas;
  }

  public getContext(): CanvasRenderingContext2D | null {
    return this.ctx;
  }

  public getVirtualSize(): { width: number; height: number } {
    return { width: VIRTUAL_WIDTH, height: VIRTUAL_HEIGHT };
  }

  public getDisplayMetrics(): CanvasDisplayMetrics {
    return this.metrics;
  }

  public isImageSmoothingEnabled(): boolean {
    return this.ctx ? this.ctx.imageSmoothingEnabled : false;
  }

  public resizeToViewport(
    viewportWidth: number,
    viewportHeight: number,
    pixelScale: UserSettings['pixelScale'] = 'auto',
  ): CanvasDisplayMetrics {
    const next = computeIntegerCanvasMetrics(viewportWidth, viewportHeight, pixelScale);
    this.metrics = next;
    if (this.canvas) {
      if (this.canvas.width !== VIRTUAL_WIDTH) {
        this.canvas.width = VIRTUAL_WIDTH;
      }
      if (this.canvas.height !== VIRTUAL_HEIGHT) {
        this.canvas.height = VIRTUAL_HEIGHT;
      }
      this.canvas.style.width = `${next.displayWidth}px`;
      this.canvas.style.height = `${next.displayHeight}px`;
      this.canvas.style.imageRendering = 'pixelated';
    }
    if (this.ctx) {
      this.ctx.imageSmoothingEnabled = false;
    }
    return next;
  }

  public beginFrame(clearColor: string = LOW_CROWN_PALETTE.skyTop): CanvasRenderingContext2D | null {
    const ctx = this.ctx;
    if (!ctx) {
      return null;
    }
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = clearColor;
    ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
    return ctx;
  }

  public renderBaselineScene(tickCount: number, elapsedSec: number): void {
    const ctx = this.ctx;
    if (!ctx) {
      return;
    }
    ctx.imageSmoothingEnabled = false;

    if (this.backdropCanvas) {
      ctx.drawImage(this.backdropCanvas, 0, 0);
    } else {
      ctx.fillStyle = LOW_CROWN_PALETTE.skyTop;
      ctx.fillRect(0, 0, VIRTUAL_WIDTH, FLOOR_TOP_Y);
      ctx.fillStyle = LOW_CROWN_PALETTE.terrainMid;
      ctx.fillRect(0, FLOOR_TOP_Y, VIRTUAL_WIDTH, VIRTUAL_HEIGHT - FLOOR_TOP_Y);
    }

    const glowAlpha = 0.22 + 0.08 * Math.sin(elapsedSec * 2.4);
    ctx.save();
    ctx.globalAlpha = glowAlpha;
    ctx.fillStyle = LOW_CROWN_PALETTE.ambientGlow;
    ctx.fillRect(232, FLOOR_TOP_Y - 41, 17, 17);
    ctx.fillRect(392, FLOOR_TOP_Y - 41, 17, 17);
    ctx.restore();

    const runePulse = 0.45 + 0.35 * Math.sin(elapsedSec * 1.8);
    ctx.save();
    ctx.globalAlpha = runePulse;
    ctx.fillStyle = LOW_CROWN_PALETTE.ancientAccent;
    ctx.fillRect(280, FLOOR_TOP_Y + 7, 80, 2);
    ctx.restore();

    if ((tickCount % 90) < 20) {
      ctx.fillStyle = LOW_CROWN_PALETTE.regimeHazard;
      ctx.fillRect(154, 245, 4, 2);
    }

    ctx.fillStyle = LOW_CROWN_PALETTE.ambientGlow;
    for (let i = 0; i < 10; i += 1) {
      const mx = Math.round(((i * 67 + elapsedSec * (9 + (i % 4) * 3)) % (VIRTUAL_WIDTH - 16)) + 8);
      const my = Math.round(140 + ((i * 29) % 140) + Math.sin(elapsedSec * 1.4 + i) * 5);
      ctx.fillRect(mx, my, i % 3 === 0 ? 2 : 1, 1);
    }
  }
}
