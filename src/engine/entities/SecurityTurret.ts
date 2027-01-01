import type { AiAwarenessStage } from '../../data/schemas';
import { engineEventBus } from '../core/EventBus';
import type { EventBus } from '../core/EventBus';
import { FIXED_TIMESTEP_SEC, MAX_FRAME_DELTA_SEC } from '../core/GameLoop';
import { normalizeVector2D } from '../core/InputVector';
import {
  COMBAT_BOLT_BASE_DMG,
  COMBAT_ENEMY_CONTACT_BASE_DMG,
  computeEnemyContactDamage,
} from '../mechanics/CombatPrimitives';
import type { CombatTarget } from '../mechanics/CombatPrimitives';
import { ProjectilePool } from '../mechanics/ProjectilePool';
import type { ProjectileTurretTarget } from '../mechanics/ProjectilePool';
import { isValidCollisionRect, rectsOverlapAabb } from '../physics/CollisionSolver';
import type { CollisionRect } from '../physics/CollisionSolver';
import {
  HERO_HITBOX_HALF_HEIGHT,
  HERO_HITBOX_HALF_WIDTH,
  LOW_CROWN_FLOOR_TOP_Y,
  LOW_CROWN_SPAWN_X,
  LOW_CROWN_SPAWN_Y,
} from './HeroEntity';
import { PossessableEnemy } from './PossessableEnemy';
import {
  AI_TELEGRAPH_DURATION_SEC,
  AI_TELEGRAPH_LOCK_PROGRESS,
  AI_VISION_RADIUS_HIGH,
  AI_VISION_RADIUS_NORMAL,
  computeLeadInterceptPoint,
  getLeadFactorForStage,
  getVisionRadiusForStage,
  hasTileGridLineOfSight,
} from './RoundEnemyAi';
import type {
  OpticalFlashPhase,
  RoundEnemyAiHeroTarget,
  TileBlockedPredicate,
} from './RoundEnemyAi';

export const TURRET_BASE_MAX_HP = 45;
export const TURRET_STAGE_HP_SCALE = 1.12;
export const TURRET_HITBOX_RADIUS = 11;
export const TURRET_BODY_SIZE_PX = 24;
export const TURRET_VISION_RADIUS_NORMAL = AI_VISION_RADIUS_NORMAL;
export const TURRET_VISION_RADIUS_HIGH = AI_VISION_RADIUS_HIGH;
export const TURRET_TELEGRAPH_DURATION_SEC = AI_TELEGRAPH_DURATION_SEC;
export const TURRET_TELEGRAPH_LOCK_PROGRESS = AI_TELEGRAPH_LOCK_PROGRESS;
export const TURRET_TRACK_CONFIRM_SEC = 0.14;
export const TURRET_FIRE_RECOVERY_SEC = 0.25;
export const TURRET_DEFAULT_COOLDOWN_SEC = 1.6;
export const TURRET_BURST_INTERVAL_SEC = 0.16;
export const TURRET_BOLT_DAMAGE = COMBAT_BOLT_BASE_DMG;
export const TURRET_BOLT_SPEED = 215;
export const TURRET_BARREL_MUZZLE_OFFSET_PX = 12;
export const TURRET_REWARD_DESTROY_STUN_SEC = 0.6;

export type TurretMountOrientation =
  | 'floor'
  | 'ceiling'
  | 'wall_left'
  | 'wall_right'
  | 'hover';

export type SecurityTurretState =
  | 'Idle'
  | 'Tracking'
  | 'Telegraph'
  | 'Firing'
  | 'Cooldown'
  | 'Stun'
  | 'Destroyed';

export interface SecurityTurretDefinition {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly mount?: TurretMountOrientation;
  readonly facing?: 1 | -1;
  readonly hp?: number;
  readonly maxHp?: number;
  readonly scaleWithStage?: boolean;
  readonly isCombatTrial?: boolean;
  readonly neutralTraining?: boolean;
  readonly burstCount?: number;
  readonly cooldownSec?: number;
  readonly boltDamage?: number;
  readonly boltSpeed?: number;
  readonly contactDamage?: number;
}

