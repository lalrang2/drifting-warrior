import type { Camera, CameraSnapshot } from '../core/Camera';
import { engineEventBus } from '../core/EventBus';
import type { EventBus } from '../core/EventBus';
import { FIXED_TIMESTEP_SEC, MAX_FRAME_DELTA_SEC } from '../core/GameLoop';
import type { PossessableEnemySnapshot } from '../entities/PossessableEnemy';
import {
  MAX_HARMONIC_PULSES,
  RESONANCE_HARMONIC_PULSE_DURATION_SEC,
  RESONANCE_HARMONIC_PULSE_RADIUS,
  SHIELD_REFLECTOR_DOME_RADIUS,
} from '../mechanics/ResonanceReflectorAbilities';
import type {
  HarmonicPulseEffect,
  HarmonicPulseOutcome,
  HiddenAcousticWallSnapshot,
  ReflectableEnergyBoltSnapshot,
  ResonanceReflectorWorldSnapshot,
  TuningPillarSnapshot,
  TurretEmitterDefinition,
} from '../mechanics/ResonanceReflectorAbilities';

export const RESONANCE_WALL_TILE_SIZE = 16;
export const RESONANCE_PILLAR_SPRITE_WIDTH = 14;
export const RESONANCE_PILLAR_SPRITE_HEIGHT = 36;
export const BOLT_NORMAL_SPRITE_SIZE = 9;
export const BOLT_REFLECTED_SPRITE_SIZE = 13;
export const BOLT_EMITTER_SPRITE_SIZE = 14;
export const MAX_RESONANCE_RENDERER_PULSES = MAX_HARMONIC_PULSES;

export const RESONANCE_REFLECTOR_PALETTE = Object.freeze({
  outline: '#1A1E33',
  wallLight: '#A89F91',
  wallMid: '#7C7267',
  wallShadow: '#4A433D',
  wallVeilBright: '#E0AAFF',
  wallVeilMid: '#C77DFF',
  wallVeilShadow: '#4A2E4B',
  wallRevealedTeal: '#90E0EF',
  pillarStoneLight: '#D8C7A8',
  pillarStoneMid: '#A89F91',
  pillarStoneShadow: '#4A433D',
  pillarCrystalLight: '#E0AAFF',
  pillarCrystalMid: '#C77DFF',
  pillarCrystalShadow: '#4A2E4B',
  pillarInlaySilent: '#5CA4A9',
  pillarRingCore: '#FFF3B0',
  pillarRingTeal: '#72EFDD',
  pulseOuter: '#E0AAFF',
  pulseMid: '#C77DFF',
  pulseInner: '#72EFDD',
  pulseCore: '#FFF3B0',
  domeRim: '#FFF3B0',
  domeLight: '#90E0EF',
  domeMid: '#48CAE4',
  domeShadow: '#354F73',
  domeGold: '#FFD166',
  boltNormalCore: '#FFF3B0',
  boltNormalMid: '#FF9F1C',
  boltNormalOuter: '#E07A5F',
  boltNormalShadow: '#B54834',
  boltReflectedCore: '#FFF3B0',
  boltReflectedHighlight: '#CAF0F8',
  boltReflectedTeal: '#72EFDD',
  boltReflectedMid: '#48CAE4',
  boltReflectedShadow: '#354F73',
  boltReflectedGold: '#FFD166',
  emitterLight: '#8FA3B5',
  emitterMid: '#4F5D75',
  emitterShadow: '#3B4252',
  emitterLens: '#E07A5F',
});

export type ResonancePixelGrid = ReadonlyArray<ReadonlyArray<string | null>>;

export interface ResonanceReflectorRenderContext {
  worldSnapshot?: ResonanceReflectorWorldSnapshot | null;
  hiddenWalls?: readonly HiddenAcousticWallSnapshot[];
  tuningPillars?: readonly TuningPillarSnapshot[];
  activeBolts?: readonly ReflectableEnergyBoltSnapshot[];
  harmonicPulses?: readonly HarmonicPulseEffect[];
  enemies?: readonly PossessableEnemySnapshot[];
  boltEmitters?: readonly TurretEmitterDefinition[];
  camera?: Camera | CameraSnapshot | null;
  paused?: boolean;
  elapsedSec?: number;
}

export interface ResonanceReflectorRendererOptions {
  eventBus?: EventBus | null;
  drawPassiveShieldArc?: boolean;
}

export interface ResonanceReflectorRendererSnapshot {
  cachedSprites: number;
  activeInternalPulses: number;
  elapsedSec: number;
  drawPassiveShieldArc: boolean;
}

function clampValue(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return value < min ? min : value > max ? max : value;
}

