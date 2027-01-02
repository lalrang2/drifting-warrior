import { HERO_SPRITE_OFFSET_Y } from '../entities/HeroEntity';
import { SHIELD_AURA_WARD_RADIUS_PX } from '../mechanics/AncientArtsAbilities';
import type {
  AirDashAfterimage,
  AncientArtsAbilityRunner,
  ResonancePulseWave,
  ShieldAuraStateSnapshot,
} from '../mechanics/AncientArtsAbilities';
import type { HeroFacing } from './HeroSpriteRenderer';

export const AIR_DASH_SPRITE_SIZE = 24;
export const RESONANCE_NODE_SPRITE_SIZE = 7;
export const SHIELD_CREST_SPRITE_SIZE = 9;
export const SHIELD_SPARK_SPRITE_SIZE = 7;

export const ANCIENT_ARTS_PALETTE = Object.freeze({
  outline: '#1A1E33',
  resonanceHighlight: '#F6E7CB',
  resonanceLight: '#E0AAFF',
  resonanceMid: '#C77DFF',
  resonanceShadow: '#7B4FA2',
  resonanceRune: '#FFD166',
  dashHighlight: '#CAF0F8',
  dashMid: '#56CFE1',
  dashShadow: '#2E6F8E',
  dashCore: '#72EFDD',
  shieldGoldHighlight: '#FFF3B0',
  shieldGoldMid: '#FFD166',
  shieldTealMid: '#48CAE4',
  shieldTealShadow: '#2B5B78',
  shieldSparkCore: '#72EFDD',
});

export interface AncientArtsRenderHero {
  readonly x: number;
  readonly y: number;
  readonly facing?: HeroFacing;
}

export interface AncientArtsRenderContext {
  readonly runner?: AncientArtsAbilityRunner | null;
  readonly hero?: AncientArtsRenderHero | null;
  readonly waves?: readonly ResonancePulseWave[];
  readonly afterimages?: readonly AirDashAfterimage[];
  readonly shieldAura?: ShieldAuraStateSnapshot | null;
  readonly elapsedSec?: number;
}

export interface AncientArtsRendererSnapshot {
  readonly renderedWaveCount: number;
  readonly renderedAfterimageCount: number;
  readonly shieldWardRendered: boolean;
  readonly shieldFlashRendered: boolean;
  readonly offscreenCacheReady: boolean;
}

export interface AncientArtsRendererOptions {
  readonly enableBloomAccent?: boolean;
}

const AIR_DASH_BASE_GRID: readonly string[] = Object.freeze([
  '........................',
  '........OOOOOOOO........',
  '.......OHHHHHMMMO.......',
  '......OHHHMMMMMMMO......',
  '......OHMMCCCCCMSO......',
  '..OOOOOOOOOOOOOOOOOOOO..',
  '.OHHHHHHHHHMMMMMMMMSSSO.',
  '.OHHMMMMMMMMMMMMMMMMSSO.',
  '..OOOOOOSSSSSSSSOOOOOO..',
  '......OOHHHHHHHHOO......',
  '.....OHHHHMMMMMMMSO.....',
  '....OHHHMMMCCHMMSSSO....',
  '...OCHHHMMMMMMMMMSSSO...',
  '..OCCHHMMMMMMMMMMSSSO...',
  '...OCHHMMMMMMMMMMSSSO...',
  '....OHMMMMMMMMMMSSSO....',
  '....OMMMMMMMMMSSSSSO....',
  '.....OMMMMMMMSSSSSO.....',
  '.....OOMMMSSSSSSSOO.....',
  '......OOCCHOOCCSSOO.....',
  '.......OOCOO..OCOO......',
  '........OOO....OOO......',
  '........................',
  '........................',
]);

const RESONANCE_NODE_GRID: readonly string[] = Object.freeze([
  '..OOO..',
  '.OHGHO.',
  'OHMMMSO',
  'OGMHHMO',
  'OMMSSSO',
  '.OOMSO.',
  '..OOO..',
]);

const SHIELD_CREST_GRID: readonly string[] = Object.freeze([
  '..OOOOO..',
  '.OHGGGHO.',
  'OHGMMMGHO',
  'OGMHHHMGO',
  'OGMHMHMGO',
  'OGMSSSMGO',
  '.OGSSSGO.',
  '..OOGOO..',
  '...OOO...',
]);

