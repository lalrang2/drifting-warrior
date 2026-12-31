import type { PossessableArchetype } from '../../data/schemas';
import type { CameraBounds } from '../core/Camera';
import { engineEventBus } from '../core/EventBus';
import type { EventBus } from '../core/EventBus';
import { FIXED_TIMESTEP_SEC, MAX_FRAME_DELTA_SEC } from '../core/GameLoop';
import { normalizeVector2D } from '../core/InputVector';
import {
  HERO_HITBOX_HALF_HEIGHT,
  HERO_HITBOX_HALF_WIDTH,
  HeroEntity,
  LOW_CROWN_FLOOR_TOP_Y,
  LOW_CROWN_SPAWN_X,
  LOW_CROWN_SPAWN_Y,
} from '../entities/HeroEntity';
import { PossessableEnemy } from '../entities/PossessableEnemy';
import {
  isValidCollisionRect,
  rectsOverlapAabb,
} from '../physics/CollisionSolver';
import type { CollisionRect } from '../physics/CollisionSolver';

export const MAGNET_BOT_MAX_HP = 50;
export const MAGNET_BOT_HOVER_SPEED = 140;
export const MAGNET_POLARITY_TETHER_DAMAGE = 25;
export const MAGNET_TETHER_RANGE = 116;
export const MAGNET_CRATE_PULL_STEP_PX = 36;
export const MAGNET_SCRAP_PROJECTILE_SPEED = 240;
export const MAGNET_SCRAP_PROJECTILE_RADIUS = 4;
export const MAGNET_SCRAP_PROJECTILE_MAX_LIFE_SEC = 1.6;
export const MAGNET_TETHER_BEAM_DURATION_SEC = 0.36;

export const THERMAL_CORE_MAX_HP = 55;
export const THERMAL_CORE_FLOAT_SPEED = 115;
export const THERMAL_SOLAR_VENT_RADIUS = 68;
export const THERMAL_SOLAR_VENT_DURATION_SEC = 0.52;
export const THERMAL_SOLAR_VENT_BURN_DAMAGE = 15;
export const THERMAL_SOLAR_VENT_STUN_SEC = 0.5;
export const THERMAL_UPDRAFT_POWERED_SEC = 6.0;
export const THERMAL_UPDRAFT_FORCE = 290;
export const THERMAL_UPDRAFT_MAX_UP_SPEED = 185;

export const MAX_MAGNET_TETHER_BEAMS = 6;
export const MAX_SCRAP_PROJECTILES = 12;
export const MAX_SOLAR_FLARE_RINGS = 6;

export interface MetalCrateDefinition {
  readonly id: string;
  readonly label?: string;
  readonly x: number;
  readonly y: number;
  readonly width?: number;
  readonly height?: number;
  readonly minX?: number;
  readonly maxX?: number;
}

export interface MetalCrateSnapshot {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  minX: number;
  maxX: number;
  pulledCount: number;
  tetherGlowSec: number;
}

export interface WaxLockDefinition {
  readonly id: string;
  readonly label?: string;
  readonly x: number;
  readonly y: number;
  readonly width?: number;
  readonly height?: number;
}

export interface WaxLockSnapshot {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  melted: boolean;
}

export interface ThermalUpdraftDefinition {
  readonly id: string;
  readonly label?: string;
  readonly x: number;
  readonly y: number;
  readonly width?: number;
  readonly height?: number;
  readonly alwaysActive?: boolean;
  readonly updraftForce?: number;
  readonly maxUpSpeed?: number;
}

export interface ThermalUpdraftSnapshot {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  powered: boolean;
  alwaysActive: boolean;
  poweredRemainingSec: number;
}

export interface ScrapProjectileSnapshot {
  id: string;
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  radius: number;
  sourceEnemyId: string | null;
}

export interface MagnetTetherBeamEffect {
  active: boolean;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  ageSec: number;
  maxAgeSec: number;
  targetCrateId: string | null;
}

export interface SolarFlareEffect {
  active: boolean;
  x: number;
  y: number;
  ageSec: number;
  maxAgeSec: number;
  maxRadius: number;
}

export interface PolarityTetherOutcome {
  executed: boolean;
  archetype: PossessableArchetype;
  x: number;
  y: number;
  pulledCrateIds: string[];
  spawnedProjectileId: string | null;
  projectileDamage: number;
  beamTargetX: number;
  beamTargetY: number;
}

export interface SolarVentOutcome {
  executed: boolean;
  archetype: PossessableArchetype;
  x: number;
  y: number;
  radius: number;
  meltedWaxLockIds: string[];
  poweredVentIds: string[];
  scorchedEnemyIds: string[];
  heatImmune: boolean;
}

