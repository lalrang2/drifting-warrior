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

export const RESONANCE_BOT_MAX_HP = 45;
export const RESONANCE_BOT_HOVER_SPEED = 120;
export const RESONANCE_HARMONIC_PULSE_RADIUS = 112;
export const RESONANCE_HARMONIC_PULSE_DURATION_SEC = 0.48;
export const RESONANCE_HIDDEN_WALL_REVEAL_SEC = 12.0;
export const RESONANCE_TUNING_PILLAR_RING_SEC = 2.0;
export const RESONANCE_HARMONIC_STUN_SEC = 0.8;

export const SHIELD_SPHERE_MAX_HP = 75;
export const SHIELD_SPHERE_HOVER_SPEED = 95;
export const SHIELD_REFLECTOR_DOME_DURATION_SEC = 1.4;
export const SHIELD_REFLECTOR_DOME_RADIUS = 20;
export const SHIELD_REFLECTED_DAMAGE_MULT = 1.5;
export const SHIELD_REFLECTED_SPEED_MULT = 1.25;

export const ENERGY_BOLT_DEFAULT_DAMAGE = 14;
export const ENERGY_BOLT_DEFAULT_SPEED = 160;
export const ENERGY_BOLT_DEFAULT_RADIUS = 3.5;
export const ENERGY_BOLT_MAX_LIFETIME_SEC = 3.0;
export const MAX_HARMONIC_PULSES = 6;
export const MAX_REFLECTABLE_BOLTS = 24;

export interface HiddenAcousticWallDefinition {
  readonly id: string;
  readonly label?: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly permanentOnReveal?: boolean;
  readonly revealDurationSec?: number;
}

export interface HiddenAcousticWallSnapshot {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  revealed: boolean;
  permanentOnReveal: boolean;
  revealRemainingSec: number;
}

export interface TuningPillarDefinition {
  readonly id: string;
  readonly label?: string;
  readonly x: number;
  readonly y: number;
  readonly width?: number;
  readonly height?: number;
  readonly pitchIndex: number;
}

export interface TuningPillarSnapshot {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  pitchIndex: number;
  rung: boolean;
  ringCount: number;
  ringRemainingSec: number;
}

export interface TurretEmitterDefinition {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly dirX: number;
  readonly dirY: number;
  readonly fireIntervalSec?: number;
  readonly initialCooldownSec?: number;
  readonly boltSpeed?: number;
  readonly boltDamage?: number;
  readonly maxTravelPx?: number;
  readonly activeRangePx?: number;
}

export interface ReflectableBoltSpawnInput {
  readonly id?: string;
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly damage?: number;
  readonly radius?: number;
  readonly sourceEnemyId?: string | null;
  readonly reflected?: boolean;
  readonly maxLifeSec?: number;
  readonly maxTravelPx?: number;
}

