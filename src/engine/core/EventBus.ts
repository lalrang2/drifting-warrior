import type {
  ActiveMode,
  AiAwarenessStage,
  DayPhase,
  HatState,
  PlayerMovementState,
  PossessableArchetype,
  QuestStatus,
  RegionId,
} from '../../data/schemas';
import type { ActiveModalKind } from '../../state/types';

export type EventHandler<T> = (payload: T) => void;

export type UnsubscribeFn = () => void;

export type AnyEventHandler<Events extends Record<keyof Events, unknown>> = <
  K extends keyof Events,
>(
  event: K,
  payload: Events[K],
) => void;

export type PauseReason = 'user' | 'visibility' | 'blur' | 'modal' | 'cutscene';

export type EngineEventMap = {
  'engine:modeChanged': { mode: ActiveMode; previousMode: ActiveMode };
  'engine:pauseChanged': { paused: boolean; reason: PauseReason };
  'engine:tick': { tickCount: number; dt: number; fps: number };
  'engine:regionChanging': {
    fromRegionId: RegionId;
    toRegionId: RegionId;
    portalId?: string;
  };
  'engine:regionChanged': { regionId: RegionId };
  'player:stateChanged': {
    state: PlayerMovementState;
    previousState: PlayerMovementState;
  };
  'player:staminaLow': { stamina: number; maxStamina: number; locked: boolean };
  'player:damaged': {
    amount: number;
    currentHp: number;
    maxHp: number;
    source: string;
  };
  'player:healed': { amount: number; currentHp: number; maxHp: number };
  'player:knockout': { respawnSanctuaryId: string };
  'player:ancientArtUnlocked': { artId: 1 | 2 | 3 | 4; name: string };
  'player:ancientArtActivated': {
    artId: 2 | 3 | 4;
    name: string;
    staminaCost: number;
    cooldownSec: number;
  };
  'hat:stateChanged': { state: HatState; targetId?: string };
  'possession:started': {
    archetype: PossessableArchetype;
    enemyId: string;
    durationSec: number;
  };
  'possession:ended': {
    archetype: PossessableArchetype;
    enemyId: string;
    reason: 'manual' | 'expired' | 'destroyed';
  };
  'combat:parry': { reflectedDamage: number; staminaRestored: number };
  'combat:resonancePulse': {
    x: number;
    y: number;
    radiusPx: number;
    damage: number;
    hitTargetIds: string[];
    interruptedTargetIds: string[];
  };
  'combat:airDash': {
    x: number;
    y: number;
    dirX: number;
    dirY: number;
    speed: number;
    durationSec: number;
  };
  'combat:shieldAuraAbsorbed': {
    incomingDamage: number;
    absorbedDamage: number;
    overflowDamage: number;
    source: string;
  };
  'combat:aiAwarenessChanged': {
    stage: AiAwarenessStage;
    previousStage: AiAwarenessStage;
  };
  'boss:phaseChanged': {
    bossId: string;
    phase: number;
    hp: number;
    maxHp: number;
  };
  'sandbox:tileMined': {
    chunkKey: string;
    tileX: number;
    tileY: number;
    itemId: string;
  };
  'sandbox:tileBlocked': {
    tileX: number;
    tileY: number;
    reason: 'ancient_protected' | 'tier_insufficient' | 'restricted_zone' | 'out_of_range';
  };
  'sandbox:tilePlaced': {
    chunkKey: string;
    tileX: number;
    tileY: number;
    itemId: string;
  };
  'sandbox:crafted': { recipeId: string; outputItemId: string; count: number };
  'world:timePhaseChanged': { phase: DayPhase; minutesOfDay: number };
  'narrative:dialogueRequested': { npcId: string; treeId: string };
  'narrative:dialogueClosed': { npcId: string; treeId: string };
  'quest:updated': { questId: string; status: QuestStatus };
  'puzzle:remoteActivated': {
    targetId: string;
    kind: 'lever' | 'switch' | 'bell';
    active: boolean;
    activationCount: number;
    x: number;
    y: number;
  };
  'puzzle:remoteBlocked': {
    targetId: string;
    kind: 'lever' | 'switch' | 'bell';
    reason: 'ancient_protected';
    x: number;
    y: number;
  };
  'puzzle:lockOpened': {
    lockId: string;
    unlockedTargetIds: string[];
  };
  'fragment:collected': {
    fragmentId: string;
    totalGenuine: number;
    isDecoy: boolean;
    isOptionalWill: boolean;
  };
  'restoration:completed': { restorationId: string; regionId: RegionId };
  'rhythm:beat': { beatIndex: number; isHalfBeat: boolean; bpm: number };
  'audio:sfxRequested': {
    sfxId: string;
    volume?: number;
    pitchJitter?: number;
  };
  'save:statusChanged': {
    status: 'saving' | 'saved' | 'recovered' | 'error';
    slotId: 1 | 2 | 3;
    message?: string;
  };
  'ui:modalChanged': { modal: ActiveModalKind };
  'ui:toast': {
    text: string;
    tone: 'info' | 'warning' | 'success' | 'canon';
  };
};

