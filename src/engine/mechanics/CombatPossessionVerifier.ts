import type { AiAwarenessStage, PossessableArchetype } from '../../data/schemas';
import { createBoundsFromSize } from '../core/Camera';
import { FIXED_TIMESTEP_SEC } from '../core/GameLoop';
import {
  HERO_POST_POSSESSION_IFRAMES_SEC,
  LOW_CROWN_FLOOR_TOP_Y,
  createDefaultLowCrownHero,
} from '../entities/HeroEntity';
import {
  POSSESSABLE_ARCHETYPES,
  POSSESSABLE_ARCHETYPE_SPECS,
  POSSESSION_IMMUNITY_SEC,
  createPossessableEnemy,
} from '../entities/PossessableEnemy';
import type { CollisionRect } from '../physics/CollisionSolver';
import { LOW_CROWN_PLAYGROUND_ALL_COLLIDERS } from '../world/LowCrownPlayground';
import { HAT_SAFETY_TIMEOUT_SEC, createHatPossession } from './HatPossession';
import {
  MAGNET_BOT_HOVER_SPEED,
  MAGNET_BOT_MAX_HP,
  MAGNET_POLARITY_TETHER_DAMAGE,
  MagnetThermalWorldSystem,
  THERMAL_CORE_FLOAT_SPEED,
  THERMAL_CORE_MAX_HP,
  createLowCrownMagnetAndThermalEnemies,
  createLowCrownMagnetThermalObstacles,
  isThermalCoreHeatImmune,
} from './MagnetThermalAbilities';
import {
  CRUSHER_ROLL_SPEED,
  CRUSHER_SEISMIC_SLAM_DAMAGE,
  LASER_GATE_CONTACT_DAMAGE,
  SCOUT_FLIGHT_SPEED,
  SCOUT_PHASE_CLOAK_DURATION_SEC,
} from './PossessionAbilities';
import {
  POSSESSION_DESTROYED_SHOCK_DAMAGE,
  POSSESSION_DESTROYED_STAMINA_FRACTION,
  createPossessionFramework,
} from './PossessionFramework';

export const PLAYER_ACT_DPS_SCALE = 1.28;
export const AI_STAGE_HP_SCALE = 1.12;
export const HERO_BASE_STRIKE_DMG = 18;
export const HERO_MAX_ART_STRIKE_DMG = 48;

export interface ArchetypeVerificationDetail {
  readonly archetype: PossessableArchetype;
  readonly abilityName: string;
  readonly maxHp: number;
  readonly moveSpeed: number;
  readonly movedUnderControl: boolean;
  readonly abilityTriggered: boolean;
  readonly mechanicVerified: boolean;
}

export interface CombatAndPossessionVerificationOptions {
  readonly initialAiAwarenessStage?: AiAwarenessStage;
}

export interface CombatAndPossessionVerificationResult {
  readonly possessableArchetypes: readonly string[];
  readonly distinctAbilitiesCount: number;
  readonly possessionReleaseSafe: boolean;
  readonly initialAiAwarenessStage: number;
  readonly playerScalingOutpacesAi: boolean;
  readonly passed: boolean;
  readonly allSixArchetypesTested: boolean;
  readonly hatSafetyRecallPassed: boolean;
  readonly shieldFrontGuardPassed: boolean;
  readonly crusherSeismicSlamPassed: boolean;
  readonly scoutPhaseCloakPassed: boolean;
  readonly resonanceHarmonicPulsePassed: boolean;
  readonly shieldReflectorDomePassed: boolean;
  readonly magnetPolarityTetherPassed: boolean;
  readonly thermalSolarVentPassed: boolean;
  readonly abilityNames: readonly string[];
  readonly scalingRatioByStage: readonly number[];
  readonly archetypeDetails: Readonly<Record<PossessableArchetype, ArchetypeVerificationDetail>>;
  readonly failures: readonly string[];
}

const VERIFY_DT = FIXED_TIMESTEP_SEC;
const VERIFY_BOUNDS = createBoundsFromSize(960, 360);
const FLAT_FLOOR_COLLIDER: CollisionRect = Object.freeze({
  id: 'verify_flat_floor',
  x: 0,
  y: LOW_CROWN_FLOOR_TOP_Y,
  width: 960,
  height: 56,
  isAncientProtected: true,
});

