import type { Camera } from '../core/Camera';
import { engineEventBus } from '../core/EventBus';
import type { EventBus, UnsubscribeFn } from '../core/EventBus';
import { FIXED_TIMESTEP_SEC } from '../core/GameLoop';
import type { HeroEntity } from '../entities/HeroEntity';
import type { CollisionResult } from '../physics/CollisionSolver';
import type { PlayerControllerStepResult } from '../physics/PlayerController';
import { HERO_PALETTE } from '../render/HeroSpriteRenderer';
import { HERO_LANDING_DUST_COUNT, ParticlePool } from '../render/ParticlePool';

export const JUICE_LANDING_SQUASH_X = 1.22;
export const JUICE_LANDING_SQUASH_Y = 0.78;
export const JUICE_JUMP_STRETCH_X = 0.84;
export const JUICE_JUMP_STRETCH_Y = 1.18;
export const JUICE_SQUASH_STRETCH_MS = 140;
export const JUICE_SQUASH_STRETCH_SEC = JUICE_SQUASH_STRETCH_MS / 1000;

export const JUICE_HIT_STOP_MS = 50;
export const JUICE_HIT_STOP_SEC = JUICE_HIT_STOP_MS / 1000;
export const JUICE_HIT_STOP_FRAMES = 3;
export const JUICE_HIT_STOP_MAX_SEC = 0.25;

export const JUICE_SCREEN_SHAKE_AMPLITUDE_PX = 2.5;
export const JUICE_SCREEN_SHAKE_DURATION_MS = 160;
export const JUICE_SCREEN_SHAKE_DURATION_SEC = JUICE_SCREEN_SHAKE_DURATION_MS / 1000;

export const JUICE_HARD_LANDING_SHAKE_SPEED = 175;
export const JUICE_HEAVY_LANDING_SHAKE_SPEED = 240;
export const JUICE_LANDING_DUST_BASE_COUNT = HERO_LANDING_DUST_COUNT;
export const JUICE_LANDING_DUST_MAX_COUNT = 14;

const HIT_STOP_EPSILON_SEC = 1e-5;

export interface LandingShakeSpec {
  amplitudePx: number;
  durationSec: number;
}

export interface MovementJuiceOptions {
  hero?: HeroEntity | null;
  camera?: Camera | null;
  particlePool?: ParticlePool | null;
  eventBus?: EventBus | null;
}

export interface ImpactJuiceOptions {
  hitStopSec?: number;
  shakeAmplitudePx?: number;
  shakeDurationSec?: number;
  burstX?: number;
  burstY?: number;
  burstCount?: number;
}

export interface MovementJuiceStepResult {
  landingSquashTriggered: boolean;
  jumpStretchTriggered: boolean;
  wallBounceTriggered: boolean;
  shakeAmplitudePx: number;
  shakeDurationSec: number;
  particlesEmitted: number;
  hitStopActive: boolean;
}

export interface MovementJuiceSnapshot {
  hitStopActive: boolean;
  hitStopRemainingSec: number;
  hitStopRemainingMs: number;
  hitStopFramesRemaining: number;
  lastShakeAmplitudePx: number;
  lastShakeDurationSec: number;
  lastLandingImpactSpeed: number;
  landingDustBurstsTotal: number;
  totalHitStopTriggers: number;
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

export function computeLandingDustCount(
  impactSpeed: number,
  isStaminaFall = false,
): number {
  const speed = Math.max(0, sanitizeFinite(impactSpeed, 0));
  const extraFromSpeed =
    speed > 130 ? Math.round(clampValue((speed - 130) / 30, 0, 6)) : 0;
  const staminaBonus = isStaminaFall ? 2 : 0;
  return Math.max(
    JUICE_LANDING_DUST_BASE_COUNT,
    Math.min(
      JUICE_LANDING_DUST_MAX_COUNT,
      JUICE_LANDING_DUST_BASE_COUNT + extraFromSpeed + staminaBonus,
    ),
  );
}

export function computeLandingShakeAmplitude(
  impactSpeed: number,
  isStaminaFall = false,
): LandingShakeSpec {
  const speed = Math.max(0, sanitizeFinite(impactSpeed, 0));
  if (
    (isStaminaFall && speed >= 140) ||
    speed >= JUICE_HEAVY_LANDING_SHAKE_SPEED
  ) {
    return {
      amplitudePx: JUICE_SCREEN_SHAKE_AMPLITUDE_PX,
      durationSec: JUICE_SCREEN_SHAKE_DURATION_SEC,
    };
  }
  if (speed >= JUICE_HARD_LANDING_SHAKE_SPEED) {
    const t = clampValue(
      (speed - JUICE_HARD_LANDING_SHAKE_SPEED) /
        (JUICE_HEAVY_LANDING_SHAKE_SPEED - JUICE_HARD_LANDING_SHAKE_SPEED),
      0,
      1,
    );
    return {
      amplitudePx: Math.round((1.4 + t * 0.9) * 100) / 100,
      durationSec: Math.round((0.12 + t * 0.04) * 1000) / 1000,
    };
  }
  return { amplitudePx: 0, durationSec: 0 };
}

export class MovementJuice {
  private hero: HeroEntity | null;
  private camera: Camera | null;
  private particlePool: ParticlePool | null;
  private readonly eventBus: EventBus | null;
  private readonly unsubscribers: UnsubscribeFn[] = [];

