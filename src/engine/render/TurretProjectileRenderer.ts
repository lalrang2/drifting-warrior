import type { Camera, CameraSnapshot } from '../core/Camera';
import { engineEventBus } from '../core/EventBus';
import type { EventBus } from '../core/EventBus';
import type { OpticalFlashPhase } from '../entities/RoundEnemyAi';
import {
  SecurityTurret,
  TURRET_VISION_RADIUS_HIGH,
} from '../entities/SecurityTurret';
import type {
  SecurityTurretManager,
  SecurityTurretSnapshot,
  TurretMountOrientation,
} from '../entities/SecurityTurret';
import type {
  PooledProjectileSnapshot,
  ProjectileImpactBurst,
  ProjectilePool,
  ProjectilePoolSnapshot,
} from '../mechanics/ProjectilePool';

export const TURRET_BASE_SPRITE_SIZE = 24;
export const TURRET_HEAD_SPRITE_SIZE = 20;
export const TURRET_BOLT_NORMAL_SPRITE_SIZE = 10;
export const TURRET_BOLT_REFLECTED_SPRITE_SIZE = 14;

export const TURRET_PROJECTILE_PALETTE = Object.freeze({
  outline: '#1A1E33',
  metalLight: '#7A89A8',
  metalMid: '#4F5D75',
  metalShadow: '#2E374B',
  ancientLight: '#E8D8B0',
  ancientMid: '#B8A88A',
  ancientShadow: '#736859',
  rivetHighlight: '#A8B2D1',
  lensIdleOuter: '#5CA4A9',
  lensIdleCore: '#90E0EF',
  lensDisabledOuter: '#2E374B',
  lensDisabledCore: '#4F5D75',
  lensAmberOuter: '#FF9F1C',
  lensAmberCore: '#FFD166',
  lensRedOuter: '#E63946',
  lensRedCore: '#FFF3B0',
  telegraphLineAmber: '#FF9F1C',
  telegraphLineRed: '#E63946',
  telegraphCore: '#FFD166',
  boltNormalOuter: '#E63946',
  boltNormalMid: '#FF9F1C',
  boltNormalCore: '#FFF3B0',
  boltReflectedOuter: '#48CAE4',
  boltReflectedMid: '#90E0EF',
  boltReflectedCore: '#F6E7CB',
  hpBarBg: '#1A1E33',
  hpBarFill: '#E07A5F',
  hpBarHighlight: '#FFD166',
  stunStar: '#FFD166',
  smokeDark: '#3B4252',
  smokeMid: '#52606D',
});

export interface TurretProjectilePixelGrid {
  readonly width: number;
  readonly height: number;
  readonly rows: readonly string[];
  readonly legend: Readonly<Record<string, string>>;
}

export interface TurretProjectileRenderOptions {
  readonly eventBus?: EventBus | null;
  readonly warmCache?: boolean;
}

export interface TurretProjectileRenderContext {
  readonly turrets?: readonly (SecurityTurret | SecurityTurretSnapshot)[];
  readonly turretManager?: SecurityTurretManager | null;
  readonly projectilePool?: ProjectilePool | ProjectilePoolSnapshot | null;
  readonly projectiles?: readonly PooledProjectileSnapshot[];
  readonly impacts?: readonly ProjectileImpactBurst[];
  readonly impactBursts?: readonly ProjectileImpactBurst[];
  readonly camera?: Camera | CameraSnapshot | null;
  readonly paused?: boolean;
  readonly elapsedSec?: number;
  readonly timeSec?: number;
}

interface ExtractedProjectile {
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly radius: number;
  readonly reflected: boolean;
  readonly reflectedCount: number;
} 

interface ExtractedImpactBurst {
  readonly x: number;
  readonly y: number;
  readonly ageSec: number;
  readonly durationSec: number;
  readonly radius: number;
  readonly reflected: boolean;
  readonly shieldBlocked: boolean;
}

