import { engineEventBus } from '../core/EventBus';
import type { EventBus } from '../core/EventBus';
import { FIXED_TIMESTEP_SEC, MAX_FRAME_DELTA_SEC } from '../core/GameLoop';
import { normalizeVector2D } from '../core/InputVector';
import type { QaRemoteInteractableSnapshot } from '../core/QaBridge';
import {
  HERO_HITBOX_HALF_HEIGHT,
  HERO_HITBOX_HALF_WIDTH,
  LOW_CROWN_SPAWN_X,
  LOW_CROWN_SPAWN_Y,
} from '../entities/HeroEntity';
import { isValidCollisionRect } from '../physics/CollisionSolver';
import type { CollisionRect } from '../physics/CollisionSolver';
import { HERO_PALETTE } from '../render/HeroSpriteRenderer';
import type { ParticlePool } from '../render/ParticlePool';
import {
  HAT_HITBOX_RADIUS,
  HAT_MAX_RANGE,
  HAT_MOUNT_OFFSET_Y,
} from './HatPossession';
import type {
  HatStepResult,
  HatTargetEvalContext,
  HatTargetEvaluation,
  HatTargetEvaluator,
} from './HatPossession';

export const REMOTE_INTERACTABLE_DEFAULT_RADIUS = 12;
export const REMOTE_INTERACTABLE_COOLDOWN_SEC = 0.45;
export const REMOTE_INTERACTABLE_PULSE_SEC = 0.72;
export const REMOTE_WARD_FLASH_SEC = 0.55;
export const REMOTE_BLOCKED_DEDUP_SEC = 0.22;
export const REMOTE_CHIME_RIPPLE_MAX_RADIUS = 34;
export const REMOTE_CHIME_RIPPLE_DURATION_SEC = 0.6;
export const REMOTE_RANGE_DISPLAY_RADIUS = HAT_MAX_RANGE + 52;
export const MAX_REMOTE_CHIME_RIPPLES = 12;

export type RemoteInteractableKind = 'lever' | 'switch' | 'bell';

export interface RemoteInteractableDefinition {
  readonly id: string;
  readonly kind: RemoteInteractableKind;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly radius?: number;
  readonly isAncientProtected?: boolean;
  readonly lockReason?: string;
  readonly puzzleLockId?: string;
  readonly mountColliderId?: string;
  readonly toggleable?: boolean;
  readonly initialActive?: boolean;
  readonly cooldownSec?: number;
  readonly barrierRect?: CollisionRect;
}

export interface RemoteInteractableSnapshot {
  id: string;
  kind: RemoteInteractableKind;
  label: string;
  x: number;
  y: number;
  radius: number;
  isAncientProtected: boolean;
  lockReleased: boolean;
  lockReason: string;
  puzzleLockId: string | null;
  toggleable: boolean;
  active: boolean;
  activationCount: number;
  blockedAttempts: number;
  cooldownRemainingSec: number;
  pulseTimerSec: number;
  wardFlashTimerSec: number;
  hasBarrier: boolean;
  barrierRect: CollisionRect | null;
  lastActivatedBy: 'none' | 'hat' | 'puzzle';
}

export interface RemoteChimeRipple {
  active: boolean;
  kind: 'chime' | 'ward';
  sourceKind: RemoteInteractableKind;
  x: number;
  y: number;
  ageSec: number;
  maxAgeSec: number;
  maxRadius: number;
}

export interface RemoteInteractionOutcome {
  id: string;
  kind: RemoteInteractableKind;
  activated: boolean;
  blocked: boolean;
  active: boolean;
  activationCount: number;
  blockedAttempts: number;
}

export interface RemoteInteractableSystemOptions {
  eventBus?: EventBus | null;
  particlePool?: ParticlePool | null;
  onActivated?: (snapshot: RemoteInteractableSnapshot) => void;
  onBlocked?: (snapshot: RemoteInteractableSnapshot) => void;
}

export interface RemoteInteractableSystemSnapshot {
  totalInteractables: number;
  activeCount: number;
  lockedCount: number;
  totalActivations: number;
  totalBlockedAttempts: number;
  activeRippleCount: number;
  barrierVersion: number;
}

