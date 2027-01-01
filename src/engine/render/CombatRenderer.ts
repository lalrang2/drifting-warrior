import { VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from '../../ui/theme';
import type { Camera, CameraSnapshot } from '../core/Camera';
import type { SolidGroundPad } from '../entities/HeroEntity';
import {
  COMBAT_KNOCKOUT_FADE_SEC,
  COMBAT_REPAIR_CHANNEL_SEC,
} from '../mechanics/CombatPrimitives';
import type {
  CombatAttackKind,
  CombatSystemSnapshot,
  CombatTarget,
} from '../mechanics/CombatPrimitives';

export const COMBAT_RENDER_PALETTE = Object.freeze({
  outline: '#1A1E33',
  fadeBg: '#14182B',
  windLight: '#F6E7CB',
  windMid: '#90E0EF',
  windShadow: '#48CAE4',
  pogoLight: '#FFF3B0',
  pogoMid: '#72EFDD',
  pogoShadow: '#3A6EA5',
  parryLight: '#FFF3B0',
  parryMid: '#FFD166',
  parryShadow: '#FF9F1C',
  repairLight: '#F6E7CB',
  repairMid: '#6AB04C',
  repairShadow: '#224833',
  padLight: '#E8D8B0',
  padMid: '#5CA4A9',
  padShadow: '#2B3359',
  hitboxHero: '#72EFDD',
  hitboxEnemy: '#E07A5F',
  hitboxEnemyAttack: '#FFD166',
  hitboxSweep: '#FFD166',
});

export interface CombatRendererOptions {
  showHitboxes?: boolean;
}

export interface CombatRenderContext {
  combat: CombatSystemSnapshot;
  heroX: number;
  heroY: number;
  heroFacing: 1 | -1;
  sanctuaryPad?: SolidGroundPad | null;
  targets?: readonly CombatTarget[];
  camera?: Camera | CameraSnapshot | null;
  elapsedSec?: number;
  paused?: boolean;
  showHitboxes?: boolean;
  viewportWidth?: number;
  viewportHeight?: number;
}

export interface CombatRendererSnapshot {
  atlasesBaked: boolean;
  showHitboxes: boolean;
  lastSweepRenderedId: number | null;
  lastKnockoutAlpha: number;
  lastRepairProgress: number;
}

export type CombatPixelGrid = readonly string[];

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function snapCoord(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const rounded = Math.round(value);
  return rounded === 0 ? 0 : rounded;
}

function buildArcGrid(size: number, innerR: number, outerR: number): CombatPixelGrid {
  const center = (size - 1) * 0.5;
  const raw: string[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => '.'),
  );

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = x - center;
      const dy = y - center;
      const dist = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      if (Math.abs(angle) <= 1.22 && dx >= -2 && dist >= innerR && dist <= outerR) {
        const t = (dist - innerR) / Math.max(1, outerR - innerR);
        if (t > 0.62) {
          raw[y][x] = 'L';
        } else if (t > 0.28) {
          raw[y][x] = 'M';
        } else {
          raw[y][x] = 'S';
        }
      }
    }
  }

  const out: string[][] = raw.map((row) => [...row]);
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (raw[y][x] !== '.') {
        continue;
      }
      for (let d = 0; d < dirs.length; d += 1) {
        const nx = x + dirs[d][0];
        const ny = y + dirs[d][1];
        if (nx >= 0 && nx < size && ny >= 0 && ny < size && raw[ny][nx] !== '.') {
          out[y][x] = 'O';
          break;
        }
      }
    }
  }
  return out.map((row) => row.join(''));
}

function bakeGridToCanvas(
  grid: CombatPixelGrid,
  colors: Record<string, string>,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const height = grid.length;
  const width = grid[0]?.length ?? 0;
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
      const ch = row[x];
      const fill = colors[ch];
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return canvas;
}

function drawPixelCircleRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string,
  dashed = false,
): void {
  const r = Math.max(2, Math.round(radius));
  const steps = Math.max(12, r * 6);
  const ox = snapCoord(cx);
  const oy = snapCoord(cy);
  ctx.fillStyle = color;
  let lastX = Number.NaN;
  let lastY = Number.NaN;
  for (let i = 0; i < steps; i += 1) {
    if (dashed && Math.floor((i / steps) * 16) % 2 === 1) {
      continue;
    }
    const angle = (i / steps) * Math.PI * 2;
    const px = ox + Math.round(Math.cos(angle) * r);
    const py = oy + Math.round(Math.sin(angle) * r);
    if (px !== lastX || py !== lastY) {
      ctx.fillRect(px, py, 1, 1);
      lastX = px;
      lastY = py;
    }
  }
}