function verifyHatSafetyAndDeflection(failures: string[]): boolean {
  const hero = createDefaultLowCrownHero();
  const hat = createHatPossession({
    hero,
    worldBounds: VERIFY_BOUNDS,
    eventBus: null,
    extraColliders: [
      {
        id: 'verify_deflect_wall',
        x: 520,
        y: 200,
        width: 24,
        height: 120,
      },
    ],
  });

  const launch = hat.step({ throwPressed: true, aimDirX: 1, aimDirY: 0 }, VERIFY_DT);
  if (!launch.didThrow || hat.getState() !== 'InFlight') {
    failures.push('hat: failed to launch into InFlight state');
    return false;
  }

  let sawDeflect = false;
  let sawReturning = false;
  for (let i = 0; i < 90; i += 1) {
    const step = hat.step({}, VERIFY_DT);
    if (step.didDeflect) {
      sawDeflect = true;
    }
    if (hat.getState() === 'Returning') {
      sawReturning = true;
    }
    if (hat.getState() === 'Ready') {
      break;
    }
  }

  if (!sawDeflect || !sawReturning || hat.getState() !== 'Ready' || !hero.hasHat) {
    failures.push('hat: wall deflection and boomerang return failed to recover cleanly');
    return false;
  }

  const heroFar = createDefaultLowCrownHero();
  const hatTimeout = createHatPossession({
    hero: heroFar,
    worldBounds: createBoundsFromSize(2400, 360),
    eventBus: null,
  });
  hatTimeout.step({ throwPressed: true, aimDirX: 1, aimDirY: 0 }, VERIFY_DT);
  const maxSteps = Math.ceil(HAT_SAFETY_TIMEOUT_SEC / VERIFY_DT) + 4;
  let sawReadyAfterTimeout = false;
  for (let i = 0; i < maxSteps; i += 1) {
    if (i > 10 && i < maxSteps - 2) {
      heroFar.setPosition(Math.max(24, heroFar.x - 4), heroFar.y);
    }
    hatTimeout.step({}, VERIFY_DT);
    if (hatTimeout.getState() === 'Ready' && i >= 26) {
      sawReadyAfterTimeout = true;
      break;
    }
  }

  if (!sawReadyAfterTimeout || hatTimeout.getState() !== 'Ready' || !heroFar.hasHat) {
    failures.push('hat: safety timeout recall did not return hat to Ready state');
    return false;
  }

  return true;
}