export interface ScrapProjectileHit {
  enemyId: string;
  damage: number;
  destroyed: boolean;
}

export interface MagnetThermalStepSummary {
  crateCount: number;
  meltedWaxCount: number;
  activeVentCount: number;
  updraftApplied: boolean;
  scrapHits: ScrapProjectileHit[];
}

export interface MagnetThermalWorldSnapshot {
  metalCrates: MetalCrateSnapshot[];
  waxLocks: WaxLockSnapshot[];
  thermalVents: ThermalUpdraftSnapshot[];
  activeScrapProjectiles: ScrapProjectileSnapshot[];
  meltedWaxCount: number;
  totalCratePulls: number;
  totalScrapShots: number;
  obstacleVersion: number;
}

export interface MagnetThermalWorldOptions {
  eventBus?: EventBus | null;
  metalCrates?: readonly MetalCrateDefinition[];
  waxLocks?: readonly WaxLockDefinition[];
  thermalVents?: readonly ThermalUpdraftDefinition[];
}

interface MetalCrateEntry {
  readonly id: string;
  readonly label: string;
  x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly minX: number;
  readonly maxX: number;
  pulledCount: number;
  tetherGlowSec: number;
}

interface WaxLockEntry {
  readonly id: string;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  melted: boolean;
}

interface ThermalVentEntry {
  readonly id: string;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly alwaysActive: boolean;
  readonly updraftForce: number;
  readonly maxUpSpeed: number;
  poweredRemainingSec: number;
}

