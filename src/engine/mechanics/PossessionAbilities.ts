import type { PossessableArchetype } from '../../data/schemas';
import { engineEventBus } from '../core/EventBus';
import type { EventBus } from '../core/EventBus';
import { FIXED_TIMESTEP_SEC, MAX_FRAME_DELTA_SEC } from '../core/GameLoop';
import { normalizeVector2D } from '../core/InputVector';
import {
  HERO_HITBOX_HALF_HEIGHT,
  HERO_HITBOX_HALF_WIDTH,
  HeroEntity,
  LOW_CROWN_FLOOR_TOP_Y,
  LOW_CROWN_SPAWN_X,
  LOW_CROWN_SPAWN_Y,
} from '../entities/HeroEntity';
import { PossessableEnemy } from '../entities/PossessableEnemy';
import {
  isValidCollisionRect,
  rectsOverlapAabb,
} from '../physics/CollisionSolver';
import type { CollisionRect } from '../physics/CollisionSolver';

export const CRUSHER_MAX_HP = 60;
export const CRUSHER_ROLL_SPEED = 130;
export const CRUSHER_SEISMIC_SLAM_DAMAGE = 35;
export const CRUSHER_SEISMIC_SLAM_RADIUS = 48;
export const CRUSHER_SEISMIC_SLAM_STUN_SEC = 1.6;
export const CRUSHER_SEISMIC_SLAM_KNOCKBACK = 185;
export const CRUSHER_ROLL_KNOCKBACK_MIN_SPEED = 70;
export const CRUSHER_ROLL_KNOCKBACK_SPEED = 175;
export const CRUSHER_ROLL_KNOCKBACK_COOLDOWN_SEC = 0.45;

export const SCOUT_MAX_HP = 35;
export const SCOUT_FLIGHT_SPEED = 200;
export const SCOUT_PHASE_CLOAK_DURATION_SEC = 2.5;

export const LASER_GATE_DEFAULT_ON_SEC = 2.0;
export const LASER_GATE_DEFAULT_OFF_SEC = 1.5;
export const LASER_GATE_TELEGRAPH_SEC = 0.45;
export const LASER_GATE_CONTACT_DAMAGE = 18;
export const LASER_GATE_KNOCKBACK_SPEED = 180;
export const SEISMIC_SHOCKWAVE_DURATION_SEC = 0.36;
export const MAX_SEISMIC_SHOCKWAVES = 6;