function verifyPossessionReleaseAndEject(failures: string[]): boolean {
  const hero = createDefaultLowCrownHero();
  hero.setStamina(25, true);
  const scout = createPossessableEnemy({
    id: 'verify_release_scout',
    archetype: 'ScoutDrone',
    x: 540,
    y: 255,
    facing: -1,
  });
  const hat = createHatPossession({
    hero,
    worldBounds: VERIFY_BOUNDS,
    eventBus: null,
  });
  const fw = createPossessionFramework({
    hero,
    hat,
    worldBounds: VERIFY_BOUNDS,
    eventBus: null,
    enemies: [scout],
  });
  hat.setTargetEvaluator(fw.createHatTargetEvaluator());

  hat.step({ throwPressed: true, aimDirX: 1, aimDirY: 0 }, VERIFY_DT);
  for (let i = 0; i < 30; i += 1) {
    hat.step({}, VERIFY_DT);
    const snap = hat.getSnapshot();
    if (snap.state === 'Possessing' && snap.targetId && !fw.isPossessing()) {
      fw.beginPossession(snap.targetId);
      break;
    }
  }

  if (!fw.isPossessing() || hero.state !== 'Possessing') {
    failures.push('possession: hat contact failed to enter Possessing state');
    return false;
  }

  const mergeDmg = hero.applyDamage(25, { source: 'verify_hazard' });
  if (mergeDmg.damageApplied !== 0 || !mergeDmg.blockedByPossession) {
    failures.push('possession: hero was not protected during vessel merge');
    return false;
  }

  const startX = scout.x;
  for (let i = 0; i < 6; i += 1) {
    fw.step({ moveX: 1, moveY: 0 }, VERIFY_DT);
  }
  if (scout.x <= startX) {
    failures.push('possession: possessed vessel failed to move');
    return false;
  }

  const releaseStep = fw.step({ releasePressed: true }, VERIFY_DT);
  if (
    !releaseStep.ended ||
    releaseStep.endReason !== 'manual' ||
    fw.isPossessing() ||
    hero.state === 'Possessing' ||
    hero.stamina !== hero.maxStamina ||
    !hero.isInvulnerable() ||
    hero.getInvulnerabilityRemainingSec() < HERO_POST_POSSESSION_IFRAMES_SEC - 0.05 ||
    hero.vy >= 0 ||
    !Number.isFinite(hero.x) ||
    !Number.isFinite(hero.y) ||
    scout.possessionImmunitySec < POSSESSION_IMMUNITY_SEC - 0.05
  ) {
    failures.push('possession: manual release violated stamina, iframe, or eject invariants');
    return false;
  }

  if (fw.beginPossession(scout)) {
    failures.push('possession: anti-chain-stun 1.5s immunity failed to block re-possession');
    return false;
  }

  for (let i = 0; i < 30; i += 1) {
    hat.step({}, VERIFY_DT);
    if (hat.getState() === 'Ready') {
      break;
    }
  }
  if (hat.getState() !== 'Ready' || !hero.hasHat) {
    failures.push('possession: hat failed to return to Ready after manual release');
    return false;
  }

  const fragile = createPossessableEnemy({
    id: 'verify_fragile_scout',
    archetype: 'ScoutDrone',
    x: 480,
    y: 240,
  });
  fw.registerEnemy(fragile);
  if (!fw.beginPossession(fragile)) {
    failures.push('possession: failed to begin possession on fragile vessel');
    return false;
  }
  const hpBeforeShock = hero.hp;
  const destroyRes = fw.applyDamageToPossessedVessel(999);
  if (
    !destroyRes?.destroyed ||
    fw.isPossessing() ||
    hero.hp !== hpBeforeShock - POSSESSION_DESTROYED_SHOCK_DAMAGE ||
    hero.stamina !== hero.maxStamina * POSSESSION_DESTROYED_STAMINA_FRACTION ||
    !hero.isInvulnerable() ||
    hero.state === 'Possessing'
  ) {
    failures.push('possession: destroyed-vessel eject violated shock damage or stamina rule');
    return false;
  }

  const timedHero = createDefaultLowCrownHero();
  const timedEnemy = createPossessableEnemy({
    id: 'verify_timed_resonance',
    archetype: 'ResonanceBot',
    x: 480,
    y: 240,
  });
  const fwTimed = createPossessionFramework({
    hero: timedHero,
    worldBounds: VERIFY_BOUNDS,
    eventBus: null,
    enemies: [timedEnemy],
    durationSec: 0.25,
  });
  if (!fwTimed.beginPossession(timedEnemy)) {
    failures.push('possession: timed test failed to enter possession');
    return false;
  }
  let sawExpired = false;
  for (let i = 0; i < 24; i += 1) {
    const step = fwTimed.step({}, VERIFY_DT);
    if (step.ended && step.endReason === 'expired') {
      sawExpired = true;
      break;
    }
  }
  if (!sawExpired || fwTimed.isPossessing() || timedEnemy.possessionImmunitySec <= 0) {
    failures.push('possession: natural duration expiry did not exit safely');
    return false;
  }

  return true;
}

