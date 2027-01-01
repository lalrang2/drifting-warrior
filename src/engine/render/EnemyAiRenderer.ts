import type { PossessableArchetype } from '../../data/schemas';
import type { RoundEnemyAiSnapshot } from '../entities/RoundEnemyAi';
import { snapPixelCoord } from './PixelCanvas';

export const ENEMY_AI_RENDER_PALETTE = Object.freeze({
  outline: '#1A1E33',
  chassisLight: '#9FAEC2',
  chassisMid: '#5C677D',
  chassisShadow: '#3B4252',
  amberFlash: '#FF9F1C',
  redFlash: '#E63946',
  redCore: '#FF4D6D',
  highlightCream: '#F6E7CB',
  stunGold: '#FFD166',
  stunShadow: '#F4A261',
  shieldLight: '#90E0EF',
  shieldMid: '#5CA4A9',
  cooldownDim: '#6A7AA6',
  crusherAccent: '#E07A5F',
  scoutAccent: '#48CAE4',
  resonanceAccent: '#C77DFF',
  magnetAccent: '#F9C74F',
  thermalAccent: '#E76F51',
});

export const ENEMY_OPTICAL_EYE_SIZE = 5;
export const ENEMY_ALERT_BADGE_W = 7;
export const ENEMY_ALERT_BADGE_H = 9;
export const ENEMY_STUN_STAR_SIZE = 5;
export const ENEMY_TELEGRAPH_RING_MAX_RADIUS = 22;
export const ENEMY_TELEGRAPH_RING_MIN_RADIUS = 8;

export interface EnemyAiPixelGrid {
  readonly width: number;
  readonly height: number;
  readonly pixels: ReadonlyArray<readonly string[]>;
}

export interface EnemyAiRenderOptions {
  readonly drawFallbackChassis?: boolean;
  readonly showLeadSightline?: boolean;
}

const ARCHETYPE_ACCENT: Readonly<Record<PossessableArchetype, string>> = Object.freeze({
  CrusherOrb: ENEMY_AI_RENDER_PALETTE.crusherAccent,
  ScoutDrone: ENEMY_AI_RENDER_PALETTE.scoutAccent,
  ResonanceBot: ENEMY_AI_RENDER_PALETTE.resonanceAccent,
  ShieldSphere: ENEMY_AI_RENDER_PALETTE.shieldMid,
  MagnetBot: ENEMY_AI_RENDER_PALETTE.magnetAccent,
  ThermalCore: ENEMY_AI_RENDER_PALETTE.thermalAccent,
});

const EYE_CHAR_MAP: Readonly<Record<string, string>> = Object.freeze({
  o: ENEMY_AI_RENDER_PALETTE.outline,
  a: ENEMY_AI_RENDER_PALETTE.amberFlash,
  r: ENEMY_AI_RENDER_PALETTE.redFlash,
  c: ENEMY_AI_RENDER_PALETTE.redCore,
  h: ENEMY_AI_RENDER_PALETTE.highlightCream,
  s: ENEMY_AI_RENDER_PALETTE.stunGold,
  d: ENEMY_AI_RENDER_PALETTE.cooldownDim,
});