export interface ReflectableEnergyBoltSnapshot {
  id: string;
  active: boolean;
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

export interface HarmonicPulseEffect {
  active: boolean;
  x: number;
  y: number;
  ageSec: number;
  maxAgeSec: number;
  maxRadius: number;
}

export interface HarmonicPulseOutcome {
  executed: boolean;
  archetype: PossessableArchetype;
  x: number;
  y: number;
  radius: number;
  revealedWallIds: string[];
  rungPillarIds: string[];
  stunnedEnemyIds: string[];
}

export interface EnemyBoltHit {
  enemyId: string;
  damage: number;
  destroyed: boolean;
  reflected: boolean;
}

export interface BoltStepSummary {
  spawnedCount: number;
  reflectedCount: number;
  heroDamageApplied: number;
  heroKnockedOut: boolean;
  vesselDamageApplied: number;
  vesselDestroyed: boolean;
  enemyHits: EnemyBoltHit[];
  reflectorDomeActive: boolean;
}

export interface ResonanceReflectorWorldSnapshot {
  hiddenWalls: HiddenAcousticWallSnapshot[];
  tuningPillars: TuningPillarSnapshot[];
  activeBolts: ReflectableEnergyBoltSnapshot[];
  revealedWallCount: number;
  rungPillarCount: number;
  totalReflectedBolts: number;
  obstacleVersion: number;
}

export interface ResonanceReflectorWorldOptions {
  eventBus?: EventBus | null;
  hiddenWalls?: readonly HiddenAcousticWallDefinition[];
  tuningPillars?: readonly TuningPillarDefinition[];
  boltEmitters?: readonly TurretEmitterDefinition[];
}

interface HiddenWallEntry {
  readonly id: string;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly permanentOnReveal: boolean;
  readonly revealDurationSec: number;
  revealed: boolean;
  revealRemainingSec: number;
}

interface TuningPillarEntry {
  readonly id: string;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly pitchIndex: number;
  rung: boolean;
  ringCount: number;
  ringRemainingSec: number;
}

interface BoltEmitterEntry {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly dirX: number;
  readonly dirY: number;
  readonly fireIntervalSec: number;
  readonly boltSpeed: number;
  readonly boltDamage: number;
  readonly maxTravelPx: number;
  readonly activeRangePx: number;
  cooldownSec: number;
}

interface EnergyBoltEntry {
  id: string;
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  radius: number;
  sourceEnemyId: string | null;
  reflected: boolean;
  reflectedCount: number;
  ageSec: number;
  maxLifeSec: number;
  traveledPx: number;
  maxTravelPx: number;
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

function createEmptyPulse(): HarmonicPulseEffect {
  return {
    active: false,
    x: 0,
    y: 0,
    ageSec: 0,
    maxAgeSec: RESONANCE_HARMONIC_PULSE_DURATION_SEC,
    maxRadius: RESONANCE_HARMONIC_PULSE_RADIUS,
  };
}

function createEmptyBolt(index: number): EnergyBoltEntry {
  return {
    id: `bolt_${index}`,
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    damage: ENERGY_BOLT_DEFAULT_DAMAGE,
    radius: ENERGY_BOLT_DEFAULT_RADIUS,
    sourceEnemyId: null,
    reflected: false,
    reflectedCount: 0,
    ageSec: 0,
    maxLifeSec: ENERGY_BOLT_MAX_LIFETIME_SEC,
    traveledPx: 0,
    maxTravelPx: 0,
  };
}

function isBoxSpotClear(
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

  const nearSpawn =
    Math.abs(cx - LOW_CROWN_SPAWN_X) < HERO_HITBOX_HALF_WIDTH + halfW + 28 &&
    Math.abs(cy - LOW_CROWN_SPAWN_Y) < HERO_HITBOX_HALF_HEIGHT + halfH + 18;
  if (nearSpawn) {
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
    if (isBoxSpotClear(x, y, width, height, colliders, ignoreGroundY)) {
      return { x, y };
    }
  }
  return { x: candidates[0][0], y: candidates[0][1] };
}

export function isShieldSphereReflectorActive(
  enemy: PossessableEnemy | null | undefined,
): boolean {
  return Boolean(
    enemy &&
      enemy.archetype === 'ShieldSphere' &&
      !enemy.defeated &&
      enemy.stunRemainingSec <= 0 &&
      enemy.abilityActiveRemainingSec > 0,
  );
}

export function createLowCrownResonanceReflectorObstacles(
  existingColliders: readonly CollisionRect[] = [],
): {
  hiddenWalls: HiddenAcousticWallDefinition[];
  tuningPillars: TuningPillarDefinition[];
  boltEmitters: TurretEmitterDefinition[];
} {
  const wallW = 16;
  const wallH = 48;
  const wallY = LOW_CROWN_FLOOR_TOP_Y - wallH;
  const wallSpot = pickClearBox(
    [
      [272, wallY],
      [226, wallY],
      [708, wallY],
    ],
    wallW,
    wallH,
    existingColliders,
    LOW_CROWN_FLOOR_TOP_Y,
  );

  const pillarW = 14;
  const pillarH = 36;
  const pillarY = LOW_CROWN_FLOOR_TOP_Y - pillarH;
  const pillarOneSpot = pickClearBox(
    [
      [414, pillarY],
      [352, pillarY],
      [520, pillarY],
    ],
    pillarW,
    pillarH,
    existingColliders,
    LOW_CROWN_FLOOR_TOP_Y,
  );
  const pillarTwoSpot = pickClearBox(
    [
      [536, pillarY],
      [602, pillarY],
      [430, pillarY],
    ],
    pillarW,
    pillarH,
    existingColliders,
    LOW_CROWN_FLOOR_TOP_Y,
  );

  const emitterSpot = pickClearBox(
    [
      [736, LOW_CROWN_FLOOR_TOP_Y - 26],
      [764, LOW_CROWN_FLOOR_TOP_Y - 26],
      [698, LOW_CROWN_FLOOR_TOP_Y - 26],
    ],
    14,
    14,
    existingColliders,
    LOW_CROWN_FLOOR_TOP_Y,
  );

  return {
    hiddenWalls: [
      {
        id: 'low_crown_hidden_acoustic_wall',
        label: 'Harmonic Veil Wall',
        x: wallSpot.x,
        y: wallSpot.y,
        width: wallW,
        height: wallH,
        permanentOnReveal: false,
        revealDurationSec: RESONANCE_HIDDEN_WALL_REVEAL_SEC,
      },
    ],
    tuningPillars: [
      {
        id: 'low_crown_tuning_pillar_1',
        label: 'Dorian Tuning Pillar I',
        x: pillarOneSpot.x,
        y: pillarOneSpot.y,
        width: pillarW,
        height: pillarH,
        pitchIndex: 1,
      },
      {
        id: 'low_crown_tuning_pillar_2',
        label: 'Dorian Tuning Pillar II',
        x: pillarTwoSpot.x,
        y: pillarTwoSpot.y,
        width: pillarW,
        height: pillarH,
        pitchIndex: 2,
      },
    ],
    boltEmitters: [
      {
        id: 'low_crown_training_bolt_emitter',
        x: emitterSpot.x,
        y: emitterSpot.y,
        dirX: -1,
        dirY: 0,
        fireIntervalSec: 1.65,
        initialCooldownSec: 0.65,
        boltSpeed: ENERGY_BOLT_DEFAULT_SPEED,
        boltDamage: ENERGY_BOLT_DEFAULT_DAMAGE,
        maxTravelPx: 128,
        activeRangePx: 148,
      },
    ],
  };
}

export function createLowCrownResonanceAndShieldEnemies(
  existingColliders: readonly CollisionRect[] = [],
): PossessableEnemy[] {
  const resonanceSpot = pickClearBox(
    [
      [294, 248],
      [314, 242],
      [392, 250],
    ],
    20,
    20,
    existingColliders,
  );
  const shieldSpot = pickClearBox(
    [
      [650, 266],
      [670, 258],
      [620, 266],
    ],
    22,
    22,
    existingColliders,
  );

  return [
    new PossessableEnemy({
      id: 'low_crown_training_resonance',
      archetype: 'ResonanceBot',
      x: resonanceSpot.x + 10,
      y: resonanceSpot.y + 10,
      facing: 1,
      neutralTraining: true,
    }),
    new PossessableEnemy({
      id: 'low_crown_training_shield',
      archetype: 'ShieldSphere',
      x: shieldSpot.x + 11,
      y: shieldSpot.y + 11,
      facing: -1,
      neutralTraining: true,
    }),
  ];
}

export class ResonanceReflectorWorldSystem {
  private readonly eventBus: EventBus | null;
  private readonly hiddenWalls = new Map<string, HiddenWallEntry>();
  private readonly tuningPillars = new Map<string, TuningPillarEntry>();
  private readonly boltEmitters = new Map<string, BoltEmitterEntry>();
  private readonly pulses: HarmonicPulseEffect[];
  private readonly bolts: EnergyBoltEntry[];
  private nextBoltSeq = 1;
  private totalReflectedBolts = 0;
  private obstacleVersion = 0;

