import type {
  ActiveMode,
  AiAwarenessStage,
  HatState,
  PlayerMovementState,
  PossessableArchetype,
  RegionId,
} from '../../data/schemas';
import { VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from '../../ui/theme';
import { runCombatAndPossessionVerification } from '../mechanics/CombatPossessionVerifier';
import type { CombatAndPossessionVerificationResult } from '../mechanics/CombatPossessionVerifier';

export interface QaWorldBounds {
  width: number;
  height: number;
  minX?: number;
  minY?: number;
  maxX?: number;
  maxY?: number;
}

export interface QaCameraSnapshot {
  x: number;
  y: number;
  drawX: number;
  drawY: number;
  centerX: number;
  centerY: number;
  zoom: number;
}

export interface QaPlayerSnapshot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  stamina: number;
  maxStamina: number;
  isStaminaLocked: boolean;
  grounded: boolean;
  state: PlayerMovementState;
  hp?: number;
  maxHp?: number;
}

export interface QaHatSnapshot {
  state: HatState;
  x: number;
  y: number;
}

export interface QaRemoteInteractableSnapshot {
  id: string;
  kind: 'lever' | 'switch' | 'bell';
  active: boolean;
  isAncientProtected: boolean;
  lockReleased: boolean;
  activationCount: number;
  blockedAttempts: number;
  inRange: boolean;
}

export interface QaCrackedStoneSnapshot {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  smashed: boolean;
}

export interface QaLaserGateSnapshot {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  activeNow: boolean;
  telegraphing: boolean;
}

export interface QaHiddenAcousticWallSnapshot {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  revealed: boolean;
  revealRemainingSec: number;
}

export interface QaTuningPillarSnapshot {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  pitchIndex: number;
  rung: boolean;
  ringCount: number;
  ringRemainingSec: number;
}

export interface QaReflectableBoltSnapshot {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  radius: number;
  reflected: boolean;
  reflectedCount: number;
  sourceEnemyId: string | null;
}

export interface QaMetalCrateSnapshot {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  minX: number;
  maxX: number;
  pulledCount: number;
}

export interface QaWaxLockSnapshot {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  melted: boolean;
}

export interface QaThermalUpdraftSnapshot {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  powered: boolean;
  alwaysActive: boolean;
  poweredRemainingSec: number;
}

export interface QaScrapProjectileSnapshot {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  radius: number;
  sourceEnemyId: string | null;
}

export interface QaPossessableEnemySnapshot {
  id: string;
  archetype: PossessableArchetype;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  possessable: boolean;
  possessed: boolean;
  defeated: boolean;
  possessionImmunitySec: number;
  abilityCooldownRemainingSec: number;
  abilityActiveRemainingSec: number;
  stunRemainingSec?: number;
  phaseCloaked?: boolean;
  reflectorDomeActive?: boolean;
  heatImmune?: boolean;
}

export interface QaPossessionSnapshot {
  active: boolean;
  enemyId: string | null;
  archetype: PossessableArchetype | null;
  abilityName: string | null;
  remainingSec: number;
  durationSec: number;
  vesselHp: number;
  vesselMaxHp: number;
  abilityCooldownRemainingSec: number;
  lastEndReason: 'manual' | 'expired' | 'destroyed' | null;
  enemies: readonly QaPossessableEnemySnapshot[];
  phaseCloaked?: boolean;
  reflectorDomeActive?: boolean;
  heatImmune?: boolean;
  obstacleVersion?: number;
  crackedStones?: readonly QaCrackedStoneSnapshot[];
  laserGates?: readonly QaLaserGateSnapshot[];
  resonanceObstacleVersion?: number;
  totalReflectedBolts?: number;
  revealedWallCount?: number;
  rungPillarCount?: number;
  hiddenWalls?: readonly QaHiddenAcousticWallSnapshot[];
  tuningPillars?: readonly QaTuningPillarSnapshot[];
  activeBolts?: readonly QaReflectableBoltSnapshot[];
  magnetThermalObstacleVersion?: number;
  meltedWaxCount?: number;
  totalCratePulls?: number;
  totalScrapShots?: number;
  metalCrates?: readonly QaMetalCrateSnapshot[];
  waxLocks?: readonly QaWaxLockSnapshot[];
  thermalVents?: readonly QaThermalUpdraftSnapshot[];
  activeScrapProjectiles?: readonly QaScrapProjectileSnapshot[];
}