export interface CrackedStoneDefinition {
  readonly id: string;
  readonly label?: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface CrackedStoneSnapshot {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  smashed: boolean;
}

export interface LaserGateDefinition {
  readonly id: string;
  readonly label?: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly cycleOnSec?: number;
  readonly cycleOffSec?: number;
  readonly initialPhaseSec?: number;
  readonly alwaysOn?: boolean;
}

export interface LaserGateSnapshot {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  activeNow: boolean;
  telegraphing: boolean;
  alwaysOn: boolean;
  phaseSec: number;
  cycleOnSec: number;
  cycleOffSec: number;
}

export interface SeismicShockwaveEffect {
  active: boolean;
  x: number;
  y: number;
  ageSec: number;
  maxAgeSec: number;
  maxRadius: number;
}

export interface SeismicSlamOutcome {
  executed: boolean;
  archetype: PossessableArchetype;
  x: number;
  y: number;
  radius: number;
  damage: number;
  smashedStoneIds: string[];
  damagedEnemyIds: string[];
  stunnedEnemyIds: string[];
  brokenShieldEnemyIds: string[];
}

export interface CrusherRollKnockbackOutcome {
  knockedEnemyIds: string[];
}

export interface GateInteractionOutcome {
  hitGateId: string | null;
  cloakedBypass: boolean;
  damageAppliedToHero: number;
  damageAppliedToVessel: number;
  knockedOut: boolean;
  vesselDestroyed: boolean;
}

export interface PossessionObstacleWorldSnapshot {
  crackedStones: CrackedStoneSnapshot[];
  laserGates: LaserGateSnapshot[];
  smashedStoneCount: number;
  activeLaserGateCount: number;
  obstacleVersion: number;
}

export interface PossessionAbilityWorldOptions {
  eventBus?: EventBus | null;
  crackedStones?: readonly CrackedStoneDefinition[];
  laserGates?: readonly LaserGateDefinition[];
}

interface CrackedStoneEntry {
  readonly id: string;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  smashed: boolean;
}

interface LaserGateEntry {
  readonly id: string;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly cycleOnSec: number;
  readonly cycleOffSec: number;
  readonly alwaysOn: boolean;
  phaseSec: number;
  activeNow: boolean;
  telegraphing: boolean;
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

function createEmptyShockwave(): SeismicShockwaveEffect {
  return {
    active: false,
    x: 0,
    y: 0,
    ageSec: 0,
    maxAgeSec: SEISMIC_SHOCKWAVE_DURATION_SEC,
    maxRadius: CRUSHER_SEISMIC_SLAM_RADIUS,
  };
}

function rectIntersectsCircle(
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

function computeLaserGateState(
  entry: LaserGateEntry,
): { activeNow: boolean; telegraphing: boolean } {
  if (entry.alwaysOn || entry.cycleOffSec <= 0) {
    return { activeNow: true, telegraphing: false };
  }
  const total = entry.cycleOnSec + entry.cycleOffSec;
  if (total <= 0) {
    return { activeNow: true, telegraphing: false };
  }
  const wrapped = ((entry.phaseSec % total) + total) % total;
  entry.phaseSec = wrapped;
  const activeNow = wrapped < entry.cycleOnSec;
  const timeUntilOn = total - wrapped;
  const telegraphing = !activeNow && timeUntilOn <= LASER_GATE_TELEGRAPH_SEC;
  return { activeNow, telegraphing };
}

function isRectSpotClear(
  x: number,
  y: number,
  width: number,
  height: number,
  colliders: readonly CollisionRect[],
  ignoreGroundY?: number,
): boolean {
  const cx = x + width * 0.5;
  const cy = y + height * 0.5;
  const halfW = width * 0.5 + 3;
  const halfH = height * 0.5 + 3;

  const heroBlocked =
    Math.abs(cx - LOW_CROWN_SPAWN_X) < HERO_HITBOX_HALF_WIDTH + halfW + 24 &&
    Math.abs(cy - LOW_CROWN_SPAWN_Y) < HERO_HITBOX_HALF_HEIGHT + halfH + 16;
  if (heroBlocked) {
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
    if (rectsOverlapAabb(cx, cy, halfW, halfH, rect, 0.001)) {
      return false;
    }
  }
  return true;
}

function pickClearBoxSpot(
  candidates: ReadonlyArray<readonly [number, number]>,
  width: number,
  height: number,
  colliders: readonly CollisionRect[],
  ignoreGroundY?: number,
): { x: number; y: number } {
  for (let i = 0; i < candidates.length; i += 1) {
    const [x, y] = candidates[i];
    if (isRectSpotClear(x, y, width, height, colliders, ignoreGroundY)) {
      return { x, y };
    }
  }
  return { x: candidates[0][0], y: candidates[0][1] };
}

export function isScoutDronePhaseCloaked(
  enemy: PossessableEnemy | null | undefined,
): boolean {
  return Boolean(
    enemy &&
      enemy.archetype === 'ScoutDrone' &&
      !enemy.defeated &&
      enemy.abilityActiveRemainingSec > 0,
  );
}

export function createLowCrownArchetypeObstacles(
  existingColliders: readonly CollisionRect[] = [],
): {
  crackedStones: CrackedStoneDefinition[];
  laserGates: LaserGateDefinition[];
} {
  const stoneW = 16;
  const stoneH = 44;
  const stoneY = LOW_CROWN_FLOOR_TOP_Y - stoneH;
  const stoneSpot = pickClearBoxSpot(
    [
      [332, stoneY],
      [608, stoneY],
      [296, stoneY],
    ],
    stoneW,
    stoneH,
    existingColliders,
    LOW_CROWN_FLOOR_TOP_Y,
  );

  const gateW = 10;
  const gateH = 52;
  const gateSpot = pickClearBoxSpot(
    [
      [632, 212],
      [648, 224],
      [298, 212],
    ],
    gateW,
    gateH,
    existingColliders,
  );

  return {
    crackedStones: [
      {
        id: 'low_crown_cracked_stone_wall',
        label: 'Cracked Masonry Seal',
        x: stoneSpot.x,
        y: stoneSpot.y,
        width: stoneW,
        height: stoneH,
      },
    ],
    laserGates: [
      {
        id: 'low_crown_timed_laser_gate',
        label: 'Regime Security Gate',
        x: gateSpot.x,
        y: gateSpot.y,
        width: gateW,
        height: gateH,
        cycleOnSec: LASER_GATE_DEFAULT_ON_SEC,
        cycleOffSec: LASER_GATE_DEFAULT_OFF_SEC,
        initialPhaseSec: 0,
        alwaysOn: false,
      },
    ],
  };
}

export class PossessionAbilityWorldSystem {
  private readonly eventBus: EventBus | null;
  private readonly crackedStones = new Map<string, CrackedStoneEntry>();
  private readonly laserGates = new Map<string, LaserGateEntry>();
  private readonly stunTimersSec = new Map<string, number>();
  private readonly rollKnockbackCooldowns = new Map<string, number>();
  private readonly shockwaves: SeismicShockwaveEffect[];
  private obstacleVersion = 0;

  constructor(options: PossessionAbilityWorldOptions = {}) {
    this.eventBus =
      options.eventBus === undefined ? engineEventBus : options.eventBus;
    this.shockwaves = Array.from({ length: MAX_SEISMIC_SHOCKWAVES }, () =>
      createEmptyShockwave(),
    );
    if (options.crackedStones) {
      this.registerCrackedStones(options.crackedStones);
    }
    if (options.laserGates) {
      this.registerLaserGates(options.laserGates);
    }
  }

  public registerCrackedStone(def: CrackedStoneDefinition): CrackedStoneSnapshot {
    const entry: CrackedStoneEntry = {
      id: def.id,
      label: def.label ?? 'Cracked Stone Wall',
      x: sanitizeFinite(def.x, 0),
      y: sanitizeFinite(def.y, 0),
      width: Math.max(4, sanitizeFinite(def.width, 16)),
      height: Math.max(4, sanitizeFinite(def.height, 32)),
      smashed: false,
    };
    this.crackedStones.set(entry.id, entry);
    this.obstacleVersion += 1;
    return { ...entry };
  }

  public registerCrackedStones(defs: readonly CrackedStoneDefinition[]): void {
    for (let i = 0; i < defs.length; i += 1) {
      this.registerCrackedStone(defs[i]);
    }
  }

  public registerLaserGate(def: LaserGateDefinition): LaserGateSnapshot {
    const entry: LaserGateEntry = {
      id: def.id,
      label: def.label ?? 'Timed Laser Gate',
      x: sanitizeFinite(def.x, 0),
      y: sanitizeFinite(def.y, 0),
      width: Math.max(4, sanitizeFinite(def.width, 10)),
      height: Math.max(8, sanitizeFinite(def.height, 48)),
      cycleOnSec: Math.max(0.2, sanitizeFinite(def.cycleOnSec, LASER_GATE_DEFAULT_ON_SEC)),
      cycleOffSec: Math.max(0, sanitizeFinite(def.cycleOffSec, LASER_GATE_DEFAULT_OFF_SEC)),
      alwaysOn: Boolean(def.alwaysOn ?? false),
      phaseSec: sanitizeFinite(def.initialPhaseSec, 0),
      activeNow: true,
      telegraphing: false,
    };
    const state = computeLaserGateState(entry);
    entry.activeNow = state.activeNow;
    entry.telegraphing = state.telegraphing;
    this.laserGates.set(entry.id, entry);
    this.obstacleVersion += 1;
    return { ...entry };
  }

  public registerLaserGates(defs: readonly LaserGateDefinition[]): void {
    for (let i = 0; i < defs.length; i += 1) {
      this.registerLaserGate(defs[i]);
    }
  }

  public clear(): void {
    this.crackedStones.clear();
    this.laserGates.clear();
    this.stunTimersSec.clear();
    this.rollKnockbackCooldowns.clear();
    for (let i = 0; i < this.shockwaves.length; i += 1) {
      this.shockwaves[i].active = false;
    }
    this.obstacleVersion += 1;
  }

  public getObstacleVersion(): number {
    return this.obstacleVersion;
  }

  public isEnemyStunned(enemyId: string): boolean {
    return (this.stunTimersSec.get(enemyId) ?? 0) > 0;
  }

  public getEnemyStunRemainingSec(enemyId: string): number {
    return this.stunTimersSec.get(enemyId) ?? 0;
  }

  public applyEnemyStun(enemyId: string, durationSec: number): void {
    const safeDur = Math.max(0, sanitizeFinite(durationSec, 0));
    if (safeDur <= 0) {
      return;
    }
    const existing = this.stunTimersSec.get(enemyId) ?? 0;
    this.stunTimersSec.set(enemyId, Math.max(existing, safeDur));
  }

  public getCrackedStoneColliders(): CollisionRect[] {
    const out: CollisionRect[] = [];
    for (const stone of this.crackedStones.values()) {
      if (!stone.smashed) {
        out.push({
          id: stone.id,
          x: stone.x,
          y: stone.y,
          width: stone.width,
          height: stone.height,
        });
      }
    }
    return out;
  }

  public getLaserGateColliders(allowPhaseCloakBypass: boolean): CollisionRect[] {
    if (allowPhaseCloakBypass) {
      return [];
    }
    const out: CollisionRect[] = [];
    for (const gate of this.laserGates.values()) {
      if (gate.activeNow) {
        out.push({
          id: gate.id,
          x: gate.x,
          y: gate.y,
          width: gate.width,
          height: gate.height,
        });
      }
    }
    return out;
  }

  public getAllObstacleColliders(allowPhaseCloakBypass: boolean): CollisionRect[] {
    return [
      ...this.getCrackedStoneColliders(),
      ...this.getLaserGateColliders(allowPhaseCloakBypass),
    ];
  }

  public executeSeismicSlam(
    crusher: PossessableEnemy,
    enemies: readonly PossessableEnemy[],
  ): SeismicSlamOutcome {
    if (crusher.archetype !== 'CrusherOrb' || crusher.defeated) {
      return {
        executed: false,
        archetype: crusher.archetype,
        x: crusher.x,
        y: crusher.y,
        radius: 0,
        damage: 0,
        smashedStoneIds: [],
        damagedEnemyIds: [],
        stunnedEnemyIds: [],
        brokenShieldEnemyIds: [],
      };
    }

    const smashedStoneIds: string[] = [];
    for (const stone of this.crackedStones.values()) {
      if (stone.smashed) {
        continue;
      }
      const stoneRect: CollisionRect = {
        id: stone.id,
        x: stone.x,
        y: stone.y,
        width: stone.width,
        height: stone.height,
      };
      if (rectIntersectsCircle(crusher.x, crusher.y, CRUSHER_SEISMIC_SLAM_RADIUS, stoneRect)) {
        stone.smashed = true;
        smashedStoneIds.push(stone.id);
        this.obstacleVersion += 1;
      }
    }

    const damagedEnemyIds: string[] = [];
    const stunnedEnemyIds: string[] = [];
    const brokenShieldEnemyIds: string[] = [];

    for (let i = 0; i < enemies.length; i += 1) {
      const target = enemies[i];
      if (target.id === crusher.id || target.defeated) {
        continue;
      }
      const dx = target.x - crusher.x;
      const dy = target.y - crusher.y;
      const dist = Math.hypot(dx, dy);
      if (dist > CRUSHER_SEISMIC_SLAM_RADIUS + target.spec.hitboxRadius) {
        continue;
      }

      if (target.archetype === 'ShieldSphere') {
        target.shieldRecoveryRemainingSec = Math.max(
          target.shieldRecoveryRemainingSec,
          CRUSHER_SEISMIC_SLAM_STUN_SEC,
        );
        brokenShieldEnemyIds.push(target.id);
      }

      const dmgRes = target.applyDamage(CRUSHER_SEISMIC_SLAM_DAMAGE);
      if (dmgRes.damageApplied > 0) {
        damagedEnemyIds.push(target.id);
      }
      this.applyEnemyStun(target.id, CRUSHER_SEISMIC_SLAM_STUN_SEC);
      stunnedEnemyIds.push(target.id);

      const pushDir = normalizeVector2D(dx, dy);
      const knockX = pushDir.active ? pushDir.x : crusher.facing;
      target.vx = knockX * CRUSHER_SEISMIC_SLAM_KNOCKBACK;
      target.vy = -110;
    }

    this.spawnShockwave(crusher.x, crusher.y, CRUSHER_SEISMIC_SLAM_RADIUS);
    this.eventBus?.emit('audio:sfxRequested', {
      sfxId: smashedStoneIds.length > 0 ? 'cracked_stone_smash' : 'seismic_slam',
      volume: 0.85,
    });

    return {
      executed: true,
      archetype: 'CrusherOrb',
      x: crusher.x,
      y: crusher.y,
      radius: CRUSHER_SEISMIC_SLAM_RADIUS,
      damage: CRUSHER_SEISMIC_SLAM_DAMAGE,
      smashedStoneIds,
      damagedEnemyIds,
      stunnedEnemyIds,
      brokenShieldEnemyIds,
    };
  }

  public stepCrusherRollKnockback(
    crusher: PossessableEnemy,
    enemies: readonly PossessableEnemy[],
  ): CrusherRollKnockbackOutcome {
    const knockedEnemyIds: string[] = [];
    if (
      crusher.archetype !== 'CrusherOrb' ||
      !crusher.possessed ||
      crusher.defeated ||
      Math.abs(crusher.vx) < CRUSHER_ROLL_KNOCKBACK_MIN_SPEED
    ) {
      return { knockedEnemyIds };
    }

    const rollDir = crusher.vx >= 0 ? 1 : -1;
    for (let i = 0; i < enemies.length; i += 1) {
      const target = enemies[i];
      if (target.id === crusher.id || target.defeated || target.possessed) {
        continue;
      }
      if ((this.rollKnockbackCooldowns.get(target.id) ?? 0) > 0) {
        continue;
      }
      const dist = Math.hypot(target.x - crusher.x, target.y - crusher.y);
      const contactDist = crusher.spec.hitboxRadius + target.spec.hitboxRadius + 2;
      if (dist > contactDist) {
        continue;
      }

      target.vx = rollDir * CRUSHER_ROLL_KNOCKBACK_SPEED;
      target.vy = -95;
      target.hitFlashRemainingSec = 0.1;
      this.applyEnemyStun(target.id, 0.5);
      this.rollKnockbackCooldowns.set(
        target.id,
        CRUSHER_ROLL_KNOCKBACK_COOLDOWN_SEC,
      );
      knockedEnemyIds.push(target.id);
      this.eventBus?.emit('audio:sfxRequested', {
        sfxId: 'crusher_impact',
        volume: 0.65,
      });
    }
    return { knockedEnemyIds };
  }

  public checkLaserGateHazards(
    hero: HeroEntity,
    activePossessedEnemy: PossessableEnemy | null,
  ): GateInteractionOutcome {
    const cloaked = isScoutDronePhaseCloaked(activePossessedEnemy);
    const checkX = activePossessedEnemy ? activePossessedEnemy.x : hero.x;
    const checkY = activePossessedEnemy ? activePossessedEnemy.y : hero.y;
    const halfW = activePossessedEnemy
      ? activePossessedEnemy.spec.halfWidth
      : HERO_HITBOX_HALF_WIDTH;
    const halfH = activePossessedEnemy
      ? activePossessedEnemy.spec.halfHeight
      : HERO_HITBOX_HALF_HEIGHT;
    const margin = cloaked ? -1 : -1.5;

    for (const gate of this.laserGates.values()) {
      if (!gate.activeNow) {
        continue;
      }
      const gateRect: CollisionRect = {
        id: gate.id,
        x: gate.x,
        y: gate.y,
        width: gate.width,
        height: gate.height,
      };
      if (!rectsOverlapAabb(checkX, checkY, halfW, halfH, gateRect, margin)) {
        continue;
      }

      if (cloaked) {
        return {
          hitGateId: gate.id,
          cloakedBypass: true,
          damageAppliedToHero: 0,
          damageAppliedToVessel: 0,
          knockedOut: false,
          vesselDestroyed: false,
        };
      }

      const gateCenterX = gate.x + gate.width * 0.5;
      const pushDir = checkX < gateCenterX ? -1 : 1;

      if (activePossessedEnemy) {
        let damageAppliedToVessel = 0;
        let vesselDestroyed = false;
        if (activePossessedEnemy.hitFlashRemainingSec <= 0) {
          const dmgRes = activePossessedEnemy.applyDamage(LASER_GATE_CONTACT_DAMAGE);
          damageAppliedToVessel = dmgRes.damageApplied;
          vesselDestroyed = dmgRes.destroyed;
          activePossessedEnemy.vx = pushDir * LASER_GATE_KNOCKBACK_SPEED;
          activePossessedEnemy.vy = -70;
          if (damageAppliedToVessel > 0) {
            this.eventBus?.emit('audio:sfxRequested', {
              sfxId: 'laser_zap',
              volume: 0.7,
            });
          }
        }
        return {
          hitGateId: gate.id,
          cloakedBypass: false,
          damageAppliedToHero: 0,
          damageAppliedToVessel,
          knockedOut: false,
          vesselDestroyed,
        };
      }

      const heroDmg = hero.applyDamage(LASER_GATE_CONTACT_DAMAGE, {
        source: 'laser_gate',
        knockbackVx: pushDir * LASER_GATE_KNOCKBACK_SPEED,
        knockbackVy: -75,
      });
      if (heroDmg.damageApplied > 0) {
        this.eventBus?.emit('player:damaged', {
          amount: heroDmg.damageApplied,
          currentHp: heroDmg.hpRemaining,
          maxHp: heroDmg.maxHp,
          source: heroDmg.source,
        });
        this.eventBus?.emit('audio:sfxRequested', {
          sfxId: 'laser_zap',
          volume: 0.7,
        });
      }
      return {
        hitGateId: gate.id,
        cloakedBypass: false,
        damageAppliedToHero: heroDmg.damageApplied,
        damageAppliedToVessel: 0,
        knockedOut: heroDmg.knockedOut,
        vesselDestroyed: false,
      };
    }

    return {
      hitGateId: null,
      cloakedBypass: cloaked,
      damageAppliedToHero: 0,
      damageAppliedToVessel: 0,
      knockedOut: false,
      vesselDestroyed: false,
    };
  }

  public update(dt: number = FIXED_TIMESTEP_SEC): void {
    const safeDt =
      typeof dt === 'number' && Number.isFinite(dt) && dt > 0
        ? Math.min(dt, MAX_FRAME_DELTA_SEC)
        : 0;
    if (safeDt <= 0) {
      return;
    }

    let activeChanged = false;
    for (const gate of this.laserGates.values()) {
      if (!gate.alwaysOn && gate.cycleOffSec > 0) {
        gate.phaseSec += safeDt;
      }
      const prevActive = gate.activeNow;
      const next = computeLaserGateState(gate);
      gate.activeNow = next.activeNow;
      gate.telegraphing = next.telegraphing;
      if (prevActive !== gate.activeNow) {
        activeChanged = true;
      }
    }
    if (activeChanged) {
      this.obstacleVersion += 1;
    }

    for (const [id, rem] of this.stunTimersSec.entries()) {
      const next = rem - safeDt;
      if (next <= 0) {
        this.stunTimersSec.delete(id);
      } else {
        this.stunTimersSec.set(id, next);
      }
    }

    for (const [id, rem] of this.rollKnockbackCooldowns.entries()) {
      const next = rem - safeDt;
      if (next <= 0) {
        this.rollKnockbackCooldowns.delete(id);
      } else {
        this.rollKnockbackCooldowns.set(id, next);
      }
    }

    for (let i = 0; i < this.shockwaves.length; i += 1) {
      const wave = this.shockwaves[i];
      if (!wave.active) {
        continue;
      }
      wave.ageSec += safeDt;
      if (wave.ageSec >= wave.maxAgeSec) {
        wave.active = false;
      }
    }
  }

  public getCrackedStones(): CrackedStoneSnapshot[] {
    return Array.from(this.crackedStones.values(), (s) => ({ ...s }));
  }

  public getLaserGates(): LaserGateSnapshot[] {
    return Array.from(this.laserGates.values(), (g) => ({ ...g }));
  }

  public getActiveShockwaves(): SeismicShockwaveEffect[] {
    const active: SeismicShockwaveEffect[] = [];
    for (let i = 0; i < this.shockwaves.length; i += 1) {
      if (this.shockwaves[i].active) {
        active.push({ ...this.shockwaves[i] });
      }
    }
    return active;
  }

  public getSnapshot(): PossessionObstacleWorldSnapshot {
    let smashedStoneCount = 0;
    for (const stone of this.crackedStones.values()) {
      if (stone.smashed) {
        smashedStoneCount += 1;
      }
    }
    let activeLaserGateCount = 0;
    for (const gate of this.laserGates.values()) {
      if (gate.activeNow) {
        activeLaserGateCount += 1;
      }
    }
    return {
      crackedStones: this.getCrackedStones(),
      laserGates: this.getLaserGates(),
      smashedStoneCount,
      activeLaserGateCount,
      obstacleVersion: this.obstacleVersion,
    };
  }

  private spawnShockwave(x: number, y: number, maxRadius: number): void {
    let slot = this.shockwaves[0];
    let oldest = -1;
    for (let i = 0; i < this.shockwaves.length; i += 1) {
      if (!this.shockwaves[i].active) {
        slot = this.shockwaves[i];
        break;
      }
      if (this.shockwaves[i].ageSec > oldest) {
        oldest = this.shockwaves[i].ageSec;
        slot = this.shockwaves[i];
      }
    }
    slot.active = true;
    slot.x = sanitizeFinite(x, 0);
    slot.y = sanitizeFinite(y, 0);
    slot.ageSec = 0;
    slot.maxAgeSec = SEISMIC_SHOCKWAVE_DURATION_SEC;
    slot.maxRadius = maxRadius;
  }
}

export function createPossessionAbilityWorldSystem(
  options?: PossessionAbilityWorldOptions,
): PossessionAbilityWorldSystem {
  return new PossessionAbilityWorldSystem(options);
}
