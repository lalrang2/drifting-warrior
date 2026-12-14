import type { UserSettings } from '../../data/schemas';
import { TILE_SIZE, VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from '../../ui/theme';
import type { Camera, CameraSnapshot } from '../core/Camera';
import type { HeroEntity } from '../entities/HeroEntity';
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

  drawRegimeCheckpointPillar(ctx, 114, 226, 28, FLOOR_TOP_Y - 226);
  drawRegimeCheckpointPillar(ctx, 286, 218, 28, FLOOR_TOP_Y - 218);
  drawRegimeCheckpointPillar(ctx, 818, 222, 28, FLOOR_TOP_Y - 222);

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

  drawLanternPost(ctx, 192, FLOOR_TOP_Y);
  drawLanternPost(ctx, 384, FLOOR_TOP_Y);
  drawLanternPost(ctx, 576, FLOOR_TOP_Y);
  drawLanternPost(ctx, 768, FLOOR_TOP_Y);

  const cols = LOW_CROWN_WORLD_WIDTH / TILE_SIZE;
  for (let rowY = FLOOR_TOP_Y; rowY < LOW_CROWN_WORLD_HEIGHT; rowY += TILE_SIZE) {
    const isTopRow = rowY === FLOOR_TOP_Y;
    for (let col = 0; col < cols; col += 1) {
      drawStoneTile(ctx, col * TILE_SIZE, rowY, isTopRow, col);
    }
  }

  drawSanctuaryPadEmblem(ctx, LOW_CROWN_WORLD_WIDTH * 0.5, FLOOR_TOP_Y);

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
      worldCtx.fillRect(184, FLOOR_TOP_Y - 41, 17, 17);
      worldCtx.fillRect(376, FLOOR_TOP_Y - 41, 17, 17);
      worldCtx.fillRect(568, FLOOR_TOP_Y - 41, 17, 17);
      worldCtx.fillRect(760, FLOOR_TOP_Y - 41, 17, 17);
      worldCtx.restore();

      const runePulse = 0.45 + 0.35 * Math.sin(elapsedSec * 1.8);
      worldCtx.save();
      worldCtx.globalAlpha = runePulse;
      worldCtx.fillStyle = LOW_CROWN_PALETTE.ancientAccent;
      worldCtx.fillRect(432, FLOOR_TOP_Y + 7, 96, 2);
      worldCtx.restore();

      if ((tickCount % 90) < 20) {
        worldCtx.fillStyle = LOW_CROWN_PALETTE.regimeHazard;
        worldCtx.fillRect(126, 253, 4, 2);
        worldCtx.fillRect(298, 245, 4, 2);
        worldCtx.fillRect(830, 249, 4, 2);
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
