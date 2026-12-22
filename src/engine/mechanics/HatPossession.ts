import type { HatState } from '../../data/schemas';
import type { Camera, CameraBounds, CameraSnapshot } from '../core/Camera';
import { engineEventBus } from '../core/EventBus';
import type { EventBus } from '../core/EventBus';
import { FIXED_TIMESTEP_SEC, MAX_FRAME_DELTA_SEC } from '../core/GameLoop';
import type { InputManager } from '../core/InputManager';
import { VECTOR_ZERO_EPSILON, normalizeVector2D } from '../core/InputVector';
import type { QaHatSnapshot } from '../core/QaBridge';
import { HeroEntity, createDefaultLowCrownHero } from '../entities/HeroEntity';

export const HAT_THROW_SPEED = 340;
export const HAT_MAX_RANGE = 150;
export const HAT_RETURN_SPEED = 390;
export const HAT_SAFETY_TIMEOUT_SEC = 1.4;
export const HAT_TARGET_EVAL_DURATION_SEC = 0.03;
export const HAT_REMOTE_INTERACT_DURATION_SEC = 0.12;
export const HAT_POSSESSION_DURATION_SEC = 10.0;
export const HAT_CATCH_RADIUS = 10;
export const HAT_HITBOX_RADIUS = 7;
export const HAT_MOUNT_OFFSET_Y = -9;
export const HAT_SPIN_RAD_PER_SEC = 18;

export type HatTargetEvaluation =
  | { outcome: 'none' }
  | { outcome: 'deflect'; normalX?: number; normalY?: number }
  | { outcome: 'interact'; targetId: string }
  | { outcome: 'possess'; targetId: string };

export interface HatTargetEvalContext {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  distanceTraveled: number;
  flightElapsedSec: number;
  hero: HeroEntity;
}

export type HatTargetEvaluator = (context: HatTargetEvalContext) => HatTargetEvaluation;

export interface HatStepInput {
  throwPressed?: boolean;
  throwBuffered?: boolean;
  consumeThrowBuffer?: () => void;
  releasePressed?: boolean;
  aimDirX?: number;
  aimDirY?: number;
}

export interface HatStepResult {
  state: HatState;
  previousState: HatState;
  x: number;
  y: number;
  vx: number;
  vy: number;
  distanceTraveled: number;
  flightElapsedSec: number;
  spinAngleRad: number;
  didThrow: boolean;
  didCatch: boolean;
  didTimeoutRecall: boolean;
  targetId: string | null;
}

export interface HatSnapshot {
  state: HatState;
  x: number;
  y: number;
  vx: number;
  vy: number;
  aimDirX: number;
  aimDirY: number;
  distanceTraveled: number;
  maxRange: number;
  flightElapsedSec: number;
  safetyTimeoutSec: number;
  spinAngleRad: number;
  targetId: string | null;
  possessionRemainingSec: number;
}

export interface HatPossessionOptions {
  hero?: HeroEntity;
  worldBounds?: CameraBounds | null;
  eventBus?: EventBus | null;
  targetEvaluator?: HatTargetEvaluator | null;
}

