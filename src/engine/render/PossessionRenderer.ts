import type { PossessableArchetype } from '../../data/schemas';
import type { Camera, CameraSnapshot } from '../core/Camera';
import { FIXED_TIMESTEP_SEC, MAX_FRAME_DELTA_SEC } from '../core/GameLoop';
import {
  POSSESSABLE_ARCHETYPES,
  POSSESSABLE_ARCHETYPE_SPECS,
  POSSESSION_IMMUNITY_SEC,
  SHIELD_SPHERE_GUARD_ARC_DEG,
} from '../entities/PossessableEnemy';
import type { PossessableEnemySnapshot } from '../entities/PossessableEnemy';
import type { PossessionSnapshot } from '../mechanics/PossessionFramework';
import { HERO_PALETTE } from './HeroSpriteRenderer';
import type { HeroSpriteRenderer } from './HeroSpriteRenderer';

export const POSSESSION_OUTLINE_COLOR = '#1A1E33';
export const POSSESSION_RING_BACKING_COLOR = '#2B3359';
export const POSSESSION_RING_HEALTHY_COLOR = '#72EFDD';
export const POSSESSION_RING_MID_COLOR = '#FFD166';
export const POSSESSION_RING_URGENT_COLOR = '#FF4D6D';
export const POSSESSION_RING_WARN_COLOR = '#FF9F1C';
export const POSSESSION_IMMUNITY_RING_COLOR = '#F4A261';
export const POSSESSION_STUN_STAR_COLOR = '#FFF3B0';

export const POSSESSION_RING_RADIUS_PADDING = 7;
export const POSSESSION_MID_TIME_THRESHOLD_SEC = 4.5;
export const POSSESSION_LOW_TIME_THRESHOLD_SEC = 2.5;
export const POSSESSION_STUN_STAR_COUNT = 3;
export const POSSESSION_HAT_FALLBACK_WIDTH = 18;
export const POSSESSION_HAT_FALLBACK_HEIGHT = 7;

export interface PossessionArchetypePalette {
  readonly light: string;
  readonly mid: string;
  readonly shadow: string;
  readonly accent: string;
  readonly eyeGlow: string;
  readonly eyeCore: string;
  readonly aura: string;
}

export const POSSESSION_ARCHETYPE_PALETTES: Readonly<
  Record<PossessableArchetype, PossessionArchetypePalette>
> = Object.freeze({
  CrusherOrb: Object.freeze({
    light: '#A89F91',
    mid: '#7C7267',
    shadow: '#4A433D',
    accent: '#E07A5F',
    eyeGlow: '#FF9F1C',
    eyeCore: '#FFF3B0',
    aura: '#F4A261',
  }),
  ScoutDrone: Object.freeze({
    light: '#8FA3B5',
    mid: '#52657A',
    shadow: '#3B4252',
    accent: '#64DFDF',
    eyeGlow: '#72EFDD',
    eyeCore: '#CAF0F8',
    aura: '#72EFDD',
  }),
  ResonanceBot: Object.freeze({
    light: '#C77DFF',
    mid: '#774C60',
    shadow: '#372549',
    accent: '#E0AAFF',
    eyeGlow: '#E0AAFF',
    eyeCore: '#FFF3B0',
    aura: '#C77DFF',
  }),
  ShieldSphere: Object.freeze({
    light: '#8ECAE6',
    mid: '#4F5D75',
    shadow: '#2B3359',
    accent: '#FFD166',
    eyeGlow: '#56CFE1',
    eyeCore: '#FFF3B0',
    aura: '#72EFDD',
  }),
  MagnetBot: Object.freeze({
    light: '#C9D6DF',
    mid: '#5C677D',
    shadow: '#3C3F58',
    accent: '#E07A5F',
    eyeGlow: '#5CA4A9',
    eyeCore: '#CAF0F8',
    aura: '#56CFE1',
  }),
  ThermalCore: Object.freeze({
    light: '#E76F51',
    mid: '#B54834',
    shadow: '#6A241E',
    accent: '#FFD166',
    eyeGlow: '#FF9F1C',
    eyeCore: '#FFF3B0',
    aura: '#FFE599',
  }),
});