interface ScrapProjectileEntry {
  id: string;
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  radius: number;
  sourceEnemyId: string | null;
  ageSec: number;
  maxLifeSec: number;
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

function rectIntersectsCircle(
  cx: number,
  cy: number,
  radius: number,
  rect: CollisionRect,
): boolean {
  const closestX = clampValue(cx, rect.x, rect.x + rect.width);
  const closestY = clampValue(cy, rect.y, rect.y + rect.height);
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy <= radius * radius;
}

function createEmptyTetherBeam(): MagnetTetherBeamEffect {
  return {
    active: false,
    fromX: 0,
    fromY: 0,
    toX: 0,
    toY: 0,
    ageSec: 0,
    maxAgeSec: MAGNET_TETHER_BEAM_DURATION_SEC,
    targetCrateId: null,
  };
}

function createEmptySolarFlare(): SolarFlareEffect {
  return {
    active: false,
    x: 0,
    y: 0,
    ageSec: 0,
    maxAgeSec: THERMAL_SOLAR_VENT_DURATION_SEC,
    maxRadius: THERMAL_SOLAR_VENT_RADIUS,
  };
}

function createEmptyScrapProjectile(index: number): ScrapProjectileEntry {
  return {
    id: `scrap_${index}`,
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    damage: MAGNET_POLARITY_TETHER_DAMAGE,
    radius: MAGNET_SCRAP_PROJECTILE_RADIUS,
    sourceEnemyId: null,
    ageSec: 0,
    maxLifeSec: MAGNET_SCRAP_PROJECTILE_MAX_LIFE_SEC,
  };
}

function isSpotClear(
  x: number,
  y: number,
  width: number,
  height: number,
  colliders: readonly CollisionRect[],
  ignoreGroundY?: number,
): boolean {
  const cx = x + width * 0.5;
  const cy = y + height * 0.5;
  const halfW = width * 0.5 + 3;
  const halfH = height * 0.5 + 3;
  if (
    Math.abs(cx - LOW_CROWN_SPAWN_X) < HERO_HITBOX_HALF_WIDTH + halfW + 28 &&
    Math.abs(cy - LOW_CROWN_SPAWN_Y) < HERO_HITBOX_HALF_HEIGHT + halfH + 18
  ) {
    return false;
  }
  for (let i = 0; i < colliders.length; i += 1) {
    const rect = colliders[i];
    if (!isValidCollisionRect(rect)) {
      continue;
    }
    if (ignoreGroundY !== undefined && Math.abs(rect.y - ignoreGroundY) < 1) {
      continue;
    }
    if (rectsOverlapAabb(cx, cy, halfW, halfH, rect, 0.001)) {
      return false;
    }
  }
  return true;
}

function pickClearBox(
  candidates: ReadonlyArray<readonly [number, number]>,
  width: number,
  height: number,
  colliders: readonly CollisionRect[],
  ignoreGroundY?: number,
): { x: number; y: number } {
  for (let i = 0; i < candidates.length; i += 1) {
    const [x, y] = candidates[i];
    if (isSpotClear(x, y, width, height, colliders, ignoreGroundY)) {
      return { x, y };
    }
  }
  return { x: candidates[0][0], y: candidates[0][1] };
}

export function isThermalCoreHeatImmune(
  enemy: PossessableEnemy | null | undefined,
): boolean {
  return Boolean(enemy && enemy.archetype === 'ThermalCore' && !enemy.defeated);
}

export function createLowCrownMagnetThermalObstacles(
  existingColliders: readonly CollisionRect[] = [],
): {
  metalCrates: MetalCrateDefinition[];
  waxLocks: WaxLockDefinition[];
  thermalVents: ThermalUpdraftDefinition[];
} {
  const crateSize = 18;
  const crateY = LOW_CROWN_FLOOR_TOP_Y - crateSize;
  const crateSpot = pickClearBox(
    [
      [452, crateY],
      [392, crateY],
      [554, crateY],
    ],
    crateSize,
    crateSize,
    existingColliders,
    LOW_CROWN_FLOOR_TOP_Y,
  );

  const waxW = 14;
  const waxH = 38;
  const waxY = LOW_CROWN_FLOOR_TOP_Y - waxH;
  const waxSpot = pickClearBox(
    [
      [602, waxY],
      [684, waxY],
      [246, waxY],
    ],
    waxW,
    waxH,
    existingColliders,
    LOW_CROWN_FLOOR_TOP_Y,
  );

  const ventW = 28;
  const ventH = 72;
  const ventY = LOW_CROWN_FLOOR_TOP_Y - ventH;
  const ventSpot = pickClearBox(
    [
      [636, ventY],
      [718, ventY],
      [204, ventY],
    ],
    ventW,
    ventH,
    existingColliders,
    LOW_CROWN_FLOOR_TOP_Y,
  );

  return {
    metalCrates: [
      {
        id: 'low_crown_metal_counterweight',
        label: 'Spindle Counterweight Crate',
        x: crateSpot.x,
        y: crateSpot.y,
        width: crateSize,
        height: crateSize,
        minX: Math.max(40, crateSpot.x - 96),
        maxX: Math.min(900, crateSpot.x + 96),
      },
    ],
    waxLocks: [
      {
        id: 'low_crown_sealed_wax_lock',
        label: 'Ember-Wax Conduit Seal',
        x: waxSpot.x,
        y: waxSpot.y,
        width: waxW,
        height: waxH,
      },
    ],
    thermalVents: [
      {
        id: 'low_crown_thermal_updraft',
        label: 'Solar Updraft Vent',
        x: ventSpot.x,
        y: ventSpot.y,
        width: ventW,
        height: ventH,
        alwaysActive: false,
      },
    ],
  };
}

export function createLowCrownMagnetAndThermalEnemies(
  existingColliders: readonly CollisionRect[] = [],
): PossessableEnemy[] {
  const magnetSpot = pickClearBox(
    [
      [418, 256],
      [438, 248],
      [368, 256],
    ],
    20,
    20,
    existingColliders,
  );
  const thermalSpot = pickClearBox(
    [
      [574, 246],
      [618, 246],
      [542, 246],
    ],
    20,
    20,
    existingColliders,
  );

  return [
    new PossessableEnemy({
      id: 'low_crown_training_magnet',
      archetype: 'MagnetBot',
      x: magnetSpot.x + 10,
      y: magnetSpot.y + 10,
      facing: 1,
      neutralTraining: true,
    }),
    new PossessableEnemy({
      id: 'low_crown_training_thermal',
      archetype: 'ThermalCore',
      x: thermalSpot.x + 10,
      y: thermalSpot.y + 10,
      facing: 1,
      neutralTraining: true,
    }),
  ];
}

export class MagnetThermalWorldSystem {
  private readonly eventBus: EventBus | null;
  private readonly metalCrates = new Map<string, MetalCrateEntry>();
  private readonly waxLocks = new Map<string, WaxLockEntry>();
  private readonly thermalVents = new Map<string, ThermalVentEntry>();
  private readonly tetherBeams: MagnetTetherBeamEffect[];
  private readonly solarFlares: SolarFlareEffect[];
  private readonly scrapProjectiles: ScrapProjectileEntry[];
  private nextScrapSeq = 1;
  private totalCratePulls = 0;
  private totalScrapShots = 0;
  private obstacleVersion = 0;

