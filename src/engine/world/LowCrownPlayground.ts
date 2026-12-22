import type { EventBus } from '../core/EventBus';
import {
  HERO_HITBOX_WIDTH,
  HERO_STAMINA_UNLOCK_THRESHOLD,
  HeroEntity,
  LOW_CROWN_FLOOR_TOP_Y,
  LOW_CROWN_SOLID_PADS,
  LOW_CROWN_SPAWN_X,
} from '../entities/HeroEntity';
import type { SolidGroundPad } from '../entities/HeroEntity';
import { getSlopeHeights, getSlopeSurfaceY } from '../physics/CollisionSolver';
import type { CollisionRect } from '../physics/CollisionSolver';
import {
  GROUND_WALK_STATE_THRESHOLD,
  PlayerController,
} from '../physics/PlayerController';
import { HERO_PALETTE } from '../render/HeroSpriteRenderer';
import type { ParticlePool } from '../render/ParticlePool';

export const STAMINA_PAD_WIDTH = 28;
export const STAMINA_PAD_HEIGHT = 18;
export const STAMINA_PAD_BONUS_RECHARGE_PER_SEC = 90;
export const STAMINA_PAD_ACTIVE_MOTE_INTERVAL_SEC = 0.07;
export const STAMINA_PAD_AMBIENT_MOTE_INTERVAL_SEC = 0.28;

export interface StaminaPad {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly bonusRechargePerSec: number;
  readonly label: string;
}

export interface DiegeticPlaque {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly icon: 'flight' | 'ramp' | 'shaft';
}

export interface StaminaPadStepResult {
  activePadId: string | null;
  recharging: boolean;
  staminaAdded: number;
  unlockedStamina: boolean;
}

export interface PlaygroundVerificationSummary {
  slopeCount: number;
  platformCount: number;
  wallAndTerraceCount: number;
  staminaPadCount: number;
  verticalShaftWidthPx: number;
  verticalShaftHeightPx: number;
  spawnClearAirOk: boolean;
  allStaticBlocksDisjoint: boolean;
  shaftClearanceOk: boolean;
  slopeAlignmentOk: boolean;
}

export const LOW_CROWN_PLAYGROUND_SLOPES: readonly CollisionRect[] = Object.freeze([
  Object.freeze({
    id: 'lc_west_slope_a',
    x: 208,
    y: 272,
    width: 64,
    height: 32,
    slopeLeftHeight: 32,
    slopeRightHeight: 0,
    isAncientProtected: true,
  }),
  Object.freeze({
    id: 'lc_west_slope_b',
    x: 80,
    y: 240,
    width: 32,
    height: 32,
    slopeLeftHeight: 32,
    slopeRightHeight: 0,
    isAncientProtected: true,
  }),
  Object.freeze({
    id: 'lc_east_slope',
    x: 848,
    y: 272,
    width: 64,
    height: 32,
    slopeLeftHeight: 0,
    slopeRightHeight: 32,
    isAncientProtected: true,
  }),
]);

export const LOW_CROWN_PLAYGROUND_WALLS_AND_TERRACES: readonly SolidGroundPad[] =
  Object.freeze([
    Object.freeze({
      id: 'lc_west_wall',
      x: 0,
      y: 48,
      width: 16,
      height: 256,
      isAncientProtected: true,
      label: 'West Parapet Wall',
    }),
    Object.freeze({
      id: 'lc_west_terrace',
      x: 112,
      y: 272,
      width: 96,
      height: 32,
      isAncientProtected: true,
      label: 'West Stone Terrace',
    }),
    Object.freeze({
      id: 'lc_shaft_west_wall',
      x: 688,
      y: 80,
      width: 16,
      height: 176,
      isAncientProtected: true,
      label: 'Vertical Shaft West Wall',
    }),
    Object.freeze({
      id: 'lc_shaft_east_wall',
      x: 800,
      y: 96,
      width: 16,
      height: 208,
      isAncientProtected: true,
      label: 'Vertical Shaft East Wall',
    }),
    Object.freeze({
      id: 'lc_east_terrace',
      x: 912,
      y: 272,
      width: 32,
      height: 32,
      isAncientProtected: true,
      label: 'East Stone Terrace',
    }),
    Object.freeze({
      id: 'lc_east_wall',
      x: 944,
      y: 48,
      width: 16,
      height: 256,
      isAncientProtected: true,
      label: 'East Parapet Wall',
    }),
  ]);

