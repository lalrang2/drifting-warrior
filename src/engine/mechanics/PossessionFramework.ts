import type { PossessableArchetype } from '../../data/schemas';
import type { Camera, CameraBounds, CameraTarget } from '../core/Camera';
import { engineEventBus } from '../core/EventBus';
import type { EventBus } from '../core/EventBus';
import { FIXED_TIMESTEP_SEC, MAX_FRAME_DELTA_SEC } from '../core/GameLoop';
import type { InputManager } from '../core/InputManager';
import type { QaPossessionSnapshot } from '../core/QaBridge';
import {
  HERO_DESTROYED_VESSEL_SHOCK_DAMAGE,
  HERO_DESTROYED_VESSEL_STAMINA_FRACTION,
  HERO_HITBOX_HALF_HEIGHT,
  HERO_HITBOX_HALF_WIDTH,
  HERO_POSSESSION_EJECT_VY,
  HERO_POST_POSSESSION_IFRAMES_SEC,
  HeroEntity,
  createDefaultLowCrownHero,
} from '../entities/HeroEntity';
import { PossessableEnemy } from '../entities/PossessableEnemy';
import type { VesselDamageResult } from '../entities/PossessableEnemy';
import { CollisionSolver, createCollisionSolver } from '../physics/CollisionSolver';
import type { CollisionRect, TileCollisionProvider } from '../physics/CollisionSolver';
import { HAT_POSSESSION_DURATION_SEC, HatPossession } from './HatPossession';
import type {
  HatTargetEvalContext,
  HatTargetEvaluation,
  HatTargetEvaluator,
} from './HatPossession';
import { PossessionAbilityWorldSystem } from './PossessionAbilities';
import type {
  CrackedStoneDefinition,
  GateInteractionOutcome,
  LaserGateDefinition,
  SeismicSlamOutcome,
} from './PossessionAbilities';

export const POSSESSION_DURATION_SEC = HAT_POSSESSION_DURATION_SEC;
export const POSSESSION_POST_IFRAMES_SEC = HERO_POST_POSSESSION_IFRAMES_SEC;
export const POSSESSION_DESTROYED_SHOCK_DAMAGE = HERO_DESTROYED_VESSEL_SHOCK_DAMAGE;
export const POSSESSION_DESTROYED_STAMINA_FRACTION =
  HERO_DESTROYED_VESSEL_STAMINA_FRACTION;
export const POSSESSION_EJECT_VY = HERO_POSSESSION_EJECT_VY;
export const POSSESSION_EJECT_VX_INHERIT = 0.4;
export const POSSESSION_CAMERA_HANDOFF_SEC = 0.22;

export type PossessionExitReason = 'manual' | 'expired' | 'destroyed';

export interface PossessionAbilityEvent {
  enemyId: string;
  archetype: PossessableArchetype;
  abilityName: string;
  x: number;
  y: number;
  facing: 1 | -1;
  cooldownSec: number;
}

export interface PossessionStepInput {
  moveX?: number;
  moveY?: number;
  abilityPressed?: boolean;
  abilityBuffered?: boolean;
  consumeAbilityBuffer?: () => void;
  releasePressed?: boolean;
}

export interface PossessionStepResult {
  active: boolean;
  started: boolean;
  ended: boolean;
  endReason: PossessionExitReason | null;
  enemyId: string | null;
  archetype: PossessableArchetype | null;
  remainingSec: number;
  durationSec: number;
  progressFraction: number;
  abilityTriggered: boolean;
  abilityEvent: PossessionAbilityEvent | null;
  damageAppliedToHero: number;
  heroKnockedOut: boolean;
  cameraTarget: CameraTarget;
  handoffActive: boolean;
  phaseCloaked: boolean;
  lastSeismicSlam: SeismicSlamOutcome | null;
  rollKnockedEnemyIds: string[];
  gateInteraction: GateInteractionOutcome | null;
}

export interface PossessionSnapshot {
  active: boolean;
  enemyId: string | null;
  archetype: PossessableArchetype | null;
  displayName: string | null;
  abilityName: string | null;
  remainingSec: number;
  durationSec: number;
  progressFraction: number;
  abilityCooldownRemainingSec: number;
  abilityActiveRemainingSec: number;
  vesselHp: number;
  vesselMaxHp: number;
  vesselX: number;
  vesselY: number;
  hatMountX: number;
  hatMountY: number;
  handoffActive: boolean;
  handoffProgress: number;
  lastEndReason: PossessionExitReason | null;
  phaseCloaked: boolean;
  obstacleVersion: number;
}