interface ViewBounds {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

function clampValue(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return value < min ? min : value > max ? max : value;
}

function readFinite(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function readBoolean(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function createCharMatrix(width: number, height: number, fill = '.'): string[][] {
  const matrix: string[][] = [];
  for (let y = 0; y < height; y += 1) {
    const row: string[] = [];
    for (let x = 0; x < width; x += 1) {
      row.push(fill);
    }
    matrix.push(row);
  }
  return matrix;
}

function setCell(matrix: string[][], x: number, y: number, ch: string): void {
  if (y < 0 || y >= matrix.length) {
    return;
  }
  const row = matrix[y];
  if (x < 0 || x >= row.length) {
    return;
  }
  row[x] = ch;
}

function fillRectCells(
  matrix: string[][],
  x0: number,
  y0: number,
  w: number,
  h: number,
  ch: string,
): void {
  for (let y = y0; y < y0 + h; y += 1) {
    for (let x = x0; x < x0 + w; x += 1) {
      setCell(matrix, x, y, ch);
    }
  }
}

function addOnePixelOutline(matrix: string[][], outlineChar = 'o'): void {
  const height = matrix.length;
  const width = height > 0 ? matrix[0].length : 0;
  const coords: Array<readonly [number, number]> = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (matrix[y][x] !== '.') {
        continue;
      }
      const touchesSolid =
        (x > 0 && matrix[y][x - 1] !== '.') ||
        (x + 1 < width && matrix[y][x + 1] !== '.') ||
        (y > 0 && matrix[y - 1][x] !== '.') ||
        (y + 1 < height && matrix[y + 1][x] !== '.');
      if (touchesSolid) {
        coords.push([x, y]);
      }
    }
  }
  for (let i = 0; i < coords.length; i += 1) {
    const [ox, oy] = coords[i];
    matrix[oy][ox] = outlineChar;
  }
}

function orientSquareMatrix(
  matrix: string[][],
  mount: TurretMountOrientation,
): string[][] {
  const size = matrix.length;
  if (mount === 'floor' || mount === 'hover') {
    return matrix;
  }
  const out = createCharMatrix(size, size, '.');
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const ch = matrix[y][x];
      if (mount === 'ceiling') {
        out[size - 1 - y][x] = ch;
      } else if (mount === 'wall_left') {
        out[x][size - 1 - y] = ch;
      } else if (mount === 'wall_right') {
        out[size - 1 - x][y] = ch;
      }
    }
  }
  return out;
}

function matrixToRows(matrix: string[][]): readonly string[] {
  return Object.freeze(matrix.map((row) => row.join('')));
}

export function buildTurretBasePixelGrid(
  mount: TurretMountOrientation = 'floor',
): TurretProjectilePixelGrid {
  const size = TURRET_BASE_SPRITE_SIZE;
  const raw = createCharMatrix(size, size, '.');

  if (mount === 'hover') {
    fillRectCells(raw, 6, 9, 12, 6, 'm');
    fillRectCells(raw, 7, 9, 9, 2, 'l');
    fillRectCells(raw, 7, 13, 10, 2, 's');
    fillRectCells(raw, 4, 10, 2, 4, 'a');
    fillRectCells(raw, 18, 10, 2, 4, 'b');
    setCell(raw, 7, 10, 'r');
    setCell(raw, 16, 10, 'r');
    setCell(raw, 9, 15, 'c');
    setCell(raw, 14, 15, 'c');
    addOnePixelOutline(raw, 'o');
  } else {
    fillRectCells(raw, 3, 18, 18, 4, 'b');
    fillRectCells(raw, 4, 18, 15, 1, 'a');
    fillRectCells(raw, 4, 21, 16, 1, 'd');
    fillRectCells(raw, 6, 13, 12, 5, 'm');
    fillRectCells(raw, 7, 13, 8, 2, 'l');
    fillRectCells(raw, 15, 14, 3, 4, 's');
    fillRectCells(raw, 8, 10, 8, 3, 'm');
    fillRectCells(raw, 9, 10, 5, 1, 'l');
    setCell(raw, 7, 16, 'r');
    setCell(raw, 16, 16, 'r');
    setCell(raw, 5, 19, 'r');
    setCell(raw, 18, 19, 'r');
    addOnePixelOutline(raw, 'o');
  }

  const oriented = orientSquareMatrix(raw, mount);
  return {
    width: size,
    height: size,
    rows: matrixToRows(oriented),
    legend: Object.freeze({
      o: TURRET_PROJECTILE_PALETTE.outline,
      l: TURRET_PROJECTILE_PALETTE.metalLight,
      m: TURRET_PROJECTILE_PALETTE.metalMid,
      s: TURRET_PROJECTILE_PALETTE.metalShadow,
      a: TURRET_PROJECTILE_PALETTE.ancientLight,
      b: TURRET_PROJECTILE_PALETTE.ancientMid,
      d: TURRET_PROJECTILE_PALETTE.ancientShadow,
      r: TURRET_PROJECTILE_PALETTE.rivetHighlight,
      c: TURRET_PROJECTILE_PALETTE.lensIdleOuter,
    }),
  };
}

