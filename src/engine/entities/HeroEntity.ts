import type { PlayerMovementState } from '../../data/schemas';
import type { HudPlayerSnapshot } from '../../state/types';
import { TILE_SIZE, VIRTUAL_HEIGHT } from '../../ui/theme';
import type { CameraTarget } from '../core/Camera';
import type { QaPlayerSnapshot } from '../core/QaBridge';
import { resolveHeroThrusterMode } from '../render/HeroSpriteRenderer';
import type {
  HeroFacing,
  HeroSpriteDrawOptions,
  HeroSquashAnchor,
  HeroThrusterVisualMode,
} from '../render/HeroSpriteRenderer';

export const HERO_HITBOX_WIDTH = 12;
export const HERO_HITBOX_HEIGHT = 14;
export const HERO_HITBOX_HALF_WIDTH = HERO_HITBOX_WIDTH / 2;
export const HERO_HITBOX_HALF_HEIGHT = HERO_HITBOX_HEIGHT / 2;
export const HERO_SPRITE_OFFSET_Y = -3;

export const HERO_DEFAULT_MAX_HP = 100;
export const HERO_DEFAULT_MAX_STAMINA = 100;
export const HERO_LOW_STAMINA_THRESHOLD = 25;
export const HERO_STAMINA_UNLOCK_THRESHOLD = 20;
export const HERO_DEFAULT_MAX_REPAIR_CHARGES = 3;
export const HERO_SQUASH_RECOVER_SEC = 0.14;
export const HERO_DROP_THROUGH_DURATION_SEC = 0.22;
export const HERO_DEFAULT_IFRAMES_SEC = 0.75;
export const HERO_POST_POSSESSION_IFRAMES_SEC = 0.4;
export const HERO_DESTROYED_VESSEL_SHOCK_DAMAGE = 10;
export const HERO_DESTROYED_VESSEL_STAMINA_FRACTION = 0.5;
export const HERO_POSSESSION_EJECT_VY = -195;

export const LOW_CROWN_FLOOR_TOP_Y = 19 * TILE_SIZE;
export const HERO_SPAWN_CLEARANCE_PX = 33;

export interface SolidGroundPad {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly isAncientProtected: boolean;
  readonly isOneWay?: boolean;
  readonly slopeLeftHeight?: number;
  readonly slopeRightHeight?: number;
  readonly deltaX?: number;
  readonly deltaY?: number;
  readonly label?: string;
}

export const LOW_CROWN_SPAWN_PAD: SolidGroundPad = Object.freeze({
  id: 'low_crown_spawn_pad',
  x: 20 * TILE_SIZE,
  y: LOW_CROWN_FLOOR_TOP_Y,
  width: 20 * TILE_SIZE,
  height: 3 * TILE_SIZE,
  isAncientProtected: true,
  label: 'Low Crown Sanctuary Spawn Pad',
});

export const LOW_CROWN_GROUND_PAD: SolidGroundPad = Object.freeze({
  id: 'low_crown_ground_floor',
  x: 0,
  y: LOW_CROWN_FLOOR_TOP_Y,
  width: 60 * TILE_SIZE,
  height: VIRTUAL_HEIGHT - LOW_CROWN_FLOOR_TOP_Y,
  isAncientProtected: true,
  label: 'Low Crown Courtyard Floor',
});

export const LOW_CROWN_SOLID_PADS: readonly SolidGroundPad[] = Object.freeze([
  LOW_CROWN_GROUND_PAD,
  LOW_CROWN_SPAWN_PAD,
]);

export const LOW_CROWN_SPAWN_X = LOW_CROWN_SPAWN_PAD.x + LOW_CROWN_SPAWN_PAD.width * 0.5;
export const LOW_CROWN_SPAWN_Y =
  LOW_CROWN_SPAWN_PAD.y - HERO_HITBOX_HALF_HEIGHT - HERO_SPAWN_CLEARANCE_PX;

export interface HeroHitboxBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