  constructor(options: ResonanceReflectorWorldOptions = {}) {
    this.eventBus =
      options.eventBus === undefined ? engineEventBus : options.eventBus;
    this.pulses = Array.from({ length: MAX_HARMONIC_PULSES }, () =>
      createEmptyPulse(),
    );
    this.bolts = Array.from({ length: MAX_REFLECTABLE_BOLTS }, (_unused, idx) =>
      createEmptyBolt(idx),
    );
    if (options.hiddenWalls) {
      this.registerHiddenWalls(options.hiddenWalls);
    }
    if (options.tuningPillars) {
      this.registerTuningPillars(options.tuningPillars);
    }
    if (options.boltEmitters) {
      this.registerBoltEmitters(options.boltEmitters);
    }
  }

  public registerHiddenWall(
    def: HiddenAcousticWallDefinition,
  ): HiddenAcousticWallSnapshot {
    const entry: HiddenWallEntry = {
      id: def.id,
      label: def.label ?? 'Hidden Acoustic Wall',
      x: sanitizeFinite(def.x, 0),
      y: sanitizeFinite(def.y, 0),
      width: Math.max(4, sanitizeFinite(def.width, 16)),
      height: Math.max(4, sanitizeFinite(def.height, 40)),
      permanentOnReveal: Boolean(def.permanentOnReveal ?? false),
      revealDurationSec: Math.max(
        0.5,
        sanitizeFinite(def.revealDurationSec, RESONANCE_HIDDEN_WALL_REVEAL_SEC),
      ),
      revealed: false,
      revealRemainingSec: 0,
    };
    this.hiddenWalls.set(entry.id, entry);
    this.obstacleVersion += 1;
    return this.toHiddenWallSnapshot(entry);
  }

