import { engineEventBus } from '../core/EventBus';
import type { EventBus } from '../core/EventBus';
import { FIXED_TIMESTEP_SEC, MAX_FRAME_DELTA_SEC } from '../core/GameLoop';
import { HeroEntity, createDefaultLowCrownHero } from '../entities/HeroEntity';
import {
  STAMINA_DEFAULT_MAX,
  STAMINA_EXPANDED_MAX,
  STAMINA_REGEN_GROUND,
  STAMINA_REGEN_GROUND_EXPANDED,
} from '../physics/PlayerController';
import {
  COMBAT_PLAYER_ACT_DPS_SCALE,
  computeHeroStrikeDamage,
} from './CombatPrimitives';
import { CombatSystem, computeHatStrikeDamage } from './CombatSystem';

export type AncientArtId = 1 | 2 | 3 | 4;
export type AncientArtKind = 'passive' | 'active';

export const ANCIENT_ART_IDS: readonly AncientArtId[] = Object.freeze([
  1,
  2,
  3,
  4,
]);

export const ANCIENT_ART_STAMINA_BASE_MAX = STAMINA_DEFAULT_MAX;
export const ANCIENT_ART_STAMINA_EXPANDED_MAX = STAMINA_EXPANDED_MAX;
export const ANCIENT_ART_GROUND_REGEN_BASE = STAMINA_REGEN_GROUND;
export const ANCIENT_ART_GROUND_REGEN_EXPANDED = STAMINA_REGEN_GROUND_EXPANDED;

export const ANCIENT_ART_DPS_SCALE_PER_ACT = COMBAT_PLAYER_ACT_DPS_SCALE;
export const ANCIENT_ART_AI_HP_SCALE_PER_STAGE = 1.12;
export const ANCIENT_ART_MAX_SCALING_RANK = 4;

export const ANCIENT_ART_RESONANCE_RADIUS_PX = 110;
export const ANCIENT_ART_RESONANCE_BASE_DMG = 22;
export const ANCIENT_ART_RESONANCE_COOLDOWN_SEC = 4.0;
export const ANCIENT_ART_RESONANCE_STAMINA_COST = 12;
export const ANCIENT_ART_RESONANCE_DURATION_SEC = 0.35;

export const ANCIENT_ART_AIR_DASH_SPEED = 320;
export const ANCIENT_ART_AIR_DASH_DURATION_SEC = 0.22;
export const ANCIENT_ART_AIR_DASH_IFRAMES_SEC = 0.18;
export const ANCIENT_ART_AIR_DASH_COOLDOWN_SEC = 1.8;
export const ANCIENT_ART_AIR_DASH_STAMINA_COST = 15;

export const ANCIENT_ART_SHIELD_AURA_DURATION_SEC = 1.4;
export const ANCIENT_ART_SHIELD_AURA_ABSORB_CAP = 40;
export const ANCIENT_ART_SHIELD_AURA_REFLECT_MULT = 1.5;
export const ANCIENT_ART_SHIELD_AURA_COOLDOWN_SEC = 8.0;
export const ANCIENT_ART_SHIELD_AURA_STAMINA_COST = 20;

export interface AncientArtSpec {
  readonly artId: AncientArtId;
  readonly name: string;
  readonly kind: AncientArtKind;
  readonly unlockAct: number;
  readonly regionName: string;
  readonly keybindHint: string;
  readonly cooldownSec: number;
  readonly staminaCost: number;
  readonly durationSec: number;
  readonly description: string;
}

