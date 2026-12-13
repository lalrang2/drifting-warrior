export const BASELINE_QA_SEED = 295150;

export type RegionId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export type ActiveMode =
  | 'Menu'
  | 'Story'
  | 'Gauntlet'
  | 'MapStudio'
  | 'PvpLobby'
  | 'PvpMatch'
  | 'Cutscene';

export type PlayerMovementState =
  | 'AirborneDrift'
  | 'AirborneThrust'
  | 'AirborneBoost'
  | 'AirBrake'
  | 'AirDash'
  | 'StaminaFall'
  | 'WallSlide'
  | 'GroundIdle'
  | 'GroundWalk'
  | 'GroundJump'
  | 'Possessing'
  | 'Tumble'
  | 'HitKnockback'
  | 'ScriptedCutscene';

export type HatState =
  | 'Ready'
  | 'InFlight'
  | 'TargetEval'
  | 'Possessing'
  | 'RemoteInteract'
  | 'Returning';

export type PossessableArchetype =
  | 'CrusherOrb'
  | 'ScoutDrone'
  | 'ResonanceBot'
  | 'ShieldSphere'
  | 'MagnetBot'
  | 'ThermalCore';

export type AiAwarenessStage = 0 | 1 | 2 | 3 | 4;

export type DayPhase = 'Dawn' | 'Day' | 'Dusk' | 'Night';

export type QuestStatus = 'Available' | 'Active' | 'Completed';

export type RivanResolution =
  | 'unconfronted'
  | 'rejected'
  | 'supervised_restitution'
  | 'cooperated';

export type EndingType = 'Secret' | 'True' | 'Betrayal' | 'Bad' | 'Neutral';

export interface ItemSlot {
  itemId: string;
  count: number;
  maxStack: number;
}

export interface TileDelta {
  tx: number;
  ty: number;
  fgTile: number;
  bgTile: number;
  waterLevel?: number;
}

export interface UserSettings {
  musicVolume: number;
  sfxVolume: number;
  muted: boolean;
  screenShake: boolean;
  highContrast: boolean;
  visualRhythmAssist: boolean;
  touchControlsMode: 'auto' | 'always' | 'off';
  pixelScale: 'auto' | 1 | 2 | 3;
  minimapAlwaysOn: boolean;
}

export interface EndingVariables {
  communityTrust: number;
  knowledgeRecovery: number;
  aiAccountability: number;
  ecologicalRecovery: number;
  rivanResolution: RivanResolution;
  officialControl: number;
}

export interface SaveDataV1 {
  schemaVersion: 1;
  slotId: 1 | 2 | 3;
  savedAtIso: string;
  playtimeSec: number;
  worldSeed: number;
  regionId: RegionId;
  lastSanctuaryId: string;
  player: {
    x: number;
    y: number;
    hp: number;
    maxHp: number;
    stamina: number;
    maxStamina: number;
    repairCharges: number;
    unlockedArts: number[];
    pickTier: 1 | 2 | 3;
  };
  inventory: {
    hotbar: Array<ItemSlot | null>;
    backpack: Array<ItemSlot | null>;
    activeSlot: number;
  };
  modifiedChunks: Record<string, TileDelta[]>;
  quests: Record<string, QuestStatus>;
  genuineFragments: string[];
  decoyFragmentExposed: boolean;
  hasFragmentOfWill: boolean;
  aiAwarenessStage: AiAwarenessStage;
  booksRead: string[];
  memoryShardsFound: string[];
  restorationsCompleted: string[];
  unlockedSanctuaries: string[];
  storyFlags: Record<string, boolean | string | number>;
  endingVars: EndingVariables;
  campaignCompleted: boolean;
  settings: UserSettings;
}

export interface QuestObjective {
  id: string;
  text: string;
  type: 'talk' | 'deliver' | 'repair' | 'collect' | 'puzzle' | 'defeat' | 'explore' | 'rescue';
  targetId: string;
  requiredCount: number;
}

export interface QuestDefinition {
  id: string;
  title: string;
  regionId: RegionId;
  giverNpcId: string;
  category: 'main' | 'side' | 'restoration';
  prerequisites: string[];
  objectives: QuestObjective[];
  rewards: {
    storyFlags?: Record<string, boolean | string | number>;
    endingDeltas?: Partial<Omit<EndingVariables, 'rivanResolution'>>;
    restorationId?: string;
    itemDrops?: Array<{ itemId: string; count: number }>;
  };
}

export type DialogueMood = 'neutral' | 'happy' | 'worried' | 'determined';

export type DialogueStateKey =
  | 'initial'
  | 'task_active'
  | 'region_restored'
  | 'post_betrayal';

export interface DialogueLine {
  speaker: string;
  mood: DialogueMood;
  text: string;
}

export interface DialogueChoice {
  label: string;
  setsFlag?: string;
  endingDelta?: Partial<Omit<EndingVariables, 'rivanResolution'>>;
  nextLineIndex?: number;
}

export interface DialogueTree {
  id: string;
  npcId: string;
  stateKey: DialogueStateKey;
  lines: DialogueLine[];
  choices?: DialogueChoice[];
}

export interface LostBook {
  id: string;
  regionId: RegionId;
  title: string;
  isFictionalInWorld: true;
  fictionalDisclaimer: string;
  pages: [string, string, string];
  puzzleClueKey: string;
}

export interface MemoryShard {
  id: string;
  setId: string;
  regionId: RegionId;
  title: string;
  echoLines: [string, string, string];
  spoilerGuardPassed: true;
}

export interface RegionPortal {
  id: string;
  fromRegion: RegionId;
  toRegion: RegionId;
  spawnX: number;
  spawnY: number;
  requiresFlags?: string[];
}

export interface CharacterDefinition {
  id: string;
  name: string;
  role: string;
  homeRegionId: RegionId;
  architecturalGrammar: string;
  isKnowledgeHolder: boolean;
}

export interface RegionDefinition {
  id: RegionId;
  name: string;
  verticalTier: string;
  architecturalGrammar: string;
  guardianNpcId?: string;
  fragmentId?: string;
}

export interface LoreEntry {
  id: string;
  title: string;
  regionId: RegionId;
  category: 'book' | 'shard' | 'architecture';
  summary: string;
  isFictionalInWorld: boolean;
}

export interface StoryFlag {
  key: string;
  value: boolean | string | number;
}

export interface FragmentRecord {
  id: string;
  name: string;
  regionId: RegionId;
  isGenuineMainSeven: boolean;
  isDecoy: boolean;
  isOptionalWill: boolean;
}

export interface EndingProfile {
  id: EndingType;
  title: string;
  summary: string;
  powersSurrendered: true;
  aiAccountable: boolean;
  historyUnchanged: true;
}