  public registerHiddenWalls(defs: readonly HiddenAcousticWallDefinition[]): void {
    for (let i = 0; i < defs.length; i += 1) {
      this.registerHiddenWall(defs[i]);
    }
  }

  public registerTuningPillar(
    def: TuningPillarDefinition,
  ): TuningPillarSnapshot {
    const entry: TuningPillarEntry = {
      id: def.id,
      label: def.label ?? `Tuning Pillar ${def.pitchIndex}`,
      x: sanitizeFinite(def.x, 0),
      y: sanitizeFinite(def.y, 0),
      width: Math.max(6, sanitizeFinite(def.width, 14)),
      height: Math.max(12, sanitizeFinite(def.height, 36)),
      pitchIndex: Math.max(1, Math.floor(sanitizeFinite(def.pitchIndex, 1))),
      rung: false,
      ringCount: 0,
      ringRemainingSec: 0,
    };
    this.tuningPillars.set(entry.id, entry);
    return this.toTuningPillarSnapshot(entry);
  }

  public registerTuningPillars(defs: readonly TuningPillarDefinition[]): void {
    for (let i = 0; i < defs.length; i += 1) {
      this.registerTuningPillar(defs[i]);
    }
  }

  public registerBoltEmitter(def: TurretEmitterDefinition): void {
    const dir = normalizeVector2D(def.dirX, def.dirY);
    this.boltEmitters.set(def.id, {
      id: def.id,
      x: sanitizeFinite(def.x, 0),
      y: sanitizeFinite(def.y, 0),
      dirX: dir.active ? dir.x : -1,
      dirY: dir.active ? dir.y : 0,
      fireIntervalSec: Math.max(0.25, sanitizeFinite(def.fireIntervalSec, 1.65)),
      boltSpeed: Math.max(20, sanitizeFinite(def.boltSpeed, ENERGY_BOLT_DEFAULT_SPEED)),
      boltDamage: Math.max(1, sanitizeFinite(def.boltDamage, ENERGY_BOLT_DEFAULT_DAMAGE)),
      maxTravelPx: Math.max(0, sanitizeFinite(def.maxTravelPx, 0)),
      activeRangePx: Math.max(0, sanitizeFinite(def.activeRangePx, 0)),
      cooldownSec: Math.max(0, sanitizeFinite(def.initialCooldownSec, 0.5)),
    });
  }

  public registerBoltEmitters(defs: readonly TurretEmitterDefinition[]): void {
    for (let i = 0; i < defs.length; i += 1) {
      this.registerBoltEmitter(defs[i]);
    }
  }

  public spawnBolt(
    input: ReflectableBoltSpawnInput,
  ): ReflectableEnergyBoltSnapshot | null {
    let slot: EnergyBoltEntry | null = null;
    for (let i = 0; i < this.bolts.length; i += 1) {
      if (!this.bolts[i].active) {
        slot = this.bolts[i];
        break;
      }
    }
    if (!slot) {
      slot = this.bolts[0];
    }
    slot.id = input.id ?? `energy_bolt_${this.nextBoltSeq}`;
    this.nextBoltSeq += 1;
    slot.active = true;
    slot.x = sanitizeFinite(input.x, 0);
    slot.y = sanitizeFinite(input.y, 0);
    slot.vx = sanitizeFinite(input.vx, ENERGY_BOLT_DEFAULT_SPEED);
    slot.vy = sanitizeFinite(input.vy, 0);
    slot.damage = Math.max(1, sanitizeFinite(input.damage, ENERGY_BOLT_DEFAULT_DAMAGE));
    slot.radius = Math.max(1, sanitizeFinite(input.radius, ENERGY_BOLT_DEFAULT_RADIUS));
    slot.sourceEnemyId = input.sourceEnemyId ?? null;
    slot.reflected = Boolean(input.reflected ?? false);
    slot.reflectedCount = slot.reflected ? 1 : 0;
    slot.ageSec = 0;
    slot.maxLifeSec = Math.max(0.2, sanitizeFinite(input.maxLifeSec, ENERGY_BOLT_MAX_LIFETIME_SEC));
    slot.traveledPx = 0;
    slot.maxTravelPx = Math.max(0, sanitizeFinite(input.maxTravelPx, 0));
    return this.toBoltSnapshot(slot);
  }

