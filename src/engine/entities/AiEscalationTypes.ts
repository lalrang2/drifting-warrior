import type { AiAwarenessStage } from '../../data/schemas';

export type { AiAwarenessStage };

export const AI_AWARENESS_STAGE_INITIAL: AiAwarenessStage = 0;
export const AI_AWARENESS_STAGE_MIN: AiAwarenessStage = 0;
export const AI_AWARENESS_STAGE_MAX: AiAwarenessStage = 4;
export const AI_AWARENESS_STAGES: readonly AiAwarenessStage[] = Object.freeze([0, 1, 2, 3, 4]);
export const AI_ESCALATION_HP_SCALE_PER_STAGE = 1.12;
export const AI_ESCALATION_STAGE_DAMAGE_BONUS = 2;

export interface AiAwarenessStageThreshold {
  readonly stage: AiAwarenessStage;
  readonly minAct: number;
  readonly minGenuineFragments: number;
  readonly triggerFlag: string;
}

export interface AiAwarenessStageMetadata {
  readonly stage: AiAwarenessStage;
  readonly name: string;
  readonly summary: string;
  readonly actSpan: string;
  readonly hpMultiplier: number;
  readonly contactDamageBonus: number;
  readonly visionRadiusPx: number;
  readonly leadFactor: number;
  readonly civicDronesHostile: boolean;
  readonly counterplayEnabled: boolean;
}

export type AiEscalationReason =
  | 'story_start'
  | 'act_progression'
  | 'fragment_recovered'
  | 'betrayal_ambush'
  | 'save_loaded'
  | 'manual_set';

export interface AiEscalationTransitionEvent {
  readonly stage: AiAwarenessStage;
  readonly previousStage: AiAwarenessStage;
  readonly reason: AiEscalationReason;
  readonly act: number;
  readonly genuineFragments: number;
}

export interface AiEscalationSnapshot {
  readonly stage: AiAwarenessStage;
  readonly stageName: string;
  readonly summary: string;
  readonly actSpan: string;
  readonly hpMultiplier: number;
  readonly contactDamageBonus: number;
  readonly visionRadiusPx: number;
  readonly leadFactor: number;
  readonly civicDronesHostile: boolean;
  readonly counterplayEnabled: boolean;
  readonly currentAct: number;
  readonly genuineFragments: number;
  readonly playerDpsMultiplier: number;
  readonly playerScalingOutpacesAi: boolean;
  readonly lastReason: AiEscalationReason;
  readonly transitionCount: number;
}

export type AiEscalationListener = (
  event: AiEscalationTransitionEvent,
  snapshot: AiEscalationSnapshot,
) => void;

export const AI_STAGE_THRESHOLDS: Readonly<Record<AiAwarenessStage, AiAwarenessStageThreshold>> = Object.freeze({
  0: Object.freeze({ stage: 0, minAct: 0, minGenuineFragments: 0, triggerFlag: 'story_started' }),
  1: Object.freeze({ stage: 1, minAct: 3, minGenuineFragments: 3, triggerFlag: 'ai_stage_1_drowned_archive' }),
  2: Object.freeze({ stage: 2, minAct: 4, minGenuineFragments: 4, triggerFlag: 'ai_stage_2_emberglass_pursuit' }),
  3: Object.freeze({ stage: 3, minAct: 5, minGenuineFragments: 5, triggerFlag: 'ai_stage_3_hollow_meridian_lockdown' }),
  4: Object.freeze({ stage: 4, minAct: 7, minGenuineFragments: 7, triggerFlag: 'ai_stage_4_aerie_mobilization' }),
});

export const AI_STAGE_METADATA: Readonly<Record<AiAwarenessStage, AiAwarenessStageMetadata>> = Object.freeze({
  0: Object.freeze({ stage: 0, name: 'Unaware', summary: 'Civic AI is unaware of the fragments; hub service drones remain neutral.', actSpan: 'Prologue-Act II', hpMultiplier: 1, contactDamageBonus: 0, visionRadiusPx: 220, leadFactor: 0, civicDronesHostile: false, counterplayEnabled: false }),
  1: Object.freeze({ stage: 1, name: 'Investigating', summary: 'Anomalous relic activity detected at Drowned Archive; patrols inspect sectors.', actSpan: 'Act III', hpMultiplier: AI_ESCALATION_HP_SCALE_PER_STAGE, contactDamageBonus: 2, visionRadiusPx: 220, leadFactor: 0, civicDronesHostile: true, counterplayEnabled: false }),
  2: Object.freeze({ stage: 2, name: 'Active Pursuit', summary: 'Coordinated drone and turret patrols deploy with lead-aiming and evasion.', actSpan: 'Act IV', hpMultiplier: Math.pow(AI_ESCALATION_HP_SCALE_PER_STAGE, 2), contactDamageBonus: 4, visionRadiusPx: 220, leadFactor: 0.35, civicDronesHostile: true, counterplayEnabled: true }),
  3: Object.freeze({ stage: 3, name: 'Regional Lockdown', summary: 'Betrayal lockdown expands vision radius, turret bursts, and pursuit corridors.', actSpan: 'Act V-VI', hpMultiplier: Math.pow(AI_ESCALATION_HP_SCALE_PER_STAGE, 3), contactDamageBonus: 6, visionRadiusPx: 280, leadFactor: 0.6, civicDronesHostile: true, counterplayEnabled: true }),
  4: Object.freeze({ stage: 4, name: 'Final Mobilization', summary: 'Full executive grid mobilization across Aerie of Bells and Future Hall of Accord.', actSpan: 'Act VII-IX', hpMultiplier: Math.pow(AI_ESCALATION_HP_SCALE_PER_STAGE, 4), contactDamageBonus: 8, visionRadiusPx: 280, leadFactor: 0.78, civicDronesHostile: true, counterplayEnabled: true }),
});
