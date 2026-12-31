import { FIXED_TIMESTEP_SEC, MAX_FRAME_DELTA_SEC } from '../core/GameLoop';
import type {
  QaMetalCrateSnapshot,
  QaScrapProjectileSnapshot,
  QaThermalUpdraftSnapshot,
  QaWaxLockSnapshot,
} from '../core/QaBridge';
import {
  MAGNET_TETHER_BEAM_DURATION_SEC,
  MAX_MAGNET_TETHER_BEAMS,
  MAX_SOLAR_FLARE_RINGS,
  THERMAL_SOLAR_VENT_DURATION_SEC,
  THERMAL_SOLAR_VENT_RADIUS,
} from '../mechanics/MagnetThermalAbilities';
import type {
  MagnetTetherBeamEffect,
  MetalCrateSnapshot,
  ScrapProjectileSnapshot,
  SolarFlareEffect,
  ThermalUpdraftSnapshot,
  WaxLockSnapshot,
} from '../mechanics/MagnetThermalAbilities';
import { snapPixelCoord } from './PixelCanvas';

export const METAL_CRATE_SPRITE_SIZE = 18;
export const WAX_LOCK_BASE_WIDTH = 14;
export const WAX_LOCK_BASE_HEIGHT = 38;
export const WAX_POOL_SPRITE_HEIGHT = 6;
export const THERMAL_VENT_GRATE_WIDTH = 28;
export const THERMAL_VENT_GRATE_HEIGHT = 12;
export const SCRAP_PROJECTILE_SPRITE_SIZE = 10;

export const MAGNET_THERMAL_PALETTE = Object.freeze({
  outline: '#1A1E33',
  crateLight: '#C9D6DF',
  crateMid: '#8FA3B5',
  crateShadow: '#52657A',
  crateRecess: '#3D4852',
  magneticGlow: '#56CFE1',
  magneticBright: '#CAF0F8',
  railMid: '#4F5D75',
  waxLight: '#FFD166',
  waxMid: '#E76F51',
  waxShadow: '#6A241E',
  waxEmber: '#FFE599',
  ventLight: '#F1D3A1',
  ventMid: '#B54834',
  ventShadow: '#4A2E4B',
  ventCool: '#52606D',
  solarFlame: '#FF9F1C',
  solarCrimson: '#FF4D6D',
  solarCore: '#FFE599',
});

export type MagnetThermalPixelGrid = readonly string[];

export type MetalCrateRenderItem =
  | MetalCrateSnapshot
  | (QaMetalCrateSnapshot & { tetherGlowSec?: number });

export type WaxLockRenderItem = WaxLockSnapshot | QaWaxLockSnapshot;

export type ThermalUpdraftRenderItem =
  | ThermalUpdraftSnapshot
  | QaThermalUpdraftSnapshot;

export type ScrapProjectileRenderItem =
  | ScrapProjectileSnapshot
  | (QaScrapProjectileSnapshot & { active?: boolean });

export interface MagnetThermalRenderContext {
  readonly metalCrates?: readonly MetalCrateRenderItem[];
  readonly waxLocks?: readonly WaxLockRenderItem[];
  readonly thermalVents?: readonly ThermalUpdraftRenderItem[];
  readonly scrapProjectiles?: readonly ScrapProjectileRenderItem[];
  readonly tetherBeams?: readonly MagnetTetherBeamEffect[];
  readonly solarFlares?: readonly SolarFlareEffect[];
  readonly elapsedSec?: number;
  readonly paused?: boolean;
}

export interface MagnetThermalRendererSnapshot {
  readonly spritesBaked: boolean;
  readonly activeTetherBeams: number;
  readonly activeSolarFlares: number;
  readonly cachedWaxVariants: number;
}

const SCRAP_SHARD_GRID: readonly string[] = [
  '...OOOO...',
  '..OLLMSO..',
  '.OLBCMSOO.',
  'OLMCMSSMSO',
  'OLMMSSSDMO',
  'OMMSCCSDMO',
  'OMSSDDSSOO',
  '.OSSSSDSO.',
  '..OODDSO..',
  '...OOOO...',
];

