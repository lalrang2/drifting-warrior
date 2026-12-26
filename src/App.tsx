import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { ActiveMode, PlayerMovementState, RegionId } from './data/schemas';
import {
  HAT_MAX_RANGE,
  HERO_DEFAULT_MAX_HP,
  HERO_DEFAULT_MAX_REPAIR_CHARGES,
  HERO_DEFAULT_MAX_STAMINA,
  HERO_LOW_STAMINA_THRESHOLD,
  LOW_CROWN_PLAYGROUND_ALL_COLLIDERS,
  LOW_CROWN_WORLD_HEIGHT,
  LOW_CROWN_WORLD_WIDTH,
  PixelCanvas,
  RemoteInteractableSystem,
  computeIntegerCanvasMetrics,
  createBoundsFromSize,
  createCamera,
  createDefaultLowCrownHero,
  createGameLoop,
  createHatPossession,
  createHatVisualEffects,
  createInputManager,
  createLowCrownPlayground,
  createLowCrownRemoteInteractables,
  createMovementJuice,
  createPlayerController,
  createRemoteInteractableRenderer,
  engineEventBus,
  engineQaBridge,
  snapPixelCoord,
} from './engine';
import type {
  CollisionRect,
  GameLoop,
  InputManager,
  QaRemoteInteractableSnapshot,
  RemoteInteractableSnapshot,
} from './engine';
import { CoreHud } from './ui/hud/CoreHud';
import { UI_PALETTE, UI_Z_LAYERS, VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from './ui/theme';

interface ShellHudStatus {
  fps: number;
  tickCount: number;
  activeMode: ActiveMode;
  regionId: RegionId;
  paused: boolean;
  activeHotbarSlot: number;
  displayWidth: number;
  displayHeight: number;
  integerScale: number;
  hp: number;
  maxHp: number;
  repairCharges: number;
  maxRepairCharges: number;
  stamina: number;
  maxStamina: number;
  isStaminaLocked: boolean;
  isLowStamina: boolean;
  grounded: boolean;
  isJumping: boolean;
  isAirBraking: boolean;
  isWallSliding: boolean;
  movementState: PlayerMovementState;
}

const shellStyle: CSSProperties = {
  width: '100vw',
  height: '100dvh',
  margin: 0,
  padding: 0,
  overflow: 'hidden',
  position: 'relative',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  backgroundColor: UI_PALETTE.bgDeepIndigo,
  color: UI_PALETTE.textPrimary,
  fontFamily: 'monospace',
  touchAction: 'none',
  userSelect: 'none',
  overscrollBehavior: 'none',
  boxSizing: 'border-box',
};

const HOTBAR_SLOT_COUNT = 9;

export function App() {
  const shellRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gameLoopRef = useRef<GameLoop | null>(null);
  const inputManagerRef = useRef<InputManager | null>(null);

  const [hudStatus, setHudStatus] = useState<ShellHudStatus>(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : VIRTUAL_WIDTH;
    const vh = typeof window !== 'undefined' ? window.innerHeight : VIRTUAL_HEIGHT;
    const metrics = computeIntegerCanvasMetrics(vw, vh, 'auto');
    return {
      fps: 0,
      tickCount: 0,
      activeMode: 'Story',
      regionId: 0,
      paused: false,
      activeHotbarSlot: 0,
      displayWidth: metrics.displayWidth,
      displayHeight: metrics.displayHeight,
      integerScale: metrics.integerScale,
      hp: HERO_DEFAULT_MAX_HP,
      maxHp: HERO_DEFAULT_MAX_HP,
      repairCharges: HERO_DEFAULT_MAX_REPAIR_CHARGES,
      maxRepairCharges: HERO_DEFAULT_MAX_REPAIR_CHARGES,
      stamina: HERO_DEFAULT_MAX_STAMINA,
      maxStamina: HERO_DEFAULT_MAX_STAMINA,
      isStaminaLocked: false,
      isLowStamina: false,
      grounded: false,
      isJumping: false,
      isAirBraking: false,
      isWallSliding: false,
      movementState: 'AirborneDrift',
    };
  });

  const handleResume = useCallback(() => {
    const loop = gameLoopRef.current;
    if (!loop) {
      return;
    }
    loop.resume('user');
    inputManagerRef.current?.clearHeldInputs(true);
  }, []);

  useEffect(() => {
    const canvasEl = canvasRef.current;
    if (!canvasEl) {
      return undefined;
    }

    const pixelCanvas = new PixelCanvas(canvasEl);
    const canvasCtx =
      canvasEl.getContext('2d', { alpha: false }) ?? canvasEl.getContext('2d');
    const inputManager: InputManager = createInputManager({
      canvas: canvasEl,
      virtualWidth: VIRTUAL_WIDTH,
      virtualHeight: VIRTUAL_HEIGHT,
    });
    inputManagerRef.current = inputManager;
    const activeMode: ActiveMode = 'Story';
    const regionId: RegionId = 0;
    let activeHotbarSlot = 0;

    const worldBounds = createBoundsFromSize(
      LOW_CROWN_WORLD_WIDTH,
      LOW_CROWN_WORLD_HEIGHT,
    );
    const heroEntity = createDefaultLowCrownHero();
    const playerController = createPlayerController({
      hero: heroEntity,
      worldBounds,
    });
    const hatPossession = createHatPossession({
      hero: heroEntity,
      worldBounds,
      eventBus: engineEventBus,
    });
    const playground = createLowCrownPlayground(engineEventBus);
    playground.applyTo(heroEntity, playerController);
    const basePlayerExtraColliders = [...playerController.getExtraColliders()];

    const particlePool = pixelCanvas.getParticlePool();
    const remoteInteractables = new RemoteInteractableSystem({
      eventBus: engineEventBus,
      particlePool,
    });
    const lowCrownInteractables = createLowCrownRemoteInteractables(
      LOW_CROWN_PLAYGROUND_ALL_COLLIDERS,
    );
    remoteInteractables.registerMany(lowCrownInteractables);
    const lowCrownInteractableIds = lowCrownInteractables.map((item) => item.id);

    const remoteInteractableRenderer = createRemoteInteractableRenderer({
      eventBus: engineEventBus,
    });
    remoteInteractableRenderer.warmDefaultSprites();

    const getCombinedWorldColliders = (): CollisionRect[] => [
      ...LOW_CROWN_PLAYGROUND_ALL_COLLIDERS,
      ...remoteInteractables.getBarrierColliders(),
    ];
    let syncedBarrierVersion = -1;
    const syncBarrierColliders = (): void => {
      const version = remoteInteractables.getBarrierVersion();
      if (version === syncedBarrierVersion) {
        return;
      }
      syncedBarrierVersion = version;
      const barriers = remoteInteractables.getBarrierColliders();
      playerController.setExtraColliders([...basePlayerExtraColliders, ...barriers]);
      hatPossession.setExtraColliders([
        ...LOW_CROWN_PLAYGROUND_ALL_COLLIDERS,
        ...barriers,
      ]);
    };
    syncBarrierColliders();
    hatPossession.setTargetEvaluator(
      remoteInteractables.createHatTargetEvaluator(getCombinedWorldColliders),
    );

    const collectInteractableSnapshots = (): RemoteInteractableSnapshot[] => {
      const snapshots: RemoteInteractableSnapshot[] = [];
      for (let i = 0; i < lowCrownInteractableIds.length; i += 1) {
        const snap = remoteInteractables.getById(lowCrownInteractableIds[i]);
        if (snap) {
          snapshots.push(snap);
        }
      }
      return snapshots;
    };

    const camera = createCamera({
      viewportWidth: VIRTUAL_WIDTH,
      viewportHeight: VIRTUAL_HEIGHT,
      worldBounds,
    });
    camera.snapTo(heroEntity.getCameraTarget());
    pixelCanvas.setCamera(camera);
    pixelCanvas.setHero(heroEntity);
    pixelCanvas.setPlayground(playground);

    const hatVisualEffects = createHatVisualEffects({
      particlePool,
    });
    const movementJuice = createMovementJuice({
      hero: heroEntity,
      camera,
      particlePool,
      eventBus: engineEventBus,
    });

    let latestMetrics = pixelCanvas.resizeToViewport(
      window.innerWidth,
      window.innerHeight,
      'auto',
    );

    let lastSyncedHp = heroEntity.hp;
    let lastSyncedMaxHp = heroEntity.maxHp;
    let lastSyncedRepairCharges = heroEntity.repairCharges;
    let lastSyncedMaxRepairCharges = heroEntity.maxRepairCharges;
    let lastSyncedHalfStamina = Math.round(heroEntity.stamina * 2);
    let lastSyncedLocked = heroEntity.isStaminaLocked;
    let lastSyncedLow = heroEntity.isLowStamina();
    let lastSyncedGrounded = heroEntity.grounded;
    let lastSyncedJumping = heroEntity.state === 'GroundJump';
    let lastSyncedAirBraking = heroEntity.state === 'AirBrake';
    let lastSyncedWallSliding = heroEntity.state === 'WallSlide';
    let lastSyncedMovementState = heroEntity.state;

    const syncReactHud = (loopRef: GameLoop): void => {
      const safeMaxHp =
        Number.isFinite(heroEntity.maxHp) && heroEntity.maxHp > 0
          ? heroEntity.maxHp
          : HERO_DEFAULT_MAX_HP;
      const safeHp = Number.isFinite(heroEntity.hp)
        ? Math.max(0, Math.min(safeMaxHp, heroEntity.hp))
        : 0;
      const safeMaxRepairCharges =
        Number.isFinite(heroEntity.maxRepairCharges) && heroEntity.maxRepairCharges > 0
          ? Math.floor(heroEntity.maxRepairCharges)
          : HERO_DEFAULT_MAX_REPAIR_CHARGES;
      const safeRepairCharges = Number.isFinite(heroEntity.repairCharges)
        ? Math.max(0, Math.min(safeMaxRepairCharges, Math.floor(heroEntity.repairCharges)))
        : 0;
      const safeStamina = Number.isFinite(heroEntity.stamina) ? heroEntity.stamina : 0;
      const safeMaxStamina =
        Number.isFinite(heroEntity.maxStamina) && heroEntity.maxStamina > 0
          ? heroEntity.maxStamina
          : HERO_DEFAULT_MAX_STAMINA;
      const isLowNow =
        safeStamina < HERO_LOW_STAMINA_THRESHOLD || heroEntity.isStaminaLocked;
      const isJumpingNow = heroEntity.state === 'GroundJump';
      const isAirBrakingNow = heroEntity.state === 'AirBrake';
      const isWallSlidingNow = heroEntity.state === 'WallSlide';

      lastSyncedHp = heroEntity.hp;
      lastSyncedMaxHp = heroEntity.maxHp;
      lastSyncedRepairCharges = heroEntity.repairCharges;
      lastSyncedMaxRepairCharges = heroEntity.maxRepairCharges;
      lastSyncedHalfStamina = Math.round(safeStamina * 2);
      lastSyncedLocked = heroEntity.isStaminaLocked;
      lastSyncedLow = isLowNow;
      lastSyncedGrounded = heroEntity.grounded;
      lastSyncedJumping = isJumpingNow;
      lastSyncedAirBraking = isAirBrakingNow;
      lastSyncedWallSliding = isWallSlidingNow;
      lastSyncedMovementState = heroEntity.state;

      setHudStatus({
        fps: Math.round(loopRef.getFps()),
        tickCount: loopRef.getTickCount(),
        activeMode,
        regionId,
        paused: loopRef.isPaused(),
        activeHotbarSlot,
        displayWidth: latestMetrics.displayWidth,
        displayHeight: latestMetrics.displayHeight,
        integerScale: latestMetrics.integerScale,
        hp: safeHp,
        maxHp: safeMaxHp,
        repairCharges: safeRepairCharges,
        maxRepairCharges: safeMaxRepairCharges,
        stamina: safeStamina,
        maxStamina: safeMaxStamina,
        isStaminaLocked: heroEntity.isStaminaLocked,
        isLowStamina: isLowNow,
        grounded: heroEntity.grounded,
        isJumping: isJumpingNow,
        isAirBraking: isAirBrakingNow,
        isWallSliding: isWallSlidingNow,
        movementState: heroEntity.state,
      });
    };

    const renderHatAndReticleOverlay = (paused: boolean, elapsedSec: number): void => {
      if (!canvasCtx) {
        return;
      }
      const drawState = pixelCanvas.getLastDrawState();
      const hatSnap = hatPossession.getSnapshot();
      canvasCtx.save();
      canvasCtx.imageSmoothingEnabled = false;
      if (drawState.zoom !== 1) {
        canvasCtx.scale(drawState.zoom, drawState.zoom);
      }
      canvasCtx.translate(-drawState.drawX, -drawState.drawY);
      remoteInteractableRenderer.render(canvasCtx, {
        interactables: collectInteractableSnapshots(),
        hero: heroEntity,
        hat: hatSnap,
        inputManager,
        camera,
        paused,
        elapsedSec,
      });
      hatVisualEffects.renderWorldEffects(canvasCtx, {
        hero: heroEntity,
        hat: hatSnap,
        inputManager,
        camera,
        paused,
        elapsedSec,
      });
      if (hatSnap.state !== 'Ready') {
        pixelCanvas.getHeroSpriteRenderer().drawDetachedHat(
          canvasCtx,
          snapPixelCoord(hatSnap.x),
          snapPixelCoord(hatSnap.y),
          {
            facing: heroEntity.facing,
            spinAngleRad: hatSnap.spinAngleRad,
            showGlint: hatSnap.state === 'InFlight' || hatSnap.state === 'Returning',
          },
        );
      }
      canvasCtx.restore();
    };

    const gameLoop = createGameLoop({
      onUpdate: (dt) => {
        if (gameLoop.isPaused()) {
          return;
        }
        if (inputManager.isActionJustPressed('pause')) {
          gameLoop.pause('user');
          inputManager.clearBufferedAction();
          inputManager.endStep(0);
          return;
        }

        const hotbarRequest = inputManager.getHotbarJustPressedSlot();
        let slotChanged = false;
        if (hotbarRequest !== null && hotbarRequest !== activeHotbarSlot) {
          activeHotbarSlot = hotbarRequest;
          slotChanged = true;
        } else {
          const wheelSteps = inputManager.getWheelSteps();
          if (wheelSteps !== 0) {
            const nextSlot =
              (((activeHotbarSlot + wheelSteps) % HOTBAR_SLOT_COUNT) + HOTBAR_SLOT_COUNT) %
              HOTBAR_SLOT_COUNT;
            if (nextSlot !== activeHotbarSlot) {
              activeHotbarSlot = nextSlot;
              slotChanged = true;
            }
          }
        }

        if (movementJuice.consumeHitStopStep(dt)) {
          camera.update(heroEntity.getCameraTarget(), dt);
          inputManager.endStep(dt);
          if (slotChanged) {
            syncReactHud(gameLoop);
          }
          return;
        }

        const stepResult = playerController.update(inputManager, dt);
        if (!stepResult.hitStopActive) {
          const hatStep = hatPossession.update(inputManager, camera, dt);
          remoteInteractables.notifyHatDeflection(hatStep);
          hatVisualEffects.update(hatPossession.getSnapshot(), hatStep, dt);
          remoteInteractables.update(dt);
          remoteInteractableRenderer.update(dt);
          syncBarrierColliders();
          heroEntity.updateRenderState(dt);
        }
        const juiceResult = movementJuice.processPlayerStep(
          stepResult,
          playerController.getLastCollisionResult(),
          dt,
        );
        const padResult = stepResult.hitStopActive
          ? { activePadId: playground.getActivePadId(), recharging: false, staminaAdded: 0, unlockedStamina: false }
          : playground.step(heroEntity, dt, particlePool);
        particlePool.update(dt);
        camera.update(heroEntity.getCameraTarget(), dt);
        inputManager.endStep(dt);

        const didTakeoffJump = stepResult.didJump || stepResult.didBufferedJump;
        const currentHalfStamina = Math.round(heroEntity.stamina * 2);
        const currentLow = heroEntity.isLowStamina();
        const currentJumping =
          stepResult.isJumping || heroEntity.state === 'GroundJump';
        const currentAirBraking =
          stepResult.isAirBraking || heroEntity.state === 'AirBrake';
        const currentWallSliding =
          stepResult.isWallSliding || heroEntity.state === 'WallSlide';
        const hpOrChargesChanged =
          heroEntity.hp !== lastSyncedHp ||
          heroEntity.maxHp !== lastSyncedMaxHp ||
          heroEntity.repairCharges !== lastSyncedRepairCharges ||
          heroEntity.maxRepairCharges !== lastSyncedMaxRepairCharges;
        const stateOrLockChanged =
          heroEntity.isStaminaLocked !== lastSyncedLocked ||
          currentLow !== lastSyncedLow ||
          heroEntity.grounded !== lastSyncedGrounded ||
          currentJumping !== lastSyncedJumping ||
          currentAirBraking !== lastSyncedAirBraking ||
          currentWallSliding !== lastSyncedWallSliding ||
          heroEntity.state !== lastSyncedMovementState;
        const movementEventTriggered =
          didTakeoffJump ||
          stepResult.didCoyoteJump ||
          stepResult.didDropThrough ||
          stepResult.didEarlyReleaseCut ||
          stepResult.didWallBounce ||
          stepResult.landed ||
          padResult.unlockedStamina ||
          juiceResult.shakeAmplitudePx > 0;
        const staminaChanged = currentHalfStamina !== lastSyncedHalfStamina;
        const hitStaminaEdge =
          staminaChanged &&
          (heroEntity.stamina <= 0 || heroEntity.stamina >= heroEntity.maxStamina);
        if (
          slotChanged ||
          hpOrChargesChanged ||
          stateOrLockChanged ||
          movementEventTriggered ||
          hitStaminaEdge ||
          (staminaChanged && gameLoop.getTickCount() % 3 === 0)
        ) {
          syncReactHud(gameLoop);
        }
      },
      onRender: (_alpha, _fps, paused) => {
        if (paused) {
          if (inputManager.isActionJustPressed('pause')) {
            gameLoop.resume('user');
          }
          inputManager.endStep(0);
        }
        pixelCanvas.renderBaselineScene(
          gameLoop.getTickCount(),
          gameLoop.getElapsedSec(),
          camera,
          heroEntity,
        );
        renderHatAndReticleOverlay(paused, gameLoop.getElapsedSec());
      },
    });
    gameLoopRef.current = gameLoop;

    const unregisterQa = engineQaBridge.setSource({
      getFps: () => gameLoop.getFps(),
      getTickCount: () => gameLoop.getTickCount(),
      getActiveMode: () => activeMode,
      getRegionId: () => regionId,
      isPaused: () => gameLoop.isPaused(),
      getCanvasSize: () => pixelCanvas.getVirtualSize(),
      getPixelScale: () => latestMetrics.integerScale,
      getImageSmoothingEnabled: () => pixelCanvas.isImageSmoothingEnabled(),
      getCamera: () => camera.getSnapshot(),
      getPlayer: () => playerController.getSnapshot(),
      getHat: () => hatPossession.getQaSnapshot(),
      getWorldBounds: () => ({
        width: worldBounds.maxX - worldBounds.minX,
        height: worldBounds.maxY - worldBounds.minY,
        minX: worldBounds.minX,
        minY: worldBounds.minY,
        maxX: worldBounds.maxX,
        maxY: worldBounds.maxY,
      }),
      getRemoteInteractables: (): QaRemoteInteractableSnapshot[] => {
        const list: QaRemoteInteractableSnapshot[] = [];
        for (let i = 0; i < lowCrownInteractableIds.length; i += 1) {
          const snap = remoteInteractables.getById(lowCrownInteractableIds[i]);
          if (!snap) {
            continue;
          }
          list.push({
            id: snap.id,
            kind: snap.kind,
            active: snap.active,
            isAncientProtected: snap.isAncientProtected,
            lockReleased: snap.lockReleased,
            activationCount: snap.activationCount,
            blockedAttempts: snap.blockedAttempts,
            inRange: remoteInteractables.isInThrowRange(
              heroEntity.x,
              heroEntity.y,
              snap.id,
              HAT_MAX_RANGE,
            ),
          });
        }
        return list;
      },
      setStaminaForTest: (value: number) => {
        const next = playerController.setStaminaForTest(value);
        syncReactHud(gameLoop);
        return next;
      },
    });
    engineQaBridge.attachToWindow();

    const handleResize = (): void => {
      latestMetrics = pixelCanvas.resizeToViewport(
        window.innerWidth,
        window.innerHeight,
        'auto',
      );
      inputManager.setVirtualSize(VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
      syncReactHud(gameLoop);
    };

    window.addEventListener('resize', handleResize);
    const unsubPause = engineEventBus.on('engine:pauseChanged', () => {
      syncReactHud(gameLoop);
    });
    const unsubDamaged = engineEventBus.on('player:damaged', () => {
      syncReactHud(gameLoop);
    });
    const unsubHealed = engineEventBus.on('player:healed', () => {
      syncReactHud(gameLoop);
    });
    const hudTimer = window.setInterval(() => {
      syncReactHud(gameLoop);
    }, 250);

    pixelCanvas.renderBaselineScene(0, 0, camera, heroEntity);
    renderHatAndReticleOverlay(false, 0);
    syncReactHud(gameLoop);
    gameLoop.start();

    return () => {
      window.clearInterval(hudTimer);
      unsubPause();
      unsubDamaged();
      unsubHealed();
      window.removeEventListener('resize', handleResize);
      unregisterQa();
      gameLoop.destroy();
      gameLoopRef.current = null;
      remoteInteractableRenderer.destroy();
      remoteInteractables.clear();
      hatVisualEffects.clear();
      hatPossession.resetToReady();
      movementJuice.destroy();
      inputManager.destroy();
      inputManagerRef.current = null;
      particlePool.clear();
      pixelCanvas.setPlayground(null);
      pixelCanvas.setHero(null);
      pixelCanvas.setCamera(null);
      pixelCanvas.detachCanvas();
    };
  }, []);

  return (
    <main ref={shellRef} style={shellStyle} data-testid="app-shell">
      <div
        data-testid="canvas-stage"
        style={{
          position: 'relative',
          width: `${hudStatus.displayWidth}px`,
          height: `${hudStatus.displayHeight}px`,
          flexShrink: 0,
        }}
      >
        <canvas
          ref={canvasRef}
          data-testid="game-canvas"
          width={VIRTUAL_WIDTH}
          height={VIRTUAL_HEIGHT}
          onContextMenu={(event) => event.preventDefault()}
          style={{
            display: 'block',
            width: `${hudStatus.displayWidth}px`,
            height: `${hudStatus.displayHeight}px`,
            imageRendering: 'pixelated',
            backgroundColor: UI_PALETTE.bgDeepIndigo,
          }}
        />
        <div
          data-testid="ui-overlay"
          data-hotbar-slot={hudStatus.activeHotbarSlot + 1}
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            zIndex: UI_Z_LAYERS.hud,
          }}
        >
          <CoreHud
            fps={hudStatus.fps}
            regionId={hudStatus.regionId}
            paused={hudStatus.paused}
            integerScale={hudStatus.integerScale}
            hp={hudStatus.hp}
            maxHp={hudStatus.maxHp}
            repairCharges={hudStatus.repairCharges}
            maxRepairCharges={hudStatus.maxRepairCharges}
            stamina={hudStatus.stamina}
            maxStamina={hudStatus.maxStamina}
            isStaminaLocked={hudStatus.isStaminaLocked}
            isLowStamina={hudStatus.isLowStamina}
            grounded={hudStatus.grounded}
            isJumping={hudStatus.isJumping}
            isAirBraking={hudStatus.isAirBraking}
            isWallSliding={hudStatus.isWallSliding}
            movementState={hudStatus.movementState}
            fullscreenTargetRef={shellRef}
            onResume={handleResume}
          />
        </div>
      </div>
    </main>
  );
}

export default App;
