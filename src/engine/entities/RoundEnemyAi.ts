import type {
  AiAwarenessStage,
  HatState,
  PlayerMovementState,
  PossessableArchetype,
} from '../../data/schemas';
import { TILE_SIZE } from '../../ui/theme';
import type { CameraBounds } from '../core/Camera';
import { engineEventBus } from '../core/EventBus';
import type { EventBus } from '../core/EventBus';
import { FIXED_TIMESTEP_SEC, MAX_FRAME_DELTA_SEC } from '../core/GameLoop';
import { normalizeVector2D } from '../core/InputVector';
import {
  COMBAT_ENEMY_CONTACT_BASE_DMG,
  computeEnemyContactDamage,
} from '../mechanics/CombatPrimitives';
import type { CombatTarget } from '../mechanics/CombatPrimitives';
import {
  isSlopeRect,
  isValidCollisionRect,
} from '../physics/CollisionSolver';
import type {
  CollisionRect,
  CollisionSolver,
  TileCollisionProvider,
} from '../physics/CollisionSolver';
import {
  PossessableEnemy,
  SHIELD_SPHERE_RECOVERY_WINDOW_SEC,
  createPossessableEnemy,
} from './PossessableEnemy';
import type {
  PossessableEnemyDefinition,
  PossessableEnemySnapshot,
} from './PossessableEnemy';

export const AI_VISION_RADIUS_NORMAL = 220;
export const AI_VISION_RADIUS_HIGH = 280;
export const AI_LEASH_DISTANCE = 360;
export const AI_LEASH_TIMEOUT_SEC = 4.0;

export const AI_RANGED_ORBIT_MIN_DIST = 95;
export const AI_RANGED_ORBIT_MAX_DIST = 155;
export const AI_RANGED_ORBIT_IDEAL_DIST = 125;

export const AI_WHISKER_COUNT = 8;
export const AI_WHISKER_LENGTH_PX = 32;
export const AI_SEPARATION_RADIUS = 28;
export const AI_MAX_ATTACK_TOKENS = 2;

export const AI_TELEGRAPH_DURATION_SEC = 0.4;
export const AI_TELEGRAPH_LOCK_PROGRESS = 0.75;
export const AI_ALERT_DURATION_SEC = 0.22;
export const AI_MELEE_ATTACK_DURATION_SEC = 0.38;
export const AI_RANGED_ATTACK_DURATION_SEC = 0.28;
export const AI_DEFAULT_COOLDOWN_SEC = 1.25;
export const AI_POST_POSSESSION_COOLDOWN_SEC = 0.75;
export const AI_POST_STUN_COOLDOWN_SEC = 0.45;
export const AI_MELEE_ATTACK_RANGE_PX = 56;
export const AI_RANGED_PROJECTILE_SPEED = 220;
export const AI_RANGED_BOLT_DAMAGE = 14;

export const AI_SCOUT_DODGE_DISTANCE_PX = 65;
export const AI_SCOUT_DODGE_DURATION_SEC = 0.18;
export const AI_SCOUT_DODGE_COOLDOWN_SEC = 4.5;
export const AI_SCOUT_DODGE_DETECT_RADIUS = 92;

export const AI_PATROL_RANGE_X = 56;
export const AI_WALL_PROBE_DISTANCE_PX = 20;
export const AI_STAMINA_FALL_PREDICT_SEC = 0.45;

export const AI_LEAD_FACTOR_BY_STAGE: Readonly<Record<AiAwarenessStage, number>> = Object.freeze({
  0: 0,
  1: 0,
  2: 0.35,
  3: 0.6,
  4: 0.78,
});

export type RoundEnemyAiState =
  | 'Patrol'
  | 'Alert'
  | 'Pursue'
  | 'Reposition'
  | 'Telegraph'
  | 'Attack'
  | 'Cooldown'
  | 'Stun';

export type RoundEnemyTacticalRole = 'melee_heavy' | 'ranged_support';

export type OpticalFlashPhase = 'none' | 'amber' | 'red';

export interface RoundEnemyAiHeroTarget {
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly state: PlayerMovementState;
  readonly grounded?: boolean;
}

export interface RoundEnemyAiHatThreat {
  readonly state: HatState;
  readonly x: number;
  readonly y: number;
  readonly vx?: number;
  readonly vy?: number;
}

export type TileBlockedPredicate = (tileX: number, tileY: number) => boolean;

export interface RoundEnemyAiStepContext {
  readonly hero: RoundEnemyAiHeroTarget | null;
  readonly hat?: RoundEnemyAiHatThreat | null;
  readonly aiAwarenessStage?: AiAwarenessStage;
  readonly colliders?: readonly CollisionRect[];
  readonly tileProvider?: TileCollisionProvider | null;
  readonly isTileBlocked?: TileBlockedPredicate | null;
  readonly worldBounds?: CameraBounds | null;
  readonly collisionSolver?: CollisionSolver;
}

export interface RoundEnemyAttackEvent {
  readonly enemyId: string;
  readonly archetype: PossessableArchetype;
  readonly role: RoundEnemyTacticalRole;
  readonly originX: number;
  readonly originY: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly dirX: number;
  readonly dirY: number;
  readonly leadFactor: number;
  readonly damage: number;
  readonly projectileSpeed: number;
  readonly isRanged: boolean;
}

export interface RoundEnemyAiUnitOptions {
  readonly isCombatTrial?: boolean;
  readonly patrolRangeX?: number;
  readonly attackCooldownSec?: number;
  readonly flankSign?: 1 | -1;
  readonly baseContactDamage?: number;
  readonly projectileSpeed?: number;
}

export interface RoundEnemyAiSnapshot {
  readonly id: string;
  readonly archetype: PossessableArchetype;
  readonly role: RoundEnemyTacticalRole;
  readonly aiState: RoundEnemyAiState;
  readonly opticalFlashPhase: OpticalFlashPhase;
  readonly telegraphElapsedSec: number;
  readonly telegraphDurationSec: number;
  readonly telegraphProgress: number;
  readonly hasAttackToken: boolean;
  readonly isAttacking: boolean;
  readonly isCombatTrial: boolean;
  readonly isHostileNow: boolean;
  readonly alertRemainingSec: number;
  readonly attackRemainingSec: number;
  readonly cooldownRemainingSec: number;
  readonly dodgeCooldownRemainingSec: number;
  readonly dodgedHatCount: number;
  readonly outOfSightOrLeashSec: number;
  readonly hasLineOfSight: boolean;
  readonly aimTargetX: number;
  readonly aimTargetY: number;
  readonly aimDirX: number;
  readonly aimDirY: number;
  readonly patrolAnchorX: number;
  readonly patrolAnchorY: number;
  readonly enemy: PossessableEnemySnapshot;
}