const SYMBOL_COLORS: Readonly<Record<string, string>> = {
  O: MAGNET_THERMAL_PALETTE.outline,
  L: MAGNET_THERMAL_PALETTE.crateLight,
  M: MAGNET_THERMAL_PALETTE.crateMid,
  S: MAGNET_THERMAL_PALETTE.crateShadow,
  D: MAGNET_THERMAL_PALETTE.crateRecess,
  C: MAGNET_THERMAL_PALETTE.magneticGlow,
  B: MAGNET_THERMAL_PALETTE.magneticBright,
  W: MAGNET_THERMAL_PALETTE.waxLight,
  X: MAGNET_THERMAL_PALETTE.waxMid,
  Y: MAGNET_THERMAL_PALETTE.waxShadow,
  E: MAGNET_THERMAL_PALETTE.waxEmber,
  V: MAGNET_THERMAL_PALETTE.ventLight,
  R: MAGNET_THERMAL_PALETTE.ventMid,
  P: MAGNET_THERMAL_PALETTE.ventShadow,
  K: MAGNET_THERMAL_PALETTE.ventCool,
  F: MAGNET_THERMAL_PALETTE.solarFlame,
};

function sanitizeFinite(value: number | undefined, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clampValue(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return value < min ? min : value > max ? max : value;
}

export function buildMetalCratePixelGrid(
  size = METAL_CRATE_SPRITE_SIZE,
): MagnetThermalPixelGrid {
  const dim = Math.max(8, Math.round(sanitizeFinite(size, METAL_CRATE_SPRITE_SIZE)));
  const rows: string[] = [];
  const centerMin = Math.floor(dim * 0.5) - 2;
  const centerMax = centerMin + 3;
  for (let y = 0; y < dim; y += 1) {
    let row = '';
    for (let x = 0; x < dim; x += 1) {
      if (x === 0 || y === 0 || x === dim - 1 || y === dim - 1) {
        row += 'O';
        continue;
      }
      const isCornerPin = (x === 2 || x === dim - 3) && (y === 2 || y === dim - 3);
      if (isCornerPin) {
        row += x === 2 && y === 2 ? 'B' : 'C';
        continue;
      }
      if (y === 1 || x === 1) {
        row += y === dim - 2 || x === dim - 2 ? 'M' : 'L';
        continue;
      }
      if (y === dim - 2 || x === dim - 2) {
        row += 'S';
        continue;
      }
      if (x >= centerMin && x <= centerMax && y >= centerMin && y <= centerMax) {
        const isCoreEdge =
          x === centerMin || x === centerMax || y === centerMin || y === centerMax;
        if (isCoreEdge) {
          row += 'O';
        } else {
          row += x === centerMin + 1 && y === centerMin + 1 ? 'B' : 'C';
        }
        continue;
      }
      const onDiag = Math.abs(x - y) <= 1 || Math.abs(x + y - (dim - 1)) <= 1;
      if (onDiag) {
        row += x + y < dim ? 'L' : 'S';
      } else {
        row += (x + y) % 2 === 0 ? 'M' : 'D';
      }
    }
    rows.push(row);
  }
  return rows;
}

export function buildWaxLockPixelGrid(
  width = WAX_LOCK_BASE_WIDTH,
  height = WAX_LOCK_BASE_HEIGHT,
): MagnetThermalPixelGrid {
  const w = Math.max(6, Math.round(sanitizeFinite(width, WAX_LOCK_BASE_WIDTH)));
  const h = Math.max(8, Math.round(sanitizeFinite(height, WAX_LOCK_BASE_HEIGHT)));
  const cx = Math.floor(w * 0.5);
  const cy = Math.floor(h * 0.5);
  const rows: string[] = [];
  for (let y = 0; y < h; y += 1) {
    let row = '';
    for (let x = 0; x < w; x += 1) {
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
        row += 'O';
        continue;
      }
      const sigilDist = Math.abs(x - cx) + Math.abs(y - cy);
      if (sigilDist <= 3) {
        row += sigilDist === 3 ? 'O' : sigilDist <= 1 ? 'E' : 'W';
        continue;
      }
      if (y <= 2 || x === 1) {
        row += 'W';
        continue;
      }
      if (y >= h - 3 || x === w - 2) {
        row += 'Y';
        continue;
      }
      const cellBand = (y + (x % 2)) % 5 === 0;
      if (cellBand) {
        row += x < cx ? 'W' : 'Y';
      } else {
        row += (x + y) % 2 === 0 ? 'X' : x < cx ? 'X' : 'Y';
      }
    }
    rows.push(row);
  }
  return rows;
}

