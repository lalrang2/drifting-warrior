import type { UserSettings } from '../../data/schemas';
import { TILE_SIZE, VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from '../../ui/theme';
import type { Camera, CameraSnapshot } from '../core/Camera';
import type { HeroEntity } from '../entities/HeroEntity';
import type { SolidGroundPad } from '../entities/HeroEntity';
import { getSlopeSurfaceY } from '../physics/CollisionSolver';
import type { CollisionRect } from '../physics/CollisionSolver';
import {
  LOW_CROWN_DIEGETIC_PLAQUES,
  LOW_CROWN_PLAYGROUND_ONE_WAY_PLATFORMS,
  LOW_CROWN_PLAYGROUND_SLOPES,
  LOW_CROWN_PLAYGROUND_WALLS_AND_TERRACES,
  LOW_CROWN_STAMINA_PADS,
  LowCrownPlayground,
} from '../world/LowCrownPlayground';
import type { DiegeticPlaque, StaminaPad } from '../world/LowCrownPlayground';
import { HERO_PALETTE, HeroSpriteRenderer } from './HeroSpriteRenderer';
import {
  LOW_CROWN_PARALLAX_PALETTE,
  ParallaxRenderer,
} from './ParallaxRenderer';
import type { ParallaxLayerOffsets } from './ParallaxRenderer';
import { ParticlePool, computeHeroNozzlePositions } from './ParticlePool';

export const LOW_CROWN_WORLD_WIDTH = 60 * TILE_SIZE;
export const LOW_CROWN_WORLD_HEIGHT = VIRTUAL_HEIGHT;

export const LOW_CROWN_PALETTE = {
  deepIndigo: LOW_CROWN_PARALLAX_PALETTE.deepIndigo,
  outlineIndigo: LOW_CROWN_PARALLAX_PALETTE.outlineIndigo,
  skyTop: LOW_CROWN_PARALLAX_PALETTE.skyTop,
  skyMid1: LOW_CROWN_PARALLAX_PALETTE.skyMid1,
  skyMid2: LOW_CROWN_PARALLAX_PALETTE.skyMid2,
  skyMid3: LOW_CROWN_PARALLAX_PALETTE.skyMid3,
  skyHorizon: LOW_CROWN_PARALLAX_PALETTE.skyHorizon,
  terrainLight: LOW_CROWN_PARALLAX_PALETTE.terrainLight,
  terrainMid: LOW_CROWN_PARALLAX_PALETTE.terrainMid,
  terrainShadow: LOW_CROWN_PARALLAX_PALETTE.terrainShadow,
  ancientStone: LOW_CROWN_PARALLAX_PALETTE.ancientStone,
  ancientAccent: LOW_CROWN_PARALLAX_PALETTE.ancientAccent,
  regimeMetal: LOW_CROWN_PARALLAX_PALETTE.regimeMetal,
  regimeHazard: LOW_CROWN_PARALLAX_PALETTE.regimeHazard,
  ambientGlow: LOW_CROWN_PARALLAX_PALETTE.ambientGlow,
} as const;

export interface CanvasDisplayMetrics {
  virtualWidth: number;
  virtualHeight: number;
  displayWidth: number;
  displayHeight: number;
  integerScale: number;
  fittedScale: number;
}

export interface CameraDrawState {
  x: number;
  y: number;
  drawX: number;
  drawY: number;
  zoom: number;
  centerX: number;
  centerY: number;
}

const FLOOR_TOP_Y = 19 * TILE_SIZE;
const DEFAULT_CENTER_DRAW_X = (LOW_CROWN_WORLD_WIDTH - VIRTUAL_WIDTH) / 2;

export function snapPixelCoord(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const rounded = Math.round(value);
  return rounded === 0 ? 0 : rounded;
}

function isCameraInstance(value: Camera | CameraSnapshot): value is Camera {
  return typeof (value as Camera).getSnapshot === 'function';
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

  if (isTopRow && tileCol >= 20 && tileCol <= 39) {
    ctx.fillStyle = LOW_CROWN_PALETTE.ancientAccent;
    ctx.fillRect(px + 2, py + 7, TILE_SIZE - 4, 2);
    if (tileCol === 20 || tileCol === 39) {
      const markerX = tileCol === 20 ? px + 1 : px + TILE_SIZE - 5;
      ctx.fillStyle = LOW_CROWN_PALETTE.outlineIndigo;
      ctx.fillRect(markerX, py + 2, 4, TILE_SIZE - 3);
      ctx.fillStyle = LOW_CROWN_PALETTE.ancientStone;
      ctx.fillRect(markerX + 1, py + 3, 2, TILE_SIZE - 5);
      ctx.fillStyle = LOW_CROWN_PALETTE.ancientAccent;
      ctx.fillRect(markerX + 1, py + 7, 2, 2);
    }
  }
}

function drawSanctuaryPadEmblem(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  floorY: number,
): void {
  ctx.fillStyle = LOW_CROWN_PALETTE.outlineIndigo;
  ctx.fillRect(centerX - 13, floorY + 2, 26, 12);
  ctx.fillStyle = LOW_CROWN_PALETTE.terrainShadow;
  ctx.fillRect(centerX - 12, floorY + 3, 24, 10);
  ctx.fillStyle = LOW_CROWN_PALETTE.ancientStone;
  ctx.fillRect(centerX - 10, floorY + 4, 20, 2);
  ctx.fillStyle = LOW_CROWN_PALETTE.ancientAccent;
  ctx.fillRect(centerX - 8, floorY + 7, 16, 3);
  ctx.fillStyle = LOW_CROWN_PALETTE.ambientGlow;
  ctx.fillRect(centerX - 2, floorY + 7, 4, 3);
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

function drawRegimeCheckpointPillar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  ctx.fillStyle = LOW_CROWN_PALETTE.outlineIndigo;
  ctx.fillRect(x, y, width, height);
  ctx.fillStyle = LOW_CROWN_PALETTE.terrainShadow;
  ctx.fillRect(x + 1, y + 1, width - 2, height - 1);
  ctx.fillStyle = LOW_CROWN_PALETTE.terrainMid;
  ctx.fillRect(x + 3, y + 3, width - 10, height - 3);
  ctx.fillStyle = LOW_CROWN_PALETTE.ancientStone;
  ctx.fillRect(x + 3, y + 3, width - 10, 2);
  ctx.fillStyle = LOW_CROWN_PALETTE.regimeMetal;
  ctx.fillRect(x + 2, y + 18, width - 4, 18);
  ctx.fillStyle = LOW_CROWN_PALETTE.outlineIndigo;
  ctx.fillRect(x + 4, y + 20, 2, 2);
  ctx.fillRect(x + width - 6, y + 20, 2, 2);
  ctx.fillRect(x + 4, y + 32, 2, 2);
  ctx.fillRect(x + width - 6, y + 32, 2, 2);
}

function drawSolidMasonryBlock(ctx: CanvasRenderingContext2D, block: SolidGroundPad): void {
  const x = Math.round(block.x);
  const y = Math.round(block.y);
  const w = Math.round(block.width);
  const h = Math.round(block.height);

  ctx.fillStyle = LOW_CROWN_PALETTE.outlineIndigo;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = LOW_CROWN_PALETTE.terrainShadow;
  ctx.fillRect(x + 1, y + 1, Math.max(1, w - 2), Math.max(1, h - 2));
  ctx.fillStyle = LOW_CROWN_PALETTE.terrainMid;
  ctx.fillRect(x + 2, y + 2, Math.max(1, w - 5), Math.max(1, h - 4));

  ctx.fillStyle = LOW_CROWN_PALETTE.terrainLight;
  ctx.fillRect(x + 1, y + 1, Math.max(1, w - 2), 2);
  ctx.fillRect(x + 1, y + 1, 2, Math.max(1, h - 3));

  ctx.fillStyle = LOW_CROWN_PALETTE.ancientStone;
  ctx.fillRect(x + 2, y + 1, Math.max(1, w - 4), 1);

  ctx.fillStyle = LOW_CROWN_PALETTE.outlineIndigo;
  for (let rowY = y + 16; rowY < y + h - 2; rowY += 16) {
    ctx.fillRect(x + 1, rowY, Math.max(1, w - 2), 1);
  }
  for (let colX = x + 16; colX < x + w - 2; colX += 16) {
    ctx.fillRect(colX, y + 3, 1, Math.max(1, h - 4));
  }

  if (block.id.includes('shaft') || block.id.endsWith('_wall')) {
    const plateY = y + Math.min(28, Math.max(8, Math.floor(h * 0.28)));
    if (h >= 64) {
      ctx.fillStyle = LOW_CROWN_PALETTE.regimeMetal;
      ctx.fillRect(x + 2, plateY, Math.max(1, w - 4), 14);
      ctx.fillStyle = LOW_CROWN_PALETTE.terrainLight;
      ctx.fillRect(x + 2, plateY, Math.max(1, w - 4), 1);
      ctx.fillStyle = LOW_CROWN_PALETTE.outlineIndigo;
      ctx.fillRect(x + 3, plateY + 2, 2, 2);
      ctx.fillRect(x + w - 5, plateY + 2, 2, 2);
      ctx.fillRect(x + 3, plateY + 10, 2, 2);
      ctx.fillRect(x + w - 5, plateY + 10, 2, 2);
      ctx.fillStyle = LOW_CROWN_PALETTE.ancientAccent;
      ctx.fillRect(x + 2, y + 7, Math.max(1, w - 4), 2);
    }
  } else if (w >= 32) {
    ctx.fillStyle = LOW_CROWN_PALETTE.ancientAccent;
    ctx.fillRect(x + 4, y + 7, w - 8, 2);
  }
}

function drawSlopedStoneRamp(ctx: CanvasRenderingContext2D, slope: CollisionRect): void {
  const x0 = Math.round(slope.x);
  const y0 = Math.round(slope.y);
  const w = Math.round(slope.width);
  const h = Math.round(slope.height);
  const bottomY = y0 + h;

  for (let dx = 0; dx < w; dx += 1) {
    const surfaceY = Math.round(getSlopeSurfaceY(slope, x0 + dx + 0.5));
    const colHeight = Math.max(0, bottomY - surfaceY);
    if (colHeight <= 0) {
      continue;
    }

    ctx.fillStyle = LOW_CROWN_PALETTE.terrainShadow;
    ctx.fillRect(x0 + dx, surfaceY, 1, colHeight);

    if (colHeight > 4) {
      ctx.fillStyle = LOW_CROWN_PALETTE.terrainMid;
      ctx.fillRect(x0 + dx, surfaceY + 3, 1, colHeight - 4);
    }
    if ((dx & 3) === 0 && colHeight > 8) {
      ctx.fillStyle = LOW_CROWN_PALETTE.terrainShadow;
      ctx.fillRect(x0 + dx, surfaceY + 7, 1, colHeight - 8);
    }
    if (dx % 16 === 0 && colHeight > 5) {
      ctx.fillStyle = LOW_CROWN_PALETTE.outlineIndigo;
      ctx.fillRect(x0 + dx, surfaceY + 4, 1, colHeight - 5);
    }

    ctx.fillStyle = LOW_CROWN_PALETTE.terrainLight;
    ctx.fillRect(x0 + dx, surfaceY + 1, 1, Math.min(2, colHeight - 1));
    if (dx % 3 !== 2) {
      ctx.fillStyle = LOW_CROWN_PALETTE.ancientStone;
      ctx.fillRect(x0 + dx, surfaceY + 1, 1, 1);
    }
    if (colHeight > 6 && (dx % 6 === 2 || dx % 6 === 3)) {
      ctx.fillStyle = LOW_CROWN_PALETTE.ancientAccent;
      ctx.fillRect(x0 + dx, surfaceY + 5, 1, 1);
    }

    ctx.fillStyle = LOW_CROWN_PALETTE.outlineIndigo;
    ctx.fillRect(x0 + dx, surfaceY, 1, 1);
    ctx.fillRect(x0 + dx, bottomY - 1, 1, 1);
  }
}

function drawOneWayBridgePlatform(
  ctx: CanvasRenderingContext2D,
  plat: SolidGroundPad,
): void {
  const x = Math.round(plat.x);
  const y = Math.round(plat.y);
  const w = Math.round(plat.width);
  const h = Math.max(6, Math.round(plat.height));

  ctx.fillStyle = LOW_CROWN_PALETTE.outlineIndigo;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = LOW_CROWN_PALETTE.terrainShadow;
  ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
  ctx.fillStyle = LOW_CROWN_PALETTE.terrainMid;
  ctx.fillRect(x + 1, y + 2, w - 2, Math.max(2, h - 4));
  ctx.fillStyle = LOW_CROWN_PALETTE.ancientStone;
  ctx.fillRect(x + 1, y + 1, w - 2, 2);
  ctx.fillStyle = LOW_CROWN_PALETTE.terrainLight;
  ctx.fillRect(x + 2, y + 1, Math.max(1, w - 4), 1);

  ctx.fillStyle = LOW_CROWN_PALETTE.outlineIndigo;
  for (let px = x + 8; px < x + w - 4; px += 8) {
    ctx.fillRect(px, y + 1, 1, 3);
  }

  ctx.fillStyle = LOW_CROWN_PALETTE.ancientAccent;
  ctx.fillRect(x + 2, y + 3, 3, 2);
  ctx.fillRect(x + w - 5, y + 3, 3, 2);
}

function drawDiegeticPlaque(ctx: CanvasRenderingContext2D, plaque: DiegeticPlaque): void {
  const cx = Math.round(plaque.x);
  const floorY = Math.round(plaque.y);

  ctx.fillStyle = LOW_CROWN_PALETTE.outlineIndigo;
  ctx.fillRect(cx - 2, floorY - 8, 4, 8);
  ctx.fillStyle = LOW_CROWN_PALETTE.terrainShadow;
  ctx.fillRect(cx - 1, floorY - 8, 2, 8);

  ctx.fillStyle = LOW_CROWN_PALETTE.outlineIndigo;
  ctx.fillRect(cx - 9, floorY - 21, 18, 14);
  ctx.fillStyle = LOW_CROWN_PALETTE.terrainMid;
  ctx.fillRect(cx - 8, floorY - 20, 16, 12);
  ctx.fillStyle = LOW_CROWN_PALETTE.ancientStone;
  ctx.fillRect(cx - 8, floorY - 20, 16, 2);
  ctx.fillStyle = LOW_CROWN_PALETTE.terrainShadow;
  ctx.fillRect(cx - 7, floorY - 17, 14, 8);

  ctx.fillStyle = LOW_CROWN_PALETTE.ambientGlow;
  if (plaque.icon === 'flight') {
    ctx.fillRect(cx - 4, floorY - 16, 1, 5);
    ctx.fillRect(cx + 3, floorY - 16, 1, 5);
    ctx.fillRect(cx - 3, floorY - 12, 2, 2);
    ctx.fillRect(cx + 1, floorY - 12, 2, 2);
    ctx.fillRect(cx - 1, floorY - 14, 2, 3);
  } else if (plaque.icon === 'ramp') {
    ctx.fillRect(cx - 4, floorY - 16, 4, 1);
    ctx.fillRect(cx - 4, floorY - 15, 1, 3);
    ctx.fillRect(cx - 3, floorY - 15, 2, 1);
    ctx.fillRect(cx - 1, floorY - 13, 2, 1);
    ctx.fillRect(cx + 1, floorY - 11, 3, 1);
  } else {
    ctx.fillRect(cx - 1, floorY - 16, 2, 6);
    ctx.fillRect(cx - 2, floorY - 15, 4, 1);
    ctx.fillRect(cx - 3, floorY - 14, 6, 1);
    ctx.fillStyle = LOW_CROWN_PALETTE.ancientAccent;
    ctx.fillRect(cx - 5, floorY - 16, 1, 6);
    ctx.fillRect(cx + 4, floorY - 16, 1, 6);
  }
}

function drawStaminaPad(
  ctx: CanvasRenderingContext2D,
  pad: StaminaPad,
  elapsedSec: number,
  isActive: boolean,
): void {
  const x = Math.round(pad.x);
  const y = Math.round(pad.y);
  const w = Math.round(pad.width);
  const cx = x + Math.floor(w * 0.5);
  const pulse = 0.5 + 0.5 * Math.sin(elapsedSec * (isActive ? 9 : 4.2));

  ctx.save();
  ctx.globalAlpha = isActive ? 0.34 + pulse * 0.16 : 0.16 + pulse * 0.08;
  ctx.fillStyle = isActive ? HERO_PALETTE.flameGold : LOW_CROWN_PALETTE.ancientAccent;
  ctx.fillRect(x + 4, y - pad.height, w - 8, pad.height - 4);
  ctx.fillStyle = HERO_PALETTE.hatBandLight;
  ctx.fillRect(x + 8, y - pad.height - 2, w - 16, pad.height - 2);
  ctx.restore();

  ctx.fillStyle = LOW_CROWN_PALETTE.outlineIndigo;
  ctx.fillRect(x, y - 5, w, 6);
  ctx.fillStyle = LOW_CROWN_PALETTE.terrainShadow;
  ctx.fillRect(x + 1, y - 4, w - 2, 4);
  ctx.fillStyle = LOW_CROWN_PALETTE.ancientStone;
  ctx.fillRect(x + 2, y - 4, w - 4, 2);
  ctx.fillStyle = isActive ? HERO_PALETTE.flameGold : LOW_CROWN_PALETTE.ancientAccent;
  ctx.fillRect(x + 4, y - 2, w - 8, 2);

  ctx.fillStyle = LOW_CROWN_PALETTE.outlineIndigo;
  ctx.fillRect(cx - 4, y - 10, 8, 6);
  ctx.fillStyle = isActive ? HERO_PALETTE.flameGold : HERO_PALETTE.hatBandMid;
  ctx.fillRect(cx - 3, y - 9, 6, 4);
  ctx.fillStyle = pulse > 0.45 ? HERO_PALETTE.flameCore : HERO_PALETTE.hatBandLight;
  ctx.fillRect(cx - 2, y - 8, 4, 2);
}

function drawNozzleFlareGlow(
  ctx: CanvasRenderingContext2D,
  hero: HeroEntity,
  mode: 'thrust' | 'boost',
): void {
  const nozzles = computeHeroNozzlePositions(hero);
  const pts = [nozzles.left, nozzles.right];
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  for (let i = 0; i < pts.length; i += 1) {
    const nx = snapPixelCoord(pts[i].x);
    const ny = snapPixelCoord(pts[i].y);
    if (mode === 'boost') {
      ctx.globalAlpha = 0.34;
      ctx.fillStyle = HERO_PALETTE.flameBoost;
      ctx.fillRect(nx - 2, ny - 1, 5, 5);
      ctx.fillRect(nx - 1, ny - 2, 3, 7);
      ctx.globalAlpha = 0.48;
      ctx.fillStyle = HERO_PALETTE.flameGold;
      ctx.fillRect(nx - 1, ny, 3, 3);
    } else {
      ctx.globalAlpha = 0.32;
      ctx.fillStyle = HERO_PALETTE.flameGold;
      ctx.fillRect(nx - 1, ny - 1, 3, 3);
    }
  }
  ctx.restore();
}

function createLowCrownWorldCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const offscreen = document.createElement('canvas');
  offscreen.width = LOW_CROWN_WORLD_WIDTH;
  offscreen.height = LOW_CROWN_WORLD_HEIGHT;
  const ctx = offscreen.getContext('2d');
  if (!ctx) {
    return null;
  }
  ctx.imageSmoothingEnabled = false;

  drawRegimeCheckpointPillar(ctx, 294, 218, 28, FLOOR_TOP_Y - 218);

  ctx.fillStyle = LOW_CROWN_PALETTE.outlineIndigo;
  ctx.fillRect(646, 228, 34, FLOOR_TOP_Y - 228);
  ctx.fillStyle = LOW_CROWN_PALETTE.terrainShadow;
  ctx.fillRect(647, 229, 32, FLOOR_TOP_Y - 229);
  ctx.fillStyle = LOW_CROWN_PALETTE.terrainMid;
  ctx.fillRect(649, 231, 24, FLOOR_TOP_Y - 231);
  ctx.fillStyle = LOW_CROWN_PALETTE.ancientStone;
  ctx.fillRect(649, 231, 24, 2);
  ctx.fillStyle = LOW_CROWN_PALETTE.ancientAccent;
  ctx.fillRect(653, 242, 16, 2);

  drawLanternPost(ctx, 148, 272);
  drawLanternPost(ctx, 344, FLOOR_TOP_Y);
  drawLanternPost(ctx, 626, FLOOR_TOP_Y);
  drawLanternPost(ctx, 928, 272);

  for (let i = 0; i < LOW_CROWN_PLAYGROUND_WALLS_AND_TERRACES.length; i += 1) {
    drawSolidMasonryBlock(ctx, LOW_CROWN_PLAYGROUND_WALLS_AND_TERRACES[i]);
  }
  for (let i = 0; i < LOW_CROWN_PLAYGROUND_SLOPES.length; i += 1) {
    drawSlopedStoneRamp(ctx, LOW_CROWN_PLAYGROUND_SLOPES[i]);
  }
  for (let i = 0; i < LOW_CROWN_PLAYGROUND_ONE_WAY_PLATFORMS.length; i += 1) {
    drawOneWayBridgePlatform(ctx, LOW_CROWN_PLAYGROUND_ONE_WAY_PLATFORMS[i]);
  }

  const cols = LOW_CROWN_WORLD_WIDTH / TILE_SIZE;
  for (let rowY = FLOOR_TOP_Y; rowY < LOW_CROWN_WORLD_HEIGHT; rowY += TILE_SIZE) {
    const isTopRow = rowY === FLOOR_TOP_Y;
    for (let col = 0; col < cols; col += 1) {
      drawStoneTile(ctx, col * TILE_SIZE, rowY, isTopRow, col);
    }
  }

  drawSanctuaryPadEmblem(ctx, LOW_CROWN_WORLD_WIDTH * 0.5, FLOOR_TOP_Y);

  for (let i = 0; i < LOW_CROWN_DIEGETIC_PLAQUES.length; i += 1) {
    drawDiegeticPlaque(ctx, LOW_CROWN_DIEGETIC_PLAQUES[i]);
  }

  return offscreen;
}

