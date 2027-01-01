import { VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from '../../ui/theme';
import type { CameraSnapshot } from '../core/Camera';
import { engineEventBus } from '../core/EventBus';
import type { EventBus, UnsubscribeFn } from '../core/EventBus';
import type { HeroEntity, SolidGroundPad } from '../entities/HeroEntity';
import {
  COMBAT_KNOCKOUT_FADE_SEC,
  COMBAT_REPAIR_CHANNEL_SEC,
} from '../mechanics/CombatPrimitives';
import type {
  CombatParryFlash,
  CombatStrikeSweep,
  CombatSystemSnapshot,
} from '../mechanics/CombatPrimitives';

export const MAX_COMBAT_BURST_RINGS = 6;
export const COMBAT_RING_DURATION_SEC = 0.34;

export const COMBAT_RENDER_PALETTE = Object.freeze({
  outlineIndigo: '#1A1E33',
  fadeIndigo: '#14182B',
  windLight: '#CAF0F8',
  windMid: '#72EFDD',
  windShadow: '#354F73',
  goldLight: '#FFF3B0',
  goldMid: '#FFD166',
  goldShadow: '#B54834',
  healLight: '#B7E4C7',
  healMid: '#6AB04C',
  healShadow: '#224833',
  sanctuaryLight: '#F6E7CB',
  sanctuaryMid: '#48CAE4',
  sanctuaryShadow: '#284B63',
});

export interface CombatRendererOptions {
  eventBus?: EventBus | null;
}

export interface CombatRenderContext {
  readonly combat: CombatSystemSnapshot;
  readonly hero?: Pick<HeroEntity, 'x' | 'y' | 'facing'> | null;
  readonly camera?: CameraSnapshot | null;
  readonly activeSanctuaryPad?: SolidGroundPad | null;
  readonly isHeroOnSanctuaryPad?: boolean;
  readonly paused?: boolean;
  readonly elapsedSec?: number;
}

export interface CombatRendererSnapshot {
  readonly spritesWarmed: boolean;
  readonly activeHealBurstCount: number;
  readonly activeParryBurstCount: number;
}

interface RingEffect {
  active: boolean;
  x: number;
  y: number;
  ageSec: number;
  maxAgeSec: number;
  maxRadius: number;
  kind: 'heal' | 'parry';
}

const PARRY_CREST_GRID: readonly string[] = [
  '....o....',
  '...oHo...',
  '..oHGHo..',
  '.oHGWGGo.',
  'oHGGWGHHo',
  '.oHGWGGo.',
  '..oHGHo..',
  '...oHo...',
  '....o....',
];

const HEAL_CROSS_GRID: readonly string[] = [
  '..oHo..',
  '..oMo..',
  'oHoHoHo',
  'oMMMMMo',
  'oHoHoHo',
  '..oMo..',
  '..oSo..',
];

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return value < min ? min : value > max ? max : value;
}

function createRingSlot(): RingEffect {
  return {
    active: false,
    x: 0,
    y: 0,
    ageSec: 0,
    maxAgeSec: COMBAT_RING_DURATION_SEC,
    maxRadius: 22,
    kind: 'heal',
  };
}

function bakePixelGrid(
  grid: readonly string[],
  palette: Readonly<Record<string, string>>,
): HTMLCanvasElement | null {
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
  for (let py = 0; py < height; py += 1) {
    const row = grid[py];
    for (let px = 0; px < row.length; px += 1) {
      const ch = row[px];
      const color = palette[ch];
      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(px, py, 1, 1);
      }
    }
  }
  return canvas;
}

function drawPixelRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  lightColor: string,
  midColor: string,
  shadowColor: string,
  alpha: number,
  stepCount: number,
): void {
  if (alpha <= 0.02 || radius < 2) {
    return;
  }
  const rx = Math.round(cx);
  const ry = Math.round(cy);
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  for (let i = 0; i < stepCount; i += 1) {
    const angle = (i / stepCount) * Math.PI * 2;
    const px = Math.round(rx + Math.cos(angle) * radius);
    const py = Math.round(ry + Math.sin(angle) * radius);
    ctx.fillStyle = COMBAT_RENDER_PALETTE.outlineIndigo;
    ctx.fillRect(px - 1, py - 1, 3, 3);
    ctx.fillStyle = i % 3 === 0 ? lightColor : i % 2 === 0 ? midColor : shadowColor;
    ctx.fillRect(px, py, 2, 2);
  }
  ctx.restore();
}

