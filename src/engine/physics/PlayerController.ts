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
  HERO_HITBOX_HALF_HEIGHT,
  HERO_HITBOX_HALF_WIDTH,
  HeroEntity,
  createDefaultLowCrownHero,
} from '../entities/HeroEntity';

export const FLIGHT_THRUST_ACCEL = 520;
export const FLIGHT_BOOST_ACCEL = 860;
export const FLIGHT_MAX_AIR_SPEED = 165;
export const FLIGHT_MAX_BOOST_SPEED = 245;
export const FLIGHT_AIR_DRAG = 2.4;
export const FLIGHT_GRAVITY = 55;
export const FLIGHT_UPWARD_GRAVITY_CUTOFF = -0.05;
export const FLIGHT_MICRO_DRIFT_EPSILON = 0.05;

export interface PlayerFlightInput {
  thrustX: number;
  thrustY: number;
  boostHeld: boolean;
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
  state: PlayerMovementState;
  previousState: PlayerMovementState;
  isThrusting: boolean;
  isBoosting: boolean;
  clampedEdge: PlayerClampedEdge;
}

export interface PlayerControllerOptions {
  hero?: HeroEntity;
  worldBounds?: CameraBounds;
  eventBus?: EventBus | null;
}

function sanitizeFinite(value: number | undefined, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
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

export function readFlightInputFromManager(input: InputManager): PlayerFlightInput {
  const thrust = input.getThrustVector();
  return {
    thrustX: thrust.active ? thrust.x : 0,
    thrustY: thrust.active ? thrust.y : 0,
    boostHeld: input.isActionHeld('jumpBoost'),
  };
}

export class PlayerController {
  private hero: HeroEntity;
  private worldBounds: CameraBounds;
  private readonly eventBus: EventBus | null;
  private lastStepResult: PlayerControllerStepResult | null = null;

  constructor(options: PlayerControllerOptions = {}) {
    this.hero = options.hero ?? createDefaultLowCrownHero();
    this.worldBounds = normalizeBounds(
      options.worldBounds ?? createBoundsFromSize(VIRTUAL_WIDTH, VIRTUAL_HEIGHT),
    );
    this.eventBus =
      options.eventBus === undefined ? engineEventBus : options.eventBus;
    this.clampHeroToWorldBounds();
  }

  public getHero(): HeroEntity {
    return this.hero;
  }

  public setHero(hero: HeroEntity): void {
    this.hero = hero;
    this.clampHeroToWorldBounds();
  }

  public getWorldBounds(): CameraBounds {
    return { ...this.worldBounds };
  }

  public setWorldBounds(bounds: CameraBounds): void {
    this.worldBounds = normalizeBounds(bounds);
    this.clampHeroToWorldBounds();
  }

  public getLastStepResult(): PlayerControllerStepResult | null {
    return this.lastStepResult
      ? {
          ...this.lastStepResult,
          clampedEdge: { ...this.lastStepResult.clampedEdge },
        }
      : null;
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

    const rawX = sanitizeFinite(input.thrustX, 0);
    const rawY = sanitizeFinite(input.thrustY, 0);
    const rawMag = Math.hypot(rawX, rawY);

    let dirX = 0;
    let dirY = 0;
    let hasDirectionalInput = false;
    if (Number.isFinite(rawMag) && rawMag > VECTOR_ZERO_EPSILON) {
      if (rawMag > 1) {
        dirX = rawX / rawMag;
        dirY = rawY / rawMag;
      } else {
        dirX = rawX;
        dirY = rawY;
      }
      hasDirectionalInput = true;
    }

    const canControlFlight =
      !this.hero.isStaminaLocked &&
      previousState !== 'ScriptedCutscene' &&
      previousState !== 'Possessing';
    const isBoosting = canControlFlight && Boolean(input.boostHeld);
    const isThrusting = canControlFlight && (hasDirectionalInput || isBoosting);

    if (isBoosting && !hasDirectionalInput) {
      dirX = 0;
      dirY = -1;
    }

    if (safeDt > 0) {
      if (isThrusting) {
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

      x += vx * safeDt;
      y += vy * safeDt;
    }

    const clamped = this.applyBoundsClamp(x, y, vx, vy);
    x = clamped.x;
    y = clamped.y;
    vx = clamped.vx;
    vy = clamped.vy;

    if (dirX > 0.05) {
      this.hero.setFacing(1);
    } else if (dirX < -0.05) {
      this.hero.setFacing(-1);
    }

    let nextState: PlayerMovementState = previousState;
    if (previousState !== 'ScriptedCutscene' && previousState !== 'Possessing') {
      if (this.hero.isStaminaLocked) {
        nextState = 'StaminaFall';
      } else if (isBoosting) {
        nextState = 'AirborneBoost';
      } else if (isThrusting) {
        nextState = 'AirborneThrust';
      } else {
        nextState = 'AirborneDrift';
      }
    }

    this.hero.setPosition(x, y);
    this.hero.setVelocity(vx, vy);
    this.hero.setThrustDirection(isThrusting ? dirX : 0, isThrusting ? dirY : 0);
    this.hero.setMovementState(nextState);

    if (nextState !== previousState) {
      this.eventBus?.emit('player:stateChanged', {
        state: nextState,
        previousState,
      });
    }

    const result: PlayerControllerStepResult = {
      x,
      y,
      vx,
      vy,
      speed: Math.hypot(vx, vy),
      state: nextState,
      previousState,
      isThrusting,
      isBoosting,
      clampedEdge: clamped.edge,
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

  private clampHeroToWorldBounds(): void {
    const clamped = this.applyBoundsClamp(
      sanitizeFinite(this.hero.x, 0),
      sanitizeFinite(this.hero.y, 0),
      sanitizeFinite(this.hero.vx, 0),
      sanitizeFinite(this.hero.vy, 0),
    );
    this.hero.setPosition(clamped.x, clamped.y);
    this.hero.setVelocity(clamped.vx, clamped.vy);
  }

  private applyBoundsClamp(
    rawX: number,
    rawY: number,
    rawVx: number,
    rawVy: number,
  ): {
    x: number;
    y: number;
    vx: number;
    vy: number;
    edge: PlayerClampedEdge;
  } {
    let x = rawX;
    let y = rawY;
    let vx = rawVx;
    let vy = rawVy;
    const edge: PlayerClampedEdge = {
      left: false,
      right: false,
      top: false,
      bottom: false,
    };

    const minX = this.worldBounds.minX + HERO_HITBOX_HALF_WIDTH;
    const maxX = this.worldBounds.maxX - HERO_HITBOX_HALF_WIDTH;
    const minY = this.worldBounds.minY + HERO_HITBOX_HALF_HEIGHT;
    const maxY = this.worldBounds.maxY - HERO_HITBOX_HALF_HEIGHT;

    if (minX > maxX) {
      x = (this.worldBounds.minX + this.worldBounds.maxX) * 0.5;
      vx = 0;
    } else if (x <= minX) {
      x = minX;
      if (vx < 0) {
        vx = 0;
      }
      edge.left = true;
    } else if (x >= maxX) {
      x = maxX;
      if (vx > 0) {
        vx = 0;
      }
      edge.right = true;
    }

    if (minY > maxY) {
      y = (this.worldBounds.minY + this.worldBounds.maxY) * 0.5;
      vy = 0;
    } else if (y <= minY) {
      y = minY;
      if (vy < 0) {
        vy = 0;
      }
      edge.top = true;
    } else if (y >= maxY) {
      y = maxY;
      if (vy > 0) {
        vy = 0;
      }
      edge.bottom = true;
    }

    return {
      x: x === 0 ? 0 : x,
      y: y === 0 ? 0 : y,
      vx: vx === 0 ? 0 : vx,
      vy: vy === 0 ? 0 : vy,
      edge,
    };
  }
}

export function createPlayerController(
  options?: PlayerControllerOptions,
): PlayerController {
  return new PlayerController(options);
}