function sanitizeFinite(value: number | undefined, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function snapCoord(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const rounded = Math.round(value);
  return rounded === 0 ? 0 : rounded;
}

function createMutableGrid(width: number, height: number): (string | null)[][] {
  const rows: (string | null)[][] = [];
  for (let y = 0; y < height; y += 1) {
    rows.push(new Array<string | null>(width).fill(null));
  }
  return rows;
}

function plotPixel(
  grid: (string | null)[][],
  x: number,
  y: number,
  color: string | null,
): void {
  if (y < 0 || y >= grid.length) {
    return;
  }
  const row = grid[y];
  if (x < 0 || x >= row.length) {
    return;
  }
  row[x] = color;
}

function applyPixelOutline(grid: (string | null)[][], outlineColor: string): void {
  const height = grid.length;
  const width = height > 0 ? grid[0].length : 0;
  const outlinePoints: Array<[number, number]> = [];
  const dirs: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (grid[y][x] === null) {
        continue;
      }
      for (let d = 0; d < dirs.length; d += 1) {
        const nx = x + dirs[d][0];
        const ny = y + dirs[d][1];
        if (nx >= 0 && nx < width && ny >= 0 && ny < height && grid[ny][nx] === null) {
          outlinePoints.push([nx, ny]);
        }
      }
    }
  }

  for (let i = 0; i < outlinePoints.length; i += 1) {
    const [ox, oy] = outlinePoints[i];
    grid[oy][ox] = outlineColor;
  }
}

function bakePixelGridCanvas(grid: ResonancePixelGrid): HTMLCanvasElement | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const height = grid.length;
  const width = height > 0 ? grid[0].length : 0;
  if (width <= 0 || height <= 0) {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }
  ctx.imageSmoothingEnabled = false;
  for (let y = 0; y < height; y += 1) {
    const row = grid[y];
    for (let x = 0; x < width; x += 1) {
      const color = row[x];
      if (!color) {
        continue;
      }
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return canvas;
}

export function buildHiddenAcousticWallTileGrid(revealed: boolean): ResonancePixelGrid {
  const size = RESONANCE_WALL_TILE_SIZE;
  const grid = createMutableGrid(size, size);
  const p = RESONANCE_REFLECTOR_PALETTE;

  if (!revealed) {
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        if (x === 0 || x === size - 1 || y === 0 || y === size - 1) {
          grid[y][x] = p.outline;
          continue;
        }
        if (y === 8) {
          grid[y][x] = p.outline;
          continue;
        }
        const bayer = ((x & 1) ^ (y & 1)) === 0;
        if (y <= 2 || x <= 2 || (y === 9 && x <= 11)) {
          grid[y][x] = bayer ? p.wallLight : p.wallMid;
        } else if (y >= 13 || x >= 13 || (y === 7 && x >= 4)) {
          grid[y][x] = bayer ? p.wallShadow : p.wallMid;
        } else {
          grid[y][x] = bayer ? p.wallMid : p.wallShadow;
        }
      }
    }
    const seamCoords: ReadonlyArray<readonly [number, number, string]> = [
      [7, 2, p.wallVeilShadow],
      [8, 2, p.wallVeilMid],
      [8, 3, p.wallVeilBright],
      [7, 4, p.wallVeilMid],
      [7, 5, p.wallVeilShadow],
      [8, 6, p.wallVeilBright],
      [8, 7, p.wallVeilMid],
      [7, 9, p.wallVeilMid],
      [7, 10, p.wallVeilBright],
      [8, 11, p.wallVeilMid],
      [8, 12, p.wallVeilShadow],
      [7, 13, p.wallVeilBright],
      [7, 14, p.wallVeilMid],
    ];
    for (let i = 0; i < seamCoords.length; i += 1) {
      const [sx, sy, sc] = seamCoords[i];
      plotPixel(grid, sx, sy, sc);
    }
    return grid;
  }

  const bracketCells: ReadonlyArray<readonly [number, number, string]> = [
    [1, 1, p.wallVeilBright],
    [2, 1, p.wallRevealedTeal],
    [3, 1, p.wallVeilMid],
    [1, 2, p.wallRevealedTeal],
    [1, 3, p.wallVeilMid],
    [14, 1, p.wallVeilBright],
    [13, 1, p.wallRevealedTeal],
    [12, 1, p.wallVeilMid],
    [14, 2, p.wallRevealedTeal],
    [14, 3, p.wallVeilMid],
    [1, 14, p.wallVeilBright],
    [2, 14, p.wallRevealedTeal],
    [3, 14, p.wallVeilMid],
    [1, 13, p.wallRevealedTeal],
    [1, 12, p.wallVeilMid],
    [14, 14, p.wallVeilBright],
    [13, 14, p.wallRevealedTeal],
    [12, 14, p.wallVeilMid],
    [14, 13, p.wallRevealedTeal],
    [14, 12, p.wallVeilMid],
    [1, 6, p.wallVeilMid],
    [1, 9, p.wallVeilMid],
    [14, 6, p.wallVeilMid],
    [14, 9, p.wallVeilMid],
    [6, 1, p.wallVeilMid],
    [9, 1, p.wallVeilMid],
    [6, 14, p.wallVeilMid],
    [9, 14, p.wallVeilMid],
  ];
  for (let i = 0; i < bracketCells.length; i += 1) {
    const [bx, by, bc] = bracketCells[i];
    plotPixel(grid, bx, by, bc);
  }
  applyPixelOutline(grid, p.outline);
  return grid;
}

