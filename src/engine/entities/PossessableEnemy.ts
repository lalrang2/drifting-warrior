import type { PossessableArchetype } from '../../data/schemas';
import type { CameraBounds } from '../core/Camera';
import { FIXED_TIMESTEP_SEC, MAX_FRAME_DELTA_SEC } from '../core/GameLoop';
import { normalizeVector2D } from '../core/InputVector';
import {
  CollisionSolver,
  createCollisionSolver,
  isValidCollisionRect,
} from '../physics/CollisionSolver';
import type { CollisionRect, TileCollisionProvider } from '../physics/CollisionSolver';
import {
  HERO_HITBOX_HALF_HEIGHT,
  HERO_HITBOX_HALF_WIDTH,
  LOW_CROWN_FLOOR_TOP_Y,
  LOW_CROWN_SPAWN_X,
  LOW_CROWN_SPAWN_Y,
} from './HeroEntity';

export const POSSESSION_IMMUNITY_SEC = 1.5;
export const SHIELD_SPHERE_GUARD_ARC_DEG = 110;
export const SHIELD_SPHERE_GUARD_HALF_COS = Math.cos(
  ((SHIELD_SPHERE_GUARD_ARC_DEG * 0.5) * Math.PI) / 180,
);
export const SHIELD_SPHERE_RECOVERY_WINDOW_SEC = 0.9;
export const ENEMY_GROUND_GRAVITY = 720;
export const ENEMY_GROUND_TERMINAL_VEL = 340;
export const ENEMY_GROUND_ACCEL = 880;
export const ENEMY_AIR_ACCEL = 760;
export const ENEMY_AIR_DRAG = 5.5;

export type EnemyMovementMode = 'ground' | 'hover' | 'flight';

export interface PossessableArchetypeSpec {
  readonly archetype: PossessableArchetype;
  readonly displayName: string;
  readonly maxHp: number;
  readonly moveMode: EnemyMovementMode;
  readonly moveSpeed: number;
  readonly abilityName: string;
  readonly abilityCooldownSec: number;
  readonly bodySizePx: number;
  readonly hitboxRadius: number;
  readonly halfWidth: number;
  readonly halfHeight: number;
  readonly hatMountOffsetY: number;
}

export const POSSESSABLE_ARCHETYPES: readonly PossessableArchetype[] = Object.freeze([
  'CrusherOrb',
  'ScoutDrone',
  'ResonanceBot',
  'ShieldSphere',
  'MagnetBot',
  'ThermalCore',
]);

export const POSSESSABLE_ARCHETYPE_SPECS: Readonly<
  Record<PossessableArchetype, PossessableArchetypeSpec>