export class CombatRenderer {
  private readonly eventBus: EventBus | null;
  private readonly unsubscribers: UnsubscribeFn[] = [];
  private readonly rings: RingEffect[];
  private parryCrestSprite: HTMLCanvasElement | null = null;
  private healCrossSprite: HTMLCanvasElement | null = null;
  private spritesWarmed = false;
  private lastHeroX = 0;
  private lastHeroY = 0;
  private hasHeroPosition = false;

  constructor(options: CombatRendererOptions = {}) {
    this.eventBus = options.eventBus === undefined ? engineEventBus : options.eventBus;
    this.rings = Array.from({ length: MAX_COMBAT_BURST_RINGS }, createRingSlot);
    this.bindEvents();
  }

  public warmDefaultSprites(): void {
    if (this.spritesWarmed) {
      return;
    }
    this.parryCrestSprite = bakePixelGrid(PARRY_CREST_GRID, {
      o: COMBAT_RENDER_PALETTE.outlineIndigo,
      H: COMBAT_RENDER_PALETTE.goldLight,
      G: COMBAT_RENDER_PALETTE.goldMid,
      W: COMBAT_RENDER_PALETTE.sanctuaryLight,
    });
    this.healCrossSprite = bakePixelGrid(HEAL_CROSS_GRID, {
      o: COMBAT_RENDER_PALETTE.outlineIndigo,
      H: COMBAT_RENDER_PALETTE.healLight,
      M: COMBAT_RENDER_PALETTE.healMid,
      S: COMBAT_RENDER_PALETTE.healShadow,
    });
    this.spritesWarmed = true;
  }

  public update(dt: number): void {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    if (safeDt <= 0) {
      return;
    }
    for (let i = 0; i < this.rings.length; i += 1) {
      const ring = this.rings[i];
      if (!ring.active) {
        continue;
      }
      ring.ageSec += safeDt;
      if (ring.ageSec >= ring.maxAgeSec) {
        ring.active = false;
      }
    }
  }

  public triggerHealBurst(x: number, y: number): void {
    this.spawnRing('heal', x, y, 24, COMBAT_RING_DURATION_SEC);
  }

  public triggerParryBurst(x: number, y: number): void {
    this.spawnRing('parry', x, y, 28, COMBAT_RING_DURATION_SEC);
  }

  public render(ctx: CanvasRenderingContext2D, context: CombatRenderContext): void {
    this.warmDefaultSprites();
    const { combat } = context;
    const heroX = context.hero ? context.hero.x : combat.heroHitbox.x;
    const heroY = context.hero ? context.hero.y : combat.heroHitbox.y;
    this.lastHeroX = heroX;
    this.lastHeroY = heroY;
    this.hasHeroPosition = true;
    const elapsedSec = context.elapsedSec ?? 0;

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    if (context.activeSanctuaryPad) {
      this.drawSanctuaryPadAura(
        ctx,
        context.activeSanctuaryPad,
        Boolean(context.isHeroOnSanctuaryPad),
        elapsedSec,
      );
    }
    if (combat.activeSweep) {
      this.drawStrikeSweep(ctx, combat.activeSweep);
    }
    if (combat.parryFlash) {
      this.drawParryFlash(ctx, combat.parryFlash);
    }
    if (combat.isHealing) {
      this.drawRepairChannelRing(ctx, heroX, heroY, combat.healChannelRemainingSec, elapsedSec);
    }
    this.drawPooledRings(ctx);
    if (combat.isInvulnerable && !combat.isKnockedOut) {
      const pulse = 0.35 + 0.25 * Math.sin(elapsedSec * 28);
      drawPixelRing(
        ctx,
        heroX,
        heroY,
        10,
        COMBAT_RENDER_PALETTE.windLight,
        COMBAT_RENDER_PALETTE.sanctuaryMid,
        COMBAT_RENDER_PALETTE.windShadow,
        pulse,
        10,
      );
    }
    if (combat.isKnockedOut) {
      this.drawKnockoutVeil(ctx, combat.knockoutRemainingSec, heroX, heroY, context.camera ?? null);
    }

    ctx.restore();
  }