export interface QaCombatSweepSnapshot {
  id: number;
  kind: string;
  x: number;
  y: number;
  radius: number;
  damage: number;
  parryActive: boolean;
  remainingSec: number;
}

export interface QaCombatSnapshot {
  hp: number;
  maxHp: number;
  repairCharges: number;
  maxRepairCharges: number;
  isInvulnerable: boolean;
  invulnerableRemainingSec: number;
  strikeCooldownRemainingSec: number;
  comboStep: 0 | 1 | 2;
  parryWindowRemainingSec: number;
  isHealing: boolean;
  healChannelRemainingSec: number;
  isKnockedOut: boolean;
  knockoutRemainingSec: number;
  takedownCount: number;
  strikeDamageHit1: number;
  strikeDamageHit2: number;
  hatStrikeDamage: number;
  activeSanctuaryId: string;
  heroHitbox: { x: number; y: number; radius: number };
  activeSweep: QaCombatSweepSnapshot | null;
}

export interface QaSnapshot {
  fps: number;
  tickCount: number;
  activeMode: ActiveMode;
  regionId: RegionId;
  paused: boolean;
  canvasWidth: number;
  canvasHeight: number;
  pixelScale: number;
  imageSmoothingEnabled: boolean;
  camera?: QaCameraSnapshot;
  player?: QaPlayerSnapshot;
  hat?: QaHatSnapshot;
  worldBounds?: QaWorldBounds;
  remoteInteractables?: readonly QaRemoteInteractableSnapshot[];
  possession?: QaPossessionSnapshot;
  combat?: QaCombatSnapshot;
}

export interface QaSnapshotSource {
  getFps: () => number;
  getTickCount: () => number;
  getActiveMode: () => ActiveMode;
  getRegionId: () => RegionId;
  isPaused: () => boolean;
  getCanvasSize: () => { width: number; height: number };
  getPixelScale: () => number;
  getImageSmoothingEnabled: () => boolean;
  getAiAwarenessStage?: () => AiAwarenessStage;
  getCamera?: () => QaCameraSnapshot | undefined;
  getPlayer?: () => QaPlayerSnapshot | undefined;
  getHat?: () => QaHatSnapshot | undefined;
  getWorldBounds?: () => QaWorldBounds | undefined;
  getRemoteInteractables?: () => readonly QaRemoteInteractableSnapshot[] | undefined;
  getPossession?: () => QaPossessionSnapshot | undefined;
  getCombat?: () => QaCombatSnapshot | undefined;
  setStaminaForTest?: (value: number) => number | void;
  triggerPossessionForTest?: (enemyId: string) => boolean;
  releasePossessionForTest?: () => boolean;
  triggerPossessedAbilityForTest?: () => boolean;
  damagePossessedVesselForTest?: (amount: number) => number;
}

export interface DwQaApi {
  readonly getSnapshot: () => QaSnapshot;
  readonly setStaminaForTest: (value: number) => number;
  readonly triggerPossessionForTest: (enemyId: string) => boolean;
  readonly releasePossessionForTest: () => boolean;
  readonly triggerPossessedAbilityForTest: () => boolean;
  readonly damagePossessedVesselForTest: (amount: number) => number;
  readonly verifyCombatAndPossession: () => CombatAndPossessionVerificationResult;
}

declare global {
  interface Window {
    __DW_QA__?: DwQaApi;
  }
}

function sanitizeFinite(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback;
}

function snapInteger(value: number): number {
  const rounded = Math.round(sanitizeFinite(value));
  return rounded === 0 ? 0 : rounded;
}

function cloneCameraSnapshot(
  camera: QaCameraSnapshot | undefined,
): QaCameraSnapshot | undefined {
  if (!camera) {
    return undefined;
  }
  return Object.freeze({
    x: sanitizeFinite(camera.x),
    y: sanitizeFinite(camera.y),
    drawX: snapInteger(camera.drawX),
    drawY: snapInteger(camera.drawY),
    centerX: sanitizeFinite(camera.centerX),
    centerY: sanitizeFinite(camera.centerY),
    zoom: sanitizeFinite(camera.zoom, 1),
  });
}