export function buildDestroyedTurretPixelGrid(
  mount: TurretMountOrientation = 'floor',
): TurretProjectilePixelGrid {
  const size = TURRET_BASE_SPRITE_SIZE;
  const raw = createCharMatrix(size, size, '.');

  if (mount === 'hover') {
    fillRectCells(raw, 7, 11, 10, 4, 's');
    fillRectCells(raw, 8, 11, 4, 2, 'm');
    setCell(raw, 13, 10, 'd');
    setCell(raw, 6, 14, 'k');
    setCell(raw, 16, 13, 'k');
    addOnePixelOutline(raw, 'o');
  } else {
    fillRectCells(raw, 3, 18, 18, 4, 'd');
    fillRectCells(raw, 4, 18, 8, 1, 'b');
    fillRectCells(raw, 12, 19, 3, 1, 'k');
    fillRectCells(raw, 6, 15, 11, 3, 's');
    fillRectCells(raw, 7, 15, 4, 1, 'm');
    setCell(raw, 8, 14, 'm');
    setCell(raw, 14, 14, 'k');
    setCell(raw, 5, 17, 'r');
    setCell(raw, 18, 17, 'k');
    addOnePixelOutline(raw, 'o');
  }

  const oriented = orientSquareMatrix(raw, mount);
  return {
    width: size,
    height: size,
    rows: matrixToRows(oriented),
    legend: Object.freeze({
      o: TURRET_PROJECTILE_PALETTE.outline,
      m: TURRET_PROJECTILE_PALETTE.metalMid,
      s: TURRET_PROJECTILE_PALETTE.metalShadow,
      b: TURRET_PROJECTILE_PALETTE.ancientMid,
      d: TURRET_PROJECTILE_PALETTE.ancientShadow,
      r: TURRET_PROJECTILE_PALETTE.rivetHighlight,
      k: TURRET_PROJECTILE_PALETTE.smokeDark,
    }),
  };
}

export function buildTurretHeadPixelGrid(
  opticalPhase: OpticalFlashPhase = 'none',
  hitFlash = false,
  disabled = false,
): TurretProjectilePixelGrid {
  const size = TURRET_HEAD_SPRITE_SIZE;
  const raw = createCharMatrix(size, size, '.');
  const cx = 9.5;
  const cy = 9.5;

  for (let y = 1; y < size - 1; y += 1) {
    for (let x = 1; x < size - 1; x += 1) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > 7.2) {
        continue;
      }
      const bayer = (x + y) % 2 === 0;
      if (dx + dy < -2.4 || (dx + dy < -1.0 && bayer)) {
        raw[y][x] = 'l';
      } else if (dx + dy > 2.8 || (dx + dy > 1.4 && !bayer)) {
        raw[y][x] = 's';
      } else {
        raw[y][x] = 'm';
      }
    }
  }

  fillRectCells(raw, 13, 7, 5, 6, 's');
  fillRectCells(raw, 13, 7, 5, 2, 'l');
  fillRectCells(raw, 13, 9, 4, 2, 'm');
  setCell(raw, 17, 9, 'r');
  setCell(raw, 17, 10, 'r');

  fillRectCells(raw, 7, 7, 5, 5, 'e');
  fillRectCells(raw, 8, 8, 3, 3, 'c');
  setCell(raw, 7, 7, 'm');
  setCell(raw, 11, 7, 'm');
  setCell(raw, 7, 11, 's');
  setCell(raw, 11, 11, 's');

  addOnePixelOutline(raw, 'o');

  let metalLight: string = TURRET_PROJECTILE_PALETTE.metalLight;
  let metalMid: string = TURRET_PROJECTILE_PALETTE.metalMid;
  let metalShadow: string = TURRET_PROJECTILE_PALETTE.metalShadow;
  let lensOuter: string = TURRET_PROJECTILE_PALETTE.lensIdleOuter;
  let lensCore: string = TURRET_PROJECTILE_PALETTE.lensIdleCore;

  if (disabled) {
    lensOuter = '#2E374B';
    lensCore = TURRET_PROJECTILE_PALETTE.lensDisabledCore;
  } else if (opticalPhase === 'amber') {
    lensOuter = '#FF9F1C';
    lensCore = '#FFD166';
  } else if (opticalPhase === 'red') {
    lensOuter = '#E63946';
    lensCore = '#FFF3B0';
  }

  if (hitFlash) {
    metalLight = TURRET_PROJECTILE_PALETTE.boltReflectedCore;
    metalMid = TURRET_PROJECTILE_PALETTE.telegraphCore;
    metalShadow = TURRET_PROJECTILE_PALETTE.ancientMid;
  }

  return {
    width: size,
    height: size,
    rows: matrixToRows(raw),
    legend: Object.freeze({
      o: TURRET_PROJECTILE_PALETTE.outline,
      l: metalLight,
      m: metalMid,
      s: metalShadow,
      r: TURRET_PROJECTILE_PALETTE.rivetHighlight,
      e: lensOuter,
      c: lensCore,
    }),
  };
}