export interface CombatCoordinatorOptions {
  readonly maxAttackTokens?: number;
  readonly eventBus?: EventBus | null;
}

export interface CombatCoordinatorStepResult {
  readonly activeAttackTokens: readonly string[];
  readonly attackEvents: readonly RoundEnemyAttackEvent[];
  readonly telegraphingIds: readonly string[];
  readonly attackingIds: readonly string[];
  readonly stunnedIds: readonly string[];
  readonly dodgedHatIds: readonly string[];
}

interface InternalUnitStepOutcome {
  readonly attackEvent: RoundEnemyAttackEvent | null;
  readonly didHatDodge: boolean;
}

const WHISKER_DIRS: ReadonlyArray<readonly [number, number]> = (() => {
  const list: Array<readonly [number, number]> = [];
  for (let i = 0; i < AI_WHISKER_COUNT; i += 1) {
    const angle = (i / AI_WHISKER_COUNT) * Math.PI * 2;
    list.push([Math.cos(angle), Math.sin(angle)]);
  }
  return Object.freeze(list);
})();

function sanitizeFinite(value: number | undefined, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clampValue(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return value < min ? min : value > max ? max : value;
}

function clampStage(stage: AiAwarenessStage | number | undefined): AiAwarenessStage {
  const raw = Math.floor(sanitizeFinite(stage, 0));
  return clampValue(raw, 0, 4) as AiAwarenessStage;
}

export function getEnemyTacticalRole(
  archetype: PossessableArchetype,
): RoundEnemyTacticalRole {
  if (archetype === 'CrusherOrb' || archetype === 'ThermalCore') {
    return 'melee_heavy';
  }
  return 'ranged_support';
}

export function getLeadFactorForStage(
  stage: AiAwarenessStage | number,
): number {
  return AI_LEAD_FACTOR_BY_STAGE[clampStage(stage)];
}

export function getVisionRadiusForStage(
  stage: AiAwarenessStage | number,
): number {
  return clampStage(stage) >= 3 ? AI_VISION_RADIUS_HIGH : AI_VISION_RADIUS_NORMAL;
}

export function computeLeadInterceptPoint(
  originX: number,
  originY: number,
  targetX: number,
  targetY: number,
  targetVx: number,
  targetVy: number,
  projectileSpeed: number,
  stage: AiAwarenessStage | number,
): { x: number; y: number } {
  const ox = sanitizeFinite(originX, 0);
  const oy = sanitizeFinite(originY, 0);
  const tx = sanitizeFinite(targetX, ox);
  const ty = sanitizeFinite(targetY, oy);
  const vx = sanitizeFinite(targetVx, 0);
  const vy = sanitizeFinite(targetVy, 0);
  const speed = Math.max(1, sanitizeFinite(projectileSpeed, AI_RANGED_PROJECTILE_SPEED));
  const dist = Math.hypot(tx - ox, ty - oy);
  const travelTime = clampValue(dist / speed, 0, 1.25);
  const leadFactor = getLeadFactorForStage(stage);
  return {
    x: tx + vx * travelTime * leadFactor,
    y: ty + vy * travelTime * leadFactor,
  };
}

function segmentIntersectsAabb(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  rect: CollisionRect,
): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const rx1 = rect.x;
  const rx2 = rect.x + rect.width;
  const ry1 = rect.y;
  const ry2 = rect.y + rect.height;
  let tMin = 0.02;
  let tMax = 0.98;

  if (Math.abs(dx) < 1e-6) {
    if (x0 <= rx1 || x0 >= rx2) {
      return false;
    }
  } else {
    const invDx = 1 / dx;
    let t1 = (rx1 - x0) * invDx;
    let t2 = (rx2 - x0) * invDx;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) {
      return false;
    }
  }

  if (Math.abs(dy) < 1e-6) {
    if (y0 <= ry1 || y0 >= ry2) {
      return false;
    }
  } else {
    const invDy = 1 / dy;
    let t1 = (ry1 - y0) * invDy;
    let t2 = (ry2 - y0) * invDy;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) {
      return false;
    }
  }

  return tMax >= tMin;
}

function raycastClearanceFraction(
  x0: number,
  y0: number,
  dirX: number,
  dirY: number,
  rayLength: number,
  colliders: readonly CollisionRect[],
  worldBounds?: CameraBounds | null,
  isTileBlocked?: TileBlockedPredicate | null,
): number {
  const x1 = x0 + dirX * rayLength;
  const y1 = y0 + dirY * rayLength;
  let minT = 1;

  if (worldBounds) {
    const margin = 8;
    if (dirX < -1e-4) {
      minT = Math.min(minT, clampValue((worldBounds.minX + margin - x0) / (x1 - x0), 0, 1));
    } else if (dirX > 1e-4) {
      minT = Math.min(minT, clampValue((worldBounds.maxX - margin - x0) / (x1 - x0), 0, 1));
    }
    if (dirY < -1e-4) {
      minT = Math.min(minT, clampValue((worldBounds.minY + margin - y0) / (y1 - y0), 0, 1));
    } else if (dirY > 1e-4) {
      minT = Math.min(minT, clampValue((worldBounds.maxY - margin - y0) / (y1 - y0), 0, 1));
    }
  }

  for (let i = 0; i < colliders.length; i += 1) {
    const rect = colliders[i];
    if (!isValidCollisionRect(rect) || rect.isOneWay || isSlopeRect(rect)) {
      continue;
    }
    const dx = x1 - x0;
    const dy = y1 - y0;
    let tMin = 0;
    let tMax = minT;
    let hit = true;
    if (Math.abs(dx) < 1e-6) {
      if (x0 < rect.x || x0 > rect.x + rect.width) {
        hit = false;
      }
    } else {
      const invDx = 1 / dx;
      let t1 = (rect.x - x0) * invDx;
      let t2 = (rect.x + rect.width - x0) * invDx;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) {
        hit = false;
      }
    }
    if (hit) {
      if (Math.abs(dy) < 1e-6) {
        if (y0 < rect.y || y0 > rect.y + rect.height) {
          hit = false;
        }
      } else {
        const invDy = 1 / dy;
        let t1 = (rect.y - y0) * invDy;
        let t2 = (rect.y + rect.height - y0) * invDy;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) {
          hit = false;
        }
      }
    }
    if (hit && tMin < minT) {
      minT = Math.max(0, tMin);
    }
  }

  if (isTileBlocked) {
    const steps = Math.max(1, Math.ceil(rayLength / (TILE_SIZE * 0.5)));
    for (let s = 1; s <= steps; s += 1) {
      const t = s / steps;
      if (t >= minT) {
        break;
      }
      const px = x0 + dirX * rayLength * t;
      const py = y0 + dirY * rayLength * t;
      const tx = Math.floor(px / TILE_SIZE);
      const ty = Math.floor(py / TILE_SIZE);
      if (isTileBlocked(tx, ty)) {
        minT = t;
        break;
      }
    }
  }

  return minT;
}

