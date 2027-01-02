import type { CameraBounds } from '../core/Camera';
import { engineEventBus } from '../core/EventBus';
import type { EventBus } from '../core/EventBus';
import { FIXED_TIMESTEP_SEC, MAX_FRAME_DELTA_SEC } from '../core/GameLoop';
import type { InputManager } from '../core/InputManager';
import { normalizeVector2D } from '../core/InputVector';
import {
  HERO_HITBOX_HALF_HEIGHT,
  HERO_HITBOX_HALF_WIDTH,
  HeroEntity,
} from '../entities/HeroEntity';
import type { HeroFacing } from '../render/HeroSpriteRenderer';
import { CollisionSolver, createCollisionSolver } from '../physics/CollisionSolver';
import type { CollisionRect, TileCollisionProvider } from '../physics/CollisionSolver';
import { FLIGHT_MAX_AIR_SPEED } from '../physics/PlayerController';
import {
  ANCIENT_ART_AIR_DASH_DURATION_SEC,
  ANCIENT_ART_AIR_DASH_IFRAMES_SEC,
  ANCIENT_ART_AIR_DASH_SPEED,
  ANCIENT_ART_RESONANCE_DURATION_SEC,
  ANCIENT_ART_RESONANCE_RADIUS_PX,
  ANCIENT_ART_SHIELD_AURA_ABSORB_CAP,
  ANCIENT_ART_SHIELD_AURA_DURATION_SEC,
  ANCIENT_ART_SHIELD_AURA_REFLECT_MULT,
  ANCIENT_ART_SPECS,
  AncientArtsSystem,
  createAncientArtsSystem,
} from './AncientArts';
import type { AncientArtActivationFailureReason } from './AncientArts';
import { circleIntersectsCircle, computeKnockbackVector } from './CombatPrimitives';
import type { CombatProjectileTarget, CombatTarget } from './CombatPrimitives';

export const RESONANCE_PULSE_STUN_SEC = 0.9;
export const RESONANCE_PULSE_KNOCKBACK_SPEED = 125;
export const AIR_DASH_AFTERIMAGE_INTERVAL_SEC = 0.045;
export const AIR_DASH_AFTERIMAGE_LIFE_SEC = 0.24;
export const SHIELD_AURA_WARD_RADIUS_PX = 22;
export const SHIELD_AURA_POST_ABSORB_IFRAMES_SEC = 0.25;
export const MAX_RESONANCE_PULSE_WAVES = 4;
export const MAX_AIR_DASH_AFTERIMAGES = 12;

export interface ResonancePulseWave {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly currentRadius: number;
  readonly maxRadius: number;
  readonly damage: number;
  readonly remainingSec: number;
  readonly durationSec: number;
} 

export interface AirDashAfterimage {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly facing: HeroFacing;
  readonly tiltRad: number;
  readonly remainingSec: number;
  readonly durationSec: number;
}

export interface ResonancePulseWorldHits {
  readonly revealedWallIds?: readonly string[];
  readonly rungPillarIds?: readonly string[];
  readonly triggeredEchoZoneIds?: readonly string[];
}

export interface ShieldAuraStateSnapshot {
  readonly active: boolean;
  readonly remainingSec: number;
  readonly durationSec: number;
  readonly radiusPx: number;
  readonly absorbRemaining: number;
  readonly absorbCap: number;
  readonly hitAbsorbed: boolean;
  readonly reflectedCount: number;
  readonly flashRemainingSec: number;
}

export interface AncientArtsAbilityStepInput {
  readonly resonancePressed?: boolean;
  readonly resonanceBuffered?: boolean;
  readonly consumeResonanceBuffer?: () => void;
  readonly airDashPressed?: boolean;
  readonly airDashBuffered?: boolean;
  readonly consumeAirDashBuffer?: () => void;
  readonly shieldAuraPressed?: boolean;
  readonly shieldAuraBuffered?: boolean;
  readonly consumeShieldAuraBuffer?: () => void;
  readonly moveX?: number;
  readonly moveY?: number;
  readonly targets?: readonly CombatTarget[];
  readonly projectiles?: readonly CombatProjectileTarget[];
  readonly colliders?: readonly CollisionRect[];
  readonly tileProvider?: TileCollisionProvider | null;
  readonly worldBounds?: CameraBounds | null;
  readonly onResonancePulse?: (
    x: number,
    y: number,
    radiusPx: number,
    damage: number,
  ) => ResonancePulseWorldHits | void;
}