export function buildTurretBoltPixelGrid(
  reflected = false,
): TurretProjectilePixelGrid {
  const size = reflected
    ? TURRET_BOLT_REFLECTED_SPRITE_SIZE
    : TURRET_BOLT_NORMAL_SPRITE_SIZE;
  const raw = createCharMatrix(size, size, '.');
  const center = (size - 1) * 0.5;
  const maxRadius = reflected ? 5.2 : 3.4;
  const midRadius = reflected ? 3.6 : 2.2;
  const coreRadius = reflected ? 1.9 : 1.2;

  for (let y = 1; y < size - 1; y += 1) {
    for (let x = 1; x < size - 1; x += 1) {
      const dist = Math.hypot(x - center, y - center);
      if (dist <= coreRadius) {
        raw[y][x] = 'c';
      } else if (dist <= midRadius) {
        raw[y][x] = 'm';
      } else if (dist <= maxRadius) {
        raw[y][x] = 'e';
      }
    }
  }

  if (reflected) {
    const midIdx = Math.floor(size * 0.5);
    setCell(raw, midIdx, 1, 'm');
    setCell(raw, midIdx - 1, 1, 'm');
    setCell(raw, midIdx, size - 2, 'm');
    setCell(raw, midIdx - 1, size - 2, 'm');
    setCell(raw, 1, midIdx, 'm');
    setCell(raw, 1, midIdx - 1, 'm');
    setCell(raw, size - 2, midIdx, 'm');
    setCell(raw, size - 2, midIdx - 1, 'm');
  }

  addOnePixelOutline(raw, 'o');

  return {
    width: size,
    height: size,
    rows: matrixToRows(raw),
    legend: Object.freeze({
      o: TURRET_PROJECTILE_PALETTE.outline,
      e: reflected
        ? TURRET_PROJECTILE_PALETTE.boltReflectedOuter
        : TURRET_PROJECTILE_PALETTE.boltNormalOuter,
      m: reflected
        ? TURRET_PROJECTILE_PALETTE.boltReflectedMid
        : TURRET_PROJECTILE_PALETTE.boltNormalMid,
      c: reflected
        ? TURRET_PROJECTILE_PALETTE.boltReflectedCore
        : TURRET_PROJECTILE_PALETTE.boltNormalCore,
    }),
  };
}

function bakeGridToCanvas(grid: TurretProjectilePixelGrid): HTMLCanvasElement | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = grid.width;
  canvas.height = grid.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }
  ctx.imageSmoothingEnabled = false;
  for (let y = 0; y < grid.height; y += 1) {
    const row = grid.rows[y];
    if (!row) {
      continue;
    }
    for (let x = 0; x < grid.width; x += 1) {
      const key = row[x];
      if (!key || key === '.') {
        continue;
      }
      const color = grid.legend[key];
      if (!color) {
        continue;
      }
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return canvas;
}

function resolveCameraViewBounds(
  camera: Camera | CameraSnapshot | null | undefined,
): ViewBounds | null {
  if (!camera) {
    return null;
  }
  const snap: CameraSnapshot =
    typeof (camera as Camera).getSnapshot === 'function'
      ? (camera as Camera).getSnapshot()
      : (camera as CameraSnapshot);
  const x = readFinite(snap.x, 0);
  const y = readFinite(snap.y, 0);
  const width = readFinite(snap.viewWidth, 640);
  const height = readFinite(snap.viewHeight, 360);
  const margin = 48;
  return {
    minX: x - margin,
    minY: y - margin,
    maxX: x + width + margin,
    maxY: y + height + margin,
  };
}

function isPointInsideBounds(
  x: number,
  y: number,
  bounds: ViewBounds | null,
): boolean {
  if (!bounds) {
    return true;
  }
  return (
    x >= bounds.minX &&
    x <= bounds.maxX &&
    y >= bounds.minY &&
    y <= bounds.maxY
  );
}

function normalizeTurretSnapshot(
  turret: SecurityTurret | SecurityTurretSnapshot,
): SecurityTurretSnapshot {
  if (turret instanceof SecurityTurret) {
    return turret.getSnapshot();
  }
  return turret;
}

function extractTurrets(
  context: TurretProjectileRenderContext,
): SecurityTurretSnapshot[] {
  const result: SecurityTurretSnapshot[] = [];
  const seenIds = new Set<string>();

  if (context.turretManager) {
    const managed = context.turretManager.getTurrets();
    for (let i = 0; i < managed.length; i += 1) {
      const snap = managed[i].getSnapshot();
      if (!seenIds.has(snap.id)) {
        seenIds.add(snap.id);
        result.push(snap);
      }
    }
  }

  if (context.turrets) {
    for (let i = 0; i < context.turrets.length; i += 1) {
      const snap = normalizeTurretSnapshot(context.turrets[i]);
      if (!seenIds.has(snap.id)) {
        seenIds.add(snap.id);
        result.push(snap);
      }
    }
  }

  return result;
}

function toExtractedProjectile(raw: unknown): ExtractedProjectile | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const rec = raw as Record<string, unknown>;
  if (rec.active === false) {
    return null;
  }
  const x = readFinite(rec.x, Number.NaN);
  const y = readFinite(rec.y, Number.NaN);
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return null;
  }
  const reflected = readBoolean(rec.reflected, false);
  return {
    x,
    y,
    vx: readFinite(rec.vx, 0),
    vy: readFinite(rec.vy, 0),
    radius: Math.max(1, readFinite(rec.radius, 3)),
    reflected,
    reflectedCount: Math.max(0, Math.floor(readFinite(rec.reflectedCount, reflected ? 1 : 0))),
  };
}