export const LOW_CROWN_PLAYGROUND_ONE_WAY_PLATFORMS: readonly SolidGroundPad[] =
  Object.freeze([
    Object.freeze({
      id: 'lc_west_upper_deck',
      x: 16,
      y: 240,
      width: 64,
      height: 8,
      isAncientProtected: true,
      isOneWay: true,
      label: 'West Balcony Deck',
    }),
    Object.freeze({
      id: 'lc_west_plat_1',
      x: 96,
      y: 200,
      width: 72,
      height: 8,
      isAncientProtected: true,
      isOneWay: true,
      label: 'West Step Platform 1',
    }),
    Object.freeze({
      id: 'lc_west_plat_2',
      x: 16,
      y: 160,
      width: 72,
      height: 8,
      isAncientProtected: true,
      isOneWay: true,
      label: 'West Wall Ledge',
    }),
    Object.freeze({
      id: 'lc_west_plat_3',
      x: 184,
      y: 160,
      width: 72,
      height: 8,
      isAncientProtected: true,
      isOneWay: true,
      label: 'West Bridge Platform',
    }),
    Object.freeze({
      id: 'lc_west_canopy_plat',
      x: 248,
      y: 120,
      width: 72,
      height: 8,
      isAncientProtected: true,
      isOneWay: true,
      label: 'West Canopy Deck',
    }),
    Object.freeze({
      id: 'lc_shaft_plat_1',
      x: 704,
      y: 262,
      width: 44,
      height: 8,
      isAncientProtected: true,
      isOneWay: true,
      label: 'Shaft Step 1',
    }),
    Object.freeze({
      id: 'lc_shaft_plat_2',
      x: 756,
      y: 220,
      width: 44,
      height: 8,
      isAncientProtected: true,
      isOneWay: true,
      label: 'Shaft Step 2',
    }),
    Object.freeze({
      id: 'lc_shaft_plat_3',
      x: 704,
      y: 178,
      width: 44,
      height: 8,
      isAncientProtected: true,
      isOneWay: true,
      label: 'Shaft Step 3',
    }),
    Object.freeze({
      id: 'lc_shaft_plat_4',
      x: 756,
      y: 136,
      width: 44,
      height: 8,
      isAncientProtected: true,
      isOneWay: true,
      label: 'Shaft Step 4',
    }),
    Object.freeze({
      id: 'lc_shaft_plat_5',
      x: 704,
      y: 96,
      width: 40,
      height: 8,
      isAncientProtected: true,
      isOneWay: true,
      label: 'Shaft Step 5',
    }),
    Object.freeze({
      id: 'lc_east_high_deck',
      x: 816,
      y: 96,
      width: 96,
      height: 8,
      isAncientProtected: true,
      isOneWay: true,
      label: 'East High Observation Deck',
    }),
    Object.freeze({
      id: 'lc_east_drop_1',
      x: 864,
      y: 168,
      width: 56,
      height: 8,
      isAncientProtected: true,
      isOneWay: true,
      label: 'East Drop Step 1',
    }),
    Object.freeze({
      id: 'lc_east_drop_2',
      x: 824,
      y: 228,
      width: 56,
      height: 8,
      isAncientProtected: true,
      isOneWay: true,
      label: 'East Drop Step 2',
    }),
  ]);

export const LOW_CROWN_PLAYGROUND_SOLID_PADS: readonly SolidGroundPad[] =
  Object.freeze([
    ...LOW_CROWN_SOLID_PADS,
    ...LOW_CROWN_PLAYGROUND_WALLS_AND_TERRACES,
    ...LOW_CROWN_PLAYGROUND_ONE_WAY_PLATFORMS,
  ]);

export const LOW_CROWN_PLAYGROUND_ALL_COLLIDERS: readonly CollisionRect[] =
  Object.freeze([
    ...LOW_CROWN_PLAYGROUND_SOLID_PADS,
    ...LOW_CROWN_PLAYGROUND_SLOPES,
  ]);