export interface PossessionRenderContext {
  readonly enemies: readonly PossessableEnemySnapshot[];
  readonly possession: PossessionSnapshot;
  readonly heroSpriteRenderer?: HeroSpriteRenderer | null;
  readonly camera?: Camera | CameraSnapshot | null;
  readonly paused?: boolean;
  readonly elapsedSec?: number;
}

export interface PossessionRendererOptions {
  heroSpriteRenderer?: HeroSpriteRenderer | null;
}

export interface PossessionRendererSnapshot {
  cachedEnemySprites: number;
  hasFallbackHatSprite: boolean;
  elapsedSec: number;
}

type PixelRole = '' | 'L' | 'M' | 'S' | 'A' | 'E' | 'C';

function snapCoord(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const rounded = Math.round(value);
  return rounded === 0 ? 0 : rounded;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function createOffscreenCanvas(
  width: number,
  height: number,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function getCameraViewBounds(
  camera: Camera | CameraSnapshot | null | undefined,
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  if (!camera) {
    return null;
  }
  const snap =
    typeof (camera as Camera).getSnapshot === 'function'
      ? (camera as Camera).getSnapshot()
      : (camera as CameraSnapshot);
  return {
    minX: snap.x - 48,
    minY: snap.y - 48,
    maxX: snap.x + snap.viewWidth + 48,
    maxY: snap.y + snap.viewHeight + 48,
  };
}

function setRoleCell(
  grid: PixelRole[][],
  x: number,
  y: number,
  role: PixelRole,
): void {
  if (y < 1 || y >= grid.length - 1) {
    return;
  }
  const row = grid[y];
  if (x < 1 || x >= row.length - 1) {
    return;
  }
  row[x] = role;
}

export function buildPossessableEnemyPixelGrid(
  archetype: PossessableArchetype,
  facing: 1 | -1,
  flashed = false,
): string[][] {
  const spec = POSSESSABLE_ARCHETYPE_SPECS[archetype];
  const palette = POSSESSION_ARCHETYPE_PALETTES[archetype];
  const size = spec.bodySizePx;
  const roles: PixelRole[][] = Array.from({ length: size }, () =>
    Array.from<PixelRole>({ length: size }).fill(''),
  );
  const cx = (size - 1) * 0.5;
  const cy = (size - 1) * 0.5;
  const radius = Math.floor(size * 0.5) - 3;
  const radiusSq = radius * radius;

  for (let py = 1; py < size - 1; py += 1) {
    for (let px = 1; px < size - 1; px += 1) {
      const dx = px - cx;
      const dy = py - cy;
      if (dx * dx + dy * dy > radiusSq + 0.35) {
        continue;
      }
      const dither = (((px & 1) ^ (py & 1)) === 1 ? 0.06 : -0.06);
      const lightDot = (dx / radius) * -0.58 + (dy / radius) * -0.68 + dither;
      if (lightDot > 0.22) {
        roles[py][px] = 'L';
      } else if (lightDot > -0.26) {
        roles[py][px] = 'M';
      } else {
        roles[py][px] = 'S';
      }
    }
  }

  const centerXi = Math.round(cx);
  const centerYi = Math.round(cy);
  const rInt = Math.round(radius);

  if (archetype === 'CrusherOrb') {
    for (let dx = -rInt + 1; dx <= rInt - 1; dx += 1) {
      setRoleCell(roles, centerXi + dx, centerYi + rInt - 1, 'S');
      if (Math.abs(dx) <= 4) {
        setRoleCell(roles, centerXi + dx, centerYi - rInt + 1, 'A');
      }
    }
    setRoleCell(roles, centerXi - 3, centerYi + rInt, 'A');
    setRoleCell(roles, centerXi + 3, centerYi + rInt, 'A');
  } else if (archetype === 'ScoutDrone') {
    const tailX = centerXi - facing * (rInt + 1);
    setRoleCell(roles, tailX, centerYi - 2, 'M');
    setRoleCell(roles, tailX, centerYi - 1, 'L');
    setRoleCell(roles, tailX - facing, centerYi - 2, 'M');
    setRoleCell(roles, centerXi, centerYi - rInt - 1, 'A');
  } else if (archetype === 'ResonanceBot') {
    for (let dy = -2; dy <= 2; dy += 1) {
      setRoleCell(roles, centerXi - rInt - 1, centerYi + dy, 'A');
      setRoleCell(roles, centerXi + rInt + 1, centerYi + dy, 'A');
    }
    setRoleCell(roles, centerXi, centerYi - rInt - 1, 'L');
  } else if (archetype === 'ShieldSphere') {
    for (let dy = -4; dy <= 4; dy += 1) {
      setRoleCell(roles, centerXi + facing * (rInt - 1), centerYi + dy, 'A');
    }
    for (let dx = -4; dx <= 4; dx += 1) {
      setRoleCell(roles, centerXi + dx, centerYi - rInt, 'A');
    }
  } else if (archetype === 'MagnetBot') {
    setRoleCell(roles, centerXi + facing * (rInt + 1), centerYi - 3, 'E');
    setRoleCell(roles, centerXi + facing * (rInt + 2), centerYi - 3, 'E');
    setRoleCell(roles, centerXi + facing * (rInt + 1), centerYi + 3, 'A');
    setRoleCell(roles, centerXi + facing * (rInt + 2), centerYi + 3, 'A');
  } else if (archetype === 'ThermalCore') {
    setRoleCell(roles, centerXi - rInt - 1, centerYi - 1, 'A');
    setRoleCell(roles, centerXi - rInt - 1, centerYi + 1, 'A');
    setRoleCell(roles, centerXi + rInt + 1, centerYi - 1, 'A');
    setRoleCell(roles, centerXi + rInt + 1, centerYi + 1, 'A');
    setRoleCell(roles, centerXi, centerYi - rInt - 1, 'E');
  }

  const eyeX = centerXi + facing * 2;
  const eyeY = centerYi - 1;
  setRoleCell(roles, eyeX, eyeY, 'C');
  setRoleCell(roles, eyeX - facing, eyeY, 'E');
  setRoleCell(roles, eyeX, eyeY + 1, 'E');
  if (archetype === 'CrusherOrb' || archetype === 'ScoutDrone') {
    setRoleCell(roles, eyeX + facing, eyeY, 'E');
  }

  const colors: string[][] = Array.from({ length: size }, () =>
    Array.from<string>({ length: size }).fill(''),
  );

  const resolveColor = (role: PixelRole): string => {
    if (flashed) {
      if (role === 'C' || role === 'L') {
        return POSSESSION_STUN_STAR_COLOR;
      }
      if (role === 'E' || role === 'M') {
        return POSSESSION_RING_MID_COLOR;
      }
      return POSSESSION_IMMUNITY_RING_COLOR;
    }
    switch (role) {
      case 'L':
        return palette.light;
      case 'M':
        return palette.mid;
      case 'S':
        return palette.shadow;
      case 'A':
        return palette.accent;
      case 'E':
        return palette.eyeGlow;
      case 'C':
        return palette.eyeCore;
      default:
        return '';
    }
  };

  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      const role = roles[py][px];
      if (role !== '') {
        colors[py][px] = resolveColor(role);
        continue;
      }
      const hasNeighbor =
        (py > 0 && roles[py - 1][px] !== '') ||
        (py < size - 1 && roles[py + 1][px] !== '') ||
        (px > 0 && roles[py][px - 1] !== '') ||
        (px < size - 1 && roles[py][px + 1] !== '');
      if (hasNeighbor) {
        colors[py][px] = POSSESSION_OUTLINE_COLOR;
      }
    }
  }

  return colors;
}