export function buildMeltedWaxPoolPixelGrid(
  width = WAX_LOCK_BASE_WIDTH,
  height = WAX_POOL_SPRITE_HEIGHT,
): MagnetThermalPixelGrid {
  const w = Math.max(6, Math.round(sanitizeFinite(width, WAX_LOCK_BASE_WIDTH)));
  const h = Math.max(4, Math.round(sanitizeFinite(height, WAX_POOL_SPRITE_HEIGHT)));
  const rows: string[] = [];
  for (let y = 0; y < h; y += 1) {
    let row = '';
    for (let x = 0; x < w; x += 1) {
      if (y === 0) {
        row += x >= 2 && x <= w - 3 ? 'O' : '.';
      } else if (y === 1) {
        row += x === 1 || x === w - 2 ? 'O' : x > 1 && x < w - 2 ? (x < 5 ? 'E' : 'W') : '.';
      } else if (y === h - 1) {
        row += 'O';
      } else if (x === 0 || x === w - 1) {
        row += 'O';
      } else {
        row += y === h - 2 ? 'Y' : 'X';
      }
    }
    rows.push(row);
  }
  return rows;
}

export function buildThermalVentGratePixelGrid(
  powered: boolean,
  width = THERMAL_VENT_GRATE_WIDTH,
  height = THERMAL_VENT_GRATE_HEIGHT,
): MagnetThermalPixelGrid {
  const w = Math.max(12, Math.round(sanitizeFinite(width, THERMAL_VENT_GRATE_WIDTH)));
  const h = Math.max(8, Math.round(sanitizeFinite(height, THERMAL_VENT_GRATE_HEIGHT)));
  const rows: string[] = [];
  for (let y = 0; y < h; y += 1) {
    let row = '';
    for (let x = 0; x < w; x += 1) {
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
        row += 'O';
        continue;
      }
      if (y === 1 || x === 1) {
        row += 'V';
        continue;
      }
      if (y === h - 2 || x === w - 2) {
        row += 'P';
        continue;
      }
      const inSlotBand = y >= 3 && y <= h - 4 && x >= 3 && x <= w - 4;
      if (inSlotBand && (x - 3) % 4 < 2) {
        row += powered ? (y <= 4 ? 'E' : 'F') : (y <= 4 ? 'K' : 'D');
        continue;
      }
      row += y < Math.floor(h * 0.5) ? 'R' : 'P';
    }
    rows.push(row);
  }
  return rows;
}

export function buildScrapProjectilePixelGrid(): MagnetThermalPixelGrid {
  return SCRAP_SHARD_GRID;
}

function bakePixelGridCanvas(grid: MagnetThermalPixelGrid): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || grid.length === 0) {
    return null;
  }
  const height = grid.length;
  const width = grid[0].length;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const gctx = canvas.getContext('2d');
  if (!gctx) {
    return canvas;
  }
  gctx.imageSmoothingEnabled = false;
  for (let py = 0; py < height; py += 1) {
    const row = grid[py];
    for (let px = 0; px < row.length; px += 1) {
      const ch = row[px];
      if (ch === '.') {
        continue;
      }
      const color = SYMBOL_COLORS[ch];
      if (color) {
        gctx.fillStyle = color;
        gctx.fillRect(px, py, 1, 1);
      }
    }
  }
  return canvas;
}