export class PixelCanvas {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private worldCanvas: HTMLCanvasElement | null = null;
  private readonly parallaxRenderer: ParallaxRenderer;
  private readonly heroSpriteRenderer: HeroSpriteRenderer;
  private readonly particlePool: ParticlePool;
  private activeCamera: Camera | null = null;
  private activeHero: HeroEntity | null = null;
  private activePlayground: LowCrownPlayground | null = null;
  private lastDrawState: CameraDrawState = {
    x: DEFAULT_CENTER_DRAW_X,
    y: 0,
    drawX: DEFAULT_CENTER_DRAW_X,
    drawY: 0,
    zoom: 1,
    centerX: LOW_CROWN_WORLD_WIDTH * 0.5,
    centerY: VIRTUAL_HEIGHT * 0.5,
  };
  private metrics: CanvasDisplayMetrics = computeIntegerCanvasMetrics(
    VIRTUAL_WIDTH,
    VIRTUAL_HEIGHT,
    'auto',
  );

  constructor(canvas?: HTMLCanvasElement | null) {
    this.parallaxRenderer = new ParallaxRenderer();
    this.heroSpriteRenderer = new HeroSpriteRenderer();
    this.particlePool = new ParticlePool();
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
    this.parallaxRenderer.ensureBaked();
    this.heroSpriteRenderer.warmDefaultFrames();
    if (!this.worldCanvas) {
      this.worldCanvas = createLowCrownWorldCanvas();
    }
  }