export interface SecurityTurretStepContext {
  readonly hero: RoundEnemyAiHeroTarget | null;
  readonly possessedVessel?: RoundEnemyAiHeroTarget | null;
  readonly enemies?: readonly PossessableEnemy[];
  readonly aiAwarenessStage?: AiAwarenessStage;
  readonly colliders?: readonly CollisionRect[];
  readonly isTileBlocked?: TileBlockedPredicate | null;
}

export interface SecurityTurretSnapshot {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly mount: TurretMountOrientation;
  readonly facing: 1 | -1;
  readonly hp: number;
  readonly maxHp: number;
  readonly hitboxRadius: number;
  readonly state: SecurityTurretState;
  readonly destroyed: boolean;
  readonly isCombatTrial: boolean;
  readonly isHostileNow: boolean;
  readonly hasLineOfSight: boolean;
  readonly opticalFlashPhase: OpticalFlashPhase;
  readonly telegraphElapsedSec: number;
  readonly telegraphDurationSec: number;
  readonly telegraphProgress: number;
  readonly aimLocked: boolean;
  readonly aimDirX: number;
  readonly aimDirY: number;
  readonly aimAngleRad: number;
  readonly aimTargetX: number;
  readonly aimTargetY: number;
  readonly stunRemainingSec: number;
  readonly cooldownRemainingSec: number;
  readonly hitFlashRemainingSec: number;
  readonly boltsFiredCount: number;
}

export interface SecurityTurretManagerOptions {
  readonly eventBus?: EventBus | null;
  readonly turrets?: readonly SecurityTurretDefinition[];
}

export interface SecurityTurretStepSummary {
  readonly firedBoltIds: readonly string[];
  readonly telegraphingIds: readonly string[];
  readonly destroyedIds: readonly string[];
  readonly activeTurretCount: number;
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

function clampStage(stage: AiAwarenessStage | number | undefined): AiAwarenessStage {
  const raw = Math.floor(sanitizeFinite(stage, 0));
  return clampValue(raw, 0, 4) as AiAwarenessStage;
}

function resolveRestDirection(
  mount: TurretMountOrientation,
  facing: 1 | -1,
): { x: number; y: number } {
  switch (mount) {
    case 'ceiling':
      return { x: facing * 0.35, y: 0.94 };
    case 'wall_left':
      return { x: 1, y: 0 };
    case 'wall_right':
      return { x: -1, y: 0 };
    case 'floor':
      return { x: facing * 0.94, y: -0.34 };
    case 'hover':
    default:
      return { x: facing, y: 0 };
  }
}

export class SecurityTurret implements ProjectileTurretTarget, CombatTarget {
  public readonly id: string;
  public readonly isTurret = true;
  public readonly x: number;
  public readonly y: number;
  public readonly mount: TurretMountOrientation;
  public readonly hitboxRadius = TURRET_HITBOX_RADIUS;
  public readonly scaleWithStage: boolean;
  public readonly baseMaxHp: number;
  public readonly baseBoltDamage: number;
  public readonly boltSpeed: number;
  public readonly burstCount: number;
  public readonly cooldownSec: number;
  public readonly baseContactDamage: number;
  public isCombatTrial: boolean;
  public neutralTraining: boolean;
  public facing: 1 | -1;

  public hp: number;
  public maxHp: number;
  public vx = 0;
  public vy = 0;

  private state: SecurityTurretState = 'Idle';
  private trackConfirmSec = 0;
  private telegraphElapsedSec = 0;
  private burstRemaining = 0;
  private burstTimerSec = 0;
  private cooldownRemainingSec = 0;
  private stunRemainingSec = 0;
  private hitFlashRemainingSec = 0;
  private currentAiStage: AiAwarenessStage = 0;
  private hasLineOfSight = false;
  private aimDirX: number;
  private aimDirY: number;
  private aimTargetX: number;
  private aimTargetY: number;
  private boltsFiredCount = 0;
  private readonly eventBus: EventBus | null;