export function buildTuningPillarPixelGrid(
  active: boolean,
  pitchIndex: number,
): ResonancePixelGrid {
  const width = RESONANCE_PILLAR_SPRITE_WIDTH;
  const height = RESONANCE_PILLAR_SPRITE_HEIGHT;
  const grid = createMutableGrid(width, height);
  const p = RESONANCE_REFLECTOR_PALETTE;
  const clampedPitch = clampValue(Math.floor(sanitizeFinite(pitchIndex, 1)), 1, 4);

  const crystalLight = active ? p.pillarRingCore : p.pillarCrystalLight;
  const crystalMid = active ? p.pillarRingTeal : p.pillarCrystalMid;
  const crystalShadow = active ? p.pillarCrystalMid : p.pillarCrystalShadow;

  for (let y = 1; y <= 10; y += 1) {
    plotPixel(grid, 2, y, y <= 3 ? crystalLight : crystalMid);
    plotPixel(grid, 3, y, crystalMid);
    plotPixel(grid, 4, y, crystalShadow);
    plotPixel(grid, 9, y, y <= 3 ? crystalLight : crystalMid);
    plotPixel(grid, 10, y, crystalMid);
    plotPixel(grid, 11, y, crystalShadow);
  }

  for (let y = 10; y <= 13; y += 1) {
    for (let x = 2; x <= 11; x += 1) {
      if (y === 10 && x >= 5 && x <= 8) {
        plotPixel(grid, x, y, active ? crystalLight : crystalMid);
      } else if (x <= 4 || y === 11) {
        plotPixel(grid, x, y, crystalLight);
      } else if (x >= 10 || y === 13) {
        plotPixel(grid, x, y, crystalShadow);
      } else {
        plotPixel(grid, x, y, crystalMid);
      }
    }
  }

  if (active) {
    plotPixel(grid, 6, 4, p.pillarRingCore);
    plotPixel(grid, 7, 4, p.pillarRingTeal);
    plotPixel(grid, 6, 7, p.pillarRingTeal);
    plotPixel(grid, 7, 7, p.pillarRingCore);
  }

  for (let y = 14; y <= 30; y += 1) {
    for (let x = 3; x <= 10; x += 1) {
      const bayer = ((x & 1) ^ (y & 1)) === 0;
      if (x <= 4) {
        plotPixel(grid, x, y, p.pillarStoneLight);
      } else if (x >= 9) {
        plotPixel(grid, x, y, p.pillarStoneShadow);
      } else {
        plotPixel(grid, x, y, bayer ? p.pillarStoneMid : p.pillarStoneShadow);
      }
    }
  }

  const bandRows = [17, 20, 23, 26];
  for (let idx = 0; idx < clampedPitch; idx += 1) {
    const rowY = bandRows[idx];
    for (let x = 5; x <= 8; x += 1) {
      const color = active
        ? x <= 6
          ? p.pillarRingCore
          : p.pillarRingTeal
        : x <= 6
          ? p.pillarInlaySilent
          : p.pillarCrystalMid;
      plotPixel(grid, x, rowY, color);
    }
  }

  for (let x = 2; x <= 11; x += 1) {
    plotPixel(grid, x, 31, x <= 5 ? p.pillarStoneLight : p.pillarStoneMid);
    plotPixel(grid, x, 32, x >= 9 ? p.pillarStoneShadow : p.pillarStoneMid);
  }
  for (let x = 1; x <= 12; x += 1) {
    plotPixel(grid, x, 33, x <= 5 ? p.pillarStoneLight : p.pillarStoneMid);
    plotPixel(grid, x, 34, x >= 8 ? p.pillarStoneShadow : p.pillarStoneMid);
  }

  applyPixelOutline(grid, p.outline);
  return grid;
}

export function buildEnergyBoltPixelGrid(reflected: boolean): ResonancePixelGrid {
  const p = RESONANCE_REFLECTOR_PALETTE;
  if (!reflected) {
    const size = BOLT_NORMAL_SPRITE_SIZE;
    const grid = createMutableGrid(size, size);
    const pixels: ReadonlyArray<readonly [number, number, string]> = [
      [4, 2, p.boltNormalMid],
      [3, 3, p.boltNormalMid],
      [4, 3, p.boltNormalCore],
      [5, 3, p.boltNormalOuter],
      [2, 4, p.boltNormalMid],
      [3, 4, p.boltNormalCore],
      [4, 4, p.boltNormalCore],
      [5, 4, p.boltNormalOuter],
      [6, 4, p.boltNormalShadow],
      [3, 5, p.boltNormalOuter],
      [4, 5, p.boltNormalOuter],
      [5, 5, p.boltNormalShadow],
      [4, 6, p.boltNormalShadow],
    ];
    for (let i = 0; i < pixels.length; i += 1) {
      const [px, py, pc] = pixels[i];
      plotPixel(grid, px, py, pc);
    }
    applyPixelOutline(grid, p.outline);
    return grid;
  }

  const size = BOLT_REFLECTED_SPRITE_SIZE;
  const grid = createMutableGrid(size, size);
  const reflectedPixels: ReadonlyArray<readonly [number, number, string]> = [
    [6, 2, p.boltReflectedGold],
    [6, 3, p.boltReflectedGold],
    [5, 4, p.boltReflectedHighlight],
    [6, 4, p.boltReflectedTeal],
    [7, 4, p.boltReflectedMid],
    [4, 5, p.boltReflectedHighlight],
    [5, 5, p.boltReflectedCore],
    [6, 5, p.boltReflectedCore],
    [7, 5, p.boltReflectedTeal],
    [8, 5, p.boltReflectedMid],
    [2, 6, p.boltReflectedGold],
    [3, 6, p.boltReflectedGold],
    [4, 6, p.boltReflectedTeal],
    [5, 6, p.boltReflectedCore],
    [6, 6, p.boltReflectedCore],
    [7, 6, p.boltReflectedTeal],
    [8, 6, p.boltReflectedMid],
    [9, 6, p.boltReflectedGold],
    [10, 6, p.boltReflectedGold],
    [4, 7, p.boltReflectedMid],
    [5, 7, p.boltReflectedTeal],
    [6, 7, p.boltReflectedTeal],
    [7, 7, p.boltReflectedMid],
    [8, 7, p.boltReflectedShadow],
    [5, 8, p.boltReflectedMid],
    [6, 8, p.boltReflectedShadow],
    [7, 8, p.boltReflectedShadow],
    [6, 9, p.boltReflectedGold],
    [6, 10, p.boltReflectedGold],
    [4, 4, p.boltReflectedGold],
    [8, 4, p.boltReflectedGold],
    [4, 8, p.boltReflectedGold],
    [8, 8, p.boltReflectedGold],
  ];
  for (let i = 0; i < reflectedPixels.length; i += 1) {
    const [px, py, pc] = reflectedPixels[i];
    plotPixel(grid, px, py, pc);
  }
  applyPixelOutline(grid, p.outline);
  return grid;
}