function clonePlayerSnapshot(
  player: QaPlayerSnapshot | undefined,
): QaPlayerSnapshot | undefined {
  if (!player) {
    return undefined;
  }
  const cloned: QaPlayerSnapshot = {
    x: sanitizeFinite(player.x),
    y: sanitizeFinite(player.y),
    vx: sanitizeFinite(player.vx),
    vy: sanitizeFinite(player.vy),
    stamina: sanitizeFinite(player.stamina),
    maxStamina: sanitizeFinite(player.maxStamina, 100),
    isStaminaLocked: Boolean(player.isStaminaLocked),
    grounded: Boolean(player.grounded),
    state: player.state,
  };
  if (player.hp !== undefined) {
    cloned.hp = sanitizeFinite(player.hp);
  }
  if (player.maxHp !== undefined) {
    cloned.maxHp = sanitizeFinite(player.maxHp);
  }
  return Object.freeze(cloned);
}

function cloneHatSnapshot(
  hat: QaHatSnapshot | undefined,
): QaHatSnapshot | undefined {
  if (!hat) {
    return undefined;
  }
  return Object.freeze({
    state: hat.state,
    x: sanitizeFinite(hat.x),
    y: sanitizeFinite(hat.y),
  });
}

function cloneWorldBounds(
  bounds: QaWorldBounds | undefined,
): QaWorldBounds | undefined {
  if (!bounds) {
    return undefined;
  }
  const cloned: QaWorldBounds = {
    width: sanitizeFinite(bounds.width),
    height: sanitizeFinite(bounds.height),
  };
  if (bounds.minX !== undefined) {
    cloned.minX = sanitizeFinite(bounds.minX);
  }
  if (bounds.minY !== undefined) {
    cloned.minY = sanitizeFinite(bounds.minY);
  }
  if (bounds.maxX !== undefined) {
    cloned.maxX = sanitizeFinite(bounds.maxX);
  }
  if (bounds.maxY !== undefined) {
    cloned.maxY = sanitizeFinite(bounds.maxY);
  }
  return Object.freeze(cloned);
}

function cloneRemoteInteractables(
  items: readonly QaRemoteInteractableSnapshot[] | undefined,
): readonly QaRemoteInteractableSnapshot[] | undefined {
  if (!items) {
    return undefined;
  }
  return Object.freeze(
    items.map((item) =>
      Object.freeze({
        id: item.id,
        kind: item.kind,
        active: Boolean(item.active),
        isAncientProtected: Boolean(item.isAncientProtected),
        lockReleased: Boolean(item.lockReleased),
        activationCount: Math.max(0, Math.floor(sanitizeFinite(item.activationCount))),
        blockedAttempts: Math.max(0, Math.floor(sanitizeFinite(item.blockedAttempts))),
        inRange: Boolean(item.inRange),
      }),
    ),
  );
}

function clonePossessionEnemy(
  enemy: QaPossessableEnemySnapshot,
): QaPossessableEnemySnapshot {
  const cloned: QaPossessableEnemySnapshot = {
    id: enemy.id,
    archetype: enemy.archetype,
    x: sanitizeFinite(enemy.x),
    y: sanitizeFinite(enemy.y),
    hp: Math.max(0, sanitizeFinite(enemy.hp)),
    maxHp: Math.max(0, sanitizeFinite(enemy.maxHp)),
    possessable: Boolean(enemy.possessable),
    possessed: Boolean(enemy.possessed),
    defeated: Boolean(enemy.defeated),
    possessionImmunitySec: Math.max(0, sanitizeFinite(enemy.possessionImmunitySec)),
    abilityCooldownRemainingSec: Math.max(
      0,
      sanitizeFinite(enemy.abilityCooldownRemainingSec),
    ),
    abilityActiveRemainingSec: Math.max(
      0,
      sanitizeFinite(enemy.abilityActiveRemainingSec),
    ),
  };
  if (enemy.stunRemainingSec !== undefined) {
    cloned.stunRemainingSec = Math.max(0, sanitizeFinite(enemy.stunRemainingSec));
  }
  if (enemy.phaseCloaked !== undefined) {
    cloned.phaseCloaked = Boolean(enemy.phaseCloaked);
  }
  if (enemy.reflectorDomeActive !== undefined) {
    cloned.reflectorDomeActive = Boolean(enemy.reflectorDomeActive);
  }
  if (enemy.heatImmune !== undefined) {
    cloned.heatImmune = Boolean(enemy.heatImmune);
  }
  return Object.freeze(cloned);
}