  constructor(
    def: SecurityTurretDefinition,
    eventBus: EventBus | null = engineEventBus,
  ) {
    this.id = def.id;
    this.x = sanitizeFinite(def.x, 0);
    this.y = sanitizeFinite(def.y, 0);
    this.mount = def.mount ?? 'floor';
    this.facing = def.facing === -1 ? -1 : 1;
    this.scaleWithStage = def.scaleWithStage ?? true;
    this.isCombatTrial = Boolean(def.isCombatTrial ?? false);
    this.neutralTraining = Boolean(def.neutralTraining ?? false);
    this.baseMaxHp = Math.max(10, sanitizeFinite(def.maxHp, TURRET_BASE_MAX_HP));
    this.maxHp = this.baseMaxHp;
    this.hp = clampValue(sanitizeFinite(def.hp, this.maxHp), 0, this.maxHp);
    this.baseBoltDamage = Math.max(
      1,
      sanitizeFinite(def.boltDamage, TURRET_BOLT_DAMAGE),
    );
    this.boltSpeed = Math.max(60, sanitizeFinite(def.boltSpeed, TURRET_BOLT_SPEED));
    this.burstCount = Math.max(1, Math.floor(sanitizeFinite(def.burstCount, 1)));
    this.cooldownSec = Math.max(
      0.4,
      sanitizeFinite(def.cooldownSec, TURRET_DEFAULT_COOLDOWN_SEC),
    );
    this.baseContactDamage = Math.max(
      0,
      sanitizeFinite(def.contactDamage, COMBAT_ENEMY_CONTACT_BASE_DMG),
    );
    this.eventBus = eventBus;

    const rest = resolveRestDirection(this.mount, this.facing);
    this.aimDirX = rest.x;
    this.aimDirY = rest.y;
    this.aimTargetX = this.x + rest.x * 64;
    this.aimTargetY = this.y + rest.y * 64;

    if (this.hp <= 0) {
      this.state = 'Destroyed';
    }
  }

  public get destroyed(): boolean {
    return this.hp <= 0 || this.state === 'Destroyed';
  }

  public get defeated(): boolean {
    return this.destroyed;
  }

  public get possessed(): boolean {
    return false;
  }

  public get isAttacking(): boolean {
    return (
      !this.destroyed &&
      (this.state === 'Telegraph' || this.state === 'Firing')
    );
  }

  public get contactDamage(): number {
    if (!this.isHostileNow(this.currentAiStage)) {
      return 0;
    }
    return computeEnemyContactDamage(this.baseContactDamage, this.currentAiStage);
  }

  public getState(): SecurityTurretState {
    return this.state;
  }

  public isHostileNow(
    stage: AiAwarenessStage | number = this.currentAiStage,
  ): boolean {
    if (this.destroyed || this.stunRemainingSec > 0) {
      return false;
    }
    if (this.neutralTraining && !this.isCombatTrial) {
      return false;
    }
    return clampStage(stage) >= 1 || this.isCombatTrial;
  }

  public getOpticalFlashPhase(): OpticalFlashPhase {
    if (this.state !== 'Telegraph') {
      return 'none';
    }
    return this.telegraphElapsedSec < TURRET_TELEGRAPH_DURATION_SEC * 0.5
      ? 'amber'
      : 'red';
  }

  public getTelegraphProgress(): number {
    if (this.state !== 'Telegraph') {
      return 0;
    }
    return clampValue(
      this.telegraphElapsedSec / TURRET_TELEGRAPH_DURATION_SEC,
      0,
      1,
    );
  }

  public isAimLocked(): boolean {
    return (
      this.state === 'Telegraph' &&
      this.getTelegraphProgress() >= TURRET_TELEGRAPH_LOCK_PROGRESS
    );
  }

  public applyDamage(amount: number): {
    damageApplied: number;
    destroyed: boolean;
  } {
    this.vx = 0;
    this.vy = 0;
    if (this.destroyed) {
      return { damageApplied: 0, destroyed: true };
    }
    const dmg = Math.max(0, sanitizeFinite(amount, 0));
    if (dmg <= 0) {
      return { damageApplied: 0, destroyed: false };
    }
    const prevHp = this.hp;
    this.hp = Math.max(0, this.hp - dmg);
    this.hitFlashRemainingSec = 0.12;
    if (this.hp <= 0) {
      this.hp = 0;
      this.state = 'Destroyed';
      this.telegraphElapsedSec = 0;
      this.burstRemaining = 0;
      this.stunRemainingSec = 0;
      this.eventBus?.emit('audio:sfxRequested', {
        sfxId: 'turret_destroyed',
        volume: 0.78,
      });
    }
    return {
      damageApplied: prevHp - this.hp,
      destroyed: this.destroyed,
    };
  }