export function hasTileGridLineOfSight(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  colliders: readonly CollisionRect[] = [],
  isTileBlocked?: TileBlockedPredicate | null,
): boolean {
  const sx = sanitizeFinite(x0, 0);
  const sy = sanitizeFinite(y0, 0);
  const ex = sanitizeFinite(x1, sx);
  const ey = sanitizeFinite(y1, sy);
  const dx = ex - sx;
  const dy = ey - sy;
  if (Math.hypot(dx, dy) < 1e-3) {
    return true;
  }

  for (let i = 0; i < colliders.length; i += 1) {
    const rect = colliders[i];
    if (!isValidCollisionRect(rect) || rect.isOneWay) {
      continue;
    }
    if (segmentIntersectsAabb(sx, sy, ex, ey, rect)) {
      return false;
    }
  }

  if (!isTileBlocked) {
    return true;
  }

  let tx = Math.floor(sx / TILE_SIZE);
  let ty = Math.floor(sy / TILE_SIZE);
  const startTx = tx;
  const startTy = ty;
  const endTx = Math.floor(ex / TILE_SIZE);
  const endTy = Math.floor(ey / TILE_SIZE);

  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const tDeltaX = dx !== 0 ? Math.abs(TILE_SIZE / dx) : Number.POSITIVE_INFINITY;
  const tDeltaY = dy !== 0 ? Math.abs(TILE_SIZE / dy) : Number.POSITIVE_INFINITY;
  const nextBoundX = stepX > 0 ? (tx + 1) * TILE_SIZE : tx * TILE_SIZE;
  const nextBoundY = stepY > 0 ? (ty + 1) * TILE_SIZE : ty * TILE_SIZE;
  let tMaxX = dx !== 0 ? Math.abs((nextBoundX - sx) / dx) : Number.POSITIVE_INFINITY;
  let tMaxY = dy !== 0 ? Math.abs((nextBoundY - sy) / dy) : Number.POSITIVE_INFINITY;

  const maxSteps = 128;
  for (let step = 0; step < maxSteps; step += 1) {
    if ((tx !== startTx || ty !== startTy) && isTileBlocked(tx, ty)) {
      return false;
    }
    if (tx === endTx && ty === endTy) {
      return true;
    }
    if (tMaxX < tMaxY) {
      tMaxX += tDeltaX;
      tx += stepX;
    } else {
      tMaxY += tDeltaY;
      ty += stepY;
    }
  }

  return true;
}

export function computeWhiskerSteering(
  x: number,
  y: number,
  hitboxRadius: number,
  desiredDirX: number,
  desiredDirY: number,
  colliders: readonly CollisionRect[] = [],
  worldBounds?: CameraBounds | null,
  isTileBlocked?: TileBlockedPredicate | null,
  horizontalOnly = false,
): { x: number; y: number; forwardClearance: number } {
  const desired = normalizeVector2D(
    desiredDirX,
    horizontalOnly ? 0 : desiredDirY,
  );
  if (!desired.active) {
    return { x: 0, y: 0, forwardClearance: 1 };
  }

  const rayLength = Math.max(8, hitboxRadius) + AI_WHISKER_LENGTH_PX;
  const forwardClearance = raycastClearanceFraction(
    x,
    y,
    desired.x,
    desired.y,
    rayLength,
    colliders,
    worldBounds,
    isTileBlocked,
  );

  if (horizontalOnly) {
    return {
      x: desired.x,
      y: 0,
      forwardClearance,
    };
  }

  let accumX = desired.x * (0.45 + 0.55 * forwardClearance);
  let accumY = desired.y * (0.45 + 0.55 * forwardClearance);
  let bestScore = -10;
  let bestDirX = desired.x;
  let bestDirY = desired.y;

  for (let i = 0; i < WHISKER_DIRS.length; i += 1) {
    const [wx, wy] = WHISKER_DIRS[i];
    const clear = raycastClearanceFraction(
      x,
      y,
      wx,
      wy,
      rayLength,
      colliders,
      worldBounds,
      isTileBlocked,
    );
    const align = wx * desired.x + wy * desired.y;
    const score = align * 0.72 + clear * 0.48 - (clear < 0.3 ? 0.65 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestDirX = wx;
      bestDirY = wy;
    }
    if (clear < 0.5) {
      const repulse = (0.5 - clear) * 1.4;
      accumX -= wx * repulse;
      accumY -= wy * repulse;
    }
  }

  if (forwardClearance < 0.45) {
    accumX += bestDirX * 0.85;
    accumY += bestDirY * 0.85;
  }

  const steered = normalizeVector2D(accumX, accumY);
  if (!steered.active) {
    return { x: bestDirX, y: bestDirY, forwardClearance };
  }
  return {
    x: steered.x,
    y: steered.y,
    forwardClearance,
  };
}

export class RoundEnemyAiUnit implements CombatTarget {
  public readonly enemy: PossessableEnemy;
  public readonly role: RoundEnemyTacticalRole;
  public isCombatTrial: boolean;
  public patrolRangeX: number;
  public attackCooldownSec: number;
  public baseContactDamage: number;
  public projectileSpeed: number;
  public flankSign: 1 | -1;

  private aiState: RoundEnemyAiState = 'Patrol';
  private alertRemainingSec = 0;
  private telegraphElapsedSec = 0;
  private attackRemainingSec = 0;
  private cooldownRemainingSec = 0;
  private dodgeRemainingSec = 0;
  private dodgeCooldownRemainingSec = 0;
  private dodgeDirX = 0;
  private dodgeDirY = 0;
  private dodgedHatCount = 0;
  private patrolDir: 1 | -1;
  private outOfSightOrLeashSec = 0;
  private hasLineOfSight = false;
  private aimTargetX: number;
  private aimTargetY: number;
  private aimDirX: number;
  private aimDirY = 0;
  private wasPossessed = false;
  private attackFiredThisCycle = false;
  private currentAiStage: AiAwarenessStage = 0;