function sanitizeFinite(value: number | undefined, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function isInputManagerInstance(
  source: InputManager | HatStepInput,
): source is InputManager {
  return typeof (source as InputManager).isActionJustPressed === 'function';
}

function normalizeBounds(bounds: CameraBounds): CameraBounds {
  const minX = sanitizeFinite(bounds.minX, 0);
  const minY = sanitizeFinite(bounds.minY, 0);
  const maxX = Math.max(minX + 1, sanitizeFinite(bounds.maxX, minX + 640));
  const maxY = Math.max(minY + 1, sanitizeFinite(bounds.maxY, minY + 360));
  return { minX, minY, maxX, maxY };
}

function resolveAimDirection(
  rawX: number | undefined,
  rawY: number | undefined,
  fallbackX: number,
  fallbackY: number,
): { x: number; y: number } {
  const primary = normalizeVector2D(rawX ?? 0, rawY ?? 0);
  if (primary.active) {
    return { x: primary.x, y: primary.y };
  }
  const fallback = normalizeVector2D(fallbackX, fallbackY);
  if (fallback.active) {
    return { x: fallback.x, y: fallback.y };
  }
  return { x: 1, y: 0 };
}

export function readHatInputFromManager(
  input: InputManager,
  hero: HeroEntity,
  camera?: Camera | CameraSnapshot | null,
): HatStepInput {
  const throwPressed = input.isActionJustPressed('hatThrow');
  const throwBuffered =
    typeof input.isActionBuffered === 'function'
      ? input.isActionBuffered('hatThrow')
      : false;
  const consumeThrowBuffer =
    typeof input.consumeBufferedAction === 'function'
      ? () => {
          input.consumeBufferedAction('hatThrow');
        }
      : undefined;

  const mountX = sanitizeFinite(hero.x, 0);
  const mountY = sanitizeFinite(hero.y, 0) + HAT_MOUNT_OFFSET_Y;
  const pointer = typeof input.getPointer === 'function' ? input.getPointer() : null;
  const rightClickNow =
    typeof input.isTokenJustPressed === 'function' &&
    input.isTokenJustPressed('MouseRight');

  let aimDirX: number = hero.facing;
  let aimDirY = 0;

  if (pointer && (pointer.hasMoved || rightClickNow)) {
    const aim = input.getAimDirection(
      mountX,
      mountY,
      hero.facing,
      0,
      camera ?? undefined,
    );
    aimDirX = aim.x;
    aimDirY = aim.y;
  } else if (typeof input.getThrustVector === 'function') {
    const thrust = input.getThrustVector();
    if (thrust.active) {
      aimDirX = thrust.x;
      aimDirY = thrust.y;
    }
  }

  return {
    throwPressed,
    throwBuffered,
    consumeThrowBuffer,
    releasePressed: throwPressed,
    aimDirX,
    aimDirY,
  };
}

export class HatPossession {
  private hero: HeroEntity;
  private worldBounds: CameraBounds | null;
  private readonly eventBus: EventBus | null;
  private targetEvaluator: HatTargetEvaluator | null;

  private state: HatState = 'Ready';
  private x: number;
  private y: number;
  private vx = 0;
  private vy = 0;
  private aimDirX = 1;
  private aimDirY = 0;
  private distanceTraveled = 0;
  private flightElapsedSec = 0;
  private stateElapsedSec = 0;
  private spinAngleRad = 0;
  private targetId: string | null = null;
  private possessionRemainingSec = 0;

  constructor(options: HatPossessionOptions = {}) {
    this.hero = options.hero ?? createDefaultLowCrownHero();
    this.worldBounds = options.worldBounds ? normalizeBounds(options.worldBounds) : null;
    this.eventBus =
      options.eventBus === undefined ? engineEventBus : options.eventBus;
    this.targetEvaluator = options.targetEvaluator ?? null;
    this.x = sanitizeFinite(this.hero.x, 0);
    this.y = sanitizeFinite(this.hero.y, 0) + HAT_MOUNT_OFFSET_Y;
    this.hero.setHasHat(true);
  }

  public getHero(): HeroEntity {
    return this.hero;
  }

  public setHero(hero: HeroEntity): void {
    this.hero = hero;
    this.resetToReady();
  }

  public getState(): HatState {
    return this.state;
  }

  public getWorldBounds(): CameraBounds | null {
    return this.worldBounds ? { ...this.worldBounds } : null;
  }

  public setWorldBounds(bounds: CameraBounds | null): void {
    this.worldBounds = bounds ? normalizeBounds(bounds) : null;
  }

  public setTargetEvaluator(evaluator: HatTargetEvaluator | null): void {
    this.targetEvaluator = evaluator;
  }

  public resetToReady(emitEvent = false): void {
    const mountX = sanitizeFinite(this.hero.x, 0);
    const mountY = sanitizeFinite(this.hero.y, 0) + HAT_MOUNT_OFFSET_Y;
    const previousState = this.state;
    this.x = mountX;
    this.y = mountY;
    this.vx = 0;
    this.vy = 0;
    this.distanceTraveled = 0;
    this.flightElapsedSec = 0;
    this.stateElapsedSec = 0;
    this.spinAngleRad = 0;
    this.targetId = null;
    this.possessionRemainingSec = 0;
    this.state = 'Ready';
    this.hero.setHasHat(true);
    if (emitEvent && previousState !== 'Ready') {
      this.eventBus?.emit('hat:stateChanged', { state: 'Ready' });
    }
  }

  public update(
    input: InputManager | HatStepInput,
    camera: Camera | CameraSnapshot | null = null,
    dt: number = FIXED_TIMESTEP_SEC,
  ): HatStepResult {
    const hatInput = isInputManagerInstance(input)
      ? readHatInputFromManager(input, this.hero, camera)
      : input;
    return this.step(hatInput, dt);
  }

  public step(
    input: HatStepInput = {},
    dt: number = FIXED_TIMESTEP_SEC,
  ): HatStepResult {
    const safeDt =
      typeof dt === 'number' && Number.isFinite(dt) && dt > 0
        ? Math.min(dt, MAX_FRAME_DELTA_SEC)
        : 0;

    const previousState = this.state;
    const mountX = sanitizeFinite(this.hero.x, 0);
    const mountY = sanitizeFinite(this.hero.y, 0) + HAT_MOUNT_OFFSET_Y;
    let didThrow = false;
    let didCatch = false;
    let didTimeoutRecall = false;

    switch (this.state) {
      case 'Ready': {
        this.x = mountX;
        this.y = mountY;
        this.vx = 0;
        this.vy = 0;
        this.distanceTraveled = 0;
        this.flightElapsedSec = 0;
        this.stateElapsedSec = 0;
        this.spinAngleRad = 0;
        this.targetId = null;
        this.possessionRemainingSec = 0;
        this.hero.setHasHat(true);

        const wantsThrow = Boolean(input.throwPressed || input.throwBuffered);
        const canThrow =
          this.hero.state !== 'ScriptedCutscene' && this.hero.state !== 'Possessing';
        if (wantsThrow && canThrow) {
          input.consumeThrowBuffer?.();
          const aim = resolveAimDirection(
            input.aimDirX,
            input.aimDirY,
            this.hero.facing,
            0,
          );
          if (Math.abs(aim.x) > 0.1) {
            this.hero.setFacing(aim.x < 0 ? -1 : 1);
          }
          this.aimDirX = aim.x;
          this.aimDirY = aim.y;
          this.x = mountX;
          this.y = mountY;
          this.vx = aim.x * HAT_THROW_SPEED;
          this.vy = aim.y * HAT_THROW_SPEED;
          this.distanceTraveled = 0;
          this.flightElapsedSec = 0;
          this.stateElapsedSec = 0;
          this.spinAngleRad = 0;
          this.targetId = null;
          this.hero.setHasHat(false);
          this.transitionTo('InFlight');
          this.eventBus?.emit('audio:sfxRequested', {
            sfxId: 'hat_throw',
            volume: 0.6,
          });
          didThrow = true;
        }
        break;
      }

      case 'InFlight': {
        this.hero.setHasHat(false);
        this.flightElapsedSec += safeDt;
        this.stateElapsedSec += safeDt;
        this.spinAngleRad = (this.spinAngleRad + HAT_SPIN_RAD_PER_SEC * safeDt) % (Math.PI * 2);

        if (this.flightElapsedSec >= HAT_SAFETY_TIMEOUT_SEC) {
          didTimeoutRecall = true;
          didCatch = true;
          this.completeCatchToReady(mountX, mountY);
          break;
        }

        let hitWorldEdge = false;
        if (safeDt > 0) {
          const desiredStep = HAT_THROW_SPEED * safeDt;
          const remainingRange = Math.max(0, HAT_MAX_RANGE - this.distanceTraveled);
          const actualStep = Math.min(desiredStep, remainingRange);
          let nextX = this.x + this.aimDirX * actualStep;
          let nextY = this.y + this.aimDirY * actualStep;

          if (this.worldBounds) {
            const minX = this.worldBounds.minX + HAT_HITBOX_RADIUS;
            const maxX = Math.max(minX, this.worldBounds.maxX - HAT_HITBOX_RADIUS);
            const minY = this.worldBounds.minY + HAT_HITBOX_RADIUS;
            const maxY = Math.max(minY, this.worldBounds.maxY - HAT_HITBOX_RADIUS);
            if (nextX < minX && this.aimDirX < 0) {
              nextX = minX;
              hitWorldEdge = true;
            } else if (nextX > maxX && this.aimDirX > 0) {
              nextX = maxX;
              hitWorldEdge = true;
            }
            if (nextY < minY && this.aimDirY < 0) {
              nextY = minY;
              hitWorldEdge = true;
            } else if (nextY > maxY && this.aimDirY > 0) {
              nextY = maxY;
              hitWorldEdge = true;
            }
          }

          const stepMoved = Math.hypot(nextX - this.x, nextY - this.y);
          this.x = nextX;
          this.y = nextY;
          this.distanceTraveled = Math.min(
            HAT_MAX_RANGE,
            this.distanceTraveled + stepMoved,
          );
        }

        const evalResult = this.evaluateCurrentTarget();
        if (evalResult.outcome === 'possess') {
          this.targetId = evalResult.targetId;
          this.vx = 0;
          this.vy = 0;
          this.stateElapsedSec = 0;
          this.possessionRemainingSec = HAT_POSSESSION_DURATION_SEC;
          this.transitionTo('Possessing', evalResult.targetId);
        } else if (evalResult.outcome === 'interact') {
          this.targetId = evalResult.targetId;
          this.vx = 0;
          this.vy = 0;
          this.stateElapsedSec = 0;
          this.transitionTo('RemoteInteract', evalResult.targetId);
        } else if (
          evalResult.outcome === 'deflect' ||
          hitWorldEdge ||
          this.distanceTraveled >= HAT_MAX_RANGE - 1e-4
        ) {
          this.vx = 0;
          this.vy = 0;
          this.stateElapsedSec = 0;
          this.transitionTo('TargetEval');
        }
        break;
      }

      case 'TargetEval': {
        this.hero.setHasHat(false);
        this.flightElapsedSec += safeDt;
        this.stateElapsedSec += safeDt;
        this.vx = 0;
        this.vy = 0;
        this.spinAngleRad = (this.spinAngleRad + HAT_SPIN_RAD_PER_SEC * safeDt) % (Math.PI * 2);

        if (this.flightElapsedSec >= HAT_SAFETY_TIMEOUT_SEC) {
          didTimeoutRecall = true;
          didCatch = true;
          this.completeCatchToReady(mountX, mountY);
          break;
        }

        const evalResult = this.evaluateCurrentTarget();
        if (evalResult.outcome === 'possess') {
          this.targetId = evalResult.targetId;
          this.stateElapsedSec = 0;
          this.possessionRemainingSec = HAT_POSSESSION_DURATION_SEC;
          this.transitionTo('Possessing', evalResult.targetId);
        } else if (evalResult.outcome === 'interact') {
          this.targetId = evalResult.targetId;
          this.stateElapsedSec = 0;
          this.transitionTo('RemoteInteract', evalResult.targetId);
        } else if (this.stateElapsedSec >= HAT_TARGET_EVAL_DURATION_SEC) {
          this.stateElapsedSec = 0;
          this.aimVelocityTowardHero(mountX, mountY, HAT_RETURN_SPEED);
          this.transitionTo('Returning');
        }
        break;
      }

      case 'RemoteInteract': {
        this.hero.setHasHat(false);
        this.flightElapsedSec += safeDt;
        this.stateElapsedSec += safeDt;
        this.vx = 0;
        this.vy = 0;
        this.spinAngleRad = (this.spinAngleRad + HAT_SPIN_RAD_PER_SEC * safeDt) % (Math.PI * 2);

        if (this.flightElapsedSec >= HAT_SAFETY_TIMEOUT_SEC) {
          didTimeoutRecall = true;
          didCatch = true;
          this.completeCatchToReady(mountX, mountY);
          break;
        }

        if (this.stateElapsedSec >= HAT_REMOTE_INTERACT_DURATION_SEC) {
          this.stateElapsedSec = 0;
          this.aimVelocityTowardHero(mountX, mountY, HAT_RETURN_SPEED);
          this.transitionTo('Returning', this.targetId ?? undefined);
        }
        break;
      }

      case 'Possessing': {
        this.hero.setHasHat(false);
        this.stateElapsedSec += safeDt;
        this.possessionRemainingSec = Math.max(0, this.possessionRemainingSec - safeDt);
        this.vx = 0;
        this.vy = 0;

        if (input.releasePressed || this.possessionRemainingSec <= 0) {
          this.stateElapsedSec = 0;
          this.flightElapsedSec = 0;
          this.aimVelocityTowardHero(mountX, mountY, HAT_RETURN_SPEED);
          this.transitionTo('Returning', this.targetId ?? undefined);
        }
        break;
      }

      case 'Returning': {
        this.hero.setHasHat(false);
        this.flightElapsedSec += safeDt;
        this.stateElapsedSec += safeDt;
        this.spinAngleRad =
          (this.spinAngleRad + HAT_SPIN_RAD_PER_SEC * 1.15 * safeDt) % (Math.PI * 2);

        if (this.flightElapsedSec >= HAT_SAFETY_TIMEOUT_SEC) {
          didTimeoutRecall = true;
          didCatch = true;
          this.completeCatchToReady(mountX, mountY);
          break;
        }

        const dx = mountX - this.x;
        const dy = mountY - this.y;
        const dist = Math.hypot(dx, dy);
        const stepDist = HAT_RETURN_SPEED * safeDt;

        if (dist <= Math.max(HAT_CATCH_RADIUS, stepDist)) {
          didCatch = true;
          this.completeCatchToReady(mountX, mountY);
          break;
        }

        if (safeDt > 0 && dist > VECTOR_ZERO_EPSILON) {
          const dirX = dx / dist;
          const dirY = dy / dist;
          this.vx = dirX * HAT_RETURN_SPEED;
          this.vy = dirY * HAT_RETURN_SPEED;
          this.x += this.vx * safeDt;
          this.y += this.vy * safeDt;
          const postDist = Math.hypot(mountX - this.x, mountY - this.y);
          if (postDist <= HAT_CATCH_RADIUS) {
            didCatch = true;
            this.completeCatchToReady(mountX, mountY);
          }
        }
        break;
      }
    }

    return {
      state: this.state,
      previousState,
      x: this.x,
      y: this.y,
      vx: this.vx,
      vy: this.vy,
      distanceTraveled: this.distanceTraveled,
      flightElapsedSec: this.flightElapsedSec,
      spinAngleRad: this.spinAngleRad,
      didThrow,
      didCatch,
      didTimeoutRecall,
      targetId: this.targetId,
    };
  }

  public getSnapshot(): HatSnapshot {
    return {
      state: this.state,
      x: this.x,
      y: this.y,
      vx: this.vx,
      vy: this.vy,
      aimDirX: this.aimDirX,
      aimDirY: this.aimDirY,
      distanceTraveled: this.distanceTraveled,
      maxRange: HAT_MAX_RANGE,
      flightElapsedSec: this.flightElapsedSec,
      safetyTimeoutSec: HAT_SAFETY_TIMEOUT_SEC,
      spinAngleRad: this.spinAngleRad,
      targetId: this.targetId,
      possessionRemainingSec: this.possessionRemainingSec,
    };
  }

  public getQaSnapshot(): QaHatSnapshot {
    return {
      state: this.state,
      x: sanitizeFinite(this.x, 0),
      y: sanitizeFinite(this.y, 0),
    };
  }

  private evaluateCurrentTarget(): HatTargetEvaluation {
    if (!this.targetEvaluator) {
      return { outcome: 'none' };
    }
    return this.targetEvaluator({
      x: this.x,
      y: this.y,
      vx: this.vx,
      vy: this.vy,
      radius: HAT_HITBOX_RADIUS,
      distanceTraveled: this.distanceTraveled,
      flightElapsedSec: this.flightElapsedSec,
      hero: this.hero,
    });
  }

  private aimVelocityTowardHero(
    mountX: number,
    mountY: number,
    speed: number,
  ): void {
    const dx = mountX - this.x;
    const dy = mountY - this.y;
    const dist = Math.hypot(dx, dy);
    if (dist > VECTOR_ZERO_EPSILON) {
      this.vx = (dx / dist) * speed;
      this.vy = (dy / dist) * speed;
    } else {
      this.vx = -this.aimDirX * speed;
      this.vy = -this.aimDirY * speed;
    }
  }

  private completeCatchToReady(mountX: number, mountY: number): void {
    this.x = mountX;
    this.y = mountY;
    this.vx = 0;
    this.vy = 0;
    this.spinAngleRad = 0;
    this.targetId = null;
    this.possessionRemainingSec = 0;
    this.hero.setHasHat(true);
    this.transitionTo('Ready');
    this.eventBus?.emit('audio:sfxRequested', {
      sfxId: 'hat_catch',
      volume: 0.45,
    });
  }

  private transitionTo(nextState: HatState, targetId?: string): void {
    if (this.state === nextState) {
      return;
    }
    this.state = nextState;
    if (targetId !== undefined) {
      this.eventBus?.emit('hat:stateChanged', { state: nextState, targetId });
    } else {
      this.eventBus?.emit('hat:stateChanged', { state: nextState });
    }
  }
}

export function createHatPossession(
  options?: HatPossessionOptions,
): HatPossession {
  return new HatPossession(options);
}
