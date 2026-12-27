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
  applyAirBrakeDamping,
  clampWallSlideDownwardSpeed,
  evaluateElasticWallBounce,
  probeAdjacentWallContact,
} from './AirBrakeWallLogic';
import type { WallContactSide } from './AirBrakeWallLogic';
import {
  COLLISION_SEAM_EPSILON,
  CollisionSolver,
  createCollisionSolver,
  getSlopeDirection,
  getSlopeSurfaceY,
  isSlopeRect,
  isValidCollisionRect,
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
  airBrakeHeld?: boolean;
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
  isAirBraking: boolean;
  isWallSliding: boolean;
  wallContactSide: WallContactSide;
  didWallBounce: boolean;
  wallBounceDirection: WallContactSide;
  wallBounceContactX: number;
  wallBounceContactY: number;
  hitStopFrames: number;
  hitStopActive: boolean;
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
  const airBrakeHeld = input.isActionHeld('airBrake');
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
    airBrakeHeld,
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
  private readonly wallProbeColliders: CollisionRect[] = [];
  private lastStepResult: PlayerControllerStepResult | null = null;
  private lastCollisionResult: CollisionResult | null = null;
  private hitStopFramesRemaining = 0;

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
    this.hitStopFramesRemaining = 0;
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

  public getHitStopFramesRemaining(): number {
    return this.hitStopFramesRemaining;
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

  public getSnapshot(): QaPlayerSnapshot {
    const maxStamina =
      Number.isFinite(this.hero.maxStamina) && this.hero.maxStamina > 0
        ? this.hero.maxStamina
        : STAMINA_DEFAULT_MAX;
    return {
      x: sanitizeFinite(this.hero.x, 0),
      y: sanitizeFinite(this.hero.y, 0),
      vx: sanitizeFinite(this.hero.vx, 0),
      vy: sanitizeFinite(this.hero.vy, 0),
      stamina: clampStaminaValue(this.hero.stamina, maxStamina),
      maxStamina,
      isStaminaLocked: Boolean(this.hero.isStaminaLocked),
      grounded: Boolean(this.hero.grounded),
      state: this.hero.state,
      hp: sanitizeFinite(this.hero.hp, 0),
      maxHp: sanitizeFinite(this.hero.maxHp, 100),
    };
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
        this.hero.setWallContactSide(0);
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

    if (this.hero.state === 'Possessing') {
      this.hitStopFramesRemaining = 0;
      this.lastCollisionResult = null;
      this.groundJumpTracker.reset();
      this.hero.setThrustDirection(0, 0);
      this.hero.setWallContactSide(0);
      const clampedEdge = this.clampHeroToWorldBounds();
      const pausedResult: PlayerControllerStepResult = {
        x: sanitizeFinite(this.hero.x, 0),
        y: sanitizeFinite(this.hero.y, 0),
        vx: sanitizeFinite(this.hero.vx, 0),
        vy: sanitizeFinite(this.hero.vy, 0),
        speed: Math.hypot(
          sanitizeFinite(this.hero.vx, 0),
          sanitizeFinite(this.hero.vy, 0),
        ),
        stamina: clampStaminaValue(this.hero.stamina, this.hero.maxStamina),
        maxStamina: this.hero.maxStamina,
        staminaDelta: 0,
        staminaRatePerSec: 0,
        isStaminaLow: this.hero.stamina < STAMINA_LOW_WARNING_THRESHOLD,
        isStaminaLocked: this.hero.isStaminaLocked,
        isStaminaFall: false,
        grounded: this.hero.grounded,
        landed: false,
        hitFloor: false,
        hitCeiling: false,
        hitWallLeft: false,
        hitWallRight: false,
        cornerNudgedX: 0,
        cornerNudgedY: 0,
        state: 'Possessing',
        previousState: 'Possessing',
        isThrusting: false,
        isBoosting: false,
        isAirBraking: false,
        isWallSliding: false,
        wallContactSide: 0,
        didWallBounce: false,
        wallBounceDirection: 0,
        wallBounceContactX: sanitizeFinite(this.hero.x, 0),
        wallBounceContactY: sanitizeFinite(this.hero.y, 0),
        hitStopFrames: 0,
        hitStopActive: false,
        clampedEdge,
        didJump: false,
        didCoyoteJump: false,
        didBufferedJump: false,
        didDropThrough: false,
        didEarlyReleaseCut: false,
        isJumping: false,
      };
      this.lastStepResult = pausedResult;
      return {
        ...pausedResult,
        clampedEdge: { ...pausedResult.clampedEdge },
      };
    }

    if (this.hitStopFramesRemaining > 0 && safeDt > 0) {
      this.hitStopFramesRemaining -= 1;
      this.clampHeroToWorldBounds();
      const frozenResult: PlayerControllerStepResult = {
        x: this.hero.x,
        y: this.hero.y,
        vx: this.hero.vx,
        vy: this.hero.vy,
        speed: Math.hypot(this.hero.vx, this.hero.vy),
        stamina: this.hero.stamina,
        maxStamina: this.hero.maxStamina,
        staminaDelta: 0,
        staminaRatePerSec: 0,
        isStaminaLow: this.hero.stamina < STAMINA_LOW_WARNING_THRESHOLD,
        isStaminaLocked: this.hero.isStaminaLocked,
        isStaminaFall: this.hero.state === 'StaminaFall',
        grounded: this.hero.grounded,
        landed: false,
        hitFloor: false,
        hitCeiling: false,
        hitWallLeft: false,
        hitWallRight: false,
        cornerNudgedX: 0,
        cornerNudgedY: 0,
        state: this.hero.state,
        previousState: this.hero.state,
        isThrusting: false,
        isBoosting: false,
        isAirBraking: this.hero.state === 'AirBrake',
        isWallSliding: this.hero.state === 'WallSlide',
        wallContactSide: this.hero.getWallContactSide(),
        didWallBounce: false,
        wallBounceDirection: 0,
        wallBounceContactX: this.hero.x,
        wallBounceContactY: this.hero.y,
        hitStopFrames: this.hitStopFramesRemaining,
        hitStopActive: true,
        clampedEdge: {
          left: false,
          right: false,
          top: false,
          bottom: false,
        },
        didJump: false,
        didCoyoteJump: false,
        didBufferedJump: false,
        didDropThrough: false,
        didEarlyReleaseCut: false,
        isJumping: this.hero.state === 'GroundJump',
      };
      this.lastStepResult = frozenResult;
      return {
        ...frozenResult,
        clampedEdge: { ...frozenResult.clampedEdge },
      };
    }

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
    const airBrakeHeld = Boolean(input.airBrakeHeld);

    const canControlFlight =
      !previousLocked &&
      previousStamina > STAMINA_MIN &&
      previousState !== 'ScriptedCutscene';
    const takingOffFromGround =
      wasGrounded && canControlFlight && dirY < FLIGHT_UPWARD_GRAVITY_CUTOFF;

    if (
      !wasGrounded &&
      canControlFlight &&
      airBrakeHeld &&
      this.groundJumpTracker.isJumpArcActive()
    ) {
      this.groundJumpTracker.cancelJumpArc();
    }

    const staticColliders = this.getCombinedStaticColliders();
    const currentGroundPad = wasGrounded
      ? this.resolveCurrentGroundPad(staticColliders)
      : null;
    const currentSlopeDir =
      currentGroundPad && isSlopeRect(currentGroundPad)
        ? getSlopeDirection(currentGroundPad)
        : 0;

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

    const isFullAirBrake =
      airborneFlightActive && canControlFlight && airBrakeHeld;

    const isBoosting =
      airborneFlightActive &&
      canControlFlight &&
      !isFullAirBrake &&
      Boolean(input.boostHeld);
    const isHovering =
      airborneFlightActive &&
      canControlFlight &&
      !isFullAirBrake &&
      !isBoosting &&
      (Boolean(input.hoverHeld) ||
        (hasDirectionalInput && thrustMagnitude < STAMINA_LIGHT_THRUST_THRESHOLD));
    const isThrusting =
      airborneFlightActive &&
      canControlFlight &&
      !isFullAirBrake &&
      (hasDirectionalInput || isBoosting || isHovering);

    const inStaminaFall =
      previousLocked &&
      !wasGrounded &&
      !jumpPre.useJumpPhysics &&
      previousState !== 'ScriptedCutscene';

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
        if (airBrakeHeld && !jumpPre.didJump) {
          const braked = applyAirBrakeDamping(vx, vy, safeDt, false);
          vx = braked.vx;
        }
      } else if (jumpPre.didDropThrough) {
        vx = this.stepGroundHorizontalVelocity(vx, steerX, safeDt, currentSlopeDir);
        vy = Math.min(STAMINA_FALL_TERMINAL_VEL, vy + STAMINA_FALL_GRAVITY * safeDt);
      } else if (isFullAirBrake) {
        const braked = applyAirBrakeDamping(vx, vy, safeDt, true);
        vx = braked.vx;
        vy = braked.vy;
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
        vx = this.stepGroundHorizontalVelocity(vx, steerX, safeDt, currentSlopeDir);
        vy = 0;
      } else if (inStaminaFall) {
        if (airBrakeHeld) {
          const braked = applyAirBrakeDamping(vx, vy, safeDt, false);
          vx = braked.vx;
        } else if (steerX !== 0) {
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
        vy = Math.min(
          STAMINA_FALL_TERMINAL_VEL,
          vy + STAMINA_FALL_GRAVITY * safeDt,
        );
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

      if (staminaRatePerSec < 0 && nextStamina <= STAMINA_SPUTTER_LOCK_EPSILON) {
        nextStamina = STAMINA_MIN;
        nextLocked = true;
        if (!previousLocked && vy < 0) {
          vy *= STAMINA_STALL_UPWARD_DAMP;
        }
      } else if (nextStamina <= STAMINA_MIN) {
        nextStamina = STAMINA_MIN;
        nextLocked = true;
      } else if (nextLocked && nextStamina >= STAMINA_UNLOCK_THRESHOLD) {
        nextLocked = false;
      }
    }

    const colRes = this.collisionSolver.resolveMovement({
      x,
      y,
      vx,
      vy,
      dt: safeDt,
      halfWidth: HERO_HITBOX_HALF_WIDTH,
      halfHeight: HERO_HITBOX_HALF_HEIGHT,
      wasGrounded,
      groundedPlatformId: this.hero.getGroundedPlatformId(),
      skipGroundSnap: jumpPre.suppressGroundSnap || takingOffFromGround,
      dropThroughActive: this.hero.getDropThroughTimerSec() > 0,
      dropThroughPlatformId: this.hero.getDropThroughPlatformId(),
      staticColliders,
      tileProvider: this.tileCollisionProvider,
      worldBounds: this.worldBounds,
    });
    this.lastCollisionResult = colRes;

    x = colRes.x;
    y = colRes.y;
    vx = colRes.vx;
    vy = colRes.vy;
    let grounded = colRes.grounded;

    const jumpPost = this.groundJumpTracker.postStep({
      wasGrounded,
      groundedNow: colRes.grounded,
      groundPad: colRes.groundPad,
      hitCeiling: colRes.hitCeiling,
      didJumpBeforeCollision: jumpPre.didJump,
      didDropThroughBeforeCollision: jumpPre.didDropThrough,
      tookOffWithThruster: takingOffFromGround,
      jumpHeld,
      downHeld,
      externalJumpBuffered: Boolean(input.jumpBuffered),
      consumeExternalJumpBuffer: input.consumeJumpBuffer,
    });

    if (jumpPost.didDropThroughOnLanding) {
      this.hero.triggerDropThrough(jumpPost.dropThroughPadId);
    }
    if (jumpPost.vyOverride !== null) {
      vy = jumpPost.vyOverride;
    }
    if (jumpPost.groundedOverride !== null) {
      grounded = jumpPost.groundedOverride;
    }

    const didJump = jumpPre.didJump;
    const didCoyoteJump = jumpPre.didCoyoteJump;
    const didBufferedJump = jumpPost.didBufferedJumpOnLanding;
    const didDropThrough =
      jumpPre.didDropThrough || jumpPost.didDropThroughOnLanding;
    const didEarlyReleaseCut = jumpPre.didEarlyReleaseCut;

    const wallBounce = evaluateElasticWallBounce({
      wasGrounded,
      groundedNow: grounded,
      hitWallLeft: colRes.hitWallLeft,
      hitWallRight: colRes.hitWallRight,
      preImpactVx: colRes.preImpactVx,
      preImpactVy: colRes.preImpactVy,
      heroX: x,
      heroY: y,
      halfWidth: HERO_HITBOX_HALF_WIDTH,
    });

    let didWallBounce = false;
    let wallBounceDirection: WallContactSide = 0;
    let wallBounceContactX = x;
    let wallBounceContactY = y;
    let hitStopFrames = 0;

    if (wallBounce.bounced && wallBounce.vx !== null) {
      vx = wallBounce.vx;
      didWallBounce = true;
      wallBounceDirection = wallBounce.bounceDirection;
      wallBounceContactX = wallBounce.contactX;
      wallBounceContactY = wallBounce.contactY;
      hitStopFrames = wallBounce.hitStopFrames;
      if (hitStopFrames > 0) {
        this.hitStopFramesRemaining = Math.max(
          this.hitStopFramesRemaining,
          hitStopFrames,
        );
      }
      this.groundJumpTracker.cancelJumpArc();
      this.hero.triggerWallBounceSquash();
    }

    let isWallSliding = false;
    let wallContactSide: WallContactSide = 0;
    if (!grounded && !didWallBounce && vy > 0 && !isThrusting && !isFullAirBrake) {
      const probeColliders = this.getCombinedWallProbeColliders(
        staticColliders,
        x,
        y,
      );
      const probe = probeAdjacentWallContact(
        x,
        y,
        HERO_HITBOX_HALF_WIDTH,
        HERO_HITBOX_HALF_HEIGHT,
        probeColliders,
      );
      const side: WallContactSide = colRes.hitWallLeft
        ? -1
        : colRes.hitWallRight
          ? 1
          : probe.side;
      if (side !== 0) {
        isWallSliding = true;
        wallContactSide = side;
        vy = clampWallSlideDownwardSpeed(vy);
      }
    }

    this.hero.setPosition(x, y);
    this.hero.setVelocity(vx, vy);
    const clampedEdge = this.clampHeroToWorldBounds();
    x = this.hero.x;
    y = this.hero.y;
    vx = this.hero.vx;
    vy = this.hero.vy;

    this.hero.setStamina(nextStamina, !nextLocked);
    this.hero.setStaminaLocked(nextLocked);
    this.hero.setGrounded(grounded);
    this.hero.setGroundedPlatformId(
      grounded ? (colRes.groundPad?.id ?? null) : null,
    );
    this.hero.setWallContactSide(wallContactSide);
    this.hero.setThrustDirection(
      isThrusting && !nextLocked ? dirX : 0,
      isThrusting && !nextLocked ? dirY : 0,
    );

    if (isThrusting && !nextLocked && Math.abs(dirX) > 0.1) {
      this.hero.setFacing(dirX < 0 ? -1 : 1);
    } else if (Math.abs(steerX) > 0.1) {
      this.hero.setFacing(steerX < 0 ? -1 : 1);
    } else if (Math.abs(vx) > 8) {
      this.hero.setFacing(vx < 0 ? -1 : 1);
    }

    let nextState: PlayerMovementState;
    if (previousState === 'ScriptedCutscene') {
      nextState = 'ScriptedCutscene';
    } else if (grounded) {
      nextState =
        Math.abs(vx) > GROUND_WALK_STATE_THRESHOLD ? 'GroundWalk' : 'GroundIdle';
    } else if (isWallSliding) {
      nextState = 'WallSlide';
    } else if (jumpPost.jumpArcActive && !isThrusting && !isFullAirBrake) {
      nextState = 'GroundJump';
    } else if (nextLocked) {
      nextState = 'StaminaFall';
    } else if (isFullAirBrake) {
      nextState = 'AirBrake';
    } else if (isBoosting) {
      nextState = 'AirborneBoost';
    } else if (isThrusting) {
      nextState = 'AirborneThrust';
    } else {
      nextState = 'AirborneDrift';
    }

    this.hero.setMovementState(nextState);

    const landed =
      grounded &&
      !wasGrounded &&
      !didJump &&
      !didBufferedJump &&
      !didDropThrough;
    const isStaminaLow = nextStamina < STAMINA_LOW_WARNING_THRESHOLD;

    if (nextState !== previousState) {
      this.eventBus?.emit('player:stateChanged', {
        state: nextState,
        previousState,
      });
    }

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
    }

    if (previousLocked && !nextLocked) {
      this.eventBus?.emit('audio:sfxRequested', {
        sfxId: 'thruster_unlock',
        volume: 0.45,
      });
    }

    if (didJump || didBufferedJump) {
      this.eventBus?.emit('audio:sfxRequested', {
        sfxId: 'jump',
        volume: 0.5,
      });
    }

    if (landed) {
      this.eventBus?.emit('audio:sfxRequested', {
        sfxId: 'land',
        volume: 0.45,
      });
    }

    if (didWallBounce) {
      this.eventBus?.emit('audio:sfxRequested', {
        sfxId: 'wall_bounce',
        volume: 0.55,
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
      grounded,
      landed,
      hitFloor: colRes.hitFloor,
      hitCeiling: colRes.hitCeiling,
      hitWallLeft: colRes.hitWallLeft,
      hitWallRight: colRes.hitWallRight,
      cornerNudgedX: colRes.cornerNudgedX,
      cornerNudgedY: colRes.cornerNudgedY,
      state: nextState,
      previousState,
      isThrusting,
      isBoosting,
      isAirBraking: isFullAirBrake,
      isWallSliding,
      wallContactSide,
      didWallBounce,
      wallBounceDirection,
      wallBounceContactX,
      wallBounceContactY,
      hitStopFrames,
      hitStopActive: false,
      clampedEdge,
      didJump,
      didCoyoteJump,
      didBufferedJump,
      didDropThrough,
      didEarlyReleaseCut,
      isJumping: nextState === 'GroundJump',
    };
    this.lastStepResult = result;
    return {
      ...result,
      clampedEdge: { ...result.clampedEdge },
    };
  }

  private getCombinedStaticColliders(): CollisionRect[] {
    this.mergedColliders.length = 0;
    const pads = this.hero.getSolidPads();
    for (let i = 0; i < pads.length; i += 1) {
      if (isValidCollisionRect(pads[i])) {
        this.mergedColliders.push(pads[i]);
      }
    }
    for (let i = 0; i < this.extraColliders.length; i += 1) {
      if (isValidCollisionRect(this.extraColliders[i])) {
        this.mergedColliders.push(this.extraColliders[i]);
      }
    }
    return this.mergedColliders;
  }

  private getCombinedWallProbeColliders(
    staticColliders: readonly CollisionRect[],
    x: number,
    y: number,
  ): CollisionRect[] {
    this.wallProbeColliders.length = 0;
    for (let i = 0; i < staticColliders.length; i += 1) {
      this.wallProbeColliders.push(staticColliders[i]);
    }
    if (this.tileCollisionProvider) {
      const margin = 8;
      this.tileCollisionProvider.querySolidRects(
        x - HERO_HITBOX_HALF_WIDTH - margin,
        y - HERO_HITBOX_HALF_HEIGHT - margin,
        x + HERO_HITBOX_HALF_WIDTH + margin,
        y + HERO_HITBOX_HALF_HEIGHT + margin,
        this.wallProbeColliders,
      );
    }
    return this.wallProbeColliders;
  }

  private resolveCurrentGroundPad(
    colliders: readonly CollisionRect[],
  ): CollisionRect | null {
    const x = sanitizeFinite(this.hero.x, 0);
    const y = sanitizeFinite(this.hero.y, 0);
    const bottom = y + HERO_HITBOX_HALF_HEIGHT;
    const left = x - HERO_HITBOX_HALF_WIDTH;
    const right = x + HERO_HITBOX_HALF_WIDTH;
    const dropActive = this.hero.getDropThroughTimerSec() > 0;
    const dropId = this.hero.getDropThroughPlatformId();
    const groundedId = this.hero.getGroundedPlatformId();

    if (groundedId) {
      for (let i = 0; i < colliders.length; i += 1) {
        const rect = colliders[i];
        if (rect.id !== groundedId) {
          continue;
        }
        if (dropActive && rect.isOneWay && (!dropId || dropId === rect.id)) {
          continue;
        }
        if (
          right > rect.x + COLLISION_SEAM_EPSILON &&
          left < rect.x + rect.width - COLLISION_SEAM_EPSILON
        ) {
          const surfaceY = isSlopeRect(rect)
            ? getSlopeSurfaceY(rect, x)
            : rect.y;
          if (Math.abs(surfaceY - bottom) <= 6) {
            return rect;
          }
        }
      }
    }

    let bestRect: CollisionRect | null = null;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < colliders.length; i += 1) {
      const rect = colliders[i];
      if (dropActive && rect.isOneWay && (!dropId || dropId === rect.id)) {
        continue;
      }
      if (
        right <= rect.x + COLLISION_SEAM_EPSILON ||
        left >= rect.x + rect.width - COLLISION_SEAM_EPSILON
      ) {
        continue;
      }
      const surfaceY = isSlopeRect(rect) ? getSlopeSurfaceY(rect, x) : rect.y;
      const dist = Math.abs(surfaceY - bottom);
      if (dist <= 4 && dist < bestDist) {
        bestDist = dist;
        bestRect = rect;
      }
    }
    return bestRect;
  }

  private stepGroundHorizontalVelocity(
    vx: number,
    steerX: number,
    dt: number,
    slopeDir: -1 | 0 | 1 = 0,
  ): number {
    const cleanVx = sanitizeFinite(vx, 0);
    const cleanSteer = clampUnitAxis(steerX);
    if (dt <= 0) {
      return cleanVx;
    }

    if (Math.abs(cleanSteer) <= VECTOR_ZERO_EPSILON) {
      const decelStep = GROUND_STOP_DECEL * dt;
      if (Math.abs(cleanVx) <= decelStep) {
        return 0;
      }
      return cleanVx - Math.sign(cleanVx) * decelStep;
    }

    let slopeScale = 1;
    if (slopeDir !== 0) {
      slopeScale =
        Math.sign(cleanSteer) === slopeDir
          ? GROUND_SLOPE_UPHILL_SCALE
          : GROUND_SLOPE_DOWNHILL_SCALE;
    }

    const targetVx = cleanSteer * GROUND_WALK_SPEED * slopeScale;
    const isReversing = cleanVx !== 0 && Math.sign(cleanVx) !== Math.sign(targetVx);
    const accelRate = isReversing
      ? GROUND_WALK_ACCEL + GROUND_STOP_DECEL
      : GROUND_WALK_ACCEL;
    const step = accelRate * dt;
    const delta = targetVx - cleanVx;
    if (Math.abs(delta) <= step) {
      return targetVx;
    }
    return cleanVx + Math.sign(delta) * step;
  }

  private clampHeroToWorldBounds(): PlayerClampedEdge {
    const minX = this.worldBounds.minX + HERO_HITBOX_HALF_WIDTH;
    const maxX = Math.max(minX, this.worldBounds.maxX - HERO_HITBOX_HALF_WIDTH);
    const minY = this.worldBounds.minY + HERO_HITBOX_HALF_HEIGHT;
    const maxY = Math.max(minY, this.worldBounds.maxY - HERO_HITBOX_HALF_HEIGHT);

    let left = false;
    let right = false;
    let top = false;
    let bottom = false;

    let x = sanitizeFinite(this.hero.x, minX);
    let y = sanitizeFinite(this.hero.y, minY);
    let vx = sanitizeFinite(this.hero.vx, 0);
    let vy = sanitizeFinite(this.hero.vy, 0);

    if (x < minX) {
      x = minX;
      if (vx < 0) {
        vx = 0;
      }
      left = true;
    } else if (x > maxX) {
      x = maxX;
      if (vx > 0) {
        vx = 0;
      }
      right = true;
    }

    if (y < minY) {
      y = minY;
      if (vy < 0) {
        vy = 0;
      }
      top = true;
    } else if (y > maxY) {
      y = maxY;
      if (vy > 0) {
        vy = 0;
      }
      bottom = true;
    }

    this.hero.setPosition(x, y);
    this.hero.setVelocity(vx, vy);
    return { left, right, top, bottom };
  }
}

export function createPlayerController(
  options?: PlayerControllerOptions,
): PlayerController {
  return new PlayerController(options);
}
