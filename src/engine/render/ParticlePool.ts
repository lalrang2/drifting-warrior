import type { PlayerMovementState } from '../../data/schemas';
import { HERO_SPRITE_OFFSET_Y } from '../entities/HeroEntity';
import type { HeroEntity } from '../entities/HeroEntity';
import type { WallContactSide } from '../physics/AirBrakeWallLogic';
import { HERO_PALETTE } from './HeroSpriteRenderer';

export const MAX_PARTICLE_POOL_SIZE = 240;
export const HERO_LEFT_NOZZLE_OFFSET_X = -8.5;
export const HERO_RIGHT_NOZZLE_OFFSET_X = 7.5;
export const HERO_NOZZLE_OFFSET_Y = 8;
export const HERO_FOOTSTEP_DUST_INTERVAL_SEC = 0.18;
export const HERO_JUMP_TAKEOFF_DUST_COUNT = 7;
export const HERO_LANDING_DUST_COUNT = 6;
export const HERO_AIR_BRAKE_MIST_INTERVAL_SEC = 0.045;
export const HERO_WALL_SLIDE_DUST_INTERVAL_SEC = 0.06;
export const HERO_WALL_BOUNCE_DUST_COUNT = 10;

export type ParticleKind =
  | 'thrusterFlame'
  | 'boostFlare'
  | 'sputterSmoke'
  | 'airBrakeMist'
  | 'dust'
  | 'spark'
  | 'ambient';

export type ParticleShape = 'square' | 'streak';

export interface Particle {
  active: boolean;
  kind: ParticleKind;
  shape: ParticleShape;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ax: number;
  ay: number;
  drag: number;
  lifeSec: number;
  maxLifeSec: number;
  sizeStart: number;
  sizeEnd: number;
  colorStart: string;
  colorMid: string;
  colorEnd: string;
  alphaStart: number;
  alphaEnd: number;
}

export interface ParticleSpawnOptions {
  kind: ParticleKind;
  shape?: ParticleShape;
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  ax?: number;
  ay?: number;
  drag?: number;
  maxLifeSec: number;
  sizeStart?: number;
  sizeEnd?: number;
  colorStart: string;
  colorMid?: string;
  colorEnd?: string;
  alphaStart?: number;
  alphaEnd?: number;
}

export interface ParticlePoolSnapshot {
  activeCount: number;
  capacity: number;
  thrusterFlameCount: number;
  boostFlareCount: number;
  sputterSmokeCount: number;
  airBrakeMistCount: number;
  dustCount: number;
}

export interface HeroNozzlePositions {
  left: { x: number; y: number };
  right: { x: number; y: number };
}

function clampValue(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return value < min ? min : value > max ? max : value;
}