function bakeGridToCanvas(grid: EnemyAiPixelGrid): HTMLCanvasElement | null {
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
    const row = grid.pixels[y];
    for (let x = 0; x < grid.width; x += 1) {
      const color = row[x];
      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return canvas;
}

function buildGridFromRows(
  rows: readonly string[],
  map: Readonly<Record<string, string>>,
): EnemyAiPixelGrid {
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  const pixels = rows.map((row) =>
    row.split('').map((ch) => map[ch] ?? ''),
  );
  return { width, height, pixels };
}

export function buildOpticalFlashGrid(
  mode: 'amber' | 'red' | 'stun' | 'cooldown',
): EnemyAiPixelGrid {
  if (mode === 'amber') {
    return buildGridFromRows(
      ['.ooo.', 'ohaaO'.replace('O', 'o'), 'oahao', 'oaaao', '.ooo.'],
      EYE_CHAR_MAP,
    );
  }
  if (mode === 'red') {
    return buildGridFromRows(
      ['.ooo.', 'ohcco'.replace('c', 'r'), 'orcho', 'orrro', '.ooo.'],
      EYE_CHAR_MAP,
    );
  }
  if (mode === 'stun') {
    return buildGridFromRows(
      ['.ooo.', 'ososo', 'oosoo', 'ososo', '.ooo.'],
      EYE_CHAR_MAP,
    );
  }
  return buildGridFromRows(
    ['.ooo.', 'odddo', 'odhdo', 'odddo', '.ooo.'],
    EYE_CHAR_MAP,
  );
}

export function buildAlertBadgeGrid(): EnemyAiPixelGrid {
  return buildGridFromRows(
    [
      '...o...',
      '..oho..',
      '..oso..',
      '.oaaao.',
      '..oso..',
      '..oao..',
      '...o...',
      '..oho..',
      '...o...',
    ],
    EYE_CHAR_MAP,
  );
}

export function buildStunStarGrid(): EnemyAiPixelGrid {
  return buildGridFromRows(
    [
      '..o..',
      '.oho.',
      'ohsho',
      '.oso.',
      '..o..',
    ],
    EYE_CHAR_MAP,
  );
}

export function buildFallbackChassisGrid(
  archetype: PossessableArchetype,
): EnemyAiPixelGrid {
  const size = 20;
  const r = 8.4;
  const cx = 9.5;
  const cy = 9.5;
  const accent = ARCHETYPE_ACCENT[archetype];
  const rows: string[][] = [];

  for (let y = 0; y < size; y += 1) {
    const row: string[] = [];
    for (let x = 0; x < size; x += 1) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > r + 0.9) {
        row.push('');
      } else if (dist > r - 0.35) {
        row.push(ENEMY_AI_RENDER_PALETTE.outline);
      } else if (Math.abs(dy) <= 1.2 && Math.abs(dx) <= 5.5) {
        row.push(accent);
      } else if (dx + dy < -3.2) {
        row.push(ENEMY_AI_RENDER_PALETTE.chassisLight);
      } else if (dx + dy > 3.6) {
        row.push(ENEMY_AI_RENDER_PALETTE.chassisShadow);
      } else {
        row.push(ENEMY_AI_RENDER_PALETTE.chassisMid);
      }
    }
    rows.push(row);
  }
  return { width: size, height: size, pixels: rows };
}

export class EnemyAiRenderer {
  private readonly opticalSprites = new Map<string, HTMLCanvasElement | null>();
  private readonly chassisSprites = new Map<PossessableArchetype, HTMLCanvasElement | null>();
  private alertSprite: HTMLCanvasElement | null = null;
  private stunStarSprite: HTMLCanvasElement | null = null;
  private warmed = false;

  public warmSprites(): void {
    if (this.warmed) {
      return;
    }
    this.warmed = true;
    const eyeModes: Array<'amber' | 'red' | 'stun' | 'cooldown'> = [
      'amber',
      'red',
      'stun',
      'cooldown',
    ];
    for (let i = 0; i < eyeModes.length; i += 1) {
      const mode = eyeModes[i];
      this.opticalSprites.set(mode, bakeGridToCanvas(buildOpticalFlashGrid(mode)));
    }
    this.alertSprite = bakeGridToCanvas(buildAlertBadgeGrid());
    this.stunStarSprite = bakeGridToCanvas(buildStunStarGrid());
    const archetypes: PossessableArchetype[] = [
      'CrusherOrb',
      'ScoutDrone',
      'ResonanceBot',
      'ShieldSphere',
      'MagnetBot',
      'ThermalCore',
    ];
    for (let i = 0; i < archetypes.length; i += 1) {
      const arch = archetypes[i];
      this.chassisSprites.set(
        arch,
        bakeGridToCanvas(buildFallbackChassisGrid(arch)),
      );
    }
  }