function verifyCrusherOrb(failures: string[]): ArchetypeVerificationDetail {
  const hero = createDefaultLowCrownHero();
  const crusher = createPossessableEnemy({
    id: 'verify_crusher',
    archetype: 'CrusherOrb',
    x: 300,
    y: LOW_CROWN_FLOOR_TOP_Y - 10,
    facing: 1,
  });
  const shieldTarget = createPossessableEnemy({
    id: 'verify_crusher_target_shield',
    archetype: 'ShieldSphere',
    x: 356,
    y: LOW_CROWN_FLOOR_TOP_Y - 10,
    facing: -1,
  });
  const fw = createPossessionFramework({
    hero,
    worldBounds: VERIFY_BOUNDS,
    eventBus: null,
    enemies: [crusher, shieldTarget],
    extraColliders: [FLAT_FLOOR_COLLIDER],
    crackedStones: [
      {
        id: 'verify_cracked_stone',
        x: 336,
        y: LOW_CROWN_FLOOR_TOP_Y - 40,
        width: 16,
        height: 40,
      },
    ],
  });

  fw.beginPossession(crusher);
  const startX = crusher.x;
  for (let i = 0; i < 10; i += 1) {
    fw.step({ moveX: 1, moveY: 0 }, VERIFY_DT);
  }
  const movedUnderControl = crusher.x > startX && crusher.vx > 0;
  const slamStep = fw.step({ abilityPressed: true }, VERIFY_DT);
  const slam = slamStep.lastSeismicSlam ?? fw.getLastSeismicSlam();
  const abilityWorld = fw.getAbilityWorld();
  const mechanicVerified = Boolean(
    crusher.maxHp === 60 &&
      crusher.spec.moveSpeed === CRUSHER_ROLL_SPEED &&
      slamStep.abilityTriggered &&
      slam?.executed &&
      slam.damage === CRUSHER_SEISMIC_SLAM_DAMAGE &&
      slam.smashedStoneIds.includes('verify_cracked_stone') &&
      slam.damagedEnemyIds.includes(shieldTarget.id) &&
      slam.brokenShieldEnemyIds.includes(shieldTarget.id) &&
      shieldTarget.hp === shieldTarget.maxHp - CRUSHER_SEISMIC_SLAM_DAMAGE &&
      shieldTarget.shieldRecoveryRemainingSec > 0 &&
      abilityWorld?.getCrackedStoneColliders().length === 0,
  );

  if (!movedUnderControl || !mechanicVerified) {
    failures.push('CrusherOrb: Seismic Slam or cracked stone smash verification failed');
  }

  fw.releasePossession('manual');
  return {
    archetype: 'CrusherOrb',
    abilityName: crusher.spec.abilityName,
    maxHp: crusher.maxHp,
    moveSpeed: crusher.spec.moveSpeed,
    movedUnderControl,
    abilityTriggered: slamStep.abilityTriggered,
    mechanicVerified,
  };
}

function verifyScoutDrone(failures: string[]): ArchetypeVerificationDetail {
  const hero = createDefaultLowCrownHero();
  const scout = createPossessableEnemy({
    id: 'verify_scout',
    archetype: 'ScoutDrone',
    x: 250,
    y: 240,
    facing: 1,
  });
  const fw = createPossessionFramework({
    hero,
    worldBounds: VERIFY_BOUNDS,
    eventBus: null,
    enemies: [scout],
    laserGates: [
      {
        id: 'verify_laser_gate',
        x: 300,
        y: 200,
        width: 10,
        height: 80,
        alwaysOn: true,
      },
    ],
  });

  fw.beginPossession(scout);
  const cloakStep = fw.step({ abilityPressed: true }, VERIFY_DT);
  const cloakActive =
    scout.isPhaseCloaked() &&
    cloakStep.phaseCloaked &&
    scout.abilityActiveRemainingSec >= SCOUT_PHASE_CLOAK_DURATION_SEC - 0.05;

  const startX = scout.x;
  for (let i = 0; i < 34; i += 1) {
    fw.step({ moveX: 1, moveY: 0 }, VERIFY_DT);
  }
  const movedUnderControl = scout.x > startX;
  const bypassedGate = scout.x > 318 && scout.hp === scout.maxHp && scout.isPhaseCloaked();

  const uncloakedScout = createPossessableEnemy({
    id: 'verify_scout_uncloaked',
    archetype: 'ScoutDrone',
    x: 305,
    y: 240,
  });
  const uncloakedHazard = fw
    .getAbilityWorld()
    ?.checkLaserGateHazards(hero, uncloakedScout);
  const uncloakedTakesDamage = Boolean(
    uncloakedHazard &&
      uncloakedHazard.hitGateId === 'verify_laser_gate' &&
      !uncloakedHazard.cloakedBypass &&
      uncloakedHazard.damageAppliedToVessel === LASER_GATE_CONTACT_DAMAGE,
  );

  const mechanicVerified = Boolean(
    scout.maxHp === 35 &&
      scout.spec.moveSpeed === SCOUT_FLIGHT_SPEED &&
      cloakStep.abilityTriggered &&
      cloakActive &&
      bypassedGate &&
      uncloakedTakesDamage,
  );

  if (!movedUnderControl || !mechanicVerified) {
    failures.push('ScoutDrone: Phase Cloak laser-gate bypass verification failed');
  }

  fw.releasePossession('manual');
  return {
    archetype: 'ScoutDrone',
    abilityName: scout.spec.abilityName,
    maxHp: scout.maxHp,
    moveSpeed: scout.spec.moveSpeed,
    movedUnderControl,
    abilityTriggered: cloakStep.abilityTriggered,
    mechanicVerified,
  };
}