export function buildBoltEmitterPixelGrid(): ResonancePixelGrid {
  const size = BOLT_EMITTER_SPRITE_SIZE;
  const grid = createMutableGrid(size, size);
  const p = RESONANCE_REFLECTOR_PALETTE;
  for (let y = 1; y <= size - 2; y += 1) {
    for (let x = 1; x <= size - 2; x += 1) {
      if (x <= 3 || y <= 3) {
        grid[y][x] = p.emitterLight;
      } else if (x >= size - 4 || y >= size - 4) {
        grid[y][x] = p.emitterShadow;
      } else {
        grid[y][x] = p.emitterMid;
      }
    }
  }
  const rivets: ReadonlyArray<readonly [number, number]> = [
    [2, 2],
    [11, 2],
    [2, 11],
    [11, 11],
  ];
  for (let i = 0; i < rivets.length; i += 1) {
    plotPixel(grid, rivets[i][0], rivets[i][1], p.pillarStoneLight);
  }
  for (let y = 5; y <= 8; y += 1) {
    for (let x = 5; x <= 8; x += 1) {
      const isCore = (x === 6 || x === 7) && (y === 6 || y === 7);
      plotPixel(grid, x, y, isCore ? p.boltNormalCore : p.emitterLens);
    }
  }
  applyPixelOutline(grid, p.outline);
  return grid;
}

function getCameraViewWindow(camera: Camera | CameraSnapshot | null | undefined): {
  left: number;
  top: number;
  right: number;
  bottom: number;
} | null {
  if (!camera) {
    return null;
  }
  const snap = 'getSnapshot' in camera ? camera.getSnapshot() : camera;
  const left = sanitizeFinite(snap.x, 0) - 32;
  const top = sanitizeFinite(snap.y, 0) - 32;
  const right = left + Math.max(64, sanitizeFinite(snap.viewWidth, 640)) + 64;
  const bottom = top + Math.max(64, sanitizeFinite(snap.viewHeight, 360)) + 64;
  return { left, top, right, bottom };
}

function isBoxInView(
  x: number,
  y: number,
  width: number,
  height: number,
  view: { left: number; top: number; right: number; bottom: number } | null,
): boolean {
  if (!view) {
    return true;
  }
  return (
    x + width >= view.left &&
    x <= view.right &&
    y + height >= view.top &&
    y <= view.bottom
  );
}

export class ResonanceReflectorRenderer {
  private readonly eventBus: EventBus | null;
  private readonly drawPassiveShieldArc: boolean;
  private readonly spriteCache = new Map<string, HTMLCanvasElement>();
  private readonly internalPulses: HarmonicPulseEffect[];
  private elapsedSec = 0;

  constructor(options: ResonanceReflectorRendererOptions = {}) {
    this.eventBus =
      options.eventBus === undefined ? engineEventBus : options.eventBus;
    this.drawPassiveShieldArc = options.drawPassiveShieldArc ?? true;
    this.internalPulses = Array.from({ length: MAX_RESONANCE_RENDERER_PULSES }, () => ({
      active: false,
      x: 0,
      y: 0,
      ageSec: 0,
      maxAgeSec: RESONANCE_HARMONIC_PULSE_DURATION_SEC,
      maxRadius: RESONANCE_HARMONIC_PULSE_RADIUS,
    }));
  }

  public warmDefaultSprites(): number {
    this.getWallTileCanvas(false);
    this.getWallTileCanvas(true);
    for (let pitch = 1; pitch <= 4; pitch += 1) {
      this.getPillarCanvas(false, pitch);
      this.getPillarCanvas(true, pitch);
    }
    this.getBoltCanvas(false);
    this.getBoltCanvas(true);
    this.getEmitterCanvas();
    return this.spriteCache.size;
  }