  public renderUnits(
    ctx: CanvasRenderingContext2D,
    snapshots: readonly RoundEnemyAiSnapshot[],
    elapsedSec: number,
    options: EnemyAiRenderOptions = {},
  ): void {
    this.warmSprites();
    for (let i = 0; i < snapshots.length; i += 1) {
      const snap = snapshots[i];
      if (snap.enemy.defeated) {
        continue;
      }
      if (options.drawFallbackChassis) {
        const body = this.chassisSprites.get(snap.archetype);
        if (body) {
          ctx.drawImage(
            body,
            snapPixelCoord(snap.enemy.x - body.width * 0.5),
            snapPixelCoord(snap.enemy.y - body.height * 0.5),
          );
        }
      }
      this.renderAiOverlay(ctx, snap, elapsedSec, options);
    }
  }

  public renderAiOverlay(
    ctx: CanvasRenderingContext2D,
    snap: RoundEnemyAiSnapshot,
    elapsedSec: number,
    options: EnemyAiRenderOptions = {},
  ): void {
    this.warmSprites();
    if (snap.enemy.defeated || snap.enemy.possessed) {
      return;
    }

    const cx = snapPixelCoord(snap.enemy.x);
    const cy = snapPixelCoord(snap.enemy.y);
    const eyeX = snapPixelCoord(cx + snap.enemy.facing * 3 - 2);
    const eyeY = snapPixelCoord(cy - 3);

    if (snap.aiState === 'Telegraph') {
      const flashMode = snap.opticalFlashPhase === 'red' ? 'red' : 'amber';
      const eyeSprite = this.opticalSprites.get(flashMode);
      if (eyeSprite) {
        ctx.drawImage(eyeSprite, eyeX, eyeY);
      }
      this.drawTelegraphCrosshair(ctx, cx, cy, snap, options.showLeadSightline ?? true);
    } else if (snap.aiState === 'Stun') {
      const eyeSprite = this.opticalSprites.get('stun');
      if (eyeSprite) {
        ctx.drawImage(eyeSprite, eyeX, eyeY);
      }
      this.drawStunStars(ctx, cx, cy - snap.enemy.hitboxRadius - 4, elapsedSec);
    } else if (snap.aiState === 'Alert') {
      const eyeSprite = this.opticalSprites.get('amber');
      if (eyeSprite) {
        ctx.drawImage(eyeSprite, eyeX, eyeY);
      }
      if (this.alertSprite) {
        ctx.drawImage(
          this.alertSprite,
          snapPixelCoord(cx - ENEMY_ALERT_BADGE_W * 0.5),
          snapPixelCoord(cy - snap.enemy.hitboxRadius - 12),
        );
      }
    } else if (snap.aiState === 'Attack') {
      const eyeSprite = this.opticalSprites.get('red');
      if (eyeSprite) {
        ctx.drawImage(eyeSprite, eyeX, eyeY);
      }
      this.drawAttackAura(ctx, cx, cy, snap);
    } else if (snap.aiState === 'Cooldown') {
      const eyeSprite = this.opticalSprites.get('cooldown');
      if (eyeSprite) {
        ctx.drawImage(eyeSprite, eyeX, eyeY);
      }
    }

    if (snap.archetype === 'ShieldSphere') {
      this.drawShieldGuardState(ctx, cx, cy, snap);
    }
  }

  public destroy(): void {
    this.opticalSprites.clear();
    this.chassisSprites.clear();
    this.alertSprite = null;
    this.stunStarSprite = null;
    this.warmed = false;
  }