  constructor(options: MagnetThermalWorldOptions = {}) {
    this.eventBus =
      options.eventBus === undefined ? engineEventBus : options.eventBus;
    this.tetherBeams = Array.from({ length: MAX_MAGNET_TETHER_BEAMS }, () =>
      createEmptyTetherBeam(),
    );
    this.solarFlares = Array.from({ length: MAX_SOLAR_FLARE_RINGS }, () =>
      createEmptySolarFlare(),
    );
    this.scrapProjectiles = Array.from(
      { length: MAX_SCRAP_PROJECTILES },
      (_unused, index) => createEmptyScrapProjectile(index),
    );
    if (options.metalCrates) {
      this.registerMetalCrates(options.metalCrates);
    }
    if (options.waxLocks) {
      this.registerWaxLocks(options.waxLocks);
    }
    if (options.thermalVents) {
      this.registerThermalVents(options.thermalVents);
    }
  }

  public registerMetalCrate(def: MetalCrateDefinition): MetalCrateSnapshot {
    const x = sanitizeFinite(def.x, 0);
    const width = Math.max(8, sanitizeFinite(def.width, 18));
    const minX = sanitizeFinite(def.minX, x - 96);
    const maxX = Math.max(minX, sanitizeFinite(def.maxX, x + 96));
    const entry: MetalCrateEntry = {
      id: def.id,
      label: def.label ?? 'Metal Counterweight Crate',
      x: clampValue(x, minX, maxX),
      y: sanitizeFinite(def.y, 0),
      width,
      height: Math.max(8, sanitizeFinite(def.height, 18)),
      minX,
      maxX,
      pulledCount: 0,
      tetherGlowSec: 0,
    };
    this.metalCrates.set(entry.id, entry);
    this.obstacleVersion += 1;
    return this.toCrateSnapshot(entry);
  }

  public registerMetalCrates(defs: readonly MetalCrateDefinition[]): void {
    for (let i = 0; i < defs.length; i += 1) {
      this.registerMetalCrate(defs[i]);
    }
  }

  public registerWaxLock(def: WaxLockDefinition): WaxLockSnapshot {
    const entry: WaxLockEntry = {
      id: def.id,
      label: def.label ?? 'Sealed Wax Lock',
      x: sanitizeFinite(def.x, 0),
      y: sanitizeFinite(def.y, 0),
      width: Math.max(4, sanitizeFinite(def.width, 14)),
      height: Math.max(8, sanitizeFinite(def.height, 36)),
      melted: false,
    };
    this.waxLocks.set(entry.id, entry);
    this.obstacleVersion += 1;
    return this.toWaxSnapshot(entry);
  }

  public registerWaxLocks(defs: readonly WaxLockDefinition[]): void {
    for (let i = 0; i < defs.length; i += 1) {
      this.registerWaxLock(defs[i]);
    }
  }

  public registerThermalVent(
    def: ThermalUpdraftDefinition,
  ): ThermalUpdraftSnapshot {
    const entry: ThermalVentEntry = {
      id: def.id,
      label: def.label ?? 'Thermal Updraft Vent',
      x: sanitizeFinite(def.x, 0),
      y: sanitizeFinite(def.y, 0),
      width: Math.max(10, sanitizeFinite(def.width, 28)),
      height: Math.max(16, sanitizeFinite(def.height, 64)),
      alwaysActive: Boolean(def.alwaysActive ?? false),
      updraftForce: Math.max(50, sanitizeFinite(def.updraftForce, THERMAL_UPDRAFT_FORCE)),
      maxUpSpeed: Math.max(40, sanitizeFinite(def.maxUpSpeed, THERMAL_UPDRAFT_MAX_UP_SPEED)),
      poweredRemainingSec: 0,
    };
    this.thermalVents.set(entry.id, entry);
    return this.toVentSnapshot(entry);
  }

  public registerThermalVents(defs: readonly ThermalUpdraftDefinition[]): void {
    for (let i = 0; i < defs.length; i += 1) {
      this.registerThermalVent(defs[i]);
    }
  }

  public clear(): void {
    this.metalCrates.clear();
    this.waxLocks.clear();
    this.thermalVents.clear();
    this.totalCratePulls = 0;
    this.totalScrapShots = 0;
    for (let i = 0; i < this.tetherBeams.length; i += 1) {
      this.tetherBeams[i].active = false;
    }
    for (let i = 0; i < this.solarFlares.length; i += 1) {
      this.solarFlares[i].active = false;
    }
    for (let i = 0; i < this.scrapProjectiles.length; i += 1) {
      this.scrapProjectiles[i].active = false;
    }
    this.obstacleVersion += 1;
  }

  public getObstacleVersion(): number {
    return this.obstacleVersion;
  }

  public getObstacleColliders(): CollisionRect[] {
    const out: CollisionRect[] = [];
    for (const crate of this.metalCrates.values()) {
      out.push({
        id: crate.id,
        x: crate.x,
        y: crate.y,
        width: crate.width,
        height: crate.height,
      });
    }
    for (const lock of this.waxLocks.values()) {
      if (!lock.melted) {
        out.push({
          id: lock.id,
          x: lock.x,
          y: lock.y,
          width: lock.width,
          height: lock.height,
        });
      }
    }
    return out;
  }