  constructor(
    enemy: PossessableEnemy,
    options: RoundEnemyAiUnitOptions = {},
  ) {
    this.enemy = enemy;
    this.role = getEnemyTacticalRole(enemy.archetype);
    this.isCombatTrial = Boolean(options.isCombatTrial ?? false);
    this.patrolRangeX = Math.max(16, sanitizeFinite(options.patrolRangeX, AI_PATROL_RANGE_X));
    this.attackCooldownSec = Math.max(
      0.4,
      sanitizeFinite(options.attackCooldownSec, AI_DEFAULT_COOLDOWN_SEC),
    );
    this.baseContactDamage = Math.max(
      0,
      sanitizeFinite(options.baseContactDamage, COMBAT_ENEMY_CONTACT_BASE_DMG),
    );
    this.projectileSpeed = Math.max(
      80,
      sanitizeFinite(options.projectileSpeed, AI_RANGED_PROJECTILE_SPEED),
    );
    this.flankSign = options.flankSign === -1 ? -1 : 1;
    this.patrolDir = enemy.facing === -1 ? -1 : 1;
    this.aimTargetX = enemy.x + enemy.facing * 48;
    this.aimTargetY = enemy.y;
    this.aimDirX = enemy.facing;
  }

  public get id(): string {
    return this.enemy.id;
  }

  public get x(): number {
    return this.enemy.x;
  }

  public get y(): number {
    return this.enemy.y;
  }

  public get hitboxRadius(): number {
    return this.enemy.spec.hitboxRadius;
  }

  public get hp(): number {
    return this.enemy.hp;
  }

  public get maxHp(): number {
    return this.enemy.maxHp;
  }

  public get defeated(): boolean {
    return this.enemy.defeated;
  }

  public get possessed(): boolean {
    return this.enemy.possessed;
  }

  public get vx(): number {
    return this.enemy.vx;
  }

  public set vx(value: number) {
    if (Number.isFinite(value)) {
      this.enemy.vx = value;
    }
  }

  public get vy(): number {
    return this.enemy.vy;
  }

  public set vy(value: number) {
    if (Number.isFinite(value)) {
      this.enemy.vy = value;
    }
  }

  public get contactDamage(): number {
    if (!this.isHostileNow()) {
      return 0;
    }
    return computeEnemyContactDamage(this.baseContactDamage, this.currentAiStage);
  }

  public get isAttacking(): boolean {
    return this.aiState === 'Attack' && !this.enemy.defeated && !this.enemy.possessed;
  }

  public getAiState(): RoundEnemyAiState {
    return this.aiState;
  }

  public getOpticalFlashPhase(): OpticalFlashPhase {
    if (this.aiState !== 'Telegraph') {
      return 'none';
    }
    return this.telegraphElapsedSec < AI_TELEGRAPH_DURATION_SEC * 0.5
      ? 'amber'
      : 'red';
  }

  public getTelegraphProgress(): number {
    if (this.aiState !== 'Telegraph') {
      return 0;
    }
    return clampValue(this.telegraphElapsedSec / AI_TELEGRAPH_DURATION_SEC, 0, 1);
  }

  public isHostileNow(): boolean {
    if (this.enemy.defeated || this.enemy.possessed) {
      return false;
    }
    if (this.enemy.neutralTraining && !this.isCombatTrial) {
      return false;
    }
    return this.currentAiStage >= 1 || this.isCombatTrial;
  }

  public setCombatTrial(enabled: boolean): void {
    this.isCombatTrial = Boolean(enabled);
  }

  public applyDamage(amount: number): { damageApplied: number; destroyed: boolean } {
    const res = this.enemy.applyDamage(amount);
    if (res.destroyed) {
      this.aiState = 'Patrol';
      this.telegraphElapsedSec = 0;
      this.attackRemainingSec = 0;
      this.alertRemainingSec = 0;
    }
    return {
      damageApplied: res.damageApplied,
      destroyed: res.destroyed,
    };
  }

  public applyStun(durationSec: number): number {
    const applied = this.enemy.applyStun(durationSec);
    if (applied > 0 && !this.enemy.defeated) {
      this.aiState = 'Stun';
      this.telegraphElapsedSec = 0;
      this.attackRemainingSec = 0;
      this.alertRemainingSec = 0;
      this.dodgeRemainingSec = 0;
    }
    return applied;
  }