function sanitizeFinite(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function createEmptyParticle(): Particle {
  return {
    active: false,
    kind: 'thrusterFlame',
    shape: 'square',
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    ax: 0,
    ay: 0,
    drag: 0,
    lifeSec: 0,
    maxLifeSec: 0.2,
    sizeStart: 1,
    sizeEnd: 1,
    colorStart: HERO_PALETTE.flameGold,
    colorMid: HERO_PALETTE.flameTip,
    colorEnd: HERO_PALETTE.nozzleShadow,
    alphaStart: 1,
    alphaEnd: 0,
  };
}

export function computeHeroNozzlePositions(hero: HeroEntity): HeroNozzlePositions {
  const render = hero.getRenderState();
  const centerX = sanitizeFinite(hero.x, 0);
  const centerY = sanitizeFinite(hero.y, 0) + HERO_SPRITE_OFFSET_Y;
  const cos = Math.cos(render.tiltRad);
  const sin = Math.sin(render.tiltRad);

  const lx = HERO_LEFT_NOZZLE_OFFSET_X * render.scaleX;
  const rx = HERO_RIGHT_NOZZLE_OFFSET_X * render.scaleX;
  const ny = HERO_NOZZLE_OFFSET_Y * render.scaleY;

  return {
    left: {
      x: centerX + lx * cos - ny * sin,
      y: centerY + lx * sin + ny * cos,
    },
    right: {
      x: centerX + rx * cos - ny * sin,
      y: centerY + rx * sin + ny * cos,
    },
  };
}

function resolveExhaustEmissionRate(
  state: PlayerMovementState,
  isStaminaLocked: boolean,
): number {
  switch (state) {
    case 'AirborneBoost':
    case 'AirDash':
      return 96;
    case 'AirborneThrust':
      return 56;
    case 'StaminaFall':
      return 36;
    case 'AirborneDrift':
      return isStaminaLocked ? 22 : 12;
    default:
      return 0;
  }
}

export class ParticlePool {
  private readonly capacity: number;
  private readonly particles: Particle[];
  private activeCount = 0;
  private prngState = 0x9e3779b9;
  private exhaustAccumulatorSec = 0;
  private exhaustStepCounter = 0;
  private nozzleToggle = 0;
  private lastExhaustState: PlayerMovementState | null = null;
  private footstepAccumulatorSec = 0;
  private airBrakeAccumulatorSec = 0;
  private airBrakeStepCounter = 0;
  private lastAirBrakeActive = false;
  private wallSlideAccumulatorSec = 0;
  private wallSlideStepCounter = 0;
  private lastWallSlideActive = false;

  constructor(capacity = MAX_PARTICLE_POOL_SIZE) {
    const clamped = Math.max(1, Math.min(MAX_PARTICLE_POOL_SIZE, Math.floor(capacity)));
    this.capacity = clamped;
    this.particles = Array.from({ length: clamped }, () => createEmptyParticle());
  }

  public getCapacity(): number {
    return this.capacity;
  }

  public getActiveCount(): number {
    return this.activeCount;
  }

  public clear(): void {
    for (let i = 0; i < this.activeCount; i += 1) {
      this.particles[i].active = false;
    }
    this.activeCount = 0;
    this.exhaustAccumulatorSec = 0;
    this.exhaustStepCounter = 0;
    this.nozzleToggle = 0;
    this.lastExhaustState = null;
    this.footstepAccumulatorSec = 0;
    this.airBrakeAccumulatorSec = 0;
    this.airBrakeStepCounter = 0;
    this.lastAirBrakeActive = false;
    this.wallSlideAccumulatorSec = 0;
    this.wallSlideStepCounter = 0;
    this.lastWallSlideActive = false;
  }

  public spawn(options: ParticleSpawnOptions): Particle {
    let targetIndex: number;
    if (this.activeCount < this.capacity) {
      targetIndex = this.activeCount;
      this.activeCount += 1;
    } else {
      targetIndex = this.findEvictionIndex();
    }

    const p = this.particles[targetIndex];
    const colorStart = options.colorStart;
    const colorMid = options.colorMid ?? colorStart;
    const colorEnd = options.colorEnd ?? colorMid;
    const sizeStart = Math.max(1, Math.round(sanitizeFinite(options.sizeStart, 1)));
    const sizeEnd = Math.max(1, Math.round(sanitizeFinite(options.sizeEnd, sizeStart)));

    p.active = true;
    p.kind = options.kind;
    p.shape = options.shape ?? 'square';
    p.x = sanitizeFinite(options.x, 0);
    p.y = sanitizeFinite(options.y, 0);
    p.vx = sanitizeFinite(options.vx, 0);
    p.vy = sanitizeFinite(options.vy, 0);
    p.ax = sanitizeFinite(options.ax, 0);
    p.ay = sanitizeFinite(options.ay, 0);
    p.drag = Math.max(0, sanitizeFinite(options.drag, 0));
    p.lifeSec = 0;
    p.maxLifeSec = Math.max(0.03, sanitizeFinite(options.maxLifeSec, 0.2));
    p.sizeStart = sizeStart;
    p.sizeEnd = sizeEnd;
    p.colorStart = colorStart;
    p.colorMid = colorMid;
    p.colorEnd = colorEnd;
    p.alphaStart = clampValue(sanitizeFinite(options.alphaStart, 1), 0, 1);
    p.alphaEnd = clampValue(sanitizeFinite(options.alphaEnd, 0), 0, 1);
    return p;
  }

  public emitDustBurst(x: number, y: number, count = HERO_LANDING_DUST_COUNT): number {
    const total = Math.max(1, Math.min(24, Math.floor(count)));
    for (let i = 0; i < total; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const speed = 18 + this.nextUnit() * 34;
      this.spawn({
        kind: 'dust',
        x: x + side * (2 + this.nextUnit() * 4),
        y: y - this.nextUnit() * 2,
        vx: side * speed,
        vy: -10 - this.nextUnit() * 22,
        ay: 65,
        drag: 3.8,
        maxLifeSec: 0.24 + this.nextUnit() * 0.14,
        sizeStart: i % 3 === 0 ? 2 : 1,
        sizeEnd: 1,
        colorStart: HERO_PALETTE.hatLight,
        colorMid: HERO_PALETTE.hatShadow,
        colorEnd: HERO_PALETTE.nozzleMid,
        alphaStart: 0.9,
        alphaEnd: 0,
      });
    }
    return total;
  }

  public emitHeroJumpTakeoffDust(
    hero: HeroEntity,
    count = HERO_JUMP_TAKEOFF_DUST_COUNT,
  ): number {
    const bounds = hero.getHitboxBounds();
    const total = Math.max(1, Math.min(16, Math.floor(count)));
    const carryVx = clampValue(hero.vx * 0.18, -22, 22);
    for (let i = 0; i < total; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const spreadSpeed = 20 + this.nextUnit() * 30;
      this.spawn({
        kind: 'dust',
        x: hero.x + side * (1.5 + this.nextUnit() * 4.5),
        y: bounds.bottom - 1 - this.nextUnit() * 1.5,
        vx: side * spreadSpeed - carryVx,
        vy: -14 - this.nextUnit() * 20,
        ay: 75,
        drag: 4.2,
        maxLifeSec: 0.2 + this.nextUnit() * 0.12,
        sizeStart: i % 3 === 0 ? 2 : 1,
        sizeEnd: 1,
        colorStart: HERO_PALETTE.hatLight,
        colorMid: HERO_PALETTE.hatShadow,
        colorEnd: HERO_PALETTE.nozzleMid,
        alphaStart: 0.88,
        alphaEnd: 0,
      });
    }
    return total;
  }

  public emitHeroLandingDust(
    hero: HeroEntity,
    count = HERO_LANDING_DUST_COUNT,
  ): number {
    const bounds = hero.getHitboxBounds();
    return this.emitDustBurst(hero.x, bounds.bottom, count);
  }

  public emitHeroAirBrakeMist(hero: HeroEntity, dt: number): number {
    if (hero.grounded || hero.state !== 'AirBrake') {
      this.airBrakeAccumulatorSec = 0;
      this.lastAirBrakeActive = false;
      return 0;
    }
    const safeDt = clampValue(sanitizeFinite(dt, 0), 0, 0.1);
    if (safeDt <= 0) {
      return 0;
    }
    if (!this.lastAirBrakeActive) {
      this.airBrakeAccumulatorSec = Math.max(
        this.airBrakeAccumulatorSec,
        HERO_AIR_BRAKE_MIST_INTERVAL_SEC,
      );
      this.lastAirBrakeActive = true;
    }
    this.airBrakeAccumulatorSec = Math.min(0.18, this.airBrakeAccumulatorSec + safeDt);
    if (this.airBrakeAccumulatorSec < HERO_AIR_BRAKE_MIST_INTERVAL_SEC) {
      return 0;
    }

    const nozzles = computeHeroNozzlePositions(hero);
    const speed = Math.hypot(hero.vx, hero.vy);
    const opposeX = clampValue(-hero.vx * 0.12, -20, 20);
    const opposeY = clampValue(-hero.vy * 0.1, -14, 14);
    let spawned = 0;

    while (this.airBrakeAccumulatorSec >= HERO_AIR_BRAKE_MIST_INTERVAL_SEC) {
      this.airBrakeAccumulatorSec -= HERO_AIR_BRAKE_MIST_INTERVAL_SEC;
      this.airBrakeStepCounter += 1;
      const side = (this.airBrakeStepCounter & 1) === 0 ? -1 : 1;
      const origin = side === -1 ? nozzles.left : nozzles.right;
      const outSpeed = 16 + this.nextUnit() * 18;
      const isStreak = speed > 45 && this.airBrakeStepCounter % 3 === 0;
      this.spawn({
        kind: 'airBrakeMist',
        shape: isStreak ? 'streak' : 'square',
        x: origin.x + (this.nextUnit() - 0.5) * 2.5,
        y: origin.y - 2 + (this.nextUnit() - 0.5) * 3,
        vx: side * outSpeed + opposeX,
        vy: opposeY + (this.nextUnit() - 0.5) * 14 - 4,
        ay: -8,
        drag: 5.5,
        maxLifeSec: 0.18 + this.nextUnit() * 0.1,
        sizeStart: this.airBrakeStepCounter % 2 === 0 ? 2 : 1,
        sizeEnd: 1,
        colorStart: HERO_PALETTE.hatBandLight,
        colorMid: HERO_PALETTE.hatLight,
        colorEnd: HERO_PALETTE.bodyShadow,
        alphaStart: 0.85,
        alphaEnd: 0,
      });
      spawned += 1;
    }

    return spawned;
  }

  public emitHeroWallSlideDust(hero: HeroEntity, dt: number): number {
    const render = hero.getRenderState();
    const wallSide = render.wallContactSide;
    if (hero.grounded || hero.state !== 'WallSlide' || wallSide === 0) {
      this.wallSlideAccumulatorSec = 0;
      this.lastWallSlideActive = false;
      return 0;
    }
    const safeDt = clampValue(sanitizeFinite(dt, 0), 0, 0.1);
    if (safeDt <= 0) {
      return 0;
    }
    if (!this.lastWallSlideActive) {
      this.wallSlideAccumulatorSec = Math.max(
        this.wallSlideAccumulatorSec,
        HERO_WALL_SLIDE_DUST_INTERVAL_SEC,
      );
      this.lastWallSlideActive = true;
    }
    this.wallSlideAccumulatorSec = Math.min(0.2, this.wallSlideAccumulatorSec + safeDt);
    if (this.wallSlideAccumulatorSec < HERO_WALL_SLIDE_DUST_INTERVAL_SEC) {
      return 0;
    }

    const bounds = hero.getHitboxBounds();
    const contactX = wallSide === 1 ? bounds.right : bounds.left;
    let spawned = 0;

    while (this.wallSlideAccumulatorSec >= HERO_WALL_SLIDE_DUST_INTERVAL_SEC) {
      this.wallSlideAccumulatorSec -= HERO_WALL_SLIDE_DUST_INTERVAL_SEC;
      this.wallSlideStepCounter += 1;
      const pushAway = 10 + this.nextUnit() * 18;
      this.spawn({
        kind: 'dust',
        shape: 'square',
        x: contactX - wallSide * (0.5 + this.nextUnit() * 1.5),
        y: hero.y - 2 + this.nextUnit() * 8,
        vx: -wallSide * pushAway,
        vy: -14 - this.nextUnit() * 18,
        ay: 36,
        drag: 3.6,
        maxLifeSec: 0.22 + this.nextUnit() * 0.1,
        sizeStart: this.wallSlideStepCounter % 3 === 0 ? 2 : 1,
        sizeEnd: 1,
        colorStart: HERO_PALETTE.hatLight,
        colorMid: HERO_PALETTE.hatShadow,
        colorEnd: HERO_PALETTE.nozzleMid,
        alphaStart: 0.88,
        alphaEnd: 0,
      });
      spawned += 1;
    }

    return spawned;
  }

  public emitHeroWallBounceDust(
    hero: HeroEntity,
    bounceDirection: WallContactSide,
    contactX?: number,
    contactY?: number,
    count = HERO_WALL_BOUNCE_DUST_COUNT,
  ): number {
    const bounds = hero.getHitboxBounds();
    const awayDir = bounceDirection === 0 ? (hero.facing === 1 ? -1 : 1) : bounceDirection;
    const originX =
      typeof contactX === 'number' && Number.isFinite(contactX)
        ? contactX
        : awayDir === 1
          ? bounds.left
          : bounds.right;
    const originY =
      typeof contactY === 'number' && Number.isFinite(contactY)
        ? contactY
        : hero.y;
    const total = Math.max(1, Math.min(20, Math.floor(count)));

    for (let i = 0; i < total; i += 1) {
      const isSpark = i < 3;
      const verticalSign = i % 2 === 0 ? -1 : 1;
      const outSpeed = isSpark ? 36 + this.nextUnit() * 28 : 20 + this.nextUnit() * 34;
      const spreadVy = verticalSign * (10 + this.nextUnit() * 26) - 6;
      this.spawn({
        kind: isSpark ? 'spark' : 'dust',
        shape: isSpark ? 'streak' : 'square',
        x: originX + awayDir * (1 + this.nextUnit() * 2),
        y: originY + (this.nextUnit() - 0.5) * 10,
        vx: awayDir * outSpeed,
        vy: spreadVy,
        ay: isSpark ? 28 : 68,
        drag: isSpark ? 4.2 : 3.6,
        maxLifeSec: (isSpark ? 0.16 : 0.24) + this.nextUnit() * 0.12,
        sizeStart: isSpark || i % 3 === 0 ? 2 : 1,
        sizeEnd: 1,
        colorStart: isSpark ? HERO_PALETTE.flameCore : HERO_PALETTE.hatLight,
        colorMid: isSpark ? HERO_PALETTE.hatBandLight : HERO_PALETTE.hatShadow,
        colorEnd: isSpark ? HERO_PALETTE.bodyShadow : HERO_PALETTE.nozzleMid,
        alphaStart: 0.94,
        alphaEnd: 0,
      });
    }
    return total;
  }

  public emitHeroFootstepDust(hero: HeroEntity, dt: number): number {
    if (!hero.grounded || hero.state !== 'GroundWalk' || Math.abs(hero.vx) <= 25) {
      this.footstepAccumulatorSec = 0;
      return 0;
    }
    const safeDt = clampValue(sanitizeFinite(dt, 0), 0, 0.1);
    if (safeDt <= 0) {
      return 0;
    }
    this.footstepAccumulatorSec += safeDt;
    if (this.footstepAccumulatorSec < HERO_FOOTSTEP_DUST_INTERVAL_SEC) {
      return 0;
    }
    const bounds = hero.getHitboxBounds();
    const moveDir = Math.sign(hero.vx) || hero.facing;
    let spawned = 0;
    while (this.footstepAccumulatorSec >= HERO_FOOTSTEP_DUST_INTERVAL_SEC) {
      this.footstepAccumulatorSec -= HERO_FOOTSTEP_DUST_INTERVAL_SEC;
      for (let i = 0; i < 2; i += 1) {
        this.spawn({
          kind: 'dust',
          x: hero.x - moveDir * (3 + this.nextUnit() * 3),
          y: bounds.bottom - 1 - this.nextUnit(),
          vx: -moveDir * (12 + this.nextUnit() * 14),
          vy: -8 - this.nextUnit() * 10,
          ay: 55,
          drag: 4.5,
          maxLifeSec: 0.18 + this.nextUnit() * 0.08,
          sizeStart: i === 0 ? 2 : 1,
          sizeEnd: 1,
          colorStart: HERO_PALETTE.hatLight,
          colorMid: HERO_PALETTE.hatShadow,
          colorEnd: HERO_PALETTE.nozzleMid,
          alphaStart: 0.75,
          alphaEnd: 0,
        });
        spawned += 1;
      }
    }
    return spawned;
  }

  public emitHeroThrusterExhaust(hero: HeroEntity, dt: number): number {
    if (hero.grounded || hero.state === 'GroundJump') {
      this.exhaustAccumulatorSec = 0;
      this.lastExhaustState = hero.state;
      return 0;
    }

    const rate = resolveExhaustEmissionRate(hero.state, hero.isStaminaLocked);
    if (rate <= 0) {
      this.exhaustAccumulatorSec = 0;
      this.lastExhaustState = hero.state;
      return 0;
    }

    const safeDt = clampValue(sanitizeFinite(dt, 0), 0, 0.1);
    if (safeDt <= 0) {
      return 0;
    }

    const intervalSec = 1 / rate;
    if (this.lastExhaustState !== hero.state) {
      if (
        hero.state === 'AirborneThrust' ||
        hero.state === 'AirborneBoost' ||
        hero.state === 'AirDash' ||
        hero.state === 'StaminaFall'
      ) {
        this.exhaustAccumulatorSec = Math.max(this.exhaustAccumulatorSec, intervalSec);
      }
      this.lastExhaustState = hero.state;
    }

    this.exhaustAccumulatorSec = Math.min(0.2, this.exhaustAccumulatorSec + safeDt);
    if (this.exhaustAccumulatorSec < intervalSec) {
      return 0;
    }

    const nozzles = computeHeroNozzlePositions(hero);
    const thrust = hero.getThrustDirection();
    const thrustMag = Math.hypot(thrust.x, thrust.y);
    let dirX = 0;
    let dirY = 1;
    if (thrustMag > 0.05) {
      const rawX = -thrust.x;
      const rawY = -thrust.y * 0.85 + 0.35;
      const norm = Math.hypot(rawX, rawY) || 1;
      dirX = rawX / norm;
      dirY = rawY / norm;
    } else {
      const driftX = clampValue(-hero.vx * 0.0028, -0.4, 0.4);
      const norm = Math.hypot(driftX, 1) || 1;
      dirX = driftX / norm;
      dirY = 1 / norm;
    }

    let spawned = 0;
    while (this.exhaustAccumulatorSec >= intervalSec) {
      this.exhaustAccumulatorSec -= intervalSec;
      this.exhaustStepCounter += 1;
      const useLeft = (this.nozzleToggle & 1) === 0;
      this.nozzleToggle += 1;
      const origin = useLeft ? nozzles.left : nozzles.right;
      const jitterX = (this.nextUnit() - 0.5) * 2.2;
      const jitterY = (this.nextUnit() - 0.5) * 1.4;
      const spreadX = (this.nextUnit() - 0.5) * 26;
      const spreadY = (this.nextUnit() - 0.5) * 18;

      if (hero.state === 'AirborneBoost' || hero.state === 'AirDash') {
        const speed = 64 + this.nextUnit() * 34;
        const isTealPrimary = (this.exhaustStepCounter & 1) === 0;
        this.spawn({
          kind: 'boostFlare',
          shape: this.exhaustStepCounter % 3 === 0 ? 'streak' : 'square',
          x: origin.x + jitterX,
          y: origin.y + jitterY,
          vx: dirX * speed + hero.vx * 0.25 + spreadX,
          vy: dirY * speed + hero.vy * 0.25 + spreadY,
          ay: 18,
          drag: 3.4,
          maxLifeSec: 0.24 + this.nextUnit() * 0.1,
          sizeStart: this.exhaustStepCounter % 4 === 0 ? 3 : 2,
          sizeEnd: 1,
          colorStart: isTealPrimary ? HERO_PALETTE.flameCore : HERO_PALETTE.flameGold,
          colorMid: HERO_PALETTE.flameBoost,
          colorEnd: isTealPrimary ? HERO_PALETTE.bodyShadow : HERO_PALETTE.flameTip,
          alphaStart: 0.98,
          alphaEnd: 0,
        });
        spawned += 1;

        if (this.exhaustStepCounter % 3 === 0) {
          const altOrigin = useLeft ? nozzles.right : nozzles.left;
          this.spawn({
            kind: 'boostFlare',
            shape: 'streak',
            x: altOrigin.x + (this.nextUnit() - 0.5) * 2,
            y: altOrigin.y,
            vx: dirX * (speed * 0.88) + hero.vx * 0.2 + (this.nextUnit() - 0.5) * 34,
            vy: dirY * (speed * 0.88) + hero.vy * 0.2 + (this.nextUnit() - 0.5) * 22,
            ay: 12,
            drag: 2.8,
            maxLifeSec: 0.2 + this.nextUnit() * 0.08,
            sizeStart: 2,
            sizeEnd: 1,
            colorStart: HERO_PALETTE.hatBandLight,
            colorMid: HERO_PALETTE.flameGold,
            colorEnd: HERO_PALETTE.flameBoost,
            alphaStart: 0.92,
            alphaEnd: 0,
          });
          spawned += 1;
        }
      } else if (hero.state === 'AirborneThrust') {
        const speed = 44 + this.nextUnit() * 24;
        const lowStaminaSputter = hero.stamina < 25 && this.exhaustStepCounter % 3 === 0;
        this.spawn({
          kind: lowStaminaSputter ? 'sputterSmoke' : 'thrusterFlame',
          shape: 'square',
          x: origin.x + jitterX,
          y: origin.y + jitterY,
          vx: dirX * speed + hero.vx * 0.2 + spreadX * 0.75,
          vy: dirY * speed + hero.vy * 0.2 + spreadY * 0.75,
          ay: lowStaminaSputter ? -14 : 24,
          drag: 3.6,
          maxLifeSec: 0.18 + this.nextUnit() * 0.1,
          sizeStart: 2,
          sizeEnd: 1,
          colorStart: lowStaminaSputter ? HERO_PALETTE.eyeAmber : HERO_PALETTE.flameCore,
          colorMid: lowStaminaSputter ? HERO_PALETTE.flameTip : HERO_PALETTE.flameGold,
          colorEnd: lowStaminaSputter ? HERO_PALETTE.nozzleMid : HERO_PALETTE.flameTip,
          alphaStart: 0.95,
          alphaEnd: 0,
        });
        spawned += 1;
      } else if (hero.state === 'StaminaFall') {
        const isEmber = this.exhaustStepCounter % 5 === 0;
        const puffSize = this.exhaustStepCounter % 3 === 0 ? 3 : 2;
        this.spawn({
          kind: 'sputterSmoke',
          shape: 'square',
          x: origin.x + jitterX,
          y: origin.y + jitterY,
          vx: (this.nextUnit() - 0.5) * 32 + hero.vx * 0.16,
          vy: -24 - this.nextUnit() * 22 + hero.vy * 0.18,
          ay: -22,
          drag: 2.5,
          maxLifeSec: isEmber ? 0.2 : 0.34 + this.nextUnit() * 0.14,
          sizeStart: isEmber ? 1 : puffSize,
          sizeEnd: 1,
          colorStart: isEmber ? HERO_PALETTE.flameTip : HERO_PALETTE.nozzleLight,
          colorMid: isEmber ? HERO_PALETTE.flameGold : HERO_PALETTE.nozzleMid,
          colorEnd: HERO_PALETTE.nozzleShadow,
          alphaStart: isEmber ? 0.92 : 0.82,
          alphaEnd: 0,
        });
        spawned += 1;
      } else {
        const isLocked = hero.isStaminaLocked;
        this.spawn({
          kind: isLocked ? 'sputterSmoke' : 'thrusterFlame',
          shape: 'square',
          x: origin.x + jitterX,
          y: origin.y + jitterY,
          vx: dirX * 18 + hero.vx * 0.15 + (this.nextUnit() - 0.5) * 14,
          vy: (isLocked ? -16 : dirY * 22) + hero.vy * 0.15,
          ay: isLocked ? -12 : 16,
          drag: 3.2,
          maxLifeSec: 0.14 + this.nextUnit() * 0.08,
          sizeStart: 1,
          sizeEnd: 1,
          colorStart: isLocked ? HERO_PALETTE.nozzleLight : HERO_PALETTE.flameGold,
          colorMid: isLocked ? HERO_PALETTE.nozzleMid : HERO_PALETTE.flameTip,
          colorEnd: HERO_PALETTE.nozzleShadow,
          alphaStart: 0.7,
          alphaEnd: 0,
        });
        spawned += 1;
      }
    }

    return spawned;
  }

  public update(dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0 || this.activeCount === 0) {
      return;
    }
    const safeDt = Math.min(dt, 0.1);

    for (let i = this.activeCount - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.lifeSec += safeDt;
      if (p.lifeSec >= p.maxLifeSec) {
        p.active = false;
        const lastIndex = this.activeCount - 1;
        if (i !== lastIndex) {
          this.particles[i] = this.particles[lastIndex];
          this.particles[lastIndex] = p;
        }
        this.activeCount = lastIndex;
        continue;
      }

      const damp = p.drag > 0 ? Math.max(0, 1 - p.drag * safeDt) : 1;
      p.vx = (p.vx + p.ax * safeDt) * damp;
      p.vy = (p.vy + p.ay * safeDt) * damp;
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    if (this.activeCount === 0) {
      return;
    }
    ctx.save();
    ctx.imageSmoothingEnabled = false;

    for (let i = 0; i < this.activeCount; i += 1) {
      const p = this.particles[i];
      const t = clampValue(p.lifeSec / p.maxLifeSec, 0, 1);
      const alpha = clampValue(p.alphaStart + (p.alphaEnd - p.alphaStart) * t, 0, 1);
      if (alpha <= 0.02) {
        continue;
      }

      const color =
        t < 0.35 ? p.colorStart : t < 0.72 ? p.colorMid : p.colorEnd;
      const size = Math.max(
        1,
        Math.round(p.sizeStart + (p.sizeEnd - p.sizeStart) * t),
      );
      const drawX = Math.round(p.x - size * 0.5);
      const drawY = Math.round(p.y - size * 0.5);

      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.fillRect(drawX, drawY, size, size);

      if (p.shape === 'streak' && t < 0.6) {
        const trailX = Math.round(p.x - Math.sign(p.vx) * size);
        const trailY = Math.round(p.y - Math.sign(p.vy) * size);
        ctx.fillRect(trailX, trailY, 1, 1);
      }
    }

    ctx.restore();
  }

  public getSnapshot(): ParticlePoolSnapshot {
    let thrusterFlameCount = 0;
    let boostFlareCount = 0;
    let sputterSmokeCount = 0;
    let airBrakeMistCount = 0;
    let dustCount = 0;

    for (let i = 0; i < this.activeCount; i += 1) {
      const kind = this.particles[i].kind;
      if (kind === 'thrusterFlame') {
        thrusterFlameCount += 1;
      } else if (kind === 'boostFlare') {
        boostFlareCount += 1;
      } else if (kind === 'sputterSmoke') {
        sputterSmokeCount += 1;
      } else if (kind === 'airBrakeMist') {
        airBrakeMistCount += 1;
      } else if (kind === 'dust') {
        dustCount += 1;
      }
    }

    return {
      activeCount: this.activeCount,
      capacity: this.capacity,
      thrusterFlameCount,
      boostFlareCount,
      sputterSmokeCount,
      airBrakeMistCount,
      dustCount,
    };
  }

  private findEvictionIndex(): number {
    let bestIndex = 0;
    let bestScore = -1;
    for (let i = 0; i < this.activeCount; i += 1) {
      const p = this.particles[i];
      const progress = p.lifeSec / p.maxLifeSec;
      const score = p.kind === 'ambient' ? 2 + progress : progress;
      if (score > bestScore) {
        bestScore = score;
        bestIndex = i;
      }
    }
    return bestIndex;
  }

  private nextUnit(): number {
    let x = this.prngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.prngState = x >>> 0;
    return (this.prngState & 0xfffffff) / 0x10000000;
  }
}

export function createParticlePool(capacity?: number): ParticlePool {
  return new ParticlePool(capacity);
}