export interface PossessionFrameworkOptions {
  hero?: HeroEntity;
  hat?: HatPossession | null;
  camera?: Camera | null;
  eventBus?: EventBus | null;
  collisionSolver?: CollisionSolver;
  tileCollisionProvider?: TileCollisionProvider | null;
  extraColliders?: readonly CollisionRect[];
  worldBounds?: CameraBounds | null;
  enemies?: readonly PossessableEnemy[];
  abilityWorld?: PossessionAbilityWorldSystem | null;
  crackedStones?: readonly CrackedStoneDefinition[];
  laserGates?: readonly LaserGateDefinition[];
  durationSec?: number;
  handoffDurationSec?: number;
  onAbilityTriggered?: (event: PossessionAbilityEvent) => void;
  onSeismicSlam?: (outcome: SeismicSlamOutcome) => void;
  onLaserGateInteraction?: (outcome: GateInteractionOutcome) => void;
  onEnded?: (reason: PossessionExitReason, enemy: PossessableEnemy) => void;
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

function isInputManagerInstance(
  source: InputManager | PossessionStepInput,
): source is InputManager {
  return typeof (source as InputManager).isActionJustPressed === 'function';
}

export function readPossessionInputFromManager(
  input: InputManager,
): PossessionStepInput {
  const thrust = input.getThrustVector();
  const primaryPressed = input.isActionJustPressed('primaryAction');
  const jumpBoostPressed = input.isActionJustPressed('jumpBoost');
  const abilityPressed = primaryPressed || jumpBoostPressed;
  const abilityBuffered =
    !abilityPressed &&
    typeof input.isActionBuffered === 'function' &&
    (input.isActionBuffered('primaryAction') ||
      input.isActionBuffered('jumpBoost'));
  const consumeAbilityBuffer =
    typeof input.consumeBufferedAction === 'function'
      ? () => {
          input.consumeBufferedAction('primaryAction');
          input.consumeBufferedAction('jumpBoost');
        }
      : undefined;
  const releasePressed = input.isActionJustPressed('hatThrow');

  return {
    moveX: thrust.active ? thrust.x : 0,
    moveY: thrust.active ? thrust.y : 0,
    abilityPressed,
    abilityBuffered,
    consumeAbilityBuffer,
    releasePressed,
  };
}

export class PossessionFramework {
  private hero: HeroEntity;
  private hat: HatPossession | null;
  private camera: Camera | null;
  private readonly eventBus: EventBus | null;
  private readonly collisionSolver: CollisionSolver;
  private tileCollisionProvider: TileCollisionProvider | null;
  private extraColliders: CollisionRect[];
  private worldBounds: CameraBounds | null;
  private abilityWorld: PossessionAbilityWorldSystem | null;
  private readonly durationSec: number;
  private readonly handoffDurationSec: number;
  private readonly onAbilityTriggered?: (event: PossessionAbilityEvent) => void;
  private readonly onSeismicSlam?: (outcome: SeismicSlamOutcome) => void;
  private readonly onLaserGateInteraction?: (outcome: GateInteractionOutcome) => void;
  private readonly onEnded?: (
    reason: PossessionExitReason,
    enemy: PossessableEnemy,
  ) => void;

  private readonly enemies = new Map<string, PossessableEnemy>();
  private activeEnemy: PossessableEnemy | null = null;
  private remainingSec = 0;
  private lastEndReason: PossessionExitReason | null = null;
  private lastSeismicSlam: SeismicSlamOutcome | null = null;
  private lastGateInteraction: GateInteractionOutcome | null = null;

  private handoffActive = false;
  private handoffFromX = 0;
  private handoffFromY = 0;
  private handoffElapsedSec = 0;