  private hitStopRemainingSec = 0;
  private hitStopFramesRemaining = 0;
  private lastShakeAmplitudePx = 0;
  private lastShakeDurationSec = 0;
  private lastLandingImpactSpeed = 0;
  private landingDustBurstsTotal = 0;
  private totalHitStopTriggers = 0;

  constructor(options: MovementJuiceOptions = {}) {
    this.hero = options.hero ?? null;
    this.camera = options.camera ?? null;
    this.particlePool = options.particlePool ?? null;
    this.eventBus =
      options.eventBus === undefined ? engineEventBus : options.eventBus;
    this.bindEvents();
  }

  public attach(options: Omit<MovementJuiceOptions, 'eventBus'>): void {
    if (options.hero !== undefined) {
      this.hero = options.hero;
    }
    if (options.camera !== undefined) {
      this.camera = options.camera;
    }
    if (options.particlePool !== undefined) {
      this.particlePool = options.particlePool;
    }
  }

  public reset(): void {
    this.hitStopRemainingSec = 0;
    this.hitStopFramesRemaining = 0;
    this.lastShakeAmplitudePx = 0;
    this.lastShakeDurationSec = 0;
    this.lastLandingImpactSpeed = 0;
    this.landingDustBurstsTotal = 0;
    this.totalHitStopTriggers = 0;
  }

  public destroy(): void {
    while (this.unsubscribers.length > 0) {
      const unsub = this.unsubscribers.pop();
      unsub?.();
    }
    this.hero = null;
    this.camera = null;
    this.particlePool = null;
    this.reset();
  }

  public triggerHitStop(durationSec: number = JUICE_HIT_STOP_SEC): number {
    const safeDuration = clampValue(
      sanitizeFinite(durationSec, JUICE_HIT_STOP_SEC),
      0,
      JUICE_HIT_STOP_MAX_SEC,
    );
    if (safeDuration <= HIT_STOP_EPSILON_SEC) {
      return this.hitStopFramesRemaining;
    }
    this.hitStopRemainingSec = Math.max(this.hitStopRemainingSec, safeDuration);
    this.hitStopFramesRemaining = Math.max(
      1,
      Math.round(this.hitStopRemainingSec / FIXED_TIMESTEP_SEC),
    );
    this.totalHitStopTriggers += 1;
    return this.hitStopFramesRemaining;
  }

  public triggerHitStopFrames(frames: number = JUICE_HIT_STOP_FRAMES): number {
    const clampedFrames = Math.max(
      0,
      Math.min(15, Math.floor(sanitizeFinite(frames, JUICE_HIT_STOP_FRAMES))),
    );
    if (clampedFrames <= 0) {
      return this.hitStopFramesRemaining;
    }
    return this.triggerHitStop(clampedFrames * FIXED_TIMESTEP_SEC);
  }

  public isHitStopActive(): boolean {
    return (
      this.hitStopRemainingSec > HIT_STOP_EPSILON_SEC ||
      this.hitStopFramesRemaining > 0
    );
  }

  public getHitStopRemainingSec(): number {
    return this.hitStopRemainingSec;
  }

  public getHitStopRemainingMs(): number {
    return Math.round(this.hitStopRemainingSec * 1000 * 100) / 100;
  }

  public getHitStopFramesRemaining(): number {
    return this.hitStopFramesRemaining;
  }

  public consumeHitStopStep(dt: number = FIXED_TIMESTEP_SEC): boolean {
    if (
      this.hitStopRemainingSec <= HIT_STOP_EPSILON_SEC &&
      this.hitStopFramesRemaining <= 0
    ) {
      this.hitStopRemainingSec = 0;
      this.hitStopFramesRemaining = 0;
      return false;
    }

    const safeDt = clampValue(sanitizeFinite(dt, FIXED_TIMESTEP_SEC), 0, 0.1);
    if (safeDt > 0) {
      this.hitStopRemainingSec = Math.max(0, this.hitStopRemainingSec - safeDt);
      if (this.hitStopRemainingSec <= HIT_STOP_EPSILON_SEC) {
        this.hitStopRemainingSec = 0;
      }
      if (this.hitStopFramesRemaining > 0) {
        const ceilFrames = Math.ceil(
          (this.hitStopRemainingSec - HIT_STOP_EPSILON_SEC) / FIXED_TIMESTEP_SEC,
        );
        this.hitStopFramesRemaining = Math.max(
          this.hitStopRemainingSec > 0 ? 1 : 0,
          Math.min(this.hitStopFramesRemaining - 1, Math.max(0, ceilFrames)),
        );
        if (this.hitStopFramesRemaining === 0) {
          this.hitStopRemainingSec = 0;
        }
      }
    }
    return true;
  }