  public executePolarityTether(
    bot: PossessableEnemy,
    enemies: readonly PossessableEnemy[],
    aimDirX = bot.facing,
    aimDirY = 0,
  ): PolarityTetherOutcome {
    if (bot.archetype !== 'MagnetBot' || bot.defeated) {
      return {
        executed: false,
        archetype: bot.archetype,
        x: bot.x,
        y: bot.y,
        pulledCrateIds: [],
        spawnedProjectileId: null,
        projectileDamage: 0,
        beamTargetX: bot.x,
        beamTargetY: bot.y,
      };
    }

    const pulledCrateIds: string[] = [];
    let bestCrate: MetalCrateEntry | null = null;
    let bestCrateDist = MAGNET_TETHER_RANGE;
    for (const crate of this.metalCrates.values()) {
      const cx = crate.x + crate.width * 0.5;
      const cy = crate.y + crate.height * 0.5;
      const dist = Math.hypot(cx - bot.x, cy - bot.y);
      if (dist <= bestCrateDist) {
        bestCrateDist = dist;
        bestCrate = crate;
      }
    }

    let beamTargetX = bot.x + bot.facing * 42;
    let beamTargetY = bot.y;

    if (bestCrate) {
      const crateCx = bestCrate.x + bestCrate.width * 0.5;
      const deltaX = bot.x - crateCx;
      const clearance = bestCrate.width * 0.5 + bot.spec.halfWidth + 4;
      if (Math.abs(deltaX) > clearance) {
        const pullSign = Math.sign(deltaX);
        const maxSafeShift = Math.max(0, Math.abs(deltaX) - clearance);
        const shift = Math.min(MAGNET_CRATE_PULL_STEP_PX, maxSafeShift) * pullSign;
        const nextX = clampValue(bestCrate.x + shift, bestCrate.minX, bestCrate.maxX);
        if (Math.abs(nextX - bestCrate.x) > 0.1) {
          bestCrate.x = nextX;
          this.obstacleVersion += 1;
        }
      }
      bestCrate.pulledCount += 1;
      bestCrate.tetherGlowSec = 0.65;
      this.totalCratePulls += 1;
      pulledCrateIds.push(bestCrate.id);
      beamTargetX = bestCrate.x + bestCrate.width * 0.5;
      beamTargetY = bestCrate.y + bestCrate.height * 0.5;
      this.spawnTetherBeam(bot.x, bot.y, beamTargetX, beamTargetY, bestCrate.id);
    }

    let targetEnemy: PossessableEnemy | null = null;
    let targetEnemyDist = MAGNET_TETHER_RANGE;
    for (let i = 0; i < enemies.length; i += 1) {
      const candidate = enemies[i];
      if (candidate.id === bot.id || candidate.defeated || candidate.possessed) {
        continue;
      }
      const dist = Math.hypot(candidate.x - bot.x, candidate.y - bot.y);
      if (dist <= targetEnemyDist) {
        targetEnemyDist = dist;
        targetEnemy = candidate;
      }
    }

    const shotDir = targetEnemy
      ? normalizeVector2D(targetEnemy.x - bot.x, targetEnemy.y - bot.y)
      : normalizeVector2D(aimDirX, aimDirY);
    const dirX = shotDir.active ? shotDir.x : bot.facing;
    const dirY = shotDir.active ? shotDir.y : 0;

    const scrap = this.spawnScrapProjectile(
      bot.x + dirX * (bot.spec.halfWidth + 5),
      bot.y + dirY * (bot.spec.halfHeight + 5),
      dirX * MAGNET_SCRAP_PROJECTILE_SPEED,
      dirY * MAGNET_SCRAP_PROJECTILE_SPEED,
      bot.id,
    );

    if (!bestCrate) {
      beamTargetX = targetEnemy ? targetEnemy.x : bot.x + dirX * 52;
      beamTargetY = targetEnemy ? targetEnemy.y : bot.y + dirY * 52;
      this.spawnTetherBeam(bot.x, bot.y, beamTargetX, beamTargetY, null);
    }

    this.eventBus?.emit('audio:sfxRequested', {
      sfxId: pulledCrateIds.length > 0 ? 'polarity_pull' : 'polarity_fling',
      volume: 0.72,
    });

    return {
      executed: true,
      archetype: 'MagnetBot',
      x: bot.x,
      y: bot.y,
      pulledCrateIds,
      spawnedProjectileId: scrap ? scrap.id : null,
      projectileDamage: MAGNET_POLARITY_TETHER_DAMAGE,
      beamTargetX,
      beamTargetY,
    };
  }