function clonePossessionSnapshot(
  possession: QaPossessionSnapshot | undefined,
): QaPossessionSnapshot | undefined {
  if (!possession) {
    return undefined;
  }
  const cloned: QaPossessionSnapshot = {
    active: Boolean(possession.active),
    enemyId: possession.enemyId ?? null,
    archetype: possession.archetype ?? null,
    abilityName: possession.abilityName ?? null,
    remainingSec: Math.max(0, sanitizeFinite(possession.remainingSec)),
    durationSec: Math.max(0.1, sanitizeFinite(possession.durationSec, 10)),
    vesselHp: Math.max(0, sanitizeFinite(possession.vesselHp)),
    vesselMaxHp: Math.max(0, sanitizeFinite(possession.vesselMaxHp)),
    abilityCooldownRemainingSec: Math.max(
      0,
      sanitizeFinite(possession.abilityCooldownRemainingSec),
    ),
    lastEndReason: possession.lastEndReason ?? null,
    enemies: Object.freeze((possession.enemies ?? []).map(clonePossessionEnemy)),
  };
  if (possession.phaseCloaked !== undefined) {
    cloned.phaseCloaked = Boolean(possession.phaseCloaked);
  }
  if (possession.reflectorDomeActive !== undefined) {
    cloned.reflectorDomeActive = Boolean(possession.reflectorDomeActive);
  }
  if (possession.heatImmune !== undefined) {
    cloned.heatImmune = Boolean(possession.heatImmune);
  }
  if (possession.obstacleVersion !== undefined) {
    cloned.obstacleVersion = Math.max(
      0,
      Math.floor(sanitizeFinite(possession.obstacleVersion)),
    );
  }
  if (possession.crackedStones !== undefined) {
    cloned.crackedStones = Object.freeze(
      possession.crackedStones.map((stone) =>
        Object.freeze({
          id: stone.id,
          x: sanitizeFinite(stone.x),
          y: sanitizeFinite(stone.y),
          width: Math.max(0, sanitizeFinite(stone.width)),
          height: Math.max(0, sanitizeFinite(stone.height)),
          smashed: Boolean(stone.smashed),
        }),
      ),
    );
  }
  if (possession.laserGates !== undefined) {
    cloned.laserGates = Object.freeze(
      possession.laserGates.map((gate) =>
        Object.freeze({
          id: gate.id,
          x: sanitizeFinite(gate.x),
          y: sanitizeFinite(gate.y),
          width: Math.max(0, sanitizeFinite(gate.width)),
          height: Math.max(0, sanitizeFinite(gate.height)),
          activeNow: Boolean(gate.activeNow),
          telegraphing: Boolean(gate.telegraphing),
        }),
      ),
    );
  }
  if (possession.resonanceObstacleVersion !== undefined) {
    cloned.resonanceObstacleVersion = Math.max(
      0,
      Math.floor(sanitizeFinite(possession.resonanceObstacleVersion)),
    );
  }
  if (possession.totalReflectedBolts !== undefined) {
    cloned.totalReflectedBolts = Math.max(
      0,
      Math.floor(sanitizeFinite(possession.totalReflectedBolts)),
    );
  }
  if (possession.revealedWallCount !== undefined) {
    cloned.revealedWallCount = Math.max(
      0,
      Math.floor(sanitizeFinite(possession.revealedWallCount)),
    );
  }
  if (possession.rungPillarCount !== undefined) {
    cloned.rungPillarCount = Math.max(
      0,
      Math.floor(sanitizeFinite(possession.rungPillarCount)),
    );
  }
  if (possession.hiddenWalls !== undefined) {
    cloned.hiddenWalls = Object.freeze(
      possession.hiddenWalls.map((wall) =>
        Object.freeze({
          id: wall.id,
          x: sanitizeFinite(wall.x),
          y: sanitizeFinite(wall.y),
          width: Math.max(0, sanitizeFinite(wall.width)),
          height: Math.max(0, sanitizeFinite(wall.height)),
          revealed: Boolean(wall.revealed),
          revealRemainingSec: Math.max(0, sanitizeFinite(wall.revealRemainingSec)),
        }),
      ),
    );
  }
  if (possession.tuningPillars !== undefined) {
    cloned.tuningPillars = Object.freeze(
      possession.tuningPillars.map((pillar) =>
        Object.freeze({
          id: pillar.id,
          x: sanitizeFinite(pillar.x),
          y: sanitizeFinite(pillar.y),
          width: Math.max(0, sanitizeFinite(pillar.width)),
          height: Math.max(0, sanitizeFinite(pillar.height)),
          pitchIndex: Math.max(1, Math.floor(sanitizeFinite(pillar.pitchIndex, 1))),
          rung: Boolean(pillar.rung),
          ringCount: Math.max(0, Math.floor(sanitizeFinite(pillar.ringCount))),
          ringRemainingSec: Math.max(0, sanitizeFinite(pillar.ringRemainingSec)),
        }),
      ),
    );
  }
  if (possession.activeBolts !== undefined) {
    cloned.activeBolts = Object.freeze(
      possession.activeBolts.map((bolt) =>
        Object.freeze({
          id: bolt.id,
          x: sanitizeFinite(bolt.x),
          y: sanitizeFinite(bolt.y),
          vx: sanitizeFinite(bolt.vx),
          vy: sanitizeFinite(bolt.vy),
          damage: Math.max(0, sanitizeFinite(bolt.damage)),
          radius: Math.max(0, sanitizeFinite(bolt.radius)),
          reflected: Boolean(bolt.reflected),
          reflectedCount: Math.max(0, Math.floor(sanitizeFinite(bolt.reflectedCount))),
          sourceEnemyId: bolt.sourceEnemyId ?? null,
        }),
      ),
    );
  }
  if (possession.magnetThermalObstacleVersion !== undefined) {
    cloned.magnetThermalObstacleVersion = Math.max(
      0,
      Math.floor(sanitizeFinite(possession.magnetThermalObstacleVersion)),
    );
  }
  if (possession.meltedWaxCount !== undefined) {
    cloned.meltedWaxCount = Math.max(
      0,
      Math.floor(sanitizeFinite(possession.meltedWaxCount)),
    );
  }
  if (possession.totalCratePulls !== undefined) {
    cloned.totalCratePulls = Math.max(
      0,
      Math.floor(sanitizeFinite(possession.totalCratePulls)),
    );
  }
  if (possession.totalScrapShots !== undefined) {
    cloned.totalScrapShots = Math.max(
      0,
      Math.floor(sanitizeFinite(possession.totalScrapShots)),
    );
  }
  if (possession.metalCrates !== undefined) {
    cloned.metalCrates = Object.freeze(
      possession.metalCrates.map((crate) =>
        Object.freeze({
          id: crate.id,
          x: sanitizeFinite(crate.x),
          y: sanitizeFinite(crate.y),
          width: Math.max(0, sanitizeFinite(crate.width)),
          height: Math.max(0, sanitizeFinite(crate.height)),
          minX: sanitizeFinite(crate.minX),
          maxX: sanitizeFinite(crate.maxX),
          pulledCount: Math.max(0, Math.floor(sanitizeFinite(crate.pulledCount))),
        }),
      ),
    );
  }
  if (possession.waxLocks !== undefined) {
    cloned.waxLocks = Object.freeze(
      possession.waxLocks.map((lock) =>
        Object.freeze({
          id: lock.id,
          x: sanitizeFinite(lock.x),
          y: sanitizeFinite(lock.y),
          width: Math.max(0, sanitizeFinite(lock.width)),
          height: Math.max(0, sanitizeFinite(lock.height)),
          melted: Boolean(lock.melted),
        }),
      ),
    );
  }
  if (possession.thermalVents !== undefined) {
    cloned.thermalVents = Object.freeze(
      possession.thermalVents.map((vent) =>
        Object.freeze({
          id: vent.id,
          x: sanitizeFinite(vent.x),
          y: sanitizeFinite(vent.y),
          width: Math.max(0, sanitizeFinite(vent.width)),
          height: Math.max(0, sanitizeFinite(vent.height)),
          powered: Boolean(vent.powered),
          alwaysActive: Boolean(vent.alwaysActive),
          poweredRemainingSec: Math.max(0, sanitizeFinite(vent.poweredRemainingSec)),
        }),
      ),
    );
  }
  if (possession.activeScrapProjectiles !== undefined) {
    cloned.activeScrapProjectiles = Object.freeze(
      possession.activeScrapProjectiles.map((proj) =>
        Object.freeze({
          id: proj.id,
          x: sanitizeFinite(proj.x),
          y: sanitizeFinite(proj.y),
          vx: sanitizeFinite(proj.vx),
          vy: sanitizeFinite(proj.vy),
          damage: Math.max(0, sanitizeFinite(proj.damage)),
          radius: Math.max(0, sanitizeFinite(proj.radius)),
          sourceEnemyId: proj.sourceEnemyId ?? null,
        }),
      ),
    );
  }
  return Object.freeze(cloned);
}

