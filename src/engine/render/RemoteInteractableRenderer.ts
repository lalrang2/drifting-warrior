import type { Camera, CameraSnapshot } from '../core/Camera';
import { engineEventBus } from '../core/EventBus';
import type { EventBus, UnsubscribeFn } from '../core/EventBus';
import { FIXED_TIMESTEP_SEC, MAX_FRAME_DELTA_SEC } from '../core/GameLoop';
import type { InputManager } from '../core/InputManager';
import { normalizeVector2D } from '../core/InputVector';
import type { HeroEntity } from '../entities/HeroEntity';
import { HAT_MAX_RANGE, HAT_MOUNT_OFFSET_Y } from '../mechanics/HatPossession';
import type { HatSnapshot } from '../mechanics/HatPossession';
import {
  MAX_REMOTE_CHIME_RIPPLES,
  REMOTE_CHIME_RIPPLE_DURATION_SEC,
  REMOTE_CHIME_RIPPLE_MAX_RADIUS,
  REMOTE_INTERACTABLE_PULSE_SEC,
  REMOTE_WARD_FLASH_SEC,
} from '../mechanics/RemoteInteractables';
import type {
  RemoteChimeRipple,
  RemoteInteractableKind,
  RemoteInteractableSnapshot,
} from '../mechanics/RemoteInteractables';
import type { CollisionRect } from '../physics/CollisionSolver';
import { HERO_PALETTE } from './HeroSpriteRenderer';
import { snapPixelCoord } from './PixelCanvas';

export const REMOTE_BELL_SPRITE_SIZE = 20;
export const REMOTE_LEVER_SPRITE_SIZE = 18;
export const REMOTE_SWITCH_SPRITE_SIZE = 18;
export const REMOTE_WARD_BARRIER_TILE_SIZE = 16;
export const REMOTE_RANGE_RING_RADIUS = HAT_MAX_RANGE;
export const REMOTE_RANGE_DOT_COUNT = 48;
export const REMOTE_WARD_HEX_MAX_RADIUS = 24;
export const MAX_REMOTE_VISUAL_HEX_FLASHES = 8;

export type RemoteBellPose = 'idle' | 'ringLeft' | 'ringRight';
export type RemoteSwitchVisualState =
  | 'idle'
  | 'active'
  | 'protected'
  | 'protectedFlash';
export type RemoteRangeIndicatorMode = 'always' | 'aimOrActive' | 'off';
export type RemoteSpritePixelGrid = Array<Array<string | null>>;

export const REMOTE_INTERACTABLE_PALETTE = {
  outline: HERO_PALETTE.outline,
  stoneLight: '#D8C7A8',
  stoneMid: '#9E8C6C',
  stoneShadow: '#5E503F',
  metalLight: '#A8B2D1',
  metalMid: '#4F5D75',
  metalShadow: '#343E54',
  goldLight: '#FFF3B0',
  goldMid: '#FFD166',
  goldShadow: '#C98A2C',
  tealLight: '#90E0EF',
  tealMid: '#5CA4A9',
  tealShadow: '#2D5D7B',
  wardLight: '#F2CC8F',
  wardMid: '#E07A5F',
  wardShadow: '#9E3B33',
  creamLight: '#F6E7CB',
} as const;

export interface RemoteHexFlash {
  active: boolean;
  x: number;
  y: number;
  ageSec: number;
  maxAgeSec: number;
  maxRadius: number;
}

export interface RemoteInteractableRendererOptions {
  eventBus?: EventBus | null;
  rangeIndicatorMode?: RemoteRangeIndicatorMode;
}

export interface RemoteInteractableRenderContext {
  interactables: readonly RemoteInteractableSnapshot[];
  hero: Pick<HeroEntity, 'x' | 'y'>;
  hat: HatSnapshot;
  ripples?: readonly RemoteChimeRipple[];
  inputManager?: InputManager | null;
  camera?: Camera | CameraSnapshot | null;
  paused?: boolean;
  elapsedSec?: number;
  showRangeIndicator?: boolean;
}

export interface RemoteInteractableRendererSnapshot {
  cachedSpriteCount: number;
  activeChimeRippleCount: number;
  activeHexFlashCount: number;
  totalChimesTriggered: number;
  totalWardFlashesTriggered: number;
  rangeIndicatorRadius: number;
  lastInteractablesRendered: number;
}

const BELL_BASE_PATTERN: readonly string[] = [
  '....OOOOOOOOOOOO....',
  '...OSSSSSSSSSSSSO...',
  '...OMMMMMMMMMMMMO...',
  '...ODDDDDDDDDDDDO...',
  '....OOOOO12OOOOO....',
  '......OO1122OO......',
  '.....O11122233O.....',
  '....O1122222233O....',
  '....O1122222233O....',
  '...O11AABBBBCC33O...',
  '...O112222222233O...',
  '...O112222222233O...',
  '..O11122222222333O..',
  '.O1122222222222333O.',
  '.O2222333333333333O.',
  '.OOOOOOOOOOOOOOOOOO.',
  '....................',
  '....................',
  '....................',
  '....................',
];

const SWITCH_BASE_PATTERN: readonly string[] = [
  '....OOOOOOOOOO....',
  '..OOSSSSSSSSSSOO..',
  '.OS12SMMMMMMMS12O.',
  '.OS23SSSSSSSSM23O.',
  'OSSSSSSSSMMMMMMSSO',
  'OSMMOOOCCCCOOOMMDO',
  'OSMOAAABBBBCCCOMDO',
  'OSMOAABBBBBBCCOMDO',
  'OSMOAABBBBBBCCOMDO',
  'OSMOABBBBBCCCCOMDO',
  'OSMOABBBBCCCCCOMDO',
  'OSMOBBBBCCCCCCOMDO',
  'OSMMOOCCCCCCCOOMDO',
  'OSMMMMDDDDDDDDDDDO',
  '.OD12DDDDDDDDD12O.',
  '.OD23DDDDDDDDD23O.',
  '..OODDDDDDDDDDOO..',
  '....OOOOOOOOOO....',
];