function createEmptyBeam(): MagnetTetherBeamEffect {
  return {
    active: false,
    fromX: 0,
    fromY: 0,
    toX: 0,
    toY: 0,
    ageSec: 0,
    maxAgeSec: MAGNET_TETHER_BEAM_DURATION_SEC,
    targetCrateId: null,
  };
}

function createEmptyFlare(): SolarFlareEffect {
  return {
    active: false,
    x: 0,
    y: 0,
    ageSec: 0,
    maxAgeSec: THERMAL_SOLAR_VENT_DURATION_SEC,
    maxRadius: THERMAL_SOLAR_VENT_RADIUS,
  };
}

export class MagnetThermalRenderer {
  private crateCanvas: HTMLCanvasElement | null = null;
  private ventPoweredCanvas: HTMLCanvasElement | null = null;
  private ventIdleCanvas: HTMLCanvasElement | null = null;
  private scrapCanvas: HTMLCanvasElement | null = null;
  private readonly waxIntactCache = new Map<string, HTMLCanvasElement | null>();
  private readonly waxMeltedCache = new Map<string, HTMLCanvasElement | null>();
  private readonly localBeams: MagnetTetherBeamEffect[] = Array.from(
    { length: MAX_MAGNET_TETHER_BEAMS },
    () => createEmptyBeam(),
  );
  private readonly localFlares: SolarFlareEffect[] = Array.from(
    { length: MAX_SOLAR_FLARE_RINGS },
    () => createEmptyFlare(),
  );
  private spritesBaked = false;

  public warmDefaultSprites(): void {
    if (typeof document === 'undefined') {
      return;
    }
    if (!this.crateCanvas) {
      this.crateCanvas = bakePixelGridCanvas(buildMetalCratePixelGrid());
    }
    if (!this.ventPoweredCanvas) {
      this.ventPoweredCanvas = bakePixelGridCanvas(buildThermalVentGratePixelGrid(true));
    }
    if (!this.ventIdleCanvas) {
      this.ventIdleCanvas = bakePixelGridCanvas(buildThermalVentGratePixelGrid(false));
    }
    if (!this.scrapCanvas) {
      this.scrapCanvas = bakePixelGridCanvas(buildScrapProjectilePixelGrid());
    }
    this.getWaxCanvas(WAX_LOCK_BASE_WIDTH, WAX_LOCK_BASE_HEIGHT, false);
    this.getWaxCanvas(WAX_LOCK_BASE_WIDTH, WAX_POOL_SPRITE_HEIGHT, true);
    this.spritesBaked = true;
  }

  public triggerTetherBeam(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    targetCrateId: string | null = null,
  ): void {
    let slot = this.localBeams.find((item) => !item.active);
    if (!slot) {
      slot = this.localBeams[0];
    }
    slot.active = true;
    slot.fromX = sanitizeFinite(fromX, 0);
    slot.fromY = sanitizeFinite(fromY, 0);
    slot.toX = sanitizeFinite(toX, 0);
    slot.toY = sanitizeFinite(toY, 0);
    slot.ageSec = 0;
    slot.maxAgeSec = MAGNET_TETHER_BEAM_DURATION_SEC;
    slot.targetCrateId = targetCrateId;
  }

  public triggerSolarFlare(
    x: number,
    y: number,
    maxRadius = THERMAL_SOLAR_VENT_RADIUS,
  ): void {
    let slot = this.localFlares.find((item) => !item.active);
    if (!slot) {
      slot = this.localFlares[0];
    }
    slot.active = true;
    slot.x = sanitizeFinite(x, 0);
    slot.y = sanitizeFinite(y, 0);
    slot.ageSec = 0;
    slot.maxAgeSec = THERMAL_SOLAR_VENT_DURATION_SEC;
    slot.maxRadius = Math.max(12, sanitizeFinite(maxRadius, THERMAL_SOLAR_VENT_RADIUS));
  }