interface RemoteInteractableEntry {
  readonly id: string;
  readonly kind: RemoteInteractableKind;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly isAncientProtected: boolean;
  readonly lockReason: string;
  readonly puzzleLockId: string | null;
  readonly mountColliderId: string | null;
  readonly toggleable: boolean;
  readonly cooldownSec: number;
  readonly barrierRect: CollisionRect | null;
  active: boolean;
  lockReleased: boolean;
  activationCount: number;
  blockedAttempts: number;
  cooldownRemainingSec: number;
  pulseTimerSec: number;
  wardFlashTimerSec: number;
  blockedDedupSec: number;
  lastActivatedBy: 'none' | 'hat' | 'puzzle';
}

function sanitizeFinite(value: number | undefined, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function createEmptyRipple(): RemoteChimeRipple {
  return {
    active: false,
    kind: 'chime',
    sourceKind: 'bell',
    x: 0,
    y: 0,
    ageSec: 0,
    maxAgeSec: REMOTE_CHIME_RIPPLE_DURATION_SEC,
    maxRadius: REMOTE_CHIME_RIPPLE_MAX_RADIUS,
  };
}

export function segmentIntersectsAabb(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  rect: CollisionRect,
  inset = 0.5,
): boolean {
  if (!isValidCollisionRect(rect)) {
    return false;
  }
  const safeInset =
    rect.width > inset * 2.5 && rect.height > inset * 2.5 ? inset : 0;
  const minX = rect.x + safeInset;
  const maxX = rect.x + rect.width - safeInset;
  const minY = rect.y + safeInset;
  const maxY = rect.y + rect.height - safeInset;

  const dx = x1 - x0;
  const dy = y1 - y0;
  let tMin = 0.01;
  let tMax = 0.99;

  if (Math.abs(dx) < 1e-8) {
    if (x0 < minX || x0 > maxX) {
      return false;
    }
  } else {
    let t1 = (minX - x0) / dx;
    let t2 = (maxX - x0) / dx;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) {
      return false;
    }
  }

  if (Math.abs(dy) < 1e-8) {
    if (y0 < minY || y0 > maxY) {
      return false;
    }
  } else {
    let t1 = (minY - y0) / dy;
    let t2 = (maxY - y0) / dy;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) {
      return false;
    }
  }

  return tMax >= tMin;
}

function pointInsideRect(
  px: number,
  py: number,
  rect: CollisionRect,
): boolean {
  return (
    px > rect.x &&
    px < rect.x + rect.width &&
    py > rect.y &&
    py < rect.y + rect.height
  );
}

function findBlockingProtectedBarrier(
  mountX: number,
  mountY: number,
  hatX: number,
  hatY: number,
  targetX: number,
  targetY: number,
  colliders: readonly CollisionRect[],
  mountColliderId: string | null,
): CollisionRect | null {
  for (let i = 0; i < colliders.length; i += 1) {
    const rect = colliders[i];
    if (!rect.isAncientProtected || rect.isOneWay || !isValidCollisionRect(rect)) {
      continue;
    }
    if (mountColliderId && rect.id === mountColliderId) {
      continue;
    }
    if (
      pointInsideRect(targetX, targetY, rect) ||
      segmentIntersectsAabb(mountX, mountY, targetX, targetY, rect) ||
      segmentIntersectsAabb(hatX, hatY, targetX, targetY, rect)
    ) {
      return rect;
    }
  }
  return null;
}

function rectsOverlapBox(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  rect: CollisionRect,
  margin = 4,
): boolean {
  return (
    ax - margin < rect.x + rect.width &&
    ax + aw + margin > rect.x &&
    ay - margin < rect.y + rect.height &&
    ay + ah + margin > rect.y
  );
}