  public triggerScreenShake(
    amplitudePx: number = JUICE_SCREEN_SHAKE_AMPLITUDE_PX,
    durationSec: number = JUICE_SCREEN_SHAKE_DURATION_SEC,
  ): boolean {
    const safeAmp = Math.max(0, sanitizeFinite(amplitudePx, 0));
    const safeDur = Math.max(0.01, sanitizeFinite(durationSec, JUICE_SCREEN_SHAKE_DURATION_SEC));
    if (safeAmp <= 0) {
      return false;
    }
    this.lastShakeAmplitudePx = safeAmp;
    this.lastShakeDurationSec = safeDur;
    this.camera?.triggerShake(safeAmp, safeDur);
    return Boolean(this.camera);
  }

  public triggerImpact(options: ImpactJuiceOptions = {}): void {
    const hitStopSec =
      options.hitStopSec !== undefined ? options.hitStopSec : JUICE_HIT_STOP_SEC;
    const shakeAmp =
      options.shakeAmplitudePx !== undefined
        ? options.shakeAmplitudePx
        : JUICE_SCREEN_SHAKE_AMPLITUDE_PX;
    const shakeDur =
      options.shakeDurationSec !== undefined
        ? options.shakeDurationSec
        : JUICE_SCREEN_SHAKE_DURATION_SEC;

    if (hitStopSec > 0) {
      this.triggerHitStop(hitStopSec);
    }
    if (shakeAmp > 0) {
      this.triggerScreenShake(shakeAmp, shakeDur);
    }
    if (
      this.particlePool &&
      typeof options.burstX === 'number' &&
      typeof options.burstY === 'number'
    ) {
      const count = Math.max(1, Math.min(16, Math.floor(options.burstCount ?? 8)));
      this.emitImpactSparks(options.burstX, options.burstY, count);
    }
  }

  public emitImpactSparks(x: number, y: number, count = 8): number {
    if (!this.particlePool) {
      return 0;
    }
    const safeX = sanitizeFinite(x, 0);
    const safeY = sanitizeFinite(y, 0);
    const total = Math.max(1, Math.min(16, Math.floor(count)));
    for (let i = 0; i < total; i += 1) {
      const angle = (i / total) * Math.PI * 2 + (i % 2 === 0 ? 0.15 : -0.15);
      const speed = 42 + (i % 3) * 18;
      this.particlePool.spawn({
        kind: 'spark',
        shape: 'streak',
        x: safeX,
        y: safeY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        drag: 4.5,
        maxLifeSec: 0.18,
        sizeStart: 2,
        sizeEnd: 1,
        colorStart: HERO_PALETTE.flameCore,
        colorMid: HERO_PALETTE.flameGold,
        colorEnd: HERO_PALETTE.flameBoost,
        alphaStart: 0.96,
        alphaEnd: 0,
      });
    }
    return total;
  }

