import type { CollisionRect } from './CollisionSolver';

export const GROUND_JUMP_VELOCITY = -255;
export const GROUND_JUMP_EARLY_RELEASE_MULT = 0.48;
export const GROUND_COYOTE_TIME_SEC = 0.1;
export const GROUND_JUMP_BUFFER_SEC = 0.12;
export const GROUND_JUMP_GRAVITY = 720;
export const GROUND_JUMP_TERMINAL_VEL = 340;
export const GROUND_JUMP_AIR_STEER_ACCEL = 650;
export const GROUND_JUMP_AIR_BRAKE_DECEL = 320;
export const GROUND_JUMP_APEX_VY_THRESHOLD = 45;

const TIMER_EPSILON_SEC = 1e-5;

export interface GroundJumpPreStepInput {
  dt: number;
  wasGrounded: boolean;
  groundPad: CollisionRect | null;
  jumpHeld: boolean;
  downHeld: boolean;
  externalJumpBuffered: boolean;
  consumeExternalJumpBuffer?: () => void;
  vx: number;
  vy: number;
  steerX: number;
  walkMaxSpeed: number;
  takingOffWithThruster: boolean;
  canEngageFlight: boolean;
  thrustDirY: number;
}

export interface GroundJumpPreStepResult {
  vx: number;
  vy: number;
  didJump: boolean;
  didCoyoteJump: boolean;
  didDropThrough: boolean;
  dropThroughPadId: string | null;
  didEarlyReleaseCut: boolean;
  jumpArcActive: boolean;
  coyoteActive: boolean;
  breakoutToFlight: boolean;
  suppressGroundSnap: boolean;
  useJumpPhysics: boolean;
}

export interface GroundJumpPostStepInput {
  wasGrounded: boolean;
  groundedNow: boolean;
  groundPad: CollisionRect | null;
  hitCeiling: boolean;
  didJumpBeforeCollision: boolean;
  didDropThroughBeforeCollision: boolean;
  tookOffWithThruster: boolean;
  jumpHeld: boolean;
  downHeld: boolean;
  externalJumpBuffered: boolean;
  consumeExternalJumpBuffer?: () => void;
}

export interface GroundJumpPostStepResult {
  didBufferedJumpOnLanding: boolean;
  didDropThroughOnLanding: boolean;
  dropThroughPadId: string | null;
  vyOverride: number | null;
  groundedOverride: boolean | null;
  startedCoyoteWindow: boolean;
  jumpArcActive: boolean;
  coyoteTimerSec: number;
  jumpBufferTimerSec: number;
}

export interface GroundJumpSnapshot {
  coyoteTimerSec: number;
  jumpBufferTimerSec: number;
  jumpArcActive: boolean;
  jumpHeldFromTakeoff: boolean;
  earlyReleaseApplied: boolean;
}