  constructor(options: PossessionFrameworkOptions = {}) {
    this.hero = options.hero ?? createDefaultLowCrownHero();
    this.hat = options.hat ?? null;
    this.camera = options.camera ?? null;
    this.eventBus =
      options.eventBus === undefined ? engineEventBus : options.eventBus;
    this.collisionSolver = options.collisionSolver ?? createCollisionSolver();
    this.tileCollisionProvider = options.tileCollisionProvider ?? null;
    this.extraColliders = options.extraColliders ? [...options.extraColliders] : [];
    this.worldBounds = options.worldBounds ? { ...options.worldBounds } : null;
    this.abilityWorld =
      options.abilityWorld === undefined
        ? new PossessionAbilityWorldSystem({
            eventBus: this.eventBus,
            crackedStones: options.crackedStones,
            laserGates: options.laserGates,
          })
        : options.abilityWorld;
    if (options.abilityWorld && options.crackedStones) {
      options.abilityWorld.registerCrackedStones(options.crackedStones);
    }
    if (options.abilityWorld && options.laserGates) {
      options.abilityWorld.registerLaserGates(options.laserGates);
    }
    this.durationSec = Math.max(
      0.1,
      sanitizeFinite(options.durationSec, POSSESSION_DURATION_SEC),
    );
    this.handoffDurationSec = Math.max(
      0.01,
      sanitizeFinite(options.handoffDurationSec, POSSESSION_CAMERA_HANDOFF_SEC),
    );
    this.onAbilityTriggered = options.onAbilityTriggered;
    this.onSeismicSlam = options.onSeismicSlam;
    this.onLaserGateInteraction = options.onLaserGateInteraction;
    this.onEnded = options.onEnded;

    if (options.enemies) {
      this.registerEnemies(options.enemies);
    }
  }

  public getHero(): HeroEntity {
    return this.hero;
  }

  public setHero(hero: HeroEntity): void {
    if (this.activeEnemy) {
      this.releasePossession('manual');
    }
    this.hero = hero;
  }

  public setHat(hat: HatPossession | null): void {
    this.hat = hat;
  }

  public getHat(): HatPossession | null {
    return this.hat;
  }

  public setCamera(camera: Camera | null): void {
    this.camera = camera;
  }

  public getCamera(): Camera | null {
    return this.camera;
  }

  public getAbilityWorld(): PossessionAbilityWorldSystem | null {
    return this.abilityWorld;
  }

  public setAbilityWorld(world: PossessionAbilityWorldSystem | null): void {
    this.abilityWorld = world;
  }

  public getActiveObstacleColliders(): CollisionRect[] {
    if (!this.abilityWorld) {
      return [];
    }
    const bypass = Boolean(this.activeEnemy?.isPhaseCloaked());
    return this.abilityWorld.getAllObstacleColliders(bypass);
  }

  public getAllObstacleColliders(allowPhaseCloakBypass = false): CollisionRect[] {
    if (!this.abilityWorld) {
      return [];
    }
    return this.abilityWorld.getAllObstacleColliders(allowPhaseCloakBypass);
  }

  public getLastSeismicSlam(): SeismicSlamOutcome | null {
    return this.lastSeismicSlam;
  }

  public getLastGateInteraction(): GateInteractionOutcome | null {
    return this.lastGateInteraction;
  }

  public setTileCollisionProvider(
    provider: TileCollisionProvider | null,
  ): void {
    this.tileCollisionProvider = provider;
  }

  public setExtraColliders(colliders: readonly CollisionRect[]): void {
    this.extraColliders = [...colliders];
  }

  public getExtraColliders(): readonly CollisionRect[] {
    return this.extraColliders;
  }

  public setWorldBounds(bounds: CameraBounds | null): void {
    this.worldBounds = bounds ? { ...bounds } : null;
  }

  public getWorldBounds(): CameraBounds | null {
    return this.worldBounds ? { ...this.worldBounds } : null;
  }

  public registerEnemy(enemy: PossessableEnemy): void {
    this.enemies.set(enemy.id, enemy);
  }

  public registerEnemies(enemies: readonly PossessableEnemy[]): void {
    for (let i = 0; i < enemies.length; i += 1) {
      this.registerEnemy(enemies[i]);
    }
  }

  public unregisterEnemy(id: string): boolean {
    if (this.activeEnemy?.id === id) {
      this.releasePossession('destroyed');
    }
    return this.enemies.delete(id);
  }

  public clearEnemies(): void {
    if (this.activeEnemy) {
      this.releasePossession('manual');
    }
    this.enemies.clear();
  }

  public getEnemyById(id: string): PossessableEnemy | null {
    return this.enemies.get(id) ?? null;
  }

  public getEnemies(): PossessableEnemy[] {
    return Array.from(this.enemies.values());
  }