const LEVER_BASE_PATTERN: readonly string[] = [
  '..................',
  '..................',
  '..................',
  '..................',
  '..................',
  '..................',
  '..................',
  '..................',
  '..................',
  '..................',
  '.....OOOOOOOO.....',
  '....OSSSSSSSSO....',
  '...OSSMMMMMMSSO...',
  '..OSSSLLLLLLDDDO..',
  '.OSSSSLIQQIKDDDDO.',
  '.OMMMMKKKKKKDDDDO.',
  '.ODDDDDDDDDDDDDDO.',
  '.OOOOOOOOOOOOOOOO.',
];

const WARD_BARRIER_TILE_PATTERN: readonly string[] = [
  'O1OO22333322OO3O',
  'O1O22OOOOOO22O3O',
  'O1O2O112233O2O3O',
  'O2OO12233332OO3O',
  'O2O123OOOO332O3O',
  'O2O12O1122O32O3O',
  'O2OO2O1223O2OO3O',
  'O3O22O2233O22O3O',
  'O1OO22333322OO3O',
  'O1O22OOOOOO22O3O',
  'O1O2O112233O2O3O',
  'O2OO12233332OO3O',
  'O2O123OOOO332O3O',
  'O2O12O1122O32O3O',
  'O2OO2O1223O2OO3O',
  'O3O22O2233O22O3O',
];

function sanitizeFinite(value: number | undefined, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clampValue(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return value < min ? min : value > max ? max : value;
}

function createEmptyGrid(width: number, height: number): RemoteSpritePixelGrid {
  return Array.from({ length: height }, () => Array<string | null>(width).fill(null));
}

function setGridPixel(
  grid: RemoteSpritePixelGrid,
  x: number,
  y: number,
  color: string,
): void {
  if (y >= 0 && y < grid.length && x >= 0 && x < grid[y].length) {
    grid[y][x] = color;
  }
}

function createEmptyRipple(): RemoteChimeRipple {
  return {
    active: false,
    kind: 'chime',
    sourceKind: 'bell',
    x: 0,
    y: 0,
    ageSec: 0,
    maxAgeSec: REMOTE_CHIME_RIPPLE_DURATION_SEC,
    maxRadius: REMOTE_CHIME_RIPPLE_MAX_RADIUS,
  };
}

function createEmptyHexFlash(): RemoteHexFlash {
  return {
    active: false,
    x: 0,
    y: 0,
    ageSec: 0,
    maxAgeSec: REMOTE_WARD_FLASH_SEC,
    maxRadius: REMOTE_WARD_HEX_MAX_RADIUS,
  };
}

function drawSteppedPixelSegment(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thickness: number,
  color: string,
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
  const offset = thickness > 1 ? -Math.floor(thickness / 2) : 0;
  ctx.fillStyle = color;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const px = snapPixelCoord(x0 + dx * t) + offset;
    const py = snapPixelCoord(y0 + dy * t) + offset;
    ctx.fillRect(px, py, thickness, thickness);
  }
}

export function computeHexagonVertices(
  cx: number,
  cy: number,
  radius: number,
  rotationRad = 0,
): Array<{ x: number; y: number }> {
  const sx = sanitizeFinite(cx, 0);
  const sy = sanitizeFinite(cy, 0);
  const r = Math.max(1, sanitizeFinite(radius, 1));
  const rot = sanitizeFinite(rotationRad, 0);
  const vertices: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = rot + (i * Math.PI) / 3;
    vertices.push({
      x: sx + Math.cos(angle) * r,
      y: sy + Math.sin(angle) * r,
    });
  }
  return vertices;
}

export function isPointWithinHatRange(
  mountX: number,
  mountY: number,
  targetX: number,
  targetY: number,
  targetRadius = 0,
  maxRange = REMOTE_RANGE_RING_RADIUS,
): boolean {
  const dist = Math.hypot(
    sanitizeFinite(targetX, 0) - sanitizeFinite(mountX, 0),
    sanitizeFinite(targetY, 0) - sanitizeFinite(mountY, 0),
  );
  return dist <= Math.max(0, sanitizeFinite(maxRange, REMOTE_RANGE_RING_RADIUS)) + Math.max(0, targetRadius);
}

function resolveBaseTokenColor(token: string): string | null {
  switch (token) {
    case 'O':
      return REMOTE_INTERACTABLE_PALETTE.outline;
    case 'S':
      return REMOTE_INTERACTABLE_PALETTE.stoneLight;
    case 'M':
      return REMOTE_INTERACTABLE_PALETTE.stoneMid;
    case 'D':
      return REMOTE_INTERACTABLE_PALETTE.stoneShadow;
    case 'L':
      return REMOTE_INTERACTABLE_PALETTE.metalLight;
    case 'I':
      return REMOTE_INTERACTABLE_PALETTE.metalMid;
    case 'K':
      return REMOTE_INTERACTABLE_PALETTE.metalShadow;
    case '1':
      return REMOTE_INTERACTABLE_PALETTE.goldLight;
    case '2':
      return REMOTE_INTERACTABLE_PALETTE.goldMid;
    case '3':
      return REMOTE_INTERACTABLE_PALETTE.goldShadow;
    case 'A':
      return REMOTE_INTERACTABLE_PALETTE.tealLight;
    case 'B':
      return REMOTE_INTERACTABLE_PALETTE.tealMid;
    case 'C':
      return REMOTE_INTERACTABLE_PALETTE.tealShadow;
    default:
      return null;
  }
}