> = Object.freeze({
  CrusherOrb: Object.freeze({
    archetype: 'CrusherOrb',
    displayName: 'Crusher Orb',
    maxHp: 60,
    moveMode: 'ground',
    moveSpeed: 130,
    abilityName: 'Seismic Slam',
    abilityCooldownSec: 1.1,
    bodySizePx: 24,
    hitboxRadius: 11,
    halfWidth: 10,
    halfHeight: 10,
    hatMountOffsetY: -12,
  }),
  ScoutDrone: Object.freeze({
    archetype: 'ScoutDrone',
    displayName: 'Scout Drone',
    maxHp: 35,
    moveMode: 'flight',
    moveSpeed: 200,
    abilityName: 'Phase Cloak',
    abilityCooldownSec: 4.0,
    bodySizePx: 20,
    hitboxRadius: 9,
    halfWidth: 8,
    halfHeight: 8,
    hatMountOffsetY: -10,
  }),
  ResonanceBot: Object.freeze({
    archetype: 'ResonanceBot',
    displayName: 'Resonance Bot',
    maxHp: 45,
    moveMode: 'hover',
    moveSpeed: 120,
    abilityName: 'Harmonic Pulse',
    abilityCooldownSec: 1.8,
    bodySizePx: 22,
    hitboxRadius: 10,
    halfWidth: 9,
    halfHeight: 9,
    hatMountOffsetY: -11,
  }),
  ShieldSphere: Object.freeze({
    archetype: 'ShieldSphere',
    displayName: 'Shield Sphere',
    maxHp: 75,
    moveMode: 'hover',
    moveSpeed: 95,
    abilityName: 'Reflector Dome',
    abilityCooldownSec: 2.2,
    bodySizePx: 24,
    hitboxRadius: 11,
    halfWidth: 10,
    halfHeight: 10,
    hatMountOffsetY: -12,
  }),
  MagnetBot: Object.freeze({
    archetype: 'MagnetBot',
    displayName: 'Magnet Bot',
    maxHp: 50,
    moveMode: 'hover',
    moveSpeed: 140,
    abilityName: 'Polarity Tether',
    abilityCooldownSec: 1.5,
    bodySizePx: 22,
    hitboxRadius: 10,
    halfWidth: 9,
    halfHeight: 9,
    hatMountOffsetY: -11,
  }),
  ThermalCore: Object.freeze({
    archetype: 'ThermalCore',
    displayName: 'Thermal Core',
    maxHp: 55,
    moveMode: 'hover',
    moveSpeed: 115,
    abilityName: 'Solar Vent',
    abilityCooldownSec: 1.6,
    bodySizePx: 22,
    hitboxRadius: 10,
    halfWidth: 9,
    halfHeight: 9,
    hatMountOffsetY: -11,
  }),
});

export interface PossessableEnemyDefinition {
  readonly id: string;
  readonly archetype: PossessableArchetype;
  readonly x: number;
  readonly y: number;
  readonly facing?: 1 | -1;
  readonly hp?: number;
  readonly possessable?: boolean;
  readonly neutralTraining?: boolean;
  readonly patrolAnchorX?: number;
  readonly patrolAnchorY?: number;
  readonly stunRemainingSec?: number;
}

export interface PossessableEnemySnapshot {
  id: string;
  archetype: PossessableArchetype;
  displayName: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  facing: 1 | -1;
  grounded: boolean;
  possessable: boolean;
  possessed: boolean;
  defeated: boolean;
  neutralTraining: boolean;
  possessionImmunitySec: number;
  stunRemainingSec: number;
  phaseCloaked: boolean;
  reflectorDomeActive?: boolean;
  abilityName: string;
  abilityCooldownRemainingSec: number;
  abilityActiveRemainingSec: number;
  shieldRecoveryRemainingSec: number;
  hitFlashRemainingSec: number;
  hitboxRadius: number;
  bodySizePx: number;
  hatMountOffsetY: number;
  moveMode: EnemyMovementMode;
  moveSpeed: number;
}

export interface HatEligibilityResult {
  eligible: boolean;
  outcome: 'none' | 'possess' | 'deflect';
  reason: 'out_of_range' | 'ok' | 'immunity' | 'shield_front' | 'non_possessable';
  normalX: number;
  normalY: number;
}

export interface PossessedMoveInput {
  moveX: number;
  moveY: number;
  colliders?: readonly CollisionRect[];
  tileProvider?: TileCollisionProvider | null;
  worldBounds?: CameraBounds | null;
  collisionSolver?: CollisionSolver;
}

export interface VesselDamageResult {
  damageApplied: number;
  hpRemaining: number;
  destroyed: boolean;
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

export function getPossessableArchetypeSpec(
  archetype: PossessableArchetype,
): PossessableArchetypeSpec {
  return POSSESSABLE_ARCHETYPE_SPECS[archetype];
}

export class PossessableEnemy {
  public readonly id: string;
  public readonly archetype: PossessableArchetype;
  public readonly spec: PossessableArchetypeSpec;
  public readonly possessable: boolean;
  public readonly neutralTraining: boolean;
  public readonly patrolAnchorX: number;
  public readonly patrolAnchorY: number;