function verifyResonanceBot(failures: string[]): ArchetypeVerificationDetail {
  const hero = createDefaultLowCrownHero();
  const resBot = createPossessableEnemy({
    id: 'verify_resonance_bot',
    archetype: 'ResonanceBot',
    x: 260,
    y: 240,
    facing: 1,
  });
  const fw = createPossessionFramework({
    hero,
    worldBounds: VERIFY_BOUNDS,
    eventBus: null,
    enemies: [resBot],
  });

  fw.beginPossession(resBot);
  const startX = resBot.x;
  for (let i = 0; i < 8; i += 1) {
    fw.step({ moveX: 1, moveY: 0 }, VERIFY_DT);
  }
  const movedUnderControl = resBot.x > startX;
  const pulseStep = fw.step({ abilityPressed: true }, VERIFY_DT);
  const pulseOutcome = pulseStep.lastHarmonicPulse ?? fw.getLastHarmonicPulse();
  const mechanicVerified = Boolean(
    resBot.maxHp === 45 &&
      resBot.spec.moveSpeed === 120 &&
      pulseStep.abilityTriggered &&
      pulseStep.abilityEvent?.abilityName === 'Harmonic Pulse' &&
      pulseOutcome !== null &&
      resBot.abilityCooldownRemainingSec > 0,
  );

  if (!movedUnderControl || !mechanicVerified) {
    failures.push('ResonanceBot: Harmonic Pulse verification failed');
  }

  fw.releasePossession('manual');
  return {
    archetype: 'ResonanceBot',
    abilityName: resBot.spec.abilityName,
    maxHp: resBot.maxHp,
    moveSpeed: resBot.spec.moveSpeed,
    movedUnderControl,
    abilityTriggered: pulseStep.abilityTriggered,
    mechanicVerified,
  };
}

function verifyShieldSphere(
  failures: string[],
): { detail: ArchetypeVerificationDetail; frontGuardPassed: boolean } {
  const hero = createDefaultLowCrownHero();
  const shield = createPossessableEnemy({
    id: 'verify_shield_sphere',
    archetype: 'ShieldSphere',
    x: 300,
    y: 240,
    facing: 1,
  });

  const frontCheck = shield.evaluateHatContact(shield.x + 10, shield.y, 7);
  const rearCheck = shield.evaluateHatContact(shield.x - 10, shield.y, 7);
  const frontGuardPassed =
    frontCheck.outcome === 'deflect' &&
    frontCheck.reason === 'shield_front' &&
    rearCheck.outcome === 'possess' &&
    rearCheck.reason === 'ok';
  if (!frontGuardPassed) {
    failures.push('ShieldSphere: 110-deg frontal guard / rear flank eligibility failed');
  }

  const fw = createPossessionFramework({
    hero,
    worldBounds: VERIFY_BOUNDS,
    eventBus: null,
    enemies: [shield],
  });
  fw.beginPossession(shield);
  const startX = shield.x;
  for (let i = 0; i < 8; i += 1) {
    fw.step({ moveX: 1, moveY: 0 }, VERIFY_DT);
  }
  const movedUnderControl = shield.x > startX;
  const domeStep = fw.step({ abilityPressed: true }, VERIFY_DT);
  const mechanicVerified = Boolean(
    shield.maxHp === 75 &&
      shield.spec.moveSpeed === 95 &&
      domeStep.abilityTriggered &&
      domeStep.abilityEvent?.abilityName === 'Reflector Dome' &&
      domeStep.reflectorDomeActive &&
      shield.isReflectorDomeActive() &&
      shield.shieldRecoveryRemainingSec > 0,
  );

  if (!movedUnderControl || !mechanicVerified) {
    failures.push('ShieldSphere: Reflector Dome activation verification failed');
  }

  fw.releasePossession('manual');
  return {
    detail: {
      archetype: 'ShieldSphere',
      abilityName: shield.spec.abilityName,
      maxHp: shield.maxHp,
      moveSpeed: shield.spec.moveSpeed,
      movedUnderControl,
      abilityTriggered: domeStep.abilityTriggered,
      mechanicVerified,
    },
    frontGuardPassed,
  };
}

