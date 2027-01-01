import { TILE_SIZE } from '../../ui/theme';
import type { CameraBounds } from '../core/Camera';
import { engineEventBus } from '../core/EventBus';
import type { EventBus } from '../core/EventBus';
import { FIXED_TIMESTEP_SEC, MAX_FRAME_DELTA_SEC } from '../core/GameLoop';
import { normalizeVector2D } from '../core/InputVector';
import type { HeroEntity } from '../entities/HeroEntity';
import {
  PossessableEnemy,
  SHIELD_SPHERE_GUARD_HALF_COS,
} from '../entities/PossessableEnemy';
import type { TileBlockedPredicate } from '../entities/RoundEnemyAi';
import { isValidCollisionRect } from '../physics/CollisionSolver';
import type { CollisionRect } from '../physics/CollisionSolver';
import type { ParticlePool } from '../render/ParticlePool';
import { COMBAT_BOLT_BASE_DMG } from './CombatPrimitives';

export const MAX_PROJECTILE_POOL_SIZE = 64;
export const MAX_PROJECTILE_IMPACT_BURSTS = 32;
export const PROJECTILE_DEFAULT_DAMAGE = COMBAT_BOLT_BASE_DMG;
export const PROJECTILE_DEFAULT_SPEED = 215;
export const PROJECTILE_DEFAULT_RADIUS = 4;
export const PROJECTILE_REFLECTED_RADIUS = 6;
export const PROJECTILE_DEFAULT_MAX_LIFE_SEC = 4.0;
export const PROJECTILE_REFLECT_DAMAGE_MULT = 1.5;
export const PROJECTILE_REFLECT_SPEED_MULT = 1.35;
export const SHIELD_REFLECTOR_DOME_RADIUS = 24;

const PROJECTILE_IMPACT_BURST_DURATION_SEC = 0.22;
const PROJECTILE_HERO_KNOCKBACK_SPEED = 165;
const PROJECTILE_HERO_KNOCKBACK_VY = -70;
const PROJECTILE_PARRY_STAMINA_RESTORE = 25;
const PROJECTILE_TURRET_REFLECT_STUN_SEC = 0.6;
const PROJECTILE_MAX_SUBSTEP_DIST_FACTOR = 0.85;
const PROJECTILE_MAX_SUBSTEPS = 4;

export type ProjectileKind =
  | 'turret_bolt'
  | 'enemy_bolt'
  | 'drone_bolt'
  | 'seeker_orb'
  | 'scrap_bolt'
  | 'reflected_bolt';

export type ProjectileOwnerFaction = 'enemy' | 'player' | 'neutral';

export interface ProjectileTurretTarget {
  readonly id: string;
  readonly isTurret?: boolean;
  readonly x: number;
  readonly y: number;
  readonly hitboxRadius: number;
  readonly destroyed: boolean;
  applyDamage(amount: number): { damageApplied: number; destroyed: boolean };
  applyStun?(durationSec: number): number;
}

export interface ProjectileSpawnOptions {
  readonly kind?: ProjectileKind;
  readonly ownerFaction?: ProjectileOwnerFaction;
  readonly x: number;
  readonly y: number;
  readonly dirX?: number;
  readonly dirY?: number;
  readonly vx?: number;
  readonly vy?: number;
  readonly speed?: number;
  readonly damage?: number;
  readonly radius?: number;
  readonly maxLifeSec?: number;
  readonly reflected?: boolean;
  readonly sourceTurretId?: string | null;
  readonly sourceEnemyId?: string | null;
}

export interface PooledProjectileSnapshot {
  readonly id: string;
  readonly slotIndex: number;
  readonly active: boolean;
  readonly kind: ProjectileKind;
  readonly ownerFaction: ProjectileOwnerFaction;
  readonly x: number;
  readonly y: number;
  readonly prevX: number;
  readonly prevY: number;
  readonly vx: number;
  readonly vy: number;
  readonly dirX: number;
  readonly dirY: number;
  readonly angleRad: number;
  readonly speed: number;
  readonly damage: number;
  readonly radius: number;
  readonly reflected: boolean;
  readonly reflectedCount: number;
  readonly reflectedById: string | null;
  readonly sourceTurretId: string | null;
  readonly sourceEnemyId: string | null;
  readonly ageSec: number;
  readonly maxLifeSec: number;
  readonly remainingLifeSec: number;
  readonly lifeProgress: number;
}

export interface ProjectileImpactBurst {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly maxRadius: number;
  readonly ageSec: number;
  readonly durationSec: number;
  readonly remainingSec: number;
  readonly progress: number;
  readonly alpha: number;
  readonly reflected: boolean;
  readonly ownerFaction: ProjectileOwnerFaction;
  readonly kind: ProjectileKind;
}