function cloneCombatSnapshot(
  combat: QaCombatSnapshot | undefined,
): QaCombatSnapshot | undefined {
  if (!combat) {
    return undefined;
  }
  return Object.freeze({
    hp: Math.max(0, sanitizeFinite(combat.hp)),
    maxHp: Math.max(1, sanitizeFinite(combat.maxHp, 100)),
    repairCharges: Math.max(0, Math.floor(sanitizeFinite(combat.repairCharges))),
    maxRepairCharges: Math.max(1, Math.floor(sanitizeFinite(combat.maxRepairCharges, 3))),
    isInvulnerable: Boolean(combat.isInvulnerable),
    invulnerableRemainingSec: Math.max(0, sanitizeFinite(combat.invulnerableRemainingSec)),
    strikeCooldownRemainingSec: Math.max(0, sanitizeFinite(combat.strikeCooldownRemainingSec)),
    comboStep: combat.comboStep,
    parryWindowRemainingSec: Math.max(0, sanitizeFinite(combat.parryWindowRemainingSec)),
    isHealing: Boolean(combat.isHealing),
    healChannelRemainingSec: Math.max(0, sanitizeFinite(combat.healChannelRemainingSec)),
    isKnockedOut: Boolean(combat.isKnockedOut),
    knockoutRemainingSec: Math.max(0, sanitizeFinite(combat.knockoutRemainingSec)),
    takedownCount: Math.max(0, Math.floor(sanitizeFinite(combat.takedownCount))),
    strikeDamageHit1: Math.max(0, sanitizeFinite(combat.strikeDamageHit1)),
    strikeDamageHit2: Math.max(0, sanitizeFinite(combat.strikeDamageHit2)),
    hatStrikeDamage: Math.max(0, sanitizeFinite(combat.hatStrikeDamage)),
    activeSanctuaryId: combat.activeSanctuaryId ?? 'low_crown_spawn_pad',
    heroHitbox: Object.freeze({
      x: sanitizeFinite(combat.heroHitbox?.x),
      y: sanitizeFinite(combat.heroHitbox?.y),
      radius: Math.max(1, sanitizeFinite(combat.heroHitbox?.radius, 7)),
    }),
    activeSweep: combat.activeSweep
      ? Object.freeze({
          id: Math.max(0, Math.floor(sanitizeFinite(combat.activeSweep.id))),
          kind: combat.activeSweep.kind,
          x: sanitizeFinite(combat.activeSweep.x),
          y: sanitizeFinite(combat.activeSweep.y),
          radius: Math.max(1, sanitizeFinite(combat.activeSweep.radius, 12)),
          damage: Math.max(0, sanitizeFinite(combat.activeSweep.damage)),
          parryActive: Boolean(combat.activeSweep.parryActive),
          remainingSec: Math.max(0, sanitizeFinite(combat.activeSweep.remainingSec)),
        })
      : null,
  });
}