const SHIELD_ABSORB_SPARK_GRID: readonly string[] = Object.freeze([
  '...O...',
  '..OHO..',
  '.OHGHO.',
  'OHMCMHO',
  '.OGMSO.',
  '..OSO..',
  '...O...',
]);

const RING_SCRATCH_SIZE = 256;
const RING_SCRATCH_HALF = RING_SCRATCH_SIZE / 2;
const WARD_SCRATCH_SIZE = 96;
const WARD_SCRATCH_HALF = WARD_SCRATCH_SIZE / 2;

function sanitizeFinite(value: number | undefined, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clampValue(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return value < min ? min : value > max ? max : value;
}

function snapPx(value: number): number {
  const rounded = Math.round(sanitizeFinite(value, 0));
  return rounded === 0 ? 0 : rounded;
}

function mirrorGridRows(rows: readonly string[]): string[] {
  return rows.map((row) => row.split('').reverse().join(''));
}

export function buildAirDashAfterimagePixelGrid(
  facing: HeroFacing = 1,
): readonly string[] {
  return facing === -1
    ? Object.freeze(mirrorGridRows(AIR_DASH_BASE_GRID))
    : AIR_DASH_BASE_GRID;
}

export function buildResonanceNodePixelGrid(): readonly string[] {
  return RESONANCE_NODE_GRID;
}

export function buildShieldCrestPixelGrid(): readonly string[] {
  return SHIELD_CREST_GRID;
}

export function buildShieldAbsorbSparkPixelGrid(): readonly string[] {
  return SHIELD_ABSORB_SPARK_GRID;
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

function prebakeGridToCanvas(
  grid: readonly string[],
  palette: Readonly<Record<string, string>>,
): HTMLCanvasElement | null {
  const height = grid.length;
  const width = height > 0 ? grid[0].length : 0;
  if (width <= 0 || height <= 0) {
    return null;
  }
  const canvas = createOffscreenCanvas(width, height);
  if (!canvas) {
    return null;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }
  ctx.imageSmoothingEnabled = false;
  for (let y = 0; y < height; y += 1) {
    const row = grid[y];
    for (let x = 0; x < row.length; x += 1) {
      const token = row[x];
      if (token === '.') {
        continue;
      }
      const color = palette[token];
      if (!color) {
        continue;
      }
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return canvas;
}

function drawGridFallback(
  ctx: CanvasRenderingContext2D,
  grid: readonly string[],
  palette: Readonly<Record<string, string>>,
  originX: number,
  originY: number,
): void {
  const sx = snapPx(originX);
  const sy = snapPx(originY);
  for (let y = 0; y < grid.length; y += 1) {
    const row = grid[y];
    for (let x = 0; x < row.length; x += 1) {
      const token = row[x];
      if (token === '.') {
        continue;
      }
      const color = palette[token];
      if (!color) {
        continue;
      }
      ctx.fillStyle = color;
      ctx.fillRect(sx + x, sy + y, 1, 1);
    }
  }
}

type RingOffset = readonly [number, number];

function buildMidpointRingOffsets(radius: number): readonly RingOffset[] {
  const r = Math.max(2, Math.round(radius));
  const seen = new Set<number>();
  const points: RingOffset[] = [];
  const pushPoint = (dx: number, dy: number): void => {
    const key = ((dx + 256) << 10) | (dy + 256);
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    points.push([dx, dy]);
  };

  let x = r;
  let y = 0;
  let err = 1 - x;
  while (x >= y) {
    pushPoint(x, y);
    pushPoint(y, x);
    pushPoint(-y, x);
    pushPoint(-x, y);
    pushPoint(-x, -y);
    pushPoint(-y, -x);
    pushPoint(y, -x);
    pushPoint(x, -y);
    y += 1;
    if (err < 0) {
      err += 2 * y + 1;
    } else {
      x -= 1;
      err += 2 * (y - x + 1);
    }
  }
  return points;
}

export class AncientArtsRenderer {
  private readonly enableBloomAccent: boolean;
  private readonly ringOffsetCache = new Map<number, readonly RingOffset[]>();

  private dashRightCanvas: HTMLCanvasElement | null = null;
  private dashLeftCanvas: HTMLCanvasElement | null = null;
  private resonanceNodeCanvas: HTMLCanvasElement | null = null;
  private shieldCrestCanvas: HTMLCanvasElement | null = null;
  private shieldSparkCanvas: HTMLCanvasElement | null = null;
  private ringScratchCanvas: HTMLCanvasElement | null = null;
  private wardScratchCanvas: HTMLCanvasElement | null = null;
  private spritesWarmed = false;

  private lastSnapshot: AncientArtsRendererSnapshot = {
    renderedWaveCount: 0,
    renderedAfterimageCount: 0,
    shieldWardRendered: false,
    shieldFlashRendered: false,
    offscreenCacheReady: false,
  };

  constructor(options: AncientArtsRendererOptions = {}) {
    this.enableBloomAccent = options.enableBloomAccent ?? true;
  }

  public warmSprites(): void {
    if (this.spritesWarmed) {
      return;
    }
    this.spritesWarmed = true;
    if (typeof document === 'undefined') {
      return;
    }

    const dashPalette = {
      O: ANCIENT_ARTS_PALETTE.outline,
      H: ANCIENT_ARTS_PALETTE.dashHighlight,
      M: ANCIENT_ARTS_PALETTE.dashMid,
      S: ANCIENT_ARTS_PALETTE.dashShadow,
      C: ANCIENT_ARTS_PALETTE.dashCore,
    };
    const nodePalette = {
      O: ANCIENT_ARTS_PALETTE.outline,
      H: ANCIENT_ARTS_PALETTE.resonanceHighlight,
      G: ANCIENT_ARTS_PALETTE.resonanceLight,
      M: ANCIENT_ARTS_PALETTE.resonanceMid,
      S: ANCIENT_ARTS_PALETTE.resonanceShadow,
    };
    const shieldPalette = {
      O: ANCIENT_ARTS_PALETTE.outline,
      H: ANCIENT_ARTS_PALETTE.shieldGoldHighlight,
      G: ANCIENT_ARTS_PALETTE.shieldGoldMid,
      M: ANCIENT_ARTS_PALETTE.shieldTealMid,
      S: ANCIENT_ARTS_PALETTE.shieldTealShadow,
      C: ANCIENT_ARTS_PALETTE.shieldSparkCore,
    };

    this.dashRightCanvas = prebakeGridToCanvas(
      buildAirDashAfterimagePixelGrid(1),
      dashPalette,
    );
    this.dashLeftCanvas = prebakeGridToCanvas(
      buildAirDashAfterimagePixelGrid(-1),
      dashPalette,
    );
    this.resonanceNodeCanvas = prebakeGridToCanvas(
      RESONANCE_NODE_GRID,
      nodePalette,
    );
    this.shieldCrestCanvas = prebakeGridToCanvas(
      SHIELD_CREST_GRID,
      shieldPalette,
    );
    this.shieldSparkCanvas = prebakeGridToCanvas(
      SHIELD_ABSORB_SPARK_GRID,
      shieldPalette,
    );
    this.ringScratchCanvas = createOffscreenCanvas(
      RING_SCRATCH_SIZE,
      RING_SCRATCH_SIZE,
    );
    this.wardScratchCanvas = createOffscreenCanvas(
      WARD_SCRATCH_SIZE,
      WARD_SCRATCH_SIZE,
    );
  }

  public getLastSnapshot(): AncientArtsRendererSnapshot {
    return { ...this.lastSnapshot };
  }

  public destroy(): void {
    this.ringOffsetCache.clear();
    this.dashRightCanvas = null;
    this.dashLeftCanvas = null;
    this.resonanceNodeCanvas = null;
    this.shieldCrestCanvas = null;
    this.shieldSparkCanvas = null;
    this.ringScratchCanvas = null;
    this.wardScratchCanvas = null;
    this.spritesWarmed = false;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    context: AncientArtsRenderContext,
  ): AncientArtsRendererSnapshot {
    this.warmSprites();

    const runner = context.runner ?? null;
    const heroRef = context.hero ?? runner?.getHero() ?? null;
    const waves = context.waves ?? runner?.getResonanceWaves() ?? [];
    const afterimages =
      context.afterimages ?? runner?.getAirDashAfterimages() ?? [];
    const shieldAura =
      context.shieldAura !== undefined
        ? context.shieldAura
        : runner?.getShieldAuraSnapshot() ?? null;
    const elapsedSec = sanitizeFinite(context.elapsedSec, 0);

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    const renderedAfterimageCount = this.renderAfterimages(ctx, afterimages);
    const renderedWaveCount = this.renderResonanceWaves(
      ctx,
      waves,
      elapsedSec,
    );
    const { wardRendered, flashRendered } = this.renderShieldAura(
      ctx,
      heroRef,
      shieldAura,
      elapsedSec,
    );

    ctx.restore();

    this.lastSnapshot = {
      renderedWaveCount,
      renderedAfterimageCount,
      shieldWardRendered: wardRendered,
      shieldFlashRendered: flashRendered,
      offscreenCacheReady: Boolean(
        this.dashRightCanvas &&
          this.dashLeftCanvas &&
          this.resonanceNodeCanvas &&
          this.shieldCrestCanvas,
      ),
    };
    return this.getLastSnapshot();
  }

  private getRingOffsets(radius: number): readonly RingOffset[] {
    const r = Math.max(2, Math.round(radius));
    const cached = this.ringOffsetCache.get(r);
    if (cached) {
      return cached;
    }
    if (this.ringOffsetCache.size > 160) {
      this.ringOffsetCache.clear();
    }
    const computed = buildMidpointRingOffsets(r);
    this.ringOffsetCache.set(r, computed);
    return computed;
  }

  private renderAfterimages(
    ctx: CanvasRenderingContext2D,
    afterimages: readonly AirDashAfterimage[],
  ): number {
    let rendered = 0;
    const dashFallbackPalette = {
      O: ANCIENT_ARTS_PALETTE.outline,
      H: ANCIENT_ARTS_PALETTE.dashHighlight,
      M: ANCIENT_ARTS_PALETTE.dashMid,
      S: ANCIENT_ARTS_PALETTE.dashShadow,
      C: ANCIENT_ARTS_PALETTE.dashCore,
    };

    for (let i = 0; i < afterimages.length; i += 1) {
      const ghost = afterimages[i];
      if (ghost.remainingSec <= 0) {
        continue;
      }
      const ratio = clampValue(
        ghost.remainingSec / Math.max(0.01, ghost.durationSec),
        0,
        1,
      );
      const alpha = Math.round((0.18 + ratio * 0.62) * 100) / 100;
      const drawX = snapPx(ghost.x);
      const drawY = snapPx(ghost.y + HERO_SPRITE_OFFSET_Y);
      const sprite =
        ghost.facing === -1 ? this.dashLeftCanvas : this.dashRightCanvas;
      const half = AIR_DASH_SPRITE_SIZE / 2;

      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = alpha;
      if (Math.abs(ghost.tiltRad) > 0.05) {
        ctx.translate(drawX, drawY);
        ctx.rotate(ghost.tiltRad * 0.75);
        if (sprite) {
          ctx.drawImage(sprite, -half, -half);
        } else {
          drawGridFallback(
            ctx,
            buildAirDashAfterimagePixelGrid(ghost.facing),
            dashFallbackPalette,
            -half,
            -half,
          );
        }
      } else if (sprite) {
        ctx.drawImage(sprite, drawX - half, drawY - half);
      } else {
        drawGridFallback(
          ctx,
          buildAirDashAfterimagePixelGrid(ghost.facing),
          dashFallbackPalette,
          drawX - half,
          drawY - half,
        );
      }

      const wakeDir = ghost.facing === -1 ? 1 : -1;
      const wakeX = drawX + wakeDir * (10 + Math.round((1 - ratio) * 5));
      const wakeY = drawY + ((i % 2 === 0 ? -1 : 1) * 2);
      ctx.fillStyle = ANCIENT_ARTS_PALETTE.outline;
      ctx.fillRect(wakeX - 1, wakeY - 1, 4, 4);
      ctx.fillStyle = ANCIENT_ARTS_PALETTE.dashCore;
      ctx.fillRect(wakeX, wakeY, 2, 2);
      ctx.restore();
      rendered += 1;
    }
    return rendered;
  }

  private renderResonanceWaves(
    ctx: CanvasRenderingContext2D,
    waves: readonly ResonancePulseWave[],
    elapsedSec: number,
  ): number {
    let rendered = 0;
    const nodePalette = {
      O: ANCIENT_ARTS_PALETTE.outline,
      H: ANCIENT_ARTS_PALETTE.resonanceHighlight,
      G: ANCIENT_ARTS_PALETTE.resonanceLight,
      M: ANCIENT_ARTS_PALETTE.resonanceMid,
      S: ANCIENT_ARTS_PALETTE.resonanceShadow,
    };

    for (let i = 0; i < waves.length; i += 1) {
      const wave = waves[i];
      if (wave.remainingSec <= 0) {
        continue;
      }
      const ratio = clampValue(
        wave.remainingSec / Math.max(0.01, wave.durationSec),
        0,
        1,
      );
      const radius = clampValue(
        Math.round(wave.currentRadius),
        4,
        RING_SCRATCH_HALF - 10,
      );
      const alpha = Math.round(clampValue(ratio * 1.15, 0.14, 0.96) * 100) / 100;
      const cx = snapPx(wave.x);
      const cy = snapPx(wave.y);
      const scratch = this.ringScratchCanvas;
      const scratchCtx = scratch?.getContext('2d') ?? null;

      if (scratch && scratchCtx) {
        scratchCtx.clearRect(0, 0, RING_SCRATCH_SIZE, RING_SCRATCH_SIZE);
        scratchCtx.imageSmoothingEnabled = false;
        this.paintResonanceRing(
          scratchCtx,
          RING_SCRATCH_HALF,
          RING_SCRATCH_HALF,
          radius,
          ratio,
          elapsedSec,
          nodePalette,
        );
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.globalAlpha = alpha;
        ctx.drawImage(
          scratch,
          cx - RING_SCRATCH_HALF,
          cy - RING_SCRATCH_HALF,
        );
        if (this.enableBloomAccent) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = alpha * 0.24;
          ctx.drawImage(
            scratch,
            cx - RING_SCRATCH_HALF,
            cy - RING_SCRATCH_HALF,
          );
        }
        ctx.restore();
      } else {
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.globalAlpha = alpha;
        this.paintResonanceRing(
          ctx,
          cx,
          cy,
          radius,
          ratio,
          elapsedSec,
          nodePalette,
        );
        ctx.restore();
      }
      rendered += 1;
    }
    return rendered;
  }

  private paintResonanceRing(
    targetCtx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number,
    lifeRatio: number,
    elapsedSec: number,
    nodePalette: Readonly<Record<string, string>>,
  ): void {
    const offsets = this.getRingOffsets(radius);
    targetCtx.fillStyle = ANCIENT_ARTS_PALETTE.outline;
    for (let i = 0; i < offsets.length; i += 1) {
      const [dx, dy] = offsets[i];
      targetCtx.fillRect(cx + dx - 1, cy + dy - 1, 4, 4);
    }

    const invDiag = 1 / Math.max(1, radius * 1.414);
    for (let i = 0; i < offsets.length; i += 1) {
      const [dx, dy] = offsets[i];
      const lightProj = -(dx + dy) * invDiag;
      if (lightProj >= 0.42) {
        targetCtx.fillStyle = ANCIENT_ARTS_PALETTE.resonanceHighlight;
      } else if (lightProj >= 0.14) {
        targetCtx.fillStyle = ANCIENT_ARTS_PALETTE.resonanceLight;
      } else if (lightProj <= -0.28) {
        targetCtx.fillStyle = ANCIENT_ARTS_PALETTE.resonanceShadow;
      } else {
        targetCtx.fillStyle = ANCIENT_ARTS_PALETTE.resonanceMid;
      }
      targetCtx.fillRect(cx + dx, cy + dy, 2, 2);
    }

    if (radius >= 24) {
      const innerRadius = Math.max(6, Math.round(radius * 0.72));
      const innerOffsets = this.getRingOffsets(innerRadius);
      targetCtx.fillStyle = ANCIENT_ARTS_PALETTE.outline;
      for (let i = 0; i < innerOffsets.length; i += 2) {
        const [dx, dy] = innerOffsets[i];
        targetCtx.fillRect(cx + dx - 1, cy + dy - 1, 3, 3);
      }
      for (let i = 0; i < innerOffsets.length; i += 2) {
        const [dx, dy] = innerOffsets[i];
        targetCtx.fillStyle =
          dx + dy <= 0
            ? ANCIENT_ARTS_PALETTE.resonanceLight
            : ANCIENT_ARTS_PALETTE.resonanceShadow;
        targetCtx.fillRect(cx + dx, cy + dy, 1, 1);
      }
    }

    const nodeHalf = Math.floor(RESONANCE_NODE_SPRITE_SIZE / 2);
    const spinOffset = (1 - lifeRatio) * 0.65 + elapsedSec * 0.8;
    for (let n = 0; n < 8; n += 1) {
      const angle = spinOffset + (n * Math.PI) / 4;
      const nx = snapPx(cx + Math.cos(angle) * radius) - nodeHalf;
      const ny = snapPx(cy + Math.sin(angle) * radius) - nodeHalf;
      if (this.resonanceNodeCanvas) {
        targetCtx.drawImage(this.resonanceNodeCanvas, nx, ny);
      } else {
        drawGridFallback(targetCtx, RESONANCE_NODE_GRID, nodePalette, nx, ny);
      }
    }
  }

  private renderShieldAura(
    ctx: CanvasRenderingContext2D,
    hero: AncientArtsRenderHero | null,
    shieldAura: ShieldAuraStateSnapshot | null,
    elapsedSec: number,
  ): { wardRendered: boolean; flashRendered: boolean } {
    if (!hero || !shieldAura) {
      return { wardRendered: false, flashRendered: false };
    }
    const shouldDrawWard = shieldAura.active;
    const shouldDrawFlash = shieldAura.flashRemainingSec > 0;
    if (!shouldDrawWard && !shouldDrawFlash) {
      return { wardRendered: false, flashRendered: false };
    }

    const hx = snapPx(hero.x);
    const hy = snapPx(hero.y);
    const baseRadius = clampValue(
      Math.round(shieldAura.radiusPx || SHIELD_AURA_WARD_RADIUS_PX),
      12,
      WARD_SCRATCH_HALF - 10,
    );
    const breathe = Math.round(Math.sin(elapsedSec * 8.5));
    const wardRadius = clampValue(baseRadius + breathe, 12, WARD_SCRATCH_HALF - 9);
    const shieldPalette = {
      O: ANCIENT_ARTS_PALETTE.outline,
      H: ANCIENT_ARTS_PALETTE.shieldGoldHighlight,
      G: ANCIENT_ARTS_PALETTE.shieldGoldMid,
      M: ANCIENT_ARTS_PALETTE.shieldTealMid,
      S: ANCIENT_ARTS_PALETTE.shieldTealShadow,
      C: ANCIENT_ARTS_PALETTE.shieldSparkCore,
    };

    let wardRendered = false;
    if (shouldDrawWard) {
      const fadeAlpha =
        shieldAura.remainingSec < 0.25
          ? clampValue(shieldAura.remainingSec / 0.25, 0.3, 1)
          : 1;
      const scratch = this.wardScratchCanvas;
      const scratchCtx = scratch?.getContext('2d') ?? null;

      if (scratch && scratchCtx) {
        scratchCtx.clearRect(0, 0, WARD_SCRATCH_SIZE, WARD_SCRATCH_SIZE);
        scratchCtx.imageSmoothingEnabled = false;
        this.paintShieldWard(
          scratchCtx,
          WARD_SCRATCH_HALF,
          WARD_SCRATCH_HALF,
          wardRadius,
          elapsedSec,
          shieldPalette,
        );
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.globalAlpha = fadeAlpha;
        ctx.drawImage(scratch, hx - WARD_SCRATCH_HALF, hy - WARD_SCRATCH_HALF);
        if (this.enableBloomAccent) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = fadeAlpha * 0.22;
          ctx.drawImage(scratch, hx - WARD_SCRATCH_HALF, hy - WARD_SCRATCH_HALF);
        }
        ctx.restore();
      } else {
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.globalAlpha = fadeAlpha;
        this.paintShieldWard(ctx, hx, hy, wardRadius, elapsedSec, shieldPalette);
        ctx.restore();
      }
      wardRendered = true;
    }

    let flashRendered = false;
    if (shouldDrawFlash) {
      const progress = clampValue(
        1 - shieldAura.flashRemainingSec / 0.18,
        0,
        1,
      );
      const flashRadius = Math.round(wardRadius + 3 + progress * 11);
      const flashAlpha = Math.round((1 - progress * 0.65) * 100) / 100;
      const flashOffsets = this.getRingOffsets(flashRadius);
      const sparkHalf = Math.floor(SHIELD_SPARK_SPRITE_SIZE / 2);

      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = flashAlpha;
      ctx.fillStyle = ANCIENT_ARTS_PALETTE.outline;
      for (let i = 0; i < flashOffsets.length; i += 2) {
        const [dx, dy] = flashOffsets[i];
        ctx.fillRect(hx + dx - 1, hy + dy - 1, 3, 3);
      }
      for (let i = 0; i < flashOffsets.length; i += 2) {
        const [dx, dy] = flashOffsets[i];
        ctx.fillStyle =
          dx + dy <= 0
            ? ANCIENT_ARTS_PALETTE.shieldGoldHighlight
            : ANCIENT_ARTS_PALETTE.shieldSparkCore;
        ctx.fillRect(hx + dx, hy + dy, 1, 1);
      }
      for (let s = 0; s < 6; s += 1) {
        const angle = progress * 0.9 + (s * Math.PI) / 3;
        const sx = snapPx(hx + Math.cos(angle) * flashRadius) - sparkHalf;
        const sy = snapPx(hy + Math.sin(angle) * flashRadius) - sparkHalf;
        if (this.shieldSparkCanvas) {
          ctx.drawImage(this.shieldSparkCanvas, sx, sy);
        } else {
          drawGridFallback(
            ctx,
            SHIELD_ABSORB_SPARK_GRID,
            shieldPalette,
            sx,
            sy,
          );
        }
      }
      ctx.restore();
      flashRendered = true;
    }

    return { wardRendered, flashRendered };
  }

  private paintShieldWard(
    targetCtx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    wardRadius: number,
    elapsedSec: number,
    shieldPalette: Readonly<Record<string, string>>,
  ): void {
    const offsets = this.getRingOffsets(wardRadius);
    targetCtx.fillStyle = ANCIENT_ARTS_PALETTE.outline;
    for (let i = 0; i < offsets.length; i += 1) {
      const [dx, dy] = offsets[i];
      targetCtx.fillRect(cx + dx - 1, cy + dy - 1, 4, 4);
    }

    const invDiag = 1 / Math.max(1, wardRadius * 1.414);
    for (let i = 0; i < offsets.length; i += 1) {
      const [dx, dy] = offsets[i];
      const lightProj = -(dx + dy) * invDiag;
      if (lightProj >= 0.35) {
        targetCtx.fillStyle = ANCIENT_ARTS_PALETTE.shieldGoldHighlight;
      } else if (lightProj >= -0.05) {
        targetCtx.fillStyle = ANCIENT_ARTS_PALETTE.shieldGoldMid;
      } else if (lightProj >= -0.42) {
        targetCtx.fillStyle = ANCIENT_ARTS_PALETTE.shieldTealMid;
      } else {
        targetCtx.fillStyle = ANCIENT_ARTS_PALETTE.shieldTealShadow;
      }
      targetCtx.fillRect(cx + dx, cy + dy, 2, 2);
    }

    const crestHalf = Math.floor(SHIELD_CREST_SPRITE_SIZE / 2);
    const orbitAngle = elapsedSec * 2.1;
    for (let c = 0; c < 4; c += 1) {
      const angle = orbitAngle + c * (Math.PI * 0.5);
      const ox = snapPx(cx + Math.cos(angle) * wardRadius) - crestHalf;
      const oy = snapPx(cy + Math.sin(angle) * wardRadius) - crestHalf;
      if (this.shieldCrestCanvas) {
        targetCtx.drawImage(this.shieldCrestCanvas, ox, oy);
      } else {
        drawGridFallback(targetCtx, SHIELD_CREST_GRID, shieldPalette, ox, oy);
      }
    }
  }
}

export function createAncientArtsRenderer(
  options?: AncientArtsRendererOptions,
): AncientArtsRenderer {
  return new AncientArtsRenderer(options);
}