export class CombatRenderer {
  private showHitboxes: boolean;
  private atlasesBaked = false;
  private elapsedSec = 0;
  private lastSweepRenderedId: number | null = null;
  private lastKnockoutAlpha = 0;
  private lastRepairProgress = 0;

  private strike1Sprite: HTMLCanvasElement | null = null;
  private strike2Sprite: HTMLCanvasElement | null = null;
  private pogoSprite: HTMLCanvasElement | null = null;

  constructor(options: CombatRendererOptions = {}) {
    this.showHitboxes = options.showHitboxes ?? true;
  }

  public setShowHitboxes(enabled: boolean): void {
    this.showHitboxes = Boolean(enabled);
  }

  public warmSprites(): boolean {
    if (this.atlasesBaked) {
      return true;
    }
    this.strike1Sprite = bakeGridToCanvas(buildArcGrid(28, 7, 12), {
      O: COMBAT_RENDER_PALETTE.outline,
      L: COMBAT_RENDER_PALETTE.windLight,
      M: COMBAT_RENDER_PALETTE.windMid,
      S: COMBAT_RENDER_PALETTE.windShadow,
    });
    this.strike2Sprite = bakeGridToCanvas(buildArcGrid(32, 8, 14), {
      O: COMBAT_RENDER_PALETTE.outline,
      L: COMBAT_RENDER_PALETTE.windLight,
      M: COMBAT_RENDER_PALETTE.parryMid,
      S: COMBAT_RENDER_PALETTE.windShadow,
    });
    this.pogoSprite = bakeGridToCanvas(buildArcGrid(26, 6, 11), {
      O: COMBAT_RENDER_PALETTE.outline,
      L: COMBAT_RENDER_PALETTE.pogoLight,
      M: COMBAT_RENDER_PALETTE.pogoMid,
      S: COMBAT_RENDER_PALETTE.pogoShadow,
    });
    this.atlasesBaked = Boolean(
      this.strike1Sprite || this.strike2Sprite || this.pogoSprite,
    );
    return this.atlasesBaked;
  }

  public update(dt: number): void {
    if (Number.isFinite(dt) && dt > 0) {
      this.elapsedSec += Math.min(dt, 0.1);
    }
  }

  public render(
    ctx: CanvasRenderingContext2D,
    context: CombatRenderContext,
  ): void {
    this.renderWorld(ctx, context);
  }

  public renderWorld(
    ctx: CanvasRenderingContext2D,
    context: CombatRenderContext,
  ): void {
    this.warmSprites();
    const timeSec = context.elapsedSec ?? this.elapsedSec;
    ctx.save();
    ctx.imageSmoothingEnabled = false;

    if (context.sanctuaryPad) {
      this.drawSanctuaryPadAura(ctx, context.sanctuaryPad, context.heroX, context.heroY, timeSec);
    }

    const shouldShowHitboxes = context.showHitboxes ?? this.showHitboxes;
    if (shouldShowHitboxes) {
      this.drawReadableRoundHitboxes(ctx, context);
    }

    if (context.combat.activeSweep) {
      this.drawStrikeSweep(ctx, context.combat.activeSweep);
      this.lastSweepRenderedId = context.combat.activeSweep.id;
    } else {
      this.lastSweepRenderedId = null;
    }

    if (context.combat.parryFlash) {
      this.drawParryFlash(ctx, context.combat.parryFlash);
    }

    if (context.combat.isHealing) {
      this.drawRepairChannelGlow(ctx, context, timeSec);
    } else {
      this.lastRepairProgress = 0;
    }

    ctx.restore();
  }