  public detachCanvas(): void {
    this.canvas = null;
    this.ctx = null;
  }

  public getParallaxRenderer(): ParallaxRenderer {
    return this.parallaxRenderer;
  }

  public getHeroSpriteRenderer(): HeroSpriteRenderer {
    return this.heroSpriteRenderer;
  }

  public getParticlePool(): ParticlePool {
    return this.particlePool;
  }

  public getParallaxOffsets(
    camera?: Camera | CameraSnapshot | null,
  ): ParallaxLayerOffsets {
    return this.parallaxRenderer.getLayerOffsets(camera ?? this.activeCamera);
  }

  public setCamera(camera: Camera | null): void {
    this.activeCamera = camera;
    if (camera) {
      this.lastDrawState = this.resolveCameraDrawState(camera);
    }
  }

  public getCamera(): Camera | null {
    return this.activeCamera;
  }

  public setHero(hero: HeroEntity | null): void {
    this.activeHero = hero;
  }

  public getHero(): HeroEntity | null {
    return this.activeHero;
  }

  public setPlayground(playground: LowCrownPlayground | null): void {
    this.activePlayground = playground;
  }

  public getPlayground(): LowCrownPlayground | null {
    return this.activePlayground;
  }

  public getLastDrawState(): CameraDrawState {
    return { ...this.lastDrawState };
  }