function buildFallbackHatGrid(): string[][] {
  const w = POSSESSION_HAT_FALLBACK_WIDTH;
  const h = POSSESSION_HAT_FALLBACK_HEIGHT;
  const grid: string[][] = Array.from({ length: h }, () =>
    Array.from<string>({ length: w }).fill(''),
  );
  for (let x = 5; x <= 12; x += 1) {
    grid[1][x] = x <= 8 ? HERO_PALETTE.hatLight : HERO_PALETTE.hatMid;
    grid[2][x] = x <= 8 ? HERO_PALETTE.hatLight : HERO_PALETTE.hatShadow;
    grid[3][x] = '#5CA4A9';
  }
  for (let x = 1; x <= 16; x += 1) {
    grid[4][x] = x <= 7 ? HERO_PALETTE.hatLight : HERO_PALETTE.hatMid;
    grid[5][x] = x <= 6 ? HERO_PALETTE.hatMid : HERO_PALETTE.hatShadow;
  }
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (grid[y][x] !== '') {
        continue;
      }
      const adj =
        (y > 0 && grid[y - 1][x] !== '' && grid[y - 1][x] !== POSSESSION_OUTLINE_COLOR) ||
        (y < h - 1 && grid[y + 1][x] !== '' && grid[y + 1][x] !== POSSESSION_OUTLINE_COLOR) ||
        (x > 0 && grid[y][x - 1] !== '' && grid[y][x - 1] !== POSSESSION_OUTLINE_COLOR) ||
        (x < w - 1 && grid[y][x + 1] !== '' && grid[y][x + 1] !== POSSESSION_OUTLINE_COLOR);
      if (adj) {
        grid[y][x] = POSSESSION_OUTLINE_COLOR;
      }
    }
  }
  return grid;
}