function toExtractedImpact(raw: unknown): ExtractedImpactBurst | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const rec = raw as Record<string, unknown>;
  const x = readFinite(rec.x, Number.NaN);
  const y = readFinite(rec.y, Number.NaN);
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return null;
  }
  const ageSec = Math.max(0, readFinite(rec.ageSec, 0));
  const durationSec = Math.max(
    0.05,
    readFinite(
      rec.durationSec ?? rec.lifetimeSec ?? rec.maxLifetimeSec ?? rec.ttlSec ?? rec.maxAgeSec,
      0.24,
    ),
  );
  return {
    x,
    y,
    ageSec,
    durationSec,
    radius: Math.max(4, readFinite(rec.radius ?? rec.maxRadius, 12)),
    reflected: readBoolean(rec.reflected ?? rec.isReflected, false),
    shieldBlocked: readBoolean(
      rec.shieldBlocked ?? rec.blockedByShield ?? rec.reflectedByShield,
      false,
    ),
  };
}

function extractProjectilesAndImpacts(
  context: TurretProjectileRenderContext,
): {
  projectiles: ExtractedProjectile[];
  impacts: ExtractedImpactBurst[];
} {
  const projectiles: ExtractedProjectile[] = [];
  const impacts: ExtractedImpactBurst[] = [];

  const pushRawList = (list: unknown, target: 'proj' | 'impact'): void => {
    if (!Array.isArray(list)) {
      return;
    }
    for (let i = 0; i < list.length; i += 1) {
      if (target === 'proj') {
        const parsed = toExtractedProjectile(list[i]);
        if (parsed) {
          projectiles.push(parsed);
        }
      } else {
        const parsed = toExtractedImpact(list[i]);
        if (parsed) {
          impacts.push(parsed);
        }
      }
    }
  };

  if (context.projectilePool) {
    const poolObj = context.projectilePool as unknown as Record<string, unknown>;
    const snap =
      typeof poolObj.getSnapshot === 'function'
        ? ((poolObj.getSnapshot as () => unknown)() as Record<string, unknown> | null)
        : poolObj;

    if (snap && typeof snap === 'object') {
      pushRawList(
        snap.projectiles ?? snap.activeProjectiles ?? snap.bolts ?? snap.items,
        'proj',
      );
      pushRawList(snap.impactBursts ?? snap.impacts ?? snap.bursts, 'impact');
    } else if (typeof poolObj.getActiveProjectiles === 'function') {
      pushRawList((poolObj.getActiveProjectiles as () => unknown)(), 'proj');
    } else if (typeof poolObj.getProjectiles === 'function') {
      pushRawList((poolObj.getProjectiles as () => unknown)(), 'proj');
    }

    if (impacts.length === 0) {
      if (typeof poolObj.getImpactBursts === 'function') {
        pushRawList((poolObj.getImpactBursts as () => unknown)(), 'impact');
      } else if (typeof poolObj.getImpacts === 'function') {
        pushRawList((poolObj.getImpacts as () => unknown)(), 'impact');
      }
    }
  }

  if (context.projectiles) {
    pushRawList(context.projectiles, 'proj');
  }
  if (context.impacts) {
    pushRawList(context.impacts, 'impact');
  }
  if (context.impactBursts) {
    pushRawList(context.impactBursts, 'impact');
  }

  return { projectiles, impacts };
}

export class TurretProjectileRenderer {
  private readonly eventBus: EventBus | null;
  private readonly spriteCache = new Map<string, HTMLCanvasElement>();
  private elapsedSec = 0;