  public getSnapshot(): CombatRendererSnapshot {
    let activeHealBurstCount = 0;
    let activeParryBurstCount = 0;
    for (let i = 0; i < this.rings.length; i += 1) {
      const ring = this.rings[i];
      if (!ring.active) {
        continue;
      }
      if (ring.kind === 'heal') {
        activeHealBurstCount += 1;
      } else {
        activeParryBurstCount += 1;
      }
    }
    return {
      spritesWarmed: this.spritesWarmed,
      activeHealBurstCount,
      activeParryBurstCount,
    };
  }

  public clear(): void {
    for (let i = 0; i < this.rings.length; i += 1) {
      this.rings[i].active = false;
    }
  }

  public destroy(): void {
    while (this.unsubscribers.length > 0) {
      const unsub = this.unsubscribers.pop();
      unsub?.();
    }
    this.clear();
    this.parryCrestSprite = null;
    this.healCrossSprite = null;
    this.spritesWarmed = false;
  }

  private spawnRing(
    kind: 'heal' | 'parry',
    x: number,
    y: number,
    maxRadius: number,
    maxAgeSec: number,
  ): void {
    let slot = this.rings.find((item) => !item.active) ?? this.rings[0];
    if (slot.active) {
      for (let i = 1; i < this.rings.length; i += 1) {
        if (this.rings[i].ageSec > slot.ageSec) {
          slot = this.rings[i];
        }
      }
    }
    slot.active = true;
    slot.kind = kind;
    slot.x = Number.isFinite(x) ? x : 0;
    slot.y = Number.isFinite(y) ? y : 0;
    slot.ageSec = 0;
    slot.maxAgeSec = Math.max(0.05, maxAgeSec);
    slot.maxRadius = Math.max(8, maxRadius);
  }

  private drawStrikeSweep(ctx: CanvasRenderingContext2D, sweep: CombatStrikeSweep): void {
    const progress = clamp(
      1 - sweep.remainingSec / Math.max(0.01, sweep.durationSec),
      0,
      1,
    );
    const alpha = clamp(1.15 - progress * 0.85, 0.2, 1);
    const baseAngle = Math.atan2(sweep.dirY, sweep.dirX);
    const isHeavy = sweep.kind === 'strike2';
    const isPogo = sweep.kind === 'pogo';
    const arcSpan = isHeavy ? Math.PI * 0.96 : isPogo ? Math.PI * 0.82 : Math.PI * 0.72;
    const samples = isHeavy ? 15 : 11;
    const radius = Math.max(9, sweep.radius + progress * (isHeavy ? 4 : 2));
    const cx = Math.round(sweep.x - sweep.dirX * 3);
    const cy = Math.round(sweep.y - sweep.dirY * 3);

    const light = sweep.parryActive
      ? COMBAT_RENDER_PALETTE.goldLight
      : COMBAT_RENDER_PALETTE.windLight;
    const mid = isHeavy
      ? COMBAT_RENDER_PALETTE.goldMid
      : COMBAT_RENDER_PALETTE.windMid;
    const shadow = isHeavy
      ? COMBAT_RENDER_PALETTE.goldShadow
      : COMBAT_RENDER_PALETTE.windShadow;

    ctx.save();
    ctx.globalAlpha = alpha;
    for (let i = 0; i < samples; i += 1) {
      const u = samples > 1 ? i / (samples - 1) : 0.5;
      const angle = baseAngle - arcSpan * 0.5 + arcSpan * u;
      const taper = Math.sin(u * Math.PI);
      const thick = taper > 0.55 ? 4 : taper > 0.25 ? 3 : 2;
      const rOuter = radius + taper * 2;
      const rInner = Math.max(4, rOuter - thick);
      const pxOut = Math.round(cx + Math.cos(angle) * rOuter);
      const pyOut = Math.round(cy + Math.sin(angle) * rOuter);
      const pxMid = Math.round(cx + Math.cos(angle) * ((rOuter + rInner) * 0.5));
      const pyMid = Math.round(cy + Math.sin(angle) * ((rOuter + rInner) * 0.5));
      const pxIn = Math.round(cx + Math.cos(angle) * rInner);
      const pyIn = Math.round(cy + Math.sin(angle) * rInner);

      ctx.fillStyle = COMBAT_RENDER_PALETTE.outlineIndigo;
      ctx.fillRect(pxOut - 1, pyOut - 1, 3, 3);
      ctx.fillStyle = shadow;
      ctx.fillRect(pxIn, pyIn, 2, 2);
      ctx.fillStyle = mid;
      ctx.fillRect(pxMid, pyMid, 2, 2);
      ctx.fillStyle = light;
      ctx.fillRect(pxOut, pyOut, 2, 2);
    }
    if (isPogo) {
      for (let p = -1; p <= 1; p += 1) {
        const pipX = Math.round(sweep.x + p * 5);
        const pipY = Math.round(sweep.y + radius - 2 + Math.abs(p));
        ctx.fillStyle = COMBAT_RENDER_PALETTE.outlineIndigo;
        ctx.fillRect(pipX - 1, pipY - 1, 3, 3);
        ctx.fillStyle = COMBAT_RENDER_PALETTE.goldLight;
        ctx.fillRect(pipX, pipY, 1, 2);
      }
    }
    ctx.restore();
  }