function verifyMagnetBot(failures: string[]): ArchetypeVerificationDetail {
  const hero = createDefaultLowCrownHero();
  const magnet = createPossessableEnemy({
    id: 'verify_magnet_bot',
    archetype: 'MagnetBot',
    x: 470,
    y: 276,
    facing: 1,
  });
  const targetBot = createPossessableEnemy({
    id: 'verify_magnet_target',
    archetype: 'ScoutDrone',
    x: 530,
    y: 276,
    facing: -1,
  });

  const fw = createPossessionFramework({
    hero,
    worldBounds: VERIFY_BOUNDS,
    eventBus: null,
    enemies: [magnet, targetBot],
  });
  fw.beginPossession(magnet);
  const startX = magnet.x;
  for (let i = 0; i < 6; i += 1) {
    fw.step({ moveX: 1, moveY: 0 }, VERIFY_DT);
  }
  const movedUnderControl = magnet.x > startX;
  const tetherStep = fw.step({ abilityPressed: true }, VERIFY_DT);
  fw.releasePossession('manual');

  const lowCrownObs = createLowCrownMagnetThermalObstacles(
    LOW_CROWN_PLAYGROUND_ALL_COLLIDERS,
  );
  const lowCrownEnemies = createLowCrownMagnetAndThermalEnemies(
    LOW_CROWN_PLAYGROUND_ALL_COLLIDERS,
  );
  const mtWorld = new MagnetThermalWorldSystem({
    eventBus: null,
    metalCrates: [
      {
        id: 'verify_metal_crate',
        x: 420,
        y: LOW_CROWN_FLOOR_TOP_Y - 18,
        width: 18,
        height: 18,
        minX: 360,
        maxX: 520,
      },
    ],
  });
  const tetherOutcome = mtWorld.executePolarityTether(
    magnet,
    [magnet, targetBot],
    1,
    0,
  );

  const mechanicVerified = Boolean(
    magnet.maxHp === MAGNET_BOT_MAX_HP &&
      magnet.spec.moveSpeed === MAGNET_BOT_HOVER_SPEED &&
      tetherStep.abilityTriggered &&
      tetherStep.abilityEvent?.abilityName === 'Polarity Tether' &&
      lowCrownObs.metalCrates.length >= 1 &&
      lowCrownEnemies.some((e) => e.archetype === 'MagnetBot') &&
      tetherOutcome.executed &&
      tetherOutcome.pulledCrateIds.includes('verify_metal_crate') &&
      tetherOutcome.spawnedProjectileId !== null &&
      tetherOutcome.projectileDamage === MAGNET_POLARITY_TETHER_DAMAGE,
  );

  if (!movedUnderControl || !mechanicVerified) {
    failures.push('MagnetBot: Polarity Tether crate pull or scrap fling failed');
  }

  return {
    archetype: 'MagnetBot',
    abilityName: magnet.spec.abilityName,
    maxHp: magnet.maxHp,
    moveSpeed: magnet.spec.moveSpeed,
    movedUnderControl,
    abilityTriggered: tetherStep.abilityTriggered,
    mechanicVerified,
  };
}