  constructor(options: TurretProjectileRenderOptions = {}) {
    this.eventBus =
      options.eventBus === undefined ? engineEventBus : options.eventBus;
    if (options.warmCache ?? true) {
      this.warmDefaultSprites();
    }
  }

  public getEventBus(): EventBus | null {
    return this.eventBus;
  }

  public getSpriteCount(): number {
    return this.spriteCache.size;
  }

  public warmDefaultSprites(): void {
    const mounts: readonly TurretMountOrientation[] = [
      'floor',
      'ceiling',
      'wall_left',
      'wall_right',
      'hover',
    ];
    for (let i = 0; i < mounts.length; i += 1) {
      const mount = mounts[i];
      this.getOrBakeSprite(`base:${mount}`, () => buildTurretBasePixelGrid(mount));
      this.getOrBakeSprite(`destroyed:${mount}`, () =>
        buildDestroyedTurretPixelGrid(mount),
      );
    }

    const phases: readonly OpticalFlashPhase[] = ['none', 'amber', 'red'];
    for (let i = 0; i < phases.length; i += 1) {
      const phase = phases[i];
      this.getOrBakeSprite(`head:${phase}:normal`, () =>
        buildTurretHeadPixelGrid(phase, false, false),
      );
    }
    this.getOrBakeSprite('head:disabled', () =>
      buildTurretHeadPixelGrid('none', false, true),
    );
    this.getOrBakeSprite('head:hit', () =>
      buildTurretHeadPixelGrid('none', true, false),
    );

    this.getOrBakeSprite('bolt:normal', () => buildTurretBoltPixelGrid(false));
    this.getOrBakeSprite('bolt:reflected', () => buildTurretBoltPixelGrid(true));
  }

  public update(dt: number): void {
    if (typeof dt === 'number' && Number.isFinite(dt) && dt > 0) {
      this.elapsedSec += dt;
    }
  }

  public render(
    ctx: CanvasRenderingContext2D,
    context: TurretProjectileRenderContext,
  ): void {
    const viewBounds = resolveCameraViewBounds(context.camera);
    const animTimeSec = readFinite(
      context.elapsedSec ?? context.timeSec,
      this.elapsedSec,
    );
    const turrets = extractTurrets(context);
    const { projectiles, impacts } = extractProjectilesAndImpacts(context);

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    for (let i = 0; i < turrets.length; i += 1) {
      const turret = turrets[i];
      if (!isPointInsideBounds(turret.x, turret.y, viewBounds)) {
        continue;
      }
      this.renderTurret(ctx, turret, animTimeSec);
    }

    for (let i = 0; i < projectiles.length; i += 1) {
      const proj = projectiles[i];
      if (!isPointInsideBounds(proj.x, proj.y, viewBounds)) {
        continue;
      }
      this.renderProjectile(ctx, proj, animTimeSec);
    }

    for (let i = 0; i < impacts.length; i += 1) {
      const burst = impacts[i];
      if (!isPointInsideBounds(burst.x, burst.y, viewBounds)) {
        continue;
      }
      this.renderImpactBurst(ctx, burst);
    }

    ctx.restore();
  }

  public destroy(): void {
    this.spriteCache.clear();
  }

  private getOrBakeSprite(
    key: string,
    builder: () => TurretProjectilePixelGrid,
  ): HTMLCanvasElement | null {
    const existing = this.spriteCache.get(key);
    if (existing) {
      return existing;
    }
    const baked = bakeGridToCanvas(builder());
    if (baked) {
      this.spriteCache.set(key, baked);
    }
    return baked;
  }