export class QaBridge {
  private source: QaSnapshotSource | null = null;
  private readonly api: DwQaApi;

  constructor() {
    this.api = Object.freeze({
      getSnapshot: () => this.getSnapshot(),
      setStaminaForTest: (value: number) => this.setStaminaForTest(value),
      triggerPossessionForTest: (enemyId: string) =>
        this.triggerPossessionForTest(enemyId),
      releasePossessionForTest: () => this.releasePossessionForTest(),
      triggerPossessedAbilityForTest: () =>
        this.triggerPossessedAbilityForTest(),
      damagePossessedVesselForTest: (amount: number) =>
        this.damagePossessedVesselForTest(amount),
      verifyCombatAndPossession: () => this.verifyCombatAndPossession(),
    });
  }

  public setSource(source: QaSnapshotSource): () => void {
    this.source = source;
    return () => {
      if (this.source === source) {
        this.source = null;
      }
    };
  }

  public setStaminaForTest(value: number): number {
    const src = this.source;
    if (src?.setStaminaForTest) {
      const result = src.setStaminaForTest(value);
      if (typeof result === 'number' && Number.isFinite(result)) {
        return result;
      }
    }
    return this.getSnapshot().player?.stamina ?? 0;
  }

  public triggerPossessionForTest(enemyId: string): boolean {
    if (typeof enemyId !== 'string' || enemyId.length === 0) {
      return false;
    }
    return Boolean(this.source?.triggerPossessionForTest?.(enemyId));
  }