  public triggerHarmonicPulse(
    x: number,
    y: number,
    maxRadius: number = RESONANCE_HARMONIC_PULSE_RADIUS,
    maxAgeSec: number = RESONANCE_HARMONIC_PULSE_DURATION_SEC,
  ): void {
    let slot: HarmonicPulseEffect | null = null;
    for (let i = 0; i < this.internalPulses.length; i += 1) {
      if (!this.internalPulses[i].active) {
        slot = this.internalPulses[i];
        break;
      }
    }
    if (!slot) {
      slot = this.internalPulses[0];
    }
    slot.active = true;
    slot.x = sanitizeFinite(x, 0);
    slot.y = sanitizeFinite(y, 0);
    slot.ageSec = 0;
    slot.maxAgeSec = Math.max(0.08, sanitizeFinite(maxAgeSec, RESONANCE_HARMONIC_PULSE_DURATION_SEC));
    slot.maxRadius = Math.max(8, sanitizeFinite(maxRadius, RESONANCE_HARMONIC_PULSE_RADIUS));
  }

  public notifyHarmonicPulse(outcome: HarmonicPulseOutcome | null | undefined): boolean {
    if (!outcome || !outcome.executed) {
      return false;
    }
    this.triggerHarmonicPulse(outcome.x, outcome.y, outcome.radius);
    return true;
  }

  public update(dt: number = FIXED_TIMESTEP_SEC): void {
    const safeDt =
      typeof dt === 'number' && Number.isFinite(dt) && dt > 0
        ? Math.min(dt, MAX_FRAME_DELTA_SEC)
        : 0;
    if (safeDt <= 0) {
      return;
    }
    this.elapsedSec += safeDt;
    for (let i = 0; i < this.internalPulses.length; i += 1) {
      const pulse = this.internalPulses[i];
      if (!pulse.active) {
        continue;
      }
      pulse.ageSec += safeDt;
      if (pulse.ageSec >= pulse.maxAgeSec) {
        pulse.active = false;
      }
    }
  }

  public render(
    ctx: CanvasRenderingContext2D,
    context: ResonanceReflectorRenderContext,
  ): void {
    if (!context.paused && typeof context.elapsedSec === 'number' && Number.isFinite(context.elapsedSec)) {
      this.elapsedSec = context.elapsedSec;
    }

    const worldSnap = context.worldSnapshot ?? null;
    const hiddenWalls = context.hiddenWalls ?? worldSnap?.hiddenWalls ?? [];
    const tuningPillars = context.tuningPillars ?? worldSnap?.tuningPillars ?? [];
    const activeBolts = context.activeBolts ?? worldSnap?.activeBolts ?? [];
    const enemies = context.enemies ?? [];
    const boltEmitters = context.boltEmitters ?? [];
    const view = getCameraViewWindow(context.camera);

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    this.renderHiddenWalls(ctx, hiddenWalls, view);
    this.renderTuningPillars(ctx, tuningPillars, view);
    this.renderBoltEmitters(ctx, boltEmitters, view);
    this.renderReflectorDomes(ctx, enemies, view);
    this.renderHarmonicPulses(ctx, context.harmonicPulses ?? [], view);
    this.renderBolts(ctx, activeBolts, view);

    ctx.restore();
  }

  public getSnapshot(): ResonanceReflectorRendererSnapshot {
    let activeInternalPulses = 0;
    for (let i = 0; i < this.internalPulses.length; i += 1) {
      if (this.internalPulses[i].active) {
        activeInternalPulses += 1;
      }
    }
    return {
      cachedSprites: this.spriteCache.size,
      activeInternalPulses,
      elapsedSec: this.elapsedSec,
      drawPassiveShieldArc: this.drawPassiveShieldArc,
    };
  }

  public getEventBus(): EventBus | null {
    return this.eventBus;
  }

  public destroy(): void {
    this.spriteCache.clear();
    for (let i = 0; i < this.internalPulses.length; i += 1) {
      this.internalPulses[i].active = false;
    }
  }

  private getWallTileCanvas(revealed: boolean): HTMLCanvasElement | null {
    const key = revealed ? 'wall:revealed' : 'wall:hidden';
    const existing = this.spriteCache.get(key);
    if (existing) {
      return existing;
    }
    const baked = bakePixelGridCanvas(buildHiddenAcousticWallTileGrid(revealed));
    if (baked) {
      this.spriteCache.set(key, baked);
    }
    return baked;
  }

  private getPillarCanvas(active: boolean, pitchIndex: number): HTMLCanvasElement | null {
    const clampedPitch = clampValue(Math.floor(sanitizeFinite(pitchIndex, 1)), 1, 4);
    const key = `pillar:${active ? 'active' : 'silent'}:${clampedPitch}`;
    const existing = this.spriteCache.get(key);
    if (existing) {
      return existing;
    }
    const baked = bakePixelGridCanvas(buildTuningPillarPixelGrid(active, clampedPitch));
    if (baked) {
      this.spriteCache.set(key, baked);
    }
    return baked;
  }

  private getBoltCanvas(reflected: boolean): HTMLCanvasElement | null {
    const key = reflected ? 'bolt:reflected' : 'bolt:normal';
    const existing = this.spriteCache.get(key);
    if (existing) {
      return existing;
    }
    const baked = bakePixelGridCanvas(buildEnergyBoltPixelGrid(reflected));
    if (baked) {
      this.spriteCache.set(key, baked);
    }
    return baked;
  }