function bakePixelGrid(grid: readonly string[][]): HTMLCanvasElement | null {
  const h = grid.length;
  const w = h > 0 ? grid[0].length : 0;
  const canvas = createOffscreenCanvas(w, h);
  if (!canvas) {
    return null;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }
  ctx.imageSmoothingEnabled = false;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const color = grid[y][x];
      if (!color) {
        continue;
      }
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return canvas;
}

export class PossessionRenderer {
  private readonly spriteCache = new Map<string, HTMLCanvasElement>();
  private fallbackHatCanvas: HTMLCanvasElement | null = null;
  private heroSpriteRenderer: HeroSpriteRenderer | null;
  private elapsedSec = 0;

  constructor(options: PossessionRendererOptions = {}) {
    this.heroSpriteRenderer = options.heroSpriteRenderer ?? null;
  }

  public setHeroSpriteRenderer(renderer: HeroSpriteRenderer | null): void {
    this.heroSpriteRenderer = renderer;
  }

  public warmDefaultSprites(): void {
    for (let i = 0; i < POSSESSABLE_ARCHETYPES.length; i += 1) {
      const archetype = POSSESSABLE_ARCHETYPES[i];
      this.getEnemySpriteCanvas(archetype, 1, false);
      this.getEnemySpriteCanvas(archetype, -1, false);
      this.getEnemySpriteCanvas(archetype, 1, true);
      this.getEnemySpriteCanvas(archetype, -1, true);
    }
    this.getFallbackHatCanvas();
  }

  public getEnemySpriteCanvas(
    archetype: PossessableArchetype,
    facing: 1 | -1,
    flashed = false,
  ): HTMLCanvasElement | null {
    const key = `${archetype}:${facing}:${flashed ? 'flash' : 'norm'}`;
    const cached = this.spriteCache.get(key);
    if (cached) {
      return cached;
    }
    const baked = bakePixelGrid(buildPossessableEnemyPixelGrid(archetype, facing, flashed));
    if (baked) {
      this.spriteCache.set(key, baked);
    }
    return baked;
  }