export interface AncientArtsAbilityStepResult {
  readonly didResonancePulse: boolean;
  readonly didAirDash: boolean;
  readonly didShieldAura: boolean;
  readonly isDashing: boolean;
  readonly dashEnded: boolean;
  readonly isShieldAuraActive: boolean;
  readonly resonanceHitTargetIds: readonly string[];
  readonly resonanceInterruptedIds: readonly string[];
  readonly shieldReflectedProjectileIds: readonly string[];
  readonly lastFailureReason: AncientArtActivationFailureReason | null;
  readonly hitStopRequestedSec: number;
  readonly shakeAmplitudePx: number;
}

export interface ShieldAuraAbsorbResult {
  readonly absorbed: boolean;
  readonly absorbedDamage: number;
  readonly overflowDamage: number;
  readonly wardBroken: boolean;
}

export interface AncientArtsAbilityRunnerOptions {
  readonly ancientArts?: AncientArtsSystem;
  readonly hero?: HeroEntity;
  readonly eventBus?: EventBus | null;
  readonly collisionSolver?: CollisionSolver;
}

interface MutablePulseWave {
  id: number;
  x: number;
  y: number;
  currentRadius: number;
  maxRadius: number;
  damage: number;
  remainingSec: number;
  durationSec: number;
}

interface MutableAfterimage {
  id: number;
  x: number;
  y: number;
  facing: HeroFacing;
  tiltRad: number;
  remainingSec: number;
  durationSec: number;
}

function clampValue(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return value < min ? min : value > max ? max : value;
}