  public clear(): void {
    this.hiddenWalls.clear();
    this.tuningPillars.clear();
    this.boltEmitters.clear();
    this.totalReflectedBolts = 0;
    for (let i = 0; i < this.pulses.length; i += 1) {
      this.pulses[i].active = false;
    }
    for (let i = 0; i < this.bolts.length; i += 1) {
      this.bolts[i].active = false;
    }
    this.obstacleVersion += 1;
  }

  public getObstacleVersion(): number {
    return this.obstacleVersion;
  }

  public getTotalReflectedBolts(): number {
    return this.totalReflectedBolts;
  }

  public getHiddenWallColliders(): CollisionRect[] {
    const out: CollisionRect[] = [];
    for (const wall of this.hiddenWalls.values()) {
      if (!wall.revealed) {
        out.push({
          id: wall.id,
          x: wall.x,
          y: wall.y,
          width: wall.width,
          height: wall.height,
        });
      }
    }
    return out;
  }

  public executeHarmonicPulse(
    bot: PossessableEnemy,
    enemies: readonly PossessableEnemy[],
  ): HarmonicPulseOutcome {
    if (bot.archetype !== 'ResonanceBot' || bot.defeated) {
      return {
        executed: false,
        archetype: bot.archetype,
        x: bot.x,
        y: bot.y,
        radius: 0,
        revealedWallIds: [],
        rungPillarIds: [],
        stunnedEnemyIds: [],
      };
    }

    const revealedWallIds: string[] = [];
    for (const wall of this.hiddenWalls.values()) {
      const rect: CollisionRect = {
        x: wall.x,
        y: wall.y,
        width: wall.width,
        height: wall.height,
      };
      if (rectIntersectsCircle(bot.x, bot.y, RESONANCE_HARMONIC_PULSE_RADIUS, rect)) {
        const wasRevealed = wall.revealed;
        wall.revealed = true;
        wall.revealRemainingSec = wall.permanentOnReveal ? 0 : wall.revealDurationSec;
        revealedWallIds.push(wall.id);
        if (!wasRevealed) {
          this.obstacleVersion += 1;
        }
      }
    }

    const rungPillarIds: string[] = [];
    for (const pillar of this.tuningPillars.values()) {
      const rect: CollisionRect = {
        x: pillar.x,
        y: pillar.y,
        width: pillar.width,
        height: pillar.height,
      };
      if (rectIntersectsCircle(bot.x, bot.y, RESONANCE_HARMONIC_PULSE_RADIUS, rect)) {
        pillar.rung = true;
        pillar.ringCount += 1;
        pillar.ringRemainingSec = RESONANCE_TUNING_PILLAR_RING_SEC;
        rungPillarIds.push(pillar.id);
      }
    }

    const stunnedEnemyIds: string[] = [];
    const stunRadius = RESONANCE_HARMONIC_PULSE_RADIUS * 0.75;
    for (let i = 0; i < enemies.length; i += 1) {
      const target = enemies[i];
      if (target.id === bot.id || target.defeated || target.possessed) {
        continue;
      }
      const dist = Math.hypot(target.x - bot.x, target.y - bot.y);
      if (dist <= stunRadius + target.spec.hitboxRadius) {
        target.applyStun(RESONANCE_HARMONIC_STUN_SEC);
        stunnedEnemyIds.push(target.id);
      }
    }

    this.spawnPulse(bot.x, bot.y, RESONANCE_HARMONIC_PULSE_RADIUS);
    this.eventBus?.emit('audio:sfxRequested', {
      sfxId: rungPillarIds.length > 0 ? 'harmonic_chime' : 'harmonic_pulse',
      volume: 0.75,
    });

    return {
      executed: true,
      archetype: 'ResonanceBot',
      x: bot.x,
      y: bot.y,
      radius: RESONANCE_HARMONIC_PULSE_RADIUS,
      revealedWallIds,
      rungPillarIds,
      stunnedEnemyIds,
    };
  }