  public update(dt: number = FIXED_TIMESTEP_SEC): void {
    const safeDt =
      typeof dt === 'number' && Number.isFinite(dt) && dt > 0
        ? Math.min(dt, MAX_FRAME_DELTA_SEC)
        : 0;
    if (safeDt <= 0) {
      return;
    }
    for (let i = 0; i < this.localBeams.length; i += 1) {
      const beam = this.localBeams[i];
      if (!beam.active) {
        continue;
      }
      beam.ageSec += safeDt;
      if (beam.ageSec >= beam.maxAgeSec) {
        beam.active = false;
      }
    }
    for (let i = 0; i < this.localFlares.length; i += 1) {
      const flare = this.localFlares[i];
      if (!flare.active) {
        continue;
      }
      flare.ageSec += safeDt;
      if (flare.ageSec >= flare.maxAgeSec) {
        flare.active = false;
      }
    }
  }

  public clearEffects(): void {
    for (let i = 0; i < this.localBeams.length; i += 1) {
      this.localBeams[i].active = false;
    }
    for (let i = 0; i < this.localFlares.length; i += 1) {
      this.localFlares[i].active = false;
    }
  }

  public destroy(): void {
    this.clearEffects();
    this.crateCanvas = null;
    this.ventPoweredCanvas = null;
    this.ventIdleCanvas = null;
    this.scrapCanvas = null;
    this.waxIntactCache.clear();
    this.waxMeltedCache.clear();
    this.spritesBaked = false;
  }

  public getSnapshot(): MagnetThermalRendererSnapshot {
    let activeTetherBeams = 0;
    for (let i = 0; i < this.localBeams.length; i += 1) {
      if (this.localBeams[i].active) {
        activeTetherBeams += 1;
      }
    }
    let activeSolarFlares = 0;
    for (let i = 0; i < this.localFlares.length; i += 1) {
      if (this.localFlares[i].active) {
        activeSolarFlares += 1;
      }
    }
    return {
      spritesBaked: this.spritesBaked,
      activeTetherBeams,
      activeSolarFlares,
      cachedWaxVariants: this.waxIntactCache.size + this.waxMeltedCache.size,
    };
  }

  public render(
    ctx: CanvasRenderingContext2D,
    context: MagnetThermalRenderContext,
  ): void {
    this.warmDefaultSprites();
    const elapsedSec = sanitizeFinite(context.elapsedSec, 0);
    const paused = Boolean(context.paused);

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    if (context.thermalVents && context.thermalVents.length > 0) {
      this.renderThermalVents(ctx, context.thermalVents, elapsedSec, paused);
    }
    if (context.waxLocks && context.waxLocks.length > 0) {
      this.renderWaxLocks(ctx, context.waxLocks, elapsedSec);
    }
    if (context.metalCrates && context.metalCrates.length > 0) {
      this.renderMetalCrates(ctx, context.metalCrates, elapsedSec);
    }
    this.renderTetherBeams(ctx, context.tetherBeams ?? this.localBeams, elapsedSec);
    if (context.scrapProjectiles && context.scrapProjectiles.length > 0) {
      this.renderScrapProjectiles(ctx, context.scrapProjectiles, elapsedSec);
    }
    this.renderSolarFlares(ctx, context.solarFlares ?? this.localFlares);

    ctx.restore();
  }

  private getWaxCanvas(
    width: number,
    height: number,
    melted: boolean,
  ): HTMLCanvasElement | null {
    const w = Math.max(6, Math.round(sanitizeFinite(width, WAX_LOCK_BASE_WIDTH)));
    const h = Math.max(
      melted ? 4 : 8,
      Math.round(sanitizeFinite(height, melted ? WAX_POOL_SPRITE_HEIGHT : WAX_LOCK_BASE_HEIGHT)),
    );
    const key = `${w}x${h}`;
    const cache = melted ? this.waxMeltedCache : this.waxIntactCache;
    if (!cache.has(key)) {
      const grid = melted
        ? buildMeltedWaxPoolPixelGrid(w, h)
        : buildWaxLockPixelGrid(w, h);
      cache.set(key, bakePixelGridCanvas(grid));
    }
    return cache.get(key) ?? null;
  }