  public isPossessing(): boolean {
    return this.activeEnemy !== null;
  }

  public getActiveEnemy(): PossessableEnemy | null {
    return this.activeEnemy;
  }

  public getRemainingSec(): number {
    return this.remainingSec;
  }

  public getDurationSec(): number {
    return this.durationSec;
  }

  public createHatTargetEvaluator(
    fallbackEvaluator?: HatTargetEvaluator | null,
  ): HatTargetEvaluator {
    return (context: HatTargetEvalContext): HatTargetEvaluation => {
      const ownResult = this.evaluateHatTarget(context);
      if (ownResult.outcome !== 'none') {
        return ownResult;
      }
      return fallbackEvaluator ? fallbackEvaluator(context) : { outcome: 'none' };
    };
  }

  public evaluateHatTarget(context: HatTargetEvalContext): HatTargetEvaluation {
    if (this.activeEnemy) {
      return { outcome: 'none' };
    }
    let deflectCandidate: { normalX: number; normalY: number } | null = null;
    for (const enemy of this.enemies.values()) {
      const res = enemy.evaluateHatContact(context.x, context.y, context.radius);
      if (res.outcome === 'possess') {
        return { outcome: 'possess', targetId: enemy.id };
      }
      if (res.outcome === 'deflect' && deflectCandidate === null) {
        deflectCandidate = { normalX: res.normalX, normalY: res.normalY };
      }
    }
    if (deflectCandidate !== null) {
      return {
        outcome: 'deflect',
        normalX: deflectCandidate.normalX,
        normalY: deflectCandidate.normalY,
      };
    }
    return { outcome: 'none' };
  }

  public beginPossession(enemyOrId: PossessableEnemy | string): boolean {
    const enemy =
      typeof enemyOrId === 'string'
        ? this.enemies.get(enemyOrId) ?? null
        : enemyOrId;
    if (
      !enemy ||
      this.activeEnemy !== null ||
      enemy.defeated ||
      !enemy.possessable ||
      enemy.possessed ||
      enemy.possessionImmunitySec > 0
    ) {
      return false;
    }
    if (!this.enemies.has(enemy.id)) {
      this.enemies.set(enemy.id, enemy);
    }

    const prevTarget = this.getCameraTarget();
    this.handoffFromX = prevTarget.x;
    this.handoffFromY = prevTarget.y;
    this.handoffElapsedSec = 0;
    this.handoffActive =
      Math.hypot(enemy.x - this.handoffFromX, enemy.y - this.handoffFromY) > 1;

    const prevHeroState = this.hero.state;
    this.activeEnemy = enemy;
    this.remainingSec = this.durationSec;
    this.lastEndReason = null;

    enemy.beginPossession();
    this.hero.setGrounded(false);
    this.hero.setVelocity(0, 0);
    this.hero.setThrustDirection(0, 0);
    this.hero.setHasHat(false);
    this.hero.setPosition(enemy.x, enemy.y);
    this.hero.setFacing(enemy.facing);
    this.hero.setMovementState('Possessing');

    if (prevHeroState !== 'Possessing') {
      this.eventBus?.emit('player:stateChanged', {
        state: 'Possessing',
        previousState: prevHeroState,
      });
    }
    this.eventBus?.emit('possession:started', {
      archetype: enemy.archetype,
      enemyId: enemy.id,
      durationSec: this.durationSec,
    });
    this.eventBus?.emit('audio:sfxRequested', {
      sfxId: 'possession_chime',
      volume: 0.75,
    });
    return true;
  }

  public applyDamageToPossessedVessel(
    amount: number,
  ): VesselDamageResult | null {
    if (!this.activeEnemy) {
      return null;
    }
    const result = this.activeEnemy.applyDamage(amount);
    if (result.destroyed) {
      this.releasePossession('destroyed');
    }
    return result;
  }