export function buildBellPixelGrid(
  pose: RemoteBellPose = 'idle',
  energized = false,
): RemoteSpritePixelGrid {
  const grid = createEmptyGrid(REMOTE_BELL_SPRITE_SIZE, REMOTE_BELL_SPRITE_SIZE);
  for (let y = 0; y < REMOTE_BELL_SPRITE_SIZE; y += 1) {
    const row = BELL_BASE_PATTERN[y];
    for (let x = 0; x < REMOTE_BELL_SPRITE_SIZE; x += 1) {
      const ch = row.charAt(x);
      let color = resolveBaseTokenColor(ch);
      if (energized && (ch === 'B' || ch === 'C')) {
        color =
          ch === 'B'
            ? REMOTE_INTERACTABLE_PALETTE.goldLight
            : REMOTE_INTERACTABLE_PALETTE.tealLight;
      }
      if (color) {
        setGridPixel(grid, x, y, color);
      }
    }
  }

  const clapperX = pose === 'ringLeft' ? 7 : pose === 'ringRight' ? 11 : 9;
  const stemX = pose === 'ringLeft' ? 8 : pose === 'ringRight' ? 10 : 9;
  setGridPixel(grid, stemX, 15, REMOTE_INTERACTABLE_PALETTE.metalMid);
  setGridPixel(grid, stemX + 1, 15, REMOTE_INTERACTABLE_PALETTE.outline);
  for (let cy = 16; cy <= 18; cy += 1) {
    for (let cx = clapperX - 1; cx <= clapperX + 2; cx += 1) {
      const isEdge =
        cy === 16 || cy === 18 || cx === clapperX - 1 || cx === clapperX + 2;
      if (isEdge) {
        if (!(cy === 18 && (cx === clapperX - 1 || cx === clapperX + 2))) {
          setGridPixel(grid, cx, cy, REMOTE_INTERACTABLE_PALETTE.outline);
        }
      } else if (cx === clapperX) {
        setGridPixel(
          grid,
          cx,
          cy,
          energized
            ? REMOTE_INTERACTABLE_PALETTE.goldLight
            : REMOTE_INTERACTABLE_PALETTE.goldMid,
        );
      } else {
        setGridPixel(grid, cx, cy, REMOTE_INTERACTABLE_PALETTE.goldShadow);
      }
    }
  }
  return grid;
}

export function buildLeverPixelGrid(active = false): RemoteSpritePixelGrid {
  const grid = createEmptyGrid(REMOTE_LEVER_SPRITE_SIZE, REMOTE_LEVER_SPRITE_SIZE);
  for (let y = 0; y < REMOTE_LEVER_SPRITE_SIZE; y += 1) {
    const row = LEVER_BASE_PATTERN[y];
    for (let x = 0; x < REMOTE_LEVER_SPRITE_SIZE; x += 1) {
      const ch = row.charAt(x);
      if (ch === 'Q') {
        setGridPixel(
          grid,
          x,
          y,
          active
            ? REMOTE_INTERACTABLE_PALETTE.tealLight
            : REMOTE_INTERACTABLE_PALETTE.wardMid,
        );
      } else {
        const color = resolveBaseTokenColor(ch);
        if (color) {
          setGridPixel(grid, x, y, color);
        }
      }
    }
  }

  const handleX = active ? 13 : 4;
  const handleY = 4;
  const pivotX = 9;
  const pivotY = 11;
  const steps = 8;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const sx = Math.round(pivotX + (handleX - pivotX) * t);
    const sy = Math.round(pivotY + (handleY - pivotY) * t);
    setGridPixel(grid, sx - 1, sy, REMOTE_INTERACTABLE_PALETTE.outline);
    setGridPixel(grid, sx + 1, sy, REMOTE_INTERACTABLE_PALETTE.outline);
    setGridPixel(grid, sx, sy - 1, REMOTE_INTERACTABLE_PALETTE.metalLight);
    setGridPixel(grid, sx, sy, REMOTE_INTERACTABLE_PALETTE.metalMid);
    setGridPixel(grid, sx, sy + 1, REMOTE_INTERACTABLE_PALETTE.metalShadow);
  }

  const orbLight = active
    ? REMOTE_INTERACTABLE_PALETTE.goldLight
    : REMOTE_INTERACTABLE_PALETTE.wardLight;
  const orbMid = active
    ? REMOTE_INTERACTABLE_PALETTE.tealLight
    : REMOTE_INTERACTABLE_PALETTE.wardMid;
  const orbShadow = active
    ? REMOTE_INTERACTABLE_PALETTE.tealShadow
    : REMOTE_INTERACTABLE_PALETTE.wardShadow;

  for (let oy = -2; oy <= 2; oy += 1) {
    for (let ox = -2; ox <= 2; ox += 1) {
      const distSq = ox * ox + oy * oy;
      if (distSq > 5) {
        continue;
      }
      const px = handleX + ox;
      const py = handleY + oy;
      if (distSq >= 4 || Math.abs(ox) === 2 || Math.abs(oy) === 2) {
        setGridPixel(grid, px, py, REMOTE_INTERACTABLE_PALETTE.outline);
      } else if (ox <= 0 && oy <= 0) {
        setGridPixel(grid, px, py, orbLight);
      } else if (ox === 1 && oy === 1) {
        setGridPixel(grid, px, py, orbShadow);
      } else {
        setGridPixel(grid, px, py, orbMid);
      }
    }
  }
  return grid;
}