  public processPlayerStep(
    stepResult: PlayerControllerStepResult,
    collisionResult: CollisionResult | null = null,
    dt: number = FIXED_TIMESTEP_SEC,
  ): MovementJuiceStepResult {
    const hero = this.hero;
    const pool = this.particlePool;
    let landingSquashTriggered = false;
    let jumpStretchTriggered = false;
    let wallBounceTriggered = false;
    let shakeAmplitudePx = 0;
    let shakeDurationSec = 0;
    let particlesEmitted = 0;

    const didTakeoffJump = stepResult.didJump || stepResult.didBufferedJump;
    if (didTakeoffJump) {
      if (hero) {
        hero.triggerJumpStretch();
        jumpStretchTriggered = true;
      }
      if (hero && pool) {
        particlesEmitted += pool.emitHeroJumpTakeoffDust(hero);
      }
    } else if (stepResult.landed && !stepResult.didDropThrough) {
      if (hero) {
        hero.triggerLandingSquash();
        landingSquashTriggered = true;
      }
      const impactSpeed = Math.max(
        0,
        sanitizeFinite(collisionResult?.preImpactVy, 0),
      );
      this.lastLandingImpactSpeed = impactSpeed;
      const wasStaminaFall = stepResult.previousState === 'StaminaFall';

      if (hero && pool) {
        const dustCount = computeLandingDustCount(impactSpeed, wasStaminaFall);
        particlesEmitted += pool.emitHeroLandingDust(hero, dustCount);
        if (wasStaminaFall || impactSpeed >= JUICE_HEAVY_LANDING_SHAKE_SPEED) {
          particlesEmitted += this.emitHeavyLandingSidePlumes(hero);
        }
        this.landingDustBurstsTotal += 1;
      }

      const shake = computeLandingShakeAmplitude(impactSpeed, wasStaminaFall);
      if (shake.amplitudePx > 0) {
        this.triggerScreenShake(shake.amplitudePx, shake.durationSec);
        shakeAmplitudePx = shake.amplitudePx;
        shakeDurationSec = shake.durationSec;
      }
    }

    if (stepResult.didWallBounce) {
      wallBounceTriggered = true;
      if (hero && pool) {
        particlesEmitted += pool.emitHeroWallBounceDust(
          hero,
          stepResult.wallBounceDirection,
          stepResult.wallBounceContactX,
          stepResult.wallBounceContactY,
        );
      }
      this.triggerScreenShake(
        JUICE_SCREEN_SHAKE_AMPLITUDE_PX,
        JUICE_SCREEN_SHAKE_DURATION_SEC,
      );
      shakeAmplitudePx = JUICE_SCREEN_SHAKE_AMPLITUDE_PX;
      shakeDurationSec = JUICE_SCREEN_SHAKE_DURATION_SEC;
    }

    if (!stepResult.hitStopActive && hero && pool) {
      particlesEmitted += pool.emitHeroThrusterExhaust(hero, dt);
      particlesEmitted += pool.emitHeroAirBrakeMist(hero, dt);
      particlesEmitted += pool.emitHeroWallSlideDust(hero, dt);
      particlesEmitted += pool.emitHeroFootstepDust(hero, dt);
    }

    return {
      landingSquashTriggered,
      jumpStretchTriggered,
      wallBounceTriggered,
      shakeAmplitudePx,
      shakeDurationSec,
      particlesEmitted,
      hitStopActive: stepResult.hitStopActive || this.isHitStopActive(),
    };
  }

  public getSnapshot(): MovementJuiceSnapshot {
    return {
      hitStopActive: this.isHitStopActive(),
      hitStopRemainingSec: this.hitStopRemainingSec,
      hitStopRemainingMs: this.getHitStopRemainingMs(),
      hitStopFramesRemaining: this.hitStopFramesRemaining,
      lastShakeAmplitudePx: this.lastShakeAmplitudePx,
      lastShakeDurationSec: this.lastShakeDurationSec,
      lastLandingImpactSpeed: this.lastLandingImpactSpeed,
      landingDustBurstsTotal: this.landingDustBurstsTotal,
      totalHitStopTriggers: this.totalHitStopTriggers,
    };
  }

  private emitHeavyLandingSidePlumes(hero: HeroEntity): number {
    if (!this.particlePool) {
      return 0;
    }
    const bounds = hero.getHitboxBounds();
    for (let i = 0; i < 2; i += 1) {
      const side = i === 0 ? -1 : 1;
      this.particlePool.spawn({
        kind: 'dust',
        shape: 'streak',
        x: hero.x + side * 6,
        y: bounds.bottom - 1,
        vx: side * 44,
        vy: -16,
        ay: 55,
        drag: 3.4,
        maxLifeSec: 0.28,
        sizeStart: 2,
        sizeEnd: 1,
        colorStart: HERO_PALETTE.hatLight,
        colorMid: HERO_PALETTE.hatMid,
        colorEnd: HERO_PALETTE.hatShadow,
        alphaStart: 0.92,
        alphaEnd: 0,
      });
    }
    return 2;
  }

  private bindEvents(): void {
    if (!this.eventBus) {
      return;
    }
    this.unsubscribers.push(
      this.eventBus.on('combat:parry', () => {
        this.triggerImpact({
          hitStopSec: JUICE_HIT_STOP_SEC,
          shakeAmplitudePx: JUICE_SCREEN_SHAKE_AMPLITUDE_PX,
          shakeDurationSec: JUICE_SCREEN_SHAKE_DURATION_SEC,
          burstX: this.hero?.x,
          burstY: this.hero?.y,
          burstCount: 8,
        });
      }),
    );
    this.unsubscribers.push(
      this.eventBus.on('player:damaged', () => {
        this.hero?.triggerHitFlash(0.12);
        this.triggerImpact({
          hitStopSec: JUICE_HIT_STOP_SEC,
          shakeAmplitudePx: JUICE_SCREEN_SHAKE_AMPLITUDE_PX,
          shakeDurationSec: JUICE_SCREEN_SHAKE_DURATION_SEC,
        });
      }),
    );
  }
}

export function createMovementJuice(
  options?: MovementJuiceOptions,
): MovementJuice {
  return new MovementJuice(options);
}
