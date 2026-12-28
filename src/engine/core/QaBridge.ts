import type {
  ActiveMode,
  HatState,
  PlayerMovementState,
  PossessableArchetype,
  RegionId,
} from '../../data/schemas';
import { VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from '../../ui/theme';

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
  getCamera?: () => QaCameraSnapshot | undefined;
  getPlayer?: () => QaPlayerSnapshot | undefined;
  getHat?: () => QaHatSnapshot | undefined;
  getWorldBounds?: () => QaWorldBounds | undefined;
  getRemoteInteractables?: () => readonly QaRemoteInteractableSnapshot[] | undefined;
  getPossession?: () => QaPossessionSnapshot | undefined;
  setStaminaForTest?: (value: number) => number | void;
}

export interface DwQaApi {
  readonly getSnapshot: () => QaSnapshot;
  readonly setStaminaForTest: (value: number) => number;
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

function clonePossessionSnapshot(
  possession: QaPossessionSnapshot | undefined,
): QaPossessionSnapshot | undefined {
  if (!possession) {
    return undefined;
  }
  return Object.freeze({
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
    enemies: Object.freeze(
      (possession.enemies ?? []).map((enemy) =>
        Object.freeze({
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
        }),
      ),
    ),
  });
}

export class QaBridge {
  private source: QaSnapshotSource | null = null;
  private readonly api: DwQaApi;

  constructor() {
    this.api = Object.freeze({
      getSnapshot: () => this.getSnapshot(),
      setStaminaForTest: (value: number) => this.setStaminaForTest(value),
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

    const snapshot: QaSnapshot = {
      fps: sanitizeFinite(src?.getFps() ?? 0),
      tickCount: Math.max(0, Math.floor(sanitizeFinite(src?.getTickCount() ?? 0))),
      activeMode: src?.getActiveMode() ?? 'Story',
      regionId: src?.getRegionId() ?? 0,
      paused: Boolean(src?.isPaused() ?? false),
      canvasWidth: Math.max(1, Math.floor(sanitizeFinite(canvasSize.width, VIRTUAL_WIDTH))),
      canvasHeight: Math.max(1, Math.floor(sanitizeFinite(canvasSize.height, VIRTUAL_HEIGHT))),
      pixelScale: Math.max(1, sanitizeFinite(src?.getPixelScale() ?? 1, 1)),
      imageSmoothingEnabled: Boolean(src?.getImageSmoothingEnabled() ?? false),
    };

    if (camera !== undefined) {
      snapshot.camera = camera;
    }
    if (player !== undefined) {
      snapshot.player = player;
    }
    if (hat !== undefined) {
      snapshot.hat = hat;
    }
    if (worldBounds !== undefined) {
      snapshot.worldBounds = worldBounds;
    }
    if (remoteInteractables !== undefined) {
      snapshot.remoteInteractables = remoteInteractables;
    }
    if (possession !== undefined) {
      snapshot.possession = possession;
    }

    return Object.freeze(snapshot);
  }

  public getApi(): DwQaApi {
    return this.api;
  }

  public attachToWindow(target?: Window): DwQaApi {
    const win = target ?? (typeof window !== 'undefined' ? window : undefined);
    if (win) {
      win.__DW_QA__ = this.api;
    }
    return this.api;
  }

  public detachFromWindow(target?: Window): void {
    const win = target ?? (typeof window !== 'undefined' ? window : undefined);
    if (win && win.__DW_QA__ === this.api) {
      delete win.__DW_QA__;
    }
  }
}

export const engineQaBridge = new QaBridge();

export function attachQaBridge(target?: Window): DwQaApi {
  return engineQaBridge.attachToWindow(target);
}

if (typeof window !== 'undefined') {
  engineQaBridge.attachToWindow(window);
}