  public stepWorld(
    dt: number = FIXED_TIMESTEP_SEC,
    hero?: HeroEntity | null,
    activePossessedEnemy?: PossessableEnemy | null,
    enemies: readonly PossessableEnemy[] = [],
    solidColliders: readonly CollisionRect[] = [],
    worldBounds: CameraBounds | null = null,
  ): BoltStepSummary {
    const safeDt =
      typeof dt === 'number' && Number.isFinite(dt) && dt > 0
        ? Math.min(dt, MAX_FRAME_DELTA_SEC)
        : 0;

    for (const wall of this.hiddenWalls.values()) {
      if (wall.revealed && !wall.permanentOnReveal && safeDt > 0) {
        wall.revealRemainingSec = Math.max(0, wall.revealRemainingSec - safeDt);
        if (wall.revealRemainingSec <= 0) {
          wall.revealed = false;
          this.obstacleVersion += 1;
        }
      }
    }

    for (const pillar of this.tuningPillars.values()) {
      if (pillar.ringRemainingSec > 0 && safeDt > 0) {
        pillar.ringRemainingSec = Math.max(0, pillar.ringRemainingSec - safeDt);
        if (pillar.ringRemainingSec <= 0) {
          pillar.rung = false;
        }
      }
    }

    for (let i = 0; i < this.pulses.length; i += 1) {
      const pulse = this.pulses[i];
      if (!pulse.active) {
        continue;
      }
      pulse.ageSec += safeDt;
      if (pulse.ageSec >= pulse.maxAgeSec) {
        pulse.active = false;
      }
    }

    let spawnedCount = 0;
    const focusX = activePossessedEnemy ? activePossessedEnemy.x : hero?.x ?? 0;
    const focusY = activePossessedEnemy ? activePossessedEnemy.y : hero?.y ?? 0;
    const hasFocus = Boolean(activePossessedEnemy || hero);

    for (const emitter of this.boltEmitters.values()) {
      if (safeDt > 0 && emitter.cooldownSec > 0) {
        emitter.cooldownSec = Math.max(0, emitter.cooldownSec - safeDt);
      }
      if (emitter.cooldownSec <= 0) {
        const inRange =
          emitter.activeRangePx <= 0 ||
          (hasFocus &&
            Math.hypot(focusX - emitter.x, focusY - emitter.y) <= emitter.activeRangePx);
        if (inRange) {
          this.spawnBolt({
            x: emitter.x + emitter.dirX * 8,
            y: emitter.y + emitter.dirY * 8,
            vx: emitter.dirX * emitter.boltSpeed,
            vy: emitter.dirY * emitter.boltSpeed,
            damage: emitter.boltDamage,
            maxTravelPx: emitter.maxTravelPx,
            sourceEnemyId: emitter.id,
          });
          emitter.cooldownSec = emitter.fireIntervalSec;
          spawnedCount += 1;
        }
      }
    }

    const reflectorActive = isShieldSphereReflectorActive(activePossessedEnemy);
    let reflectedCount = 0;
    let heroDamageApplied = 0;
    let heroKnockedOut = false;
    let vesselDamageApplied = 0;
    let vesselDestroyed = false;
    const enemyHits: EnemyBoltHit[] = [];

    for (let i = 0; i < this.bolts.length; i += 1) {
      const bolt = this.bolts[i];
      if (!bolt.active) {
        continue;
      }
      bolt.ageSec += safeDt;
      const dx = bolt.vx * safeDt;
      const dy = bolt.vy * safeDt;
      bolt.x += dx;
      bolt.y += dy;
      bolt.traveledPx += Math.hypot(dx, dy);

      if (
        bolt.ageSec >= bolt.maxLifeSec ||
        (bolt.maxTravelPx > 0 && !bolt.reflected && bolt.traveledPx >= bolt.maxTravelPx)
      ) {
        bolt.active = false;
        continue;
      }

      if (worldBounds) {
        if (
          bolt.x < worldBounds.minX ||
          bolt.x > worldBounds.maxX ||
          bolt.y < worldBounds.minY ||
          bolt.y > worldBounds.maxY
        ) {
          bolt.active = false;
          continue;
        }
      }

      let hitSolid = false;
      for (let c = 0; c < solidColliders.length; c += 1) {
        const rect = solidColliders[c];
        if (!isValidCollisionRect(rect) || rect.isOneWay) {
          continue;
        }
        if (rectIntersectsCircle(bolt.x, bolt.y, bolt.radius, rect)) {
          hitSolid = true;
          break;
        }
      }
      if (hitSolid) {
        bolt.active = false;
        continue;
      }

      if (reflectorActive && activePossessedEnemy && !bolt.reflected) {
        const domeDist = Math.hypot(
          bolt.x - activePossessedEnemy.x,
          bolt.y - activePossessedEnemy.y,
        );
        if (domeDist <= SHIELD_REFLECTOR_DOME_RADIUS + bolt.radius) {
          this.reflectBoltOffShieldSphere(bolt, activePossessedEnemy, enemies);
          reflectedCount += 1;
          continue;
        }
      }

      if (bolt.reflected) {
        let hitEnemy = false;
        for (let e = 0; e < enemies.length; e += 1) {
          const target = enemies[e];
          if (target.defeated || target.id === activePossessedEnemy?.id) {
            continue;
          }
          const dist = Math.hypot(bolt.x - target.x, bolt.y - target.y);
          if (dist <= target.spec.hitboxRadius + bolt.radius) {
            const res = target.applyDamage(bolt.damage);
            target.applyStun(0.4);
            enemyHits.push({
              enemyId: target.id,
              damage: res.damageApplied,
              destroyed: res.destroyed,
              reflected: true,
            });
            bolt.active = false;
            hitEnemy = true;
            break;
          }
        }
        if (hitEnemy) {
          continue;
        }
      } else if (activePossessedEnemy && !activePossessedEnemy.defeated) {
        const dist = Math.hypot(
          bolt.x - activePossessedEnemy.x,
          bolt.y - activePossessedEnemy.y,
        );
        if (dist <= activePossessedEnemy.spec.hitboxRadius + bolt.radius) {
          const res = activePossessedEnemy.applyDamage(bolt.damage);
          vesselDamageApplied += res.damageApplied;
          if (res.destroyed) {
            vesselDestroyed = true;
          }
          bolt.active = false;
          continue;
        }
      } else if (hero) {
        const hitHero =
          Math.abs(bolt.x - hero.x) <= HERO_HITBOX_HALF_WIDTH + bolt.radius &&
          Math.abs(bolt.y - hero.y) <= HERO_HITBOX_HALF_HEIGHT + bolt.radius;
        if (hitHero) {
          const pushDir = bolt.vx >= 0 ? 1 : -1;
          const dmgRes = hero.applyDamage(bolt.damage, {
            source: 'energy_bolt',
            knockbackVx: pushDir * 120,
            knockbackVy: -60,
          });
          heroDamageApplied += dmgRes.damageApplied;
          if (dmgRes.knockedOut) {
            heroKnockedOut = true;
          }
          if (dmgRes.damageApplied > 0) {
            this.eventBus?.emit('player:damaged', {
              amount: dmgRes.damageApplied,
              currentHp: dmgRes.hpRemaining,
              maxHp: dmgRes.maxHp,
              source: dmgRes.source,
            });
          }
          bolt.active = false;
          continue;
        }
      }
    }

    return {
      spawnedCount,
      reflectedCount,
      heroDamageApplied,
      heroKnockedOut,
      vesselDamageApplied,
      vesselDestroyed,
      enemyHits,
      reflectorDomeActive: reflectorActive,
    };
  }