  private drawParryFlash(ctx: CanvasRenderingContext2D, flash: CombatParryFlash): void {
    const progress = clamp(
      1 - flash.remainingSec / Math.max(0.01, flash.durationSec),
      0,
      1,
    );
    const radius = 8 + progress * 22;
    const alpha = clamp(1 - progress * 0.75, 0.15, 1);
    drawPixelRing(
      ctx,
      flash.x,
      flash.y,
      radius,
      COMBAT_RENDER_PALETTE.goldLight,
      COMBAT_RENDER_PALETTE.goldMid,
      COMBAT_RENDER_PALETTE.goldShadow,
      alpha,
      16,
    );
    if (this.parryCrestSprite) {
      ctx.save();
      ctx.globalAlpha = clamp(1 - progress * 0.85, 0.2, 1);
      ctx.drawImage(this.parryCrestSprite, Math.round(flash.x - 4), Math.round(flash.y - 4));
      ctx.restore();
    }
  }

  private drawRepairChannelRing(
    ctx: CanvasRenderingContext2D,
    heroX: number,
    heroY: number,
    remainingSec: number,
    elapsedSec: number,
  ): void {
    const progress = clamp(1 - remainingSec / COMBAT_REPAIR_CHANNEL_SEC, 0, 1);
    const pipCount = 12;
    const filledPips = Math.max(1, Math.ceil(progress * pipCount));
    const radius = 13;
    const cx = Math.round(heroX);
    const cy = Math.round(heroY);

    ctx.save();
    for (let i = 0; i < pipCount; i += 1) {
      const angle = -Math.PI * 0.5 + (i / pipCount) * Math.PI * 2;
      const px = Math.round(cx + Math.cos(angle) * radius);
      const py = Math.round(cy + Math.sin(angle) * radius);
      ctx.fillStyle = COMBAT_RENDER_PALETTE.outlineIndigo;
      ctx.fillRect(px - 1, py - 1, 3, 3);
      if (i < filledPips) {
        ctx.fillStyle =
          i === filledPips - 1 ? COMBAT_RENDER_PALETTE.healLight : COMBAT_RENDER_PALETTE.healMid;
      } else {
        ctx.fillStyle = COMBAT_RENDER_PALETTE.healShadow;
      }
      ctx.fillRect(px, py, 2, 2);
    }
    if (this.healCrossSprite) {
      const bob = Math.round(Math.sin(elapsedSec * 12) * 2);
      ctx.drawImage(this.healCrossSprite, cx - 3, cy - 17 + bob);
    }
    ctx.restore();
  }