  public releasePossession(reason: PossessionExitReason = 'manual'): {
    ended: boolean;
    damageAppliedToHero: number;
    heroKnockedOut: boolean;
  } {
    const enemy = this.activeEnemy;
    if (!enemy) {
      return { ended: false, damageAppliedToHero: 0, heroKnockedOut: false };
    }

    const preExitTarget = this.getCameraTarget();
    this.activeEnemy = null;
    this.remainingSec = 0;
    this.lastEndReason = reason;

    enemy.endPossession(true);

    let ejectX = sanitizeFinite(enemy.x, this.hero.x);
    let ejectY = sanitizeFinite(enemy.y, this.hero.y);
    if (this.worldBounds) {
      const minX = this.worldBounds.minX + HERO_HITBOX_HALF_WIDTH;
      const maxX = Math.max(minX, this.worldBounds.maxX - HERO_HITBOX_HALF_WIDTH);
      const minY = this.worldBounds.minY + HERO_HITBOX_HALF_HEIGHT;
      const maxY = Math.max(minY, this.worldBounds.maxY - HERO_HITBOX_HALF_HEIGHT);
      ejectX = clampValue(ejectX, minX, maxX);
      ejectY = clampValue(ejectY, minY, maxY);
    }

    this.hero.setPosition(ejectX, ejectY);
    this.hero.setGrounded(false);
    this.hero.setVelocity(
      sanitizeFinite(enemy.vx, 0) * POSSESSION_EJECT_VX_INHERIT,
      POSSESSION_EJECT_VY,
    );
    this.hero.setThrustDirection(0, 0);
    this.hero.setFacing(enemy.facing);

    let damageAppliedToHero = 0;
    let heroKnockedOut = false;

    if (reason === 'manual') {
      this.hero.grantInvulnerability(POSSESSION_POST_IFRAMES_SEC);
      this.hero.restoreFullStamina();
      this.hero.triggerJumpStretch();
    } else if (reason === 'destroyed') {
      const dmgResult = this.hero.applyOverflowShockDamage(
        POSSESSION_DESTROYED_SHOCK_DAMAGE,
        POSSESSION_POST_IFRAMES_SEC,
        'vessel_destroyed_shock',
      );
      damageAppliedToHero = dmgResult.damageApplied;
      heroKnockedOut = dmgResult.knockedOut;
      this.hero.restoreStaminaFraction(POSSESSION_DESTROYED_STAMINA_FRACTION);
      if (damageAppliedToHero > 0) {
        this.eventBus?.emit('player:damaged', {
          amount: damageAppliedToHero,
          currentHp: dmgResult.hpRemaining,
          maxHp: dmgResult.maxHp,
          source: dmgResult.source,
        });
      }
    } else {
      this.hero.grantInvulnerability(POSSESSION_POST_IFRAMES_SEC);
      if (
        this.hero.stamina <
        this.hero.maxStamina * POSSESSION_DESTROYED_STAMINA_FRACTION
      ) {
        this.hero.restoreStaminaFraction(POSSESSION_DESTROYED_STAMINA_FRACTION);
      } else {
        this.hero.setStamina(this.hero.stamina, true);
      }
      this.hero.triggerJumpStretch();
    }

    this.hero.setMovementState('AirborneDrift');
    if (!this.hat) {
      this.hero.setHasHat(true);
    } else if (this.hat.getState() === 'Possessing') {
      this.hat.step({ releasePressed: true }, 0);
    }

    this.handoffFromX = preExitTarget.x;
    this.handoffFromY = preExitTarget.y;
    this.handoffElapsedSec = 0;
    this.handoffActive =
      Math.hypot(ejectX - this.handoffFromX, ejectY - this.handoffFromY) > 1;

    this.eventBus?.emit('player:stateChanged', {
      state: 'AirborneDrift',
      previousState: 'Possessing',
    });
    this.eventBus?.emit('possession:ended', {
      archetype: enemy.archetype,
      enemyId: enemy.id,
      reason,
    });
    this.eventBus?.emit('audio:sfxRequested', {
      sfxId: reason === 'destroyed' ? 'vessel_burst' : 'possession_release',
      volume: reason === 'destroyed' ? 0.75 : 0.6,
    });
    this.onEnded?.(reason, enemy);

    return { ended: true, damageAppliedToHero, heroKnockedOut };
  }

  public update(
    input: InputManager | PossessionStepInput,
    dt: number = FIXED_TIMESTEP_SEC,
  ): PossessionStepResult {
    const stepInput = isInputManagerInstance(input)
      ? readPossessionInputFromManager(input)
      : input;
    return this.step(stepInput, dt);
  }