export const ANCIENT_ART_SPECS: Readonly<Record<AncientArtId, AncientArtSpec>> =
  Object.freeze({
    1: Object.freeze({
      artId: 1,
      name: 'Stamina Expansion',
      kind: 'passive',
      unlockAct: 2,
      regionName: 'Spindle Heights',
      keybindHint: 'Passive',
      cooldownSec: 0,
      staminaCost: 0,
      durationSec: 0,
      description:
        'Expands thruster stamina pool from 100 to 140 and boosts ground recharge from +55/s to +70/s.',
    }),
    2: Object.freeze({
      artId: 2,
      name: 'Resonance Pulse',
      kind: 'active',
      unlockAct: 4,
      regionName: 'Emberglass Reach',
      keybindHint: 'KeyR',
      cooldownSec: ANCIENT_ART_RESONANCE_COOLDOWN_SEC,
      staminaCost: ANCIENT_ART_RESONANCE_STAMINA_COST,
      durationSec: ANCIENT_ART_RESONANCE_DURATION_SEC,
      description:
        'Emits an expanding 110px acoustic ring dealing scaled damage, interrupting telegraphs, ringing pillars, and revealing secrets.',
    }),
    3: Object.freeze({
      artId: 3,
      name: 'Air-Dash',
      kind: 'active',
      unlockAct: 6,
      regionName: 'Verdant Circuit',
      keybindHint: 'KeyC',
      cooldownSec: ANCIENT_ART_AIR_DASH_COOLDOWN_SEC,
      staminaCost: ANCIENT_ART_AIR_DASH_STAMINA_COST,
      durationSec: ANCIENT_ART_AIR_DASH_DURATION_SEC,
      description:
        '220ms directional burst at 320 px/s with 180ms invulnerability frames; usable even during StaminaFall with 15+ stamina.',
    }),
    4: Object.freeze({
      artId: 4,
      name: 'Shield Aura',
      kind: 'active',
      unlockAct: 7,
      regionName: 'Aerie of Bells',
      keybindHint: 'KeyV',
      cooldownSec: ANCIENT_ART_SHIELD_AURA_COOLDOWN_SEC,
      staminaCost: ANCIENT_ART_SHIELD_AURA_STAMINA_COST,
      durationSec: ANCIENT_ART_SHIELD_AURA_DURATION_SEC,
      description:
        'Projects a 1.4s golden-teal ward absorbing one hit up to 40 damage and reflecting projectiles at 1.5x.',
    }),
  });

export interface AncientArtScalingInput {
  readonly unlockedArtsCount?: number;
  readonly currentAct?: number;
  readonly genuineFragments?: number;
}

export interface AncientArtUnlockOptions {
  readonly refillStaminaOnUnlock?: boolean;
  readonly emitEvent?: boolean;
}

export interface AncientArtUnlockResult {
  readonly artId: AncientArtId;
  readonly name: string;
  readonly newlyUnlocked: boolean;
  readonly unlockedArts: readonly AncientArtId[];
  readonly maxStamina: number;
  readonly groundRegenPerSec: number;
  readonly scalingRank: number;
  readonly dpsMultiplier: number;
}

export type AncientArtActivationFailureReason =
  | 'ok'
  | 'not_unlocked'
  | 'passive_art'
  | 'on_cooldown'
  | 'insufficient_stamina'
  | 'stamina_locked'
  | 'invalid_state';

export interface AncientArtActivationResult {
  readonly activated: boolean;
  readonly artId: AncientArtId;
  readonly reason: AncientArtActivationFailureReason;
  readonly staminaRemaining: number;
  readonly cooldownSec: number;
  readonly activeDurationSec: number;
}

export interface AncientArtSlotSnapshot {
  readonly artId: AncientArtId;
  readonly name: string;
  readonly kind: AncientArtKind;
  readonly unlockAct: number;
  readonly unlocked: boolean;
  readonly keybindHint: string;
  readonly staminaCost: number;
  readonly cooldownSec: number;
  readonly cooldownRemainingSec: number;
  readonly cooldownFraction: number;
  readonly activeRemainingSec: number;
  readonly active: boolean;
  readonly readyToUse: boolean;
}

export interface AncientArtsSnapshot {
  readonly unlockedArts: readonly AncientArtId[];
  readonly unlockedCount: number;
  readonly staminaExpanded: boolean;
  readonly maxStamina: number;
  readonly groundRegenPerSec: number;
  readonly currentAct: number;
  readonly genuineFragments: number;
  readonly scalingRank: number;
  readonly dpsMultiplier: number;
  readonly strikeDamageHit1: number;
  readonly strikeDamageHit2: number;
  readonly hatStrikeDamage: number;
  readonly resonancePulseDamage: number;
  readonly slots: readonly AncientArtSlotSnapshot[];
}