function isBoxClear(
  cx: number,
  cy: number,
  radius: number,
  colliders: readonly CollisionRect[],
  extraRect?: CollisionRect,
  includeOneWay = true,
): boolean {
  const boxX = cx - radius;
  const boxY = cy - radius;
  const boxSize = radius * 2;
  const heroMinX = LOW_CROWN_SPAWN_X - HERO_HITBOX_HALF_WIDTH - 24;
  const heroMaxX = LOW_CROWN_SPAWN_X + HERO_HITBOX_HALF_WIDTH + 24;
  const heroMinY = LOW_CROWN_SPAWN_Y - HERO_HITBOX_HALF_HEIGHT - 16;
  const heroMaxY = LOW_CROWN_SPAWN_Y + HERO_HITBOX_HALF_HEIGHT + 16;
  if (
    boxX < heroMaxX &&
    boxX + boxSize > heroMinX &&
    boxY < heroMaxY &&
    boxY + boxSize > heroMinY
  ) {
    return false;
  }
  if (
    extraRect &&
    extraRect.x < heroMaxX &&
    extraRect.x + extraRect.width > heroMinX &&
    extraRect.y < heroMaxY &&
    extraRect.y + extraRect.height > heroMinY
  ) {
    return false;
  }

  for (let i = 0; i < colliders.length; i += 1) {
    const rect = colliders[i];
    if (!isValidCollisionRect(rect)) {
      continue;
    }
    if (!includeOneWay && rect.isOneWay) {
      continue;
    }
    if (rectsOverlapBox(boxX, boxY, boxSize, boxSize, rect, 3)) {
      return false;
    }
    if (
      extraRect &&
      rectsOverlapBox(
        extraRect.x,
        extraRect.y,
        extraRect.width,
        extraRect.height,
        rect,
        3,
      )
    ) {
      return false;
    }
  }
  return true;
}

function pickClearCandidate(
  candidates: ReadonlyArray<readonly [number, number]>,
  radius: number,
  colliders: readonly CollisionRect[],
  buildExtraRect?: (cx: number, cy: number) => CollisionRect,
): { x: number; y: number; extraRect?: CollisionRect } {
  for (let i = 0; i < candidates.length; i += 1) {
    const [cx, cy] = candidates[i];
    const extra = buildExtraRect ? buildExtraRect(cx, cy) : undefined;
    if (isBoxClear(cx, cy, radius, colliders, extra, true)) {
      return { x: cx, y: cy, extraRect: extra };
    }
  }
  for (let i = 0; i < candidates.length; i += 1) {
    const [cx, cy] = candidates[i];
    const extra = buildExtraRect ? buildExtraRect(cx, cy) : undefined;
    if (isBoxClear(cx, cy, radius, colliders, extra, false)) {
      return { x: cx, y: cy, extraRect: extra };
    }
  }
  const [fallbackX, fallbackY] = candidates[0];
  return {
    x: fallbackX,
    y: fallbackY,
    extraRect: buildExtraRect ? buildExtraRect(fallbackX, fallbackY) : undefined,
  };
}

export function createLowCrownRemoteInteractables(
  existingColliders: readonly CollisionRect[] = [],
): RemoteInteractableDefinition[] {
  const bellSpot = pickClearCandidate(
    [
      [392, 222],
      [408, 214],
      [548, 214],
      [424, 198],
      [528, 196],
    ],
    12,
    existingColliders,
  );

  const leverSpot = pickClearCandidate(
    [
      [556, 294],
      [412, 294],
      [538, 294],
      [430, 294],
      [568, 276],
    ],
    9,
    existingColliders,
  );

  const switchSpot = pickClearCandidate(
    [
      [648, 232],
      [310, 232],
      [648, 276],
      [312, 276],
      [656, 206],
    ],
    12,
    existingColliders,
  );

  const protectedSpot = pickClearCandidate(
    [
      [244, 222],
      [272, 222],
      [704, 222],
      [252, 268],
      [696, 268],
    ],
    12,
    existingColliders,
    (cx, cy) => ({
      id: 'low_crown_ancient_ward_gate',
      x: cx < LOW_CROWN_SPAWN_X ? cx + 15 : cx - 25,
      y: cy - 18,
      width: 10,
      height: 36,
      isAncientProtected: true,
    }),
  );

  return [
    {
      id: 'low_crown_civic_bell',
      kind: 'bell',
      label: 'Civic Assembly Bell',
      x: bellSpot.x,
      y: bellSpot.y,
      radius: 12,
      isAncientProtected: false,
      toggleable: false,
      cooldownSec: 0.4,
    },
    {
      id: 'low_crown_courtyard_lever',
      kind: 'lever',
      label: 'Aqueduct Sluice Lever',
      x: leverSpot.x,
      y: leverSpot.y,
      radius: 11,
      isAncientProtected: false,
      mountColliderId: 'low_crown_spawn_pad',
      toggleable: true,
      cooldownSec: 0.45,
    },
    {
      id: 'low_crown_ancient_switch',
      kind: 'switch',
      label: 'Crown Resonance Switch',
      x: switchSpot.x,
      y: switchSpot.y,
      radius: 12,
      isAncientProtected: false,
      toggleable: true,
      cooldownSec: 0.45,
    },
    {
      id: 'low_crown_protected_switch',
      kind: 'switch',
      label: 'Sealed Sanctuary Switch',
      x: protectedSpot.x,
      y: protectedSpot.y,
      radius: 12,
      isAncientProtected: true,
      lockReason: 'Sealed by Ancient Ward — solve sanctuary puzzle to unseal.',
      puzzleLockId: 'low_crown_seal_gate',
      toggleable: true,
      cooldownSec: 0.45,
      barrierRect: protectedSpot.extraRect,
    },
  ];
}