export const LOW_CROWN_STAMINA_PADS: readonly StaminaPad[] = Object.freeze([
  Object.freeze({
    id: 'pad_courtyard_east',
    x: 596,
    y: LOW_CROWN_FLOOR_TOP_Y,
    width: STAMINA_PAD_WIDTH,
    height: STAMINA_PAD_HEIGHT,
    bonusRechargePerSec: STAMINA_PAD_BONUS_RECHARGE_PER_SEC,
    label: 'Courtyard Stamina Pad',
  }),
  Object.freeze({
    id: 'pad_west_canopy',
    x: 270,
    y: 120,
    width: STAMINA_PAD_WIDTH,
    height: STAMINA_PAD_HEIGHT,
    bonusRechargePerSec: STAMINA_PAD_BONUS_RECHARGE_PER_SEC,
    label: 'West Canopy Stamina Pad',
  }),
  Object.freeze({
    id: 'pad_shaft_summit',
    x: 850,
    y: 96,
    width: STAMINA_PAD_WIDTH,
    height: STAMINA_PAD_HEIGHT,
    bonusRechargePerSec: STAMINA_PAD_BONUS_RECHARGE_PER_SEC,
    label: 'Shaft Summit Stamina Pad',
  }),
]);

export const LOW_CROWN_DIEGETIC_PLAQUES: readonly DiegeticPlaque[] = Object.freeze([
  Object.freeze({
    id: 'plaque_flight',
    x: 422,
    y: LOW_CROWN_FLOOR_TOP_Y,
    icon: 'flight',
  }),
  Object.freeze({
    id: 'plaque_ramp',
    x: 282,
    y: LOW_CROWN_FLOOR_TOP_Y,
    icon: 'ramp',
  }),
  Object.freeze({
    id: 'plaque_shaft',
    x: 664,
    y: LOW_CROWN_FLOOR_TOP_Y,
    icon: 'shaft',
  }),
]);

function rectsOverlapStrict(a: CollisionRect, b: CollisionRect): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

export function isHeroOnStaminaPad(hero: HeroEntity, pad: StaminaPad): boolean {
  const bounds = hero.getHitboxBounds();
  return (
    bounds.right > pad.x &&
    bounds.left < pad.x + pad.width &&
    bounds.bottom >= pad.y - pad.height &&
    bounds.top <= pad.y + 4
  );
}

export function applyLowCrownPlayground(
  hero: HeroEntity,
  controller: PlayerController,
): void {
  hero.setSolidPads(LOW_CROWN_PLAYGROUND_SOLID_PADS);
  controller.setExtraColliders(LOW_CROWN_PLAYGROUND_SLOPES);
}

