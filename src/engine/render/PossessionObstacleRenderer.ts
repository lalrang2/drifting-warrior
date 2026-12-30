import type { PossessableEnemySnapshot } from '../entities/PossessableEnemy';
import type { CrackedStoneSnapshot, LaserGateSnapshot, PossessionObstacleWorldSnapshot, SeismicShockwaveEffect } from '../mechanics/PossessionAbilities';

export const POSSESSION_OBSTACLE_PALETTE = {
  outline: '#1A1E33', stoneLight: '#A89F91', stoneMid: '#7C7267', stoneShadow: '#4A433D',
  stoneChip: '#D8C7A8', metalLight: '#6A7AA6', metalMid: '#4F5D75', metalShadow: '#2B3359',
  laserActive: '#E07A5F', laserHot: '#FF4D6D', laserCore: '#FFD166', telegraphAmber: '#FF9F1C',
  safeTeal: '#5CA4A9', cloakCyan: '#48CAE4', cloakBright: '#90E0EF', creamHighlight: '#F6E7CB',
} as const;

export interface PossessionObstacleRenderContext {
  world?: PossessionObstacleWorldSnapshot | null;
  crackedStones?: readonly CrackedStoneSnapshot[];
  laserGates?: readonly LaserGateSnapshot[];
  shockwaves?: readonly SeismicShockwaveEffect[];
  enemies?: readonly PossessableEnemySnapshot[];
  activeEnemy?: PossessableEnemySnapshot | null;
  elapsedSec?: number;
}

const P = POSSESSION_OBSTACLE_PALETTE;
const EMPTY: readonly never[] = [];
const snap = (v: number): number => (Number.isFinite(v) ? Math.round(v) : 0);
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const cleanTime = (v?: number): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
const fillBox = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, c: string): void => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
const strokeRing = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, c: string, lw: number): void => { ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); };

export class PossessionObstacleRenderer {
  public render(ctx: CanvasRenderingContext2D, context: PossessionObstacleRenderContext): void {
    const t = cleanTime(context.elapsedSec);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    for (const s of context.crackedStones ?? context.world?.crackedStones ?? EMPTY) this.renderCrackedStone(ctx, s);
    for (const g of context.laserGates ?? context.world?.laserGates ?? EMPTY) this.renderLaserGate(ctx, g, t);
    for (const w of context.shockwaves ?? EMPTY) this.renderShockwave(ctx, w);
    let drawnId: string | null = null;
    for (const e of context.enemies ?? EMPTY) {
      if (!this.isPhaseCloaked(e)) continue;
      this.renderPhaseCloakShimmer(ctx, e, t);
      if (e.possessed) drawnId = e.id;
    }
    if (context.activeEnemy && context.activeEnemy.id !== drawnId && this.isPhaseCloaked(context.activeEnemy)) {
      this.renderPhaseCloakShimmer(ctx, context.activeEnemy, t);
    }
    ctx.restore();
  }

  public renderCrackedStone(ctx: CanvasRenderingContext2D, stone: CrackedStoneSnapshot): void {
    if (stone.smashed) return;
    const x = snap(stone.x), y = snap(stone.y), w = Math.max(4, snap(stone.width)), h = Math.max(4, snap(stone.height));
    fillBox(ctx, x, y, w, h, P.outline);
    if (w <= 2 || h <= 2) return;
    fillBox(ctx, x + 1, y + 1, w - 2, h - 2, P.stoneMid);
    fillBox(ctx, x + 1, y + 1, w - 2, 1, P.stoneLight);
    fillBox(ctx, x + 1, y + 1, 1, h - 2, P.stoneLight);
    fillBox(ctx, x + 1, y + h - 2, w - 2, 1, P.stoneShadow);
    fillBox(ctx, x + w - 2, y + 1, 1, h - 2, P.stoneShadow);
    for (let by = y + 8; by < y + h - 3; by += 10) {
      fillBox(ctx, x + 2, by, w - 4, 1, P.stoneShadow);
      fillBox(ctx, x + 2, by + 1, Math.max(1, Math.floor((w - 4) * 0.5)), 1, P.stoneLight);
    }
    const cx = x + Math.floor(w * 0.5);
    for (let cy = y + 3; cy < y + h - 3; cy += 3) {
      fillBox(ctx, cx + (((cy >> 1) & 1) === 0 ? -1 : 1), cy, 2, 2, P.outline);
      fillBox(ctx, cx, cy + 2, 1, 1, P.outline);
    }
    fillBox(ctx, cx - 2, y + Math.floor(h * 0.35), 1, 2, P.stoneChip);
    fillBox(ctx, cx + 2, y + Math.floor(h * 0.65), 1, 2, P.stoneChip);
  }