  public applyStun(durationSec: number): number {
    if (this.destroyed) {
      return 0;
    }
    const dur = Math.max(0, sanitizeFinite(durationSec, 0));
    if (dur <= 0) {
      return this.stunRemainingSec;
    }
    if (dur > this.stunRemainingSec) {
      this.stunRemainingSec = dur;
    }
    this.state = 'Stun';
    this.telegraphElapsedSec = 0;
    this.trackConfirmSec = 0;
    this.burstRemaining = 0;
    this.hitFlashRemainingSec = Math.max(this.hitFlashRemainingSec, 0.1);
    return this.stunRemainingSec;
  }

  public reset(): void {
    this.syncStageHp(this.currentAiStage, true);
    this.hp = this.maxHp;
    this.state = 'Idle';
    this.trackConfirmSec = 0;
    this.telegraphElapsedSec = 0;
    this.burstRemaining = 0;
    this.burstTimerSec = 0;
    this.cooldownRemainingSec = 0;
    this.stunRemainingSec = 0;
    this.hitFlashRemainingSec = 0;
    this.hasLineOfSight = false;
    const rest = resolveRestDirection(this.mount, this.facing);
    this.aimDirX = rest.x;
    this.aimDirY = rest.y;
    this.aimTargetX = this.x + rest.x * 64;
    this.aimTargetY = this.y + rest.y * 64;
  }