export interface HeroRenderState {
  drawCenterX: number;
  drawCenterY: number;
  facing: HeroFacing;
  hasHat: boolean;
  movementState: PlayerMovementState;
  thrusterMode: HeroThrusterVisualMode;
  lowStamina: boolean;
  wallContactSide: -1 | 0 | 1;
  scaleX: number;
  scaleY: number;
  squashAnchor: HeroSquashAnchor;
  tiltRad: number;
  hitFlash: boolean;
  invulnerable: boolean;
  tickCount: number;
}

export interface HeroDamageOptions {
  source?: string;
  iframeDurationSec?: number;
  bypassInvulnerability?: boolean;
  bypassPossessionProtection?: boolean;
  knockbackVx?: number;
  knockbackVy?: number;
  triggerFlash?: boolean;
}

export interface HeroDamageResult {
  damageApplied: number;
  hpRemaining: number;
  maxHp: number;
  knockedOut: boolean;
  blockedByInvulnerability: boolean;
  blockedByPossession: boolean;
  invulnerableRemainingSec: number;
  source: string;
}

export interface HeroEntitySnapshot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  isStaminaLocked: boolean;
  grounded: boolean;
  state: PlayerMovementState;
  facing: HeroFacing;
  hasHat: boolean;
  hitboxWidth: number;
  hitboxHeight: number;
  repairCharges: number;
  maxRepairCharges: number;
  invulnerableRemainingSec: number;
  unlockedArts: number[];
}

export interface HeroEntityOptions {
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
  hp?: number;
  maxHp?: number;
  stamina?: number;
  maxStamina?: number;
  isStaminaLocked?: boolean;
  grounded?: boolean;
  state?: PlayerMovementState;
  facing?: HeroFacing;
  hasHat?: boolean;
  repairCharges?: number;
  maxRepairCharges?: number;
  invulnerableRemainingSec?: number;
  unlockedArts?: readonly number[];
  spawnPad?: SolidGroundPad;
  solidPads?: readonly SolidGroundPad[];
}

function sanitizeFinite(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clampValue(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return value < min ? min : value > max ? max : value;
}

function snapCoord(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const rounded = Math.round(value);
  return rounded === 0 ? 0 : rounded;
}

export function clampStaminaValue(value: number, maxStamina: number): number {
  const safeMax = Math.max(
    1,
    typeof maxStamina === 'number' && Number.isFinite(maxStamina)
      ? maxStamina
      : HERO_DEFAULT_MAX_STAMINA,
  );
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return 0;
  }
  if (value <= 0) {
    return 0;
  }
  if (value >= safeMax) {
    return safeMax;
  }
  return value;
}

export function resolveSpawnAbovePad(
  pad: SolidGroundPad,
  clearancePx = HERO_SPAWN_CLEARANCE_PX,
): { x: number; y: number } {
  const safeClearance = Math.max(0, sanitizeFinite(clearancePx, HERO_SPAWN_CLEARANCE_PX));
  return {
    x: pad.x + pad.width * 0.5,
    y: pad.y - HERO_HITBOX_HALF_HEIGHT - safeClearance,
  };
}

export function isHorizontalOverPad(
  centerX: number,
  pad: SolidGroundPad,
  halfWidth = HERO_HITBOX_HALF_WIDTH,
): boolean {
  const left = centerX - halfWidth;
  const right = centerX + halfWidth;
  return right > pad.x && left < pad.x + pad.width;
}

export class HeroEntity {
  public x: number;
  public y: number;
  public vx: number;
  public vy: number;
  public hp: number;
  public maxHp: number;
  public stamina: number;
  public maxStamina: number;
  public isStaminaLocked: boolean;
  public grounded: boolean;
  public state: PlayerMovementState;
  public facing: HeroFacing;
  public hasHat: boolean;
  public repairCharges: number;
  public maxRepairCharges: number;
  public unlockedArts: number[];