  private getEmitterCanvas(): HTMLCanvasElement | null {
    const key = 'emitter:default';
    const existing = this.spriteCache.get(key);
    if (existing) {
      return existing;
    }
    const baked = bakePixelGridCanvas(buildBoltEmitterPixelGrid());
    if (baked) {
      this.spriteCache.set(key, baked);
    }
    return baked;
  }

  private renderHiddenWalls(
    ctx: CanvasRenderingContext2D,
    walls: readonly HiddenAcousticWallSnapshot[],
    view: { left: number; top: number; right: number; bottom: number } | null,
  ): void {
    const p = RESONANCE_REFLECTOR_PALETTE;
    for (let i = 0; i < walls.length; i += 1) {
      const wall = walls[i];
      if (!isBoxInView(wall.x, wall.y, wall.width, wall.height, view)) {
        continue;
      }
      const wx = snapCoord(wall.x);
      const wy = snapCoord(wall.y);
      const ww = Math.max(4, snapCoord(wall.width));
      const wh = Math.max(4, snapCoord(wall.height));
      const tile = this.getWallTileCanvas(wall.revealed);

      ctx.save();
      if (wall.revealed) {
        const expiring =
          !wall.permanentOnReveal &&
          wall.revealRemainingSec > 0 &&
          wall.revealRemainingSec < 2.0;
        const pulseAlpha = expiring
          ? 0.45 + 0.4 * Math.abs(Math.sin(this.elapsedSec * 14))
          : 0.72 + 0.18 * Math.sin(this.elapsedSec * 4.5 + i);
        ctx.globalAlpha = clampValue(pulseAlpha, 0.2, 0.95);
        ctx.fillStyle = p.wallVeilShadow;
        ctx.globalAlpha = clampValue(pulseAlpha * 0.2, 0.05, 0.22);
        ctx.fillRect(wx + 1, wy + 1, Math.max(1, ww - 2), Math.max(1, wh - 2));
        ctx.globalAlpha = clampValue(pulseAlpha, 0.2, 0.95);
      }

      if (tile) {
        for (let ty = 0; ty < wh; ty += RESONANCE_WALL_TILE_SIZE) {
          const sliceH = Math.min(RESONANCE_WALL_TILE_SIZE, wh - ty);
          for (let tx = 0; tx < ww; tx += RESONANCE_WALL_TILE_SIZE) {
            const sliceW = Math.min(RESONANCE_WALL_TILE_SIZE, ww - tx);
            ctx.drawImage(tile, 0, 0, sliceW, sliceH, wx + tx, wy + ty, sliceW, sliceH);
          }
        }
      } else {
        ctx.fillStyle = wall.revealed ? p.wallVeilMid : p.wallMid;
        ctx.fillRect(wx, wy, ww, wh);
      }

      if (!wall.revealed) {
        const shimmer = 0.55 + 0.45 * Math.sin(this.elapsedSec * 4.2 + i * 1.3);
        const moteY = wy + 4 + snapCoord(((this.elapsedSec * 12 + i * 7) % Math.max(8, wh - 8)));
        ctx.globalAlpha = clampValue(shimmer, 0.25, 0.95);
        ctx.fillStyle = p.wallVeilBright;
        ctx.fillRect(wx + snapCoord(ww * 0.5) - 1, moteY, 2, 2);
      } else if (!wall.permanentOnReveal && wall.revealRemainingSec > 0) {
        const ratio = clampValue(wall.revealRemainingSec / 12, 0, 1);
        const barW = Math.max(2, snapCoord((ww - 2) * ratio));
        ctx.fillStyle = p.outline;
        ctx.fillRect(wx, wy - 4, ww, 3);
        ctx.fillStyle = p.wallRevealedTeal;
        ctx.fillRect(wx + 1, wy - 3, barW, 1);
      }
      ctx.restore();
    }
  }

  private renderTuningPillars(
    ctx: CanvasRenderingContext2D,
    pillars: readonly TuningPillarSnapshot[],
    view: { left: number; top: number; right: number; bottom: number } | null,
  ): void {
    const p = RESONANCE_REFLECTOR_PALETTE;
    for (let i = 0; i < pillars.length; i += 1) {
      const pillar = pillars[i];
      if (!isBoxInView(pillar.x - 10, pillar.y - 10, pillar.width + 20, pillar.height + 20, view)) {
        continue;
      }
      const ringing = pillar.ringRemainingSec > 0;
      const vibX = ringing ? snapCoord(Math.sin(this.elapsedSec * 48 + i)) : 0;
      const px = snapCoord(pillar.x) + vibX;
      const py = snapCoord(pillar.y);
      const pw = Math.max(8, snapCoord(pillar.width));
      const ph = Math.max(16, snapCoord(pillar.height));
      const sprite = this.getPillarCanvas(ringing || pillar.rung, pillar.pitchIndex);

      if (sprite) {
        ctx.drawImage(sprite, px, py, pw, ph);
      } else {
        ctx.fillStyle = ringing ? p.pillarRingTeal : p.pillarStoneMid;
        ctx.fillRect(px, py, pw, ph);
      }

      const crownX = px + snapCoord(pw * 0.5);
      const crownY = py + 4;
      if (ringing) {
        const waveProgress = 1 - clampValue(pillar.ringRemainingSec / 2, 0, 1);
        const ringRadius = snapCoord(7 + ((waveProgress * 18) % 14));
        ctx.save();
        ctx.globalAlpha = clampValue(1 - (ringRadius - 7) / 14, 0.2, 0.9);
        this.drawPixelRingNodes(ctx, crownX, crownY, ringRadius, 12, p.pillarRingCore, p.outline);
        this.drawPixelRingNodes(ctx, crownX, crownY, Math.max(4, ringRadius - 4), 8, p.pillarRingTeal, null);
        ctx.restore();
      } else if (pillar.rung) {
        ctx.fillStyle = p.outline;
        ctx.fillRect(crownX - 2, py - 5, 4, 4);
        ctx.fillStyle = p.pillarRingTeal;
        ctx.fillRect(crownX - 1, py - 4, 2, 2);
      }
    }
  }