export type ProjectileCombatDamageHandler = (
  damage: number,
  source: string,
  knockbackVx: number,
  knockbackVy: number,
  projectile: PooledProjectileSnapshot,
) => boolean | void;

export interface ProjectilePoolOptions {
  readonly maxSize?: number;
  readonly maxImpactBursts?: number;
  readonly eventBus?: EventBus | null;
  readonly particlePool?: ParticlePool | null;
  readonly worldBounds?: CameraBounds | null;
}

export interface ProjectilePoolStepContext {
  readonly hero?: HeroEntity | null;
  readonly enemies?: readonly PossessableEnemy[];
  readonly turrets?: readonly ProjectileTurretTarget[];
  readonly colliders?: readonly CollisionRect[];
  readonly worldBounds?: CameraBounds | null;
  readonly isTileBlocked?: TileBlockedPredicate | null;
  readonly activeSweep?: {
    readonly x: number;
    readonly y: number;
    readonly radius: number;
    readonly parryActive: boolean;
    readonly dirX?: number;
    readonly dirY?: number;
  } | null;
  readonly shieldAuraActive?: boolean;
  readonly onHeroHit?: ProjectileCombatDamageHandler | null;
}

export interface ProjectilePoolStepResult {
  readonly activeCount: number;
  readonly hitHero: boolean;
  readonly heroDamageApplied: number;
  readonly reflectedIds: readonly string[];
  readonly parriedIds: readonly string[];
  readonly hitEnemyIds: readonly string[];
  readonly hitTurretIds: readonly string[];
  readonly wallHitIds: readonly string[];
  readonly expiredIds: readonly string[];
  readonly cloakedPassIds: readonly string[];
}

export interface ProjectilePoolSnapshot {
  readonly capacity: number;
  readonly maxSize: number;
  readonly activeCount: number;
  readonly projectiles: readonly PooledProjectileSnapshot[];
  readonly activeProjectiles: readonly PooledProjectileSnapshot[];
  readonly impactBursts: readonly ProjectileImpactBurst[];
  readonly totalSpawned: number;
  readonly totalReflected: number;
  readonly totalImpacts: number;
  readonly droppedWhenFull: number;
}

interface PooledProjectileSlot {
  readonly slotIndex: number;
  id: string;
  active: boolean;
  kind: ProjectileKind;
  ownerFaction: ProjectileOwnerFaction;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  dirX: number;
  dirY: number;
  speed: number;
  damage: number;
  radius: number;
  reflected: boolean;
  reflectedCount: number;
  reflectedById: string | null;
  sourceTurretId: string | null;
  sourceEnemyId: string | null;
  ageSec: number;
  maxLifeSec: number;
  cloakedPassedIds: Set<string>;
}

interface MutableImpactBurst {
  id: number;
  x: number;
  y: number;
  maxRadius: number;
  ageSec: number;
  durationSec: number;
  reflected: boolean;
  ownerFaction: ProjectileOwnerFaction;
  kind: ProjectileKind;
}