  public executeSolarVent(
    core: PossessableEnemy,
    enemies: readonly PossessableEnemy[],
  ): SolarVentOutcome {
    if (core.archetype !== 'ThermalCore' || core.defeated) {
      return {
        executed: false,
        archetype: core.archetype,
        x: core.x,
        y: core.y,
        radius: 0,
        meltedWaxLockIds: [],
        poweredVentIds: [],
        scorchedEnemyIds: [],
        heatImmune: false,
      };
    }

    const meltedWaxLockIds: string[] = [];
    for (const lock of this.waxLocks.values()) {
      if (lock.melted) {
        continue;
      }
      if (rectIntersectsCircle(core.x, core.y, THERMAL_SOLAR_VENT_RADIUS, lock)) {
        lock.melted = true;
        meltedWaxLockIds.push(lock.id);
        this.obstacleVersion += 1;
      }
    }

    const poweredVentIds: string[] = [];
    for (const vent of this.thermalVents.values()) {
      if (rectIntersectsCircle(core.x, core.y, THERMAL_SOLAR_VENT_RADIUS, vent)) {
        vent.poweredRemainingSec = THERMAL_UPDRAFT_POWERED_SEC;
        poweredVentIds.push(vent.id);
      }
    }

    const scorchedEnemyIds: string[] = [];
    const burnRadius = THERMAL_SOLAR_VENT_RADIUS * 0.72;
    for (let i = 0; i < enemies.length; i += 1) {
      const target = enemies[i];
      if (target.id === core.id || target.defeated || target.possessed) {
        continue;
      }
      const dist = Math.hypot(target.x - core.x, target.y - core.y);
      if (dist <= burnRadius + target.spec.hitboxRadius) {
        target.applyDamage(THERMAL_SOLAR_VENT_BURN_DAMAGE);
        target.applyStun(THERMAL_SOLAR_VENT_STUN_SEC);
        scorchedEnemyIds.push(target.id);
      }
    }

    this.spawnSolarFlare(core.x, core.y, THERMAL_SOLAR_VENT_RADIUS);
    this.eventBus?.emit('audio:sfxRequested', {
      sfxId: meltedWaxLockIds.length > 0 ? 'wax_melt' : 'solar_vent',
      volume: 0.78,
    });

    return {
      executed: true,
      archetype: 'ThermalCore',
      x: core.x,
      y: core.y,
      radius: THERMAL_SOLAR_VENT_RADIUS,
      meltedWaxLockIds,
      poweredVentIds,
      scorchedEnemyIds,
      heatImmune: isThermalCoreHeatImmune(core),
    };
  }

