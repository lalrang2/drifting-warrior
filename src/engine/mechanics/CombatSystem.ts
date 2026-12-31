import type { AiAwarenessStage } from '../../data/schemas';
import type { Camera, CameraSnapshot } from '../core/Camera';
import { engineEventBus } from '../core/EventBus';
import type { EventBus } from '../core/EventBus';
import { FIXED_TIMESTEP_SEC, MAX_FRAME_DELTA_SEC } from '../core/GameLoop';
import type { InputManager } from '../core/InputManager';
import { normalizeVector2D } from '../core/InputVector';
import {
  HeroEntity,
  LOW_CROWN_SPAWN_PAD,
  createDefaultLowCrownHero,
} from '../entities/HeroEntity';
import type { SolidGroundPad } from '../entities/HeroEntity';
import {
  COMBAT_COMBO_WINDOW_SEC,
  COMBAT_ENEMY_CONTACT_BASE_DMG,
  COMBAT_HAT_STRIKE_BASE_DMG,
  COMBAT_HAT_STRIKE_MAX_DMG,
  COMBAT_HAZARD_KNOCKBACK_SPEED,
  COMBAT_HERO_IFRAMES_SEC,
  COMBAT_HERO_ROUND_HITBOX_RADIUS,
  COMBAT_HIT1_KNOCKBACK_SPEED,
  COMBAT_HIT2_KNOCKBACK_SPEED,
  COMBAT_KNOCKBACK_DECEL,
  COMBAT_KNOCKBACK_LOCK_SEC,
  COMBAT_KNOCKOUT_FADE_SEC,
  COMBAT_PARRY_HITSTOP_SEC,
  COMBAT_PARRY_REFLECT_MULT,
  COMBAT_PARRY_STAGGER_SEC,
  COMBAT_PARRY_STAMINA_RESTORE,
  COMBAT_PARRY_WINDOW_SEC,
  COMBAT_PLAYER_ACT_DPS_SCALE,
  COMBAT_POGO_BOUNCE_VY,
  COMBAT_POGO_HITBOX_HEIGHT,
  COMBAT_POGO_HITBOX_RADIUS,
  COMBAT_POGO_HITBOX_WIDTH,
  COMBAT_POGO_REACH_Y,
  COMBAT_POGO_STAMINA_REFUND,
  COMBAT_REPAIR_CHANNEL_SEC,
  COMBAT_REPAIR_HEAL_HP,
  COMBAT_STRIKE_COOLDOWN_SEC,
  COMBAT_SWEEP_ACTIVE_SEC,
  COMBAT_SWEEP_HITBOX_HEIGHT,
  COMBAT_SWEEP_HITBOX_RADIUS,
  COMBAT_SWEEP_HITBOX_WIDTH,
  COMBAT_SWEEP_REACH_PX,
  COMBAT_TAKEDOWNS_PER_REPAIR_CHARGE,
  circleIntersectsCircle,
  computeEnemyContactDamage,
  computeHeroMaxHp,
  computeHeroStrikeDamage,
  computeKnockbackVector,
} from './CombatPrimitives';
import type {
  CombatAttackKind,
  CombatParryFlash,
  CombatProjectileTarget,
  CombatScalingProfile,
  CombatStepInput,
  CombatStepResult,
  CombatStrikeSweep,
  CombatSystemSnapshot,
  CombatTarget,
} from './CombatPrimitives';

export interface CombatSystemOptions {
  hero?: HeroEntity;
  eventBus?: EventBus | null;
  respawnPad?: SolidGroundPad;
  activeSanctuaryId?: string;
  scaling?: Partial<CombatScalingProfile>;
}

export interface CombatDirectDamageOptions {
  source?: string;
  sourceX?: number;
  sourceY?: number;
  knockbackSpeed?: number;
  bypassInvulnerability?: boolean;
}