  public step(
    context: RoundEnemyAiStepContext,
    coordinator: CombatCoordinator,
    separationX: number,
    separationY: number,
    dt: number = FIXED_TIMESTEP_SEC,
  ): InternalUnitStepOutcome {
    const safeDt =
      typeof dt === 'number' && Number.isFinite(dt) && dt > 0
        ? Math.min(dt, MAX_FRAME_DELTA_SEC)
        : 0;
    this.currentAiStage = clampStage(context.aiAwarenessStage);

    if (this.enemy.defeated) {
      coordinator.releaseAttackToken(this.enemy.id);
      this.aiState = 'Patrol';
      this.telegraphElapsedSec = 0;
      this.attackRemainingSec = 0;
      this.hasLineOfSight = false;
      return { attackEvent: null, didHatDodge: false };
    }

    if (this.enemy.possessed) {
      this.wasPossessed = true;
      coordinator.releaseAttackToken(this.enemy.id);
      this.aiState = 'Patrol';
      this.telegraphElapsedSec = 0;
      this.attackRemainingSec = 0;
      this.alertRemainingSec = 0;
      this.dodgeRemainingSec = 0;
      return { attackEvent: null, didHatDodge: false };
    }

    if (this.wasPossessed) {
      this.wasPossessed = false;
      this.aiState = 'Cooldown';
      this.cooldownRemainingSec = Math.max(
        this.cooldownRemainingSec,
        AI_POST_POSSESSION_COOLDOWN_SEC,
      );
    }

    this.enemy.updateTimers(safeDt);
    if (this.dodgeCooldownRemainingSec > 0) {
      this.dodgeCooldownRemainingSec = Math.max(
        0,
        this.dodgeCooldownRemainingSec - safeDt,
      );
    }

    const colliders = context.colliders ?? [];
    const isTileBlocked = context.isTileBlocked ?? null;
    const worldBounds = context.worldBounds ?? null;

    if (this.enemy.isStunned()) {
      coordinator.releaseAttackToken(this.enemy.id);
      this.aiState = 'Stun';
      this.telegraphElapsedSec = 0;
      this.attackRemainingSec = 0;
      this.alertRemainingSec = 0;
      this.dodgeRemainingSec = 0;
      this.enemy.stepMovement(
        {
          moveX: 0,
          moveY: 0,
          colliders,
          tileProvider: context.tileProvider,
          worldBounds,
          collisionSolver: context.collisionSolver,
        },
        safeDt,
      );
      return { attackEvent: null, didHatDodge: false };
    }

    if (this.aiState === 'Stun') {
      this.aiState = 'Cooldown';
      this.cooldownRemainingSec = AI_POST_STUN_COOLDOWN_SEC;
    }

    let didHatDodge = false;
    if (
      this.enemy.archetype === 'ScoutDrone' &&
      this.currentAiStage >= 2 &&
      this.isHostileNow() &&
      this.dodgeCooldownRemainingSec <= 0 &&
      this.dodgeRemainingSec <= 0 &&
      context.hat
    ) {
      didHatDodge = this.tryStartScoutHatSidestep(
        context.hat,
        colliders,
        worldBounds,
        isTileBlocked,
      );
    }

    if (this.dodgeRemainingSec > 0) {
      this.dodgeRemainingSec = Math.max(0, this.dodgeRemainingSec - safeDt);
      const dodgeSpeed = AI_SCOUT_DODGE_DISTANCE_PX / AI_SCOUT_DODGE_DURATION_SEC;
      this.enemy.vx = this.dodgeDirX * dodgeSpeed;
      this.enemy.vy = this.dodgeDirY * dodgeSpeed;
      this.enemy.stepMovement(
        {
          moveX: this.dodgeDirX,
          moveY: this.dodgeDirY,
          colliders,
          tileProvider: context.tileProvider,
          worldBounds,
          collisionSolver: context.collisionSolver,
        },
        safeDt,
      );
      this.faceHeroOrHatThreat(context.hero, context.hat ?? null);
      return { attackEvent: null, didHatDodge };
    }

    const hero = context.hero;
    const hostile = this.isHostileNow() && hero !== null;
    const visionRadius = getVisionRadiusForStage(this.currentAiStage);
    const distToHero = hero
      ? Math.hypot(hero.x - this.enemy.x, hero.y - this.enemy.y)
      : Number.POSITIVE_INFINITY;
    this.hasLineOfSight = Boolean(
      hostile &&
        hero &&
        distToHero <= AI_LEASH_DISTANCE * 1.1 &&
        hasTileGridLineOfSight(
          this.enemy.x,
          this.enemy.y - 2,
          hero.x,
          hero.y,
          colliders,
          isTileBlocked,
        ),
    );

    if (!hostile || !hero) {
      coordinator.releaseAttackToken(this.enemy.id);
      this.aiState = 'Patrol';
      this.outOfSightOrLeashSec = 0;
      this.stepPatrolMovement(
        separationX,
        separationY,
        colliders,
        context.tileProvider,
        worldBounds,
        isTileBlocked,
        context.collisionSolver,
        safeDt,
      );
      return { attackEvent: null, didHatDodge };
    }

    const heroInStaminaFall = hero.state === 'StaminaFall';
    const detectRadius =
      heroInStaminaFall && this.currentAiStage >= 2
        ? visionRadius * 1.25
        : visionRadius;
    const heroDetected = distToHero <= detectRadius && this.hasLineOfSight;

    if (this.aiState === 'Patrol') {
      if (heroDetected) {
        this.outOfSightOrLeashSec = 0;
        this.aiState = 'Alert';
        this.alertRemainingSec = AI_ALERT_DURATION_SEC;
        this.updateAimLock(hero);
        coordinator.notifyAlert(this.enemy.id);
      } else {
        this.stepPatrolMovement(
          separationX,
          separationY,
          colliders,
          context.tileProvider,
          worldBounds,
          isTileBlocked,
          context.collisionSolver,
          safeDt,
        );
        return { attackEvent: null, didHatDodge };
      }
    }

    if (distToHero > AI_LEASH_DISTANCE || !this.hasLineOfSight) {
      this.outOfSightOrLeashSec += safeDt;
      if (this.outOfSightOrLeashSec >= AI_LEASH_TIMEOUT_SEC) {
        coordinator.releaseAttackToken(this.enemy.id);
        this.aiState = 'Patrol';
        this.outOfSightOrLeashSec = 0;
        this.telegraphElapsedSec = 0;
        this.attackRemainingSec = 0;
        this.stepPatrolMovement(
          separationX,
          separationY,
          colliders,
          context.tileProvider,
          worldBounds,
          isTileBlocked,
          context.collisionSolver,
          safeDt,
        );
        return { attackEvent: null, didHatDodge };
      }
    } else {
      this.outOfSightOrLeashSec = 0;
    }

    let attackEvent: RoundEnemyAttackEvent | null = null;
    let moveX = 0;
    let moveY = 0;

    switch (this.aiState) {
      case 'Alert': {
        this.alertRemainingSec = Math.max(0, this.alertRemainingSec - safeDt);
        this.updateAimLock(hero);
        if (this.alertRemainingSec <= 0) {
          this.aiState = this.resolveEngagedMoveState(distToHero, heroInStaminaFall);
        }
        break;
      }

      case 'Pursue': {
        const targetPos = this.computePursueTarget(hero);
        const desired = normalizeVector2D(
          targetPos.x - this.enemy.x,
          this.enemy.spec.moveMode === 'ground' ? 0 : targetPos.y - this.enemy.y,
        );
        const steered = computeWhiskerSteering(
          this.enemy.x,
          this.enemy.y,
          this.enemy.spec.hitboxRadius,
          desired.x,
          desired.y,
          colliders,
          worldBounds,
          isTileBlocked,
          this.enemy.spec.moveMode === 'ground',
        );
        moveX = steered.x;
        moveY = steered.y;
        if (this.role === 'melee_heavy' && steered.forwardClearance < 0.35) {
          moveX *= 0.2;
        }
        this.updateAimLock(hero);

        const readyForAttack = this.isReadyToTelegraph(distToHero);
        if (readyForAttack && coordinator.requestAttackToken(this.enemy.id)) {
          this.beginTelegraph(hero);
        } else if (
          this.role === 'ranged_support' &&
          distToHero >= AI_RANGED_ORBIT_MIN_DIST &&
          distToHero <= AI_RANGED_ORBIT_MAX_DIST
        ) {
          this.aiState = 'Reposition';
        }
        break;
      }

      case 'Reposition': {
        const orbitMove = this.computeRangedOrbitMove(
          hero,
          distToHero,
          colliders,
          worldBounds,
          isTileBlocked,
        );
        moveX = orbitMove.x;
        moveY = orbitMove.y;
        this.updateAimLock(hero);

        if (distToHero > AI_RANGED_ORBIT_MAX_DIST + 20) {
          this.aiState = 'Pursue';
        } else if (
          this.isReadyToTelegraph(distToHero) &&
          coordinator.requestAttackToken(this.enemy.id)
        ) {
          this.beginTelegraph(hero);
        }
        break;
      }

      case 'Telegraph': {
        if (!coordinator.requestAttackToken(this.enemy.id)) {
          this.telegraphElapsedSec = 0;
          this.aiState = this.resolveEngagedMoveState(distToHero, heroInStaminaFall);
          break;
        }
        this.telegraphElapsedSec += safeDt;
        if (this.getTelegraphProgress() < AI_TELEGRAPH_LOCK_PROGRESS) {
          this.updateAimLock(hero);
        }
        if (this.telegraphElapsedSec >= AI_TELEGRAPH_DURATION_SEC) {
          this.telegraphElapsedSec = AI_TELEGRAPH_DURATION_SEC;
          this.aiState = 'Attack';
          this.attackFiredThisCycle = false;
          this.attackRemainingSec =
            this.role === 'melee_heavy'
              ? AI_MELEE_ATTACK_DURATION_SEC
              : AI_RANGED_ATTACK_DURATION_SEC;
        }
        break;
      }

      case 'Attack': {
        this.attackRemainingSec = Math.max(0, this.attackRemainingSec - safeDt);
        if (!this.attackFiredThisCycle) {
          this.attackFiredThisCycle = true;
          attackEvent = this.buildAttackEvent();
          coordinator.emitAttackSfx(this.role);
          if (this.enemy.archetype === 'ShieldSphere') {
            this.enemy.shieldRecoveryRemainingSec =
              SHIELD_SPHERE_RECOVERY_WINDOW_SEC;
          }
        }
        if (this.role === 'melee_heavy') {
          moveX = this.aimDirX * 1.15;
          moveY =
            this.enemy.spec.moveMode === 'ground'
              ? 0
              : this.aimDirY * 1.15;
        }
        if (this.attackRemainingSec <= 0) {
          coordinator.releaseAttackToken(this.enemy.id);
          this.aiState = 'Cooldown';
          this.cooldownRemainingSec = this.attackCooldownSec;
        }
        break;
      }

      case 'Cooldown': {
        this.cooldownRemainingSec = Math.max(0, this.cooldownRemainingSec - safeDt);
        if (this.role === 'ranged_support') {
          const orbit = this.computeRangedOrbitMove(
            hero,
            distToHero,
            colliders,
            worldBounds,
            isTileBlocked,
          );
          moveX = orbit.x * 0.65;
          moveY = orbit.y * 0.65;
        }
        if (this.cooldownRemainingSec <= 0) {
          this.aiState = this.resolveEngagedMoveState(distToHero, heroInStaminaFall);
        }
        break;
      }

      default:
        break;
    }

    const combinedMove = this.applySeparationToMove(
      moveX,
      moveY,
      separationX,
      separationY,
    );
    this.enemy.stepMovement(
      {
        moveX: combinedMove.x,
        moveY: combinedMove.y,
        colliders,
        tileProvider: context.tileProvider,
        worldBounds,
        collisionSolver: context.collisionSolver,
      },
      safeDt,
    );

    if (
      this.aiState !== 'Cooldown' ||
      this.enemy.shieldRecoveryRemainingSec <= 0
    ) {
      this.faceHeroOrHatThreat(hero, context.hat ?? null);
    }

    return { attackEvent, didHatDodge };
  }