export interface AncientArtsSystemOptions {
  readonly hero?: HeroEntity;
  readonly combatSystem?: CombatSystem | null;
  readonly eventBus?: EventBus | null;
  readonly unlockedArts?: readonly number[];
  readonly currentAct?: number;
  readonly genuineFragments?: number;
}

interface ArtSlotRuntime {
  cooldownRemainingSec: number;
  activeRemainingSec: number;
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

export function isAncientArtId(value: number): value is AncientArtId {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

export function getAncientArtSpec(artId: AncientArtId): AncientArtSpec {
  return ANCIENT_ART_SPECS[artId];
}

export function resolveActScalingRank(currentAct: number): number {
  const act = Math.max(0, Math.floor(sanitizeFinite(currentAct, 0)));
  if (act >= 7) {
    return 4;
  }
  if (act >= 6) {
    return 3;
  }
  return clampValue(Math.floor(act / 2), 0, ANCIENT_ART_MAX_SCALING_RANK);
}

export function resolveAncientArtScalingRank(
  input: AncientArtScalingInput,
): number {
  const unlockedRank = clampValue(
    Math.floor(sanitizeFinite(input.unlockedArtsCount, 0)),
    0,
    ANCIENT_ART_MAX_SCALING_RANK,
  );
  const actRank = resolveActScalingRank(input.currentAct ?? 0);
  const fragmentRank = clampValue(
    Math.floor(Math.max(0, sanitizeFinite(input.genuineFragments, 0)) / 2),
    0,
    ANCIENT_ART_MAX_SCALING_RANK,
  );
  return clampValue(
    Math.max(unlockedRank, actRank, fragmentRank),
    0,
    ANCIENT_ART_MAX_SCALING_RANK,
  );
}

export function computeAncientArtDpsMultiplier(scalingRank: number): number {
  const rank = clampValue(
    Math.floor(sanitizeFinite(scalingRank, 0)),
    0,
    ANCIENT_ART_MAX_SCALING_RANK,
  );
  return Math.pow(ANCIENT_ART_DPS_SCALE_PER_ACT, rank);
}

export function computeAncientArtScaledDamage(
  baseDamage: number,
  scalingRank: number,
  maxCap?: number,
): number {
  const safeBase = Math.max(0, sanitizeFinite(baseDamage, 0));
  const scaled = Math.round(safeBase * computeAncientArtDpsMultiplier(scalingRank));
  if (typeof maxCap === 'number' && Number.isFinite(maxCap)) {
    return Math.min(Math.max(safeBase, maxCap), Math.max(safeBase, scaled));
  }
  return Math.max(safeBase, scaled);
}

export function computeAncientArtAiHpMultiplier(
  aiAwarenessStage: number,
): number {
  const stage = clampValue(
    Math.floor(sanitizeFinite(aiAwarenessStage, 0)),
    0,
    ANCIENT_ART_MAX_SCALING_RANK,
  );
  return Math.pow(ANCIENT_ART_AI_HP_SCALE_PER_STAGE, stage);
}

export function computeAncientArtScalingAdvantage(
  scalingRank: number,
  aiAwarenessStage: number,
): number {
  const playerMult = computeAncientArtDpsMultiplier(scalingRank);
  const aiMult = computeAncientArtAiHpMultiplier(aiAwarenessStage);
  return aiMult > 0 ? playerMult / aiMult : playerMult;
}

export function computeResonancePulseScaledDamage(
  scalingRank: number,
): number {
  return computeAncientArtScaledDamage(
    ANCIENT_ART_RESONANCE_BASE_DMG,
    scalingRank,
  );
}

export class AncientArtsSystem {
  private hero: HeroEntity;
  private combatSystem: CombatSystem | null;
  private readonly eventBus: EventBus | null;
  private readonly unlockedSet = new Set<AncientArtId>();
  private readonly slots: Record<AncientArtId, ArtSlotRuntime> = {
    1: { cooldownRemainingSec: 0, activeRemainingSec: 0 },
    2: { cooldownRemainingSec: 0, activeRemainingSec: 0 },
    3: { cooldownRemainingSec: 0, activeRemainingSec: 0 },
    4: { cooldownRemainingSec: 0, activeRemainingSec: 0 },
  };
  private currentAct: number;
  private genuineFragments: number;

  constructor(options: AncientArtsSystemOptions = {}) {
    this.hero = options.hero ?? createDefaultLowCrownHero();
    this.combatSystem = options.combatSystem ?? null;
    this.eventBus =
      options.eventBus === undefined ? engineEventBus : options.eventBus;
    this.currentAct = Math.max(
      0,
      Math.floor(sanitizeFinite(options.currentAct, 0)),
    );
    this.genuineFragments = clampValue(
      Math.floor(sanitizeFinite(options.genuineFragments, 0)),
      0,
      7,
    );

    if (options.unlockedArts) {
      this.setUnlockedArts(options.unlockedArts);
    } else {
      this.syncFromHero();
    }
  }

  public getHero(): HeroEntity {
    return this.hero;
  }

  public setHero(hero: HeroEntity): void {
    this.hero = hero;
    this.syncFromHero();
  }

  public getCombatSystem(): CombatSystem | null {
    return this.combatSystem;
  }

  public setCombatSystem(combatSystem: CombatSystem | null): void {
    this.combatSystem = combatSystem;
    this.syncCombatScaling();
  }

  public getCurrentAct(): number {
    return this.currentAct;
  }

  public setCurrentAct(act: number): void {
    this.currentAct = Math.max(0, Math.floor(sanitizeFinite(act, 0)));
    this.syncCombatScaling();
  }

  public getGenuineFragments(): number {
    return this.genuineFragments;
  }

  public setGenuineFragments(count: number): void {
    this.genuineFragments = clampValue(
      Math.floor(sanitizeFinite(count, 0)),
      0,
      7,
    );
    this.syncCombatScaling();
  }

  public isUnlocked(artId: AncientArtId): boolean {
    return this.unlockedSet.has(artId);
  }

  public getUnlockedArts(): AncientArtId[] {
    return ANCIENT_ART_IDS.filter((id) => this.unlockedSet.has(id));
  }

  public getUnlockedCount(): number {
    return this.unlockedSet.size;
  }

  public getEffectiveMaxStamina(): number {
    return this.unlockedSet.has(1)
      ? ANCIENT_ART_STAMINA_EXPANDED_MAX
      : ANCIENT_ART_STAMINA_BASE_MAX;
  }

  public getEffectiveGroundRegenRate(): number {
    return this.unlockedSet.has(1)
      ? ANCIENT_ART_GROUND_REGEN_EXPANDED
      : ANCIENT_ART_GROUND_REGEN_BASE;
  }

  public getScalingRank(): number {
    return resolveAncientArtScalingRank({
      unlockedArtsCount: this.unlockedSet.size,
      currentAct: this.currentAct,
      genuineFragments: this.genuineFragments,
    });
  }

  public getDpsMultiplier(): number {
    return computeAncientArtDpsMultiplier(this.getScalingRank());
  }

  public getStrikeDamage(comboHit: 1 | 2 = 2): number {
    return computeHeroStrikeDamage(this.getScalingRank(), comboHit);
  }

  public getHatStrikeDamage(): number {
    return computeHatStrikeDamage(this.getScalingRank());
  }

  public getResonancePulseDamage(): number {
    return computeResonancePulseScaledDamage(this.getScalingRank());
  }

  public unlockArt(
    artId: AncientArtId,
    options: AncientArtUnlockOptions = {},
  ): AncientArtUnlockResult {
    const spec = ANCIENT_ART_SPECS[artId];
    const newlyUnlocked = !this.unlockedSet.has(artId);
    this.unlockedSet.add(artId);
    const unlockedArts = this.getUnlockedArts();
    this.hero.unlockedArts = [...unlockedArts];

    const refillStamina = options.refillStaminaOnUnlock ?? true;
    this.applyPassiveStaminaExpansion(newlyUnlocked && artId === 1 && refillStamina);
    this.syncCombatScaling();

    const emitEvent = options.emitEvent ?? true;
    if (newlyUnlocked && emitEvent) {
      this.eventBus?.emit('player:ancientArtUnlocked', {
        artId,
        name: spec.name,
      });
      this.eventBus?.emit('audio:sfxRequested', {
        sfxId: 'ancient_art_unlock',
        volume: 0.78,
      });
    }

    return Object.freeze({
      artId,
      name: spec.name,
      newlyUnlocked,
      unlockedArts: Object.freeze(unlockedArts),
      maxStamina: this.hero.maxStamina,
      groundRegenPerSec: this.getEffectiveGroundRegenRate(),
      scalingRank: this.getScalingRank(),
      dpsMultiplier: this.getDpsMultiplier(),
    });
  }

  public setUnlockedArts(arts: readonly number[]): AncientArtId[] {
    this.unlockedSet.clear();
    for (let i = 0; i < arts.length; i += 1) {
      const candidate = arts[i];
      if (isAncientArtId(candidate)) {
        this.unlockedSet.add(candidate);
      }
    }
    const unlockedArts = this.getUnlockedArts();
    this.hero.unlockedArts = [...unlockedArts];
    this.applyPassiveStaminaExpansion(false);
    this.syncCombatScaling();
    return unlockedArts;
  }

  public syncFromHero(): void {
    this.setUnlockedArts(this.hero.unlockedArts);
  }

  public surrenderAllPowers(): void {
    this.unlockedSet.clear();
    this.hero.unlockedArts = [];
    this.resetCooldowns();
    this.applyPassiveStaminaExpansion(false);
    this.syncCombatScaling();
  }

  public checkCanActivate(
    artId: AncientArtId,
  ): AncientArtActivationFailureReason {
    if (!this.unlockedSet.has(artId)) {
      return 'not_unlocked';
    }
    const spec = ANCIENT_ART_SPECS[artId];
    if (spec.kind !== 'active') {
      return 'passive_art';
    }
    if (
      this.hero.state === 'Possessing' ||
      this.hero.state === 'ScriptedCutscene'
    ) {
      return 'invalid_state';
    }
    if (this.slots[artId].cooldownRemainingSec > 0) {
      return 'on_cooldown';
    }
    if (this.hero.stamina < spec.staminaCost) {
      return 'insufficient_stamina';
    }
    if (this.hero.isStaminaLocked && artId !== 3) {
      return 'stamina_locked';
    }
    return 'ok';
  }

  public canActivate(artId: AncientArtId): boolean {
    return this.checkCanActivate(artId) === 'ok';
  }

  public consumeActivation(
    artId: AncientArtId,
  ): AncientArtActivationResult {
    const spec = ANCIENT_ART_SPECS[artId];
    const reason = this.checkCanActivate(artId);
    if (reason !== 'ok') {
      return Object.freeze({
        activated: false,
        artId,
        reason,
        staminaRemaining: this.hero.stamina,
        cooldownSec: spec.cooldownSec,
        activeDurationSec: spec.durationSec,
      });
    }

    const nextStamina = this.hero.setStamina(
      this.hero.stamina - spec.staminaCost,
      false,
    );
    const slot = this.slots[artId];
    slot.cooldownRemainingSec = spec.cooldownSec;
    slot.activeRemainingSec = spec.durationSec;

    return Object.freeze({
      activated: true,
      artId,
      reason: 'ok',
      staminaRemaining: nextStamina,
      cooldownSec: spec.cooldownSec,
      activeDurationSec: spec.durationSec,
    });
  }

  public isArtActive(artId: AncientArtId): boolean {
    return this.unlockedSet.has(artId) && this.slots[artId].activeRemainingSec > 0;
  }

  public getCooldownRemainingSec(artId: AncientArtId): number {
    return this.slots[artId].cooldownRemainingSec;
  }

  public getActiveRemainingSec(artId: AncientArtId): number {
    return this.slots[artId].activeRemainingSec;
  }

  public updateTimers(dt: number = FIXED_TIMESTEP_SEC): void {
    const safeDt =
      typeof dt === 'number' && Number.isFinite(dt) && dt > 0
        ? Math.min(dt, MAX_FRAME_DELTA_SEC)
        : 0;
    if (safeDt <= 0) {
      return;
    }
    for (let i = 0; i < ANCIENT_ART_IDS.length; i += 1) {
      const id = ANCIENT_ART_IDS[i];
      const slot = this.slots[id];
      if (slot.cooldownRemainingSec > 0) {
        slot.cooldownRemainingSec = Math.max(
          0,
          slot.cooldownRemainingSec - safeDt,
        );
      }
      if (slot.activeRemainingSec > 0) {
        slot.activeRemainingSec = Math.max(0, slot.activeRemainingSec - safeDt);
      }
    }
  }

  public resetCooldowns(): void {
    for (let i = 0; i < ANCIENT_ART_IDS.length; i += 1) {
      const id = ANCIENT_ART_IDS[i];
      this.slots[id].cooldownRemainingSec = 0;
      this.slots[id].activeRemainingSec = 0;
    }
  }

  public getSlotSnapshot(artId: AncientArtId): AncientArtSlotSnapshot {
    const spec = ANCIENT_ART_SPECS[artId];
    const slot = this.slots[artId];
    const unlocked = this.unlockedSet.has(artId);
    const cooldownFraction =
      spec.cooldownSec > 0
        ? clampValue(slot.cooldownRemainingSec / spec.cooldownSec, 0, 1)
        : 0;
    return Object.freeze({
      artId,
      name: spec.name,
      kind: spec.kind,
      unlockAct: spec.unlockAct,
      unlocked,
      keybindHint: spec.keybindHint,
      staminaCost: spec.staminaCost,
      cooldownSec: spec.cooldownSec,
      cooldownRemainingSec: slot.cooldownRemainingSec,
      cooldownFraction,
      activeRemainingSec: slot.activeRemainingSec,
      active: unlocked && slot.activeRemainingSec > 0,
      readyToUse:
        spec.kind === 'passive' ? unlocked : this.canActivate(artId),
    });
  }

  public getSnapshot(): AncientArtsSnapshot {
    const unlockedArts = this.getUnlockedArts();
    const slots = ANCIENT_ART_IDS.map((id) => this.getSlotSnapshot(id));
    return Object.freeze({
      unlockedArts: Object.freeze(unlockedArts),
      unlockedCount: unlockedArts.length,
      staminaExpanded: this.unlockedSet.has(1),
      maxStamina: this.hero.maxStamina,
      groundRegenPerSec: this.getEffectiveGroundRegenRate(),
      currentAct: this.currentAct,
      genuineFragments: this.genuineFragments,
      scalingRank: this.getScalingRank(),
      dpsMultiplier: this.getDpsMultiplier(),
      strikeDamageHit1: this.getStrikeDamage(1),
      strikeDamageHit2: this.getStrikeDamage(2),
      hatStrikeDamage: this.getHatStrikeDamage(),
      resonancePulseDamage: this.getResonancePulseDamage(),
      slots: Object.freeze(slots),
    });
  }

  private applyPassiveStaminaExpansion(refillStamina: boolean): void {
    const targetMax = this.getEffectiveMaxStamina();
    this.hero.setMaxStamina(targetMax);
    if (refillStamina) {
      this.hero.restoreFullStamina();
    }
  }

  private syncCombatScaling(): void {
    if (!this.combatSystem) {
      return;
    }
    this.combatSystem.setScalingProfile({
      unlockedArtsCount: Math.max(
        this.unlockedSet.size,
        resolveActScalingRank(this.currentAct),
      ),
      genuineFragments: this.genuineFragments,
    });
  }
}

export function createAncientArtsSystem(
  options?: AncientArtsSystemOptions,
): AncientArtsSystem {
  return new AncientArtsSystem(options);
}