  private renderBoltEmitters(
    ctx: CanvasRenderingContext2D,
    emitters: readonly TurretEmitterDefinition[],
    view: { left: number; top: number; right: number; bottom: number } | null,
  ): void {
    const sprite = this.getEmitterCanvas();
    const p = RESONANCE_REFLECTOR_PALETTE;
    for (let i = 0; i < emitters.length; i += 1) {
      const em = emitters[i];
      const ex = snapCoord(em.x - BOLT_EMITTER_SPRITE_SIZE * 0.5);
      const ey = snapCoord(em.y - BOLT_EMITTER_SPRITE_SIZE * 0.5);
      if (!isBoxInView(ex, ey, BOLT_EMITTER_SPRITE_SIZE, BOLT_EMITTER_SPRITE_SIZE, view)) {
        continue;
      }
      if (sprite) {
        ctx.drawImage(sprite, ex, ey);
      } else {
        ctx.fillStyle = p.emitterMid;
        ctx.fillRect(ex, ey, BOLT_EMITTER_SPRITE_SIZE, BOLT_EMITTER_SPRITE_SIZE);
      }
    }
  }

  private renderReflectorDomes(
    ctx: CanvasRenderingContext2D,
    enemies: readonly PossessableEnemySnapshot[],
    view: { left: number; top: number; right: number; bottom: number } | null,
  ): void {
    const p = RESONANCE_REFLECTOR_PALETTE;
    const domeRadius = SHIELD_REFLECTOR_DOME_RADIUS;

    for (let i = 0; i < enemies.length; i += 1) {
      const enemy = enemies[i];
      if (enemy.archetype !== 'ShieldSphere' || enemy.defeated) {
        continue;
      }
      if (!isBoxInView(enemy.x - domeRadius - 6, enemy.y - domeRadius - 6, domeRadius * 2 + 12, domeRadius * 2 + 12, view)) {
        continue;
      }

      const cx = snapCoord(enemy.x);
      const cy = snapCoord(enemy.y);
      const activeDome = Boolean(
        enemy.reflectorDomeActive ||
          (enemy.stunRemainingSec <= 0 && enemy.abilityActiveRemainingSec > 0),
      );

      if (activeDome) {
        const pulse = 0.78 + 0.22 * Math.sin(this.elapsedSec * 14 + i);
        ctx.save();
        ctx.fillStyle = p.domeMid;
        ctx.globalAlpha = 0.17 * pulse;
        ctx.beginPath();
        ctx.arc(cx, cy, domeRadius - 1, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = clampValue(0.88 * pulse, 0.45, 0.98);
        this.drawPixelRingNodes(ctx, cx, cy, domeRadius, 24, p.domeLight, p.outline);

        const facingBaseAngle = enemy.facing < 0 ? Math.PI : 0;
        const arcHalf = (55 * Math.PI) / 180;
        ctx.strokeStyle = p.domeRim;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, domeRadius - 2, facingBaseAngle - arcHalf, facingBaseAngle + arcHalf);
        ctx.stroke();

        const nodeCount = 4;
        for (let n = 0; n < nodeCount; n += 1) {
          const angle = this.elapsedSec * 3.6 + (n / nodeCount) * Math.PI * 2;
          const nx = cx + snapCoord(Math.cos(angle) * domeRadius);
          const ny = cy + snapCoord(Math.sin(angle) * domeRadius);
          ctx.fillStyle = p.outline;
          ctx.fillRect(nx - 2, ny - 2, 4, 4);
          ctx.fillStyle = n % 2 === 0 ? p.domeGold : p.domeRim;
          ctx.fillRect(nx - 1, ny - 1, 2, 2);
        }
        ctx.restore();
      } else if (
        this.drawPassiveShieldArc &&
        enemy.stunRemainingSec <= 0 &&
        enemy.shieldRecoveryRemainingSec <= 0
      ) {
        const facingBaseAngle = enemy.facing < 0 ? Math.PI : 0;
        const arcHalf = (55 * Math.PI) / 180;
        ctx.save();
        ctx.globalAlpha = 0.62;
        ctx.strokeStyle = p.outline;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, 14, facingBaseAngle - arcHalf, facingBaseAngle + arcHalf);
        ctx.stroke();
        ctx.strokeStyle = p.domeMid;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, 14, facingBaseAngle - arcHalf, facingBaseAngle + arcHalf);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  private renderHarmonicPulses(
    ctx: CanvasRenderingContext2D,
    externalPulses: readonly HarmonicPulseEffect[],
    view: { left: number; top: number; right: number; bottom: number } | null,
  ): void {
    this.drawPulseList(ctx, externalPulses, view);
    this.drawPulseList(ctx, this.internalPulses, view);
  }

  private drawPulseList(
    ctx: CanvasRenderingContext2D,
    pulses: readonly HarmonicPulseEffect[],
    view: { left: number; top: number; right: number; bottom: number } | null,
  ): void {
    const p = RESONANCE_REFLECTOR_PALETTE;
    for (let i = 0; i < pulses.length; i += 1) {
      const pulse = pulses[i];
      if (!pulse.active) {
        continue;
      }
      const maxRadius = Math.max(8, sanitizeFinite(pulse.maxRadius, RESONANCE_HARMONIC_PULSE_RADIUS));
      if (!isBoxInView(pulse.x - maxRadius, pulse.y - maxRadius, maxRadius * 2, maxRadius * 2, view)) {
        continue;
      }
      const maxAge = Math.max(0.05, sanitizeFinite(pulse.maxAgeSec, RESONANCE_HARMONIC_PULSE_DURATION_SEC));
      const t = clampValue(pulse.ageSec / maxAge, 0, 1);
      const eased = 1 - (1 - t) * (1 - t);
      const outerRadius = Math.max(4, snapCoord(6 + (maxRadius - 6) * eased));
      const innerRadius = Math.max(3, snapCoord(outerRadius * 0.72));
      const cx = snapCoord(pulse.x);
      const cy = snapCoord(pulse.y);
      const alpha = clampValue(1 - t * 0.85, 0.1, 0.96);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = p.pulseMid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, outerRadius, 0, Math.PI * 2);
      ctx.stroke();

      this.drawPixelRingNodes(ctx, cx, cy, outerRadius, 32, p.pulseOuter, p.outline);
      this.drawPixelRingNodes(ctx, cx, cy, innerRadius, 20, p.pulseInner, null);

      if (t < 0.35) {
        ctx.fillStyle = p.pulseCore;
        ctx.fillRect(cx - 2, cy - 1, 4, 2);
        ctx.fillRect(cx - 1, cy - 2, 2, 4);
      }
      ctx.restore();
    }
  }