export interface CombatHatHitResult {
  hitTargetIds: string[];
  defeatedTargetIds: string[];
  didParry: boolean;
  reflectedProjectileIds: string[];
  staggeredTargetIds: string[];
  hitStopRequestedSec: number;
  shakeAmplitudePx: number;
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

function isInputManagerInstance(
  source: InputManager | CombatStepInput,
): source is InputManager {
  return typeof (source as InputManager).isActionJustPressed === 'function';
}

export function computeHatStrikeDamage(actScalingRank: number): number {
  const rank = clampValue(sanitizeFinite(actScalingRank, 0), 0, 4);
  const scaled = Math.round(
    COMBAT_HAT_STRIKE_BASE_DMG * Math.pow(COMBAT_PLAYER_ACT_DPS_SCALE, rank),
  );
  return clampValue(scaled, COMBAT_HAT_STRIKE_BASE_DMG, COMBAT_HAT_STRIKE_MAX_DMG);
}

export function readCombatInputFromManager(
  input: InputManager,
  hero: HeroEntity,
  activeHotbarSlot = 0,
  camera?: Camera | CameraSnapshot | null,
  targets?: readonly CombatTarget[],
  projectiles?: readonly CombatProjectileTarget[],
  activeSanctuaryId?: string,
): CombatStepInput {
  const keyJPressed = input.isActionJustPressed('combatStrike');
  const keyJBuffered =
    typeof input.isActionBuffered === 'function'
      ? input.isActionBuffered('combatStrike')
      : false;
  const slot1PrimaryPressed =
    activeHotbarSlot === 0 &&
    hero.state !== 'Possessing' &&
    input.isActionJustPressed('primaryAction');
  const slot1PrimaryBuffered =
    activeHotbarSlot === 0 &&
    hero.state !== 'Possessing' &&
    typeof input.isActionBuffered === 'function'
      ? input.isActionBuffered('primaryAction')
      : false;

  let aimDirX: number = hero.facing;
  let aimDirY = 0;
  const pointer = typeof input.getPointer === 'function' ? input.getPointer() : null;
  const leftClickNow =
    typeof input.isTokenJustPressed === 'function' &&
    input.isTokenJustPressed('MouseLeft');

  if (pointer && (pointer.insideCanvas || pointer.hasMoved || leftClickNow)) {
    const aim = input.getAimDirection(
      hero.x,
      hero.y,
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
    strikePressed: keyJPressed || slot1PrimaryPressed,
    strikeBuffered: keyJBuffered || slot1PrimaryBuffered,
    consumeStrikeBuffer: () => {
      input.consumeBufferedAction?.('combatStrike');
      if (activeHotbarSlot === 0) {
        input.consumeBufferedAction?.('primaryAction');
      }
    },
    downHeld: input.isActionHeld('moveDown'),
    healHeld: input.isActionHeld('heal'),
    healPressed: input.isActionJustPressed('heal'),
    aimDirX,
    aimDirY,
    targets,
    projectiles,
    activeSanctuaryId,
  };
}

export class CombatSystem {
  private hero: HeroEntity;
  private readonly eventBus: EventBus | null;
  private respawnPad: SolidGroundPad;
  private activeSanctuaryId: string;
  private scaling: CombatScalingProfile;

  private strikeCooldownRemainingSec = 0;
  private comboStep: 0 | 1 | 2 = 0;
  private comboWindowRemainingSec = 0;
  private parryWindowRemainingSec = 0;
  private hatParryWindowRemainingSec = 0;
  private knockbackLockRemainingSec = 0;
  private healChannelRemainingSec = 0;
  private isHealingChannel = false;
  private knockoutRemainingSec = 0;
  private takedownCount = 0;
  private lastSeenHeroIframesSec = 0;

  private nextSweepId = 1;
  private activeSweep: CombatStrikeSweep | null = null;
  private parryFlash: CombatParryFlash | null = null;
  private readonly hitIdsThisSwing = new Set<string>();
  private readonly parriedIdsThisSwing = new Set<string>();
  private pogoBouncedThisSwing = false;

  constructor(options: CombatSystemOptions = {}) {
    this.hero = options.hero ?? createDefaultLowCrownHero();
    this.eventBus =
      options.eventBus === undefined ? engineEventBus : options.eventBus;
    this.respawnPad = options.respawnPad ?? this.hero.getSpawnPad() ?? LOW_CROWN_SPAWN_PAD;
    this.activeSanctuaryId = options.activeSanctuaryId ?? this.respawnPad.id;
    this.scaling = {
      genuineFragments: options.scaling?.genuineFragments ?? 0,
      completedRestorations: options.scaling?.completedRestorations ?? 0,
      unlockedArtsCount:
        options.scaling?.unlockedArtsCount ?? this.hero.unlockedArts.length,
      aiAwarenessStage: (options.scaling?.aiAwarenessStage ?? 0) as AiAwarenessStage,
    };
    this.lastSeenHeroIframesSec = this.hero.getInvulnerabilityRemainingSec();
    this.syncMaxHp(true);
  }

  public getHero(): HeroEntity {
    return this.hero;
  }

  public setHero(hero: HeroEntity): void {
    this.hero = hero;
    this.respawnPad = hero.getSpawnPad() ?? LOW_CROWN_SPAWN_PAD;
    this.lastSeenHeroIframesSec = hero.getInvulnerabilityRemainingSec();
    this.syncMaxHp(false);
  }

  public setRespawnSanctuary(pad: SolidGroundPad, sanctuaryId = pad.id): void {
    this.respawnPad = pad;
    this.activeSanctuaryId = sanctuaryId;
    this.hero.setSpawnPad(pad);
  }

  public getActiveSanctuaryId(): string {
    return this.activeSanctuaryId;
  }

  public setScalingProfile(partial: Partial<CombatScalingProfile>): void {
    this.scaling = {
      genuineFragments:
        partial.genuineFragments ?? this.scaling.genuineFragments,
      completedRestorations:
        partial.completedRestorations ?? this.scaling.completedRestorations,
      unlockedArtsCount:
        partial.unlockedArtsCount ?? this.scaling.unlockedArtsCount,
      aiAwarenessStage: (
        partial.aiAwarenessStage ?? this.scaling.aiAwarenessStage
      ) as AiAwarenessStage,
    };
    this.syncMaxHp(false);
  }

  public getScalingProfile(): CombatScalingProfile {
    return { ...this.scaling };
  }

  public getActScalingRank(): number {
    const artRank = Math.max(
      this.scaling.unlockedArtsCount,
      this.hero.unlockedArts.length,
    );
    const fragRank = Math.floor(Math.max(0, this.scaling.genuineFragments) / 2);
    return clampValue(Math.max(artRank, fragRank), 0, 4);
  }

  public getStrikeDamage(comboHit: 1 | 2): number {
    return computeHeroStrikeDamage(this.getActScalingRank(), comboHit);
  }

  public getHatStrikeDamage(): number {
    return computeHatStrikeDamage(this.getActScalingRank());
  }

  public isKnockedOut(): boolean {
    return this.knockoutRemainingSec > 0 || this.hero.hp <= 0;
  }

  public isKnockbackLocked(): boolean {
    return this.knockbackLockRemainingSec > 0 || this.isKnockedOut();
  }

  public notifyHatLaunched(): void {
    this.hatParryWindowRemainingSec = COMBAT_PARRY_WINDOW_SEC;
  }

  public getActiveSweep(): CombatStrikeSweep | null {
    return this.activeSweep ? { ...this.activeSweep } : null;
  }

  public getParryFlash(): CombatParryFlash | null {
    return this.parryFlash ? { ...this.parryFlash } : null;
  }

  public restAtSanctuaryPad(pad: SolidGroundPad = this.respawnPad): void {
    this.setRespawnSanctuary(pad, pad.id);
    const prevHp = this.hero.hp;
    this.hero.hp = this.hero.maxHp;
    this.hero.repairCharges = this.hero.maxRepairCharges;
    this.hero.restoreFullStamina();
    this.healChannelRemainingSec = 0;
    this.isHealingChannel = false;
    this.knockoutRemainingSec = 0;
    this.knockbackLockRemainingSec = 0;
    const gained = Math.max(0, this.hero.hp - prevHp);
    if (gained > 0) {
      this.eventBus?.emit('player:healed', {
        amount: gained,
        currentHp: this.hero.hp,
        maxHp: this.hero.maxHp,
      });
    }
  }

  public respawnAtSanctuaryPad(): void {
    this.hero.respawnAtPad(this.respawnPad, 0);
    this.hero.hp = this.hero.maxHp;
    this.hero.repairCharges = this.hero.maxRepairCharges;
    this.hero.restoreFullStamina();
    this.hero.grantInvulnerability(COMBAT_HERO_IFRAMES_SEC);
    this.lastSeenHeroIframesSec = this.hero.getInvulnerabilityRemainingSec();
    this.knockoutRemainingSec = 0;
    this.knockbackLockRemainingSec = 0;
    this.healChannelRemainingSec = 0;
    this.isHealingChannel = false;
    this.activeSweep = null;
    this.parryWindowRemainingSec = 0;
    this.strikeCooldownRemainingSec = 0;
    this.comboStep = 0;
    this.comboWindowRemainingSec = 0;
    this.eventBus?.emit('player:healed', {
      amount: this.hero.maxHp,
      currentHp: this.hero.hp,
      maxHp: this.hero.maxHp,
    });
  }

  public applyHeroDamage(
    amount: number,
    options: CombatDirectDamageOptions = {},
  ): { damageApplied: number; knockedOut: boolean; healCancelled: boolean } {
    if (this.knockoutRemainingSec > 0 || this.hero.hp <= 0) {
      return { damageApplied: 0, knockedOut: true, healCancelled: false };
    }
    const sourceX = sanitizeFinite(options.sourceX, this.hero.x - this.hero.facing * 12);
    const sourceY = sanitizeFinite(options.sourceY, this.hero.y);
    const knockSpeed = Math.max(
      0,
      sanitizeFinite(options.knockbackSpeed, COMBAT_HAZARD_KNOCKBACK_SPEED),
    );
    const kb = computeKnockbackVector(
      sourceX,
      sourceY,
      this.hero.x,
      this.hero.y,
      knockSpeed,
      -95,
    );
    const res = this.hero.applyDamage(amount, {
      source: options.source ?? 'enemy_contact',
      iframeDurationSec: COMBAT_HERO_IFRAMES_SEC,
      bypassInvulnerability: options.bypassInvulnerability,
      knockbackVx: kb.vx,
      knockbackVy: kb.vy,
    });
    if (res.damageApplied <= 0) {
      return { damageApplied: 0, knockedOut: false, healCancelled: false };
    }

    this.lastSeenHeroIframesSec = this.hero.getInvulnerabilityRemainingSec();
    const healCancelled = this.isHealingChannel;
    this.healChannelRemainingSec = 0;
    this.isHealingChannel = false;
    this.knockbackLockRemainingSec = COMBAT_KNOCKBACK_LOCK_SEC;
    if (!res.knockedOut && this.hero.state !== 'Possessing') {
      this.hero.setMovementState('HitKnockback');
    }
    this.eventBus?.emit('player:damaged', {
      amount: res.damageApplied,
      currentHp: res.hpRemaining,
      maxHp: res.maxHp,
      source: res.source,
    });
    if (res.knockedOut) {
      this.beginKnockoutSequence();
    }
    return {
      damageApplied: res.damageApplied,
      knockedOut: res.knockedOut,
      healCancelled,
    };
  }

  public evaluateHatStrike(
    hatX: number,
    hatY: number,
    hatRadius: number,
    targets: readonly CombatTarget[] = [],
    projectiles: readonly CombatProjectileTarget[] = [],
    hitIdsOut?: Set<string>,
  ): CombatHatHitResult {
    const hitTargetIds: string[] = [];
    const defeatedTargetIds: string[] = [];
    const reflectedProjectileIds: string[] = [];
    const staggeredTargetIds: string[] = [];
    let didParry = false;
    let hitStopRequestedSec = 0;
    let shakeAmplitudePx = 0;
    const dmg = this.getHatStrikeDamage();
    const parryEligible = this.hatParryWindowRemainingSec > 0;

    if (parryEligible) {
      for (let i = 0; i < projectiles.length; i += 1) {
        const proj = projectiles[i];
        if (!proj.active || proj.reflected || proj.parryable === false) {
          continue;
        }
        if (circleIntersectsCircle(hatX, hatY, hatRadius, proj.x, proj.y, proj.radius)) {
          this.reflectEnemyProjectile(proj, targets, hatX, hatY);
          reflectedProjectileIds.push(proj.id);
          didParry = true;
          hitStopRequestedSec = Math.max(hitStopRequestedSec, COMBAT_PARRY_HITSTOP_SEC);
          shakeAmplitudePx = Math.max(shakeAmplitudePx, 2.5);
        }
      }
    }

    for (let i = 0; i < targets.length; i += 1) {
      const target = targets[i];
      if (target.defeated || target.possessed || hitIdsOut?.has(target.id)) {
        continue;
      }
      if (!circleIntersectsCircle(hatX, hatY, hatRadius, target.x, target.y, target.hitboxRadius)) {
        continue;
      }
      hitIdsOut?.add(target.id);
      const dmgRes = target.applyDamage(dmg);
      if (dmgRes.damageApplied > 0) {
        hitTargetIds.push(target.id);
        const kb = computeKnockbackVector(hatX, hatY, target.x, target.y, COMBAT_HIT1_KNOCKBACK_SPEED);
        target.vx = kb.vx;
        target.vy = kb.vy;
        hitStopRequestedSec = Math.max(hitStopRequestedSec, 0.035);
      }
      if (parryEligible && target.isAttacking) {
        target.applyStun?.(COMBAT_PARRY_STAGGER_SEC);
        staggeredTargetIds.push(target.id);
        this.awardParryEffects(target.x, target.y, dmg);
        didParry = true;
        hitStopRequestedSec = Math.max(hitStopRequestedSec, COMBAT_PARRY_HITSTOP_SEC);
        shakeAmplitudePx = Math.max(shakeAmplitudePx, 2.5);
      }
      if (dmgRes.destroyed) {
        defeatedTargetIds.push(target.id);
        this.recordTakedown();
      }
    }

    return {
      hitTargetIds,
      defeatedTargetIds,
      didParry,
      reflectedProjectileIds,
      staggeredTargetIds,
      hitStopRequestedSec,
      shakeAmplitudePx,
    };
  }

  public update(
    input: InputManager | CombatStepInput,
    activeHotbarSlot = 0,
    camera: Camera | CameraSnapshot | null = null,
    dt: number = FIXED_TIMESTEP_SEC,
    targets?: readonly CombatTarget[],
    projectiles?: readonly CombatProjectileTarget[],
    activeSanctuaryId?: string,
  ): CombatStepResult {
    const stepInput = isInputManagerInstance(input)
      ? readCombatInputFromManager(
          input,
          this.hero,
          activeHotbarSlot,
          camera,
          targets,
          projectiles,
          activeSanctuaryId,
        )
      : input;
    return this.step(stepInput, dt);
  }

  public step(
    input: CombatStepInput = {},
    dt: number = FIXED_TIMESTEP_SEC,
  ): CombatStepResult {
    const safeDt =
      typeof dt === 'number' && Number.isFinite(dt) && dt > 0
        ? Math.min(dt, MAX_FRAME_DELTA_SEC)
        : 0;

    if (input.activeSanctuaryId) {
      this.activeSanctuaryId = input.activeSanctuaryId;
    }

    if (this.hero.hp <= 0 && this.knockoutRemainingSec <= 0) {
      this.beginKnockoutSequence();
    }

    if (this.knockoutRemainingSec > 0) {
      this.hero.setVelocity(0, 0);
      this.knockoutRemainingSec = Math.max(0, this.knockoutRemainingSec - safeDt);
      const respawned = this.knockoutRemainingSec <= 0;
      if (respawned) {
        this.respawnAtSanctuaryPad();
      }
      return {
        didStrike: false,
        strikeKind: null,
        hitTargetIds: [],
        defeatedTargetIds: [],
        didPogoBounce: false,
        didParry: false,
        reflectedProjectileIds: [],
        staggeredTargetIds: [],
        heroDamageTaken: 0,
        heroHealedAmount: respawned ? this.hero.maxHp : 0,
        healChannelCancelled: false,
        knockedOut: !respawned,
        respawned,
        hitStopRequestedSec: 0,
        shakeAmplitudePx: 0,
      };
    }

    this.advanceTimers(safeDt);

    let didStrike = false;
    let strikeKind: CombatAttackKind | null = null;
    const hitTargetIds: string[] = [];
    const defeatedTargetIds: string[] = [];
    const reflectedProjectileIds: string[] = [];
    const staggeredTargetIds: string[] = [];
    const skipContactIds = new Set<string>();
    let didPogoBounce = false;
    let didParry = false;
    let heroDamageTaken = 0;
    let heroHealedAmount = 0;
    let healChannelCancelled = false;
    let knockedOut = false;
    let hitStopRequestedSec = 0;
    let shakeAmplitudePx = 0;

    const targets = input.targets ?? [];
    const projectiles = input.projectiles ?? [];
    const canAct = this.hero.state !== 'Possessing' && this.hero.state !== 'ScriptedCutscene';

    const wantsStrike = Boolean(input.strikePressed || input.strikeBuffered);
    if (canAct && wantsStrike && this.strikeCooldownRemainingSec <= 0) {
      input.consumeStrikeBuffer?.();
      const started = this.beginStrikeSweep(input);
      didStrike = true;
      strikeKind = started.kind;
      this.healChannelRemainingSec = 0;
      this.isHealingChannel = false;
    }

    if (this.activeSweep) {
      this.updateActiveSweepPosition();
      const sweep = this.activeSweep;

      if (sweep.parryActive) {
        for (let i = 0; i < projectiles.length; i += 1) {
          const proj = projectiles[i];
          if (!proj.active || proj.reflected || proj.parryable === false) {
            continue;
          }
          if (circleIntersectsCircle(sweep.x, sweep.y, sweep.radius, proj.x, proj.y, proj.radius)) {
            this.reflectEnemyProjectile(proj, targets, sweep.x, sweep.y);
            reflectedProjectileIds.push(proj.id);
            didParry = true;
            hitStopRequestedSec = Math.max(hitStopRequestedSec, COMBAT_PARRY_HITSTOP_SEC);
            shakeAmplitudePx = Math.max(shakeAmplitudePx, 2.5);
            if (sweep.kind === 'pogo' && !this.pogoBouncedThisSwing) {
              this.triggerPogoBounce();
              didPogoBounce = true;
            }
          }
        }
      }

      for (let i = 0; i < targets.length; i += 1) {
        const target = targets[i];
        if (target.defeated || target.possessed || this.hitIdsThisSwing.has(target.id)) {
          continue;
        }
        if (!circleIntersectsCircle(sweep.x, sweep.y, sweep.radius, target.x, target.y, target.hitboxRadius)) {
          continue;
        }
        this.hitIdsThisSwing.add(target.id);
        skipContactIds.add(target.id);

        if (sweep.parryActive && target.isAttacking && !this.parriedIdsThisSwing.has(target.id)) {
          this.parriedIdsThisSwing.add(target.id);
          target.applyStun?.(COMBAT_PARRY_STAGGER_SEC);
          staggeredTargetIds.push(target.id);
          this.awardParryEffects(target.x, target.y, sweep.damage);
          didParry = true;
          hitStopRequestedSec = Math.max(hitStopRequestedSec, COMBAT_PARRY_HITSTOP_SEC);
          shakeAmplitudePx = Math.max(shakeAmplitudePx, 2.5);
        }

        if (sweep.kind === 'pogo' && !this.pogoBouncedThisSwing && (target.hp > 0 || target.isMetalHazard)) {
          this.triggerPogoBounce();
          didPogoBounce = true;
        }

        if (!target.isMetalHazard) {
          const dmgRes = target.applyDamage(sweep.damage);
          if (dmgRes.damageApplied > 0) {
            hitTargetIds.push(target.id);
            const kb = computeKnockbackVector(this.hero.x, this.hero.y, target.x, target.y, sweep.knockbackSpeed);
            target.vx = kb.vx;
            target.vy = kb.vy;
            hitStopRequestedSec = Math.max(hitStopRequestedSec, 0.05);
            shakeAmplitudePx = Math.max(shakeAmplitudePx, 1.8);
            this.eventBus?.emit('audio:sfxRequested', { sfxId: 'hat_strike_hit', volume: 0.72 });
          }
          if (dmgRes.destroyed) {
            defeatedTargetIds.push(target.id);
            this.recordTakedown();
          }
        }
      }
    }

    if (canAct && !this.isKnockbackLocked()) {
      const canHeal =
        this.hero.repairCharges > 0 &&
        this.hero.hp < this.hero.maxHp &&
        (this.isHealingChannel ? Boolean(input.healHeld) : Boolean(input.healPressed || input.healHeld));
      if (canHeal) {
        if (!this.isHealingChannel) {
          this.isHealingChannel = true;
          this.healChannelRemainingSec = COMBAT_REPAIR_CHANNEL_SEC;
        } else {
          this.healChannelRemainingSec = Math.max(0, this.healChannelRemainingSec - safeDt);
        }
        if (this.healChannelRemainingSec <= 0) {
          this.hero.repairCharges = Math.max(0, this.hero.repairCharges - 1);
          heroHealedAmount = this.hero.heal(COMBAT_REPAIR_HEAL_HP);
          this.isHealingChannel = false;
          this.healChannelRemainingSec = 0;
          this.eventBus?.emit('player:healed', {
            amount: heroHealedAmount,
            currentHp: this.hero.hp,
            maxHp: this.hero.maxHp,
          });
          this.eventBus?.emit('audio:sfxRequested', { sfxId: 'repair_heal', volume: 0.75 });
        }
      } else if (this.isHealingChannel) {
        this.isHealingChannel = false;
        this.healChannelRemainingSec = 0;
        healChannelCancelled = true;
      }
    }

    if (canAct && !this.hero.isInvulnerable() && this.knockoutRemainingSec <= 0) {
      for (let i = 0; i < projectiles.length; i += 1) {
        const proj = projectiles[i];
        if (!proj.active || proj.reflected) {
          continue;
        }
        if (
          circleIntersectsCircle(
            this.hero.x,
            this.hero.y,
            COMBAT_HERO_ROUND_HITBOX_RADIUS,
            proj.x,
            proj.y,
            proj.radius,
          )
        ) {
          const dmgOut = this.applyHeroDamage(proj.damage, {
            source: 'enemy_projectile',
            sourceX: proj.x,
            sourceY: proj.y,
            knockbackSpeed: COMBAT_HAZARD_KNOCKBACK_SPEED,
          });
          if (dmgOut.damageApplied > 0) {
            heroDamageTaken += dmgOut.damageApplied;
            if (dmgOut.healCancelled) {
              healChannelCancelled = true;
            }
            if (dmgOut.knockedOut) {
              knockedOut = true;
            }
            shakeAmplitudePx = Math.max(shakeAmplitudePx, 2.5);
            break;
          }
        }
      }
    }

    if (
      canAct &&
      heroDamageTaken === 0 &&
      !this.hero.isInvulnerable() &&
      this.knockoutRemainingSec <= 0
    ) {
      for (let i = 0; i < targets.length; i += 1) {
        const target = targets[i];
        if (
          target.defeated ||
          target.possessed ||
          skipContactIds.has(target.id) ||
          (target.contactDamage !== undefined && target.contactDamage <= 0)
        ) {
          continue;
        }
        if (
          circleIntersectsCircle(
            this.hero.x,
            this.hero.y,
            COMBAT_HERO_ROUND_HITBOX_RADIUS,
            target.x,
            target.y,
            target.hitboxRadius,
          )
        ) {
          const contactDmg = target.isMetalHazard
            ? target.contactDamage ?? COMBAT_ENEMY_CONTACT_BASE_DMG
            : computeEnemyContactDamage(
                target.contactDamage ?? COMBAT_ENEMY_CONTACT_BASE_DMG,
                this.scaling.aiAwarenessStage,
              );
          const dmgOut = this.applyHeroDamage(contactDmg, {
            source: target.isMetalHazard ? 'metal_hazard' : `enemy_${target.id}`,
            sourceX: target.x,
            sourceY: target.y,
            knockbackSpeed: COMBAT_HAZARD_KNOCKBACK_SPEED,
          });
          if (dmgOut.damageApplied > 0) {
            heroDamageTaken += dmgOut.damageApplied;
            if (dmgOut.healCancelled) {
              healChannelCancelled = true;
            }
            if (dmgOut.knockedOut) {
              knockedOut = true;
            }
            shakeAmplitudePx = Math.max(shakeAmplitudePx, 2.5);
            break;
          }
        }
      }
    }

    return {
      didStrike,
      strikeKind,
      hitTargetIds,
      defeatedTargetIds,
      didPogoBounce,
      didParry,
      reflectedProjectileIds,
      staggeredTargetIds,
      heroDamageTaken,
      heroHealedAmount,
      healChannelCancelled,
      knockedOut,
      respawned: false,
      hitStopRequestedSec,
      shakeAmplitudePx,
    };
  }

  public getSnapshot(): CombatSystemSnapshot {
    return {
      hp: this.hero.hp,
      maxHp: this.hero.maxHp,
      repairCharges: this.hero.repairCharges,
      maxRepairCharges: this.hero.maxRepairCharges,
      invulnerableRemainingSec: this.hero.getInvulnerabilityRemainingSec(),
      isInvulnerable: this.hero.isInvulnerable(),
      strikeCooldownRemainingSec: this.strikeCooldownRemainingSec,
      comboStep: this.comboStep,
      comboWindowRemainingSec: this.comboWindowRemainingSec,
      parryWindowRemainingSec: this.parryWindowRemainingSec,
      healChannelRemainingSec: this.healChannelRemainingSec,
      isHealing: this.isHealingChannel,
      knockoutRemainingSec: this.knockoutRemainingSec,
      isKnockedOut: this.isKnockedOut(),
      takedownCount: this.takedownCount,
      activeSweep: this.getActiveSweep(),
      parryFlash: this.getParryFlash(),
      strikeDamageHit1: this.getStrikeDamage(1),
      strikeDamageHit2: this.getStrikeDamage(2),
      hatStrikeDamage: this.getHatStrikeDamage(),
      heroHitbox: {
        x: this.hero.x,
        y: this.hero.y,
        radius: COMBAT_HERO_ROUND_HITBOX_RADIUS,
      },
    };
  }

  private syncMaxHp(healToFull: boolean): void {
    const targetMax = computeHeroMaxHp(
      this.scaling.genuineFragments,
      this.scaling.completedRestorations,
    );
    const prevMax = this.hero.maxHp;
    if (targetMax !== prevMax) {
      this.hero.maxHp = targetMax;
      if (targetMax > prevMax) {
        this.hero.hp = Math.min(targetMax, this.hero.hp + (targetMax - prevMax));
      } else {
        this.hero.hp = Math.min(targetMax, this.hero.hp);
      }
    }
    if (healToFull) {
      this.hero.hp = this.hero.maxHp;
    }
  }

  private advanceTimers(safeDt: number): void {
    if (safeDt <= 0) {
      return;
    }

    const currentIframes = this.hero.getInvulnerabilityRemainingSec();
    if (currentIframes > 0) {
      if (Math.abs(currentIframes - this.lastSeenHeroIframesSec) < 1e-6) {
        this.hero.advanceInvulnerability(safeDt);
        this.lastSeenHeroIframesSec = this.hero.getInvulnerabilityRemainingSec();
      } else {
        this.lastSeenHeroIframesSec = currentIframes;
      }
    } else {
      this.lastSeenHeroIframesSec = 0;
    }

    if (this.strikeCooldownRemainingSec > 0) {
      this.strikeCooldownRemainingSec = Math.max(
        0,
        this.strikeCooldownRemainingSec - safeDt,
      );
    }

    if (this.comboWindowRemainingSec > 0) {
      this.comboWindowRemainingSec = Math.max(
        0,
        this.comboWindowRemainingSec - safeDt,
      );
      if (this.comboWindowRemainingSec <= 0) {
        this.comboStep = 0;
      }
    }

    if (this.parryWindowRemainingSec > 0) {
      this.parryWindowRemainingSec = Math.max(
        0,
        this.parryWindowRemainingSec - safeDt,
      );
    }

    if (this.hatParryWindowRemainingSec > 0) {
      this.hatParryWindowRemainingSec = Math.max(
        0,
        this.hatParryWindowRemainingSec - safeDt,
      );
    }

    if (this.knockbackLockRemainingSec > 0) {
      this.knockbackLockRemainingSec = Math.max(
        0,
        this.knockbackLockRemainingSec - safeDt,
      );
      const speedX = Math.abs(this.hero.vx);
      const decelStep = COMBAT_KNOCKBACK_DECEL * safeDt;
      if (speedX <= decelStep) {
        this.hero.vx = 0;
      } else {
        this.hero.vx -= Math.sign(this.hero.vx) * decelStep;
      }
      if (this.knockbackLockRemainingSec <= 0 && this.hero.state === 'HitKnockback') {
        this.hero.setMovementState(
          this.hero.grounded
            ? 'GroundIdle'
            : this.hero.isStaminaLocked
              ? 'StaminaFall'
              : 'AirborneDrift',
        );
      }
    }

    if (this.activeSweep) {
      const nextRemaining = Math.max(0, this.activeSweep.remainingSec - safeDt);
      if (nextRemaining <= 0) {
        this.activeSweep = null;
      } else {
        this.activeSweep = {
          ...this.activeSweep,
          remainingSec: nextRemaining,
          parryActive: this.parryWindowRemainingSec > 0,
        };
      }
    }

    if (this.parryFlash) {
      const nextFlash = Math.max(0, this.parryFlash.remainingSec - safeDt);
      if (nextFlash <= 0) {
        this.parryFlash = null;
      } else {
        this.parryFlash = {
          ...this.parryFlash,
          remainingSec: nextFlash,
        };
      }
    }
  }

  private beginStrikeSweep(input: CombatStepInput): CombatStrikeSweep {
    const isPogo = !this.hero.grounded && Boolean(input.downHeld);
    let kind: CombatAttackKind;
    let damage: number;
    let knockbackSpeed: number;
    let width: number;
    let height: number;
    let radius: number;
    let dirX: number = this.hero.facing;
    let dirY = 0;

    if (isPogo) {
      kind = 'pogo';
      damage = this.getStrikeDamage(1);
      knockbackSpeed = COMBAT_HIT1_KNOCKBACK_SPEED;
      width = COMBAT_POGO_HITBOX_WIDTH;
      height = COMBAT_POGO_HITBOX_HEIGHT;
      radius = COMBAT_POGO_HITBOX_RADIUS;
      dirX = 0;
      dirY = 1;
    } else {
      const isSecondHit =
        this.comboStep === 1 && this.comboWindowRemainingSec > 0;
      kind = isSecondHit ? 'strike2' : 'strike1';
      const comboHit: 1 | 2 = isSecondHit ? 2 : 1;
      damage = this.getStrikeDamage(comboHit);
      knockbackSpeed = isSecondHit
        ? COMBAT_HIT2_KNOCKBACK_SPEED
        : COMBAT_HIT1_KNOCKBACK_SPEED;
      width = COMBAT_SWEEP_HITBOX_WIDTH;
      height = COMBAT_SWEEP_HITBOX_HEIGHT;
      radius = COMBAT_SWEEP_HITBOX_RADIUS;

      const aim = normalizeVector2D(
        input.aimDirX ?? this.hero.facing,
        input.aimDirY ?? 0,
      );
      if (aim.active) {
        dirX = aim.x;
        dirY = aim.y;
        if (Math.abs(dirX) >= 0.15) {
          this.hero.setFacing(dirX < 0 ? -1 : 1);
        }
      }
      this.comboStep = comboHit;
      this.comboWindowRemainingSec = isSecondHit ? 0 : COMBAT_COMBO_WINDOW_SEC;
    }

    this.strikeCooldownRemainingSec = COMBAT_STRIKE_COOLDOWN_SEC;
    this.parryWindowRemainingSec = COMBAT_PARRY_WINDOW_SEC;
    this.hitIdsThisSwing.clear();
    this.parriedIdsThisSwing.clear();
    this.pogoBouncedThisSwing = false;

    const reach = kind === 'pogo' ? COMBAT_POGO_REACH_Y : COMBAT_SWEEP_REACH_PX;
    const sweep: CombatStrikeSweep = {
      id: this.nextSweepId,
      kind,
      x: this.hero.x + dirX * reach,
      y: this.hero.y + dirY * reach,
      width,
      height,
      radius,
      dirX,
      dirY,
      damage,
      knockbackSpeed,
      remainingSec: COMBAT_SWEEP_ACTIVE_SEC,
      durationSec: COMBAT_SWEEP_ACTIVE_SEC,
      parryActive: true,
    };
    this.nextSweepId += 1;
    this.activeSweep = sweep;
    this.eventBus?.emit('audio:sfxRequested', {
      sfxId: kind === 'strike2' ? 'hat_strike_combo' : 'hat_strike',
      volume: 0.65,
    });
    return sweep;
  }

  private updateActiveSweepPosition(): void {
    if (!this.activeSweep) {
      return;
    }
    const reach =
      this.activeSweep.kind === 'pogo'
        ? COMBAT_POGO_REACH_Y
        : COMBAT_SWEEP_REACH_PX;
    this.activeSweep = {
      ...this.activeSweep,
      x: this.hero.x + this.activeSweep.dirX * reach,
      y: this.hero.y + this.activeSweep.dirY * reach,
      parryActive: this.parryWindowRemainingSec > 0,
    };
  }

  private triggerPogoBounce(): void {
    this.pogoBouncedThisSwing = true;
    this.hero.setVelocity(this.hero.vx, COMBAT_POGO_BOUNCE_VY);
    this.hero.setStamina(this.hero.stamina + COMBAT_POGO_STAMINA_REFUND);
    this.hero.triggerJumpStretch();
    this.eventBus?.emit('audio:sfxRequested', {
      sfxId: 'pogo_bounce',
      volume: 0.7,
    });
  }

  private reflectEnemyProjectile(
    proj: CombatProjectileTarget,
    targets: readonly CombatTarget[],
    fxX: number,
    fxY: number,
  ): void {
    const speed = Math.max(180, Math.hypot(proj.vx, proj.vy));
    const sender = proj.sourceEnemyId
      ? targets.find((target) => target.id === proj.sourceEnemyId && !target.defeated)
      : undefined;
    const rawDirX = sender ? sender.x - proj.x : -proj.vx;
    const rawDirY = sender ? sender.y - proj.y : -proj.vy;
    const norm = normalizeVector2D(rawDirX, rawDirY);
    const rx = norm.active ? norm.x : this.hero.facing;
    const ry = norm.active ? norm.y : 0;
    const reflectedDamage = Math.max(
      1,
      Math.round(proj.damage * COMBAT_PARRY_REFLECT_MULT),
    );

    proj.vx = rx * speed;
    proj.vy = ry * speed;
    proj.damage = reflectedDamage;
    proj.reflected = true;
    this.awardParryEffects(fxX, fxY, reflectedDamage);
  }

  private awardParryEffects(
    fxX: number,
    fxY: number,
    reflectedDamage: number,
  ): void {
    this.hero.setStamina(this.hero.stamina + COMBAT_PARRY_STAMINA_RESTORE);
    this.parryFlash = {
      x: fxX,
      y: fxY,
      reflectedDamage,
      remainingSec: 0.24,
      durationSec: 0.24,
    };
    this.eventBus?.emit('combat:parry', {
      reflectedDamage,
      staminaRestored: COMBAT_PARRY_STAMINA_RESTORE,
    });
    this.eventBus?.emit('audio:sfxRequested', {
      sfxId: 'parry_clang',
      volume: 0.85,
    });
  }

  private recordTakedown(): void {
    this.takedownCount += 1;
    if (
      this.takedownCount % COMBAT_TAKEDOWNS_PER_REPAIR_CHARGE === 0 &&
      this.hero.repairCharges < this.hero.maxRepairCharges
    ) {
      this.hero.repairCharges += 1;
    }
  }

  private beginKnockoutSequence(): void {
    this.knockoutRemainingSec = COMBAT_KNOCKOUT_FADE_SEC;
    this.healChannelRemainingSec = 0;
    this.isHealingChannel = false;
    this.activeSweep = null;
    this.knockbackLockRemainingSec = 0;
    this.hero.setVelocity(0, 0);
    this.eventBus?.emit('player:knockout', {
      respawnSanctuaryId: this.activeSanctuaryId,
    });
  }
}

export function createCombatSystem(
  options?: CombatSystemOptions,
): CombatSystem {
  return new CombatSystem(options);
}