  public getSnapshot(
    coordinator?: CombatCoordinator,
  ): RoundEnemyAiSnapshot {
    return {
      id: this.enemy.id,
      archetype: this.enemy.archetype,
      role: this.role,
      aiState: this.aiState,
      opticalFlashPhase: this.getOpticalFlashPhase(),
      telegraphElapsedSec: this.telegraphElapsedSec,
      telegraphDurationSec: AI_TELEGRAPH_DURATION_SEC,
      telegraphProgress: this.getTelegraphProgress(),
      hasAttackToken: coordinator ? coordinator.hasAttackToken(this.enemy.id) : false,
      isAttacking: this.isAttacking,
      isCombatTrial: this.isCombatTrial,
      isHostileNow: this.isHostileNow(),
      alertRemainingSec: this.alertRemainingSec,
      attackRemainingSec: this.attackRemainingSec,
      cooldownRemainingSec: this.cooldownRemainingSec,
      dodgeCooldownRemainingSec: this.dodgeCooldownRemainingSec,
      dodgedHatCount: this.dodgedHatCount,
      outOfSightOrLeashSec: this.outOfSightOrLeashSec,
      hasLineOfSight: this.hasLineOfSight,
      aimTargetX: this.aimTargetX,
      aimTargetY: this.aimTargetY,
      aimDirX: this.aimDirX,
      aimDirY: this.aimDirY,
      patrolAnchorX: this.enemy.patrolAnchorX,
      patrolAnchorY: this.enemy.patrolAnchorY,
      enemy: this.enemy.getSnapshot(),
    };
  }

  private resolveEngagedMoveState(
    distToHero: number,
    heroInStaminaFall: boolean,
  ): 'Pursue' | 'Reposition' {
    if (this.role === 'melee_heavy' || heroInStaminaFall) {
      return 'Pursue';
    }
    if (
      distToHero >= AI_RANGED_ORBIT_MIN_DIST &&
      distToHero <= AI_RANGED_ORBIT_MAX_DIST
    ) {
      return 'Reposition';
    }
    return 'Pursue';
  }

  private isReadyToTelegraph(distToHero: number): boolean {
    if (!this.hasLineOfSight) {
      return false;
    }
    if (this.role === 'melee_heavy') {
      return distToHero <= AI_MELEE_ATTACK_RANGE_PX;
    }
    return distToHero <= AI_RANGED_ORBIT_MAX_DIST + 25;
  }

  private beginTelegraph(hero: RoundEnemyAiHeroTarget): void {
    this.aiState = 'Telegraph';
    this.telegraphElapsedSec = 0;
    this.updateAimLock(hero);
  }

  private updateAimLock(hero: RoundEnemyAiHeroTarget): void {
    const intercept = computeLeadInterceptPoint(
      this.enemy.x,
      this.enemy.y,
      hero.x,
      hero.y,
      hero.vx,
      hero.vy,
      this.projectileSpeed,
      this.currentAiStage,
    );
    this.aimTargetX = intercept.x;
    this.aimTargetY = intercept.y;
    const dir = normalizeVector2D(
      intercept.x - this.enemy.x,
      intercept.y - this.enemy.y,
    );
    if (dir.active) {
      this.aimDirX = dir.x;
      this.aimDirY = dir.y;
    } else {
      this.aimDirX = hero.x < this.enemy.x ? -1 : 1;
      this.aimDirY = 0;
    }
  }