  public step(
    input: PossessionStepInput = {},
    dt: number = FIXED_TIMESTEP_SEC,
  ): PossessionStepResult {
    const safeDt =
      typeof dt === 'number' && Number.isFinite(dt) && dt > 0
        ? Math.min(dt, MAX_FRAME_DELTA_SEC)
        : 0;

    for (const enemy of this.enemies.values()) {
      enemy.updateTimers(safeDt);
    }
    this.abilityWorld?.update(safeDt);

    if (this.handoffActive && safeDt > 0) {
      this.handoffElapsedSec += safeDt;
      if (this.handoffElapsedSec >= this.handoffDurationSec) {
        this.handoffElapsedSec = this.handoffDurationSec;
        this.handoffActive = false;
      }
    }

    let started: boolean = false;
    let ended: boolean = false;
    let endReason: PossessionExitReason | null = null;
    let abilityTriggered: boolean = false;
    let abilityEvent: PossessionAbilityEvent | null = null;
    let damageAppliedToHero = 0;
    let heroKnockedOut: boolean = false;
    let stepSeismicSlam: SeismicSlamOutcome | null = null;
    let rollKnockedEnemyIds: string[] = [];
    let gateInteraction: GateInteractionOutcome | null = null;

    const hatSnap = this.hat ? this.hat.getSnapshot() : null;
    if (!this.activeEnemy && hatSnap?.state === 'Possessing' && hatSnap.targetId) {
      started = this.beginPossession(hatSnap.targetId);
      if (started && hatSnap.possessionRemainingSec > 0) {
        this.remainingSec = Math.min(
          this.durationSec,
          hatSnap.possessionRemainingSec,
        );
      } else if (!started && this.hat) {
        this.hat.step({ releasePressed: true }, 0);
      }
    }

    if (this.activeEnemy) {
      const enemy = this.activeEnemy;
      const exitAndRecord = (reason: PossessionExitReason): void => {
        const res = this.releasePossession(reason);
        ended = res.ended;
        endReason = reason;
        damageAppliedToHero = res.damageAppliedToHero;
        heroKnockedOut = res.heroKnockedOut;
      };

      if (enemy.defeated) {
        exitAndRecord('destroyed');
      } else {
        this.remainingSec = Math.max(0, this.remainingSec - safeDt);
        if (!started && input.releasePressed) {
          exitAndRecord('manual');
        } else if (this.remainingSec <= 0) {
          exitAndRecord('expired');
        } else if (hatSnap && hatSnap.state !== 'Possessing') {
          exitAndRecord(
            hatSnap.possessionRemainingSec > 0 ? 'manual' : 'expired',
          );
        } else {
          if (input.abilityPressed || input.abilityBuffered) {
            const fired = enemy.triggerAbility();
            if (fired) {
              input.consumeAbilityBuffer?.();
              abilityTriggered = true;
              abilityEvent = {
                enemyId: enemy.id,
                archetype: enemy.archetype,
                abilityName: enemy.spec.abilityName,
                x: enemy.x,
                y: enemy.y,
                facing: enemy.facing,
                cooldownSec: enemy.spec.abilityCooldownSec,
              };
              this.onAbilityTriggered?.(abilityEvent);
              this.eventBus?.emit('audio:sfxRequested', {
                sfxId: `ability_${enemy.archetype.toLowerCase()}`,
                volume: 0.7,
              });

              if (enemy.archetype === 'CrusherOrb' && this.abilityWorld) {
                stepSeismicSlam = this.abilityWorld.executeSeismicSlam(
                  enemy,
                  this.getEnemies(),
                );
                this.lastSeismicSlam = stepSeismicSlam;
                this.syncStunTimers(stepSeismicSlam.stunnedEnemyIds);
                if (stepSeismicSlam.executed) {
                  this.camera?.triggerShake(2.5, 0.16);
                  this.onSeismicSlam?.(stepSeismicSlam);
                }
              }
            }
          }

          const enemyColliders = this.buildEnemyColliders(enemy.isPhaseCloaked());
          enemy.stepMovement(
            {
              moveX: sanitizeFinite(input.moveX, 0),
              moveY: sanitizeFinite(input.moveY, 0),
              colliders: enemyColliders,
              tileProvider: this.tileCollisionProvider,
              worldBounds: this.worldBounds,
              collisionSolver: this.collisionSolver,
            },
            safeDt,
          );

          this.hero.setPosition(enemy.x, enemy.y);
          this.hero.setVelocity(0, 0);
          this.hero.setFacing(enemy.facing);
          this.hero.setMovementState('Possessing');
          this.hero.setHasHat(false);

          if (
            enemy.archetype === 'CrusherOrb' &&
            !enemy.defeated &&
            this.abilityWorld
          ) {
            const rollOutcome = this.abilityWorld.stepCrusherRollKnockback(
              enemy,
              this.getEnemies(),
            );
            if (rollOutcome.knockedEnemyIds.length > 0) {
              rollKnockedEnemyIds = rollOutcome.knockedEnemyIds;
              this.syncStunTimers(rollKnockedEnemyIds);
            }
          }

          if (this.abilityWorld) {
            gateInteraction = this.abilityWorld.checkLaserGateHazards(
              this.hero,
              enemy,
            );
            if (gateInteraction.hitGateId !== null) {
              this.lastGateInteraction = gateInteraction;
              this.onLaserGateInteraction?.(gateInteraction);
            }
          }

          if (enemy.defeated) {
            exitAndRecord('destroyed');
          }
        }
      }
    }

    const unpossessedColliders = this.buildEnemyColliders(false);
    for (const enemy of this.enemies.values()) {
      if (enemy === this.activeEnemy || enemy.defeated) {
        continue;
      }
      if (
        enemy.stunRemainingSec > 0 ||
        Math.abs(enemy.vx) > 0.5 ||
        Math.abs(enemy.vy) > 0.5
      ) {
        enemy.stepMovement(
          {
            moveX: 0,
            moveY: 0,
            colliders: unpossessedColliders,
            tileProvider: this.tileCollisionProvider,
            worldBounds: this.worldBounds,
            collisionSolver: this.collisionSolver,
          },
          safeDt,
        );
      }
    }

    if (!this.activeEnemy && !ended && this.abilityWorld) {
      gateInteraction = this.abilityWorld.checkLaserGateHazards(this.hero, null);
      if (gateInteraction.hitGateId !== null) {
        this.lastGateInteraction = gateInteraction;
        this.onLaserGateInteraction?.(gateInteraction);
        damageAppliedToHero += gateInteraction.damageAppliedToHero;
        heroKnockedOut = heroKnockedOut || gateInteraction.knockedOut;
      }
    }

    const currentEnemy = this.activeEnemy;
    return {
      active: currentEnemy !== null,
      started,
      ended,
      endReason,
      enemyId: currentEnemy ? currentEnemy.id : null,
      archetype: currentEnemy ? currentEnemy.archetype : null,
      remainingSec: this.remainingSec,
      durationSec: this.durationSec,
      progressFraction:
        this.durationSec > 0
          ? clampValue(this.remainingSec / this.durationSec, 0, 1)
          : 0,
      abilityTriggered,
      abilityEvent,
      damageAppliedToHero,
      heroKnockedOut,
      cameraTarget: this.getCameraTarget(),
      handoffActive: this.handoffActive,
      phaseCloaked: Boolean(currentEnemy?.isPhaseCloaked()),
      lastSeismicSlam: stepSeismicSlam,
      rollKnockedEnemyIds,
      gateInteraction,
    };
  }