  public releasePossessionForTest(): boolean {
    return Boolean(this.source?.releasePossessionForTest?.());
  }

  public triggerPossessedAbilityForTest(): boolean {
    return Boolean(this.source?.triggerPossessedAbilityForTest?.());
  }

  public damagePossessedVesselForTest(amount: number): number {
    const safeAmount = Math.max(0, sanitizeFinite(amount, 0));
    const result = this.source?.damagePossessedVesselForTest?.(safeAmount);
    return typeof result === 'number' && Number.isFinite(result) ? result : -1;
  }

  public verifyCombatAndPossession(): CombatAndPossessionVerificationResult {
    const initialAiAwarenessStage = this.source?.getAiAwarenessStage?.() ?? 0;
    return runCombatAndPossessionVerification({
      initialAiAwarenessStage,
    });
  }

  public getSnapshot(): QaSnapshot {
    const src = this.source;
    const canvasSize = src?.getCanvasSize() ?? {
      width: VIRTUAL_WIDTH,
      height: VIRTUAL_HEIGHT,
    };
    const camera = cloneCameraSnapshot(src?.getCamera?.());
    const player = clonePlayerSnapshot(src?.getPlayer?.());
    const hat = cloneHatSnapshot(src?.getHat?.());
    const worldBounds = cloneWorldBounds(src?.getWorldBounds?.());
    const remoteInteractables = cloneRemoteInteractables(
      src?.getRemoteInteractables?.(),
    );
    const possession = clonePossessionSnapshot(src?.getPossession?.());
    const combat = cloneCombatSnapshot(src?.getCombat?.());

    const snapshot: QaSnapshot = {
      fps: sanitizeFinite(src?.getFps() ?? 0),
      tickCount: Math.max(0, Math.floor(sanitizeFinite(src?.getTickCount() ?? 0))),
      activeMode: src?.getActiveMode() ?? 'Story',
      regionId: src?.getRegionId() ?? 0,
      paused: Boolean(src?.isPaused() ?? false),
      canvasWidth: Math.max(1, Math.floor(sanitizeFinite(canvasSize.width, VIRTUAL_WIDTH))),
      canvasHeight: Math.max(1, Math.floor(sanitizeFinite(canvasSize.height, VIRTUAL_HEIGHT))),
      pixelScale: Math.max(1, Math.floor(sanitizeFinite(src?.getPixelScale() ?? 1, 1))),
      imageSmoothingEnabled: Boolean(src?.getImageSmoothingEnabled() ?? false),
    };
    if (camera) {
      snapshot.camera = camera;
    }
    if (player) {
      snapshot.player = player;
    }
    if (hat) {
      snapshot.hat = hat;
    }
    if (worldBounds) {
      snapshot.worldBounds = worldBounds;
    }
    if (remoteInteractables) {
      snapshot.remoteInteractables = remoteInteractables;
    }
    if (possession) {
      snapshot.possession = possession;
    }
    if (combat) {
      snapshot.combat = combat;
    }
    return Object.freeze(snapshot);
  }

  public getApi(): DwQaApi {
    return this.api;
  }

  public attachToWindow(targetWindow?: Window | null): DwQaApi {
    const win =
      targetWindow === undefined
        ? typeof window !== 'undefined'
          ? window
          : null
        : targetWindow;
    if (win) {
      win.__DW_QA__ = this.api;
    }
    return this.api;
  }
}

export const engineQaBridge = new QaBridge();

export function attachQaBridge(targetWindow?: Window | null): DwQaApi {
  return engineQaBridge.attachToWindow(targetWindow);
}