function sanitizeFinite(value: number | undefined, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function isInputManagerInstance(
  source: InputManager | AncientArtsAbilityStepInput,
): source is InputManager {
  return typeof (source as InputManager).isActionJustPressed === 'function';
}

export function readAncientArtsInputFromManager(
  input: InputManager,
  extras: Omit<
    AncientArtsAbilityStepInput,
    | 'resonancePressed'
    | 'resonanceBuffered'
    | 'consumeResonanceBuffer'
    | 'airDashPressed'
    | 'airDashBuffered'
    | 'consumeAirDashBuffer'
    | 'shieldAuraPressed'
    | 'shieldAuraBuffered'
    | 'consumeShieldAuraBuffer'
    | 'moveX'
    | 'moveY'
  > = {},
): AncientArtsAbilityStepInput {
  const thrust = input.getThrustVector();
  return {
    ...extras,
    resonancePressed: input.isActionJustPressed('resonancePulse'),
    resonanceBuffered: input.isActionBuffered('resonancePulse'),
    consumeResonanceBuffer: () => input.consumeBufferedAction('resonancePulse'),
    airDashPressed: input.isActionJustPressed('airDash'),
    airDashBuffered: input.isActionBuffered('airDash'),
    consumeAirDashBuffer: () => input.consumeBufferedAction('airDash'),
    shieldAuraPressed: input.isActionJustPressed('shieldAura'),
    shieldAuraBuffered: input.isActionBuffered('shieldAura'),
    consumeShieldAuraBuffer: () => input.consumeBufferedAction('shieldAura'),
    moveX: thrust.active ? thrust.x : 0,
    moveY: thrust.active ? thrust.y : 0,
  };
}

export class AncientArtsAbilityRunner {
  private readonly ancientArts: AncientArtsSystem;
  private readonly eventBus: EventBus | null;
  private readonly collisionSolver: CollisionSolver;

  private nextEffectId = 1;
  private readonly pulseWaves: MutablePulseWave[] = [];
  private readonly afterimages: MutableAfterimage[] = [];

  private dashRemainingSec = 0;
  private dashDirX = 1;
  private dashDirY = 0;
  private afterimageSpawnTimerSec = 0;

  private shieldRemainingSec = 0;
  private shieldAbsorbRemaining = 0;
  private shieldHitAbsorbed = false;
  private shieldReflectedCount = 0;
  private shieldFlashRemainingSec = 0;

  constructor(options: AncientArtsAbilityRunnerOptions = {}) {
    this.ancientArts =
      options.ancientArts ?? createAncientArtsSystem({ hero: options.hero });
    this.eventBus =
      options.eventBus === undefined ? engineEventBus : options.eventBus;
    this.collisionSolver = options.collisionSolver ?? createCollisionSolver();
  }

  public getAncientArts(): AncientArtsSystem {
    return this.ancientArts;
  }

  public getHero(): HeroEntity {
    return this.ancientArts.getHero();
  }

  public isAirDashing(): boolean {
    return this.dashRemainingSec > 0;
  }

  public isShieldAuraActive(): boolean {
    return this.shieldRemainingSec > 0 && !this.shieldHitAbsorbed;
  }

  public getResonanceWaves(): readonly ResonancePulseWave[] {
    return this.pulseWaves.map((w) => ({ ...w }));
  }

  public getAirDashAfterimages(): readonly AirDashAfterimage[] {
    return this.afterimages.map((a) => ({ ...a }));
  }

  public getShieldAuraSnapshot(): ShieldAuraStateSnapshot {
    return Object.freeze({
      active: this.isShieldAuraActive(),
      remainingSec: this.shieldRemainingSec,
      durationSec: ANCIENT_ART_SHIELD_AURA_DURATION_SEC,
      radiusPx: SHIELD_AURA_WARD_RADIUS_PX,
      absorbRemaining: this.isShieldAuraActive() ? this.shieldAbsorbRemaining : 0,
      absorbCap: ANCIENT_ART_SHIELD_AURA_ABSORB_CAP,
      hitAbsorbed: this.shieldHitAbsorbed,
      reflectedCount: this.shieldReflectedCount,
      flashRemainingSec: this.shieldFlashRemainingSec,
    });
  }

  public resetActiveEffects(): void {
    this.pulseWaves.length = 0;
    this.afterimages.length = 0;
    this.dashRemainingSec = 0;
    this.afterimageSpawnTimerSec = 0;
    this.shieldRemainingSec = 0;
    this.shieldAbsorbRemaining = 0;
    this.shieldHitAbsorbed = false;
    this.shieldReflectedCount = 0;
    this.shieldFlashRemainingSec = 0;
    const hero = this.getHero();
    if (hero.state === 'AirDash') {
      hero.setMovementState(hero.grounded ? 'GroundIdle' : 'AirborneDrift');
    }
  }

  public absorbIncomingDamage(
    incomingDamage: number,
    source = 'enemy_hit',
  ): ShieldAuraAbsorbResult {
    const rawDamage = Math.max(0, sanitizeFinite(incomingDamage, 0));
    if (!this.isShieldAuraActive() || rawDamage <= 0) {
      return {
        absorbed: false,
        absorbedDamage: 0,
        overflowDamage: rawDamage,
        wardBroken: false,
      };
    }

    const absorbedDamage = Math.min(rawDamage, this.shieldAbsorbRemaining);
    const overflowDamage = Math.max(0, rawDamage - absorbedDamage);
    this.shieldAbsorbRemaining = 0;
    this.shieldHitAbsorbed = true;
    this.shieldRemainingSec = 0;
    this.shieldFlashRemainingSec = 0.18;

    const hero = this.getHero();
    if (overflowDamage === 0) {
      hero.grantInvulnerability(SHIELD_AURA_POST_ABSORB_IFRAMES_SEC);
    }
    this.eventBus?.emit('combat:shieldAuraAbsorbed', {
      incomingDamage: rawDamage,
      absorbedDamage,
      overflowDamage,
      source,
    });
    this.eventBus?.emit('audio:sfxRequested', {
      sfxId: 'shield_aura_absorb',
      volume: 0.75,
    });

    return {
      absorbed: absorbedDamage > 0,
      absorbedDamage,
      overflowDamage,
      wardBroken: true,
    };
  }

  public update(
    input: InputManager | AncientArtsAbilityStepInput,
    dt: number = FIXED_TIMESTEP_SEC,
    extras?: Omit<
      AncientArtsAbilityStepInput,
      | 'resonancePressed'
      | 'resonanceBuffered'
      | 'consumeResonanceBuffer'
      | 'airDashPressed'
      | 'airDashBuffered'
      | 'consumeAirDashBuffer'
      | 'shieldAuraPressed'
      | 'shieldAuraBuffered'
      | 'consumeShieldAuraBuffer'
      | 'moveX'
      | 'moveY'
    >,
  ): AncientArtsAbilityStepResult {
    const stepInput = isInputManagerInstance(input)
      ? readAncientArtsInputFromManager(input, extras)
      : input;
    return this.step(stepInput, dt);
  }

  public step(
    input: AncientArtsAbilityStepInput = {},
    dt: number = FIXED_TIMESTEP_SEC,
  ): AncientArtsAbilityStepResult {
    const safeDt =
      typeof dt === 'number' && Number.isFinite(dt) && dt > 0
        ? Math.min(dt, MAX_FRAME_DELTA_SEC)
        : 0;
    this.ancientArts.updateTimers(safeDt);
    this.advanceVisualTimers(safeDt);

    const hero = this.getHero();
    let didResonancePulse = false;
    let didAirDash = false;
    let didShieldAura = false;
    let dashEnded = false;
    let lastFailureReason: AncientArtActivationFailureReason | null = null;
    let hitStopRequestedSec = 0;
    let shakeAmplitudePx = 0;
    const resonanceHitTargetIds: string[] = [];
    const resonanceInterruptedIds: string[] = [];
    const shieldReflectedProjectileIds: string[] = [];

    if (
      this.dashRemainingSec > 0 &&
      (hero.state === 'Possessing' || hero.state === 'ScriptedCutscene')
    ) {
      this.dashRemainingSec = 0;
    }

    const wantsResonance = Boolean(input.resonancePressed || input.resonanceBuffered);
    if (wantsResonance) {
      const res = this.tryTriggerResonancePulse(input);
      if (res.activated) {
        input.consumeResonanceBuffer?.();
        didResonancePulse = true;
        resonanceHitTargetIds.push(...res.hitIds);
        resonanceInterruptedIds.push(...res.interruptedIds);
        hitStopRequestedSec = Math.max(hitStopRequestedSec, 0.035);
        shakeAmplitudePx = Math.max(shakeAmplitudePx, 2.0);
      } else if (input.resonancePressed) {
        lastFailureReason = res.reason;
      }
    }

    const wantsAirDash = Boolean(input.airDashPressed || input.airDashBuffered);
    if (wantsAirDash && this.dashRemainingSec <= 0) {
      const dashRes = this.tryTriggerAirDash(input);
      if (dashRes.activated) {
        input.consumeAirDashBuffer?.();
        didAirDash = true;
        shakeAmplitudePx = Math.max(shakeAmplitudePx, 1.5);
      } else if (input.airDashPressed) {
        lastFailureReason = dashRes.reason;
      }
    }

    const wantsShield = Boolean(input.shieldAuraPressed || input.shieldAuraBuffered);
    if (wantsShield) {
      const shieldRes = this.tryTriggerShieldAura();
      if (shieldRes.activated) {
        input.consumeShieldAuraBuffer?.();
        didShieldAura = true;
      } else if (input.shieldAuraPressed) {
        lastFailureReason = shieldRes.reason;
      }
    }

    if (this.dashRemainingSec > 0 && safeDt > 0) {
      dashEnded = this.stepAirDash(input, safeDt);
    }

    if (this.isShieldAuraActive()) {
      const reflected = this.stepShieldReflection(
        input.projectiles ?? [],
        input.targets ?? [],
      );
      shieldReflectedProjectileIds.push(...reflected);
      if (reflected.length > 0) {
        hitStopRequestedSec = Math.max(hitStopRequestedSec, 0.045);
        shakeAmplitudePx = Math.max(shakeAmplitudePx, 2.0);
      }
    }

    return {
      didResonancePulse,
      didAirDash,
      didShieldAura,
      isDashing: this.dashRemainingSec > 0,
      dashEnded,
      isShieldAuraActive: this.isShieldAuraActive(),
      resonanceHitTargetIds,
      resonanceInterruptedIds,
      shieldReflectedProjectileIds,
      lastFailureReason,
      hitStopRequestedSec,
      shakeAmplitudePx,
    };
  }

  private tryTriggerResonancePulse(input: AncientArtsAbilityStepInput): {
    activated: boolean;
    reason: AncientArtActivationFailureReason;
    hitIds: string[];
    interruptedIds: string[];
  } {
    const act = this.ancientArts.consumeActivation(2);
    if (!act.activated) {
      return { activated: false, reason: act.reason, hitIds: [], interruptedIds: [] };
    }

    const hero = this.getHero();
    const damage = this.ancientArts.getResonancePulseDamage();
    const hitIds: string[] = [];
    const interruptedIds: string[] = [];
    const targets = input.targets ?? [];

    for (let i = 0; i < targets.length; i += 1) {
      const target = targets[i];
      if (target.defeated || target.possessed) {
        continue;
      }
      if (
        !circleIntersectsCircle(
          hero.x,
          hero.y,
          ANCIENT_ART_RESONANCE_RADIUS_PX,
          target.x,
          target.y,
          target.hitboxRadius,
        )
      ) {
        continue;
      }
      const dmgRes = target.applyDamage(damage);
      if (dmgRes.damageApplied > 0) {
        hitIds.push(target.id);
      }
      if (target.applyStun) {
        target.applyStun(RESONANCE_PULSE_STUN_SEC);
        interruptedIds.push(target.id);
      }
      const kb = computeKnockbackVector(
        hero.x,
        hero.y,
        target.x,
        target.y,
        RESONANCE_PULSE_KNOCKBACK_SPEED,
        -45,
      );
      target.vx = kb.vx;
      target.vy = kb.vy;
    }

    input.onResonancePulse?.(
      hero.x,
      hero.y,
      ANCIENT_ART_RESONANCE_RADIUS_PX,
      damage,
    );

    if (this.pulseWaves.length >= MAX_RESONANCE_PULSE_WAVES) {
      this.pulseWaves.shift();
    }
    this.pulseWaves.push({
      id: this.nextEffectId++,
      x: hero.x,
      y: hero.y,
      currentRadius: 14,
      maxRadius: ANCIENT_ART_RESONANCE_RADIUS_PX,
      damage,
      remainingSec: ANCIENT_ART_RESONANCE_DURATION_SEC,
      durationSec: ANCIENT_ART_RESONANCE_DURATION_SEC,
    });

    this.eventBus?.emit('player:ancientArtActivated', {
      artId: 2,
      name: ANCIENT_ART_SPECS[2].name,
      staminaCost: act.cooldownSec > 0 ? ANCIENT_ART_SPECS[2].staminaCost : 0,
      cooldownSec: act.cooldownSec,
    });
    this.eventBus?.emit('combat:resonancePulse', {
      x: hero.x,
      y: hero.y,
      radiusPx: ANCIENT_ART_RESONANCE_RADIUS_PX,
      damage,
      hitTargetIds: [...hitIds],
      interruptedTargetIds: [...interruptedIds],
    });
    this.eventBus?.emit('audio:sfxRequested', {
      sfxId: 'resonance_pulse',
      volume: 0.78,
    });

    return { activated: true, reason: 'ok', hitIds, interruptedIds };
  }

  private tryTriggerAirDash(input: AncientArtsAbilityStepInput): {
    activated: boolean;
    reason: AncientArtActivationFailureReason;
  } {
    const act = this.ancientArts.consumeActivation(3);
    if (!act.activated) {
      return { activated: false, reason: act.reason };
    }

    const hero = this.getHero();
    const moveNorm = normalizeVector2D(
      sanitizeFinite(input.moveX, 0),
      sanitizeFinite(input.moveY, 0),
    );
    this.dashDirX = moveNorm.active ? moveNorm.x : hero.facing;
    this.dashDirY = moveNorm.active ? moveNorm.y : 0;
    if (Math.abs(this.dashDirX) > 0.15) {
      hero.setFacing(this.dashDirX < 0 ? -1 : 1);
    }

    this.dashRemainingSec = ANCIENT_ART_AIR_DASH_DURATION_SEC;
    this.afterimageSpawnTimerSec = 0;
    hero.setGrounded(false);
    hero.setMovementState('AirDash');
    hero.setThrustDirection(this.dashDirX, this.dashDirY);
    hero.setVelocity(
      this.dashDirX * ANCIENT_ART_AIR_DASH_SPEED,
      this.dashDirY * ANCIENT_ART_AIR_DASH_SPEED,
    );
    hero.grantInvulnerability(ANCIENT_ART_AIR_DASH_IFRAMES_SEC);
    this.pushAfterimage(hero);

    this.eventBus?.emit('player:ancientArtActivated', {
      artId: 3,
      name: ANCIENT_ART_SPECS[3].name,
      staminaCost: ANCIENT_ART_SPECS[3].staminaCost,
      cooldownSec: act.cooldownSec,
    });
    this.eventBus?.emit('combat:airDash', {
      x: hero.x,
      y: hero.y,
      dirX: this.dashDirX,
      dirY: this.dashDirY,
      speed: ANCIENT_ART_AIR_DASH_SPEED,
      durationSec: ANCIENT_ART_AIR_DASH_DURATION_SEC,
    });
    this.eventBus?.emit('audio:sfxRequested', {
      sfxId: 'air_dash',
      volume: 0.72,
    });

    return { activated: true, reason: 'ok' };
  }

  private tryTriggerShieldAura(): {
    activated: boolean;
    reason: AncientArtActivationFailureReason;
  } {
    const act = this.ancientArts.consumeActivation(4);
    if (!act.activated) {
      return { activated: false, reason: act.reason };
    }

    this.shieldRemainingSec = ANCIENT_ART_SHIELD_AURA_DURATION_SEC;
    this.shieldAbsorbRemaining = ANCIENT_ART_SHIELD_AURA_ABSORB_CAP;
    this.shieldHitAbsorbed = false;
    this.shieldFlashRemainingSec = 0.14;

    this.eventBus?.emit('player:ancientArtActivated', {
      artId: 4,
      name: ANCIENT_ART_SPECS[4].name,
      staminaCost: ANCIENT_ART_SPECS[4].staminaCost,
      cooldownSec: act.cooldownSec,
    });
    this.eventBus?.emit('audio:sfxRequested', {
      sfxId: 'shield_aura',
      volume: 0.72,
    });

    return { activated: true, reason: 'ok' };
  }

  private stepAirDash(
    input: AncientArtsAbilityStepInput,
    dt: number,
  ): boolean {
    const hero = this.getHero();
    const stepDt = Math.min(dt, this.dashRemainingSec);
    this.dashRemainingSec = Math.max(0, this.dashRemainingSec - dt);

    const res = this.collisionSolver.resolveMovement({
      x: hero.x,
      y: hero.y,
      vx: this.dashDirX * ANCIENT_ART_AIR_DASH_SPEED,
      vy: this.dashDirY * ANCIENT_ART_AIR_DASH_SPEED,
      dt: stepDt,
      halfWidth: HERO_HITBOX_HALF_WIDTH,
      halfHeight: HERO_HITBOX_HALF_HEIGHT,
      wasGrounded: false,
      staticColliders: input.colliders ?? hero.getSolidPads(),
      tileProvider: input.tileProvider ?? null,
      worldBounds: input.worldBounds ?? null,
    });

    let nextX = res.x;
    let nextY = res.y;
    if (input.worldBounds) {
      const minX = input.worldBounds.minX + HERO_HITBOX_HALF_WIDTH;
      const maxX = Math.max(minX, input.worldBounds.maxX - HERO_HITBOX_HALF_WIDTH);
      const minY = input.worldBounds.minY + HERO_HITBOX_HALF_HEIGHT;
      const maxY = Math.max(minY, input.worldBounds.maxY - HERO_HITBOX_HALF_HEIGHT);
      nextX = clampValue(nextX, minX, maxX);
      nextY = clampValue(nextY, minY, maxY);
    }

    hero.setPosition(nextX, nextY);
    hero.setVelocity(res.vx, res.vy);

    this.afterimageSpawnTimerSec += dt;
    if (this.afterimageSpawnTimerSec >= AIR_DASH_AFTERIMAGE_INTERVAL_SEC) {
      this.afterimageSpawnTimerSec -= AIR_DASH_AFTERIMAGE_INTERVAL_SEC;
      this.pushAfterimage(hero);
    }

    const fullyBlocked = Math.hypot(res.vx, res.vy) < 16;
    if (this.dashRemainingSec <= 0 || fullyBlocked) {
      this.dashRemainingSec = 0;
      const speed = Math.hypot(hero.vx, hero.vy);
      if (speed > FLIGHT_MAX_AIR_SPEED && speed > 1e-4) {
        const scale = FLIGHT_MAX_AIR_SPEED / speed;
        hero.setVelocity(hero.vx * scale, hero.vy * scale);
      }
      hero.setGrounded(res.grounded);
      hero.setMovementState(
        res.grounded
          ? Math.abs(hero.vx) > 2
            ? 'GroundWalk'
            : 'GroundIdle'
          : hero.isStaminaLocked
            ? 'StaminaFall'
            : 'AirborneDrift',
      );
      return true;
    }

    hero.setMovementState('AirDash');
    return false;
  }

  private stepShieldReflection(
    projectiles: readonly CombatProjectileTarget[],
    targets: readonly CombatTarget[],
  ): string[] {
    const hero = this.getHero();
    const reflectedIds: string[] = [];

    for (let i = 0; i < projectiles.length; i += 1) {
      const proj = projectiles[i];
      if (!proj.active || proj.reflected || proj.parryable === false) {
        continue;
      }
      if (
        !circleIntersectsCircle(
          hero.x,
          hero.y,
          SHIELD_AURA_WARD_RADIUS_PX,
          proj.x,
          proj.y,
          proj.radius,
        )
      ) {
        continue;
      }

      const source = proj.sourceEnemyId
        ? targets.find((t) => t.id === proj.sourceEnemyId && !t.defeated)
        : undefined;
      const speed = Math.max(80, Math.hypot(proj.vx, proj.vy)) * ANCIENT_ART_SHIELD_AURA_REFLECT_MULT;
      const dir = source
        ? normalizeVector2D(source.x - proj.x, source.y - proj.y)
        : normalizeVector2D(proj.x - hero.x, proj.y - hero.y);
      const safeDir = dir.active ? dir : normalizeVector2D(-proj.vx, -proj.vy);

      proj.vx = (safeDir.active ? safeDir.x : hero.facing) * speed;
      proj.vy = (safeDir.active ? safeDir.y : 0) * speed;
      proj.damage = Math.max(
        1,
        Math.round(proj.damage * ANCIENT_ART_SHIELD_AURA_REFLECT_MULT),
      );
      proj.reflected = true;

      this.shieldReflectedCount += 1;
      this.shieldFlashRemainingSec = 0.16;
      reflectedIds.push(proj.id);

      this.eventBus?.emit('combat:parry', {
        reflectedDamage: proj.damage,
        staminaRestored: 0,
      });
      this.eventBus?.emit('audio:sfxRequested', {
        sfxId: 'parry_clang',
        volume: 0.72,
      });
    }

    return reflectedIds;
  }

  private advanceVisualTimers(dt: number): void {
    if (dt <= 0) {
      return;
    }

    if (this.shieldRemainingSec > 0) {
      this.shieldRemainingSec = Math.max(0, this.shieldRemainingSec - dt);
      if (this.shieldRemainingSec <= 0) {
        this.shieldAbsorbRemaining = 0;
      }
    }
    if (this.shieldFlashRemainingSec > 0) {
      this.shieldFlashRemainingSec = Math.max(0, this.shieldFlashRemainingSec - dt);
    }

    for (let i = this.pulseWaves.length - 1; i >= 0; i -= 1) {
      const wave = this.pulseWaves[i];
      wave.remainingSec = Math.max(0, wave.remainingSec - dt);
      const progress = 1 - wave.remainingSec / wave.durationSec;
      wave.currentRadius = 14 + (wave.maxRadius - 14) * clampValue(progress, 0, 1);
      if (wave.remainingSec <= 0) {
        this.pulseWaves.splice(i, 1);
      }
    }

    for (let i = this.afterimages.length - 1; i >= 0; i -= 1) {
      const ghost = this.afterimages[i];
      ghost.remainingSec = Math.max(0, ghost.remainingSec - dt);
      if (ghost.remainingSec <= 0) {
        this.afterimages.splice(i, 1);
      }
    }
  }

  private pushAfterimage(hero: HeroEntity): void {
    if (this.afterimages.length >= MAX_AIR_DASH_AFTERIMAGES) {
      this.afterimages.shift();
    }
    this.afterimages.push({
      id: this.nextEffectId++,
      x: hero.x,
      y: hero.y,
      facing: hero.facing,
      tiltRad: hero.getTiltRad(),
      remainingSec: AIR_DASH_AFTERIMAGE_LIFE_SEC,
      durationSec: AIR_DASH_AFTERIMAGE_LIFE_SEC,
    });
  }
}

export function createAncientArtsAbilityRunner(
  options?: AncientArtsAbilityRunnerOptions,
): AncientArtsAbilityRunner {
  return new AncientArtsAbilityRunner(options);
}