export function verifyLowCrownPlaygroundIntegrity(): PlaygroundVerificationSummary {
  const spawnSafeZone: CollisionRect = {
    x: LOW_CROWN_SPAWN_X - 120,
    y: 124,
    width: 240,
    height: LOW_CROWN_FLOOR_TOP_Y - 124,
  };

  let spawnClearAirOk = true;
  for (let i = 0; i < LOW_CROWN_PLAYGROUND_ALL_COLLIDERS.length; i += 1) {
    const rect = LOW_CROWN_PLAYGROUND_ALL_COLLIDERS[i];
    if (rect.y >= LOW_CROWN_FLOOR_TOP_Y) {
      continue;
    }
    if (rectsOverlapStrict(spawnSafeZone, rect)) {
      spawnClearAirOk = false;
      break;
    }
  }

  const solidStructures: readonly CollisionRect[] = [
    ...LOW_CROWN_PLAYGROUND_SLOPES,
    ...LOW_CROWN_PLAYGROUND_WALLS_AND_TERRACES,
  ];
  let allStaticBlocksDisjoint = true;
  for (let i = 0; i < solidStructures.length; i += 1) {
    for (let j = i + 1; j < solidStructures.length; j += 1) {
      if (rectsOverlapStrict(solidStructures[i], solidStructures[j])) {
        allStaticBlocksDisjoint = false;
        break;
      }
    }
    if (!allStaticBlocksDisjoint) {
      break;
    }
  }

  const westWall = LOW_CROWN_PLAYGROUND_WALLS_AND_TERRACES.find(
    (r) => r.id === 'lc_shaft_west_wall',
  );
  const eastWall = LOW_CROWN_PLAYGROUND_WALLS_AND_TERRACES.find(
    (r) => r.id === 'lc_shaft_east_wall',
  );
  const verticalShaftWidthPx =
    westWall && eastWall ? eastWall.x - (westWall.x + westWall.width) : 0;
  const verticalShaftHeightPx = westWall
    ? LOW_CROWN_FLOOR_TOP_Y - westWall.y
    : 0;
  const doorwayHeightPx = westWall
    ? LOW_CROWN_FLOOR_TOP_Y - (westWall.y + westWall.height)
    : 0;
  const minShaftLaneWidthPx = verticalShaftWidthPx - 44;
  const shaftClearanceOk =
    verticalShaftWidthPx >= HERO_HITBOX_WIDTH * 4 &&
    minShaftLaneWidthPx >= HERO_HITBOX_WIDTH * 3 &&
    doorwayHeightPx >= 36;

  let slopeAlignmentOk = LOW_CROWN_PLAYGROUND_SLOPES.length >= 2;
  for (let i = 0; i < LOW_CROWN_PLAYGROUND_SLOPES.length; i += 1) {
    const slope = LOW_CROWN_PLAYGROUND_SLOPES[i];
    const { left, right } = getSlopeHeights(slope);
    const startY = getSlopeSurfaceY(slope, slope.x);
    const endY = getSlopeSurfaceY(slope, slope.x + slope.width);
    const lowEndY = Math.max(startY, endY);
    const highEndY = Math.min(startY, endY);
    if (
      Math.abs(lowEndY - (slope.y + slope.height - Math.min(left, right))) > 0.001 ||
      Math.abs(highEndY - slope.y) > 0.001
    ) {
      slopeAlignmentOk = false;
      break;
    }
  }

  return {
    slopeCount: LOW_CROWN_PLAYGROUND_SLOPES.length,
    platformCount: LOW_CROWN_PLAYGROUND_ONE_WAY_PLATFORMS.length,
    wallAndTerraceCount: LOW_CROWN_PLAYGROUND_WALLS_AND_TERRACES.length,
    staminaPadCount: LOW_CROWN_STAMINA_PADS.length,
    verticalShaftWidthPx,
    verticalShaftHeightPx,
    spawnClearAirOk,
    allStaticBlocksDisjoint,
    shaftClearanceOk,
    slopeAlignmentOk,
  };
}

export class LowCrownPlayground {
  private readonly staminaPads: readonly StaminaPad[];
  private readonly eventBus: EventBus | null;
  private activePadId: string | null = null;
  private activeMoteTimerSec = 0;
  private ambientMoteTimerSec = 0;
  private motePhase = 0;

  constructor(eventBus: EventBus | null = null) {
    this.staminaPads = LOW_CROWN_STAMINA_PADS;
    this.eventBus = eventBus;
  }

  public applyTo(hero: HeroEntity, controller: PlayerController): void {
    applyLowCrownPlayground(hero, controller);
  }

  public getActivePadId(): string | null {
    return this.activePadId;
  }

  public getStaminaPads(): readonly StaminaPad[] {
    return this.staminaPads;
  }

  public getSlopes(): readonly CollisionRect[] {
    return LOW_CROWN_PLAYGROUND_SLOPES;
  }

  public getPlatforms(): readonly SolidGroundPad[] {
    return LOW_CROWN_PLAYGROUND_ONE_WAY_PLATFORMS;
  }

  public getWallsAndTerraces(): readonly SolidGroundPad[] {
    return LOW_CROWN_PLAYGROUND_WALLS_AND_TERRACES;
  }

  public getPlaques(): readonly DiegeticPlaque[] {
    return LOW_CROWN_DIEGETIC_PLAQUES;
  }

  public findOverlappingStaminaPad(hero: HeroEntity): StaminaPad | null {
    for (let i = 0; i < this.staminaPads.length; i += 1) {
      const pad = this.staminaPads[i];
      if (isHeroOnStaminaPad(hero, pad)) {
        return pad;
      }
    }
    return null;
  }