  private drawTelegraphCrosshair(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    snap: RoundEnemyAiSnapshot,
    showLeadSightline: boolean,
  ): void {
    const p = snap.telegraphProgress;
    const radius = Math.round(
      ENEMY_TELEGRAPH_RING_MAX_RADIUS -
        (ENEMY_TELEGRAPH_RING_MAX_RADIUS - ENEMY_TELEGRAPH_RING_MIN_RADIUS) * p,
    );
    const ringColor =
      snap.opticalFlashPhase === 'red'
        ? ENEMY_AI_RENDER_PALETTE.redCore
        : ENEMY_AI_RENDER_PALETTE.amberFlash;

    ctx.save();
    if (showLeadSightline && snap.role === 'ranged_support') {
      ctx.strokeStyle = ringColor;
      ctx.globalAlpha = 0.4;
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(
        snapPixelCoord(cx + snap.aimDirX * 36),
        snapPixelCoord(cy + snap.aimDirY * 36),
      );
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.globalAlpha = 0.92;
    const steps = 16;
    for (let i = 0; i < steps; i += 1) {
      const angle = (i / steps) * Math.PI * 2;
      const px = snapPixelCoord(cx + Math.cos(angle) * radius);
      const py = snapPixelCoord(cy + Math.sin(angle) * radius);
      ctx.fillStyle = ENEMY_AI_RENDER_PALETTE.outline;
      ctx.fillRect(px - 1, py - 1, 3, 3);
      ctx.fillStyle = ringColor;
      ctx.fillRect(px, py, 1, 1);
    }

    ctx.fillStyle = ENEMY_AI_RENDER_PALETTE.highlightCream;
    ctx.fillRect(cx - radius - 2, cy, 3, 1);
    ctx.fillRect(cx + radius, cy, 3, 1);
    ctx.fillRect(cx, cy - radius - 2, 1, 3);
    ctx.fillRect(cx, cy + radius, 1, 3);
    ctx.restore();
  }

  private drawStunStars(
    ctx: CanvasRenderingContext2D,
    cx: number,
    topY: number,
    elapsedSec: number,
  ): void {
    if (!this.stunStarSprite) {
      return;
    }
    for (let i = 0; i < 3; i += 1) {
      const phase = elapsedSec * 5.2 + (i * Math.PI * 2) / 3;
      const sx = snapPixelCoord(cx + Math.cos(phase) * 9 - ENEMY_STUN_STAR_SIZE * 0.5);
      const sy = snapPixelCoord(topY + Math.sin(phase) * 3 - ENEMY_STUN_STAR_SIZE * 0.5);
      ctx.drawImage(this.stunStarSprite, sx, sy);
    }
  }

  private drawAttackAura(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    snap: RoundEnemyAiSnapshot,
  ): void {
    const tx = snapPixelCoord(cx + snap.aimDirX * 12);
    const ty = snapPixelCoord(cy + snap.aimDirY * 12);
    ctx.save();
    ctx.fillStyle = ENEMY_AI_RENDER_PALETTE.outline;
    ctx.fillRect(tx - 2, ty - 2, 5, 5);
    ctx.fillStyle = ENEMY_AI_RENDER_PALETTE.redCore;
    ctx.fillRect(tx - 1, ty - 1, 3, 3);
    ctx.fillStyle = ENEMY_AI_RENDER_PALETTE.highlightCream;
    ctx.fillRect(tx, ty, 1, 1);
    ctx.restore();
  }

  private drawShieldGuardState(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    snap: RoundEnemyAiSnapshot,
  ): void {
    const facing = snap.enemy.facing;
    const radius = snap.enemy.hitboxRadius + 3;
    if (snap.enemy.shieldRecoveryRemainingSec > 0 || snap.aiState === 'Stun') {
      ctx.save();
      ctx.fillStyle = ENEMY_AI_RENDER_PALETTE.amberFlash;
      ctx.fillRect(cx + facing * (radius - 1), cy - 4, 2, 2);
      ctx.fillRect(cx + facing * (radius - 1), cy + 2, 2, 2);
      ctx.restore();
      return;
    }

    const centerAngle = facing > 0 ? 0 : Math.PI;
    const halfArcRad = (55 * Math.PI) / 180;
    ctx.save();
    for (let i = -4; i <= 4; i += 1) {
      const angle = centerAngle + (i / 4) * halfArcRad;
      const px = snapPixelCoord(cx + Math.cos(angle) * radius);
      const py = snapPixelCoord(cy + Math.sin(angle) * radius);
      ctx.fillStyle = ENEMY_AI_RENDER_PALETTE.outline;
      ctx.fillRect(px - 1, py - 1, 3, 3);
      ctx.fillStyle = ENEMY_AI_RENDER_PALETTE.shieldLight;
      ctx.fillRect(px, py, 1, 1);
    }
    ctx.restore();
  }
}

export function createEnemyAiRenderer(): EnemyAiRenderer {
  return new EnemyAiRenderer();
}