export function buildSwitchPixelGrid(
  visualState: RemoteSwitchVisualState = 'idle',
): RemoteSpritePixelGrid {
  const grid = createEmptyGrid(REMOTE_SWITCH_SPRITE_SIZE, REMOTE_SWITCH_SPRITE_SIZE);
  for (let y = 0; y < REMOTE_SWITCH_SPRITE_SIZE; y += 1) {
    const row = SWITCH_BASE_PATTERN[y];
    for (let x = 0; x < REMOTE_SWITCH_SPRITE_SIZE; x += 1) {
      const ch = row.charAt(x);
      let color: string | null = null;
      if (ch === 'A' || ch === 'B' || ch === 'C') {
        if (visualState === 'active') {
          color =
            ch === 'A'
              ? REMOTE_INTERACTABLE_PALETTE.goldLight
              : ch === 'B'
                ? REMOTE_INTERACTABLE_PALETTE.goldMid
                : REMOTE_INTERACTABLE_PALETTE.tealMid;
        } else if (visualState === 'protected') {
          color =
            ch === 'A'
              ? REMOTE_INTERACTABLE_PALETTE.wardLight
              : ch === 'B'
                ? REMOTE_INTERACTABLE_PALETTE.wardMid
                : REMOTE_INTERACTABLE_PALETTE.wardShadow;
        } else if (visualState === 'protectedFlash') {
          color =
            ch === 'A'
              ? REMOTE_INTERACTABLE_PALETTE.creamLight
              : ch === 'B'
                ? REMOTE_INTERACTABLE_PALETTE.goldLight
                : REMOTE_INTERACTABLE_PALETTE.wardMid;
        } else {
          color = resolveBaseTokenColor(ch);
        }
      } else {
        color = resolveBaseTokenColor(ch);
      }
      if (color) {
        setGridPixel(grid, x, y, color);
      }
    }
  }

  if (visualState === 'protected' || visualState === 'protectedFlash') {
    const lockBar =
      visualState === 'protectedFlash'
        ? REMOTE_INTERACTABLE_PALETTE.goldMid
        : REMOTE_INTERACTABLE_PALETTE.outline;
    for (let k = 6; k <= 11; k += 1) {
      setGridPixel(grid, k, k, lockBar);
      setGridPixel(grid, 17 - k, k, lockBar);
    }
  }
  return grid;
}

export function buildWardBarrierTileGrid(flash = false): RemoteSpritePixelGrid {
  const grid = createEmptyGrid(
    REMOTE_WARD_BARRIER_TILE_SIZE,
    REMOTE_WARD_BARRIER_TILE_SIZE,
  );
  for (let y = 0; y < REMOTE_WARD_BARRIER_TILE_SIZE; y += 1) {
    const row = WARD_BARRIER_TILE_PATTERN[y];
    for (let x = 0; x < REMOTE_WARD_BARRIER_TILE_SIZE; x += 1) {
      const ch = row.charAt(x);
      let color: string | null = null;
      if (ch === 'O') {
        color = REMOTE_INTERACTABLE_PALETTE.outline;
      } else if (ch === '1') {
        color = flash
          ? REMOTE_INTERACTABLE_PALETTE.creamLight
          : REMOTE_INTERACTABLE_PALETTE.wardLight;
      } else if (ch === '2') {
        color = flash
          ? REMOTE_INTERACTABLE_PALETTE.goldMid
          : REMOTE_INTERACTABLE_PALETTE.wardMid;
      } else if (ch === '3') {
        color = flash
          ? REMOTE_INTERACTABLE_PALETTE.wardMid
          : REMOTE_INTERACTABLE_PALETTE.wardShadow;
      }
      if (color) {
        setGridPixel(grid, x, y, color);
      }
    }
  }
  return grid;
}

export class RemoteInteractableRenderer {
  private readonly eventBus: EventBus | null;
  private readonly rangeIndicatorMode: RemoteRangeIndicatorMode;
  private readonly unsubscribers: UnsubscribeFn[] = [];
  private readonly spriteCache = new Map<string, HTMLCanvasElement>();
  private readonly ripples: RemoteChimeRipple[];
  private readonly hexFlashes: RemoteHexFlash[];
  private totalChimesTriggered = 0;
  private totalWardFlashesTriggered = 0;
  private lastInteractablesRendered = 0;

  constructor(options: RemoteInteractableRendererOptions = {}) {
    this.eventBus =
      options.eventBus === undefined ? engineEventBus : options.eventBus;
    this.rangeIndicatorMode = options.rangeIndicatorMode ?? 'always';
    this.ripples = Array.from({ length: MAX_REMOTE_CHIME_RIPPLES }, () =>
      createEmptyRipple(),
    );
    this.hexFlashes = Array.from({ length: MAX_REMOTE_VISUAL_HEX_FLASHES }, () =>
      createEmptyHexFlash(),
    );
    this.bindEvents();
  }

  public getCachedSpriteCount(): number {
    return this.spriteCache.size;
  }

  public warmDefaultSprites(): number {
    if (typeof document === 'undefined') {
      return 0;
    }
    const bellPoses: readonly RemoteBellPose[] = ['idle', 'ringLeft', 'ringRight'];
    for (const pose of bellPoses) {
      this.getBellCanvas(pose, false);
      this.getBellCanvas(pose, true);
    }
    this.getLeverCanvas(false);
    this.getLeverCanvas(true);
    const switchStates: readonly RemoteSwitchVisualState[] = [
      'idle',
      'active',
      'protected',
      'protectedFlash',
    ];
    for (const state of switchStates) {
      this.getSwitchCanvas(state);
    }
    this.getWardBarrierTileCanvas(false);
    this.getWardBarrierTileCanvas(true);
    return this.spriteCache.size;
  }

  public getBellCanvas(
    pose: RemoteBellPose,
    energized: boolean,
  ): HTMLCanvasElement | null {
    const key = `bell:${pose}:${energized ? 1 : 0}`;
    return this.getOrBuildCanvas(key, () => buildBellPixelGrid(pose, energized));
  }

  public getLeverCanvas(active: boolean): HTMLCanvasElement | null {
    const key = `lever:${active ? 1 : 0}`;
    return this.getOrBuildCanvas(key, () => buildLeverPixelGrid(active));
  }

  public getSwitchCanvas(
    state: RemoteSwitchVisualState,
  ): HTMLCanvasElement | null {
    const key = `switch:${state}`;
    return this.getOrBuildCanvas(key, () => buildSwitchPixelGrid(state));
  }

  public getWardBarrierTileCanvas(flash: boolean): HTMLCanvasElement | null {
    const key = `wardBarrier:${flash ? 1 : 0}`;
    return this.getOrBuildCanvas(key, () => buildWardBarrierTileGrid(flash));
  }