  private renderMetalCrates(
    ctx: CanvasRenderingContext2D,
    crates: readonly MetalCrateRenderItem[],
    elapsedSec: number,
  ): void {
    for (let i = 0; i < crates.length; i += 1) {
      const crate = crates[i];
      const drawX = snapPixelCoord(crate.x);
      const drawY = snapPixelCoord(crate.y);
      const drawW = Math.max(8, Math.round(sanitizeFinite(crate.width, METAL_CRATE_SPRITE_SIZE)));
      const drawH = Math.max(8, Math.round(sanitizeFinite(crate.height, METAL_CRATE_SPRITE_SIZE)));
      const railStart = snapPixelCoord(crate.minX + 2);
      const railEnd = snapPixelCoord(crate.maxX + drawW - 2);
      const railY = drawY + drawH - 2;

      if (railEnd > railStart + 4) {
        ctx.fillStyle = MAGNET_THERMAL_PALETTE.outline;
        ctx.fillRect(railStart, railY, railEnd - railStart, 3);
        ctx.fillStyle = MAGNET_THERMAL_PALETTE.railMid;
        ctx.fillRect(railStart + 1, railY + 1, railEnd - railStart - 2, 1);
        ctx.fillStyle = MAGNET_THERMAL_PALETTE.magneticGlow;
        ctx.fillRect(railStart + 1, railY + 1, 2, 1);
        ctx.fillRect(railEnd - 3, railY + 1, 2, 1);
      }

      if (this.crateCanvas) {
        ctx.drawImage(this.crateCanvas, drawX, drawY, drawW, drawH);
      }

      const glowSec = sanitizeFinite(crate.tetherGlowSec, 0);
      if (glowSec > 0) {
        const pulse = 0.55 + 0.45 * Math.sin(elapsedSec * 18);
        ctx.save();
        ctx.globalAlpha = clampValue(glowSec, 0.2, 1) * pulse;
        ctx.strokeStyle = MAGNET_THERMAL_PALETTE.magneticBright;
        ctx.lineWidth = 1;
        ctx.strokeRect(drawX - 1.5, drawY - 1.5, drawW + 3, drawH + 3);
        ctx.restore();
      }
    }
  }

  private renderWaxLocks(
    ctx: CanvasRenderingContext2D,
    locks: readonly WaxLockRenderItem[],
    elapsedSec: number,
  ): void {
    for (let i = 0; i < locks.length; i += 1) {
      const lock = locks[i];
      const drawX = snapPixelCoord(lock.x);
      const drawY = snapPixelCoord(lock.y);
      const drawW = Math.max(6, Math.round(sanitizeFinite(lock.width, WAX_LOCK_BASE_WIDTH)));
      const drawH = Math.max(8, Math.round(sanitizeFinite(lock.height, WAX_LOCK_BASE_HEIGHT)));

      if (lock.melted) {
        const poolSprite = this.getWaxCanvas(drawW, WAX_POOL_SPRITE_HEIGHT, true);
        if (poolSprite) {
          ctx.drawImage(poolSprite, drawX, drawY + drawH - WAX_POOL_SPRITE_HEIGHT);
        }
        continue;
      }

      const waxSprite = this.getWaxCanvas(drawW, drawH, false);
      if (waxSprite) {
        ctx.drawImage(waxSprite, drawX, drawY);
      }
      const shimmerAlpha = 0.25 + 0.25 * Math.sin(elapsedSec * 4.5 + i);
      ctx.save();
      ctx.globalAlpha = shimmerAlpha;
      ctx.fillStyle = MAGNET_THERMAL_PALETTE.waxEmber;
      ctx.fillRect(drawX + Math.floor(drawW * 0.5) - 1, drawY + Math.floor(drawH * 0.5) - 1, 2, 2);
      ctx.restore();
    }
  }