function sanitizeFinite(value: number | undefined, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clampValue(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return value < min ? min : value > max ? max : value;
}

function circlesOverlap(
  ax: number,
  ay: number,
  ar: number,
  bx: number,
  by: number,
  br: number,
): boolean {
  const dx = ax - bx;
  const dy = ay - by;
  const r = Math.max(0, ar) + Math.max(0, br);
  return dx * dx + dy * dy <= r * r;
}

function circleIntersectsRect(
  cx: number,
  cy: number,
  radius: number,
  rect: CollisionRect,
): boolean {
  const closestX = clampValue(cx, rect.x, rect.x + rect.width);
  const closestY = clampValue(cy, rect.y, rect.y + rect.height);
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy <= radius * radius;
}

function isOutsideBounds(
  x: number,
  y: number,
  radius: number,
  bounds: CameraBounds,
): boolean {
  return (
    x + radius < bounds.minX ||
    x - radius > bounds.maxX ||
    y + radius < bounds.minY ||
    y - radius > bounds.maxY
  );
}

function createEmptySlot(slotIndex: number): PooledProjectileSlot {
  return {
    slotIndex,
    id: '',
    active: false,
    kind: 'turret_bolt',
    ownerFaction: 'enemy',
    x: 0,
    y: 0,
    prevX: 0,
    prevY: 0,
    vx: 0,
    vy: 0,
    dirX: 1,
    dirY: 0,
    speed: PROJECTILE_DEFAULT_SPEED,
    damage: PROJECTILE_DEFAULT_DAMAGE,
    radius: PROJECTILE_DEFAULT_RADIUS,
    reflected: false,
    reflectedCount: 0,
    reflectedById: null,
    sourceTurretId: null,
    sourceEnemyId: null,
    ageSec: 0,
    maxLifeSec: PROJECTILE_DEFAULT_MAX_LIFE_SEC,
    cloakedPassedIds: new Set<string>(),
  };
}

function toProjectileSnapshot(
  slot: PooledProjectileSlot,
): PooledProjectileSnapshot {
  const safeMaxLife = Math.max(0.05, slot.maxLifeSec);
  const remainingLifeSec = Math.max(0, safeMaxLife - slot.ageSec);
  return {
    id: slot.id,
    slotIndex: slot.slotIndex,
    active: slot.active,
    kind: slot.kind,
    ownerFaction: slot.ownerFaction,
    x: slot.x,
    y: slot.y,
    prevX: slot.prevX,
    prevY: slot.prevY,
    vx: slot.vx,
    vy: slot.vy,
    dirX: slot.dirX,
    dirY: slot.dirY,
    angleRad: Math.atan2(slot.dirY, slot.dirX),
    speed: slot.speed,
    damage: slot.damage,
    radius: slot.radius,
    reflected: slot.reflected,
    reflectedCount: slot.reflectedCount,
    reflectedById: slot.reflectedById,
    sourceTurretId: slot.sourceTurretId,
    sourceEnemyId: slot.sourceEnemyId,
    ageSec: slot.ageSec,
    maxLifeSec: safeMaxLife,
    remainingLifeSec,
    lifeProgress: clampValue(slot.ageSec / safeMaxLife, 0, 1),
  };
}

function toImpactBurstSnapshot(
  burst: MutableImpactBurst,
): ProjectileImpactBurst {
  const safeDur = Math.max(0.01, burst.durationSec);
  const progress = clampValue(burst.ageSec / safeDur, 0, 1);
  const radius = Math.max(2, burst.maxRadius * (0.35 + 0.65 * progress));
  return {
    id: burst.id,
    x: burst.x,
    y: burst.y,
    radius,
    maxRadius: burst.maxRadius,
    ageSec: burst.ageSec,
    durationSec: safeDur,
    remainingSec: Math.max(0, safeDur - burst.ageSec),
    progress,
    alpha: clampValue(1 - progress, 0, 1),
    reflected: burst.reflected,
    ownerFaction: burst.ownerFaction,
    kind: burst.kind,
  };
}

export class ProjectilePool {
  private readonly maxSize: number;
  private readonly maxImpactBursts: number;
  private readonly eventBus: EventBus | null;
  private readonly slots: PooledProjectileSlot[] = [];
  private readonly impactBursts: MutableImpactBurst[] = [];
  private worldBounds: CameraBounds | null;

  private nextProjectileSeq = 1;
  private nextBurstId = 1;
  private totalSpawned = 0;
  private totalReflected = 0;
  private totalImpacts = 0;
  private droppedWhenFull = 0;

  constructor(options: ProjectilePoolOptions = {}) {
    this.maxSize = Math.floor(
      clampValue(
        sanitizeFinite(options.maxSize, MAX_PROJECTILE_POOL_SIZE),
        1,
        MAX_PROJECTILE_POOL_SIZE,
      ),
    );
    this.maxImpactBursts = Math.floor(
      clampValue(
        sanitizeFinite(options.maxImpactBursts, MAX_PROJECTILE_IMPACT_BURSTS),
        1,
        MAX_PROJECTILE_IMPACT_BURSTS,
      ),
    );
    this.eventBus =
      options.eventBus === undefined ? engineEventBus : options.eventBus;
    this.worldBounds = options.worldBounds ?? null;

    for (let i = 0; i < this.maxSize; i += 1) {
      this.slots.push(createEmptySlot(i));
    }
  }

  public setWorldBounds(worldBounds: CameraBounds | null): void {
    this.worldBounds = worldBounds;
  }

  public getMaxSize(): number {
    return this.maxSize;
  }

  public getCapacity(): number {
    return this.maxSize;
  }

  public getActiveCount(): number {
    let count = 0;
    for (let i = 0; i < this.slots.length; i += 1) {
      if (this.slots[i].active) {
        count += 1;
      }
    }
    return count;
  }

  public findById(id: string): PooledProjectileSnapshot | null {
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (slot.active && slot.id === id) {
        return toProjectileSnapshot(slot);
      }
    }
    return null;
  }

  public getActiveProjectiles(): PooledProjectileSnapshot[] {
    const snapshots: PooledProjectileSnapshot[] = [];
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (slot.active) {
        snapshots.push(toProjectileSnapshot(slot));
      }
    }
    return snapshots;
  }

  public getSnapshots(): PooledProjectileSnapshot[] {
    return this.getActiveProjectiles();
  }

  public getImpactBursts(): ProjectileImpactBurst[] {
    return this.impactBursts.map(toImpactBurstSnapshot);
  }

  public getSnapshot(): ProjectilePoolSnapshot {
    const projectiles = this.getActiveProjectiles();
    const bursts = this.getImpactBursts();
    return {
      capacity: this.maxSize,
      maxSize: this.maxSize,
      activeCount: projectiles.length,
      projectiles,
      activeProjectiles: projectiles,
      impactBursts: bursts,
      totalSpawned: this.totalSpawned,
      totalReflected: this.totalReflected,
      totalImpacts: this.totalImpacts,
      droppedWhenFull: this.droppedWhenFull,
    };
  }

  public spawn(options: ProjectileSpawnOptions): PooledProjectileSnapshot | null {
    let freeSlot: PooledProjectileSlot | null = null;
    for (let i = 0; i < this.slots.length; i += 1) {
      if (!this.slots[i].active) {
        freeSlot = this.slots[i];
        break;
      }
    }
    if (!freeSlot) {
      this.droppedWhenFull += 1;
      return null;
    }

    const hasDir = options.dirX !== undefined || options.dirY !== undefined;
    const rawDirX = hasDir
      ? sanitizeFinite(options.dirX, 0)
      : sanitizeFinite(options.vx, 0);
    const rawDirY = hasDir
      ? sanitizeFinite(options.dirY, 0)
      : sanitizeFinite(options.vy, 0);
    const norm = normalizeVector2D(rawDirX, rawDirY);
    const dirX = norm.active ? norm.x : 1;
    const dirY = norm.active ? norm.y : 0;

    const fallbackSpeed =
      options.vx !== undefined || options.vy !== undefined
        ? Math.hypot(
            sanitizeFinite(options.vx, 0),
            sanitizeFinite(options.vy, 0),
          )
        : PROJECTILE_DEFAULT_SPEED;
    const speed = Math.max(
      1,
      sanitizeFinite(
        options.speed,
        fallbackSpeed > 1 ? fallbackSpeed : PROJECTILE_DEFAULT_SPEED,
      ),
    );

    const x = sanitizeFinite(options.x, 0);
    const y = sanitizeFinite(options.y, 0);
    const reflected = Boolean(options.reflected ?? false);

    freeSlot.id = `proj_${this.nextProjectileSeq}`;
    this.nextProjectileSeq += 1;
    freeSlot.active = true;
    freeSlot.kind = options.kind ?? (reflected ? 'reflected_bolt' : 'turret_bolt');
    freeSlot.ownerFaction = options.ownerFaction ?? (reflected ? 'player' : 'enemy');
    freeSlot.x = x;
    freeSlot.y = y;
    freeSlot.prevX = x;
    freeSlot.prevY = y;
    freeSlot.dirX = dirX;
    freeSlot.dirY = dirY;
    freeSlot.speed = speed;
    freeSlot.vx = dirX * speed;
    freeSlot.vy = dirY * speed;
    freeSlot.damage = Math.max(
      0,
      sanitizeFinite(options.damage, PROJECTILE_DEFAULT_DAMAGE),
    );
    freeSlot.radius = Math.max(
      1,
      sanitizeFinite(
        options.radius,
        reflected ? PROJECTILE_REFLECTED_RADIUS : PROJECTILE_DEFAULT_RADIUS,
      ),
    );
    freeSlot.reflected = reflected;
    freeSlot.reflectedCount = reflected ? 1 : 0;
    freeSlot.reflectedById = null;
    freeSlot.sourceTurretId = options.sourceTurretId ?? null;
    freeSlot.sourceEnemyId = options.sourceEnemyId ?? null;
    freeSlot.ageSec = 0;
    freeSlot.maxLifeSec = Math.max(
      0.05,
      sanitizeFinite(options.maxLifeSec, PROJECTILE_DEFAULT_MAX_LIFE_SEC),
    );
    freeSlot.cloakedPassedIds.clear();

    this.totalSpawned += 1;
    return toProjectileSnapshot(freeSlot);
  }

  public deactivateById(id: string, spawnBurst = false): boolean {
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (slot.active && slot.id === id) {
        if (spawnBurst) {
          this.recordImpactBurst(slot, slot.radius + 6);
        }
        slot.active = false;
        slot.cloakedPassedIds.clear();
        return true;
      }
    }
    return false;
  }

  public clear(): void {
    for (let i = 0; i < this.slots.length; i += 1) {
      this.slots[i].active = false;
      this.slots[i].cloakedPassedIds.clear();
    }
    this.impactBursts.length = 0;
  }

  public reset(): void {
    this.clear();
    this.nextProjectileSeq = 1;
    this.nextBurstId = 1;
    this.totalSpawned = 0;
    this.totalReflected = 0;
    this.totalImpacts = 0;
    this.droppedWhenFull = 0;
  }

  public update(
    context: ProjectilePoolStepContext = {},
    dt: number = FIXED_TIMESTEP_SEC,
  ): ProjectilePoolStepResult {
    return this.step(context, dt);
  }

  public step(
    context: ProjectilePoolStepContext = {},
    dt: number = FIXED_TIMESTEP_SEC,
  ): ProjectilePoolStepResult {
    const safeDt =
      typeof dt === 'number' && Number.isFinite(dt) && dt > 0
        ? Math.min(dt, MAX_FRAME_DELTA_SEC)
        : 0;

    this.advanceImpactBursts(safeDt);

    const reflectedIds: string[] = [];
    const parriedIds: string[] = [];
    const hitEnemyIds: string[] = [];
    const hitTurretIds: string[] = [];
    const wallHitIds: string[] = [];
    const expiredIds: string[] = [];
    const cloakedPassIds: string[] = [];
    let hitHero = false;
    let heroDamageApplied = 0;

    if (safeDt <= 0) {
      return {
        activeCount: this.getActiveCount(),
        hitHero,
        heroDamageApplied,
        reflectedIds,
        parriedIds,
        hitEnemyIds,
        hitTurretIds,
        wallHitIds,
        expiredIds,
        cloakedPassIds,
      };
    }

    const bounds = context.worldBounds ?? this.worldBounds;
    const colliders = context.colliders ?? [];
    const enemies = context.enemies ?? [];
    const turrets = context.turrets ?? [];
    const hero = context.hero ?? null;

    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (!slot.active) {
        continue;
      }

      slot.prevX = slot.x;
      slot.prevY = slot.y;
      slot.ageSec += safeDt;
      if (slot.ageSec >= slot.maxLifeSec) {
        slot.active = false;
        slot.cloakedPassedIds.clear();
        expiredIds.push(slot.id);
        continue;
      }

      const stepDist = slot.speed * safeDt;
      const maxStepDist = Math.max(2, slot.radius * PROJECTILE_MAX_SUBSTEP_DIST_FACTOR);
      const substeps = Math.max(
        1,
        Math.min(PROJECTILE_MAX_SUBSTEPS, Math.ceil(stepDist / maxStepDist)),
      );
      const subDt = safeDt / substeps;

      for (let sub = 0; sub < substeps; sub += 1) {
        if (!slot.active) {
          break;
        }

        slot.x += slot.vx * subDt;
        slot.y += slot.vy * subDt;

        if (bounds && isOutsideBounds(slot.x, slot.y, slot.radius, bounds)) {
          slot.active = false;
          slot.cloakedPassedIds.clear();
          expiredIds.push(slot.id);
          break;
        }

        if (this.checkWorldCollision(slot, colliders, context.isTileBlocked)) {
          this.recordImpactBurst(slot, slot.radius + 7);
          slot.active = false;
          slot.cloakedPassedIds.clear();
          wallHitIds.push(slot.id);
          break;
        }

        if (slot.ownerFaction === 'enemy') {
          const reflectedByShield = this.tryShieldDomeReflection(
            slot,
            enemies,
            context,
          );
          if (reflectedByShield) {
            reflectedIds.push(slot.id);
            continue;
          }

          const parriedByHero = this.tryHeroParryOrShieldAura(
            slot,
            hero,
            context,
          );
          if (parriedByHero) {
            parriedIds.push(slot.id);
            reflectedIds.push(slot.id);
            continue;
          }

          const passedCloak = this.checkCloakedDronePass(slot, enemies);
          if (passedCloak) {
            cloakedPassIds.push(slot.id);
          }

          const hitResult = this.tryEnemyBoltHitHero(slot, hero, enemies, context);
          if (hitResult.hit) {
            if (hitResult.heroDamaged > 0) {
              hitHero = true;
              heroDamageApplied += hitResult.heroDamaged;
            }
            this.recordImpactBurst(slot, slot.radius + 8);
            slot.active = false;
            slot.cloakedPassedIds.clear();
            break;
          }
        } else if (slot.ownerFaction === 'player') {
          const hitTurret = this.tryPlayerBoltHitTurret(slot, turrets);
          if (hitTurret) {
            hitTurretIds.push(hitTurret.id);
            this.recordImpactBurst(slot, slot.radius + 9);
            slot.active = false;
            slot.cloakedPassedIds.clear();
            break;
          }

          const hitEnemy = this.tryPlayerBoltHitEnemy(slot, enemies);
          if (hitEnemy) {
            hitEnemyIds.push(hitEnemy.id);
            this.recordImpactBurst(slot, slot.radius + 8);
            slot.active = false;
            slot.cloakedPassedIds.clear();
            break;
          }
        }
      }
    }

    return {
      activeCount: this.getActiveCount(),
      hitHero,
      heroDamageApplied,
      reflectedIds,
      parriedIds,
      hitEnemyIds,
      hitTurretIds,
      wallHitIds,
      expiredIds,
      cloakedPassIds,
    };
  }

  private advanceImpactBursts(dt: number): void {
    if (dt <= 0 || this.impactBursts.length === 0) {
      return;
    }
    for (let i = this.impactBursts.length - 1; i >= 0; i -= 1) {
      const burst = this.impactBursts[i];
      burst.ageSec += dt;
      if (burst.ageSec >= burst.durationSec) {
        this.impactBursts.splice(i, 1);
      }
    }
  }

  private recordImpactBurst(
    slot: PooledProjectileSlot,
    maxRadius: number,
    overrideX?: number,
    overrideY?: number,
  ): void {
    this.totalImpacts += 1;
    if (this.impactBursts.length >= this.maxImpactBursts) {
      this.impactBursts.shift();
    }
    this.impactBursts.push({
      id: this.nextBurstId,
      x: overrideX ?? slot.x,
      y: overrideY ?? slot.y,
      maxRadius: Math.max(4, maxRadius),
      ageSec: 0,
      durationSec: PROJECTILE_IMPACT_BURST_DURATION_SEC,
      reflected: slot.reflected,
      ownerFaction: slot.ownerFaction,
      kind: slot.kind,
    });
    this.nextBurstId += 1;
  }

  private checkWorldCollision(
    slot: PooledProjectileSlot,
    colliders: readonly CollisionRect[],
    isTileBlocked?: TileBlockedPredicate | null,
  ): boolean {
    for (let i = 0; i < colliders.length; i += 1) {
      const rect = colliders[i];
      if (!isValidCollisionRect(rect) || rect.isOneWay) {
        continue;
      }
      if (circleIntersectsRect(slot.x, slot.y, slot.radius, rect)) {
        return true;
      }
    }

    if (isTileBlocked) {
      const tileX = Math.floor(slot.x / TILE_SIZE);
      const tileY = Math.floor(slot.y / TILE_SIZE);
      if (isTileBlocked(tileX, tileY)) {
        return true;
      }
    }

    return false;
  }

  private tryShieldDomeReflection(
    slot: PooledProjectileSlot,
    enemies: readonly PossessableEnemy[],
    context: ProjectilePoolStepContext,
  ): boolean {
    for (let i = 0; i < enemies.length; i += 1) {
      const enemy = enemies[i];
      if (
        enemy.defeated ||
        !enemy.possessed ||
        !enemy.isReflectorDomeActive()
      ) {
        continue;
      }
      if (
        !circlesOverlap(
          slot.x,
          slot.y,
          slot.radius,
          enemy.x,
          enemy.y,
          SHIELD_REFLECTOR_DOME_RADIUS,
        )
      ) {
        continue;
      }

      this.routeReflectedProjectile(
        slot,
        enemy.x,
        enemy.y,
        SHIELD_REFLECTOR_DOME_RADIUS,
        enemy.id,
        context,
        0,
      );
      return true;
    }
    return false;
  }

  private tryHeroParryOrShieldAura(
    slot: PooledProjectileSlot,
    hero: HeroEntity | null,
    context: ProjectilePoolStepContext,
  ): boolean {
    const sweep = context.activeSweep;
    if (
      sweep &&
      sweep.parryActive &&
      circlesOverlap(slot.x, slot.y, slot.radius, sweep.x, sweep.y, sweep.radius)
    ) {
      if (hero) {
        hero.setStamina(hero.stamina + PROJECTILE_PARRY_STAMINA_RESTORE, true);
      }
      this.routeReflectedProjectile(
        slot,
        sweep.x,
        sweep.y,
        sweep.radius,
        'hero_parry',
        context,
        PROJECTILE_PARRY_STAMINA_RESTORE,
      );
      return true;
    }

    if (
      context.shieldAuraActive &&
      hero &&
      hero.state !== 'Possessing' &&
      circlesOverlap(
        slot.x,
        slot.y,
        slot.radius,
        hero.x,
        hero.y,
        SHIELD_REFLECTOR_DOME_RADIUS,
      )
    ) {
      this.routeReflectedProjectile(
        slot,
        hero.x,
        hero.y,
        SHIELD_REFLECTOR_DOME_RADIUS,
        'hero_shield_aura',
        context,
        0,
      );
      return true;
    }

    return false;
  }

  private routeReflectedProjectile(
    slot: PooledProjectileSlot,
    originX: number,
    originY: number,
    pushRadius: number,
    deflectorId: string,
    context: ProjectilePoolStepContext,
    staminaRestored: number,
  ): void {
    const target = this.resolveReflectionTarget(slot, originX, originY, context);
    const routeNorm = target
      ? normalizeVector2D(target.x - slot.x, target.y - slot.y)
      : normalizeVector2D(-slot.dirX, -slot.dirY);

    const nextDirX = routeNorm.active ? routeNorm.x : -slot.dirX;
    const nextDirY = routeNorm.active ? routeNorm.y : -slot.dirY;

    slot.ownerFaction = 'player';
    slot.kind = 'reflected_bolt';
    slot.reflected = true;
    slot.reflectedCount += 1;
    slot.reflectedById = deflectorId;
    slot.damage = Math.max(
      1,
      Math.round(slot.damage * PROJECTILE_REFLECT_DAMAGE_MULT),
    );
    slot.speed =
      Math.max(slot.speed, PROJECTILE_DEFAULT_SPEED) *
      PROJECTILE_REFLECT_SPEED_MULT;
    slot.radius = Math.max(slot.radius, PROJECTILE_REFLECTED_RADIUS);
    slot.dirX = nextDirX;
    slot.dirY = nextDirY;
    slot.vx = nextDirX * slot.speed;
    slot.vy = nextDirY * slot.speed;
    slot.ageSec = 0;

    const minClearDist = pushRadius + slot.radius + 2;
    const currentDist = Math.hypot(slot.x - originX, slot.y - originY);
    if (currentDist < minClearDist) {
      slot.x = originX + nextDirX * minClearDist;
      slot.y = originY + nextDirY * minClearDist;
    }

    this.totalReflected += 1;
    this.recordImpactBurst(slot, slot.radius + 10, originX, originY);
    this.eventBus?.emit('combat:parry', {
      reflectedDamage: slot.damage,
      staminaRestored,
    });
    this.eventBus?.emit('audio:sfxRequested', {
      sfxId: 'shield_reflect',
      volume: 0.72,
    });
  }

  private resolveReflectionTarget(
    slot: PooledProjectileSlot,
    originX: number,
    originY: number,
    context: ProjectilePoolStepContext,
  ): { x: number; y: number } | null {
    const turrets = context.turrets ?? [];
    const enemies = context.enemies ?? [];

    if (slot.sourceTurretId) {
      for (let i = 0; i < turrets.length; i += 1) {
        const turret = turrets[i];
        if (!turret.destroyed && turret.id === slot.sourceTurretId) {
          return { x: turret.x, y: turret.y };
        }
      }
    }

    if (slot.sourceEnemyId) {
      for (let i = 0; i < turrets.length; i += 1) {
        const turret = turrets[i];
        if (!turret.destroyed && turret.id === slot.sourceEnemyId) {
          return { x: turret.x, y: turret.y };
        }
      }
      for (let i = 0; i < enemies.length; i += 1) {
        const enemy = enemies[i];
        if (
          !enemy.defeated &&
          !enemy.possessed &&
          enemy.id === slot.sourceEnemyId
        ) {
          return { x: enemy.x, y: enemy.y };
        }
      }
    }

    let bestTarget: { x: number; y: number } | null = null;
    let bestDistSq = Number.POSITIVE_INFINITY;
    for (let i = 0; i < turrets.length; i += 1) {
      const turret = turrets[i];
      if (turret.destroyed) {
        continue;
      }
      const dx = turret.x - originX;
      const dy = turret.y - originY;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestTarget = { x: turret.x, y: turret.y };
      }
    }
    for (let i = 0; i < enemies.length; i += 1) {
      const enemy = enemies[i];
      if (enemy.defeated || enemy.possessed) {
        continue;
      }
      const dx = enemy.x - originX;
      const dy = enemy.y - originY;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestTarget = { x: enemy.x, y: enemy.y };
      }
    }

    return bestTarget;
  }

  private checkCloakedDronePass(
    slot: PooledProjectileSlot,
    enemies: readonly PossessableEnemy[],
  ): boolean {
    for (let i = 0; i < enemies.length; i += 1) {
      const enemy = enemies[i];
      if (enemy.defeated || !enemy.possessed || !enemy.isPhaseCloaked()) {
        continue;
      }
      if (
        !slot.cloakedPassedIds.has(enemy.id) &&
        circlesOverlap(
          slot.x,
          slot.y,
          slot.radius,
          enemy.x,
          enemy.y,
          enemy.spec.hitboxRadius,
        )
      ) {
        slot.cloakedPassedIds.add(enemy.id);
        return true;
      }
    }
    return false;
  }

  private tryEnemyBoltHitHero(
    slot: PooledProjectileSlot,
    hero: HeroEntity | null,
    enemies: readonly PossessableEnemy[],
    context: ProjectilePoolStepContext,
  ): { hit: boolean; heroDamaged: number } {
    for (let i = 0; i < enemies.length; i += 1) {
      const vessel = enemies[i];
      if (vessel.defeated || !vessel.possessed || vessel.isPhaseCloaked()) {
        continue;
      }
      if (
        circlesOverlap(
          slot.x,
          slot.y,
          slot.radius,
          vessel.x,
          vessel.y,
          vessel.spec.hitboxRadius,
        )
      ) {
        vessel.applyDamage(slot.damage);
        return { hit: true, heroDamaged: 0 };
      }
    }

    if (
      !hero ||
      hero.state === 'Possessing' ||
      hero.state === 'ScriptedCutscene'
    ) {
      return { hit: false, heroDamaged: 0 };
    }

    const bounds = hero.getHitboxBounds();
    const hitRect: CollisionRect = {
      x: bounds.left,
      y: bounds.top,
      width: bounds.width,
      height: bounds.height,
    };
    if (!circleIntersectsRect(slot.x, slot.y, slot.radius, hitRect)) {
      return { hit: false, heroDamaged: 0 };
    }

    const kbNorm = normalizeVector2D(slot.dirX, slot.dirY);
    const knockbackVx = (kbNorm.active ? kbNorm.x : 1) * PROJECTILE_HERO_KNOCKBACK_SPEED;
    const knockbackVy = PROJECTILE_HERO_KNOCKBACK_VY;
    const source = slot.sourceTurretId ?? slot.sourceEnemyId ?? 'turret_bolt';

    if (context.onHeroHit) {
      const handled = context.onHeroHit(
        slot.damage,
        source,
        knockbackVx,
        knockbackVy,
        toProjectileSnapshot(slot),
      );
      if (handled === true) {
        return { hit: true, heroDamaged: slot.damage };
      }
      if (handled === false) {
        return { hit: true, heroDamaged: 0 };
      }
    }

    const dmgResult = hero.applyDamage(slot.damage, {
      source,
      knockbackVx,
      knockbackVy,
    });
    if (dmgResult.damageApplied > 0) {
      this.eventBus?.emit('player:damaged', {
        amount: dmgResult.damageApplied,
        currentHp: dmgResult.hpRemaining,
        maxHp: dmgResult.maxHp,
        source,
      });
    }
    return { hit: true, heroDamaged: dmgResult.damageApplied };
  }

  private tryPlayerBoltHitTurret(
    slot: PooledProjectileSlot,
    turrets: readonly ProjectileTurretTarget[],
  ): ProjectileTurretTarget | null {
    for (let i = 0; i < turrets.length; i += 1) {
      const turret = turrets[i];
      if (turret.destroyed) {
        continue;
      }
      if (
        circlesOverlap(
          slot.x,
          slot.y,
          slot.radius,
          turret.x,
          turret.y,
          turret.hitboxRadius,
        )
      ) {
        const result = turret.applyDamage(slot.damage);
        if (!result.destroyed && slot.reflected && turret.applyStun) {
          turret.applyStun(PROJECTILE_TURRET_REFLECT_STUN_SEC);
        }
        this.eventBus?.emit('audio:sfxRequested', {
          sfxId: result.destroyed ? 'turret_destroyed' : 'combat_hit',
          volume: 0.65,
        });
        return turret;
      }
    }
    return null;
  }

  private tryPlayerBoltHitEnemy(
    slot: PooledProjectileSlot,
    enemies: readonly PossessableEnemy[],
  ): PossessableEnemy | null {
    for (let i = 0; i < enemies.length; i += 1) {
      const enemy = enemies[i];
      if (enemy.defeated || enemy.possessed) {
        continue;
      }
      if (
        !circlesOverlap(
          slot.x,
          slot.y,
          slot.radius,
          enemy.x,
          enemy.y,
          enemy.spec.hitboxRadius,
        )
      ) {
        continue;
      }

      if (
        enemy.archetype === 'ShieldSphere' &&
        !enemy.isStunned() &&
        enemy.shieldRecoveryRemainingSec <= 0
      ) {
        const incomingNorm = normalizeVector2D(slot.x - enemy.x, slot.y - enemy.y);
        const frontDot = incomingNorm.active
          ? incomingNorm.x * enemy.facing
          : -slot.dirX * enemy.facing;
        if (frontDot >= SHIELD_SPHERE_GUARD_HALF_COS) {
          this.eventBus?.emit('audio:sfxRequested', {
            sfxId: 'shield_block',
            volume: 0.55,
          });
          return enemy;
        }
      }

      enemy.applyDamage(slot.damage);
      this.eventBus?.emit('audio:sfxRequested', {
        sfxId: 'combat_hit',
        volume: 0.58,
      });
      return enemy;
    }
    return null;
  }
}

export function createProjectilePool(
  options?: ProjectilePoolOptions,
): ProjectilePool {
  return new ProjectilePool(options);
}