  public x: number;
  public y: number;
  public vx = 0;
  public vy = 0;
  public hp: number;
  public maxHp: number;
  public facing: 1 | -1;
  public grounded = false;
  public possessed = false;
  public defeated = false;
  public possessionImmunitySec = 0;
  public stunRemainingSec = 0;
  public abilityCooldownRemainingSec = 0;
  public abilityActiveRemainingSec = 0;
  public shieldRecoveryRemainingSec = 0;
  public hitFlashRemainingSec = 0;

  private readonly defaultSolver = createCollisionSolver();

  constructor(def: PossessableEnemyDefinition) {
    this.id = def.id;
    this.archetype = def.archetype;
    this.spec = POSSESSABLE_ARCHETYPE_SPECS[def.archetype];
    this.possessable = def.possessable ?? true;
    this.neutralTraining = Boolean(def.neutralTraining ?? false);
    this.x = sanitizeFinite(def.x, 0);
    this.y = sanitizeFinite(def.y, 0);
    this.patrolAnchorX = sanitizeFinite(def.patrolAnchorX, this.x);
    this.patrolAnchorY = sanitizeFinite(def.patrolAnchorY, this.y);
    this.facing = def.facing === -1 ? -1 : 1;
    this.maxHp = this.spec.maxHp;
    this.hp = clampValue(sanitizeFinite(def.hp, this.maxHp), 0, this.maxHp);
    this.defeated = this.hp <= 0;
    this.stunRemainingSec = this.defeated
      ? 0
      : Math.max(0, sanitizeFinite(def.stunRemainingSec, 0));
  }

  public updateTimers(dt: number = FIXED_TIMESTEP_SEC): void {
    const safeDt =
      typeof dt === 'number' && Number.isFinite(dt) && dt > 0
        ? Math.min(dt, MAX_FRAME_DELTA_SEC)
        : 0;
    if (safeDt <= 0) {
      return;
    }
    if (this.possessionImmunitySec > 0) {
      this.possessionImmunitySec = Math.max(0, this.possessionImmunitySec - safeDt);
    }
    if (this.stunRemainingSec > 0) {
      this.stunRemainingSec = Math.max(0, this.stunRemainingSec - safeDt);
    }
    if (this.abilityCooldownRemainingSec > 0) {
      this.abilityCooldownRemainingSec = Math.max(
        0,
        this.abilityCooldownRemainingSec - safeDt,
      );
    }
    if (this.abilityActiveRemainingSec > 0) {
      this.abilityActiveRemainingSec = Math.max(
        0,
        this.abilityActiveRemainingSec - safeDt,
      );
    }
    if (this.shieldRecoveryRemainingSec > 0) {
      this.shieldRecoveryRemainingSec = Math.max(
        0,
        this.shieldRecoveryRemainingSec - safeDt,
      );
    }
    if (this.hitFlashRemainingSec > 0) {
      this.hitFlashRemainingSec = Math.max(0, this.hitFlashRemainingSec - safeDt);
    }
  }

  public applyStun(durationSec: number): number {
    if (this.defeated) {
      this.stunRemainingSec = 0;
      return 0;
    }
    const safeDur = Math.max(0, sanitizeFinite(durationSec, 0));
    if (safeDur <= 0) {
      return this.stunRemainingSec;
    }
    if (safeDur > this.stunRemainingSec) {
      this.stunRemainingSec = safeDur;
    }
    this.hitFlashRemainingSec = Math.max(this.hitFlashRemainingSec, 0.1);
    if (this.archetype === 'ShieldSphere') {
      this.shieldRecoveryRemainingSec = Math.max(
        this.shieldRecoveryRemainingSec,
        safeDur,
      );
      this.abilityActiveRemainingSec = 0;
    }
    if (this.archetype === 'ScoutDrone') {
      this.abilityActiveRemainingSec = 0;
    }
    return this.stunRemainingSec;
  }

  public isStunned(): boolean {
    return !this.defeated && this.stunRemainingSec > 0;
  }

  public isPhaseCloaked(): boolean {
    return (
      this.archetype === 'ScoutDrone' &&
      !this.defeated &&
      this.stunRemainingSec <= 0 &&
      this.abilityActiveRemainingSec > 0
    );
  }