  public renderLaserGate(ctx: CanvasRenderingContext2D, gate: LaserGateSnapshot, elapsedSec = 0): void {
    const x = snap(gate.x), y = snap(gate.y), w = Math.max(4, snap(gate.width)), h = Math.max(10, snap(gate.height));
    const capH = Math.min(5, Math.floor(h * 0.25)), beamY = y + capH, beamH = Math.max(2, h - capH * 2);
    const cx = x + Math.floor(w * 0.5), tick = Math.floor(cleanTime(elapsedSec) * 16);
    if (gate.activeNow) {
      fillBox(ctx, cx - 3, beamY, 6, beamH, P.outline);
      fillBox(ctx, cx - 2, beamY, 4, beamH, tick % 2 === 0 ? P.laserHot : P.laserActive);
      fillBox(ctx, cx - 1, beamY, 2, beamH, P.laserCore);
      for (let sy = beamY + (tick % 6); sy < beamY + beamH - 1; sy += 6) fillBox(ctx, cx - 1, sy, 2, 2, P.creamHighlight);
    } else if (gate.telegraphing) {
      const sp = tick % 4;
      for (let sy = beamY + 1; sy < beamY + beamH - 1; sy += 4) fillBox(ctx, cx, sy, 1, 2, P.telegraphAmber);
      fillBox(ctx, cx - 3 + sp, beamY + 1, 2, 2, P.laserCore);
      fillBox(ctx, cx + 2 - sp, beamY + beamH - 3, 2, 2, P.laserCore);
      fillBox(ctx, cx, beamY + 2 + (tick % 3), 1, 1, P.creamHighlight);
      fillBox(ctx, cx, beamY + beamH - 3 - (tick % 3), 1, 1, P.creamHighlight);
    } else {
      ctx.globalAlpha = 0.45;
      for (let sy = beamY + 2; sy < beamY + beamH - 2; sy += 6) fillBox(ctx, cx, sy, 1, 2, P.safeTeal);
      ctx.globalAlpha = 1;
    }
    this.drawEmitterCap(ctx, x, y, w, capH, gate.activeNow, gate.telegraphing);
    this.drawEmitterCap(ctx, x, y + h - capH, w, capH, gate.activeNow, gate.telegraphing);
  }

  public renderShockwave(ctx: CanvasRenderingContext2D, wave: SeismicShockwaveEffect): void {
    if (!wave.active || wave.maxAgeSec <= 0) return;
    const t = clamp01(wave.ageSec / wave.maxAgeSec), cx = snap(wave.x), cy = snap(wave.y);
    const r = Math.max(4, Math.round(6 + (wave.maxRadius - 6) * (1 - (1 - t) * (1 - t))));
    ctx.globalAlpha = clamp01(1 - t * 0.85);
    strokeRing(ctx, cx, cy, r, P.outline, 3);
    strokeRing(ctx, cx, cy, r, t < 0.45 ? P.laserCore : P.telegraphAmber, 1.5);
    if (r > 9) strokeRing(ctx, cx, cy, r - 4, P.creamHighlight, 1);
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2 + t * 2.2;
      fillBox(ctx, snap(cx + Math.cos(a) * (r + 1)), snap(cy + Math.sin(a) * (r + 1)), 2, 2, i % 2 === 0 ? P.creamHighlight : P.stoneChip);
    }
    ctx.globalAlpha = 1;
  }

  public renderPhaseCloakShimmer(ctx: CanvasRenderingContext2D, enemy: PossessableEnemySnapshot, elapsedSec = 0): void {
    const cx = snap(enemy.x), cy = snap(enemy.y), r = Math.max(7, snap(enemy.hitboxRadius) + 3), t = cleanTime(elapsedSec);
    ctx.globalAlpha = enemy.abilityActiveRemainingSec < 0.6 && Math.floor(t * 20) % 2 === 1 ? 0.35 : 0.72;
    strokeRing(ctx, cx, cy, r, P.cloakCyan, 1);
    fillBox(ctx, cx - r + 3, cy - r + 3 + (Math.floor(t * 18) % Math.max(4, r * 2 - 5)), Math.max(4, (r - 3) * 2), 1, P.cloakBright);
    for (let i = 0; i < 4; i += 1) {
      const a = t * 4.8 + i * Math.PI * 0.5, mx = snap(cx + Math.cos(a) * (r + 1)), my = snap(cy + Math.sin(a) * (r + 1));
      fillBox(ctx, mx - 1, my - 1, 3, 3, P.outline);
      fillBox(ctx, mx, my, 2, 2, i % 2 === 0 ? P.cloakBright : P.creamHighlight);
    }
    ctx.globalAlpha = 1;
  }

  private drawEmitterCap(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, active: boolean, telegraph: boolean): void {
    fillBox(ctx, x, y, w, h, P.outline);
    if (w > 2 && h > 2) {
      fillBox(ctx, x + 1, y + 1, w - 2, h - 2, P.metalMid);
      fillBox(ctx, x + 1, y + 1, w - 2, 1, P.metalLight);
      fillBox(ctx, x + 1, y + h - 2, w - 2, 1, P.metalShadow);
    }
    fillBox(ctx, x + Math.floor(w * 0.5) - 1, y + Math.floor(h * 0.5), 2, 1, active ? P.laserHot : telegraph ? P.telegraphAmber : P.safeTeal);
  }

  private isPhaseCloaked(e: PossessableEnemySnapshot): boolean {
    return !e.defeated && (e.phaseCloaked || (e.archetype === 'ScoutDrone' && e.abilityActiveRemainingSec > 0));
  }
}

export function createPossessionObstacleRenderer(): PossessionObstacleRenderer {
  return new PossessionObstacleRenderer();
}