  public step(
    context: SecurityTurretStepContext,
    projectilePool: ProjectilePool | null,
    dt: number = FIXED_TIMESTEP_SEC,
  ): { firedBoltIds: string[]; didStartTelegraph: boolean } {
    const safeDt =
      typeof dt === 'number' && Number.isFinite(dt) && dt > 0
        ? Math.min(dt, MAX_FRAME_DELTA_SEC)
        : 0;
    const stage = clampStage(context.aiAwarenessStage);
    if (stage !== this.currentAiStage) {
      this.currentAiStage = stage;
      this.syncStageHp(stage, false);
    }
    this.vx = 0;
    this.vy = 0;

    if (this.hitFlashRemainingSec > 0) {
      this.hitFlashRemainingSec = Math.max(0, this.hitFlashRemainingSec - safeDt);
    }

    if (this.destroyed) {
      this.state = 'Destroyed';
      this.hasLineOfSight = false;
      return { firedBoltIds: [], didStartTelegraph: false };
    }

    if (this.stunRemainingSec > 0) {
      this.stunRemainingSec = Math.max(0, this.stunRemainingSec - safeDt);
      this.state = 'Stun';
      this.hasLineOfSight = false;
      if (this.stunRemainingSec <= 0) {
        this.state = 'Cooldown';
        this.cooldownRemainingSec = 0.45;
      }
      return { firedBoltIds: [], didStartTelegraph: false };
    }

    if (!this.isHostileNow(stage)) {
      this.state = 'Idle';
      this.hasLineOfSight = false;
      this.telegraphElapsedSec = 0;
      this.trackConfirmSec = 0;
      const rest = resolveRestDirection(this.mount, this.facing);
      this.aimDirX = rest.x;
      this.aimDirY = rest.y;
      return { firedBoltIds: [], didStartTelegraph: false };
    }

    const target = this.resolveTarget(context);
    const colliders = context.colliders ?? [];
    const visionRadius = getVisionRadiusForStage(stage);
    let targetVisible = false;

    if (target) {
      const dist = Math.hypot(target.x - this.x, target.y - this.y);
      if (dist <= visionRadius) {
        targetVisible = hasTileGridLineOfSight(
          this.x,
          this.y,
          target.x,
          target.y,
          colliders,
          context.isTileBlocked,
        );
      }
    }
    this.hasLineOfSight = targetVisible;

    const firedBoltIds: string[] = [];
    let didStartTelegraph = false;

    switch (this.state) {
      case 'Cooldown': {
        this.cooldownRemainingSec = Math.max(
          0,
          this.cooldownRemainingSec - safeDt,
        );
        if (target && targetVisible) {
          this.aimAtTarget(target, stage);
        }
        if (this.cooldownRemainingSec <= 0) {
          this.state = targetVisible ? 'Tracking' : 'Idle';
          this.trackConfirmSec = 0;
        }
        break;
      }

      case 'Idle': {
        if (target && targetVisible) {
          this.aimAtTarget(target, stage);
          this.state = 'Tracking';
          this.trackConfirmSec = 0;
        } else {
          const rest = resolveRestDirection(this.mount, this.facing);
          this.aimDirX = rest.x;
          this.aimDirY = rest.y;
        }
        break;
      }

      case 'Tracking': {
        if (!target || !targetVisible) {
          this.state = 'Idle';
          this.trackConfirmSec = 0;
          break;
        }
        this.aimAtTarget(target, stage);
        this.trackConfirmSec += safeDt;
        if (this.trackConfirmSec >= TURRET_TRACK_CONFIRM_SEC) {
          this.state = 'Telegraph';
          this.telegraphElapsedSec = 0;
          this.trackConfirmSec = 0;
          didStartTelegraph = true;
          this.eventBus?.emit('audio:sfxRequested', {
            sfxId: 'turret_telegraph',
            volume: 0.45,
          });
        }
        break;
      }

      case 'Telegraph': {
        const progressBefore = this.getTelegraphProgress();
        if (progressBefore < TURRET_TELEGRAPH_LOCK_PROGRESS) {
          if (!target || !targetVisible) {
            this.state = 'Idle';
            this.telegraphElapsedSec = 0;
            break;
          }
          this.aimAtTarget(target, stage);
        }
        this.telegraphElapsedSec += safeDt;
        if (this.telegraphElapsedSec >= TURRET_TELEGRAPH_DURATION_SEC) {
          this.state = 'Firing';
          this.telegraphElapsedSec = 0;
          this.burstRemaining =
            stage >= 3 ? Math.max(this.burstCount, 2) : this.burstCount;
          this.burstTimerSec = 0;
        }
        break;
      }

      case 'Firing': {
        this.burstTimerSec -= safeDt;
        while (this.burstRemaining > 0 && this.burstTimerSec <= 0) {
          const muzzleX = this.x + this.aimDirX * TURRET_BARREL_MUZZLE_OFFSET_PX;
          const muzzleY = this.y + this.aimDirY * TURRET_BARREL_MUZZLE_OFFSET_PX;
          if (projectilePool) {
            const spawned = projectilePool.spawn({
              kind: 'turret_bolt',
              x: muzzleX,
              y: muzzleY,
              dirX: this.aimDirX,
              dirY: this.aimDirY,
              speed: this.boltSpeed,
              damage: this.getBoltDamage(stage),
              sourceTurretId: this.id,
              sourceEnemyId: this.id,
              ownerFaction: 'enemy',
            });
            if (spawned) {
              firedBoltIds.push(spawned.id);
            }
          }
          this.boltsFiredCount += 1;
          this.eventBus?.emit('audio:sfxRequested', {
            sfxId: 'turret_fire',
            volume: 0.62,
          });
          this.burstRemaining -= 1;
          this.burstTimerSec += TURRET_BURST_INTERVAL_SEC;
        }
        if (this.burstRemaining <= 0) {
          this.state = 'Cooldown';
          this.cooldownRemainingSec = this.cooldownSec;
        }
        break;
      }

      case 'Stun':
      case 'Destroyed':
      default:
        break;
    }

    return { firedBoltIds, didStartTelegraph };
  }

  public getSnapshot(): SecurityTurretSnapshot {
    return {
      id: this.id,
      x: this.x,
      y: this.y,
      mount: this.mount,
      facing: this.facing,
      hp: this.hp,
      maxHp: this.maxHp,
      hitboxRadius: this.hitboxRadius,
      state: this.state,
      destroyed: this.destroyed,
      isCombatTrial: this.isCombatTrial,
      isHostileNow: this.isHostileNow(this.currentAiStage),
      hasLineOfSight: this.hasLineOfSight,
      opticalFlashPhase: this.getOpticalFlashPhase(),
      telegraphElapsedSec: this.telegraphElapsedSec,
      telegraphDurationSec: TURRET_TELEGRAPH_DURATION_SEC,
      telegraphProgress: this.getTelegraphProgress(),
      aimLocked: this.isAimLocked(),
      aimDirX: this.aimDirX,
      aimDirY: this.aimDirY,
      aimAngleRad: Math.atan2(this.aimDirY, this.aimDirX),
      aimTargetX: this.aimTargetX,
      aimTargetY: this.aimTargetY,
      stunRemainingSec: this.stunRemainingSec,
      cooldownRemainingSec: this.cooldownRemainingSec,
      hitFlashRemainingSec: this.hitFlashRemainingSec,
      boltsFiredCount: this.boltsFiredCount,
    };
  }