export class RemoteInteractableSystem {
  private readonly eventBus: EventBus | null;
  private particlePool: ParticlePool | null;
  private readonly onActivatedCallback?: (snap: RemoteInteractableSnapshot) => void;
  private readonly onBlockedCallback?: (snap: RemoteInteractableSnapshot) => void;
  private readonly entries = new Map<string, RemoteInteractableEntry>();
  private readonly ripples: RemoteChimeRipple[];
  private barrierVersion = 0;

  constructor(options: RemoteInteractableSystemOptions = {}) {
    this.eventBus =
      options.eventBus === undefined ? engineEventBus : options.eventBus;
    this.particlePool = options.particlePool ?? null;
    this.onActivatedCallback = options.onActivated;
    this.onBlockedCallback = options.onBlocked;
    this.ripples = Array.from({ length: MAX_REMOTE_CHIME_RIPPLES }, () =>
      createEmptyRipple(),
    );
  }

  public setParticlePool(pool: ParticlePool | null): void {
    this.particlePool = pool;
  }

  public getBarrierVersion(): number {
    return this.barrierVersion;
  }

  public register(def: RemoteInteractableDefinition): RemoteInteractableSnapshot {
    const isProtected = Boolean(def.isAncientProtected);
    const barrier =
      def.barrierRect && isValidCollisionRect(def.barrierRect)
        ? { ...def.barrierRect, isAncientProtected: true }
        : null;

    const entry: RemoteInteractableEntry = {
      id: def.id,
      kind: def.kind,
      label: def.label,
      x: sanitizeFinite(def.x, 0),
      y: sanitizeFinite(def.y, 0),
      radius: Math.max(
        4,
        sanitizeFinite(def.radius, REMOTE_INTERACTABLE_DEFAULT_RADIUS),
      ),
      isAncientProtected: isProtected,
      lockReason:
        def.lockReason ?? 'Sealed by Ancient Protection — cannot be bypassed.',
      puzzleLockId: def.puzzleLockId ?? null,
      mountColliderId: def.mountColliderId ?? null,
      toggleable: def.toggleable ?? def.kind !== 'bell',
      cooldownSec: Math.max(
        0.1,
        sanitizeFinite(def.cooldownSec, REMOTE_INTERACTABLE_COOLDOWN_SEC),
      ),
      barrierRect: barrier,
      active: Boolean(def.initialActive ?? false),
      lockReleased: !isProtected,
      activationCount: 0,
      blockedAttempts: 0,
      cooldownRemainingSec: 0,
      pulseTimerSec: 0,
      wardFlashTimerSec: 0,
      blockedDedupSec: 0,
      lastActivatedBy: 'none',
    };
    this.entries.set(entry.id, entry);
    if (barrier) {
      this.barrierVersion += 1;
    }
    return this.toSnapshot(entry);
  }

  public registerMany(defs: readonly RemoteInteractableDefinition[]): void {
    for (let i = 0; i < defs.length; i += 1) {
      this.register(defs[i]);
    }
  }

  public unregister(id: string): boolean {
    const existing = this.entries.get(id);
    if (!existing) {
      return false;
    }
    this.entries.delete(id);
    if (existing.barrierRect) {
      this.barrierVersion += 1;
    }
    return true;
  }