  public resolveCameraDrawState(camera?: Camera | CameraSnapshot | null): CameraDrawState {
    const source = camera ?? this.activeCamera;
    if (!source) {
      return {
        x: DEFAULT_CENTER_DRAW_X,
        y: 0,
        drawX: DEFAULT_CENTER_DRAW_X,
        drawY: 0,
        zoom: 1,
        centerX: LOW_CROWN_WORLD_WIDTH * 0.5,
        centerY: VIRTUAL_HEIGHT * 0.5,
      };
    }
    const snap = isCameraInstance(source) ? source.getSnapshot() : source;
    const rawX = Number.isFinite(snap.x) ? snap.x : 0;
    const rawY = Number.isFinite(snap.y) ? snap.y : 0;
    const zoom = Number.isFinite(snap.zoom) && snap.zoom > 0 ? snap.zoom : 1;
    return {
      x: rawX,
      y: rawY,
      drawX: snapPixelCoord(rawX),
      drawY: snapPixelCoord(rawY),
      zoom,
      centerX: Number.isFinite(snap.centerX) ? snap.centerX : VIRTUAL_WIDTH * 0.5,
      centerY: Number.isFinite(snap.centerY) ? snap.centerY : VIRTUAL_HEIGHT * 0.5,
    };
  }

  public withCameraTransform(
    drawFn: (ctx: CanvasRenderingContext2D, drawState: CameraDrawState) => void,
    camera?: Camera | CameraSnapshot | null,
  ): void {
    const ctx = this.ctx;
    if (!ctx) {
      return;
    }
    const drawState = this.resolveCameraDrawState(camera);
    this.lastDrawState = drawState;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (drawState.zoom !== 1) {
      ctx.scale(drawState.zoom, drawState.zoom);
    }
    ctx.translate(-drawState.drawX, -drawState.drawY);
    drawFn(ctx, drawState);
    ctx.restore();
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

  public drawHeroEntity(ctx: CanvasRenderingContext2D, hero: HeroEntity): void {
    const render = hero.getRenderState();
    const floorY = hero.getFloorSurfaceBelow();
    if (floorY !== null) {
      const bounds = hero.getHitboxBounds();
      const heightAboveFloor = Math.max(0, floorY - bounds.bottom);
      if (heightAboveFloor < 96) {
        const shadowAlpha = 0.28 * (1 - heightAboveFloor / 96);
        const shadowWidth = Math.max(4, Math.round(12 - heightAboveFloor * 0.06));
        ctx.save();
        ctx.globalAlpha = shadowAlpha;
        ctx.fillStyle = LOW_CROWN_PALETTE.outlineIndigo;
        ctx.fillRect(
          snapPixelCoord(render.drawCenterX - shadowWidth * 0.5),
          snapPixelCoord(floorY - 1),
          shadowWidth,
          2,
        );
        ctx.restore();
      }
    }
    if (render.thrusterMode === 'boost' || render.thrusterMode === 'thrust') {
      drawNozzleFlareGlow(ctx, hero, render.thrusterMode);
    }
    this.heroSpriteRenderer.drawHero(
      ctx,
      render.drawCenterX,
      render.drawCenterY,
      hero.toHeroSpriteDrawOptions(),
    );
  }

  public renderBaselineScene(
    tickCount: number,
    elapsedSec: number,
    camera?: Camera | CameraSnapshot | null,
    hero?: HeroEntity | null,
  ): void {
    const ctx = this.ctx;
    if (!ctx) {
      return;
    }
    ctx.imageSmoothingEnabled = false;
    const resolvedDrawState = this.resolveCameraDrawState(camera);
    const resolvedHero = hero === undefined ? this.activeHero : hero;
    const staminaPads = this.activePlayground
      ? this.activePlayground.getStaminaPads()
      : LOW_CROWN_STAMINA_PADS;
    const activePadId = this.activePlayground?.getActivePadId() ?? null;

    this.parallaxRenderer.renderBackdropLayers(ctx, resolvedDrawState, elapsedSec);

    this.withCameraTransform((worldCtx) => {
      if (this.worldCanvas) {
        worldCtx.drawImage(this.worldCanvas, 0, 0);
      } else {
        worldCtx.fillStyle = LOW_CROWN_PALETTE.terrainMid;
        worldCtx.fillRect(0, FLOOR_TOP_Y, LOW_CROWN_WORLD_WIDTH, VIRTUAL_HEIGHT - FLOOR_TOP_Y);
      }

      worldCtx.fillStyle = LOW_CROWN_PALETTE.terrainShadow;
      worldCtx.fillRect(0, LOW_CROWN_WORLD_HEIGHT, LOW_CROWN_WORLD_WIDTH, 96);

      const glowAlpha = 0.22 + 0.08 * Math.sin(elapsedSec * 2.4);
      worldCtx.save();
      worldCtx.globalAlpha = glowAlpha;
      worldCtx.fillStyle = LOW_CROWN_PALETTE.ambientGlow;
      worldCtx.fillRect(140, 272 - 41, 17, 17);
      worldCtx.fillRect(336, FLOOR_TOP_Y - 41, 17, 17);
      worldCtx.fillRect(618, FLOOR_TOP_Y - 41, 17, 17);
      worldCtx.fillRect(920, 272 - 41, 17, 17);
      worldCtx.restore();

      const runePulse = 0.45 + 0.35 * Math.sin(elapsedSec * 1.8);
      worldCtx.save();
      worldCtx.globalAlpha = runePulse;
      worldCtx.fillStyle = LOW_CROWN_PALETTE.ancientAccent;
      worldCtx.fillRect(432, FLOOR_TOP_Y + 7, 96, 2);
      worldCtx.restore();

      for (let i = 0; i < staminaPads.length; i += 1) {
        const pad = staminaPads[i];
        drawStaminaPad(worldCtx, pad, elapsedSec, activePadId === pad.id);
      }

      if ((tickCount % 90) < 20) {
        worldCtx.fillStyle = LOW_CROWN_PALETTE.regimeHazard;
        worldCtx.fillRect(306, 245, 4, 2);
        worldCtx.fillRect(694, 140, 4, 2);
        worldCtx.fillRect(806, 164, 4, 2);
      }

      if (resolvedHero) {
        this.drawHeroEntity(worldCtx, resolvedHero);
      }

      this.particlePool.render(worldCtx);

      worldCtx.fillStyle = LOW_CROWN_PALETTE.ambientGlow;
      for (let i = 0; i < 14; i += 1) {
        const mx = snapPixelCoord(
          ((i * 67 + elapsedSec * (9 + (i % 4) * 3)) % (LOW_CROWN_WORLD_WIDTH - 16)) + 8,
        );
        const my = snapPixelCoord(140 + ((i * 29) % 140) + Math.sin(elapsedSec * 1.4 + i) * 5);
        worldCtx.fillRect(mx, my, i % 3 === 0 ? 2 : 1, 1);
      }
    }, camera);
  }
}