  public stepWorld(
    dt: number = FIXED_TIMESTEP_SEC,
    hero?: HeroEntity | null,
    activePossessedEnemy?: PossessableEnemy | null,
    enemies: readonly PossessableEnemy[] = [],
    solidColliders: readonly CollisionRect[] = [],
    worldBounds: CameraBounds | null = null,
  ): MagnetThermalStepSummary {
    const safeDt =
      typeof dt === 'number' && Number.isFinite(dt) && dt > 0
        ? Math.min(dt, MAX_FRAME_DELTA_SEC)
        : 0;

    for (const crate of this.metalCrates.values()) {
      if (crate.tetherGlowSec > 0 && safeDt > 0) {
        crate.tetherGlowSec = Math.max(0, crate.tetherGlowSec - safeDt);
      }
    }

    let activeVentCount = 0;
    let updraftApplied = false;
    for (const vent of this.thermalVents.values()) {
      if (!vent.alwaysActive && vent.poweredRemainingSec > 0 && safeDt > 0) {
        vent.poweredRemainingSec = Math.max(0, vent.poweredRemainingSec - safeDt);
      }
      const powered = vent.alwaysActive || vent.poweredRemainingSec > 0;
      if (!powered) {
        continue;
      }
      activeVentCount += 1;
      if (safeDt <= 0) {
        continue;
      }
      if (activePossessedEnemy && !activePossessedEnemy.defeated) {
        if (
          rectsOverlapAabb(
            activePossessedEnemy.x,
            activePossessedEnemy.y,
            activePossessedEnemy.spec.halfWidth,
            activePossessedEnemy.spec.halfHeight,
            vent,
          )
        ) {
          activePossessedEnemy.vy = Math.max(
            -vent.maxUpSpeed,
            activePossessedEnemy.vy - vent.updraftForce * safeDt,
          );
          updraftApplied = true;
        }
      } else if (hero && hero.state !== 'Possessing') {
        if (
          rectsOverlapAabb(
            hero.x,
            hero.y,
            HERO_HITBOX_HALF_WIDTH,
            HERO_HITBOX_HALF_HEIGHT,
            vent,
          )
        ) {
          hero.vy = Math.max(-vent.maxUpSpeed, hero.vy - vent.updraftForce * safeDt);
          hero.setGrounded(false);
          updraftApplied = true;
        }
      }
    }

    const scrapHits: ScrapProjectileHit[] = [];
    for (let i = 0; i < this.scrapProjectiles.length; i += 1) {
      const proj = this.scrapProjectiles[i];
      if (!proj.active) {
        continue;
      }
      proj.ageSec += safeDt;
      if (proj.ageSec >= proj.maxLifeSec) {
        proj.active = false;
        continue;
      }
      proj.x += proj.vx * safeDt;
      proj.y += proj.vy * safeDt;

      if (
        worldBounds &&
        (proj.x < worldBounds.minX ||
          proj.x > worldBounds.maxX ||
          proj.y < worldBounds.minY ||
          proj.y > worldBounds.maxY)
      ) {
        proj.active = false;
        continue;
      }

      let hitWall = false;
      for (let c = 0; c < solidColliders.length; c += 1) {
        const rect = solidColliders[c];
        if (!rect.isOneWay && rectIntersectsCircle(proj.x, proj.y, proj.radius, rect)) {
          hitWall = true;
          break;
        }
      }
      if (!hitWall) {
        for (const lock of this.waxLocks.values()) {
          if (!lock.melted && rectIntersectsCircle(proj.x, proj.y, proj.radius, lock)) {
            hitWall = true;
            break;
          }
        }
      }
      if (hitWall) {
        proj.active = false;
        continue;
      }

      for (let e = 0; e < enemies.length; e += 1) {
        const target = enemies[e];
        if (target.id === proj.sourceEnemyId || target.defeated || target.possessed) {
          continue;
        }
        const dist = Math.hypot(target.x - proj.x, target.y - proj.y);
        if (dist <= proj.radius + target.spec.hitboxRadius) {
          const res = target.applyDamage(proj.damage);
          target.vx += Math.sign(proj.vx || 1) * 120;
          scrapHits.push({
            enemyId: target.id,
            damage: res.damageApplied,
            destroyed: res.destroyed,
          });
          proj.active = false;
          break;
        }
      }
    }

    for (let i = 0; i < this.tetherBeams.length; i += 1) {
      const beam = this.tetherBeams[i];
      if (beam.active && safeDt > 0) {
        beam.ageSec += safeDt;
        if (beam.ageSec >= beam.maxAgeSec) {
          beam.active = false;
        }
      }
    }

    for (let i = 0; i < this.solarFlares.length; i += 1) {
      const flare = this.solarFlares[i];
      if (flare.active && safeDt > 0) {
        flare.ageSec += safeDt;
        if (flare.ageSec >= flare.maxAgeSec) {
          flare.active = false;
        }
      }
    }

    return {
      crateCount: this.metalCrates.size,
      meltedWaxCount: this.getMeltedWaxCount(),
      activeVentCount,
      updraftApplied,
      scrapHits,
    };
  }

  public getMeltedWaxCount(): number {
    let count = 0;
    for (const lock of this.waxLocks.values()) {
      if (lock.melted) {
        count += 1;
      }
    }
    return count;
  }

  public getActiveTetherBeams(): readonly MagnetTetherBeamEffect[] {
    return this.tetherBeams.filter((beam) => beam.active);
  }

  public getActiveSolarFlares(): readonly SolarFlareEffect[] {
    return this.solarFlares.filter((flare) => flare.active);
  }

  public getActiveScrapProjectiles(): ScrapProjectileSnapshot[] {
    const out: ScrapProjectileSnapshot[] = [];
    for (let i = 0; i < this.scrapProjectiles.length; i += 1) {
      const proj = this.scrapProjectiles[i];
      if (proj.active) {
        out.push(this.toProjectileSnapshot(proj));
      }
    }
    return out;
  }

  public getMetalCrateById(id: string): MetalCrateSnapshot | null {
    const entry = this.metalCrates.get(id);
    return entry ? this.toCrateSnapshot(entry) : null;
  }

  public getWaxLockById(id: string): WaxLockSnapshot | null {
    const entry = this.waxLocks.get(id);
    return entry ? this.toWaxSnapshot(entry) : null;
  }

  public getThermalVentById(id: string): ThermalUpdraftSnapshot | null {
    const entry = this.thermalVents.get(id);
    return entry ? this.toVentSnapshot(entry) : null;
  }