  public triggerChimeRipple(
    x: number,
    y: number,
    sourceKind: RemoteInteractableKind = 'bell',
    maxRadius = REMOTE_CHIME_RIPPLE_MAX_RADIUS,
  ): void {
    const sx = sanitizeFinite(x, 0);
    const sy = sanitizeFinite(y, 0);
    const slot = this.claimRippleSlot();
    slot.active = true;
    slot.kind = 'chime';
    slot.sourceKind = sourceKind;
    slot.x = sx;
    slot.y = sy;
    slot.ageSec = 0;
    slot.maxAgeSec = REMOTE_CHIME_RIPPLE_DURATION_SEC;
    slot.maxRadius = Math.max(12, sanitizeFinite(maxRadius, REMOTE_CHIME_RIPPLE_MAX_RADIUS));
    this.totalChimesTriggered += 1;
  }

  public triggerWardHexFlash(
    x: number,
    y: number,
    maxRadius = REMOTE_WARD_HEX_MAX_RADIUS,
  ): void {
    const sx = sanitizeFinite(x, 0);
    const sy = sanitizeFinite(y, 0);
    const slot = this.claimHexFlashSlot();
    slot.active = true;
    slot.x = sx;
    slot.y = sy;
    slot.ageSec = 0;
    slot.maxAgeSec = REMOTE_WARD_FLASH_SEC;
    slot.maxRadius = Math.max(10, sanitizeFinite(maxRadius, REMOTE_WARD_HEX_MAX_RADIUS));
    this.totalWardFlashesTriggered += 1;
  }

  public update(dt: number = FIXED_TIMESTEP_SEC): void {
    const safeDt =
      typeof dt === 'number' && Number.isFinite(dt) && dt > 0
        ? Math.min(dt, MAX_FRAME_DELTA_SEC)
        : 0;
    if (safeDt <= 0) {
      return;
    }
    for (let i = 0; i < this.ripples.length; i += 1) {
      const ripple = this.ripples[i];
      if (!ripple.active) {
        continue;
      }
      ripple.ageSec += safeDt;
      if (ripple.ageSec >= ripple.maxAgeSec) {
        ripple.active = false;
      }
    }
    for (let i = 0; i < this.hexFlashes.length; i += 1) {
      const hex = this.hexFlashes[i];
      if (!hex.active) {
        continue;
      }
      hex.ageSec += safeDt;
      if (hex.ageSec >= hex.maxAgeSec) {
        hex.active = false;
      }
    }
  }

  public render(
    ctx: CanvasRenderingContext2D,
    context: RemoteInteractableRenderContext,
  ): void {
    ctx.save();
    ctx.imageSmoothingEnabled = false;

    this.renderHatRangeIndicator(ctx, context);

    let renderedCount = 0;
    for (let i = 0; i < context.interactables.length; i += 1) {
      const item = context.interactables[i];
      if (item.barrierRect && item.isAncientProtected && !item.lockReleased) {
        this.renderWardBarrier(
          ctx,
          item.barrierRect,
          item.wardFlashTimerSec > 0,
          context.elapsedSec ?? 0,
        );
      }
      this.renderInteractableSprite(ctx, item, context);
      renderedCount += 1;
    }
    this.lastInteractablesRendered = renderedCount;

    this.renderChimeRipples(ctx, context);
    this.renderHexProtectionFlashes(ctx, context);

    ctx.restore();
  }

  public clear(): void {
    for (let i = 0; i < this.ripples.length; i += 1) {
      this.ripples[i].active = false;
    }
    for (let i = 0; i < this.hexFlashes.length; i += 1) {
      this.hexFlashes[i].active = false;
    }
    this.lastInteractablesRendered = 0;
  }

  public destroy(): void {
    while (this.unsubscribers.length > 0) {
      const unsub = this.unsubscribers.pop();
      unsub?.();
    }
    this.clear();
    this.spriteCache.clear();
  }

  public getSnapshot(): RemoteInteractableRendererSnapshot {
    let activeChimeRippleCount = 0;
    for (let i = 0; i < this.ripples.length; i += 1) {
      if (this.ripples[i].active) {
        activeChimeRippleCount += 1;
      }
    }
    let activeHexFlashCount = 0;
    for (let i = 0; i < this.hexFlashes.length; i += 1) {
      if (this.hexFlashes[i].active) {
        activeHexFlashCount += 1;
      }
    }
    return {
      cachedSpriteCount: this.spriteCache.size,
      activeChimeRippleCount,
      activeHexFlashCount,
      totalChimesTriggered: this.totalChimesTriggered,
      totalWardFlashesTriggered: this.totalWardFlashesTriggered,
      rangeIndicatorRadius: REMOTE_RANGE_RING_RADIUS,
      lastInteractablesRendered: this.lastInteractablesRendered,
    };
  }

  private bindEvents(): void {
    if (!this.eventBus) {
      return;
    }
    this.unsubscribers.push(
      this.eventBus.on('puzzle:remoteActivated', (payload) => {
        this.triggerChimeRipple(
          payload.x,
          payload.y,
          payload.kind,
          payload.kind === 'bell'
            ? REMOTE_CHIME_RIPPLE_MAX_RADIUS
            : REMOTE_CHIME_RIPPLE_MAX_RADIUS - 6,
        );
      }),
    );
    this.unsubscribers.push(
      this.eventBus.on('puzzle:remoteBlocked', (payload) => {
        this.triggerWardHexFlash(
          payload.x,
          payload.y,
          REMOTE_WARD_HEX_MAX_RADIUS,
        );
      }),
    );
  }