  public clear(): void {
    const hadBarriers = this.getBarrierColliders().length > 0;
    this.entries.clear();
    for (let i = 0; i < this.ripples.length; i += 1) {
      this.ripples[i].active = false;
    }
    if (hadBarriers) {
      this.barrierVersion += 1;
    }
  }

  public getBarrierColliders(): CollisionRect[] {
    const result: CollisionRect[] = [];
    for (const entry of this.entries.values()) {
      if (
        entry.barrierRect &&
        entry.isAncientProtected &&
        !entry.lockReleased
      ) {
        result.push(entry.barrierRect);
      }
    }
    return result;
  }

  public isTargetLocked(id: string): boolean {
    const entry = this.entries.get(id);
    if (!entry) {
      return false;
    }
    return entry.isAncientProtected && !entry.lockReleased;
  }

  public unlockAncientLock(lockOrTargetId: string): string[] {
    const unlockedIds: string[] = [];
    let barrierChanged = false;
    for (const entry of this.entries.values()) {
      if (
        (entry.id === lockOrTargetId || entry.puzzleLockId === lockOrTargetId) &&
        entry.isAncientProtected &&
        !entry.lockReleased
      ) {
        entry.lockReleased = true;
        entry.wardFlashTimerSec = 0;
        entry.pulseTimerSec = REMOTE_INTERACTABLE_PULSE_SEC;
        unlockedIds.push(entry.id);
        if (entry.barrierRect) {
          barrierChanged = true;
        }
        this.spawnChimeRipples(entry.x, entry.y, entry.kind);
      }
    }
    if (barrierChanged) {
      this.barrierVersion += 1;
    }
    if (unlockedIds.length > 0) {
      this.eventBus?.emit('puzzle:lockOpened', {
        lockId: lockOrTargetId,
        unlockedTargetIds: unlockedIds,
      });
      this.eventBus?.emit('audio:sfxRequested', {
        sfxId: 'ancient_seal_open',
        volume: 0.7,
      });
    }
    return unlockedIds;
  }

  public lockAncientLock(lockOrTargetId: string): string[] {
    const relockedIds: string[] = [];
    let barrierChanged = false;
    for (const entry of this.entries.values()) {
      if (
        (entry.id === lockOrTargetId || entry.puzzleLockId === lockOrTargetId) &&
        entry.isAncientProtected &&
        entry.lockReleased
      ) {
        entry.lockReleased = false;
        relockedIds.push(entry.id);
        if (entry.barrierRect) {
          barrierChanged = true;
        }
      }
    }
    if (barrierChanged) {
      this.barrierVersion += 1;
    }
    return relockedIds;
  }

  public isInThrowRange(
    heroX: number,
    heroY: number,
    targetId: string,
    maxRange = HAT_MAX_RANGE,
  ): boolean {
    const entry = this.entries.get(targetId);
    if (!entry) {
      return false;
    }
    const mountX = sanitizeFinite(heroX, 0);
    const mountY = sanitizeFinite(heroY, 0) + HAT_MOUNT_OFFSET_Y;
    const dist = Math.hypot(entry.x - mountX, entry.y - mountY);
    return dist <= maxRange + HAT_HITBOX_RADIUS + entry.radius;
  }

  public createHatTargetEvaluator(
    getColliders?: () => readonly CollisionRect[],
  ): HatTargetEvaluator {
    return (context: HatTargetEvalContext): HatTargetEvaluation =>
      this.evaluateHatTarget(
        context,
        getColliders ? getColliders() : this.getBarrierColliders(),
      );
  }