  private renderTurret(
    ctx: CanvasRenderingContext2D,
    turret: SecurityTurretSnapshot,
    animTimeSec: number,
  ): void {
    const drawX = Math.round(turret.x);
    const drawY = Math.round(turret.y);

    if (turret.destroyed) {
      const destroyedSprite = this.getOrBakeSprite(
        `destroyed:${turret.mount}`,
        () => buildDestroyedTurretPixelGrid(turret.mount),
      );
      if (destroyedSprite) {
        ctx.drawImage(
          destroyedSprite,
          drawX - Math.floor(TURRET_BASE_SPRITE_SIZE * 0.5),
          drawY - Math.floor(TURRET_BASE_SPRITE_SIZE * 0.5),
        );
      }
      return;
    }

    if (turret.state === 'Telegraph') {
      this.renderTelegraphSightline(ctx, turret, animTimeSec);
    }

    const baseSprite = this.getOrBakeSprite(`base:${turret.mount}`, () =>
      buildTurretBasePixelGrid(turret.mount),
    );
    if (baseSprite) {
      ctx.drawImage(
        baseSprite,
        drawX - Math.floor(TURRET_BASE_SPRITE_SIZE * 0.5),
        drawY - Math.floor(TURRET_BASE_SPRITE_SIZE * 0.5),
      );
    }

    const headKey = this.resolveHeadSpriteKey(turret);
    const headSprite = this.getOrBakeSprite(headKey, () => {
      if (headKey === 'head:hit') {
        return buildTurretHeadPixelGrid('none', true, false);
      }
      if (headKey === 'head:disabled') {
        return buildTurretHeadPixelGrid('none', false, true);
      }
      return buildTurretHeadPixelGrid(turret.opticalFlashPhase, false, false);
    });

    if (headSprite) {
      ctx.save();
      ctx.translate(drawX, drawY);
      ctx.rotate(turret.aimAngleRad);
      ctx.drawImage(
        headSprite,
        -Math.floor(TURRET_HEAD_SPRITE_SIZE * 0.5),
        -Math.floor(TURRET_HEAD_SPRITE_SIZE * 0.5),
      );
      ctx.restore();
    }

    if (turret.state === 'Stun' || turret.stunRemainingSec > 0) {
      this.renderStunIndicators(ctx, drawX, drawY, animTimeSec);
    }

    if (turret.hp < turret.maxHp && turret.maxHp > 0) {
      this.renderTurretHpBar(ctx, drawX, drawY, turret.hp, turret.maxHp);
    }
  }

  private resolveHeadSpriteKey(turret: SecurityTurretSnapshot): string {
    if (turret.hitFlashRemainingSec > 0) {
      return 'head:hit';
    }
    if (turret.state === 'Stun' || turret.stunRemainingSec > 0) {
      return 'head:disabled';
    }
    if (turret.state === 'Firing') {
      return 'head:red:normal';
    }
    return `head:${turret.opticalFlashPhase}:normal`;
  }