  public isReflectorDomeActive(): boolean {
    return (
      this.archetype === 'ShieldSphere' &&
      !this.defeated &&
      this.stunRemainingSec <= 0 &&
      this.abilityActiveRemainingSec > 0
    );
  }

  public evaluateHatContact(
    hatX: number,
    hatY: number,
    hatRadius: number,
  ): HatEligibilityResult {
    if (this.defeated || this.possessed) {
      return {
        eligible: false,
        outcome: 'none',
        reason: 'out_of_range',
        normalX: 0,
        normalY: -1,
      };
    }

    const dx = sanitizeFinite(hatX, 0) - this.x;
    const dy = sanitizeFinite(hatY, 0) - this.y;
    const dist = Math.hypot(dx, dy);
    const maxDist = Math.max(1, sanitizeFinite(hatRadius, 7)) + this.spec.hitboxRadius;
    if (dist > maxDist) {
      return {
        eligible: false,
        outcome: 'none',
        reason: 'out_of_range',
        normalX: 0,
        normalY: -1,
      };
    }

    const outNorm = normalizeVector2D(dx, dy);
    const nx = outNorm.active ? outNorm.x : -this.facing;
    const ny = outNorm.active ? outNorm.y : 0;

    if (!this.possessable) {
      return {
        eligible: false,
        outcome: 'deflect',
        reason: 'non_possessable',
        normalX: nx,
        normalY: ny,
      };
    }

    if (this.possessionImmunitySec > 0) {
      return {
        eligible: false,
        outcome: 'deflect',
        reason: 'immunity',
        normalX: nx,
        normalY: ny,
      };
    }

    if (
      this.archetype === 'ShieldSphere' &&
      this.shieldRecoveryRemainingSec <= 0 &&
      this.stunRemainingSec <= 0
    ) {
      const frontDot = nx * this.facing;
      if (frontDot >= SHIELD_SPHERE_GUARD_HALF_COS) {
        return {
          eligible: false,
          outcome: 'deflect',
          reason: 'shield_front',
          normalX: nx,
          normalY: ny,
        };
      }
    }

    return {
      eligible: true,
      outcome: 'possess',
      reason: 'ok',
      normalX: nx,
      normalY: ny,
    };
  }

  public beginPossession(): void {
    this.possessed = true;
    this.stunRemainingSec = 0;
    this.hitFlashRemainingSec = 0.08;
  }

  public endPossession(applyImmunity = true): void {
    this.possessed = false;
    if (applyImmunity && !this.defeated) {
      this.possessionImmunitySec = POSSESSION_IMMUNITY_SEC;
    }
  }

  public triggerAbility(): boolean {
    if (
      this.defeated ||
      this.stunRemainingSec > 0 ||
      this.abilityCooldownRemainingSec > 0
    ) {
      return false;
    }
    this.abilityCooldownRemainingSec = this.spec.abilityCooldownSec;
    if (this.archetype === 'ScoutDrone') {
      this.abilityActiveRemainingSec = 2.5;
    } else if (this.archetype === 'ShieldSphere') {
      this.abilityActiveRemainingSec = 1.4;
      this.shieldRecoveryRemainingSec = SHIELD_SPHERE_RECOVERY_WINDOW_SEC;
    } else {
      this.abilityActiveRemainingSec = 0.35;
    }
    return true;
  }

  public applyDamage(amount: number): VesselDamageResult {
    if (this.defeated) {
      return { damageApplied: 0, hpRemaining: 0, destroyed: true };
    }
    const dmg = Math.max(0, sanitizeFinite(amount, 0));
    if (dmg <= 0) {
      return { damageApplied: 0, hpRemaining: this.hp, destroyed: false };
    }
    const prevHp = this.hp;
    this.hp = Math.max(0, this.hp - dmg);
    this.hitFlashRemainingSec = 0.12;
    if (this.hp <= 0) {
      this.hp = 0;
      this.defeated = true;
      this.possessed = false;
      this.stunRemainingSec = 0;
      this.abilityActiveRemainingSec = 0;
    }
    return {
      damageApplied: prevHp - this.hp,
      hpRemaining: this.hp,
      destroyed: this.defeated,
    };
  }