type StoredHandler = (payload: never) => void;

export class TypedEventBus<
  Events extends Record<keyof Events, unknown> = EngineEventMap,
> {
  private readonly listeners = new Map<keyof Events, Set<StoredHandler>>();
  private readonly anyListeners = new Set<AnyEventHandler<Events>>();

  public on<K extends keyof Events>(
    event: K,
    handler: EventHandler<Events[K]>,
  ): UnsubscribeFn {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set<StoredHandler>();
      this.listeners.set(event, set);
    }
    const stored = handler as StoredHandler;
    set.add(stored);
    return () => {
      this.off(event, handler);
    };
  }

  public once<K extends keyof Events>(
    event: K,
    handler: EventHandler<Events[K]>,
  ): UnsubscribeFn {
    const wrapper: EventHandler<Events[K]> = (payload) => {
      this.off(event, wrapper);
      handler(payload);
    };
    return this.on(event, wrapper);
  }

  public off<K extends keyof Events>(
    event: K,
    handler: EventHandler<Events[K]>,
  ): void {
    const set = this.listeners.get(event);
    if (!set) {
      return;
    }
    set.delete(handler as StoredHandler);
    if (set.size === 0) {
      this.listeners.delete(event);
    }
  }

  public emit<K extends keyof Events>(event: K, payload: Events[K]): number {
    let invoked = 0;
    const set = this.listeners.get(event);
    if (set && set.size > 0) {
      const snapshot = Array.from(set);
      for (const stored of snapshot) {
        if (!set.has(stored)) {
          continue;
        }
        stored(payload as never);
        invoked += 1;
      }
    }

    if (this.anyListeners.size > 0) {
      const anySnapshot = Array.from(this.anyListeners);
      for (const anyHandler of anySnapshot) {
        if (!this.anyListeners.has(anyHandler)) {
          continue;
        }
        anyHandler(event, payload);
      }
    }

    return invoked;
  }

  public onAny(handler: AnyEventHandler<Events>): UnsubscribeFn {
    this.anyListeners.add(handler);
    return () => {
      this.anyListeners.delete(handler);
    };
  }

  public clear<K extends keyof Events>(event?: K): void {
    if (event !== undefined) {
      this.listeners.delete(event);
      return;
    }
    this.listeners.clear();
    this.anyListeners.clear();
  }

  public listenerCount<K extends keyof Events>(event?: K): number {
    if (event !== undefined) {
      return this.listeners.get(event)?.size ?? 0;
    }
    let total = this.anyListeners.size;
    for (const set of this.listeners.values()) {
      total += set.size;
    }
    return total;
  }

  public eventNames(): Array<keyof Events> {
    return Array.from(this.listeners.keys());
  }
}

export class EventBus extends TypedEventBus<EngineEventMap> {}

export function createEventBus(): EventBus {
  return new EventBus();
}

export const engineEventBus: EventBus = createEventBus();