  public step(
    hero: HeroEntity,
    dt: number,
    particlePool?: ParticlePool | null,
  ): StaminaPadStepResult {
    const safeDt = typeof dt === 'number' && Number.isFinite(dt) && dt > 0 ? dt : 0;
    const activePad = this.findOverlappingStaminaPad(hero);
    this.activePadId = activePad ? activePad.id : null;

    let recharging = false;
    let staminaAdded = 0;
    let unlockedStamina = false;

    if (activePad && safeDt > 0) {
      const needsCharge = hero.stamina < hero.maxStamina || hero.isStaminaLocked;
      if (needsCharge) {
        const prevStamina = hero.stamina;
        const prevLocked = hero.isStaminaLocked;
        const prevState = hero.state;
        const target = Math.min(
          hero.maxStamina,
          prevStamina + activePad.bonusRechargePerSec * safeDt,
        );
        const next = hero.setStamina(
          target,
          target >= HERO_STAMINA_UNLOCK_THRESHOLD,
        );
        staminaAdded = Math.max(0, next - prevStamina);
        recharging = staminaAdded > 0 || hero.stamina < hero.maxStamina;

        if (prevLocked && !hero.isStaminaLocked) {
          unlockedStamina = true;
          if (hero.state === 'StaminaFall') {
            const recoveredState = hero.grounded
              ? Math.abs(hero.vx) > GROUND_WALK_STATE_THRESHOLD
                ? 'GroundWalk'
                : 'GroundIdle'
              : 'AirborneDrift';
            hero.setMovementState(recoveredState);
            this.eventBus?.emit('player:stateChanged', {
              state: recoveredState,
              previousState: prevState,
            });
          }
          this.eventBus?.emit('audio:sfxRequested', {
            sfxId: 'thruster_unlock',
            volume: 0.65,
          });
        }

        if (particlePool) {
          this.activeMoteTimerSec += safeDt;
          while (this.activeMoteTimerSec >= STAMINA_PAD_ACTIVE_MOTE_INTERVAL_SEC) {
            this.activeMoteTimerSec -= STAMINA_PAD_ACTIVE_MOTE_INTERVAL_SEC;
            this.emitPadMote(activePad, particlePool, true);
          }
        }
      } else {
        this.activeMoteTimerSec = 0;
      }
    } else {
      this.activeMoteTimerSec = 0;
    }

    if (particlePool && safeDt > 0) {
      this.ambientMoteTimerSec += safeDt;
      if (this.ambientMoteTimerSec >= STAMINA_PAD_AMBIENT_MOTE_INTERVAL_SEC) {
        this.ambientMoteTimerSec -= STAMINA_PAD_AMBIENT_MOTE_INTERVAL_SEC;
        const padIndex = this.motePhase % this.staminaPads.length;
        this.emitPadMote(this.staminaPads[padIndex], particlePool, false);
      }
    }

    return {
      activePadId: this.activePadId,
      recharging,
      staminaAdded,
      unlockedStamina,
    };
  }

  public verifyIntegrity(): PlaygroundVerificationSummary {
    return verifyLowCrownPlaygroundIntegrity();
  }

  private emitPadMote(
    pad: StaminaPad,
    particlePool: ParticlePool,
    boosted: boolean,
  ): void {
    this.motePhase = (this.motePhase + 1) % 1024;
    const offsetRatio = ((this.motePhase * 37) % 100) / 100;
    const x = pad.x + 5 + offsetRatio * (pad.width - 10);
    particlePool.spawn({
      kind: 'ambient',
      shape: boosted ? 'streak' : 'square',
      x,
      y: pad.y - 3,
      vx: (offsetRatio - 0.5) * (boosted ? 14 : 6),
      vy: boosted ? -42 : -20,
      drag: 1.8,
      maxLifeSec: boosted ? 0.34 : 0.48,
      sizeStart: boosted ? 2 : 1,
      sizeEnd: 1,
      colorStart: boosted ? HERO_PALETTE.flameCore : HERO_PALETTE.hatBandLight,
      colorMid: boosted ? HERO_PALETTE.flameGold : HERO_PALETTE.bodyMid,
      colorEnd: HERO_PALETTE.hatBandShadow,
      alphaStart: boosted ? 0.95 : 0.72,
      alphaEnd: 0,
    });
  }
}

export function createLowCrownPlayground(
  eventBus: EventBus | null = null,
): LowCrownPlayground {
  return new LowCrownPlayground(eventBus);
}