  private spawnPad: SolidGroundPad;
  private solidPads: SolidGroundPad[];
  private groundedPlatformId: string | null = null;
  private dropThroughTimerSec = 0;
  private dropThroughPlatformId: string | null = null;
  private wallContactSide: -1 | 0 | 1 = 0;
  private invulnerableRemainingSec = 0;

  private thrustDirX = 0;
  private thrustDirY = 0;
  private scaleX = 1;
  private scaleY = 1;
  private scaleStartX = 1;
  private scaleStartY = 1;
  private scaleTimerSec = 0;
  private tiltRad = 0;
  private hitFlashRemainingSec = 0;
  private animAccumulatorSec = 0;
  private animTickCount = 0;

  constructor(options: HeroEntityOptions = {}) {
    this.spawnPad = options.spawnPad ?? LOW_CROWN_SPAWN_PAD;
    this.solidPads = options.solidPads
      ? [...options.solidPads]
      : [...LOW_CROWN_SOLID_PADS];

    const defaultSpawn = resolveSpawnAbovePad(this.spawnPad, HERO_SPAWN_CLEARANCE_PX);
    this.x = sanitizeFinite(options.x, defaultSpawn.x);
    this.y = sanitizeFinite(options.y, defaultSpawn.y);
    this.vx = sanitizeFinite(options.vx, 0);
    this.vy = sanitizeFinite(options.vy, 0);

    this.maxHp = Math.max(1, sanitizeFinite(options.maxHp, HERO_DEFAULT_MAX_HP));
    this.hp = clampValue(sanitizeFinite(options.hp, this.maxHp), 0, this.maxHp);

    this.maxStamina = Math.max(
      1,
      sanitizeFinite(options.maxStamina, HERO_DEFAULT_MAX_STAMINA),
    );
    this.stamina = clampStaminaValue(
      sanitizeFinite(options.stamina, this.maxStamina),
      this.maxStamina,
    );
    this.isStaminaLocked = Boolean(options.isStaminaLocked ?? this.stamina <= 0);
    this.grounded = Boolean(options.grounded ?? false);
    this.state =
      options.state ??
      (this.grounded
        ? 'GroundIdle'
        : this.isStaminaLocked
          ? 'StaminaFall'
          : 'AirborneDrift');
    this.facing = options.facing === -1 ? -1 : 1;
    this.hasHat = options.hasHat ?? true;

    this.maxRepairCharges = Math.max(
      1,
      Math.floor(sanitizeFinite(options.maxRepairCharges, HERO_DEFAULT_MAX_REPAIR_CHARGES)),
    );
    this.repairCharges = Math.floor(
      clampValue(
        sanitizeFinite(options.repairCharges, this.maxRepairCharges),
        0,
        this.maxRepairCharges,
      ),
    );
    this.invulnerableRemainingSec = Math.max(
      0,
      sanitizeFinite(options.invulnerableRemainingSec, 0),
    );
    this.unlockedArts = options.unlockedArts
      ? Array.from(new Set(options.unlockedArts)).sort((a, b) => a - b)
      : [];
  }

  public getHitboxBounds(): HeroHitboxBounds {
    return {
      left: this.x - HERO_HITBOX_HALF_WIDTH,
      top: this.y - HERO_HITBOX_HALF_HEIGHT,
      right: this.x + HERO_HITBOX_HALF_WIDTH,
      bottom: this.y + HERO_HITBOX_HALF_HEIGHT,
      width: HERO_HITBOX_WIDTH,
      height: HERO_HITBOX_HEIGHT,
      centerX: this.x,
      centerY: this.y,
    };
  }

  public getSpawnPad(): SolidGroundPad {
    return this.spawnPad;
  }

  public setSpawnPad(pad: SolidGroundPad): void {
    this.spawnPad = pad;
  }

  public getSolidPads(): readonly SolidGroundPad[] {
    return this.solidPads;
  }

  public setSolidPads(pads: readonly SolidGroundPad[]): void {
    this.solidPads = [...pads];
  }

  public getGroundedPlatformId(): string | null {
    return this.groundedPlatformId;
  }

  public setGroundedPlatformId(platformId: string | null): void {
    this.groundedPlatformId = platformId;
  }