  private getOrBuildCanvas(
    key: string,
    buildGrid: () => RemoteSpritePixelGrid,
  ): HTMLCanvasElement | null {
    if (typeof document === 'undefined') {
      return null;
    }
    const existing = this.spriteCache.get(key);
    if (existing) {
      return existing;
    }
    const grid = buildGrid();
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
      for (let x = 0; x < width; x += 1) {
        const color = grid[y][x];
        if (color) {
          ctx.fillStyle = color;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
    this.spriteCache.set(key, canvas);
    return canvas;
  }

  private claimRippleSlot(): RemoteChimeRipple {
    let target = this.ripples[0];
    let oldestAge = -1;
    for (let i = 0; i < this.ripples.length; i += 1) {
      const candidate = this.ripples[i];
      if (!candidate.active) {
        return candidate;
      }
      if (candidate.ageSec > oldestAge) {
        oldestAge = candidate.ageSec;
        target = candidate;
      }
    }
    return target;
  }

  private claimHexFlashSlot(): RemoteHexFlash {
    let target = this.hexFlashes[0];
    let oldestAge = -1;
    for (let i = 0; i < this.hexFlashes.length; i += 1) {
      const candidate = this.hexFlashes[i];
      if (!candidate.active) {
        return candidate;
      }
      if (candidate.ageSec > oldestAge) {
        oldestAge = candidate.ageSec;
        target = candidate;
      }
    }
    return target;
  }

  private renderHatRangeIndicator(
    ctx: CanvasRenderingContext2D,
    context: RemoteInteractableRenderContext,
  ): void {
    if (
      context.showRangeIndicator === false ||
      this.rangeIndicatorMode === 'off'
    ) {
      return;
    }
    const pointer = context.inputManager?.getPointer() ?? null;
    const hasAimPointer = Boolean(pointer && (pointer.hasMoved || pointer.insideCanvas));
    const isHatInFlight = context.hat.state !== 'Ready';
    if (
      this.rangeIndicatorMode === 'aimOrActive' &&
      !hasAimPointer &&
      !isHatInFlight
    ) {
      return;
    }

    const mountX = sanitizeFinite(context.hero.x, 0);
    const mountY = sanitizeFinite(context.hero.y, 0) + HAT_MOUNT_OFFSET_Y;
    let aimDirX = 0;
    let aimDirY = 0;
    let hasAimDir = false;

    if (hasAimPointer && context.inputManager) {
      const targetWorld = context.camera
        ? context.inputManager.getPointerWorld(context.camera)
        : { x: pointer!.virtualX, y: pointer!.virtualY };
      const norm = normalizeVector2D(targetWorld.x - mountX, targetWorld.y - mountY);
      if (norm.active) {
        aimDirX = norm.x;
        aimDirY = norm.y;
        hasAimDir = true;
      }
    }

    const elapsed = sanitizeFinite(context.elapsedSec, 0);
    const phaseShift = context.paused ? 0 : elapsed * 0.35;
    const baseColor = isHatInFlight
      ? REMOTE_INTERACTABLE_PALETTE.goldMid
      : REMOTE_INTERACTABLE_PALETTE.tealMid;
    const highlightColor = isHatInFlight
      ? REMOTE_INTERACTABLE_PALETTE.goldLight
      : REMOTE_INTERACTABLE_PALETTE.tealLight;

    for (let i = 0; i < REMOTE_RANGE_DOT_COUNT; i += 1) {
      const angle = phaseShift + (i / REMOTE_RANGE_DOT_COUNT) * Math.PI * 2;
      const nx = Math.cos(angle);
      const ny = Math.sin(angle);
      const px = snapPixelCoord(mountX + nx * REMOTE_RANGE_RING_RADIUS);
      const py = snapPixelCoord(mountY + ny * REMOTE_RANGE_RING_RADIUS);

      let dotAlpha = isHatInFlight ? 0.34 : hasAimPointer ? 0.28 : 0.18;
      let isAimSector = false;
      if (hasAimDir) {
        const align = nx * aimDirX + ny * aimDirY;
        if (align > 0.72) {
          dotAlpha = 0.62;
          isAimSector = true;
        }
      }
      ctx.globalAlpha = dotAlpha;
      ctx.fillStyle = isAimSector || i % 6 === 0 ? highlightColor : baseColor;
      const size = i % 6 === 0 || isAimSector ? 2 : 1;
      ctx.fillRect(px, py, size, size);
    }

    if (hasAimDir) {
      const markerX = snapPixelCoord(mountX + aimDirX * REMOTE_RANGE_RING_RADIUS);
      const markerY = snapPixelCoord(mountY + aimDirY * REMOTE_RANGE_RING_RADIUS);
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = REMOTE_INTERACTABLE_PALETTE.outline;
      ctx.fillRect(markerX - 2, markerY - 2, 4, 4);
      ctx.fillStyle = highlightColor;
      ctx.fillRect(markerX - 1, markerY - 1, 2, 2);
    }
    ctx.globalAlpha = 1;
  }

  private renderWardBarrier(
    ctx: CanvasRenderingContext2D,
    rect: CollisionRect,
    flashing: boolean,
    elapsedSec: number,
  ): void {
    const rx = snapPixelCoord(rect.x);
    const ry = snapPixelCoord(rect.y);
    const rw = Math.max(4, Math.round(rect.width));
    const rh = Math.max(8, Math.round(rect.height));
    const tile = this.getWardBarrierTileCanvas(flashing);

    ctx.globalAlpha = flashing ? 0.96 : 0.85;
    if (tile) {
      const srcWidth = Math.min(REMOTE_WARD_BARRIER_TILE_SIZE, rw);
      const srcX = Math.floor((REMOTE_WARD_BARRIER_TILE_SIZE - srcWidth) * 0.5);
      for (let ty = ry; ty < ry + rh; ty += REMOTE_WARD_BARRIER_TILE_SIZE) {
        const sliceH = Math.min(REMOTE_WARD_BARRIER_TILE_SIZE, ry + rh - ty);
        ctx.drawImage(tile, srcX, 0, srcWidth, sliceH, rx, ty, rw, sliceH);
      }
    } else {
      ctx.fillStyle = flashing
        ? REMOTE_INTERACTABLE_PALETTE.goldMid
        : REMOTE_INTERACTABLE_PALETTE.wardMid;
      ctx.fillRect(rx, ry, rw, rh);
    }

    // 3-tone stone anchor caps at top and bottom of ward gate
    const capH = 4;
    const drawAnchorCap = (capY: number): void => {
      ctx.globalAlpha = 1;
      ctx.fillStyle = REMOTE_INTERACTABLE_PALETTE.outline;
      ctx.fillRect(rx - 1, capY, rw + 2, capH);
      ctx.fillStyle = REMOTE_INTERACTABLE_PALETTE.stoneLight;
      ctx.fillRect(rx, capY + 1, rw, 1);
      ctx.fillStyle = REMOTE_INTERACTABLE_PALETTE.stoneShadow;
      ctx.fillRect(rx, capY + 2, rw, 1);
      const gemX = rx + Math.floor(rw / 2) - 1;
      ctx.fillStyle = flashing
        ? REMOTE_INTERACTABLE_PALETTE.goldLight
        : REMOTE_INTERACTABLE_PALETTE.wardLight;
      ctx.fillRect(gemX, capY + 1, 2, 2);
    };
    drawAnchorCap(ry);
    drawAnchorCap(ry + rh - capH);

    const pulse = 0.28 + 0.14 * Math.sin(elapsedSec * 5);
    ctx.globalAlpha = flashing ? 0.65 : pulse;
    const midY = ry + Math.round(rh * 0.5);
    const midX = rx + Math.round(rw * 0.5);
    this.drawHexagonOutline(
      ctx,
      midX,
      midY,
      Math.max(4, Math.round(rw * 0.5)),
      flashing
        ? REMOTE_INTERACTABLE_PALETTE.goldLight
        : REMOTE_INTERACTABLE_PALETTE.wardLight,
      true,
    );
    ctx.globalAlpha = 1;
  }

  private renderInteractableSprite(
    ctx: CanvasRenderingContext2D,
    item: RemoteInteractableSnapshot,
    context: RemoteInteractableRenderContext,
  ): void {
    const sx = snapPixelCoord(item.x);
    const sy = snapPixelCoord(item.y);
    const mountX = sanitizeFinite(context.hero.x, 0);
    const mountY = sanitizeFinite(context.hero.y, 0) + HAT_MOUNT_OFFSET_Y;
    const inRange = isPointWithinHatRange(
      mountX,
      mountY,
      item.x,
      item.y,
      item.radius,
      REMOTE_RANGE_RING_RADIUS,
    );
    const isLocked = item.isAncientProtected && !item.lockReleased;
    const isPulsing = item.pulseTimerSec > 0;
    const isFlashingWard = item.wardFlashTimerSec > 0;

    let sprite: HTMLCanvasElement | null = null;
    let drawW = 18;
    let drawH = 18;

    if (item.kind === 'bell') {
      let pose: RemoteBellPose = 'idle';
      if (isPulsing) {
        const phase = Math.sin(item.pulseTimerSec * 28);
        pose = phase >= 0 ? 'ringRight' : 'ringLeft';
      }
      sprite = this.getBellCanvas(pose, item.active || isPulsing);
      drawW = REMOTE_BELL_SPRITE_SIZE;
      drawH = REMOTE_BELL_SPRITE_SIZE;
    } else if (item.kind === 'lever') {
      sprite = this.getLeverCanvas(item.active);
      drawW = REMOTE_LEVER_SPRITE_SIZE;
      drawH = REMOTE_LEVER_SPRITE_SIZE;
    } else {
      const switchState: RemoteSwitchVisualState = isLocked
        ? isFlashingWard
          ? 'protectedFlash'
          : 'protected'
        : item.active
          ? 'active'
          : 'idle';
      sprite = this.getSwitchCanvas(switchState);
      drawW = REMOTE_SWITCH_SPRITE_SIZE;
      drawH = REMOTE_SWITCH_SPRITE_SIZE;
    }

    if (sprite) {
      ctx.drawImage(sprite, sx - Math.floor(drawW / 2), sy - Math.floor(drawH / 2));
    }

    if (inRange && !context.paused) {
      const bRadius = Math.max(10, Math.round(item.radius) - 1);
      const bColor = isLocked
        ? REMOTE_INTERACTABLE_PALETTE.wardMid
        : item.active || isPulsing
          ? REMOTE_INTERACTABLE_PALETTE.goldLight
          : REMOTE_INTERACTABLE_PALETTE.tealLight;
      ctx.globalAlpha = isLocked ? 0.55 : 0.72;
      ctx.fillStyle = bColor;
      ctx.fillRect(sx - bRadius, sy - bRadius, 3, 1);
      ctx.fillRect(sx - bRadius, sy - bRadius, 1, 3);
      ctx.fillRect(sx + bRadius - 2, sy - bRadius, 3, 1);
      ctx.fillRect(sx + bRadius, sy - bRadius, 1, 3);
      ctx.fillRect(sx - bRadius, sy + bRadius, 3, 1);
      ctx.fillRect(sx - bRadius, sy + bRadius - 2, 1, 3);
      ctx.fillRect(sx + bRadius - 2, sy + bRadius, 3, 1);
      ctx.fillRect(sx + bRadius, sy + bRadius - 2, 1, 3);
      ctx.globalAlpha = 1;
    }

    if (isLocked) {
      const pulseAlpha = isFlashingWard
        ? 0.9
        : 0.42 + 0.14 * Math.sin((context.elapsedSec ?? 0) * 4);
      ctx.globalAlpha = pulseAlpha;
      this.drawHexagonOutline(
        ctx,
        sx,
        sy,
        Math.round(item.radius) + 1,
        isFlashingWard
          ? REMOTE_INTERACTABLE_PALETTE.goldLight
          : REMOTE_INTERACTABLE_PALETTE.wardMid,
        isFlashingWard,
      );
      ctx.globalAlpha = 1;
    }
  }

  private renderChimeRipples(
    ctx: CanvasRenderingContext2D,
    context: RemoteInteractableRenderContext,
  ): void {
    const sourceRipples =
      context.ripples && context.ripples.length > 0 ? context.ripples : this.ripples;

    let activeDrawn = 0;
    for (let i = 0; i < sourceRipples.length; i += 1) {
      const ripple = sourceRipples[i];
      if (!ripple.active || ripple.kind !== 'chime') {
        continue;
      }
      const t = clampValue(ripple.ageSec / Math.max(0.05, ripple.maxAgeSec), 0, 1);
      this.drawGoldenChimeRing(ctx, ripple.x, ripple.y, t, ripple.maxRadius);
      activeDrawn += 1;
    }

    if (activeDrawn === 0) {
      for (let i = 0; i < context.interactables.length; i += 1) {
        const item = context.interactables[i];
        if (item.pulseTimerSec <= 0) {
          continue;
        }
        const t = clampValue(
          1 - item.pulseTimerSec / REMOTE_INTERACTABLE_PULSE_SEC,
          0,
          1,
        );
        this.drawGoldenChimeRing(
          ctx,
          item.x,
          item.y,
          t,
          REMOTE_CHIME_RIPPLE_MAX_RADIUS,
        );
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawGoldenChimeRing(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    t: number,
    maxRadius: number,
  ): void {
    const ease = 1 - (1 - t) * (1 - t);
    const outerRadius = 7 + ease * Math.max(12, maxRadius - 7);
    const innerRadius = Math.max(4, outerRadius * 0.62);
    const alpha = clampValue((1 - t) * 0.95, 0, 1);
    const dotCount = 24;

    ctx.globalAlpha = alpha;
    for (let i = 0; i < dotCount; i += 1) {
      const angle = (i / dotCount) * Math.PI * 2 + t * 0.6;
      const rx = snapPixelCoord(cx + Math.cos(angle) * outerRadius);
      const ry = snapPixelCoord(cy + Math.sin(angle) * outerRadius);
      ctx.fillStyle = REMOTE_INTERACTABLE_PALETTE.outline;
      ctx.fillRect(rx - 1, ry - 1, 3, 3);
      ctx.fillStyle =
        i % 4 === 0
          ? REMOTE_INTERACTABLE_PALETTE.goldLight
          : REMOTE_INTERACTABLE_PALETTE.goldMid;
      ctx.fillRect(rx, ry, i % 4 === 0 ? 2 : 1, i % 4 === 0 ? 2 : 1);
    }

    if (t < 0.72) {
      ctx.globalAlpha = alpha * 0.75;
      for (let i = 0; i < 16; i += 1) {
        const angle = (i / 16) * Math.PI * 2 - t * 0.9;
        const ix = snapPixelCoord(cx + Math.cos(angle) * innerRadius);
        const iy = snapPixelCoord(cy + Math.sin(angle) * innerRadius);
        ctx.fillStyle = REMOTE_INTERACTABLE_PALETTE.tealLight;
        ctx.fillRect(ix, iy, 1, 1);
      }
    }
  }

  private renderHexProtectionFlashes(
    ctx: CanvasRenderingContext2D,
    context: RemoteInteractableRenderContext,
  ): void {
    let activeDrawn = 0;
    for (let i = 0; i < this.hexFlashes.length; i += 1) {
      const hex = this.hexFlashes[i];
      if (!hex.active) {
        continue;
      }
      const t = clampValue(hex.ageSec / Math.max(0.05, hex.maxAgeSec), 0, 1);
      const radius = 8 + (1 - (1 - t) * (1 - t)) * (hex.maxRadius - 8);
      ctx.globalAlpha = clampValue((1 - t) * 0.95, 0, 1);
      this.drawHexagonOutline(
        ctx,
        hex.x,
        hex.y,
        radius,
        t < 0.4
          ? REMOTE_INTERACTABLE_PALETTE.goldLight
          : REMOTE_INTERACTABLE_PALETTE.wardMid,
        true,
      );
      activeDrawn += 1;
    }

    if (activeDrawn === 0) {
      for (let i = 0; i < context.interactables.length; i += 1) {
        const item = context.interactables[i];
        if (item.wardFlashTimerSec <= 0) {
          continue;
        }
        const t = clampValue(
          1 - item.wardFlashTimerSec / REMOTE_WARD_FLASH_SEC,
          0,
          1,
        );
        const radius = 9 + (1 - (1 - t) * (1 - t)) * (REMOTE_WARD_HEX_MAX_RADIUS - 9);
        ctx.globalAlpha = clampValue((1 - t) * 0.95, 0, 1);
        this.drawHexagonOutline(
          ctx,
          item.x,
          item.y,
          radius,
          t < 0.4
            ? REMOTE_INTERACTABLE_PALETTE.goldLight
            : REMOTE_INTERACTABLE_PALETTE.wardMid,
          true,
        );
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawHexagonOutline(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number,
    color: string,
    withDarkOutline: boolean,
  ): void {
    const vertices = computeHexagonVertices(cx, cy, radius, Math.PI / 6);
    for (let i = 0; i < vertices.length; i += 1) {
      const a = vertices[i];
      const b = vertices[(i + 1) % vertices.length];
      if (withDarkOutline) {
        drawSteppedPixelSegment(
          ctx,
          a.x,
          a.y,
          b.x,
          b.y,
          2,
          REMOTE_INTERACTABLE_PALETTE.outline,
        );
      }
      drawSteppedPixelSegment(ctx, a.x, a.y, b.x, b.y, 1, color);
    }
    for (let i = 0; i < vertices.length; i += 1) {
      const vx = snapPixelCoord(vertices[i].x);
      const vy = snapPixelCoord(vertices[i].y);
      ctx.fillStyle = REMOTE_INTERACTABLE_PALETTE.goldLight;
      ctx.fillRect(vx, vy, 1, 1);
    }
  }
}

export function createRemoteInteractableRenderer(
  options?: RemoteInteractableRendererOptions,
): RemoteInteractableRenderer {
  return new RemoteInteractableRenderer(options);
}