  private resolveTarget(
    context: SecurityTurretStepContext,
  ): RoundEnemyAiHeroTarget | null {
    if (context.possessedVessel) {
      return context.possessedVessel;
    }
    if (context.enemies) {
      for (let i = 0; i < context.enemies.length; i += 1) {
        const enemy = context.enemies[i];
        if (enemy.possessed && !enemy.defeated) {
          return {
            x: enemy.x,
            y: enemy.y,
            vx: enemy.vx,
            vy: enemy.vy,
            state: 'Possessing',
            grounded: enemy.grounded,
          };
        }
      }
    }
    if (context.hero && context.hero.state !== 'ScriptedCutscene') {
      return context.hero;
    }
    return null;
  }

  private aimAtTarget(
    target: RoundEnemyAiHeroTarget,
    stage: AiAwarenessStage,
  ): void {
    const leadFactor = getLeadFactorForStage(stage);
    const intercept =
      leadFactor > 0
        ? computeLeadInterceptPoint(
            this.x,
            this.y,
            target.x,
            target.y,
            target.vx,
            target.vy,
            this.boltSpeed,
            stage,
          )
        : { x: target.x, y: target.y };
    const aim = normalizeVector2D(intercept.x - this.x, intercept.y - this.y);
    if (aim.active) {
      this.aimDirX = aim.x;
      this.aimDirY = aim.y;
      this.aimTargetX = intercept.x;
      this.aimTargetY = intercept.y;
      if (Math.abs(aim.x) > 0.1) {
        this.facing = aim.x < 0 ? -1 : 1;
      }
    }
  }

  private getBoltDamage(stage: AiAwarenessStage): number {
    return computeEnemyContactDamage(this.baseBoltDamage, stage);
  }

  private syncStageHp(stage: AiAwarenessStage, resetCurrentHp: boolean): void {
    if (!this.scaleWithStage) {
      return;
    }
    const nextMax = Math.round(
      this.baseMaxHp * Math.pow(TURRET_STAGE_HP_SCALE, stage),
    );
    if (resetCurrentHp) {
      this.maxHp = nextMax;
      this.hp = nextMax;
      return;
    }
    const ratio = this.maxHp > 0 ? this.hp / this.maxHp : 1;
    this.maxHp = nextMax;
    if (!this.destroyed) {
      this.hp = Math.max(1, Math.min(nextMax, Math.round(nextMax * ratio)));
    }
  }
}

export class SecurityTurretManager {
  private readonly eventBus: EventBus | null;
  private readonly turrets = new Map<string, SecurityTurret>();

  constructor(options: SecurityTurretManagerOptions = {}) {
    this.eventBus =
      options.eventBus === undefined ? engineEventBus : options.eventBus;
    if (options.turrets) {
      this.registerMany(options.turrets);
    }
  }

  public register(def: SecurityTurretDefinition): SecurityTurret {
    const turret = new SecurityTurret(def, this.eventBus);
    this.turrets.set(turret.id, turret);
    return turret;
  }

  public registerMany(defs: readonly SecurityTurretDefinition[]): SecurityTurret[] {
    const created: SecurityTurret[] = [];
    for (let i = 0; i < defs.length; i += 1) {
      created.push(this.register(defs[i]));
    }
    return created;
  }

  public addTurret(turret: SecurityTurret): void {
    this.turrets.set(turret.id, turret);
  }

  public findById(id: string): SecurityTurret | null {
    return this.turrets.get(id) ?? null;
  }

  public getTurrets(): SecurityTurret[] {
    return Array.from(this.turrets.values());
  }

  public getCombatTargets(): CombatTarget[] {
    return Array.from(this.turrets.values());
  }

  public getSnapshots(): SecurityTurretSnapshot[] {
    return Array.from(this.turrets.values(), (t) => t.getSnapshot());
  }

  public resetAll(): void {
    for (const turret of this.turrets.values()) {
      turret.reset();
    }
  }