  public getCameraTarget(): CameraTarget {
    const rawTarget: CameraTarget = this.activeEnemy
      ? {
          x: this.activeEnemy.x,
          y: this.activeEnemy.y,
          vx: this.activeEnemy.vx,
          vy: this.activeEnemy.vy,
        }
      : this.hero.getCameraTarget();

    if (!this.handoffActive || this.handoffDurationSec <= 0) {
      return rawTarget;
    }
    const t = clampValue(this.handoffElapsedSec / this.handoffDurationSec, 0, 1);
    const eased = t * t * (3 - 2 * t);
    return {
      x: this.handoffFromX + (rawTarget.x - this.handoffFromX) * eased,
      y: this.handoffFromY + (rawTarget.y - this.handoffFromY) * eased,
      vx: (rawTarget.vx ?? 0) * eased,
      vy: (rawTarget.vy ?? 0) * eased,
    };
  }

  public getSnapshot(): PossessionSnapshot {
    const enemy = this.activeEnemy;
    const mount = enemy ? enemy.getHatMountPosition() : { x: 0, y: 0 };
    const handoffProgress = this.handoffActive
      ? clampValue(this.handoffElapsedSec / this.handoffDurationSec, 0, 1)
      : 1;

    return {
      active: enemy !== null,
      enemyId: enemy ? enemy.id : null,
      archetype: enemy ? enemy.archetype : null,
      displayName: enemy ? enemy.spec.displayName : null,
      abilityName: enemy ? enemy.spec.abilityName : null,
      remainingSec: this.remainingSec,
      durationSec: this.durationSec,
      progressFraction:
        this.durationSec > 0
          ? clampValue(this.remainingSec / this.durationSec, 0, 1)
          : 0,
      abilityCooldownRemainingSec: enemy ? enemy.abilityCooldownRemainingSec : 0,
      abilityActiveRemainingSec: enemy ? enemy.abilityActiveRemainingSec : 0,
      vesselHp: enemy ? enemy.hp : 0,
      vesselMaxHp: enemy ? enemy.maxHp : 0,
      vesselX: enemy ? enemy.x : 0,
      vesselY: enemy ? enemy.y : 0,
      hatMountX: mount.x,
      hatMountY: mount.y,
      handoffActive: this.handoffActive,
      handoffProgress,
      lastEndReason: this.lastEndReason,
      phaseCloaked: Boolean(enemy?.isPhaseCloaked()),
      obstacleVersion: this.abilityWorld
        ? this.abilityWorld.getObstacleVersion()
        : 0,
    };
  }