  public renderScreenOverlay(
    ctx: CanvasRenderingContext2D,
    context: CombatRenderContext,
  ): void {
    const combat = context.combat;
    if (!combat.isKnockedOut) {
      this.lastKnockoutAlpha = 0;
      return;
    }
    const progress = clamp01(
      1 - combat.knockoutRemainingSec / COMBAT_KNOCKOUT_FADE_SEC,
    );
    const alpha = clamp01(progress * 0.92);
    this.lastKnockoutAlpha = alpha;
    const w = context.viewportWidth ?? VIRTUAL_WIDTH;
    const h = context.viewportHeight ?? VIRTUAL_HEIGHT;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = COMBAT_RENDER_PALETTE.fadeBg;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  public getSnapshot(): CombatRendererSnapshot {
    return {
      atlasesBaked: this.atlasesBaked,
      showHitboxes: this.showHitboxes,
      lastSweepRenderedId: this.lastSweepRenderedId,
      lastKnockoutAlpha: this.lastKnockoutAlpha,
      lastRepairProgress: this.lastRepairProgress,
    };
  }

  public destroy(): void {
    this.strike1Sprite = null;
    this.strike2Sprite = null;
    this.pogoSprite = null;
    this.atlasesBaked = false;
  }

  private drawSanctuaryPadAura(
    ctx: CanvasRenderingContext2D,
    pad: SolidGroundPad,
    heroX: number,
    heroY: number,
    timeSec: number,
  ): void {
    const px = snapCoord(pad.x);
    const py = snapCoord(pad.y);
    const pw = snapCoord(pad.width);
    const nearPad =
      heroX >= pad.x - 16 &&
      heroX <= pad.x + pad.width + 16 &&
      Math.abs(heroY - pad.y) <= 28;
    const pulse = 0.45 + 0.3 * Math.sin(timeSec * 3.4);

    ctx.save();
    ctx.globalAlpha = nearPad ? 0.92 : 0.62;
    ctx.fillStyle = COMBAT_RENDER_PALETTE.outline;
    ctx.fillRect(px + 2, py - 3, Math.max(4, pw - 4), 3);
    ctx.fillStyle = COMBAT_RENDER_PALETTE.padShadow;
    ctx.fillRect(px + 3, py - 2, Math.max(2, pw - 6), 2);
    ctx.fillStyle = nearPad
      ? COMBAT_RENDER_PALETTE.padLight
      : COMBAT_RENDER_PALETTE.padMid;
    ctx.fillRect(px + 4, py - 2, Math.max(2, pw - 8), 1);

    ctx.globalAlpha = pulse;
    ctx.fillStyle = COMBAT_RENDER_PALETTE.padLight;
    for (let i = 0; i < 4; i += 1) {
      const moteX = px + Math.round(((i + 0.5) / 4) * pw);
      const lift = Math.round(((timeSec * 14 + i * 4) % 10));
      ctx.fillRect(moteX, py - 4 - lift, 1, 2);
    }
    ctx.restore();
  }

  private drawReadableRoundHitboxes(
    ctx: CanvasRenderingContext2D,
    context: CombatRenderContext,
  ): void {
    const { combat, targets } = context;
    ctx.save();
    ctx.globalAlpha = combat.isInvulnerable ? 0.45 : 0.55;
    drawPixelCircleRing(
      ctx,
      combat.heroHitbox.x,
      combat.heroHitbox.y,
      combat.heroHitbox.radius + 1,
      COMBAT_RENDER_PALETTE.outline,
      true,
    );
    drawPixelCircleRing(
      ctx,
      combat.heroHitbox.x,
      combat.heroHitbox.y,
      combat.heroHitbox.radius,
      COMBAT_RENDER_PALETTE.hitboxHero,
      true,
    );

    if (targets) {
      for (let i = 0; i < targets.length; i += 1) {
        const t = targets[i];
        if (t.defeated || t.possessed) {
          continue;
        }
        ctx.globalAlpha = t.isAttacking ? 0.85 : 0.5;
        drawPixelCircleRing(
          ctx,
          t.x,
          t.y,
          t.hitboxRadius + 1,
          COMBAT_RENDER_PALETTE.outline,
          true,
        );
        drawPixelCircleRing(
          ctx,
          t.x,
          t.y,
          t.hitboxRadius,
          t.isAttacking
            ? COMBAT_RENDER_PALETTE.hitboxEnemyAttack
            : COMBAT_RENDER_PALETTE.hitboxEnemy,
          true,
        );
      }
    }

    if (combat.activeSweep) {
      ctx.globalAlpha = 0.45;
      drawPixelCircleRing(
        ctx,
        combat.activeSweep.x,
        combat.activeSweep.y,
        combat.activeSweep.radius,
        COMBAT_RENDER_PALETTE.hitboxSweep,
        true,
      );
    }
    ctx.restore();
  }

  private drawStrikeSweep(
    ctx: CanvasRenderingContext2D,
    sweep: NonNullable<CombatSystemSnapshot['activeSweep']>,
  ): void {
    const sprite = this.selectSweepSprite(sweep.kind);
    const progress = clamp01(1 - sweep.remainingSec / Math.max(0.01, sweep.durationSec));
    const scale = 0.9 + progress * 0.2;
    const alpha = clamp01(1 - progress * 0.65);
    const angle = Math.atan2(sweep.dirY, sweep.dirX);

    ctx.save();
    ctx.translate(snapCoord(sweep.x), snapCoord(sweep.y));
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;
    if (sprite) {
      ctx.drawImage(
        sprite,
        -Math.round(sprite.width * 0.5),
        -Math.round(sprite.height * 0.5),
      );
    } else {
      drawPixelCircleRing(
        ctx,
        0,
        0,
        sweep.radius,
        COMBAT_RENDER_PALETTE.outline,
      );
      drawPixelCircleRing(
        ctx,
        0,
        0,
        Math.max(2, sweep.radius - 1),
        sweep.kind === 'pogo'
          ? COMBAT_RENDER_PALETTE.pogoMid
          : COMBAT_RENDER_PALETTE.windMid,
      );
    }
    ctx.restore();
  }

  private selectSweepSprite(kind: CombatAttackKind): HTMLCanvasElement | null {
    if (kind === 'pogo') {
      return this.pogoSprite;
    }
    if (kind === 'strike2' || kind === 'hat') {
      return this.strike2Sprite;
    }
    return this.strike1Sprite;
  }

  private drawParryFlash(
    ctx: CanvasRenderingContext2D,
    parry: NonNullable<CombatSystemSnapshot['parryFlash']>,
  ): void {
    const progress = clamp01(1 - parry.remainingSec / Math.max(0.01, parry.durationSec));
    const r = Math.round(7 + progress * 15);
    const px = snapCoord(parry.x);
    const py = snapCoord(parry.y);

    ctx.save();
    ctx.globalAlpha = clamp01(1 - progress * 0.7);
    drawPixelCircleRing(ctx, px, py, r + 1, COMBAT_RENDER_PALETTE.outline);
    drawPixelCircleRing(ctx, px, py, r, COMBAT_RENDER_PALETTE.parryMid);
    drawPixelCircleRing(ctx, px, py, Math.max(3, r - 2), COMBAT_RENDER_PALETTE.parryLight);

    ctx.fillStyle = COMBAT_RENDER_PALETTE.parryLight;
    ctx.fillRect(px - r - 2, py - 1, 2, 2);
    ctx.fillRect(px + r + 1, py - 1, 2, 2);
    ctx.fillRect(px - 1, py - r - 2, 2, 2);
    ctx.fillRect(px - 1, py + r + 1, 2, 2);
    ctx.restore();
  }

  private drawRepairChannelGlow(
    ctx: CanvasRenderingContext2D,
    context: CombatRenderContext,
    timeSec: number,
  ): void {
    const progress = clamp01(
      1 - context.combat.healChannelRemainingSec / COMBAT_REPAIR_CHANNEL_SEC,
    );
    this.lastRepairProgress = progress;
    const cx = snapCoord(context.heroX);
    const cy = snapCoord(context.heroY);
    const radius = 12;
    const totalTicks = 16;
    const litTicks = Math.max(1, Math.round(progress * totalTicks));

    ctx.save();
    for (let i = 0; i < totalTicks; i += 1) {
      const angle = (i / totalTicks) * Math.PI * 2 - Math.PI * 0.5;
      const rx = cx + Math.round(Math.cos(angle) * radius);
      const ry = cy + Math.round(Math.sin(angle) * radius);
      ctx.fillStyle = COMBAT_RENDER_PALETTE.outline;
      ctx.fillRect(rx - 1, ry - 1, 3, 3);
      ctx.fillStyle =
        i < litTicks
          ? COMBAT_RENDER_PALETTE.repairLight
          : COMBAT_RENDER_PALETTE.repairShadow;
      ctx.fillRect(rx, ry, 1, 1);
    }
    ctx.fillStyle = COMBAT_RENDER_PALETTE.repairMid;
    for (let m = 0; m < 4; m += 1) {
      const mx = cx + Math.round(Math.cos(timeSec * 4 + m * 1.57) * 9);
      const my = cy + 6 - Math.round(((timeSec * 18 + m * 4) % 14));
      ctx.fillRect(mx, my, 1, 2);
    }
    ctx.restore();
  }
}

export function createCombatRenderer(
  options?: CombatRendererOptions,
): CombatRenderer {
  return new CombatRenderer(options);
}