  public stepMovement(
    input: PossessedMoveInput,
    dt: number = FIXED_TIMESTEP_SEC,
  ): void {
    if (this.defeated) {
      this.vx = 0;
      this.vy = 0;
      return;
    }
    const safeDt =
      typeof dt === 'number' && Number.isFinite(dt) && dt > 0
        ? Math.min(dt, MAX_FRAME_DELTA_SEC)
        : 0;
    if (safeDt <= 0) {
      return;
    }

    const effectiveMoveX = this.stunRemainingSec > 0 ? 0 : input.moveX;
    const effectiveMoveY = this.stunRemainingSec > 0 ? 0 : input.moveY;
    const dir = normalizeVector2D(effectiveMoveX, effectiveMoveY);
    if (dir.active && Math.abs(dir.x) > 0.15) {
      this.facing = dir.x < 0 ? -1 : 1;
    }

    if (this.spec.moveMode === 'ground') {
      const targetVx =
        clampValue(sanitizeFinite(effectiveMoveX, 0), -1, 1) * this.spec.moveSpeed;
      const deltaVx = targetVx - this.vx;
      const decelRate =
        this.stunRemainingSec > 0 && !this.grounded
          ? ENEMY_GROUND_ACCEL * 0.35
          : ENEMY_GROUND_ACCEL;
      const stepVx = decelRate * safeDt;
      if (Math.abs(deltaVx) <= stepVx) {
        this.vx = targetVx;
      } else {
        this.vx += Math.sign(deltaVx) * stepVx;
      }
      this.vy = Math.min(
        ENEMY_GROUND_TERMINAL_VEL,
        this.vy + ENEMY_GROUND_GRAVITY * safeDt,
      );
    } else {
      if (dir.active) {
        const targetVx = dir.x * this.spec.moveSpeed;
        const targetVy = dir.y * this.spec.moveSpeed;
        const alpha = 1 - Math.exp(-8 * safeDt);
        this.vx += (targetVx - this.vx) * alpha;
        this.vy += (targetVy - this.vy) * alpha;
      } else {
        const damp = Math.max(0, 1 - ENEMY_AIR_DRAG * safeDt);
        this.vx *= damp;
        this.vy *= damp;
        if (Math.abs(this.vx) < 1) {
          this.vx = 0;
        }
        if (Math.abs(this.vy) < 1) {
          this.vy = 0;
        }
      }
    }

    const solver = input.collisionSolver ?? this.defaultSolver;
    const res = solver.resolveMovement({
      x: this.x,
      y: this.y,
      vx: this.vx,
      vy: this.vy,
      dt: safeDt,
      halfWidth: this.spec.halfWidth,
      halfHeight: this.spec.halfHeight,
      wasGrounded: this.grounded,
      staticColliders: input.colliders,
      tileProvider: input.tileProvider ?? null,
      worldBounds: input.worldBounds ?? null,
    });

    this.x = res.x;
    this.y = res.y;
    this.vx = res.vx;
    this.vy = res.vy;
    this.grounded = res.grounded;

    if (input.worldBounds) {
      const minX = input.worldBounds.minX + this.spec.halfWidth;
      const maxX = Math.max(minX, input.worldBounds.maxX - this.spec.halfWidth);
      const minY = input.worldBounds.minY + this.spec.halfHeight;
      const maxY = Math.max(minY, input.worldBounds.maxY - this.spec.halfHeight);
      this.x = clampValue(this.x, minX, maxX);
      this.y = clampValue(this.y, minY, maxY);
    }
  }

  public getHatMountPosition(): { x: number; y: number } {
    return {
      x: this.x,
      y: this.y + this.spec.hatMountOffsetY,
    };
  }