  public getHiddenWallSnapshots(): HiddenAcousticWallSnapshot[] {
    return Array.from(this.hiddenWalls.values(), (wall) =>
      this.toHiddenWallSnapshot(wall),
    );
  }

  public getTuningPillarSnapshots(): TuningPillarSnapshot[] {
    return Array.from(this.tuningPillars.values(), (pillar) =>
      this.toTuningPillarSnapshot(pillar),
    );
  }

  public getActiveBoltSnapshots(): ReflectableEnergyBoltSnapshot[] {
    const out: ReflectableEnergyBoltSnapshot[] = [];
    for (let i = 0; i < this.bolts.length; i += 1) {
      if (this.bolts[i].active) {
        out.push(this.toBoltSnapshot(this.bolts[i]));
      }
    }
    return out;
  }

  public getHarmonicPulses(): readonly HarmonicPulseEffect[] {
    return this.pulses;
  }

  public getSnapshot(): ResonanceReflectorWorldSnapshot {
    const hiddenWalls = this.getHiddenWallSnapshots();
    const tuningPillars = this.getTuningPillarSnapshots();
    const activeBolts = this.getActiveBoltSnapshots();
    return {
      hiddenWalls,
      tuningPillars,
      activeBolts,
      revealedWallCount: hiddenWalls.filter((w) => w.revealed).length,
      rungPillarCount: tuningPillars.filter((p) => p.rung).length,
      totalReflectedBolts: this.totalReflectedBolts,
      obstacleVersion: this.obstacleVersion,
    };
  }