  public evaluateHatTarget(
    context: HatTargetEvalContext,
    colliders: readonly CollisionRect[] = this.getBarrierColliders(),
  ): HatTargetEvaluation {
    const hx = sanitizeFinite(context.x, 0);
    const hy = sanitizeFinite(context.y, 0);
    const hr = Math.max(1, sanitizeFinite(context.radius, HAT_HITBOX_RADIUS));

    let closestEntry: RemoteInteractableEntry | null = null;
    let closestDist = Number.POSITIVE_INFINITY;

    for (const entry of this.entries.values()) {
      const dx = entry.x - hx;
      const dy = entry.y - hy;
      const dist = Math.hypot(dx, dy);
      if (dist <= hr + entry.radius && dist < closestDist) {
        closestDist = dist;
        closestEntry = entry;
      }
    }

    if (!closestEntry) {
      return { outcome: 'none' };
    }

    const mountX = sanitizeFinite(context.hero.x, 0);
    const mountY = sanitizeFinite(context.hero.y, 0) + HAT_MOUNT_OFFSET_Y;
    const isSelfLocked =
      closestEntry.isAncientProtected && !closestEntry.lockReleased;
    const barrierBlock = findBlockingProtectedBarrier(
      mountX,
      mountY,
      hx,
      hy,
      closestEntry.x,
      closestEntry.y,
      colliders,
      closestEntry.mountColliderId,
    );

    if (isSelfLocked || barrierBlock !== null) {
      const outNorm = normalizeVector2D(
        hx - closestEntry.x,
        hy - closestEntry.y,
      );
      const velNorm = normalizeVector2D(-context.vx, -context.vy);
      const nx = outNorm.active ? outNorm.x : velNorm.active ? velNorm.x : 0;
      const ny = outNorm.active ? outNorm.y : velNorm.active ? velNorm.y : -1;

      this.recordProtectedBlock(closestEntry, hx, hy);
      return {
        outcome: 'deflect',
        normalX: nx,
        normalY: ny,
      };
    }

    if (closestEntry.cooldownRemainingSec > 0) {
      return { outcome: 'none' };
    }

    this.activateEntry(closestEntry, 'hat');
    return {
      outcome: 'interact',
      targetId: closestEntry.id,
    };
  }

  public notifyHatDeflection(step: HatStepResult): boolean {
    if (!step.didDeflect || step.deflectSource === 'target') {
      return false;
    }
    const dx = sanitizeFinite(step.deflectX, 0);
    const dy = sanitizeFinite(step.deflectY, 0);
    const margin = HAT_HITBOX_RADIUS + 8;

    for (const entry of this.entries.values()) {
      if (
        !entry.barrierRect ||
        !entry.isAncientProtected ||
        entry.lockReleased
      ) {
        continue;
      }
      const b = entry.barrierRect;
      if (
        dx >= b.x - margin &&
        dx <= b.x + b.width + margin &&
        dy >= b.y - margin &&
        dy <= b.y + b.height + margin
      ) {
        this.recordProtectedBlock(entry, dx, dy);
        return true;
      }
    }
    return false;
  }

  public update(dt: number = FIXED_TIMESTEP_SEC): void {
    const safeDt =
      typeof dt === 'number' && Number.isFinite(dt) && dt > 0
        ? Math.min(dt, MAX_FRAME_DELTA_SEC)
        : 0;
    if (safeDt <= 0) {
      return;
    }

    for (const entry of this.entries.values()) {
      if (entry.cooldownRemainingSec > 0) {
        entry.cooldownRemainingSec = Math.max(
          0,
          entry.cooldownRemainingSec - safeDt,
        );
      }
      if (entry.pulseTimerSec > 0) {
        entry.pulseTimerSec = Math.max(0, entry.pulseTimerSec - safeDt);
      }
      if (entry.wardFlashTimerSec > 0) {
        entry.wardFlashTimerSec = Math.max(0, entry.wardFlashTimerSec - safeDt);
      }
      if (entry.blockedDedupSec > 0) {
        entry.blockedDedupSec = Math.max(0, entry.blockedDedupSec - safeDt);
      }
    }

    for (let i = 0; i < this.ripples.length; i += 1) {
      const ripple = this.ripples[i];
      if (!ripple.active) {
        continue;
      }
      ripple.ageSec += safeDt;
      if (ripple.ageSec >= ripple.maxAgeSec) {
        ripple.active = false;
      }
    }
  }

  public getById(id: string): RemoteInteractableSnapshot | null {
    const entry = this.entries.get(id);
    return entry ? this.toSnapshot(entry) : null;
  }

  public getAll(): RemoteInteractableSnapshot[] {
    const result: RemoteInteractableSnapshot[] = [];
    for (const entry of this.entries.values()) {
      result.push(this.toSnapshot(entry));
    }
    return result;
  }

  public getRipples(): readonly RemoteChimeRipple[] {
    return this.ripples;
  }

