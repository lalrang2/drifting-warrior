import type { HatState } from '../../data/schemas';
import type { Camera, CameraBounds, CameraSnapshot } from '../core/Camera';
import { engineEventBus } from '../core/EventBus';
import type { EventBus } from '../core/EventBus';
import { FIXED_TIMESTEP_SEC, MAX_FRAME_DELTA_SEC } from '../core/GameLoop';
import type { InputManager } from '../core/InputManager';
import { VECTOR_ZERO_EPSILON, normalizeVector2D } from '../core/InputVector';
import type { QaHatSnapshot } from '../core/QaBridge';
import { HeroEntity, createDefaultLowCrownHero } from '../entities/HeroEntity';
import type { CollisionRect, TileCollisionProvider } from '../physics/CollisionSolver';
import {
  HAT_RETURN_SLIDE_MAX_ELAPSED_SEC,
  computeHatDeflectedReturnDirection,
  findHatWallDeflection,
  resolveHatReturnWallSlide,
  steerHatDeflectedReturnVelocity,
} from './HatWallCollision';
import type { HatDeflectionSource } from './HatWallCollision';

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
  didDeflect: boolean;
  deflectX: number;
  deflectY: number;
  deflectNormalX: number;
  deflectNormalY: number;
  deflectSource: HatDeflectionSource;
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
  deflectionCount: number;
  hasWallDeflected: boolean;
  lastDeflectX: number;
  lastDeflectY: number;
  lastDeflectNormalX: number;
  lastDeflectNormalY: number;
  returnCurveActive: boolean;
}

export interface HatPossessionOptions {
  hero?: HeroEntity;
  worldBounds?: CameraBounds | null;
  eventBus?: EventBus | null;
  targetEvaluator?: HatTargetEvaluator | null;
  tileCollisionProvider?: TileCollisionProvider | null;
  extraColliders?: readonly CollisionRect[];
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