  public getWallContactSide(): -1 | 0 | 1 {
    return this.wallContactSide;
  }

  public setWallContactSide(side: -1 | 0 | 1): void {
    this.wallContactSide = side;
  }

  public getDropThroughTimerSec(): number {
    return this.dropThroughTimerSec;
  }

  public getDropThroughPlatformId(): string | null {
    return this.dropThroughPlatformId;
  }

  public triggerDropThrough(
    platformId: string | null = null,
    durationSec = HERO_DROP_THROUGH_DURATION_SEC,
  ): void {
    this.dropThroughPlatformId = platformId;
    this.dropThroughTimerSec = Math.max(
      0,
      sanitizeFinite(durationSec, HERO_DROP_THROUGH_DURATION_SEC),
    );
    this.grounded = false;
    this.groundedPlatformId = null;
    this.wallContactSide = 0;
  }

  public advanceDropThroughTimer(dt: number): void {
    if (this.dropThroughTimerSec <= 0) {
      return;
    }
    const safeDt = Math.max(0, sanitizeFinite(dt, 0));
    this.dropThroughTimerSec = Math.max(0, this.dropThroughTimerSec - safeDt);
    if (this.dropThroughTimerSec <= 0) {
      this.dropThroughPlatformId = null;
    }
  }

  public grantInvulnerability(
    durationSec = HERO_POST_POSSESSION_IFRAMES_SEC,
  ): number {
    const safeDur = Math.max(0, sanitizeFinite(durationSec, 0));
    if (safeDur > this.invulnerableRemainingSec) {
      this.invulnerableRemainingSec = safeDur;
    }
    return this.invulnerableRemainingSec;
  }

  public clearInvulnerability(): void {
    this.invulnerableRemainingSec = 0;
  }

  public isInvulnerable(): boolean {
    return this.invulnerableRemainingSec > 0;
  }

  public getInvulnerabilityRemainingSec(): number {
    return this.invulnerableRemainingSec;
  }

  public advanceInvulnerability(dt: number): number {
    if (this.invulnerableRemainingSec <= 0) {
      return 0;
    }
    const safeDt = Math.max(0, sanitizeFinite(dt, 0));
    this.invulnerableRemainingSec = Math.max(
      0,
      this.invulnerableRemainingSec - safeDt,
    );
    return this.invulnerableRemainingSec;
  }

  public applyDamage(
    amount: number,
    options: HeroDamageOptions = {},
  ): HeroDamageResult {
    const source = options.source ?? 'unknown';
    const rawDamage = Math.max(0, sanitizeFinite(amount, 0));

    if (this.state === 'Possessing' && !options.bypassPossessionProtection) {
      return {
        damageApplied: 0,
        hpRemaining: this.hp,
        maxHp: this.maxHp,
        knockedOut: false,
        blockedByInvulnerability: false,
        blockedByPossession: true,
        invulnerableRemainingSec: this.invulnerableRemainingSec,
        source,
      };
    }

    if (this.invulnerableRemainingSec > 0 && !options.bypassInvulnerability) {
      return {
        damageApplied: 0,
        hpRemaining: this.hp,
        maxHp: this.maxHp,
        knockedOut: false,
        blockedByInvulnerability: true,
        blockedByPossession: false,
        invulnerableRemainingSec: this.invulnerableRemainingSec,
        source,
      };
    }

    if (rawDamage <= 0) {
      return {
        damageApplied: 0,
        hpRemaining: this.hp,
        maxHp: this.maxHp,
        knockedOut: this.hp <= 0,
        blockedByInvulnerability: false,
        blockedByPossession: false,
        invulnerableRemainingSec: this.invulnerableRemainingSec,
        source,
      };
    }

    const prevHp = this.hp;
    this.hp = Math.max(0, this.hp - rawDamage);
    const damageApplied = prevHp - this.hp;
    const iframeDur =
      options.iframeDurationSec !== undefined
        ? Math.max(0, sanitizeFinite(options.iframeDurationSec, HERO_DEFAULT_IFRAMES_SEC))
        : HERO_DEFAULT_IFRAMES_SEC;
    if (iframeDur > 0) {
      this.grantInvulnerability(iframeDur);
    }
    if (typeof options.knockbackVx === 'number' && Number.isFinite(options.knockbackVx)) {
      this.vx = options.knockbackVx;
    }
    if (typeof options.knockbackVy === 'number' && Number.isFinite(options.knockbackVy)) {
      this.vy = options.knockbackVy;
    }
    if (options.triggerFlash ?? true) {
      this.triggerHitFlash(0.12);
    }

    return {
      damageApplied,
      hpRemaining: this.hp,
      maxHp: this.maxHp,
      knockedOut: this.hp <= 0,
      blockedByInvulnerability: false,
      blockedByPossession: false,
      invulnerableRemainingSec: this.invulnerableRemainingSec,
      source,
    };
  }