function verifyThermalCore(failures: string[]): ArchetypeVerificationDetail {
  const hero = createDefaultLowCrownHero();
  const thermal = createPossessableEnemy({
    id: 'verify_thermal_core',
    archetype: 'ThermalCore',
    x: 485,
    y: 276,
    facing: 1,
  });
  const scorchTarget = createPossessableEnemy({
    id: 'verify_thermal_scorch_target',
    archetype: 'ScoutDrone',
    x: 522,
    y: 276,
    facing: -1,
  });

  const fw = createPossessionFramework({
    hero,
    worldBounds: VERIFY_BOUNDS,
    eventBus: null,
    enemies: [thermal, scorchTarget],
  });
  fw.beginPossession(thermal);
  const startX = thermal.x;
  for (let i = 0; i < 6; i += 1) {
    fw.step({ moveX: 1, moveY: 0 }, VERIFY_DT);
  }
  const movedUnderControl = thermal.x > startX;
  const solarStep = fw.step({ abilityPressed: true }, VERIFY_DT);
  fw.releasePossession('manual');

  const lowCrownObs = createLowCrownMagnetThermalObstacles(
    LOW_CROWN_PLAYGROUND_ALL_COLLIDERS,
  );
  const lowCrownEnemies = createLowCrownMagnetAndThermalEnemies(
    LOW_CROWN_PLAYGROUND_ALL_COLLIDERS,
  );
  const mtWorld = new MagnetThermalWorldSystem({
    eventBus: null,
    waxLocks: [
      {
        id: 'verify_wax_lock',
        x: 500,
        y: LOW_CROWN_FLOOR_TOP_Y - 38,
        width: 14,
        height: 38,
      },
    ],
    thermalVents: [
      {
        id: 'verify_thermal_vent',
        x: 518,
        y: LOW_CROWN_FLOOR_TOP_Y - 72,
        width: 28,
        height: 72,
        alwaysActive: false,
      },
    ],
  });
  const collidersBefore = mtWorld.getObstacleColliders().length;
  const solarOutcome = mtWorld.executeSolarVent(thermal, [
    thermal,
    scorchTarget,
  ]);
  const collidersAfter = mtWorld.getObstacleColliders().length;

  const mechanicVerified = Boolean(
    thermal.maxHp === THERMAL_CORE_MAX_HP &&
      thermal.spec.moveSpeed === THERMAL_CORE_FLOAT_SPEED &&
      solarStep.abilityTriggered &&
      solarStep.abilityEvent?.abilityName === 'Solar Vent' &&
      isThermalCoreHeatImmune(thermal) &&
      !isThermalCoreHeatImmune(scorchTarget) &&
      lowCrownObs.waxLocks.length >= 1 &&
      lowCrownObs.thermalVents.length >= 1 &&
      lowCrownEnemies.some((e) => e.archetype === 'ThermalCore') &&
      solarOutcome.executed &&
      solarOutcome.heatImmune &&
      solarOutcome.meltedWaxLockIds.includes('verify_wax_lock') &&
      solarOutcome.poweredVentIds.includes('verify_thermal_vent') &&
      solarOutcome.scorchedEnemyIds.includes(scorchTarget.id) &&
      collidersAfter === collidersBefore - 1,
  );

  if (!movedUnderControl || !mechanicVerified) {
    failures.push('ThermalCore: Solar Vent wax lock melt or vent power failed');
  }

  return {
    archetype: 'ThermalCore',
    abilityName: thermal.spec.abilityName,
    maxHp: thermal.maxHp,
    moveSpeed: thermal.spec.moveSpeed,
    movedUnderControl,
    abilityTriggered: solarStep.abilityTriggered,
    mechanicVerified,
  };
}

function computeScalingCheck(failures: string[]): {
  playerScalingOutpacesAi: boolean;
  scalingRatioByStage: number[];
} {
  const ratios: number[] = [];
  let outpaces = true;
  for (let stage = 0; stage <= 4; stage += 1) {
    const playerScale = Math.pow(PLAYER_ACT_DPS_SCALE, stage);
    const aiScale = Math.pow(AI_STAGE_HP_SCALE, stage);
    const ratio = Math.round((playerScale / aiScale) * 1000) / 1000;
    ratios.push(ratio);
    if (stage >= 1 && playerScale <= aiScale) {
      outpaces = false;
    }
  }
  const artMultiplier = HERO_MAX_ART_STRIKE_DMG / HERO_BASE_STRIKE_DMG;
  if (artMultiplier <= Math.pow(AI_STAGE_HP_SCALE, 4)) {
    outpaces = false;
  }
  if (!outpaces) {
    failures.push('scaling: player Ancient Arts scaling failed to outpace AI HP scaling');
  }
  return {
    playerScalingOutpacesAi: outpaces,
    scalingRatioByStage: ratios,
  };
}