  if (pointer && (pointer.hasMoved || pointer.insideCanvas || rightClickNow)) {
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
  private tileCollisionProvider: TileCollisionProvider | null;
  private extraColliders: CollisionRect[];
  private readonly scratchColliders: CollisionRect[] = [];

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

  private deflectionCount = 0;
  private hasWallDeflected = false;
  private lastDeflectX = 0;
  private lastDeflectY = 0;
  private lastDeflectNormalX = 0;
  private lastDeflectNormalY = 0;
  private hasPendingReturnCurve = false;
  private pendingReturnDirX = -1;
  private pendingReturnDirY = 0;
  private returnCurveActive = false;

  constructor(options: HatPossessionOptions = {}) {
    this.hero = options.hero ?? createDefaultLowCrownHero();
    this.worldBounds = options.worldBounds ? normalizeBounds(options.worldBounds) : null;
    this.eventBus =
      options.eventBus === undefined ? engineEventBus : options.eventBus;
    this.targetEvaluator = options.targetEvaluator ?? null;
    this.tileCollisionProvider = options.tileCollisionProvider ?? null;
    this.extraColliders = options.extraColliders ? [...options.extraColliders] : [];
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
    this.deflectionCount = 0;
    this.hasWallDeflected = false;
    this.hasPendingReturnCurve = false;
    this.returnCurveActive = false;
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
    let didDeflect = false;
    let deflectX = this.x;
    let deflectY = this.y;
    let deflectNormalX = 0;
    let deflectNormalY = 0;
    let deflectSource: HatDeflectionSource = 'none';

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
        this.hasPendingReturnCurve = false;
        this.returnCurveActive = false;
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
          this.deflectionCount = 0;
          this.hasWallDeflected = false;
          this.hasPendingReturnCurve = false;
          this.returnCurveActive = false;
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
        this.spinAngleRad =
          (this.spinAngleRad + HAT_SPIN_RAD_PER_SEC * safeDt) % (Math.PI * 2);

        if (this.flightElapsedSec >= HAT_SAFETY_TIMEOUT_SEC) {
          didTimeoutRecall = true;
          didCatch = true;
          this.completeCatchToReady(mountX, mountY);
          break;
        }

        let wallHit = false;
        let wallHitNormalX = 0;
        let wallHitNormalY = 0;
        let wallHitContactX = this.x;
        let wallHitContactY = this.y;
        let wallHitSource: HatDeflectionSource = 'none';

        if (safeDt > 0) {
          const desiredStep = HAT_THROW_SPEED * safeDt;
          const remainingRange = Math.max(0, HAT_MAX_RANGE - this.distanceTraveled);
          const actualStep = Math.min(desiredStep, remainingRange);
          const colliders = this.collectNearbyColliders(
            this.x,
            this.y,
            this.aimDirX * actualStep,
            this.aimDirY * actualStep,
          );
          const sweep = findHatWallDeflection({
            startX: this.x,
            startY: this.y,
            dirX: this.aimDirX,
            dirY: this.aimDirY,
            stepDistance: actualStep,
            radius: HAT_HITBOX_RADIUS,
            colliders,
            worldBounds: this.worldBounds,
          });
          this.x = sweep.x;
          this.y = sweep.y;
          this.distanceTraveled = Math.min(
            HAT_MAX_RANGE,
            this.distanceTraveled + sweep.traveled,
          );
          if (sweep.hit) {
            wallHit = true;
            wallHitNormalX = sweep.normalX;
            wallHitNormalY = sweep.normalY;
            wallHitContactX = sweep.contactX;
            wallHitContactY = sweep.contactY;
            wallHitSource = sweep.source;
          }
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
        } else if (evalResult.outcome === 'deflect' || wallHit) {
          const rawNormalX =
            evalResult.outcome === 'deflect'
              ? (evalResult.normalX ?? -this.aimDirX)
              : wallHitNormalX;
          const rawNormalY =
            evalResult.outcome === 'deflect'
              ? (evalResult.normalY ?? -this.aimDirY)
              : wallHitNormalY;
          const norm = normalizeVector2D(rawNormalX, rawNormalY);
          const nx = norm.active ? norm.x : -this.aimDirX;
          const ny = norm.active ? norm.y : -this.aimDirY;
          const cx = evalResult.outcome === 'deflect' ? this.x : wallHitContactX;
          const cy = evalResult.outcome === 'deflect' ? this.y : wallHitContactY;
          const source: HatDeflectionSource =
            evalResult.outcome === 'deflect' ? 'target' : wallHitSource;

          this.recordWallDeflection(nx, ny, cx, cy, mountX, mountY);
          didDeflect = true;
          deflectX = cx;
          deflectY = cy;
          deflectNormalX = nx;
          deflectNormalY = ny;
          deflectSource = source;

          this.vx = 0;
          this.vy = 0;
          this.stateElapsedSec = 0;
          this.transitionTo('TargetEval');
        } else if (this.distanceTraveled >= HAT_MAX_RANGE - 1e-4) {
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
        this.spinAngleRad =
          (this.spinAngleRad + HAT_SPIN_RAD_PER_SEC * safeDt) % (Math.PI * 2);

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
          this.beginReturningToHero(mountX, mountY);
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
        this.spinAngleRad =
          (this.spinAngleRad + HAT_SPIN_RAD_PER_SEC * safeDt) % (Math.PI * 2);

        if (this.flightElapsedSec >= HAT_SAFETY_TIMEOUT_SEC) {
          didTimeoutRecall = true;
          didCatch = true;
          this.completeCatchToReady(mountX, mountY);
          break;
        }

        if (this.stateElapsedSec >= HAT_REMOTE_INTERACT_DURATION_SEC) {
          this.stateElapsedSec = 0;
          this.beginReturningToHero(mountX, mountY);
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
          this.hasPendingReturnCurve = false;
          this.beginReturningToHero(mountX, mountY);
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
          const steered = steerHatDeflectedReturnVelocity({
            currentVx: this.vx,
            currentVy: this.vy,
            hatX: this.x,
            hatY: this.y,
            mountX,
            mountY,
            returnSpeed: HAT_RETURN_SPEED,
            dt: safeDt,
            stateElapsedSec: this.stateElapsedSec,
            flightElapsedSec: this.flightElapsedSec,
            curveActive: this.returnCurveActive,
            fallbackDirX: -this.aimDirX,
            fallbackDirY: -this.aimDirY,
          });
          this.vx = steered.vx;
          this.vy = steered.vy;
          this.returnCurveActive = steered.curveActive;

          if (
            this.returnCurveActive &&
            this.stateElapsedSec <= HAT_RETURN_SLIDE_MAX_ELAPSED_SEC
          ) {
            const colliders = this.collectNearbyColliders(
              this.x,
              this.y,
              this.vx * safeDt,
              this.vy * safeDt,
            );
            const slid = resolveHatReturnWallSlide(
              this.x,
              this.y,
              this.vx,
              this.vy,
              safeDt,
              HAT_HITBOX_RADIUS,
              colliders,
            );
            this.vx = slid.vx;
            this.vy = slid.vy;
          }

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
      didDeflect,
      deflectX,
      deflectY,
      deflectNormalX,
      deflectNormalY,
      deflectSource,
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
      deflectionCount: this.deflectionCount,
      hasWallDeflected: this.hasWallDeflected,
      lastDeflectX: this.lastDeflectX,
      lastDeflectY: this.lastDeflectY,
      lastDeflectNormalX: this.lastDeflectNormalX,
      lastDeflectNormalY: this.lastDeflectNormalY,
      returnCurveActive: this.returnCurveActive,
    };
  }

  public getQaSnapshot(): QaHatSnapshot {
    return {
      state: this.state,
      x: sanitizeFinite(this.x, 0),
      y: sanitizeFinite(this.y, 0),
    };
  }

  private collectNearbyColliders(
    x: number,
    y: number,
    dx: number,
    dy: number,
  ): CollisionRect[] {
    this.scratchColliders.length = 0;
    const heroPads = this.hero.getSolidPads();
    for (let i = 0; i < heroPads.length; i += 1) {
      this.scratchColliders.push(heroPads[i]);
    }
    for (let i = 0; i < this.extraColliders.length; i += 1) {
      this.scratchColliders.push(this.extraColliders[i]);
    }
    if (this.tileCollisionProvider) {
      const margin = HAT_HITBOX_RADIUS + 16;
      const minX = Math.min(x, x + dx) - margin;
      const maxX = Math.max(x, x + dx) + margin;
      const minY = Math.min(y, y + dy) - margin;
      const maxY = Math.max(y, y + dy) + margin;
      this.tileCollisionProvider.querySolidRects(
        minX,
        minY,
        maxX,
        maxY,
        this.scratchColliders,
      );
    }
    return this.scratchColliders;
  }

  private recordWallDeflection(
    normalX: number,
    normalY: number,
    contactX: number,
    contactY: number,
    mountX: number,
    mountY: number,
  ): void {
    this.deflectionCount += 1;
    this.hasWallDeflected = true;
    this.lastDeflectX = contactX;
    this.lastDeflectY = contactY;
    this.lastDeflectNormalX = normalX;
    this.lastDeflectNormalY = normalY;

    const deflectedDir = computeHatDeflectedReturnDirection(
      this.aimDirX,
      this.aimDirY,
      normalX,
      normalY,
      this.x,
      this.y,
      mountX,
      mountY,
    );
    this.pendingReturnDirX = deflectedDir.x;
    this.pendingReturnDirY = deflectedDir.y;
    this.hasPendingReturnCurve = true;

    this.eventBus?.emit('audio:sfxRequested', {
      sfxId: 'hat_deflect',
      volume: 0.55,
    });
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

  private beginReturningToHero(mountX: number, mountY: number): void {
    if (this.hasPendingReturnCurve) {
      this.vx = this.pendingReturnDirX * HAT_RETURN_SPEED;
      this.vy = this.pendingReturnDirY * HAT_RETURN_SPEED;
      this.returnCurveActive = true;
      this.hasPendingReturnCurve = false;
      return;
    }
    this.returnCurveActive = false;
    this.aimVelocityTowardHero(mountX, mountY, HAT_RETURN_SPEED);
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
    this.hasPendingReturnCurve = false;
    this.returnCurveActive = false;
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