  public clear(): void {
    this.turrets.clear();
  }

  public step(
    context: SecurityTurretStepContext,
    projectilePool: ProjectilePool | null,
    dt: number = FIXED_TIMESTEP_SEC,
  ): SecurityTurretStepSummary {
    const firedBoltIds: string[] = [];
    const telegraphingIds: string[] = [];
    const destroyedIds: string[] = [];
    let activeTurretCount = 0;

    for (const turret of this.turrets.values()) {
      const outcome = turret.step(context, projectilePool, dt);
      for (let i = 0; i < outcome.firedBoltIds.length; i += 1) {
        firedBoltIds.push(outcome.firedBoltIds[i]);
      }
      if (turret.destroyed) {
        destroyedIds.push(turret.id);
      } else {
        activeTurretCount += 1;
        if (turret.getState() === 'Telegraph') {
          telegraphingIds.push(turret.id);
        }
      }
    }

    return {
      firedBoltIds,
      telegraphingIds,
      destroyedIds,
      activeTurretCount,
    };
  }
}

function isTurretSpotClear(
  cx: number,
  cy: number,
  colliders: readonly CollisionRect[],
  ignoreGroundY?: number,
): boolean {
  const half = TURRET_BODY_SIZE_PX * 0.5 + 3;
  if (
    Math.abs(cx - LOW_CROWN_SPAWN_X) < HERO_HITBOX_HALF_WIDTH + half + 32 &&
    Math.abs(cy - LOW_CROWN_SPAWN_Y) < HERO_HITBOX_HALF_HEIGHT + half + 20
  ) {
    return false;
  }
  for (let i = 0; i < colliders.length; i += 1) {
    const rect = colliders[i];
    if (!isValidCollisionRect(rect)) {
      continue;
    }
    if (ignoreGroundY !== undefined && Math.abs(rect.y - ignoreGroundY) < 1) {
      continue;
    }
    if (rectsOverlapAabb(cx, cy, half, half, rect, 0.001)) {
      return false;
    }
  }
  return true;
}

function pickTurretSpot(
  candidates: ReadonlyArray<readonly [number, number]>,
  colliders: readonly CollisionRect[],
  ignoreGroundY?: number,
): { x: number; y: number } {
  for (let i = 0; i < candidates.length; i += 1) {
    const [x, y] = candidates[i];
    if (isTurretSpotClear(x, y, colliders, ignoreGroundY)) {
      return { x, y };
    }
  }
  return { x: candidates[0][0], y: candidates[0][1] };
}

export function createSecurityTurret(
  def: SecurityTurretDefinition,
  eventBus: EventBus | null = engineEventBus,
): SecurityTurret {
  return new SecurityTurret(def, eventBus);
}

export function createSecurityTurretManager(
  options?: SecurityTurretManagerOptions,
): SecurityTurretManager {
  return new SecurityTurretManager(options);
}

export function createLowCrownSecurityTurrets(
  existingColliders: readonly CollisionRect[] = [],
): SecurityTurretDefinition[] {
  const civicTurretSpot = pickTurretSpot(
    [
      [656, LOW_CROWN_FLOOR_TOP_Y - 12],
      [712, LOW_CROWN_FLOOR_TOP_Y - 12],
      [252, LOW_CROWN_FLOOR_TOP_Y - 12],
    ],
    existingColliders,
    LOW_CROWN_FLOOR_TOP_Y,
  );
  const trialTurretSpot = pickTurretSpot(
    [
      [792, LOW_CROWN_FLOOR_TOP_Y - 12],
      [836, LOW_CROWN_FLOOR_TOP_Y - 12],
      [168, LOW_CROWN_FLOOR_TOP_Y - 12],
    ],
    existingColliders,
    LOW_CROWN_FLOOR_TOP_Y,
  );

  return [
    {
      id: 'low_crown_civic_sentinel_turret',
      x: civicTurretSpot.x,
      y: civicTurretSpot.y,
      mount: 'floor',
      facing: -1,
      isCombatTrial: false,
      neutralTraining: false,
    },
    {
      id: 'low_crown_trial_security_turret',
      x: trialTurretSpot.x,
      y: trialTurretSpot.y,
      mount: 'floor',
      facing: -1,
      isCombatTrial: true,
      neutralTraining: false,
    },
  ];
}