export function runCombatAndPossessionVerification(
  options: CombatAndPossessionVerificationOptions = {},
): CombatAndPossessionVerificationResult {
  const failures: string[] = [];
  const initialAiAwarenessStage = options.initialAiAwarenessStage ?? 0;
  if (initialAiAwarenessStage !== 0) {
    failures.push(
      `canon: initialAiAwarenessStage must be 0 at Story start (got ${initialAiAwarenessStage})`,
    );
  }

  const hatSafetyRecallPassed = verifyHatSafetyAndDeflection(failures);
  const possessionReleaseOk = verifyPossessionReleaseAndEject(failures);

  const crusherDetail = verifyCrusherOrb(failures);
  const scoutDetail = verifyScoutDrone(failures);
  const resonanceDetail = verifyResonanceBot(failures);
  const shieldResult = verifyShieldSphere(failures);
  const magnetDetail = verifyMagnetBot(failures);
  const thermalDetail = verifyThermalCore(failures);

  const details: Record<PossessableArchetype, ArchetypeVerificationDetail> = {
    CrusherOrb: crusherDetail,
    ScoutDrone: scoutDetail,
    ResonanceBot: resonanceDetail,
    ShieldSphere: shieldResult.detail,
    MagnetBot: magnetDetail,
    ThermalCore: thermalDetail,
  };

  const verifiedArchetypes = POSSESSABLE_ARCHETYPES.filter(
    (arch) => details[arch].mechanicVerified && details[arch].abilityTriggered,
  );
  const abilityNames = Array.from(
    new Set(POSSESSABLE_ARCHETYPES.map((arch) => POSSESSABLE_ARCHETYPE_SPECS[arch].abilityName)),
  );
  const distinctAbilities = Array.from(
    new Set(
      POSSESSABLE_ARCHETYPES.filter((arch) => details[arch].abilityTriggered).map(
        (arch) => details[arch].abilityName,
      ),
    ),
  );

  const { playerScalingOutpacesAi, scalingRatioByStage } = computeScalingCheck(failures);
  const possessionReleaseSafe =
    hatSafetyRecallPassed && possessionReleaseOk && shieldResult.frontGuardPassed;
  const allSixArchetypesTested = verifiedArchetypes.length === 6;
  const passed =
    failures.length === 0 &&
    allSixArchetypesTested &&
    distinctAbilities.length === 6 &&
    possessionReleaseSafe &&
    initialAiAwarenessStage === 0 &&
    playerScalingOutpacesAi;

  return Object.freeze({
    possessableArchetypes: Object.freeze([...verifiedArchetypes]),
    distinctAbilitiesCount: distinctAbilities.length,
    possessionReleaseSafe,
    initialAiAwarenessStage,
    playerScalingOutpacesAi,
    passed,
    allSixArchetypesTested,
    hatSafetyRecallPassed,
    shieldFrontGuardPassed: shieldResult.frontGuardPassed,
    crusherSeismicSlamPassed: crusherDetail.mechanicVerified,
    scoutPhaseCloakPassed: scoutDetail.mechanicVerified,
    resonanceHarmonicPulsePassed: resonanceDetail.mechanicVerified,
    shieldReflectorDomePassed: shieldResult.detail.mechanicVerified,
    magnetPolarityTetherPassed: magnetDetail.mechanicVerified,
    thermalSolarVentPassed: thermalDetail.mechanicVerified,
    abilityNames: Object.freeze(abilityNames),
    scalingRatioByStage: Object.freeze(scalingRatioByStage),
    archetypeDetails: Object.freeze(details),
    failures: Object.freeze(failures),
  });
}

export const verifyCombatAndPossession = runCombatAndPossessionVerification;