  public getSnapshot(): PossessableEnemySnapshot {
    return {
      id: this.id,
      archetype: this.archetype,
      displayName: this.spec.displayName,
      x: this.x,
      y: this.y,
      vx: this.vx,
      vy: this.vy,
      hp: this.hp,
      maxHp: this.maxHp,
      facing: this.facing,
      grounded: this.grounded,
      possessable: this.possessable,
      possessed: this.possessed,
      defeated: this.defeated,
      neutralTraining: this.neutralTraining,
      possessionImmunitySec: this.possessionImmunitySec,
      stunRemainingSec: this.stunRemainingSec,
      phaseCloaked: this.isPhaseCloaked(),
      reflectorDomeActive: this.isReflectorDomeActive(),
      abilityName: this.spec.abilityName,
      abilityCooldownRemainingSec: this.abilityCooldownRemainingSec,
      abilityActiveRemainingSec: this.abilityActiveRemainingSec,
      shieldRecoveryRemainingSec: this.shieldRecoveryRemainingSec,
      hitFlashRemainingSec: this.hitFlashRemainingSec,
      hitboxRadius: this.spec.hitboxRadius,
      bodySizePx: this.spec.bodySizePx,
      hatMountOffsetY: this.spec.hatMountOffsetY,
      moveMode: this.spec.moveMode,
      moveSpeed: this.spec.moveSpeed,
    };
  }
}

function isSpawnClear(
  cx: number,
  cy: number,
  halfSize: number,
  colliders: readonly CollisionRect[],
): boolean {
  const heroClearX = Math.abs(cx - LOW_CROWN_SPAWN_X) < HERO_HITBOX_HALF_WIDTH + halfSize + 28;
  const heroClearY = Math.abs(cy - LOW_CROWN_SPAWN_Y) < HERO_HITBOX_HALF_HEIGHT + halfSize + 20;
  if (heroClearX && heroClearY) {
    return false;
  }
  for (let i = 0; i < colliders.length; i += 1) {
    const rect = colliders[i];
    if (!isValidCollisionRect(rect)) {
      continue;
    }
    if (
      cx + halfSize + 2 > rect.x &&
      cx - halfSize - 2 < rect.x + rect.width &&
      cy + halfSize + 2 > rect.y &&
      cy - halfSize - 2 < rect.y + rect.height
    ) {
      return false;
    }
  }
  return true;
}

function pickClearSpot(
  candidates: ReadonlyArray<readonly [number, number]>,
  halfSize: number,
  colliders: readonly CollisionRect[],
): { x: number; y: number } {
  for (let i = 0; i < candidates.length; i += 1) {
    const [x, y] = candidates[i];
    if (isSpawnClear(x, y, halfSize, colliders)) {
      return { x, y };
    }
  }
  return { x: candidates[0][0], y: candidates[0][1] };
}

export function createPossessableEnemy(
  def: PossessableEnemyDefinition,
): PossessableEnemy {
  return new PossessableEnemy(def);
}

export function createLowCrownTrainingEnemies(
  existingColliders: readonly CollisionRect[] = [],
): PossessableEnemy[] {
  const droneSpot = pickClearSpot(
    [
      [584, 246],
      [596, 232],
      [376, 246],
      [618, 250],
    ],
    9,
    existingColliders,
  );
  const crusherSpot = pickClearSpot(
    [
      [374, LOW_CROWN_FLOOR_TOP_Y - 12],
      [586, LOW_CROWN_FLOOR_TOP_Y - 12],
      [352, LOW_CROWN_FLOOR_TOP_Y - 12],
    ],
    11,
    existingColliders,
  );

  return [
    new PossessableEnemy({
      id: 'low_crown_training_drone',
      archetype: 'ScoutDrone',
      x: droneSpot.x,
      y: droneSpot.y,
      facing: -1,
      neutralTraining: true,
    }),
    new PossessableEnemy({
      id: 'low_crown_training_crusher',
      archetype: 'CrusherOrb',
      x: crusherSpot.x,
      y: crusherSpot.y,
      facing: 1,
      neutralTraining: true,
    }),
  ];
}