  public getQaSnapshots(
    heroX: number,
    heroY: number,
  ): QaRemoteInteractableSnapshot[] {
    const mountX = sanitizeFinite(heroX, 0);
    const mountY = sanitizeFinite(heroY, 0) + HAT_MOUNT_OFFSET_Y;
    const list: QaRemoteInteractableSnapshot[] = [];
    for (const entry of this.entries.values()) {
      const dist = Math.hypot(entry.x - mountX, entry.y - mountY);
      list.push({
        id: entry.id,
        kind: entry.kind,
        active: entry.active,
        isAncientProtected: entry.isAncientProtected,
        lockReleased: entry.lockReleased,
        activationCount: entry.activationCount,
        blockedAttempts: entry.blockedAttempts,
        inRange: dist <= HAT_MAX_RANGE + HAT_HITBOX_RADIUS + entry.radius,
      });
    }
    return list;
  }

  public getSnapshot(): RemoteInteractableSystemSnapshot {
    let activeCount = 0;
    let lockedCount = 0;
    let totalActivations = 0;
    let totalBlockedAttempts = 0;
    for (const entry of this.entries.values()) {
      if (entry.active) {
        activeCount += 1;
      }
      if (entry.isAncientProtected && !entry.lockReleased) {
        lockedCount += 1;
      }
      totalActivations += entry.activationCount;
      totalBlockedAttempts += entry.blockedAttempts;
    }
    let activeRippleCount = 0;
    for (let i = 0; i < this.ripples.length; i += 1) {
      if (this.ripples[i].active) {
        activeRippleCount += 1;
      }
    }
    return {
      totalInteractables: this.entries.size,
      activeCount,
      lockedCount,
      totalActivations,
      totalBlockedAttempts,
      activeRippleCount,
      barrierVersion: this.barrierVersion,
    };
  }

  private activateEntry(
    entry: RemoteInteractableEntry,
    source: 'hat' | 'puzzle',
  ): void {
    entry.active = entry.toggleable ? !entry.active : true;
    entry.activationCount += 1;
    entry.cooldownRemainingSec = entry.cooldownSec;
    entry.pulseTimerSec = REMOTE_INTERACTABLE_PULSE_SEC;
    entry.lastActivatedBy = source;

    this.spawnChimeRipples(entry.x, entry.y, entry.kind);
    this.emitGoldenChimeParticles(entry.x, entry.y, entry.kind);

    const sfxId =
      entry.kind === 'bell'
        ? 'chime_bell'
        : entry.kind === 'lever'
          ? 'lever_switch'
          : 'ancient_switch';

    this.eventBus?.emit('audio:sfxRequested', {
      sfxId,
      volume: entry.kind === 'bell' ? 0.78 : 0.68,
    });
    this.eventBus?.emit('puzzle:remoteActivated', {
      targetId: entry.id,
      kind: entry.kind,
      active: entry.active,
      activationCount: entry.activationCount,
      x: entry.x,
      y: entry.y,
    });
    this.onActivatedCallback?.(this.toSnapshot(entry));
  }

  private recordProtectedBlock(
    entry: RemoteInteractableEntry,
    impactX: number,
    impactY: number,
  ): void {
    if (entry.blockedDedupSec > 0) {
      return;
    }
    entry.blockedAttempts += 1;
    entry.blockedDedupSec = REMOTE_BLOCKED_DEDUP_SEC;
    entry.wardFlashTimerSec = REMOTE_WARD_FLASH_SEC;

    this.spawnWardRipple(impactX, impactY, entry.kind);
    this.emitWardRuneParticles(impactX, impactY);

    this.eventBus?.emit('audio:sfxRequested', {
      sfxId: 'ancient_lock_deflect',
      volume: 0.6,
    });
    this.eventBus?.emit('puzzle:remoteBlocked', {
      targetId: entry.id,
      kind: entry.kind,
      reason: 'ancient_protected',
      x: entry.x,
      y: entry.y,
    });
    this.onBlockedCallback?.(this.toSnapshot(entry));
  }