  public applyOverflowShockDamage(
    amount = HERO_DESTROYED_VESSEL_SHOCK_DAMAGE,
    postIframesSec = HERO_POST_POSSESSION_IFRAMES_SEC,
    source = 'vessel_destroyed_shock',
  ): HeroDamageResult {
    const result = this.applyDamage(amount, {
      source,
      iframeDurationSec: postIframesSec,
      bypassInvulnerability: true,
      bypassPossessionProtection: true,
      triggerFlash: true,
    });
    const safePostIframes = Math.max(0, sanitizeFinite(postIframesSec, 0));
    if (safePostIframes > 0) {
      this.grantInvulnerability(safePostIframes);
      result.invulnerableRemainingSec = this.invulnerableRemainingSec;
    }
    return result;
  }

  public heal(amount: number): number {
    const healAmount = Math.max(0, sanitizeFinite(amount, 0));
    if (healAmount <= 0 || this.hp >= this.maxHp) {
      return 0;
    }
    const prevHp = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + healAmount);
    return this.hp - prevHp;
  }

  public restoreFullStamina(): number {
    this.isStaminaLocked = false;
    return this.setStamina(this.maxStamina, true);
  }

  public restoreStaminaFraction(
    fraction = HERO_DESTROYED_VESSEL_STAMINA_FRACTION,
  ): number {
    const clampedFraction = clampValue(
      sanitizeFinite(fraction, HERO_DESTROYED_VESSEL_STAMINA_FRACTION),
      0,
      1,
    );
    const target = this.maxStamina * clampedFraction;
    const unlock =
      clampedFraction >= 0.2 || target >= HERO_STAMINA_UNLOCK_THRESHOLD;
    if (unlock) {
      this.isStaminaLocked = false;
    }
    return this.setStamina(target, unlock);
  }

  public findPadDirectlyBelow(maxDistancePx = 2): SolidGroundPad | null {
    const bounds = this.getHitboxBounds();
    const tolerance = Math.max(0, sanitizeFinite(maxDistancePx, 2));
    let bestPad: SolidGroundPad | null = null;
    let bestGap = Number.POSITIVE_INFINITY;

    for (let i = 0; i < this.solidPads.length; i += 1) {
      const pad = this.solidPads[i];
      if (!isHorizontalOverPad(this.x, pad, HERO_HITBOX_HALF_WIDTH)) {
        continue;
      }
      const gap = pad.y - bounds.bottom;
      if (gap >= -1 && gap <= tolerance && gap < bestGap) {
        bestGap = gap;
        bestPad = pad;
      }
    }
    return bestPad;
  }

  public getFloorSurfaceBelow(): number | null {
    const bounds = this.getHitboxBounds();
    let nearestTop: number | null = null;
    for (let i = 0; i < this.solidPads.length; i += 1) {
      const pad = this.solidPads[i];
      if (!isHorizontalOverPad(this.x, pad, HERO_HITBOX_HALF_WIDTH)) {
        continue;
      }
      if (pad.y >= bounds.bottom - 1 && (nearestTop === null || pad.y < nearestTop)) {
        nearestTop = pad.y;
      }
    }
    return nearestTop;
  }

  public respawnAtPad(
    pad: SolidGroundPad = this.spawnPad,
    clearancePx = HERO_SPAWN_CLEARANCE_PX,
  ): void {
    const pos = resolveSpawnAbovePad(pad, clearancePx);
    this.x = pos.x;
    this.y = pos.y;
    this.vx = 0;
    this.vy = 0;
    this.grounded = clearancePx <= 0;
    this.groundedPlatformId = this.grounded ? pad.id : null;
    this.dropThroughTimerSec = 0;
    this.dropThroughPlatformId = null;
    this.wallContactSide = 0;
    this.invulnerableRemainingSec = 0;
    this.state = this.grounded ? 'GroundIdle' : 'AirborneDrift';
    this.stamina = this.maxStamina;
    this.isStaminaLocked = false;
    this.thrustDirX = 0;
    this.thrustDirY = 0;
    this.scaleX = 1;
    this.scaleY = 1;
    this.scaleStartX = 1;
    this.scaleStartY = 1;
    this.scaleTimerSec = 0;
    this.tiltRad = 0;
    this.hitFlashRemainingSec = 0;
  }

  public snapToPadTop(pad: SolidGroundPad): void {
    this.y = pad.y - HERO_HITBOX_HALF_HEIGHT;
    this.vy = 0;
    this.grounded = true;
    this.groundedPlatformId = pad.id;
    this.dropThroughTimerSec = 0;
    this.dropThroughPlatformId = null;
    this.wallContactSide = 0;
    this.state = Math.abs(this.vx) > 2 ? 'GroundWalk' : 'GroundIdle';
  }

  public setPosition(x: number, y: number): void {
    if (Number.isFinite(x)) {
      this.x = x;
    }
    if (Number.isFinite(y)) {
      this.y = y;
    }
  }

  public setVelocity(vx: number, vy: number): void {
    if (Number.isFinite(vx)) {
      this.vx = vx;
    }
    if (Number.isFinite(vy)) {
      this.vy = vy;
    }
  }

  public setThrustDirection(dx: number, dy: number): void {
    this.thrustDirX = clampValue(sanitizeFinite(dx, 0), -1, 1);
    this.thrustDirY = clampValue(sanitizeFinite(dy, 0), -1, 1);
  }

  public getThrustDirection(): { x: number; y: number } {
    return {
      x: this.thrustDirX,
      y: this.thrustDirY,
    };
  }

  public getTiltRad(): number {
    return this.tiltRad;
  }

  public getScale(): { x: number; y: number } {
    return {
      x: this.scaleX,
      y: this.scaleY,
    };
  }

  public setMovementState(state: PlayerMovementState): void {
    this.state = state;
  }

  public setGrounded(grounded: boolean): void {
    this.grounded = grounded;
    if (!grounded) {
      this.groundedPlatformId = null;
    } else {
      this.wallContactSide = 0;
    }
  }

  public setFacing(facing: HeroFacing): void {
    this.facing = facing;
  }

  public setHasHat(hasHat: boolean): void {
    this.hasHat = hasHat;
  }

  public isLowStamina(): boolean {
    return this.stamina < HERO_LOW_STAMINA_THRESHOLD || this.isStaminaLocked;
  }

  public setStamina(value: number, forceUnlockPositive = false): number {
    const clamped = clampStaminaValue(value, this.maxStamina);
    this.stamina = clamped;
    if (clamped <= 0) {
      this.isStaminaLocked = true;
    } else if (
      forceUnlockPositive ||
      (this.isStaminaLocked && clamped >= HERO_STAMINA_UNLOCK_THRESHOLD)
    ) {
      this.isStaminaLocked = false;
    }
    return clamped;
  }

  public setMaxStamina(value: number): void {
    this.maxStamina = Math.max(1, sanitizeFinite(value, this.maxStamina));
    this.stamina = clampStaminaValue(this.stamina, this.maxStamina);
  }

  public setStaminaLocked(locked: boolean): void {
    this.isStaminaLocked = locked;
  }

  public triggerLandingSquash(): void {
    this.scaleStartX = 1.22;
    this.scaleStartY = 0.78;
    this.scaleX = 1.22;
    this.scaleY = 0.78;
    this.scaleTimerSec = HERO_SQUASH_RECOVER_SEC;
  }

  public triggerJumpStretch(): void {
    this.scaleStartX = 0.84;
    this.scaleStartY = 1.18;
    this.scaleX = 0.84;
    this.scaleY = 1.18;
    this.scaleTimerSec = HERO_SQUASH_RECOVER_SEC;
  }

  public triggerWallBounceSquash(): void {
    this.scaleStartX = 0.78;
    this.scaleStartY = 1.22;
    this.scaleX = 0.78;
    this.scaleY = 1.22;
    this.scaleTimerSec = HERO_SQUASH_RECOVER_SEC;
  }

  public triggerHitFlash(durationSec = 0.12): void {
    this.hitFlashRemainingSec = Math.max(0, sanitizeFinite(durationSec, 0.12));
  }

  public updateRenderState(dt: number): void {
    const safeDt = clampValue(sanitizeFinite(dt, 1 / 60), 0, 0.1);
    this.animAccumulatorSec += safeDt;
    const step = 1 / 60;
    while (this.animAccumulatorSec >= step) {
      this.animAccumulatorSec -= step;
      this.animTickCount += 1;
    }

    this.advanceInvulnerability(safeDt);

    const isBoosting = this.state === 'AirborneBoost' || this.state === 'AirDash';
    if (this.scaleTimerSec > 0) {
      this.scaleTimerSec = Math.max(0, this.scaleTimerSec - safeDt);
      const progress = clampValue(
        1 - this.scaleTimerSec / HERO_SQUASH_RECOVER_SEC,
        0,
        1,
      );
      const eased = 1 - (1 - progress) * (1 - progress);
      this.scaleX = this.scaleStartX + (1 - this.scaleStartX) * eased;
      this.scaleY = this.scaleStartY + (1 - this.scaleStartY) * eased;
    } else {
      const targetScaleX = isBoosting ? 0.92 : 1;
      const targetScaleY = isBoosting ? 1.1 : 1;
      const scaleAlpha = 1 - Math.exp(-14 * safeDt);
      this.scaleX += (targetScaleX - this.scaleX) * scaleAlpha;
      this.scaleY += (targetScaleY - this.scaleY) * scaleAlpha;
      if (Math.abs(targetScaleX - this.scaleX) < 0.002) {
        this.scaleX = targetScaleX;
      }
      if (Math.abs(targetScaleY - this.scaleY) < 0.002) {
        this.scaleY = targetScaleY;
      }
    }

    let targetTilt = 0;
    if (this.state === 'WallSlide' && this.wallContactSide !== 0) {
      targetTilt = -this.wallContactSide * 0.08;
    } else if (
      !this.grounded &&
      this.state !== 'GroundJump' &&
      this.state !== 'ScriptedCutscene' &&
      this.state !== 'Possessing'
    ) {
      const maxTilt = isBoosting ? 0.3 : 0.24;
      const velFactor = isBoosting ? 0.00155 : 0.00145;
      const thrustLean =
        this.state === 'AirborneThrust' || isBoosting ? this.thrustDirX * 0.045 : 0;
      targetTilt = clampValue(this.vx * velFactor + thrustLean, -maxTilt, maxTilt);
    }
    const tiltAlpha = 1 - Math.exp(-12 * safeDt);
    this.tiltRad += (targetTilt - this.tiltRad) * tiltAlpha;
    if (Math.abs(this.tiltRad) < 0.001) {
      this.tiltRad = 0;
    }

    if (this.hitFlashRemainingSec > 0) {
      this.hitFlashRemainingSec = Math.max(0, this.hitFlashRemainingSec - safeDt);
    }
  }

  public getRenderState(): HeroRenderState {
    const squashAnchor: HeroSquashAnchor =
      this.grounded || this.state === 'GroundJump' ? 'bottom' : 'center';
    return {
      drawCenterX: snapCoord(this.x),
      drawCenterY: snapCoord(this.y + HERO_SPRITE_OFFSET_Y),
      facing: this.facing,
      hasHat: this.hasHat,
      movementState: this.state,
      thrusterMode: resolveHeroThrusterMode(this.state),
      lowStamina: this.isLowStamina(),
      wallContactSide: this.wallContactSide,
      scaleX: this.scaleX,
      scaleY: this.scaleY,
      squashAnchor,
      tiltRad: this.tiltRad,
      hitFlash: this.hitFlashRemainingSec > 0,
      invulnerable: this.invulnerableRemainingSec > 0,
      tickCount: this.animTickCount,
    };
  }

  public toHeroSpriteDrawOptions(): HeroSpriteDrawOptions {
    const render = this.getRenderState();
    return {
      facing: render.facing,
      hasHat: render.hasHat,
      state: render.movementState,
      thrusterMode: render.thrusterMode,
      lowStamina: render.lowStamina,
      wallContactSide: render.wallContactSide,
      tickCount: render.tickCount,
      scaleX: render.scaleX,
      scaleY: render.scaleY,
      squashAnchor: render.squashAnchor,
      tiltRad: render.tiltRad,
      hitFlash: render.hitFlash,
      vy: Number.isFinite(this.vy) ? this.vy : 0,
    };
  }

  public getCameraTarget(): CameraTarget {
    return {
      x: this.x,
      y: this.y,
      vx: this.vx,
      vy: this.vy,
    };
  }

  public getQaSnapshot(): QaPlayerSnapshot {
    return {
      x: this.x,
      y: this.y,
      vx: this.vx,
      vy: this.vy,
      stamina: this.stamina,
      maxStamina: this.maxStamina,
      isStaminaLocked: this.isStaminaLocked,
      grounded: this.grounded,
      state: this.state,
      hp: this.hp,
      maxHp: this.maxHp,
    };
  }

  public getHudSnapshot(): HudPlayerSnapshot {
    return {
      x: this.x,
      y: this.y,
      vx: this.vx,
      vy: this.vy,
      hp: this.hp,
      maxHp: this.maxHp,
      stamina: this.stamina,
      maxStamina: this.maxStamina,
      isStaminaLocked: this.isStaminaLocked,
      grounded: this.grounded,
      state: this.state,
      repairCharges: this.repairCharges,
      maxRepairCharges: this.maxRepairCharges,
      unlockedArts: [...this.unlockedArts],
    };
  }

  public getSnapshot(): HeroEntitySnapshot {
    return {
      x: this.x,
      y: this.y,
      vx: this.vx,
      vy: this.vy,
      hp: this.hp,
      maxHp: this.maxHp,
      stamina: this.stamina,
      maxStamina: this.maxStamina,
      isStaminaLocked: this.isStaminaLocked,
      grounded: this.grounded,
      state: this.state,
      facing: this.facing,
      hasHat: this.hasHat,
      hitboxWidth: HERO_HITBOX_WIDTH,
      hitboxHeight: HERO_HITBOX_HEIGHT,
      repairCharges: this.repairCharges,
      maxRepairCharges: this.maxRepairCharges,
      invulnerableRemainingSec: this.invulnerableRemainingSec,
      unlockedArts: [...this.unlockedArts],
    };
  }
}

export function createHeroEntity(options?: HeroEntityOptions): HeroEntity {
  return new HeroEntity(options);
}

export function createDefaultLowCrownHero(): HeroEntity {
  return new HeroEntity({
    x: LOW_CROWN_SPAWN_X,
    y: LOW_CROWN_SPAWN_Y,
    spawnPad: LOW_CROWN_SPAWN_PAD,
    solidPads: LOW_CROWN_SOLID_PADS,
    grounded: false,
    state: 'AirborneDrift',
  });
}