  public update(dt: number = FIXED_TIMESTEP_SEC): void {
    const safeDt =
      typeof dt === 'number' && Number.isFinite(dt) && dt > 0
        ? Math.min(dt, MAX_FRAME_DELTA_SEC)
        : 0;
    this.elapsedSec += safeDt;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    context: PossessionRenderContext,
  ): void {
    const timeSec =
      typeof context.elapsedSec === 'number' && Number.isFinite(context.elapsedSec)
        ? context.elapsedSec
        : this.elapsedSec;
    const viewBounds = getCameraViewBounds(context.camera);
    const hatRenderer = context.heroSpriteRenderer ?? this.heroSpriteRenderer;

    for (let i = 0; i < context.enemies.length; i += 1) {
      const enemy = context.enemies[i];
      if (enemy.defeated) {
        continue;
      }
      if (
        viewBounds &&
        (enemy.x < viewBounds.minX ||
          enemy.x > viewBounds.maxX ||
          enemy.y < viewBounds.minY ||
          enemy.y > viewBounds.maxY)
      ) {
        continue;
      }

      const hoverOffset =
        enemy.moveMode === 'ground'
          ? 0
          : Math.sin(timeSec * 4.2 + i * 1.3) * 1.5;
      const stunWobble =
        !enemy.possessed && enemy.possessionImmunitySec > 0
          ? Math.sin(timeSec * 28) * 0.9
          : 0;
      const drawX = snapCoord(enemy.x + stunWobble);
      const drawY = snapCoord(enemy.y + hoverOffset);

      this.drawEnemyShadow(ctx, drawX, drawY, enemy);
      this.drawAbilityAura(ctx, drawX, drawY, enemy, timeSec);

      if (enemy.archetype === 'ShieldSphere') {
        this.drawShieldSphereArc(ctx, drawX, drawY, enemy);
      }

      const isScoutCloaked =
        enemy.archetype === 'ScoutDrone' && enemy.abilityActiveRemainingSec > 0;
      const sprite = this.getEnemySpriteCanvas(
        enemy.archetype,
        enemy.facing,
        enemy.hitFlashRemainingSec > 0,
      );

      ctx.save();
      if (isScoutCloaked) {
        ctx.globalAlpha = 0.56;
      } else if (!enemy.possessed && enemy.possessionImmunitySec > 0) {
        ctx.globalAlpha = 0.88;
      }
      if (sprite) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(
          sprite,
          drawX - Math.floor(sprite.width * 0.5),
          drawY - Math.floor(sprite.height * 0.5),
        );
      }
      ctx.restore();

      if (!enemy.possessed && enemy.possessionImmunitySec > 0) {
        this.drawImmunityStunVisual(ctx, drawX, drawY, enemy, timeSec);
      }

      if (enemy.possessed) {
        const mountX = drawX;
        const mountY = snapCoord(drawY + enemy.hatMountOffsetY);
        this.drawMountedHat(ctx, mountX, mountY, enemy.facing, hatRenderer);
        this.drawCountdownRingGauge(ctx, drawX, drawY, enemy, context.possession, timeSec);
      }

      if (enemy.possessed || enemy.hp < enemy.maxHp) {
        this.drawVesselHpBar(ctx, drawX, drawY + enemy.hitboxRadius + 5, enemy);
      }
    }
  }

  public getSnapshot(): PossessionRendererSnapshot {
    return {
      cachedEnemySprites: this.spriteCache.size,
      hasFallbackHatSprite: this.fallbackHatCanvas !== null,
      elapsedSec: this.elapsedSec,
    };
  }

  public destroy(): void {
    this.spriteCache.clear();
    this.fallbackHatCanvas = null;
    this.heroSpriteRenderer = null;
  }

  private getFallbackHatCanvas(): HTMLCanvasElement | null {
    if (!this.fallbackHatCanvas) {
      this.fallbackHatCanvas = bakePixelGrid(buildFallbackHatGrid());
    }
    return this.fallbackHatCanvas;
  }

  private drawEnemyShadow(
    ctx: CanvasRenderingContext2D,
    drawX: number,
    drawY: number,
    enemy: PossessableEnemySnapshot,
  ): void {
    ctx.save();
    ctx.fillStyle = POSSESSION_OUTLINE_COLOR;
    ctx.globalAlpha = enemy.moveMode === 'ground' ? 0.34 : 0.22;
    const shadowY = drawY + enemy.hitboxRadius + (enemy.moveMode === 'ground' ? 1 : 5);
    const halfW = Math.max(5, Math.round(enemy.hitboxRadius * 0.72));
    ctx.fillRect(drawX - halfW, shadowY, halfW * 2, 2);
    ctx.restore();
  }

  private drawAbilityAura(
    ctx: CanvasRenderingContext2D,
    drawX: number,
    drawY: number,
    enemy: PossessableEnemySnapshot,
    timeSec: number,
  ): void {
    if (enemy.abilityActiveRemainingSec <= 0) {
      return;
    }
    const palette = POSSESSION_ARCHETYPE_PALETTES[enemy.archetype];
    const pulse = (Math.sin(timeSec * 14) + 1) * 0.5;
    const radius = enemy.hitboxRadius + 4 + pulse * 4;
    ctx.save();
    ctx.strokeStyle = palette.aura;
    ctx.lineWidth = enemy.archetype === 'ResonanceBot' ? 2 : 1.5;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.arc(drawX, drawY, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawShieldSphereArc(
    ctx: CanvasRenderingContext2D,
    drawX: number,
    drawY: number,
    enemy: PossessableEnemySnapshot,
  ): void {
    const inRecovery = enemy.shieldRecoveryRemainingSec > 0;
    const domeActive = enemy.abilityActiveRemainingSec > 0;
    const halfArc = ((SHIELD_SPHERE_GUARD_ARC_DEG * 0.5) * Math.PI) / 180;
    const centerAngle = enemy.facing === 1 ? 0 : Math.PI;
    const startAngle = domeActive ? 0 : centerAngle - halfArc;
    const endAngle = domeActive ? Math.PI * 2 : centerAngle + halfArc;

    ctx.save();
    ctx.strokeStyle = domeActive
      ? POSSESSION_RING_HEALTHY_COLOR
      : inRecovery
        ? POSSESSION_IMMUNITY_RING_COLOR
        : HERO_PALETTE.flameGold;
    ctx.lineWidth = domeActive ? 2.5 : 1.5;
    ctx.globalAlpha = inRecovery ? 0.35 : domeActive ? 0.85 : 0.65;
    if (inRecovery) {
      ctx.setLineDash([2, 2]);
    }
    ctx.beginPath();
    ctx.arc(drawX, drawY, enemy.hitboxRadius + 3.5, startAngle, endAngle);
    ctx.stroke();
    ctx.restore();
  }

  private drawMountedHat(
    ctx: CanvasRenderingContext2D,
    mountX: number,
    mountY: number,
    facing: 1 | -1,
    hatRenderer: HeroSpriteRenderer | null,
  ): void {
    if (hatRenderer) {
      hatRenderer.drawDetachedHat(ctx, mountX, mountY, {
        facing,
        spinAngleRad: 0,
        showGlint: false,
      });
      return;
    }
    const fallback = this.getFallbackHatCanvas();
    if (!fallback) {
      return;
    }
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      fallback,
      mountX - Math.floor(fallback.width * 0.5),
      mountY - Math.floor(fallback.height * 0.5),
    );
    ctx.restore();
  }

  private drawCountdownRingGauge(
    ctx: CanvasRenderingContext2D,
    drawX: number,
    drawY: number,
    enemy: PossessableEnemySnapshot,
    possession: PossessionSnapshot,
    timeSec: number,
  ): void {
    const fraction =
      possession.active && possession.enemyId === enemy.id
        ? clamp01(possession.progressFraction)
        : 1;
    const remaining =
      possession.active && possession.enemyId === enemy.id
        ? possession.remainingSec
        : 10;
    const radius = enemy.hitboxRadius + POSSESSION_RING_RADIUS_PADDING;
    const startAngle = -Math.PI * 0.5;
    const endAngle = startAngle + Math.PI * 2 * fraction;

    let ringColor = POSSESSION_RING_HEALTHY_COLOR;
    if (remaining <= POSSESSION_LOW_TIME_THRESHOLD_SEC) {
      const pulse = Math.floor(timeSec * 8) % 2 === 0;
      ringColor = pulse ? POSSESSION_RING_URGENT_COLOR : POSSESSION_RING_WARN_COLOR;
    } else if (remaining <= POSSESSION_MID_TIME_THRESHOLD_SEC) {
      ringColor = POSSESSION_RING_MID_COLOR;
    }

    ctx.save();
    ctx.lineCap = 'butt';
    ctx.strokeStyle = POSSESSION_OUTLINE_COLOR;
    ctx.lineWidth = 4;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(drawX, drawY, radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = POSSESSION_RING_BACKING_COLOR;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.arc(drawX, drawY, radius, 0, Math.PI * 2);
    ctx.stroke();

    if (fraction > 0.005) {
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.96;
      ctx.beginPath();
      ctx.arc(drawX, drawY, radius, startAngle, endAngle);
      ctx.stroke();
    }

    ctx.fillStyle = POSSESSION_STUN_STAR_COLOR;
    ctx.fillRect(drawX - 1, snapCoord(drawY - radius) - 1, 2, 2);
    ctx.restore();
  }

  private drawImmunityStunVisual(
    ctx: CanvasRenderingContext2D,
    drawX: number,
    drawY: number,
    enemy: PossessableEnemySnapshot,
    timeSec: number,
  ): void {
    const fraction = clamp01(enemy.possessionImmunitySec / POSSESSION_IMMUNITY_SEC);
    const ringRadius = enemy.hitboxRadius + 4;
    const startAngle = -Math.PI * 0.5;
    const endAngle = startAngle + Math.PI * 2 * fraction;

    ctx.save();
    ctx.strokeStyle = POSSESSION_OUTLINE_COLOR;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.arc(drawX, drawY, ringRadius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = POSSESSION_IMMUNITY_RING_COLOR;
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.arc(drawX, drawY, ringRadius, startAngle, endAngle);
    ctx.stroke();

    const orbitY = drawY - enemy.hitboxRadius - 6;
    for (let s = 0; s < POSSESSION_STUN_STAR_COUNT; s += 1) {
      const angle = timeSec * 6.2 + (s * Math.PI * 2) / POSSESSION_STUN_STAR_COUNT;
      const sx = snapCoord(drawX + Math.cos(angle) * 7);
      const sy = snapCoord(orbitY + Math.sin(angle) * 2.5);
      ctx.fillStyle = POSSESSION_OUTLINE_COLOR;
      ctx.fillRect(sx - 2, sy - 2, 4, 4);
      ctx.fillStyle = s % 2 === 0 ? POSSESSION_STUN_STAR_COLOR : HERO_PALETTE.flameGold;
      ctx.fillRect(sx - 1, sy - 1, 2, 2);
    }
    ctx.restore();
  }

  private drawVesselHpBar(
    ctx: CanvasRenderingContext2D,
    centerX: number,
    topY: number,
    enemy: PossessableEnemySnapshot,
  ): void {
    const width = 20;
    const leftX = snapCoord(centerX - width * 0.5);
    const y = snapCoord(topY);
    const ratio = enemy.maxHp > 0 ? clamp01(enemy.hp / enemy.maxHp) : 0;
    const fillW = Math.round((width - 2) * ratio);

    ctx.save();
    ctx.fillStyle = POSSESSION_OUTLINE_COLOR;
    ctx.fillRect(leftX, y, width, 4);
    ctx.fillStyle = POSSESSION_RING_BACKING_COLOR;
    ctx.fillRect(leftX + 1, y + 1, width - 2, 2);
    if (fillW > 0) {
      ctx.fillStyle = enemy.possessed ? '#6AB04C' : '#E07A5F';
      ctx.fillRect(leftX + 1, y + 1, fillW, 2);
    }
    ctx.restore();
  }
}

export function createPossessionRenderer(
  options?: PossessionRendererOptions,
): PossessionRenderer {
  return new PossessionRenderer(options);
}