  private spawnChimeRipples(
    x: number,
    y: number,
    sourceKind: RemoteInteractableKind,
  ): void {
    const baseRadius =
      sourceKind === 'bell'
        ? REMOTE_CHIME_RIPPLE_MAX_RADIUS
        : Math.round(REMOTE_CHIME_RIPPLE_MAX_RADIUS * 0.75);
    this.pushRipple('chime', sourceKind, x, y, REMOTE_CHIME_RIPPLE_DURATION_SEC, baseRadius, 0);
    this.pushRipple(
      'chime',
      sourceKind,
      x,
      y,
      REMOTE_CHIME_RIPPLE_DURATION_SEC * 0.85,
      Math.round(baseRadius * 0.62),
      -0.08,
    );
  }

  private spawnWardRipple(
    x: number,
    y: number,
    sourceKind: RemoteInteractableKind,
  ): void {
    this.pushRipple('ward', sourceKind, x, y, 0.36, 22, 0);
  }

  private pushRipple(
    kind: 'chime' | 'ward',
    sourceKind: RemoteInteractableKind,
    x: number,
    y: number,
    maxAgeSec: number,
    maxRadius: number,
    initialAgeSec: number,
  ): void {
    let slot = this.ripples[0];
    let oldestAge = -1;
    for (let i = 0; i < this.ripples.length; i += 1) {
      const candidate = this.ripples[i];
      if (!candidate.active) {
        slot = candidate;
        break;
      }
      if (candidate.ageSec > oldestAge) {
        oldestAge = candidate.ageSec;
        slot = candidate;
      }
    }
    slot.active = true;
    slot.kind = kind;
    slot.sourceKind = sourceKind;
    slot.x = x;
    slot.y = y;
    slot.ageSec = initialAgeSec;
    slot.maxAgeSec = maxAgeSec;
    slot.maxRadius = maxRadius;
  }

  private emitGoldenChimeParticles(
    x: number,
    y: number,
    kind: RemoteInteractableKind,
  ): void {
    if (!this.particlePool) {
      return;
    }
    const count = kind === 'bell' ? 10 : 7;
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2;
      const speed = 28 + (i % 3) * 14;
      this.particlePool.spawn({
        kind: 'spark',
        shape: i % 2 === 0 ? 'streak' : 'square',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 8,
        drag: 3.8,
        maxLifeSec: kind === 'bell' ? 0.36 : 0.28,
        sizeStart: i % 2 === 0 ? 2 : 1,
        sizeEnd: 1,
        colorStart: HERO_PALETTE.eyeGlow,
        colorMid: HERO_PALETTE.flameGold,
        colorEnd: HERO_PALETTE.flameCore,
        alphaStart: 0.96,
        alphaEnd: 0,
      });
    }
  }

  private emitWardRuneParticles(x: number, y: number): void {
    if (!this.particlePool) {
      return;
    }
    const count = 8;
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2;
      const speed = 36 + (i % 2) * 16;
      this.particlePool.spawn({
        kind: 'spark',
        shape: 'square',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        drag: 4.8,
        maxLifeSec: 0.24,
        sizeStart: 2,
        sizeEnd: 1,
        colorStart: HERO_PALETTE.flameGold,
        colorMid: HERO_PALETTE.flameTip,
        colorEnd: HERO_PALETTE.hatBandLight,
        alphaStart: 0.95,
        alphaEnd: 0,
      });
    }
  }

  private toSnapshot(entry: RemoteInteractableEntry): RemoteInteractableSnapshot {
    return {
      id: entry.id,
      kind: entry.kind,
      label: entry.label,
      x: entry.x,
      y: entry.y,
      radius: entry.radius,
      isAncientProtected: entry.isAncientProtected,
      lockReleased: entry.lockReleased,
      lockReason: entry.lockReason,
      puzzleLockId: entry.puzzleLockId,
      toggleable: entry.toggleable,
      active: entry.active,
      activationCount: entry.activationCount,
      blockedAttempts: entry.blockedAttempts,
      cooldownRemainingSec: entry.cooldownRemainingSec,
      pulseTimerSec: entry.pulseTimerSec,
      wardFlashTimerSec: entry.wardFlashTimerSec,
      hasBarrier: entry.barrierRect !== null,
      barrierRect: entry.barrierRect ? { ...entry.barrierRect } : null,
      lastActivatedBy: entry.lastActivatedBy,
    };
  }
}

export function createRemoteInteractableSystem(
  options?: RemoteInteractableSystemOptions,
): RemoteInteractableSystem {
  return new RemoteInteractableSystem(options);
}