  public getSnapshot(): MagnetThermalWorldSnapshot {
    return {
      metalCrates: Array.from(this.metalCrates.values(), (c) =>
        this.toCrateSnapshot(c),
      ),
      waxLocks: Array.from(this.waxLocks.values(), (w) =>
        this.toWaxSnapshot(w),
      ),
      thermalVents: Array.from(this.thermalVents.values(), (v) =>
        this.toVentSnapshot(v),
      ),
      activeScrapProjectiles: this.getActiveScrapProjectiles(),
      meltedWaxCount: this.getMeltedWaxCount(),
      totalCratePulls: this.totalCratePulls,
      totalScrapShots: this.totalScrapShots,
      obstacleVersion: this.obstacleVersion,
    };
  }

  private spawnScrapProjectile(
    x: number,
    y: number,
    vx: number,
    vy: number,
    sourceEnemyId: string,
  ): ScrapProjectileSnapshot | null {
    let slot: ScrapProjectileEntry | null = null;
    for (let i = 0; i < this.scrapProjectiles.length; i += 1) {
      if (!this.scrapProjectiles[i].active) {
        slot = this.scrapProjectiles[i];
        break;
      }
    }
    if (!slot) {
      slot = this.scrapProjectiles[0];
    }
    slot.id = `scrap_proj_${this.nextScrapSeq}`;
    this.nextScrapSeq += 1;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.vx = vx;
    slot.vy = vy;
    slot.damage = MAGNET_POLARITY_TETHER_DAMAGE;
    slot.radius = MAGNET_SCRAP_PROJECTILE_RADIUS;
    slot.sourceEnemyId = sourceEnemyId;
    slot.ageSec = 0;
    slot.maxLifeSec = MAGNET_SCRAP_PROJECTILE_MAX_LIFE_SEC;
    this.totalScrapShots += 1;
    return this.toProjectileSnapshot(slot);
  }

  private spawnTetherBeam(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    targetCrateId: string | null,
  ): void {
    let slot = this.tetherBeams[0];
    for (let i = 0; i < this.tetherBeams.length; i += 1) {
      if (!this.tetherBeams[i].active) {
        slot = this.tetherBeams[i];
        break;
      }
    }
    slot.active = true;
    slot.fromX = fromX;
    slot.fromY = fromY;
    slot.toX = toX;
    slot.toY = toY;
    slot.ageSec = 0;
    slot.maxAgeSec = MAGNET_TETHER_BEAM_DURATION_SEC;
    slot.targetCrateId = targetCrateId;
  }

  private spawnSolarFlare(x: number, y: number, maxRadius: number): void {
    let slot = this.solarFlares[0];
    for (let i = 0; i < this.solarFlares.length; i += 1) {
      if (!this.solarFlares[i].active) {
        slot = this.solarFlares[i];
        break;
      }
    }
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.ageSec = 0;
    slot.maxAgeSec = THERMAL_SOLAR_VENT_DURATION_SEC;
    slot.maxRadius = maxRadius;
  }

  private toCrateSnapshot(entry: MetalCrateEntry): MetalCrateSnapshot {
    return {
      id: entry.id,
      label: entry.label,
      x: entry.x,
      y: entry.y,
      width: entry.width,
      height: entry.height,
      minX: entry.minX,
      maxX: entry.maxX,
      pulledCount: entry.pulledCount,
      tetherGlowSec: entry.tetherGlowSec,
    };
  }

  private toWaxSnapshot(entry: WaxLockEntry): WaxLockSnapshot {
    return {
      id: entry.id,
      label: entry.label,
      x: entry.x,
      y: entry.y,
      width: entry.width,
      height: entry.height,
      melted: entry.melted,
    };
  }

  private toVentSnapshot(entry: ThermalVentEntry): ThermalUpdraftSnapshot {
    return {
      id: entry.id,
      label: entry.label,
      x: entry.x,
      y: entry.y,
      width: entry.width,
      height: entry.height,
      powered: entry.alwaysActive || entry.poweredRemainingSec > 0,
      alwaysActive: entry.alwaysActive,
      poweredRemainingSec: entry.poweredRemainingSec,
    };
  }

  private toProjectileSnapshot(
    entry: ScrapProjectileEntry,
  ): ScrapProjectileSnapshot {
    return {
      id: entry.id,
      active: entry.active,
      x: entry.x,
      y: entry.y,
      vx: entry.vx,
      vy: entry.vy,
      damage: entry.damage,
      radius: entry.radius,
      sourceEnemyId: entry.sourceEnemyId,
    };
  }
}

export function createMagnetThermalWorldSystem(
  options?: MagnetThermalWorldOptions,
): MagnetThermalWorldSystem {
  return new MagnetThermalWorldSystem(options);
}