  private renderThermalVents(
    ctx: CanvasRenderingContext2D,
    vents: readonly ThermalUpdraftRenderItem[],
    elapsedSec: number,
    paused: boolean,
  ): void {
    for (let i = 0; i < vents.length; i += 1) {
      const vent = vents[i];
      const drawX = snapPixelCoord(vent.x);
      const drawY = snapPixelCoord(vent.y);
      const drawW = Math.max(12, Math.round(sanitizeFinite(vent.width, THERMAL_VENT_GRATE_WIDTH)));
      const drawH = Math.max(16, Math.round(sanitizeFinite(vent.height, 72)));
      const powered = Boolean(vent.powered || vent.alwaysActive);
      const grateY = drawY + drawH - THERMAL_VENT_GRATE_HEIGHT;
      const streamHeight = Math.max(6, grateY - drawY);

      if (powered) {
        const phaseTime = paused ? 0 : elapsedSec;
        ctx.save();
        for (let lane = 0; lane < 3; lane += 1) {
          const laneX = drawX + Math.round(((lane + 0.5) / 3) * drawW);
          const offset = Math.round((phaseTime * (36 + lane * 8) + lane * 13) % streamHeight);
          for (let seg = 0; seg < 3; seg += 1) {
            const segY = grateY - 4 - ((offset + seg * Math.floor(streamHeight / 3)) % streamHeight);
            const segH = Math.min(7, Math.max(2, segY - drawY));
            ctx.globalAlpha = 0.45 + seg * 0.15;
            ctx.fillStyle = seg === 0 ? MAGNET_THERMAL_PALETTE.solarCore : MAGNET_THERMAL_PALETTE.solarFlame;
            ctx.fillRect(laneX - 1, segY - segH, 2, segH);
          }
        }
        ctx.restore();
      }

      const grate = powered ? this.ventPoweredCanvas : this.ventIdleCanvas;
      if (grate) {
        ctx.drawImage(grate, drawX, grateY, drawW, THERMAL_VENT_GRATE_HEIGHT);
      }
    }
  }

  private renderTetherBeams(
    ctx: CanvasRenderingContext2D,
    beams: readonly MagnetTetherBeamEffect[],
    elapsedSec: number,
  ): void {
    for (let i = 0; i < beams.length; i += 1) {
      const beam = beams[i];
      if (!beam.active) {
        continue;
      }
      const maxAge = Math.max(0.05, sanitizeFinite(beam.maxAgeSec, MAGNET_TETHER_BEAM_DURATION_SEC));
      const alpha = clampValue(1 - beam.ageSec / maxAge, 0, 1);
      const dx = beam.toX - beam.fromX;
      const dy = beam.toY - beam.fromY;
      const dist = Math.hypot(dx, dy);
      const steps = Math.max(4, Math.min(24, Math.ceil(dist / 6)));
      const perpX = dist > 0.1 ? -dy / dist : 0;
      const perpY = dist > 0.1 ? dx / dist : -1;

      ctx.save();
      ctx.globalAlpha = alpha;
      for (let s = 0; s <= steps; s += 1) {
        const t = s / steps;
        const jitter = s === 0 || s === steps ? 0 : Math.round(Math.sin(t * 14 + elapsedSec * 28 + i) * 2);
        const px = snapPixelCoord(beam.fromX + dx * t + perpX * jitter);
        const py = snapPixelCoord(beam.fromY + dy * t + perpY * jitter);
        ctx.fillStyle = MAGNET_THERMAL_PALETTE.outline;
        ctx.fillRect(px - 1, py - 1, 3, 3);
        ctx.fillStyle = MAGNET_THERMAL_PALETTE.magneticGlow;
        ctx.fillRect(px, py, 2, 2);
        if (s % 2 === 0) {
          ctx.fillStyle = MAGNET_THERMAL_PALETTE.magneticBright;
          ctx.fillRect(px, py, 1, 1);
        }
      }
      ctx.restore();
    }
  }