  private buildAttackEvent(): RoundEnemyAttackEvent {
    const isRanged = this.role === 'ranged_support';
    return {
      enemyId: this.enemy.id,
      archetype: this.enemy.archetype,
      role: this.role,
      originX: this.enemy.x + this.aimDirX * (this.enemy.spec.halfWidth + 4),
      originY: this.enemy.y + this.aimDirY * (this.enemy.spec.halfHeight + 4),
      targetX: this.aimTargetX,
      targetY: this.aimTargetY,
      dirX: this.aimDirX,
      dirY: this.aimDirY,
      leadFactor: getLeadFactorForStage(this.currentAiStage),
      damage: isRanged
        ? computeEnemyContactDamage(AI_RANGED_BOLT_DAMAGE, this.currentAiStage)
        : this.contactDamage,
      projectileSpeed: isRanged ? this.projectileSpeed : this.enemy.spec.moveSpeed * 1.35,
      isRanged,
    };
  }

  private computePursueTarget(
    hero: RoundEnemyAiHeroTarget,
  ): { x: number; y: number } {
    if (hero.state === 'StaminaFall') {
      return {
        x: hero.x + hero.vx * AI_STAMINA_FALL_PREDICT_SEC,
        y: hero.y + Math.max(0, hero.vy) * AI_STAMINA_FALL_PREDICT_SEC * 0.5,
      };
    }
    return { x: hero.x, y: hero.y };
  }

  private computeRangedOrbitMove(
    hero: RoundEnemyAiHeroTarget,
    distToHero: number,
    colliders: readonly CollisionRect[],
    worldBounds?: CameraBounds | null,
    isTileBlocked?: TileBlockedPredicate | null,
  ): { x: number; y: number } {
    const toHero = normalizeVector2D(
      hero.x - this.enemy.x,
      hero.y - this.enemy.y,
    );
    const rx = toHero.active ? toHero.x : this.enemy.facing;
    const ry = toHero.active ? toHero.y : 0;
    const radialWeight = clampValue(
      (distToHero - AI_RANGED_ORBIT_IDEAL_DIST) / 45,
      -1,
      1,
    );
    const tangX = -ry * this.flankSign;
    const tangY = rx * this.flankSign;
    const desired = normalizeVector2D(
      rx * radialWeight + tangX * 0.8,
      ry * radialWeight + tangY * 0.8,
    );
    if (!desired.active) {
      return { x: 0, y: 0 };
    }
    const steered = computeWhiskerSteering(
      this.enemy.x,
      this.enemy.y,
      this.enemy.spec.hitboxRadius,
      desired.x,
      desired.y,
      colliders,
      worldBounds,
      isTileBlocked,
      false,
    );
    if (steered.forwardClearance < 0.25) {
      this.flankSign = this.flankSign === 1 ? -1 : 1;
    }
    return { x: steered.x, y: steered.y };
  }

  private stepPatrolMovement(
    separationX: number,
    separationY: number,
    colliders: readonly CollisionRect[],
    tileProvider: TileCollisionProvider | null | undefined,
    worldBounds: CameraBounds | null,
    isTileBlocked: TileBlockedPredicate | null,
    collisionSolver: CollisionSolver | undefined,
    dt: number,
  ): void {
    const anchorDx = this.enemy.patrolAnchorX - this.enemy.x;
    const anchorDy = this.enemy.patrolAnchorY - this.enemy.y;
    let moveX = 0;
    let moveY = 0;

    if (Math.abs(anchorDx) > this.patrolRangeX) {
      this.patrolDir = anchorDx >= 0 ? 1 : -1;
    }

    const probe = computeWhiskerSteering(
      this.enemy.x,
      this.enemy.y,
      this.enemy.spec.hitboxRadius,
      this.patrolDir,
      0,
      colliders,
      worldBounds,
      isTileBlocked,
      true,
    );
    if (probe.forwardClearance < 0.35) {
      this.patrolDir = this.patrolDir === 1 ? -1 : 1;
    }

    moveX = this.patrolDir * 0.45;
    if (this.enemy.spec.moveMode !== 'ground') {
      moveY = clampValue(anchorDy / 36, -0.45, 0.45);
    }

    const combined = this.applySeparationToMove(
      moveX,
      moveY,
      separationX,
      separationY,
    );
    this.enemy.stepMovement(
      {
        moveX: combined.x,
        moveY: combined.y,
        colliders,
        tileProvider,
        worldBounds,
        collisionSolver,
      },
      dt,
    );
  }

  private applySeparationToMove(
    moveX: number,
    moveY: number,
    separationX: number,
    separationY: number,
  ): { x: number; y: number } {
    const sx = moveX + separationX;
    const sy = this.enemy.spec.moveMode === 'ground' ? 0 : moveY + separationY;
    const mag = Math.hypot(sx, sy);
    if (mag > 1) {
      return { x: sx / mag, y: sy / mag };
    }
    return { x: sx, y: sy };
  }

  private faceHeroOrHatThreat(
    hero: RoundEnemyAiHeroTarget | null,
    hat: RoundEnemyAiHatThreat | null,
  ): void {
    if (
      this.enemy.archetype === 'ShieldSphere' &&
      this.currentAiStage >= 2 &&
      this.enemy.shieldRecoveryRemainingSec <= 0 &&
      hat &&
      hat.state === 'InFlight'
    ) {
      const hatDist = Math.hypot(hat.x - this.enemy.x, hat.y - this.enemy.y);
      if (hatDist <= 140 && Math.abs(hat.x - this.enemy.x) > 4) {
        this.enemy.facing = hat.x < this.enemy.x ? -1 : 1;
        return;
      }
    }
    if (hero && Math.abs(hero.x - this.enemy.x) > 4) {
      this.enemy.facing = hero.x < this.enemy.x ? -1 : 1;
    }
  }