  private reflectBoltOffShieldSphere(
    bolt: EnergyBoltEntry,
    shieldSphere: PossessableEnemy,
    enemies: readonly PossessableEnemy[],
  ): void {
    const prevSpeed = Math.max(ENERGY_BOLT_DEFAULT_SPEED, Math.hypot(bolt.vx, bolt.vy));
    const reflectedSpeed = prevSpeed * SHIELD_REFLECTED_SPEED_MULT;
    let dir = normalizeVector2D(-bolt.vx, -bolt.vy);

    let targetBot: PossessableEnemy | null = null;
    if (bolt.sourceEnemyId) {
      for (let i = 0; i < enemies.length; i += 1) {
        const candidate = enemies[i];
        if (
          candidate.id === bolt.sourceEnemyId &&
          !candidate.defeated &&
          candidate.id !== shieldSphere.id
        ) {
          targetBot = candidate;
          break;
        }
      }
    }
    if (!targetBot) {
      let nearestDist = 240;
      for (let i = 0; i < enemies.length; i += 1) {
        const candidate = enemies[i];
        if (candidate.defeated || candidate.id === shieldSphere.id) {
          continue;
        }
        const dist = Math.hypot(candidate.x - shieldSphere.x, candidate.y - shieldSphere.y);
        if (dist <= nearestDist) {
          nearestDist = dist;
          targetBot = candidate;
        }
      }
    }

    if (targetBot) {
      const aim = normalizeVector2D(
        targetBot.x - shieldSphere.x,
        targetBot.y - shieldSphere.y,
      );
      if (aim.active) {
        dir = aim;
      }
    } else if (!dir.active) {
      dir = { x: shieldSphere.facing, y: 0, rawX: shieldSphere.facing, rawY: 0, magnitude: 1, active: true };
    }

    bolt.reflected = true;
    bolt.reflectedCount += 1;
    bolt.damage = Math.round(bolt.damage * SHIELD_REFLECTED_DAMAGE_MULT * 10) / 10;
    bolt.vx = dir.x * reflectedSpeed;
    bolt.vy = dir.y * reflectedSpeed;
    bolt.x = shieldSphere.x + dir.x * (SHIELD_REFLECTOR_DOME_RADIUS + bolt.radius + 2);
    bolt.y = shieldSphere.y + dir.y * (SHIELD_REFLECTOR_DOME_RADIUS + bolt.radius + 2);
    bolt.ageSec = 0;
    bolt.traveledPx = 0;
    this.totalReflectedBolts += 1;

    this.eventBus?.emit('combat:parry', {
      reflectedDamage: bolt.damage,
      staminaRestored: 0,
    });
    this.eventBus?.emit('audio:sfxRequested', {
      sfxId: 'parry_clang',
      volume: 0.7,
    });
  }

  private spawnPulse(x: number, y: number, maxRadius: number): void {
    let slot: HarmonicPulseEffect | null = null;
    for (let i = 0; i < this.pulses.length; i += 1) {
      if (!this.pulses[i].active) {
        slot = this.pulses[i];
        break;
      }
    }
    if (!slot) {
      slot = this.pulses[0];
    }
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.ageSec = 0;
    slot.maxAgeSec = RESONANCE_HARMONIC_PULSE_DURATION_SEC;
    slot.maxRadius = maxRadius;
  }

  private toHiddenWallSnapshot(wall: HiddenWallEntry): HiddenAcousticWallSnapshot {
    return {
      id: wall.id,
      label: wall.label,
      x: wall.x,
      y: wall.y,
      width: wall.width,
      height: wall.height,
      revealed: wall.revealed,
      permanentOnReveal: wall.permanentOnReveal,
      revealRemainingSec: wall.revealRemainingSec,
    };
  }

  private toTuningPillarSnapshot(pillar: TuningPillarEntry): TuningPillarSnapshot {
    return {
      id: pillar.id,
      label: pillar.label,
      x: pillar.x,
      y: pillar.y,
      width: pillar.width,
      height: pillar.height,
      pitchIndex: pillar.pitchIndex,
      rung: pillar.rung,
      ringCount: pillar.ringCount,
      ringRemainingSec: pillar.ringRemainingSec,
    };
  }

  private toBoltSnapshot(bolt: EnergyBoltEntry): ReflectableEnergyBoltSnapshot {
    return {
      id: bolt.id,
      active: bolt.active,
      x: bolt.x,
      y: bolt.y,
      vx: bolt.vx,
      vy: bolt.vy,
      damage: bolt.damage,
      radius: bolt.radius,
      reflected: bolt.reflected,
      reflectedCount: bolt.reflectedCount,
      sourceEnemyId: bolt.sourceEnemyId,
    };
  }
}

export function createResonanceReflectorWorldSystem(
  options?: ResonanceReflectorWorldOptions,
): ResonanceReflectorWorldSystem {
  return new ResonanceReflectorWorldSystem(options);
}