  private renderScrapProjectiles(
    ctx: CanvasRenderingContext2D,
    projectiles: readonly ScrapProjectileRenderItem[],
    elapsedSec: number,
  ): void {
    const half = Math.floor(SCRAP_PROJECTILE_SPRITE_SIZE * 0.5);
    const spinPhase = Math.floor(elapsedSec * 16) % 2 === 0;
    for (let i = 0; i < projectiles.length; i += 1) {
      const proj = projectiles[i];
      if (proj.active === false) {
        continue;
      }
      const px = snapPixelCoord(proj.x);
      const py = snapPixelCoord(proj.y);
      const speed = Math.hypot(proj.vx, proj.vy);
      if (speed > 1) {
        const nx = proj.vx / speed;
        const ny = proj.vy / speed;
        ctx.fillStyle = MAGNET_THERMAL_PALETTE.outline;
        ctx.fillRect(snapPixelCoord(px - nx * 6) - 1, snapPixelCoord(py - ny * 6) - 1, 3, 3);
        ctx.fillStyle = MAGNET_THERMAL_PALETTE.magneticGlow;
        ctx.fillRect(snapPixelCoord(px - nx * 5), snapPixelCoord(py - ny * 5), 2, 2);
      }
      if (this.scrapCanvas) {
        ctx.save();
        ctx.translate(px, py);
        if (spinPhase) {
          ctx.scale(-1, 1);
        }
        ctx.drawImage(this.scrapCanvas, -half, -half);
        ctx.restore();
      }
    }
  }

  private renderSolarFlares(
    ctx: CanvasRenderingContext2D,
    flares: readonly SolarFlareEffect[],
  ): void {
    for (let i = 0; i < flares.length; i += 1) {
      const flare = flares[i];
      if (!flare.active) {
        continue;
      }
      const maxAge = Math.max(0.05, sanitizeFinite(flare.maxAgeSec, THERMAL_SOLAR_VENT_DURATION_SEC));
      const progress = clampValue(flare.ageSec / maxAge, 0, 1);
      const alpha = clampValue(1 - progress, 0, 1);
      const radius = Math.max(6, Math.round(flare.maxRadius * (0.25 + 0.75 * progress)));
      const cx = snapPixelCoord(flare.x);
      const cy = snapPixelCoord(flare.y);
      const segments = Math.max(16, Math.min(48, Math.round(radius * 1.2)));

      ctx.save();
      ctx.globalAlpha = alpha;
      for (let s = 0; s < segments; s += 1) {
        const angle = (s / segments) * Math.PI * 2;
        const rx = snapPixelCoord(cx + Math.cos(angle) * radius);
        const ry = snapPixelCoord(cy + Math.sin(angle) * radius);
        ctx.fillStyle = MAGNET_THERMAL_PALETTE.outline;
        ctx.fillRect(rx - 1, ry - 1, 3, 3);
        ctx.fillStyle = s % 3 === 0 ? MAGNET_THERMAL_PALETTE.solarCrimson : MAGNET_THERMAL_PALETTE.solarFlame;
        ctx.fillRect(rx, ry, 2, 2);
      }
      const innerRadius = Math.max(3, Math.round(radius * 0.65));
      for (let e = 0; e < 8; e += 1) {
        const angle = (e / 8) * Math.PI * 2 + progress * 1.4;
        const ex = snapPixelCoord(cx + Math.cos(angle) * innerRadius);
        const ey = snapPixelCoord(cy + Math.sin(angle) * innerRadius);
        ctx.fillStyle = MAGNET_THERMAL_PALETTE.solarCore;
        ctx.fillRect(ex, ey, 2, 2);
      }
      ctx.restore();
    }
  }
}

export function createMagnetThermalRenderer(): MagnetThermalRenderer {
  return new MagnetThermalRenderer();
}