  private renderBolts(
    ctx: CanvasRenderingContext2D,
    bolts: readonly ReflectableEnergyBoltSnapshot[],
    view: { left: number; top: number; right: number; bottom: number } | null,
  ): void {
    const p = RESONANCE_REFLECTOR_PALETTE;
    for (let i = 0; i < bolts.length; i += 1) {
      const bolt = bolts[i];
      if (!bolt.active) {
        continue;
      }
      if (!isBoxInView(bolt.x - 16, bolt.y - 16, 32, 32, view)) {
        continue;
      }
      const bx = snapCoord(bolt.x);
      const by = snapCoord(bolt.y);
      const speed = Math.hypot(bolt.vx, bolt.vy);
      const dirX = speed > 1e-4 ? bolt.vx / speed : 1;
      const dirY = speed > 1e-4 ? bolt.vy / speed : 0;

      if (bolt.reflected) {
        const t1x = snapCoord(bolt.x - dirX * 6);
        const t1y = snapCoord(bolt.y - dirY * 6);
        const t2x = snapCoord(bolt.x - dirX * 10);
        const t2y = snapCoord(bolt.y - dirY * 10);
        ctx.fillStyle = p.outline;
        ctx.fillRect(t1x - 2, t1y - 2, 4, 4);
        ctx.fillStyle = p.boltReflectedTeal;
        ctx.fillRect(t1x - 1, t1y - 1, 2, 2);
        ctx.fillStyle = p.boltReflectedGold;
        ctx.fillRect(t2x - 1, t2y - 1, 2, 2);
      } else {
        const tx = snapCoord(bolt.x - dirX * 5);
        const ty = snapCoord(bolt.y - dirY * 5);
        ctx.fillStyle = p.boltNormalMid;
        ctx.fillRect(tx - 1, ty - 1, 2, 2);
      }

      const sprite = this.getBoltCanvas(bolt.reflected);
      const spriteSize = bolt.reflected
        ? BOLT_REFLECTED_SPRITE_SIZE
        : BOLT_NORMAL_SPRITE_SIZE;
      const halfSize = Math.floor(spriteSize * 0.5);
      if (sprite) {
        ctx.drawImage(sprite, bx - halfSize, by - halfSize);
      } else {
        ctx.fillStyle = bolt.reflected ? p.boltReflectedTeal : p.boltNormalMid;
        ctx.fillRect(bx - 3, by - 3, 6, 6);
      }
    }
  }

  private drawPixelRingNodes(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number,
    segments: number,
    fillColor: string,
    outlineColor: string | null,
  ): void {
    for (let s = 0; s < segments; s += 1) {
      const angle = (s / segments) * Math.PI * 2;
      const px = cx + snapCoord(Math.cos(angle) * radius);
      const py = cy + snapCoord(Math.sin(angle) * radius);
      if (outlineColor && s % 2 === 0) {
        ctx.fillStyle = outlineColor;
        ctx.fillRect(px - 1, py - 1, 3, 3);
      }
      ctx.fillStyle = fillColor;
      ctx.fillRect(px, py, 2, 2);
    }
  }
}

export function createResonanceReflectorRenderer(
  options?: ResonanceReflectorRendererOptions,
): ResonanceReflectorRenderer {
  return new ResonanceReflectorRenderer(options);
}