  private drawSanctuaryPadAura(
    ctx: CanvasRenderingContext2D,
    pad: SolidGroundPad,
    heroOnPad: boolean,
    elapsedSec: number,
  ): void {
    const pulse = 0.45 + 0.35 * Math.sin(elapsedSec * 3.5);
    const midX = Math.round(pad.x + pad.width * 0.5);
    const topY = Math.round(pad.y);
    ctx.save();
    ctx.globalAlpha = heroOnPad ? 0.9 : pulse;
    const halfSpan = Math.min(24, Math.round(pad.width * 0.25));
    for (let dx = -halfSpan; dx <= halfSpan; dx += 8) {
      const rx = midX + dx;
      ctx.fillStyle = COMBAT_RENDER_PALETTE.outlineIndigo;
      ctx.fillRect(rx - 2, topY - 2, 4, 3);
      ctx.fillStyle = heroOnPad
        ? COMBAT_RENDER_PALETTE.goldMid
        : COMBAT_RENDER_PALETTE.sanctuaryMid;
      ctx.fillRect(rx - 1, topY - 1, 2, 1);
    }
    ctx.fillStyle = heroOnPad
      ? COMBAT_RENDER_PALETTE.goldLight
      : COMBAT_RENDER_PALETTE.sanctuaryLight;
    ctx.fillRect(midX - 2, topY - 2, 4, 2);
    ctx.restore();
  }

  private drawPooledRings(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < this.rings.length; i += 1) {
      const ring = this.rings[i];
      if (!ring.active) {
        continue;
      }
      const t = clamp(ring.ageSec / ring.maxAgeSec, 0, 1);
      const radius = 6 + t * ring.maxRadius;
      const alpha = clamp(1 - t, 0, 1);
      if (ring.kind === 'heal') {
        drawPixelRing(
          ctx,
          ring.x,
          ring.y,
          radius,
          COMBAT_RENDER_PALETTE.healLight,
          COMBAT_RENDER_PALETTE.healMid,
          COMBAT_RENDER_PALETTE.healShadow,
          alpha,
          12,
        );
      } else {
        drawPixelRing(
          ctx,
          ring.x,
          ring.y,
          radius,
          COMBAT_RENDER_PALETTE.goldLight,
          COMBAT_RENDER_PALETTE.goldMid,
          COMBAT_RENDER_PALETTE.goldShadow,
          alpha,
          14,
        );
      }
    }
  }

  private drawKnockoutVeil(
    ctx: CanvasRenderingContext2D,
    knockoutRemainingSec: number,
    heroX: number,
    heroY: number,
    camera: CameraSnapshot | null,
  ): void {
    const t = clamp(1 - knockoutRemainingSec / Math.max(0.05, COMBAT_KNOCKOUT_FADE_SEC), 0, 1);
    const veilX = camera ? Math.round(camera.drawX - 4) : 0;
    const veilY = camera ? Math.round(camera.drawY - 4) : 0;
    const veilW = camera ? Math.ceil(camera.viewWidth + 8) : VIRTUAL_WIDTH;
    const veilH = camera ? Math.ceil(camera.viewHeight + 8) : VIRTUAL_HEIGHT;
    ctx.save();
    ctx.globalAlpha = clamp(0.2 + t * 0.62, 0.2, 0.82);
    ctx.fillStyle = COMBAT_RENDER_PALETTE.fadeIndigo;
    ctx.fillRect(veilX, veilY, veilW, veilH);
    if (this.healCrossSprite) {
      ctx.globalAlpha = clamp(0.9 - t * 0.3, 0.4, 0.95);
      ctx.drawImage(this.healCrossSprite, Math.round(heroX - 3), Math.round(heroY - 12));
    }
    ctx.restore();
  }

  private bindEvents(): void {
    if (!this.eventBus) {
      return;
    }
    this.unsubscribers.push(
      this.eventBus.on('player:healed', (payload) => {
        if (payload.amount > 0 && this.hasHeroPosition) {
          this.triggerHealBurst(this.lastHeroX, this.lastHeroY);
        }
      }),
    );
  }
}

export function createCombatRenderer(options?: CombatRendererOptions): CombatRenderer {
  return new CombatRenderer(options);
}