  public getQaSnapshot(): QaPossessionSnapshot {
    const enemy = this.activeEnemy;
    const enemyList = Array.from(this.enemies.values()).map((entry) => ({
      id: entry.id,
      archetype: entry.archetype,
      x: entry.x,
      y: entry.y,
      hp: entry.hp,
      maxHp: entry.maxHp,
      possessable: entry.possessable,
      possessed: entry.possessed,
      defeated: entry.defeated,
      possessionImmunitySec: entry.possessionImmunitySec,
      abilityCooldownRemainingSec: entry.abilityCooldownRemainingSec,
      abilityActiveRemainingSec: entry.abilityActiveRemainingSec,
    }));

    return {
      active: enemy !== null,
      enemyId: enemy ? enemy.id : null,
      archetype: enemy ? enemy.archetype : null,
      abilityName: enemy ? enemy.spec.abilityName : null,
      remainingSec: this.remainingSec,
      durationSec: this.durationSec,
      vesselHp: enemy ? enemy.hp : 0,
      vesselMaxHp: enemy ? enemy.maxHp : 0,
      abilityCooldownRemainingSec: enemy ? enemy.abilityCooldownRemainingSec : 0,
      lastEndReason: this.lastEndReason,
      enemies: enemyList,
    };
  }

  private syncStunTimers(enemyIds: readonly string[]): void {
    if (!this.abilityWorld || enemyIds.length === 0) {
      return;
    }
    for (let i = 0; i < enemyIds.length; i += 1) {
      const enemyId = enemyIds[i];
      const target = this.enemies.get(enemyId);
      if (!target) {
        continue;
      }
      const stunSec = this.abilityWorld.getEnemyStunRemainingSec(enemyId);
      if (stunSec > 0) {
        target.applyStun(stunSec);
      }
    }
  }

  private buildEnemyColliders(allowPhaseCloakBypass: boolean): CollisionRect[] {
    if (!this.abilityWorld) {
      return this.extraColliders;
    }
    const dynamicObstacles =
      this.abilityWorld.getAllObstacleColliders(allowPhaseCloakBypass);
    if (!allowPhaseCloakBypass) {
      return this.extraColliders.length === 0
        ? dynamicObstacles
        : [...this.extraColliders, ...dynamicObstacles];
    }
    const activeGates = this.abilityWorld.getLaserGateColliders(false);
    if (activeGates.length === 0) {
      return this.extraColliders.length === 0
        ? dynamicObstacles
        : [...this.extraColliders, ...dynamicObstacles];
    }
    const gateIds = new Set<string>();
    for (let i = 0; i < activeGates.length; i += 1) {
      const id = activeGates[i].id;
      if (id) {
        gateIds.add(id);
      }
    }
    const filteredStatic =
      gateIds.size === 0
        ? this.extraColliders
        : this.extraColliders.filter((rect) => !rect.id || !gateIds.has(rect.id));
    return filteredStatic.length === 0
      ? dynamicObstacles
      : [...filteredStatic, ...dynamicObstacles];
  }
}

export function createPossessionFramework(
  options?: PossessionFrameworkOptions,
): PossessionFramework {
  return new PossessionFramework(options);
}
