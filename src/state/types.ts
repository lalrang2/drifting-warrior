import type {
  ActiveMode,
  AiAwarenessStage,
  HatState,
  PlayerMovementState,
  PossessableArchetype,
  RegionId,
  UserSettings,
} from '../data/schemas';

export type ActiveModalKind =
  | 'none'
  | 'pause'
  | 'inventory'
  | 'journal'
  | 'minimap'
  | 'hints'
  | 'dialogue'
  | 'book'
  | 'shard'
  | 'saves'
  | 'settings';

export interface HudPlayerSnapshot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  isStaminaLocked: boolean;
  grounded: boolean;
  state: PlayerMovementState;
  repairCharges: number;
  maxRepairCharges: number;
  unlockedArts: number[];
}

export interface HudHatSnapshot {
  state: HatState;
  x: number;
  y: number;
  possessedArchetype?: PossessableArchetype;
  possessionRemainingSec?: number;
}

export interface HudNotification {
  id: string;
  text: string;
  tone: 'info' | 'warning' | 'success' | 'canon';
  createdAtMs: number;
}

export interface EngineUiSnapshot {
  mode: ActiveMode;
  paused: boolean;
  regionId: RegionId;
  activeSlot: number;
  activeModal: ActiveModalKind;
  fps: number;
  tickCount: number;
  aiAwarenessStage: AiAwarenessStage;
  player: HudPlayerSnapshot;
  hat: HudHatSnapshot;
  settings: UserSettings;
}
