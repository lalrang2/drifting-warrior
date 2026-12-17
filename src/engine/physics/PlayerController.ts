import type { PlayerMovementState } from '../../data/schemas';
import { VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from '../../ui/theme';
import { createBoundsFromSize } from '../core/Camera';
import type { CameraBounds } from '../core/Camera';
import { engineEventBus } from '../core/EventBus';
import type { EventBus } from '../core/EventBus';
import { FIXED_TIMESTEP_SEC, MAX_FRAME_DELTA_SEC } from '../core/GameLoop';
import type { InputManager } from '../core/InputManager';
import { VECTOR_ZERO_EPSILON } from '../core/InputVector';
import type { QaPlayerSnapshot } from '../core/QaBridge';
import {
  HERO_DEFAULT_MAX_STAMINA,
  HERO_HITBOX_HALF_HEIGHT,
  HERO_HITBOX_HALF_WIDTH,
  HERO_LOW_STAMINA_THRESHOLD,
  HERO_STAMINA_UNLOCK_THRESHOLD,
  HeroEntity,
  clampStaminaValue,
  createDefaultLowCrownHero,
} from '../entities/HeroEntity';
import {
  COLLISION_SEAM_EPSILON,
  CollisionSolver,
  createCollisionSolver,
} from './CollisionSolver';
import type {
  CollisionRect,
  CollisionResult,
  TileCollisionProvider,
} from './CollisionSolver';
import { GroundJumpTracker, createGroundJumpTracker } from './GroundJumpLogic';
import type { GroundJumpSnapshot } from './GroundJumpLogic';

export const FLIGHT_THRUST_ACCEL = 520;
export const FLIGHT_BOOST_ACCEL = 860;
export const FLIGHT_MAX_AIR_SPEED = 165;
export const FLIGHT_MAX_BOOST_SPEED = 245;
export const FLIGHT_AIR_DRAG = 2.4;
export const FLIGHT_GRAVITY = 55;
export const FLIGHT_UPWARD_GRAVITY_CUTOFF = -0.05;
export const FLIGHT_MICRO_DRIFT_EPSILON = 0.05;

export const GROUND_WALK_SPEED = 115;
export const GROUND_WALK_ACCEL = 950;
export const GROUND_STOP_DECEL = 1100;
export const GROUND_SLOPE_UPHILL_SCALE = 0.9;
export const GROUND_SLOPE_DOWNHILL_SCALE = 1.05;
export const GROUND_WALK_STATE_THRESHOLD = 2;

export const STAMINA_FALL_GRAVITY = 720;
export const STAMINA_FALL_TERMINAL_VEL = 340;
export const STAMINA_FALL_AIR_STEER_ACCEL = 280;
export const STAMINA_FALL_MAX_STEER_SPEED = FLIGHT_MAX_AIR_SPEED;
export const STAMINA_STALL_UPWARD_DAMP = 0.2;
export const STAMINA_SPUTTER_LOCK_EPSILON = 0.5;

export const STAMINA_MIN = 0;
export const STAMINA_DEFAULT_MAX = HERO_DEFAULT_MAX_STAMINA;
export const STAMINA_EXPANDED_MAX = 140;
export const STAMINA_DRAIN_HOVER = 14;
export const STAMINA_DRAIN_THRUST = 20;
export const STAMINA_DRAIN_BOOST = 38;
export const STAMINA_REGEN_GROUND = 55;
export const STAMINA_REGEN_GROUND_EXPANDED = 70;
export const STAMINA_REGEN_GLIDE = 8;
export const STAMINA_LOW_WARNING_THRESHOLD = HERO_LOW_STAMINA_THRESHOLD;
export const STAMINA_UNLOCK_THRESHOLD = HERO_STAMINA_UNLOCK_THRESHOLD;
export const STAMINA_LIGHT_THRUST_THRESHOLD = 0.65;

export interface PlayerFlightInput {
  thrustX: number;
  thrustY: number;
  boostHeld: boolean;
  hoverHeld?: boolean;
  steerX?: number;
  jumpHeld?: boolean;
  downHeld?: boolean;
  jumpBuffered?: boolean;
  consumeJumpBuffer?: () => void;
}

export interface StaminaRateContext {
  grounded: boolean;
  isStaminaLocked: boolean;
  isThrusting: boolean;
  isBoosting: boolean;
  isHovering: boolean;
  state: PlayerMovementState;
  hasStaminaExpansionArt?: boolean;
}

export interface PlayerClampedEdge {
  left: boolean;
  right: boolean;
  top: boolean;
  bottom: boolean;
}

export interface PlayerControllerStepResult {
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  stamina: number;
  maxStamina: number;
  staminaDelta: number;
  staminaRatePerSec: number;
  isStaminaLow: boolean;
  isStaminaLocked: boolean;
  isStaminaFall: boolean;
  grounded: boolean;
  landed: boolean;
  hitFloor: boolean;
  hitCeiling: boolean;
  hitWallLeft: boolean;
  hitWallRight: boolean;
  cornerNudgedX: number;
  cornerNudgedY: number;
  state: PlayerMovementState;
  previousState: PlayerMovementState;
  isThrusting: boolean;
  isBoosting: boolean;
  clampedEdge: PlayerClampedEdge;
  didJump: boolean;
  didCoyoteJump: boolean;
  didBufferedJump: boolean;
  didDropThrough: boolean;
  didEarlyReleaseCut: boolean;
  isJumping: boolean;
}

export interface PlayerControllerOptions {
  hero?: HeroEntity;
  worldBounds?: CameraBounds;
  eventBus?: EventBus | null;
  collisionSolver?: CollisionSolver;
  groundJumpTracker?: GroundJumpTracker;
  tileCollisionProvider?: TileCollisionProvider | null;
  extraColliders?: readonly CollisionRect[];
}

function sanitizeFinite(value: number | undefined, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clampUnitAxis(value: number): number {
  if (!Number.isFinite(value) || Math.abs(value) <= VECTOR_ZERO_EPSILON) {
    return 0;
  }
  return value < -1 ? -1 : value > 1 ? 1 : value;
}

function normalizeBounds(bounds: CameraBounds): CameraBounds {
  const minX = sanitizeFinite(bounds.minX, 0);
  const minY = sanitizeFinite(bounds.minY, 0);
  const maxX = Math.max(minX + 1, sanitizeFinite(bounds.maxX, minX + VIRTUAL_WIDTH));
  const maxY = Math.max(minY + 1, sanitizeFinite(bounds.maxY, minY + VIRTUAL_HEIGHT));
  return { minX, minY, maxX, maxY };
}

function isInputManagerInstance(
  source: InputManager | PlayerFlightInput,
): source is InputManager {
  return typeof (source as InputManager).getThrustVector === 'function';
}

export function computeStaminaRatePerSec(ctx: StaminaRateContext): number {
  if (ctx.state === 'ScriptedCutscene' || ctx.state === 'Possessing') {
    return 0;
  }
  if (ctx.isBoosting) {
    return -STAMINA_DRAIN_BOOST;
  }
  if (ctx.isHovering) {
    return -STAMINA_DRAIN_HOVER;
  }
  if (ctx.isThrusting) {
    return -STAMINA_DRAIN_THRUST;
  }
  if (ctx.grounded) {
    return ctx.hasStaminaExpansionArt
      ? STAMINA_REGEN_GROUND_EXPANDED
      : STAMINA_REGEN_GROUND;
  }
  if (!ctx.isStaminaLocked) {
    return STAMINA_REGEN_GLIDE;
  }
  return 0;
}

export function readFlightInputFromManager(input: InputManager): PlayerFlightInput {
  const thrust = input.getThrustVector();
  const digital = typeof input.getMoveAxes === 'function' ? input.getMoveAxes() : null;
  const steerX =
    digital && digital.x !== 0
      ? digital.x
      : thrust.active
        ? thrust.x
        : 0;
  const downHeld = digital
    ? digital.y > 0
    : input.isActionHeld('moveDown') || (thrust.active && thrust.y > 0.5);
  const jumpHeld = input.isActionHeld('jumpBoost');
  const jumpBuffered =
    typeof input.isActionBuffered === 'function'
      ? input.isActionBuffered('jumpBoost')
      : false;
  const consumeJumpBuffer =
    typeof input.consumeBufferedAction === 'function'
      ? () => {
          input.consumeBufferedAction('jumpBoost');
        }
      : undefined;

  return {
    thrustX: thrust.active ? thrust.x : 0,
    thrustY: thrust.active ? thrust.y : 0,
    boostHeld: jumpHeld,
    steerX,
    jumpHeld,
    downHeld,
    jumpBuffered,
    consumeJumpBuffer,
  };
}

export class PlayerController {
  private hero: HeroEntity;
  private worldBounds: CameraBounds;
  private readonly eventBus: EventBus | null;
  private readonly collisionSolver: CollisionSolver;
  private readonly groundJumpTracker: GroundJumpTracker;
  private tileCollisionProvider: TileCollisionProvider | null;
  private extraColliders: CollisionRect[];
  private readonly mergedColliders: CollisionRect[] = [];
  private lastStepResult: PlayerControllerStepResult | null = null;
  private lastCollisionResult: CollisionResult | null = null;

  constructor(options: PlayerControllerOptions = {}) {
    this.hero = options.hero ?? createDefaultLowCrownHero();
    this.worldBounds = normalizeBounds(
      options.worldBounds ?? createBoundsFromSize(VIRTUAL_WIDTH, VIRTUAL_HEIGHT),
    );
    this.eventBus =
      options.eventBus === undefined ? engineEventBus : options.eventBus;
    this.collisionSolver = options.collisionSolver ?? createCollisionSolver();
    this.groundJumpTracker =
      options.groundJumpTracker ?? createGroundJumpTracker();
    this.tileCollisionProvider = options.tileCollisionProvider ?? null;
    this.extraColliders = options.extraColliders ? [...options.extraColliders] : [];
    this.clampHeroToWorldBounds();
  }

  public getHero(): HeroEntity {
    return this.hero;
  }

  public setHero(hero: HeroEntity): void {
    this.hero = hero;
    this.groundJumpTracker.reset();
    this.lastCollisionResult = null;
    this.clampHeroToWorldBounds();
  }

  public getWorldBounds(): CameraBounds {
    return { ...this.worldBounds };
  }

  public setWorldBounds(bounds: CameraBounds): void {
    this.worldBounds = normalizeBounds(bounds);
    this.clampHeroToWorldBounds();
  }

  public getCollisionSolver(): CollisionSolver {
    return this.collisionSolver;
  }

  public getGroundJumpTracker(): GroundJumpTracker {
    return this.groundJumpTracker;
  }

  public getGroundJumpSnapshot(): GroundJumpSnapshot {
    return this.groundJumpTracker.getSnapshot();
  }

  public setTileCollisionProvider(provider: TileCollisionProvider | null): void {
    this.tileCollisionProvider = provider;
  }

  public getTileCollisionProvider(): TileCollisionProvider | null {
    return this.tileCollisionProvider;
  }

  public setExtraColliders(colliders: readonly CollisionRect[]): void {
    this.extraColliders = [...colliders];
  }

  public getExtraColliders(): readonly CollisionRect[] {
    return this.extraColliders;
  }

  public getLastCollisionResult(): CollisionResult | null {
    return this.lastCollisionResult ? { ...this.lastCollisionResult } : null;
  }

  public getLastStepResult(): PlayerControllerStepResult | null {
    return this.lastStepResult
      ? {
          ...this.lastStepResult,
          clampedEdge: { ...this.lastStepResult.clampedEdge },
        }
      : null;
  }

  public setStaminaForTest(value: number): number {
    const previousLocked = this.hero.isStaminaLocked;
    const previousLow = this.hero.stamina < STAMINA_LOW_WARNING_THRESHOLD;
    const previousState = this.hero.state;

    const clamped = this.hero.setStamina(value, true);
    if (
      previousState !== 'ScriptedCutscene' &&
      previousState !== 'Possessing'
    ) {
      if (this.hero.isStaminaLocked && !this.hero.grounded) {
        this.hero.setMovementState('StaminaFall');
        this.hero.setThrustDirection(0, 0);
        if (!previousLocked && this.hero.vy < 0) {
          this.hero.vy *= STAMINA_STALL_UPWARD_DAMP;
        }
      } else if (!this.hero.isStaminaLocked && this.hero.state === 'StaminaFall') {
        this.hero.setMovementState(
          this.hero.grounded
            ? Math.abs(this.hero.vx) > GROUND_WALK_STATE_THRESHOLD
              ? 'GroundWalk'
              : 'GroundIdle'
            : 'AirborneDrift',
        );
      }
    }

    if (this.hero.state !== previousState) {
      this.eventBus?.emit('player:stateChanged', {
        state: this.hero.state,
        previousState,
      });
    }

    const isLowNow = clamped < STAMINA_LOW_WARNING_THRESHOLD;
    if (
      (!previousLow && isLowNow) ||
      (!previousLocked && this.hero.isStaminaLocked)
    ) {
      this.eventBus?.emit('player:staminaLow', {
        stamina: clamped,
        maxStamina: this.hero.maxStamina,
        locked: this.hero.isStaminaLocked,
      });
      this.eventBus?.emit('audio:sfxRequested', {
        sfxId: 'thruster_sputter',
        volume: this.hero.isStaminaLocked ? 0.65 : 0.4,
      });
    }

    return clamped;
  }

  public update(
    input: InputManager | PlayerFlightInput,
    dt: number = FIXED_TIMESTEP_SEC,
  ): PlayerControllerStepResult {
    const flightInput = isInputManagerInstance(input)
      ? readFlightInputFromManager(input)
      : input;
    return this.step(flightInput, dt);
  }

  public step(
    input: PlayerFlightInput,
    dt: number = FIXED_TIMESTEP_SEC,
  ): PlayerControllerStepResult {
    const safeDt =
      typeof dt === 'number' && Number.isFinite(dt) && dt > 0
        ? Math.min(dt, MAX_FRAME_DELTA_SEC)
        : 0;

    let x = sanitizeFinite(this.hero.x, 0);
    let y = sanitizeFinite(this.hero.y, 0);
    let vx = sanitizeFinite(this.hero.vx, 0);
    let vy = sanitizeFinite(this.hero.vy, 0);
    const previousState = this.hero.state;
    const wasGrounded = this.hero.grounded;

    if (safeDt > 0) {
      this.hero.advanceDropThroughTimer(safeDt);
    }

    if (this.hero.stamina <= STAMINA_MIN) {
      this.hero.stamina = STAMINA_MIN;
      this.hero.isStaminaLocked = true;
    }

    const previousStamina = clampStaminaValue(
      this.hero.stamina,
      this.hero.maxStamina,
    );
    const previousLow = previousStamina < STAMINA_LOW_WARNING_THRESHOLD;
    const previousLocked = this.hero.isStaminaLocked;

    const rawX = sanitizeFinite(input.thrustX, 0);
    const rawY = sanitizeFinite(input.thrustY, 0);
    const rawMag = Math.hypot(rawX, rawY);

    let dirX = 0;
    let dirY = 0;
    let thrustMagnitude = 0;
    let hasDirectionalInput = false;
    if (Number.isFinite(rawMag) && rawMag > VECTOR_ZERO_EPSILON) {
      if (rawMag > 1) {
        dirX = rawX / rawMag;
        dirY = rawY / rawMag;
        thrustMagnitude = 1;
      } else {
        dirX = rawX;
        dirY = rawY;
        thrustMagnitude = rawMag;
      }
      hasDirectionalInput = true;
    }

    const steerX = clampUnitAxis(
      input.steerX !== undefined ? sanitizeFinite(input.steerX, 0) : dirX,
    );
    const jumpHeld = Boolean(input.jumpHeld ?? input.boostHeld);
    const downHeld = Boolean(input.downHeld ?? dirY > 0.5);

    const canControlFlight =
      !previousLocked &&
      previousStamina > STAMINA_MIN &&
      previousState !== 'ScriptedCutscene' &&
      previousState !== 'Possessing';
    const takingOffFromGround =
      wasGrounded && canControlFlight && dirY < FLIGHT_UPWARD_GRAVITY_CUTOFF;

    const staticColliders = this.getCombinedStaticColliders();
    const currentGroundPad = wasGrounded
      ? this.resolveCurrentGroundPad(staticColliders)
      : null;

    const jumpPre = this.groundJumpTracker.preStep({
      dt: safeDt,
      wasGrounded,
      groundPad: currentGroundPad,
      jumpHeld,
      downHeld,
      externalJumpBuffered: Boolean(input.jumpBuffered),
      consumeExternalJumpBuffer: input.consumeJumpBuffer,
      vx,
      vy,
      steerX,
      walkMaxSpeed: GROUND_WALK_SPEED,
      takingOffWithThruster: takingOffFromGround,
      canEngageFlight: canControlFlight,
      thrustDirY: dirY,
    });

    if (jumpPre.didDropThrough) {
      this.hero.triggerDropThrough(jumpPre.dropThroughPadId);
    }

    const airborneFlightActive =
      (!wasGrounded || takingOffFromGround) &&
      !jumpPre.useJumpPhysics &&
      !jumpPre.didDropThrough;

    const isBoosting =
      airborneFlightActive && canControlFlight && Boolean(input.boostHeld);
    const isHovering =
      airborneFlightActive &&
      canControlFlight &&
      !isBoosting &&
      (Boolean(input.hoverHeld) ||
        (hasDirectionalInput && thrustMagnitude < STAMINA_LIGHT_THRUST_THRESHOLD));
    const isThrusting =
      airborneFlightActive &&
      canControlFlight &&
      (hasDirectionalInput || isBoosting || isHovering);

    const inStaminaFall =
      previousLocked &&
      !wasGrounded &&
      !jumpPre.useJumpPhysics &&
      previousState !== 'ScriptedCutscene' &&
      previousState !== 'Possessing';

    if (isBoosting && !hasDirectionalInput) {
      dirX = 0;
      dirY = -1;
    }

    const hasStaminaExpansionArt = this.hero.unlockedArts.includes(1);
    const staminaRatePerSec = computeStaminaRatePerSec({
      grounded:
        wasGrounded &&
        !takingOffFromGround &&
        !jumpPre.didJump &&
        !jumpPre.didDropThrough,
      isStaminaLocked: previousLocked,
      isThrusting,
      isBoosting,
      isHovering,
      state: previousState,
      hasStaminaExpansionArt,
    });

    let nextStamina = previousStamina;
    let nextLocked = previousLocked;

    if (jumpPre.useJumpPhysics) {
      vx = jumpPre.vx;
      vy = jumpPre.vy;
    }

    if (safeDt > 0) {
      if (jumpPre.useJumpPhysics) {
        // Jump velocity and gravity are already integrated by GroundJumpTracker.preStep.
      } else if (jumpPre.didDropThrough) {
        vx = this.stepGroundHorizontalVelocity(vx, steerX, safeDt);
        vy = Math.min(STAMINA_FALL_TERMINAL_VEL, vy + STAMINA_FALL_GRAVITY * safeDt);
      } else if (isThrusting) {
        if (isHovering && !hasDirectionalInput) {
          const hoverDamp = Math.max(0, 1 - FLIGHT_AIR_DRAG * 1.5 * safeDt);
          vx *= hoverDamp;
          vy *= hoverDamp;
          if (Math.abs(vx) < FLIGHT_MICRO_DRIFT_EPSILON) {
            vx = 0;
          }
          if (Math.abs(vy) < FLIGHT_MICRO_DRIFT_EPSILON) {
            vy = 0;
          }
        } else {
          const accel = isBoosting ? FLIGHT_BOOST_ACCEL : FLIGHT_THRUST_ACCEL;
          const maxSpeed = isBoosting
            ? FLIGHT_MAX_BOOST_SPEED
            : FLIGHT_MAX_AIR_SPEED;
          const speedBefore = Math.hypot(vx, vy);

          vx += dirX * accel * safeDt;
          vy += dirY * accel * safeDt;

          if (dirY >= FLIGHT_UPWARD_GRAVITY_CUTOFF) {
            vy += FLIGHT_GRAVITY * safeDt;
          }

          const speedAfter = Math.hypot(vx, vy);
          if (speedAfter > maxSpeed && speedAfter > VECTOR_ZERO_EPSILON) {
            if (speedBefore <= maxSpeed) {
              const scale = maxSpeed / speedAfter;
              vx *= scale;
              vy *= scale;
            } else {
              const damp = Math.max(0, 1 - FLIGHT_AIR_DRAG * safeDt);
              const targetSpeed = Math.max(maxSpeed, speedBefore * damp);
              const scale = targetSpeed / speedAfter;
              vx *= scale;
              vy *= scale;
            }
          }
        }
      } else if (wasGrounded && !takingOffFromGround) {
        vx = this.stepGroundHorizontalVelocity(vx, steerX, safeDt);
        vy = 0;
      } else if (inStaminaFall) {
        if (steerX !== 0) {
          const vxBefore = vx;
          vx += steerX * STAMINA_FALL_AIR_STEER_ACCEL * safeDt;
          if (Math.abs(vx) > STAMINA_FALL_MAX_STEER_SPEED) {
            if (Math.abs(vxBefore) <= STAMINA_FALL_MAX_STEER_SPEED) {
              vx = Math.sign(vx) * STAMINA_FALL_MAX_STEER_SPEED;
            } else if (Math.sign(vx) === Math.sign(steerX)) {
              const damp = Math.max(0, 1 - FLIGHT_AIR_DRAG * safeDt);
              vx =
                Math.sign(vx) *
                Math.max(STAMINA_FALL_MAX_STEER_SPEED, Math.abs(vx) * damp);
            }
          }
        } else {
          const damp = Math.max(0, 1 - FLIGHT_AIR_DRAG * safeDt);
          vx *= damp;
          if (Math.abs(vx) < FLIGHT_MICRO_DRIFT_EPSILON) {
            vx = 0;
          }
        }
        if (vy < 0) {
          const upDamp = Math.max(0, 1 - FLIGHT_AIR_DRAG * safeDt);
          vy *= upDamp;
        }
        vy += STAMINA_FALL_GRAVITY * safeDt;
        if (vy > STAMINA_FALL_TERMINAL_VEL) {
          vy = STAMINA_FALL_TERMINAL_VEL;
        }
      } else {
        const damp = Math.max(0, 1 - FLIGHT_AIR_DRAG * safeDt);
        vx *= damp;
        vy *= damp;
        if (Math.abs(vx) < FLIGHT_MICRO_DRIFT_EPSILON) {
          vx = 0;
        }
        if (Math.abs(vy) < FLIGHT_MICRO_DRIFT_EPSILON) {
          vy = 0;
        }
        vy += FLIGHT_GRAVITY * safeDt;
      }

      nextStamina = clampStaminaValue(
        previousStamina + staminaRatePerSec * safeDt,
        this.hero.maxStamina,
      );
      if (
        nextStamina <= STAMINA_MIN ||
        (isThrusting && nextStamina <= STAMINA_SPUTTER_LOCK_EPSILON)
      ) {
        nextStamina = STAMINA_MIN;
        nextLocked = true;
      } else if (nextLocked && nextStamina >= STAMINA_UNLOCK_THRESHOLD) {
        nextLocked = false;
      }

      if (!previousLocked && nextLocked && !wasGrounded && vy < 0) {
        vy *= STAMINA_STALL_UPWARD_DAMP;
      }
    }

    const collision = this.collisionSolver.resolveMovement({
      x,
      y,
      vx,
      vy,
      dt: safeDt,
      halfWidth: HERO_HITBOX_HALF_WIDTH,
      halfHeight: HERO_HITBOX_HALF_HEIGHT,
      wasGrounded,
      groundedPlatformId: this.hero.getGroundedPlatformId(),
      skipGroundSnap: takingOffFromGround || jumpPre.suppressGroundSnap || vy < 0,
      dropThroughActive: this.hero.getDropThroughTimerSec() > 0,
      dropThroughPlatformId: this.hero.getDropThroughPlatformId(),
      staticColliders,
      tileProvider: this.tileCollisionProvider,
      worldBounds: this.worldBounds,
    });
    this.lastCollisionResult = collision;

    const jumpPost = this.groundJumpTracker.postStep({
      wasGrounded,
      groundedNow: collision.grounded,
      groundPad: collision.groundPad,
      hitCeiling: collision.hitCeiling,
      didJumpBeforeCollision: jumpPre.didJump,
      didDropThroughBeforeCollision: jumpPre.didDropThrough,
      tookOffWithThruster: takingOffFromGround,
      jumpHeld,
      downHeld,
      externalJumpBuffered: Boolean(input.jumpBuffered),
      consumeExternalJumpBuffer: input.consumeJumpBuffer,
    });

    x = collision.x;
    y = collision.y;
    vx = collision.vx;
    vy = collision.vy;
    let groundedNow = collision.grounded;

    if (jumpPost.didDropThroughOnLanding) {
      this.hero.triggerDropThrough(jumpPost.dropThroughPadId);
      groundedNow = false;
    }
    if (jumpPost.vyOverride !== null) {
      vy = jumpPost.vyOverride;
    }
    if (jumpPost.groundedOverride !== null) {
      groundedNow = jumpPost.groundedOverride;
    }

    const clamped = this.applyBoundsClamp(x, y, vx, vy);
    x = clamped.x;
    y = clamped.y;
    vx = clamped.vx;
    vy = clamped.vy;

    const facingInput =
      inStaminaFall || jumpPost.jumpArcActive || (wasGrounded && !takingOffFromGround)
        ? steerX
        : dirX;
    if (facingInput > 0.05) {
      this.hero.setFacing(1);
    } else if (facingInput < -0.05) {
      this.hero.setFacing(-1);
    }

    let nextState: PlayerMovementState = previousState;
    if (previousState !== 'ScriptedCutscene' && previousState !== 'Possessing') {
      if (groundedNow) {
        nextState =
          Math.abs(vx) > GROUND_WALK_STATE_THRESHOLD ? 'GroundWalk' : 'GroundIdle';
      } else if (jumpPost.jumpArcActive) {
        nextState = 'GroundJump';
      } else if (nextLocked) {
        nextState = 'StaminaFall';
      } else if (isBoosting) {
        nextState = 'AirborneBoost';
      } else if (isThrusting) {
        nextState = 'AirborneThrust';
      } else {
        nextState = 'AirborneDrift';
      }
    }

    const didJump = jumpPre.didJump || jumpPost.didBufferedJumpOnLanding;
    const didDropThrough =
      jumpPre.didDropThrough || jumpPost.didDropThroughOnLanding;
    const landedCleanly =
      collision.landed && !jumpPost.didBufferedJumpOnLanding && !didDropThrough;

    if (didJump) {
      this.hero.triggerJumpStretch();
      this.eventBus?.emit('audio:sfxRequested', {
        sfxId: 'jump',
        volume: 0.5,
      });
    } else if (landedCleanly) {
      this.hero.triggerLandingSquash();
      this.eventBus?.emit('audio:sfxRequested', {
        sfxId: 'land',
        volume: 0.4,
      });
    }

    const activeThrustVisual = isThrusting && !nextLocked && !groundedNow;
    this.hero.setPosition(x, y);
    this.hero.setVelocity(vx, vy);
    this.hero.setGrounded(groundedNow);
    this.hero.setGroundedPlatformId(
      groundedNow ? (collision.groundPad?.id ?? null) : null,
    );
    this.hero.setThrustDirection(
      activeThrustVisual ? dirX : 0,
      activeThrustVisual ? dirY : 0,
    );
    this.hero.stamina = nextStamina;
    this.hero.isStaminaLocked = nextLocked;
    this.hero.setMovementState(nextState);

    if (nextState !== previousState) {
      this.eventBus?.emit('player:stateChanged', {
        state: nextState,
        previousState,
      });
    }

    const isStaminaLow = nextStamina < STAMINA_LOW_WARNING_THRESHOLD;
    if ((!previousLow && isStaminaLow) || (!previousLocked && nextLocked)) {
      this.eventBus?.emit('player:staminaLow', {
        stamina: nextStamina,
        maxStamina: this.hero.maxStamina,
        locked: nextLocked,
      });
      this.eventBus?.emit('audio:sfxRequested', {
        sfxId: 'thruster_sputter',
        volume: nextLocked ? 0.65 : 0.4,
      });
    } else if (previousLocked && !nextLocked) {
      this.eventBus?.emit('audio:sfxRequested', {
        sfxId: 'thruster_unlock',
        volume: 0.45,
      });
    }

    const result: PlayerControllerStepResult = {
      x,
      y,
      vx,
      vy,
      speed: Math.hypot(vx, vy),
      stamina: nextStamina,
      maxStamina: this.hero.maxStamina,
      staminaDelta: nextStamina - previousStamina,
      staminaRatePerSec,
      isStaminaLow,
      isStaminaLocked: nextLocked,
      isStaminaFall: nextState === 'StaminaFall',
      grounded: groundedNow,
      landed: collision.landed,
      hitFloor: collision.hitFloor,
      hitCeiling: collision.hitCeiling,
      hitWallLeft: collision.hitWallLeft,
      hitWallRight: collision.hitWallRight,
      cornerNudgedX: collision.cornerNudgedX,
      cornerNudgedY: collision.cornerNudgedY,
      state: nextState,
      previousState,
      isThrusting: activeThrustVisual,
      isBoosting: isBoosting && !nextLocked && !groundedNow,
      clampedEdge: clamped.edge,
      didJump,
      didCoyoteJump: jumpPre.didCoyoteJump,
      didBufferedJump: jumpPost.didBufferedJumpOnLanding,
      didDropThrough,
      didEarlyReleaseCut: jumpPre.didEarlyReleaseCut,
      isJumping: jumpPost.jumpArcActive,
    };
    this.lastStepResult = result;
    return {
      ...result,
      clampedEdge: { ...result.clampedEdge },
    };
  }

  public getSnapshot(): QaPlayerSnapshot {
    return this.hero.getQaSnapshot();
  }

  private resolveCurrentGroundPad(
    staticColliders: readonly CollisionRect[],
  ): CollisionRect | null {
    if (!this.hero.grounded) {
      return null;
    }
    const platformId = this.hero.getGroundedPlatformId();
    if (
      this.lastCollisionResult?.grounded &&
      this.lastCollisionResult.groundPad &&
      (platformId === null ||
        this.lastCollisionResult.groundPad.id === platformId)
    ) {
      return this.lastCollisionResult.groundPad;
    }
    if (platformId) {
      for (let i = 0; i < staticColliders.length; i += 1) {
        if (staticColliders[i].id === platformId) {
          return staticColliders[i];
        }
      }
    }
    const bounds = this.hero.getHitboxBounds();
    let bestPad: CollisionRect | null = null;
    let bestGap = Number.POSITIVE_INFINITY;
    for (let i = 0; i < staticColliders.length; i += 1) {
      const rect = staticColliders[i];
      if (
        bounds.right <= rect.x + COLLISION_SEAM_EPSILON ||
        bounds.left >= rect.x + rect.width - COLLISION_SEAM_EPSILON
      ) {
        continue;
      }
      const gap = Math.abs(rect.y - bounds.bottom);
      if (gap <= 2 && gap < bestGap) {
        bestGap = gap;
        bestPad = rect;
      }
    }
    return bestPad;
  }

  private stepGroundHorizontalVelocity(
    vx: number,
    steerX: number,
    dt: number,
  ): number {
    if (steerX === 0) {
      const decelStep = GROUND_STOP_DECEL * dt;
      if (Math.abs(vx) <= decelStep) {
        return 0;
      }
      return vx - Math.sign(vx) * decelStep;
    }

    let maxWalkSpeed = GROUND_WALK_SPEED;
    if (
      this.lastCollisionResult?.onSlope &&
      this.lastCollisionResult.slopeDir !== 0
    ) {
      const moveDir = Math.sign(steerX);
      if (moveDir === this.lastCollisionResult.slopeDir) {
        maxWalkSpeed *= GROUND_SLOPE_UPHILL_SCALE;
      } else if (moveDir === -this.lastCollisionResult.slopeDir) {
        maxWalkSpeed *= GROUND_SLOPE_DOWNHILL_SCALE;
      }
    }

    const targetVx = steerX * maxWalkSpeed;
    if (vx === 0 || Math.sign(vx) === Math.sign(targetVx)) {
      if (Math.abs(vx) < Math.abs(targetVx)) {
        const next = vx + Math.sign(targetVx) * GROUND_WALK_ACCEL * dt;
        return Math.abs(next) >= Math.abs(targetVx) ? targetVx : next;
      }
      const decelStep = GROUND_STOP_DECEL * dt;
      if (Math.abs(vx) - decelStep <= Math.abs(targetVx)) {
        return targetVx;
      }
      return vx - Math.sign(vx) * decelStep;
    }

    const reverseStep = (GROUND_WALK_ACCEL + GROUND_STOP_DECEL) * dt;
    const delta = targetVx - vx;
    if (Math.abs(delta) <= reverseStep) {
      return targetVx;
    }
    return vx + Math.sign(delta) * reverseStep;
  }

  private getCombinedStaticColliders(): readonly CollisionRect[] {
    this.mergedColliders.length = 0;
    const heroPads = this.hero.getSolidPads();
    for (let i = 0; i < heroPads.length; i += 1) {
      this.mergedColliders.push(heroPads[i]);
    }
    for (let i = 0; i < this.extraColliders.length; i += 1) {
      this.mergedColliders.push(this.extraColliders[i]);
    }
    return this.mergedColliders;
  }

  private applyBoundsClamp(
    x: number,
    y: number,
    vx: number,
    vy: number,
  ): { x: number; y: number; vx: number; vy: number; edge: PlayerClampedEdge } {
    const minX = this.worldBounds.minX + HERO_HITBOX_HALF_WIDTH;
    const maxX = this.worldBounds.maxX - HERO_HITBOX_HALF_WIDTH;
    const minY = this.worldBounds.minY + HERO_HITBOX_HALF_HEIGHT;
    const maxY = this.worldBounds.maxY - HERO_HITBOX_HALF_HEIGHT;

    const edge: PlayerClampedEdge = {
      left: false,
      right: false,
      top: false,
      bottom: false,
    };

    let nextX = x;
    let nextY = y;
    let nextVx = vx;
    let nextVy = vy;

    if (minX > maxX) {
      nextX = (this.worldBounds.minX + this.worldBounds.maxX) * 0.5;
      nextVx = 0;
      edge.left = true;
      edge.right = true;
    } else if (nextX <= minX) {
      nextX = minX;
      if (nextVx < 0) {
        nextVx = 0;
      }
      edge.left = true;
    } else if (nextX >= maxX) {
      nextX = maxX;
      if (nextVx > 0) {
        nextVx = 0;
      }
      edge.right = true;
    }

    if (minY > maxY) {
      nextY = (this.worldBounds.minY + this.worldBounds.maxY) * 0.5;
      nextVy = 0;
      edge.top = true;
      edge.bottom = true;
    } else if (nextY <= minY) {
      nextY = minY;
      if (nextVy < 0) {
        nextVy = 0;
      }
      edge.top = true;
    } else if (nextY >= maxY) {
      nextY = maxY;
      if (nextVy > 0) {
        nextVy = 0;
      }
      edge.bottom = true;
    }

    return {
      x: nextX === 0 ? 0 : nextX,
      y: nextY === 0 ? 0 : nextY,
      vx: nextVx === 0 ? 0 : nextVx,
      vy: nextVy === 0 ? 0 : nextVy,
      edge,
    };
  }

  private clampHeroToWorldBounds(): void {
    const clamped = this.applyBoundsClamp(
      this.hero.x,
      this.hero.y,
      this.hero.vx,
      this.hero.vy,
    );
    this.hero.setPosition(clamped.x, clamped.y);
    this.hero.setVelocity(clamped.vx, clamped.vy);
  }
}

export function createPlayerController(
  options?: PlayerControllerOptions,
): PlayerController {
  return new PlayerController(options);
}