  private tryStartScoutHatSidestep(
    hat: RoundEnemyAiHatThreat,
    colliders: readonly CollisionRect[],
    worldBounds: CameraBounds | null,
    isTileBlocked: TileBlockedPredicate | null,
  ): boolean {
    if (hat.state !== 'InFlight') {
      return false;
    }
    const dx = this.enemy.x - hat.x;
    const dy = this.enemy.y - hat.y;
    const dist = Math.hypot(dx, dy);
    if (dist > AI_SCOUT_DODGE_DETECT_RADIUS || dist <= 2) {
      return false;
    }
    const hatVel = normalizeVector2D(hat.vx ?? 0, hat.vy ?? 0);
    if (!hatVel.active) {
      return false;
    }
    const approachDot = (dx / dist) * hatVel.x + (dy / dist) * hatVel.y;
    if (approachDot < 0.45) {
      return false;
    }
    const perpDist = Math.abs(dx * hatVel.y - dy * hatVel.x);
    if (perpDist > this.enemy.spec.hitboxRadius + 18) {
      return false;
    }

    const optAX = -hatVel.y;
    const optAY = hatVel.x;
    const optBX = hatVel.y;
    const optBY = -hatVel.x;
    const clearA = raycastClearanceFraction(
      this.enemy.x,
      this.enemy.y,
      optAX,
      optAY,
      AI_SCOUT_DODGE_DISTANCE_PX,
      colliders,
      worldBounds,
      isTileBlocked,
    );
    const clearB = raycastClearanceFraction(
      this.enemy.x,
      this.enemy.y,
      optBX,
      optBY,
      AI_SCOUT_DODGE_DISTANCE_PX,
      colliders,
      worldBounds,
      isTileBlocked,
    );
    const chooseA = clearA >= clearB;
    this.dodgeDirX = chooseA ? optAX : optBX;
    this.dodgeDirY = chooseA ? optAY : optBY;
    this.dodgeRemainingSec = AI_SCOUT_DODGE_DURATION_SEC;
    this.dodgeCooldownRemainingSec = AI_SCOUT_DODGE_COOLDOWN_SEC;
    this.dodgedHatCount += 1;
    return true;
  }
}

export class CombatCoordinator {
  private readonly maxAttackTokens: number;
  private readonly eventBus: EventBus | null;
  private readonly units = new Map<string, RoundEnemyAiUnit>();
  private readonly attackTokens = new Set<string>();

  constructor(options: CombatCoordinatorOptions = {}) {
    this.maxAttackTokens = Math.max(
      1,
      Math.floor(sanitizeFinite(options.maxAttackTokens, AI_MAX_ATTACK_TOKENS)),
    );
    this.eventBus =
      options.eventBus === undefined ? engineEventBus : options.eventBus;
  }

  public registerUnit(unit: RoundEnemyAiUnit): RoundEnemyAiUnit {
    this.units.set(unit.id, unit);
    return unit;
  }

  public registerEnemy(
    enemy: PossessableEnemy,
    options?: RoundEnemyAiUnitOptions,
  ): RoundEnemyAiUnit {
    const unit = new RoundEnemyAiUnit(enemy, options);
    this.units.set(unit.id, unit);
    return unit;
  }

  public unregister(enemyId: string): boolean {
    this.attackTokens.delete(enemyId);
    return this.units.delete(enemyId);
  }

  public clear(): void {
    this.attackTokens.clear();
    this.units.clear();
  }

  public getUnit(enemyId: string): RoundEnemyAiUnit | undefined {
    return this.units.get(enemyId);
  }

  public getUnits(): RoundEnemyAiUnit[] {
    return Array.from(this.units.values());
  }

  public getCombatTargets(): CombatTarget[] {
    return Array.from(this.units.values());
  }

  public getMaxAttackTokens(): number {
    return this.maxAttackTokens;
  }

  public getActiveTokenHolders(): string[] {
    return Array.from(this.attackTokens);
  }

  public hasAttackToken(enemyId: string): boolean {
    return this.attackTokens.has(enemyId);
  }

  public requestAttackToken(enemyId: string): boolean {
    if (this.attackTokens.has(enemyId)) {
      return true;
    }
    if (this.attackTokens.size >= this.maxAttackTokens) {
      return false;
    }
    this.attackTokens.add(enemyId);
    return true;
  }

  public releaseAttackToken(enemyId: string): void {
    this.attackTokens.delete(enemyId);
  }

  public notifyAlert(_enemyId: string): void {
    this.eventBus?.emit('audio:sfxRequested', {
      sfxId: 'enemy_alert',
      volume: 0.38,
    });
  }

  public emitAttackSfx(role: RoundEnemyTacticalRole): void {
    this.eventBus?.emit('audio:sfxRequested', {
      sfxId: role === 'melee_heavy' ? 'enemy_slam_lunge' : 'enemy_bolt_fire',
      volume: 0.55,
    });
  }

  public stepAll(
    context: RoundEnemyAiStepContext,
    dt: number = FIXED_TIMESTEP_SEC,
  ): CombatCoordinatorStepResult {
    const unitList = Array.from(this.units.values());
    const attackEvents: RoundEnemyAttackEvent[] = [];
    const telegraphingIds: string[] = [];
    const attackingIds: string[] = [];
    const stunnedIds: string[] = [];
    const dodgedHatIds: string[] = [];

    for (let i = 0; i < unitList.length; i += 1) {
      const unit = unitList[i];
      let sepX = 0;
      let sepY = 0;

      if (!unit.defeated && !unit.possessed) {
        for (let j = 0; j < unitList.length; j += 1) {
          if (i === j) {
            continue;
          }
          const other = unitList[j];
          if (other.defeated || other.possessed) {
            continue;
          }
          const dx = unit.x - other.x;
          const dy = unit.y - other.y;
          const dist = Math.hypot(dx, dy);
          if (dist < AI_SEPARATION_RADIUS) {
            if (dist > 1e-4) {
              const weight = (AI_SEPARATION_RADIUS - dist) / AI_SEPARATION_RADIUS;
              sepX += (dx / dist) * weight * 0.9;
              sepY += (dy / dist) * weight * 0.9;
            } else {
              sepX += i < j ? -0.6 : 0.6;
            }
          }
        }
      }

      const outcome = unit.step(context, this, sepX, sepY, dt);
      if (outcome.attackEvent) {
        attackEvents.push(outcome.attackEvent);
      }
      if (outcome.didHatDodge) {
        dodgedHatIds.push(unit.id);
      }
      const state = unit.getAiState();
      if (state === 'Telegraph') {
        telegraphingIds.push(unit.id);
      } else if (state === 'Attack') {
        attackingIds.push(unit.id);
      } else if (state === 'Stun') {
        stunnedIds.push(unit.id);
      }
    }

    return {
      activeAttackTokens: this.getActiveTokenHolders(),
      attackEvents,
      telegraphingIds,
      attackingIds,
      stunnedIds,
      dodgedHatIds,
    };
  }

  public getSnapshots(): RoundEnemyAiSnapshot[] {
    return Array.from(this.units.values()).map((unit) => unit.getSnapshot(this));
  }
}

export function createRoundEnemyAiUnit(
  enemyOrDef: PossessableEnemy | PossessableEnemyDefinition,
  options?: RoundEnemyAiUnitOptions,
): RoundEnemyAiUnit {
  const enemy =
    enemyOrDef instanceof PossessableEnemy
      ? enemyOrDef
      : createPossessableEnemy(enemyOrDef);
  return new RoundEnemyAiUnit(enemy, options);
}

export function createCombatCoordinator(
  options?: CombatCoordinatorOptions,
): CombatCoordinator {
  return new CombatCoordinator(options);
}