  private renderTelegraphSightline(
    ctx: CanvasRenderingContext2D,
    turret: SecurityTurretSnapshot,
    animTimeSec: number,
  ): void {
    const progress = clampValue(turret.telegraphProgress, 0, 1);
    const isRedPhase = turret.opticalFlashPhase === 'red';
    const lineColor = isRedPhase
      ? TURRET_PROJECTILE_PALETTE.telegraphLineRed
      : TURRET_PROJECTILE_PALETTE.telegraphLineAmber;
    const muzzleX = turret.x + turret.aimDirX * 12;
    const muzzleY = turret.y + turret.aimDirY * 12;
    const targetDist = Math.hypot(
      turret.aimTargetX - turret.x,
      turret.aimTargetY - turret.y,
    );
    const rayLength = clampValue(targetDist, 48, TURRET_VISION_RADIUS_HIGH);
    const endX = Math.round(turret.x + turret.aimDirX * rayLength);
    const endY = Math.round(turret.y + turret.aimDirY * rayLength);

    ctx.save();
    ctx.globalAlpha = turret.aimLocked ? 0.85 : 0.45 + progress * 0.35;
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = turret.aimLocked ? 2 : 1;
    ctx.setLineDash(turret.aimLocked ? [] : [4, 3]);
    ctx.beginPath();
    ctx.moveTo(Math.round(muzzleX), Math.round(muzzleY));
    ctx.lineTo(endX, endY);
    ctx.stroke();
    ctx.setLineDash([]);

    const reticleRadius = Math.max(4, Math.round(14 - progress * 8));
    const pulse = Math.sin(animTimeSec * 24) > 0;
    ctx.strokeStyle = pulse
      ? TURRET_PROJECTILE_PALETTE.telegraphCore
      : lineColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(endX, endY, reticleRadius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = TURRET_PROJECTILE_PALETTE.telegraphCore;
    ctx.fillRect(endX - 1, endY - 1, 2, 2);
    ctx.restore();
  }

  private renderStunIndicators(
    ctx: CanvasRenderingContext2D,
    drawX: number,
    drawY: number,
    animTimeSec: number,
  ): void {
    ctx.save();
    for (let s = 0; s < 3; s += 1) {
      const angle = animTimeSec * 6.5 + (s * Math.PI * 2) / 3;
      const sx = Math.round(drawX + Math.cos(angle) * 9);
      const sy = Math.round(drawY - 13 + Math.sin(angle) * 3);
      ctx.fillStyle = TURRET_PROJECTILE_PALETTE.outline;
      ctx.fillRect(sx - 1, sy - 1, 4, 4);
      ctx.fillStyle = TURRET_PROJECTILE_PALETTE.stunStar;
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.restore();
  }

  private renderTurretHpBar(
    ctx: CanvasRenderingContext2D,
    drawX: number,
    drawY: number,
    hp: number,
    maxHp: number,
  ): void {
    const barWidth = 18;
    const left = drawX - Math.floor(barWidth * 0.5);
    const top = drawY - 17;
    const ratio = clampValue(hp / maxHp, 0, 1);
    const fillWidth = Math.max(1, Math.round((barWidth - 2) * ratio));
    ctx.fillStyle = TURRET_PROJECTILE_PALETTE.hpBarBg;
    ctx.fillRect(left, top, barWidth, 4);
    ctx.fillStyle = TURRET_PROJECTILE_PALETTE.hpBarFill;
    ctx.fillRect(left + 1, top + 1, fillWidth, 2);
    ctx.fillStyle = TURRET_PROJECTILE_PALETTE.hpBarHighlight;
    ctx.fillRect(left + 1, top + 1, fillWidth, 1);
  }

  private renderProjectile(
    ctx: CanvasRenderingContext2D,
    proj: ExtractedProjectile,
    animTimeSec: number,
  ): void {
    const drawX = Math.round(proj.x);
    const drawY = Math.round(proj.y);
    const speed = Math.hypot(proj.vx, proj.vy);

    if (speed > 8) {
      const nx = proj.vx / speed;
      const ny = proj.vy / speed;
      const trailColor = proj.reflected
        ? TURRET_PROJECTILE_PALETTE.boltReflectedMid
        : TURRET_PROJECTILE_PALETTE.boltNormalMid;
      for (let t = 1; t <= 2; t += 1) {
        const tx = Math.round(proj.x - nx * t * 5);
        const ty = Math.round(proj.y - ny * t * 5);
        ctx.fillStyle = TURRET_PROJECTILE_PALETTE.outline;
        ctx.fillRect(tx - 2, ty - 2, 4, 4);
        ctx.fillStyle = trailColor;
        ctx.fillRect(tx - 1, ty - 1, 2, 2);
      }
    }

    const spriteSize = proj.reflected
      ? TURRET_BOLT_REFLECTED_SPRITE_SIZE
      : TURRET_BOLT_NORMAL_SPRITE_SIZE;
    const sprite = this.getOrBakeSprite(
      proj.reflected ? 'bolt:reflected' : 'bolt:normal',
      () => buildTurretBoltPixelGrid(proj.reflected),
    );

    if (proj.reflected) {
      const pulseRadius = Math.round(proj.radius + 4 + Math.sin(animTimeSec * 18));
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = TURRET_PROJECTILE_PALETTE.boltReflectedMid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(drawX, drawY - pulseRadius);
      ctx.lineTo(drawX + pulseRadius, drawY);
      ctx.lineTo(drawX, drawY + pulseRadius);
      ctx.lineTo(drawX - pulseRadius, drawY);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    if (sprite) {
      ctx.drawImage(
        sprite,
        drawX - Math.floor(spriteSize * 0.5),
        drawY - Math.floor(spriteSize * 0.5),
      );
    }
  }

  private renderImpactBurst(
    ctx: CanvasRenderingContext2D,
    burst: ExtractedImpactBurst,
  ): void {
    const progress = clampValue(burst.ageSec / burst.durationSec, 0, 1);
    if (progress >= 1) {
      return;
    }
    const drawX = Math.round(burst.x);
    const drawY = Math.round(burst.y);
    const radius = Math.max(2, Math.round(burst.radius * (0.35 + progress * 0.75)));
    const useReflectPalette = burst.reflected || burst.shieldBlocked;
    const outerColor = useReflectPalette
      ? TURRET_PROJECTILE_PALETTE.boltReflectedOuter
      : TURRET_PROJECTILE_PALETTE.boltNormalMid;
    const coreColor = useReflectPalette
      ? TURRET_PROJECTILE_PALETTE.boltReflectedCore
      : TURRET_PROJECTILE_PALETTE.boltNormalCore;

    ctx.save();
    ctx.globalAlpha = clampValue(1 - progress, 0.15, 0.9);
    for (let k = 0; k < 6; k += 1) {
      const angle = (k * Math.PI) / 3 + progress * 0.8;
      const px = Math.round(drawX + Math.cos(angle) * radius);
      const py = Math.round(drawY + Math.sin(angle) * radius);
      ctx.fillStyle = TURRET_PROJECTILE_PALETTE.outline;
      ctx.fillRect(px - 2, py - 2, 4, 4);
      ctx.fillStyle = k % 2 === 0 ? coreColor : outerColor;
      ctx.fillRect(px - 1, py - 1, 2, 2);
    }
    ctx.restore();
  }
}

export function createTurretProjectileRenderer(
  options?: TurretProjectileRenderOptions,
): TurretProjectileRenderer {
  return new TurretProjectileRenderer(options);
}
