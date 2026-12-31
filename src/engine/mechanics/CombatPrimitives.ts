import type { AiAwarenessStage } from '../../data/schemas';
import type { CollisionRect } from '../physics/CollisionSolver';

export const COMBAT_HERO_BASE_MAX_HP = 100;
export const COMBAT_HERO_MAX_SCALED_HP = 180;
export const COMBAT_HP_PER_GENUINE_FRAGMENT = 10;
export const COMBAT_HP_PER_3_RESTORATIONS_BONUS = 10;

export const COMBAT_STRIKE_HIT1_BASE_DMG = 14;
export const COMBAT_STRIKE_HIT1_MAX_DMG = 38;
export const COMBAT_STRIKE_HIT2_BASE_DMG = 18;
export const COMBAT_STRIKE_HIT2_MAX_DMG = 48;
export const COMBAT_HAT_STRIKE_BASE_DMG = 18;
export const COMBAT_HAT_STRIKE_MAX_DMG = 48;
export const COMBAT_PLAYER_ACT_DPS_SCALE = 1.28;

export const COMBAT_HERO_IFRAMES_SEC = 0.75;
export const COMBAT_STRIKE_COOLDOWN_SEC = 0.26;
export const COMBAT_COMBO_WINDOW_SEC = 0.45;
export const COMBAT_SWEEP_ACTIVE_SEC = 0.16;
export const COMBAT_SWEEP_HITBOX_WIDTH = 26;
export const COMBAT_SWEEP_HITBOX_HEIGHT = 22;
export const COMBAT_SWEEP_HITBOX_RADIUS = 13;
export const COMBAT_SWEEP_REACH_PX = 18;

export const COMBAT_POGO_HITBOX_WIDTH = 24;
export const COMBAT_POGO_HITBOX_HEIGHT = 20;
export const COMBAT_POGO_HITBOX_RADIUS = 12;
export const COMBAT_POGO_REACH_Y = 16;
export const COMBAT_POGO_BOUNCE_VY = -190;
export const COMBAT_POGO_STAMINA_REFUND = 12;

export const COMBAT_PARRY_WINDOW_SEC = 0.16;
export const COMBAT_PARRY_HITSTOP_SEC = 0.055;
export const COMBAT_PARRY_REFLECT_MULT = 1.5;
export const COMBAT_PARRY_STAGGER_SEC = 0.9;
export const COMBAT_PARRY_STAMINA_RESTORE = 25;

export const COMBAT_HIT1_KNOCKBACK_SPEED = 110;
export const COMBAT_HIT2_KNOCKBACK_SPEED = 160;
export const COMBAT_HAZARD_KNOCKBACK_SPEED = 180;
export const COMBAT_KNOCKBACK_DECEL = 620;
export const COMBAT_KNOCKBACK_LOCK_SEC = 0.18;

export const COMBAT_REPAIR_CHANNEL_SEC = 0.65;
export const COMBAT_REPAIR_HEAL_HP = 35;
export const COMBAT_TAKEDOWNS_PER_REPAIR_CHARGE = 6;
export const COMBAT_KNOCKOUT_FADE_SEC = 0.7;
export const COMBAT_POTION_COOLDOWN_SEC = 1.5;

export const COMBAT_ENEMY_CONTACT_MIN_DMG = 12;
export const COMBAT_ENEMY_CONTACT_BASE_DMG = 14;
export const COMBAT_ENEMY_STAGE_DMG_BONUS = 2;
export const COMBAT_BOLT_BASE_DMG = 14;
export const COMBAT_HAZARD_BASE_DMG = 18;
export const COMBAT_HERO_ROUND_HITBOX_RADIUS = 7;

export type CombatAttackKind = 'strike1' | 'strike2' | 'pogo' | 'hat';

export interface CombatScalingProfile {
  readonly genuineFragments: number;
  readonly completedRestorations: number;
  readonly unlockedArtsCount: number;
  readonly aiAwarenessStage: AiAwarenessStage;
} 