function sanitizeFinite(value: number | undefined, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clampTimer(value: number): number {
  if (!Number.isFinite(value) || value <= TIMER_EPSILON_SEC) {
    return 0;
  }
  return value;
}

export function stepJumpAirHorizontalVelocity(
  vx: number,
  steerX: number,
  walkMaxSpeed: number,
  dt: number,
): number {
  const cleanVx = sanitizeFinite(vx, 0);
  const cleanSteer = sanitizeFinite(steerX, 0);
  const safeMax = Math.max(1, sanitizeFinite(walkMaxSpeed, 115));
  const safeDt = Math.max(0, sanitizeFinite(dt, 0));
  if (safeDt <= 0) {
    return cleanVx;
  }

  if (Math.abs(cleanSteer) <= 1e-4) {
    const decelStep = GROUND_JUMP_AIR_BRAKE_DECEL * safeDt;
    if (Math.abs(cleanVx) <= decelStep) {
      return 0;
    }
    return cleanVx - Math.sign(cleanVx) * decelStep;
  }

  const targetVx = cleanSteer * safeMax;
  const step = GROUND_JUMP_AIR_STEER_ACCEL * safeDt;
  if (cleanVx === 0 || Math.sign(cleanVx) === Math.sign(targetVx)) {
    if (Math.abs(cleanVx) < Math.abs(targetVx)) {
      const next = cleanVx + Math.sign(targetVx) * step;
      return Math.abs(next) >= Math.abs(targetVx) ? targetVx : next;
    }
    const gentleBleed = GROUND_JUMP_AIR_BRAKE_DECEL * 0.5 * safeDt;
    if (Math.abs(cleanVx) - gentleBleed <= Math.abs(targetVx)) {
      return targetVx;
    }
    return cleanVx - Math.sign(cleanVx) * gentleBleed;
  }

  const reverseStep = (GROUND_JUMP_AIR_STEER_ACCEL + GROUND_JUMP_AIR_BRAKE_DECEL) * safeDt;
  const delta = targetVx - cleanVx;
  if (Math.abs(delta) <= reverseStep) {
    return targetVx;
  }
  return cleanVx + Math.sign(delta) * reverseStep;
}

export class GroundJumpTracker {
  private coyoteTimerSec = 0;
  private jumpBufferTimerSec = 0;
  private jumpArcActive = false;
  private jumpHeldFromTakeoff = false;
  private earlyReleaseApplied = false;
  private prevJumpHeld = false;

  public reset(): void {
    this.coyoteTimerSec = 0;
    this.jumpBufferTimerSec = 0;
    this.jumpArcActive = false;
    this.jumpHeldFromTakeoff = false;
    this.earlyReleaseApplied = false;
    this.prevJumpHeld = false;
  }

  public cancelJumpArc(): void {
    this.jumpArcActive = false;
    this.jumpHeldFromTakeoff = false;
    this.earlyReleaseApplied = false;
  }

  public isJumpArcActive(): boolean {
    return this.jumpArcActive;
  }

  public getCoyoteTimerSec(): number {
    return this.coyoteTimerSec;
  }

  public getJumpBufferTimerSec(): number {
    return this.jumpBufferTimerSec;
  }

  public isHoldingJumpFromTakeoff(): boolean {
    return this.jumpHeldFromTakeoff;
  }

  public getSnapshot(): GroundJumpSnapshot {
    return {
      coyoteTimerSec: this.coyoteTimerSec,
      jumpBufferTimerSec: this.jumpBufferTimerSec,
      jumpArcActive: this.jumpArcActive,
      jumpHeldFromTakeoff: this.jumpHeldFromTakeoff,
      earlyReleaseApplied: this.earlyReleaseApplied,
    };
  }

  public preStep(input: GroundJumpPreStepInput): GroundJumpPreStepResult {
    const safeDt = Math.max(0, sanitizeFinite(input.dt, 0));
    let vx = sanitizeFinite(input.vx, 0);
    let vy = sanitizeFinite(input.vy, 0);

    const jumpHeld = Boolean(input.jumpHeld);
    const jumpJustPressed = jumpHeld && !this.prevJumpHeld;
    if (jumpJustPressed) {
      this.jumpBufferTimerSec = GROUND_JUMP_BUFFER_SEC;
    }
    if (!jumpHeld) {
      this.jumpHeldFromTakeoff = false;
    }
    this.prevJumpHeld = jumpHeld;

    const hasJumpRequest =
      jumpJustPressed ||
      this.jumpBufferTimerSec > 0 ||
      Boolean(input.externalJumpBuffered);

    let didJump = false;
    let didCoyoteJump = false;
    let didDropThrough = false;
    let dropThroughPadId: string | null = null;
    let didEarlyReleaseCut = false;
    let breakoutToFlight = false;

    if (input.wasGrounded) {
      if (input.takingOffWithThruster) {
        this.jumpArcActive = false;
        this.jumpHeldFromTakeoff = false;
        this.earlyReleaseApplied = false;
        this.coyoteTimerSec = 0;
      } else if (hasJumpRequest) {
        this.consumeBuffers(input.consumeExternalJumpBuffer);
        this.coyoteTimerSec = 0;
        if (input.downHeld && input.groundPad?.isOneWay) {
          didDropThrough = true;
          dropThroughPadId = input.groundPad.id ?? null;
          this.jumpArcActive = false;
          this.jumpHeldFromTakeoff = false;
          this.earlyReleaseApplied = false;
        } else {
          didJump = true;
          vy = GROUND_JUMP_VELOCITY;
          this.jumpArcActive = true;
          this.jumpHeldFromTakeoff = jumpHeld;
          this.earlyReleaseApplied = false;
        }
      } else {
        this.jumpArcActive = false;
        this.jumpHeldFromTakeoff = false;
        this.earlyReleaseApplied = false;
        this.coyoteTimerSec = GROUND_COYOTE_TIME_SEC;
      }
    } else {
      const inCoyoteWindow = this.coyoteTimerSec > 0;
      if (inCoyoteWindow) {
        if (input.canEngageFlight && input.thrustDirY < -0.05) {
          this.coyoteTimerSec = 0;
          this.jumpArcActive = false;
          this.jumpHeldFromTakeoff = false;
          breakoutToFlight = true;
        } else if (hasJumpRequest) {
          this.consumeBuffers(input.consumeExternalJumpBuffer);
          this.coyoteTimerSec = 0;
          didJump = true;
          didCoyoteJump = true;
          vy = GROUND_JUMP_VELOCITY;
          this.jumpArcActive = true;
          this.jumpHeldFromTakeoff = jumpHeld;
          this.earlyReleaseApplied = false;
        }
      } else if (this.jumpArcActive) {
        const wantsMidairThrust = input.thrustDirY < -0.05;
        const wantsMidairBoost = !this.jumpHeldFromTakeoff && jumpJustPressed;
        if (input.canEngageFlight && (wantsMidairThrust || wantsMidairBoost)) {
          this.jumpArcActive = false;
          this.jumpHeldFromTakeoff = false;
          breakoutToFlight = true;
        }
      }
    }

    const coyoteActiveNow = !input.wasGrounded && this.coyoteTimerSec > 0 && !didJump && !breakoutToFlight;
    const useJumpPhysics = (this.jumpArcActive || coyoteActiveNow) && !breakoutToFlight;

    if (useJumpPhysics && safeDt > 0) {
      if (
        this.jumpArcActive &&
        !didJump &&
        !jumpHeld &&
        vy < 0 &&
        !this.earlyReleaseApplied
      ) {
        vy *= GROUND_JUMP_EARLY_RELEASE_MULT;
        this.earlyReleaseApplied = true;
        didEarlyReleaseCut = true;
      }
      vx = stepJumpAirHorizontalVelocity(
        vx,
        input.steerX,
        input.walkMaxSpeed,
        safeDt,
      );
      vy = Math.min(GROUND_JUMP_TERMINAL_VEL, vy + GROUND_JUMP_GRAVITY * safeDt);
    }

    if (safeDt > 0) {
      if (!input.wasGrounded && this.coyoteTimerSec > 0) {
        this.coyoteTimerSec = clampTimer(this.coyoteTimerSec - safeDt);
      }
      if (this.jumpBufferTimerSec > 0) {
        this.jumpBufferTimerSec = clampTimer(this.jumpBufferTimerSec - safeDt);
      }
    }

    return {
      vx,
      vy,
      didJump,
      didCoyoteJump,
      didDropThrough,
      dropThroughPadId,
      didEarlyReleaseCut,
      jumpArcActive: this.jumpArcActive,
      coyoteActive: coyoteActiveNow,
      breakoutToFlight,
      suppressGroundSnap: didJump || didDropThrough || vy < 0,
      useJumpPhysics,
    };
  }

  public postStep(input: GroundJumpPostStepInput): GroundJumpPostStepResult {
    if (input.hitCeiling && this.jumpArcActive) {
      this.earlyReleaseApplied = true;
    }

    let didBufferedJumpOnLanding = false;
    let didDropThroughOnLanding = false;
    let dropThroughPadId: string | null = null;
    let vyOverride: number | null = null;
    let groundedOverride: boolean | null = null;
    let startedCoyoteWindow = false;

    if (input.groundedNow) {
      const landedCleanly =
        !input.didJumpBeforeCollision &&
        !input.didDropThroughBeforeCollision &&
        !input.tookOffWithThruster;
      const hasBufferedJump =
        this.jumpBufferTimerSec > 0 || Boolean(input.externalJumpBuffered);

      if (landedCleanly && hasBufferedJump) {
        this.consumeBuffers(input.consumeExternalJumpBuffer);
        this.coyoteTimerSec = 0;
        if (input.downHeld && input.groundPad?.isOneWay) {
          didDropThroughOnLanding = true;
          dropThroughPadId = input.groundPad.id ?? null;
          this.jumpArcActive = false;
          this.jumpHeldFromTakeoff = false;
          this.earlyReleaseApplied = false;
          groundedOverride = false;
        } else {
          didBufferedJumpOnLanding = true;
          vyOverride = GROUND_JUMP_VELOCITY;
          groundedOverride = false;
          this.jumpArcActive = true;
          this.jumpHeldFromTakeoff = input.jumpHeld;
          this.earlyReleaseApplied = false;
        }
      } else {
        this.jumpArcActive = false;
        this.jumpHeldFromTakeoff = false;
        this.earlyReleaseApplied = false;
        this.coyoteTimerSec = GROUND_COYOTE_TIME_SEC;
      }
    } else if (
      input.wasGrounded &&
      !input.didJumpBeforeCollision &&
      !input.didDropThroughBeforeCollision &&
      !input.tookOffWithThruster
    ) {
      this.coyoteTimerSec = GROUND_COYOTE_TIME_SEC;
      startedCoyoteWindow = true;
    }

    return {
      didBufferedJumpOnLanding,
      didDropThroughOnLanding,
      dropThroughPadId,
      vyOverride,
      groundedOverride,
      startedCoyoteWindow,
      jumpArcActive: this.jumpArcActive,
      coyoteTimerSec: this.coyoteTimerSec,
      jumpBufferTimerSec: this.jumpBufferTimerSec,
    };
  }

  private consumeBuffers(consumeExternal?: () => void): void {
    this.jumpBufferTimerSec = 0;
    consumeExternal?.();
  }
}

export function createGroundJumpTracker(): GroundJumpTracker {
  return new GroundJumpTracker();
}