export interface CombatRoundHitbox {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

export interface CombatTarget {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly hitboxRadius: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly defeated: boolean;
  readonly possessed?: boolean;
  readonly contactDamage?: number;
  readonly isAttacking?: boolean;
  readonly isMetalHazard?: boolean;
  vx?: number;
  vy?: number;
  applyDamage: (amount: number) => { damageApplied: number; destroyed: boolean };
  applyStun?: (durationSec: number) => number | void;
}

export interface CombatProjectileTarget {
  readonly id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  readonly radius: number;
  damage: number;
  reflected: boolean;
  readonly parryable?: boolean;
  readonly active: boolean;
  sourceEnemyId?: string | null;
}

export interface CombatStrikeSweep {
  readonly id: number;
  readonly kind: CombatAttackKind;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly radius: number;
  readonly dirX: number;
  readonly dirY: number;
  readonly damage: number;
  readonly knockbackSpeed: number;
  readonly remainingSec: number;
  readonly durationSec: number;
  readonly parryActive: boolean;
}

export interface CombatParryFlash {
  readonly x: number;
  readonly y: number;
  readonly reflectedDamage: number;
  readonly remainingSec: number;
  readonly durationSec: number;
}

export interface CombatStepInput {
  readonly strikePressed?: boolean;
  readonly strikeBuffered?: boolean;
  readonly consumeStrikeBuffer?: () => void;
  readonly downHeld?: boolean;
  readonly healHeld?: boolean;
  readonly healPressed?: boolean;
  readonly aimDirX?: number;
  readonly aimDirY?: number;
  readonly targets?: readonly CombatTarget[];
  readonly projectiles?: readonly CombatProjectileTarget[];
  readonly activeSanctuaryId?: string;
}

export interface CombatStepResult {
  readonly didStrike: boolean;
  readonly strikeKind: CombatAttackKind | null;
  readonly hitTargetIds: readonly string[];
  readonly defeatedTargetIds: readonly string[];
  readonly didPogoBounce: boolean;
  readonly didParry: boolean;
  readonly reflectedProjectileIds: readonly string[];
  readonly staggeredTargetIds: readonly string[];
  readonly heroDamageTaken: number;
  readonly heroHealedAmount: number;
  readonly healChannelCancelled: boolean;
  readonly knockedOut: boolean;
  readonly respawned: boolean;
  readonly hitStopRequestedSec: number;
  readonly shakeAmplitudePx: number;
}

export interface CombatSystemSnapshot {
  readonly hp: number;
  readonly maxHp: number;
  readonly repairCharges: number;
  readonly maxRepairCharges: number;
  readonly invulnerableRemainingSec: number;
  readonly isInvulnerable: boolean;
  readonly strikeCooldownRemainingSec: number;
  readonly comboStep: 0 | 1 | 2;
  readonly comboWindowRemainingSec: number;
  readonly parryWindowRemainingSec: number;
  readonly healChannelRemainingSec: number;
  readonly isHealing: boolean;
  readonly knockoutRemainingSec: number;
  readonly isKnockedOut: boolean;
  readonly takedownCount: number;
  readonly activeSweep: CombatStrikeSweep | null;
  readonly parryFlash: CombatParryFlash | null;
  readonly strikeDamageHit1: number;
  readonly strikeDamageHit2: number;
  readonly hatStrikeDamage: number;
  readonly heroHitbox: CombatRoundHitbox;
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

export function computeHeroMaxHp(
  genuineFragments: number,
  completedRestorations: number,
): number {
  const safeFragments = Math.max(
    0,
    Math.min(7, Math.floor(sanitizeFinite(genuineFragments, 0))),
  );
  const restorationBonus =
    sanitizeFinite(completedRestorations, 0) >= 3
      ? COMBAT_HP_PER_3_RESTORATIONS_BONUS
      : 0;
  return Math.min(
    COMBAT_HERO_MAX_SCALED_HP,
    COMBAT_HERO_BASE_MAX_HP +
      safeFragments * COMBAT_HP_PER_GENUINE_FRAGMENT +
      restorationBonus,
  );
}

export function computeHeroStrikeDamage(
  actScalingRank: number,
  comboHit: 1 | 2 = 2,
): number {
  const rank = clampValue(sanitizeFinite(actScalingRank, 0), 0, 4);
  const base =
    comboHit === 1 ? COMBAT_STRIKE_HIT1_BASE_DMG : COMBAT_STRIKE_HIT2_BASE_DMG;
  const max =
    comboHit === 1 ? COMBAT_STRIKE_HIT1_MAX_DMG : COMBAT_STRIKE_HIT2_MAX_DMG;
  const scaled = Math.round(
    base * Math.pow(COMBAT_PLAYER_ACT_DPS_SCALE, rank),
  );
  return clampValue(scaled, base, max);
}

export function computeEnemyContactDamage(
  baseDamage: number,
  aiAwarenessStage: AiAwarenessStage | number,
): number {
  const base = Math.max(
    0,
    sanitizeFinite(baseDamage, COMBAT_ENEMY_CONTACT_BASE_DMG),
  );
  const stage = Math.max(
    0,
    Math.min(4, Math.floor(sanitizeFinite(aiAwarenessStage, 0))),
  );
  return Math.round(base + stage * COMBAT_ENEMY_STAGE_DMG_BONUS);
}

export function circleIntersectsCircle(
  ax: number,
  ay: number,
  ar: number,
  bx: number,
  by: number,
  br: number,
): boolean {
  const dx = sanitizeFinite(ax, 0) - sanitizeFinite(bx, 0);
  const dy = sanitizeFinite(ay, 0) - sanitizeFinite(by, 0);
  const sumR = Math.max(0, sanitizeFinite(ar, 0)) + Math.max(0, sanitizeFinite(br, 0));
  return dx * dx + dy * dy <= sumR * sumR;
}

export function circleIntersectsRect(
  cx: number,
  cy: number,
  radius: number,
  rect: CollisionRect,
): boolean {
  const safeX = sanitizeFinite(cx, 0);
  const safeY = sanitizeFinite(cy, 0);
  const qx = clampValue(safeX, rect.x, rect.x + rect.width);
  const qy = clampValue(safeY, rect.y, rect.y + rect.height);
  const dx = safeX - qx;
  const dy = safeY - qy;
  const r = Math.max(0, sanitizeFinite(radius, 0));
  return dx * dx + dy * dy <= r * r;
}

export function computeKnockbackVector(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  speed: number,
  liftVy: number | null = -85,
): { vx: number; vy: number } {
  const dx = sanitizeFinite(toX, 0) - sanitizeFinite(fromX, 0);
  const dy = sanitizeFinite(toY, 0) - sanitizeFinite(fromY, 0);
  const safeSpeed = Math.max(0, sanitizeFinite(speed, 0));
  if (liftVy !== null) {
    const dirX = Math.abs(dx) > 1e-4 ? Math.sign(dx) : 1;
    return { vx: dirX * safeSpeed, vy: liftVy };
  }
  const len = Math.hypot(dx, dy);
  if (len <= 1e-4) {
    return { vx: safeSpeed, vy: 0 };
  }
  return { vx: (dx / len) * safeSpeed, vy: (dy / len) * safeSpeed };
}
