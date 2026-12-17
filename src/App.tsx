import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { ActiveMode, PlayerMovementState, RegionId } from './data/schemas';
import {
  HERO_DEFAULT_MAX_STAMINA,
  HERO_LOW_STAMINA_THRESHOLD,
  HERO_STAMINA_UNLOCK_THRESHOLD,
  LOW_CROWN_WORLD_HEIGHT,
  LOW_CROWN_WORLD_WIDTH,
  PixelCanvas,
  computeIntegerCanvasMetrics,
  createBoundsFromSize,
  createCamera,
  createDefaultLowCrownHero,
  createGameLoop,
  createInputManager,
  createPlayerController,
  engineEventBus,
  engineQaBridge,
} from './engine';
import type { InputManager } from './engine';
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

const badgeStyle: CSSProperties = {
  padding: '4px 8px',
  backgroundColor: 'rgba(33, 39, 68, 0.88)',
  border: `1px solid ${UI_PALETTE.panelBorder}`,
  color: UI_PALETTE.textPrimary,
  fontSize: '10px',
  lineHeight: 1.3,
  letterSpacing: '0.5px',
  textShadow: `1px 1px 0 ${UI_PALETTE.outlineIndigo}`,
};

const HOTBAR_SLOT_COUNT = 9;

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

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

  useEffect(() => {
    const canvasEl = canvasRef.current;
    if (!canvasEl) {
      return undefined;
    }

    const pixelCanvas = new PixelCanvas(canvasEl);
    const inputManager: InputManager = createInputManager({
      canvas: canvasEl,
      virtualWidth: VIRTUAL_WIDTH,
      virtualHeight: VIRTUAL_HEIGHT,
    });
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
    const camera = createCamera({
      viewportWidth: VIRTUAL_WIDTH,
      viewportHeight: VIRTUAL_HEIGHT,
      worldBounds,
    });
    camera.snapTo(heroEntity.getCameraTarget());
    pixelCanvas.setCamera(camera);
    pixelCanvas.setHero(heroEntity);

    let latestMetrics = pixelCanvas.resizeToViewport(
      window.innerWidth,
      window.innerHeight,
      'auto',
    );

    let lastSyncedHalfStamina = Math.round(heroEntity.stamina * 2);
    let lastSyncedLocked = heroEntity.isStaminaLocked;
    let lastSyncedLow = heroEntity.isLowStamina();
    let lastSyncedGrounded = heroEntity.grounded;
    let lastSyncedJumping = heroEntity.state === 'GroundJump';
    let lastSyncedAirBraking = heroEntity.state === 'AirBrake';
    let lastSyncedWallSliding = heroEntity.state === 'WallSlide';
    let lastSyncedMovementState = heroEntity.state;

    const syncReactHud = (loopRef: ReturnType<typeof createGameLoop>): void => {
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

    const gameLoop = createGameLoop({
      onUpdate: (dt) => {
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

        const stepResult = playerController.update(inputManager, dt);
        if (!stepResult.hitStopActive) {
          heroEntity.updateRenderState(dt);
        }
        const particlePool = pixelCanvas.getParticlePool();
        const didTakeoffJump = stepResult.didJump || stepResult.didBufferedJump;
        if (didTakeoffJump) {
          particlePool.emitHeroJumpTakeoffDust(heroEntity);
        } else if (stepResult.landed && !stepResult.didDropThrough) {
          particlePool.emitHeroLandingDust(heroEntity);
        }
        if (stepResult.didWallBounce) {
          particlePool.emitHeroWallBounceDust(
            heroEntity,
            stepResult.wallBounceDirection,
            stepResult.wallBounceContactX,
            stepResult.wallBounceContactY,
          );
          camera.triggerShake(2.5, 0.16);
        }
        particlePool.emitHeroThrusterExhaust(heroEntity, dt);
        particlePool.emitHeroAirBrakeMist(heroEntity, dt);
        particlePool.emitHeroWallSlideDust(heroEntity, dt);
        particlePool.emitHeroFootstepDust(heroEntity, dt);
        particlePool.update(dt);
        camera.update(heroEntity.getCameraTarget(), dt);
        inputManager.endStep(dt);

        const currentHalfStamina = Math.round(heroEntity.stamina * 2);
        const currentLow = heroEntity.isLowStamina();
        const currentJumping =
          stepResult.isJumping || heroEntity.state === 'GroundJump';
        const currentAirBraking =
          stepResult.isAirBraking || heroEntity.state === 'AirBrake';
        const currentWallSliding =
          stepResult.isWallSliding || heroEntity.state === 'WallSlide';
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
          stepResult.landed;
        const staminaChanged = currentHalfStamina !== lastSyncedHalfStamina;
        const hitStaminaEdge =
          staminaChanged &&
          (heroEntity.stamina <= 0 || heroEntity.stamina >= heroEntity.maxStamina);
        if (
          slotChanged ||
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
      },
    });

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
      getWorldBounds: () => ({
        width: worldBounds.maxX - worldBounds.minX,
        height: worldBounds.maxY - worldBounds.minY,
        minX: worldBounds.minX,
        minY: worldBounds.minY,
        maxX: worldBounds.maxX,
        maxY: worldBounds.maxY,
      }),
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
    const hudTimer = window.setInterval(() => {
      syncReactHud(gameLoop);
    }, 250);

    pixelCanvas.renderBaselineScene(0, 0, camera, heroEntity);
    syncReactHud(gameLoop);
    gameLoop.start();

    return () => {
      window.clearInterval(hudTimer);
      unsubPause();
      window.removeEventListener('resize', handleResize);
      unregisterQa();
      gameLoop.destroy();
      inputManager.destroy();
      pixelCanvas.getParticlePool().clear();
      pixelCanvas.setHero(null);
      pixelCanvas.setCamera(null);
      pixelCanvas.detachCanvas();
    };
  }, []);

  const safeStamina = Number.isFinite(hudStatus.stamina) ? Math.max(0, hudStatus.stamina) : 0;
  const safeMaxStamina =
    Number.isFinite(hudStatus.maxStamina) && hudStatus.maxStamina > 0
      ? hudStatus.maxStamina
      : HERO_DEFAULT_MAX_STAMINA;
  const staminaPercent = Math.max(
    0,
    Math.min(100, Math.round((safeStamina / safeMaxStamina) * 1000) / 10),
  );
  const lowThresholdPercent = Math.max(
    0,
    Math.min(100, (HERO_LOW_STAMINA_THRESHOLD / safeMaxStamina) * 100),
  );
  const unlockThresholdPercent = Math.max(
    0,
    Math.min(100, (HERO_STAMINA_UNLOCK_THRESHOLD / safeMaxStamina) * 100),
  );
  const staminaDisplayValue = Math.round(safeStamina);
  const maxStaminaDisplayValue = Math.round(safeMaxStamina);
  const isJumping = hudStatus.isJumping || hudStatus.movementState === 'GroundJump';
  const isAirBraking = hudStatus.isAirBraking || hudStatus.movementState === 'AirBrake';
  const isWallSliding = hudStatus.isWallSliding || hudStatus.movementState === 'WallSlide';
  const staminaLabel = hudStatus.isStaminaLocked
    ? isWallSliding
      ? 'LOCKED / WALL'
      : isJumping
        ? 'LOCKED / JUMP'
        : 'LOCKED'
    : isWallSliding
      ? 'WALL SLIDE'
      : isAirBraking
        ? 'AIR BRAKE'
        : isJumping
          ? 'JUMP'
          : hudStatus.grounded && safeStamina < safeMaxStamina
            ? 'RECHARGE'
            : 'THRUST';

  return (
    <main style={shellStyle} data-testid="app-shell">
      <style>{`
        @keyframes dwAmberPulse {
          0%, 100% {
            background-color: ${UI_PALETTE.warningAmber};
            opacity: 1;
          }
          50% {
            background-color: ${UI_PALETTE.dangerCoral};
            opacity: 0.72;
          }
        }
        @keyframes dwAmberBorderPulse {
          0%, 100% {
            border-color: ${UI_PALETTE.warningAmber};
          }
          50% {
            border-color: ${UI_PALETTE.dangerCoral};
          }
        }
        @keyframes dwWarnIconPulse {
          0%, 100% {
            transform: scale(1);
            opacity: 1;
          }
          50% {
            transform: scale(1.12);
            opacity: 0.65;
          }
        }
      `}</style>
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
          <div
            style={{
              position: 'absolute',
              top: '8px',
              left: '8px',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
              alignItems: 'flex-start',
            }}
          >
            <div style={badgeStyle} data-testid="engine-status-badge">
              <span>Drifting Warrior</span>
              {' | '}
              <span style={{ color: UI_PALETTE.panelHighlight }}>The Low Crown</span>
              {' | '}
              <span>{`${VIRTUAL_WIDTH}x${VIRTUAL_HEIGHT} (${hudStatus.integerScale}x)`}</span>
              {' | '}
              <span style={{ color: UI_PALETTE.accentGold }}>{`${hudStatus.fps} FPS`}</span>
              {hudStatus.paused ? (
                <>
                  {' | '}
                  <span style={{ color: UI_PALETTE.warningAmber }}>PAUSED</span>
                </>
              ) : null}
            </div>
            <div
              data-testid="stamina-hud"
              data-low-stamina={hudStatus.isLowStamina ? 'true' : 'false'}
              data-stamina-locked={hudStatus.isStaminaLocked ? 'true' : 'false'}
              data-grounded={hudStatus.grounded ? 'true' : 'false'}
              data-jumping={isJumping ? 'true' : 'false'}
              data-air-braking={isAirBraking ? 'true' : 'false'}
              data-wall-sliding={isWallSliding ? 'true' : 'false'}
              data-movement-state={hudStatus.movementState}
              data-warning-pulse={hudStatus.isLowStamina ? 'amber' : 'none'}
              style={{
                width: '164px',
                padding: '4px 6px',
                backgroundColor: 'rgba(33, 39, 68, 0.88)',
                border: `1px solid ${
                  hudStatus.isLowStamina ? UI_PALETTE.warningAmber : UI_PALETTE.panelBorder
                }`,
                animation: hudStatus.isLowStamina
                  ? 'dwAmberBorderPulse 0.65s ease-in-out infinite'
                  : 'none',
                boxShadow: `1px 1px 0 ${UI_PALETTE.outlineIndigo}`,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: '9px',
                  lineHeight: 1.2,
                  marginBottom: '3px',
                  textShadow: `1px 1px 0 ${UI_PALETTE.outlineIndigo}`,
                }}
              >
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    color: hudStatus.isLowStamina
                      ? UI_PALETTE.warningAmber
                      : UI_PALETTE.panelHighlight,
                  }}
                >
                  {hudStatus.isLowStamina ? (
                    <svg
                      data-testid="stamina-warning-icon"
                      width="10"
                      height="9"
                      viewBox="0 0 10 9"
                      aria-label="Low stamina warning"
                      style={{
                        display: 'block',
                        animation: 'dwWarnIconPulse 0.65s ease-in-out infinite',
                      }}
                    >
                      <polygon
                        points="5,0 10,9 0,9"
                        fill={UI_PALETTE.outlineIndigo}
                      />
                      <polygon
                        points="5,1.5 8.5,8 1.5,8"
                        fill={UI_PALETTE.warningAmber}
                      />
                      <rect x="4.5" y="3.5" width="1" height="2.5" fill={UI_PALETTE.outlineIndigo} />
                      <rect x="4.5" y="6.7" width="1" height="1" fill={UI_PALETTE.outlineIndigo} />
                    </svg>
                  ) : null}
                  <span>{staminaLabel}</span>
                </span>
                <span
                  style={{
                    color: hudStatus.isLowStamina
                      ? UI_PALETTE.accentGold
                      : UI_PALETTE.textPrimary,
                  }}
                >
                  {`${staminaDisplayValue}/${maxStaminaDisplayValue}`}
                </span>
              </div>
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  height: '7px',
                  backgroundColor: UI_PALETTE.outlineIndigo,
                  border: `1px solid ${UI_PALETTE.panelBorder}`,
                  boxSizing: 'border-box',
                  overflow: 'hidden',
                }}
              >
                <div
                  data-testid="stamina-bar-fill"
                  style={{
                    width: `${staminaPercent}%`,
                    height: '100%',
                    backgroundColor: hudStatus.isLowStamina
                      ? UI_PALETTE.warningAmber
                      : UI_PALETTE.staminaCyan,
                    borderTop: `1px solid ${
                      hudStatus.isLowStamina ? UI_PALETTE.accentGold : UI_PALETTE.panelHighlight
                    }`,
                    boxSizing: 'border-box',
                    animation: hudStatus.isLowStamina
                      ? 'dwAmberPulse 0.65s ease-in-out infinite'
                      : 'none',
                  }}
                />
                {hudStatus.isStaminaLocked ? (
                  <div
                    style={{
                      position: 'absolute',
                      top: 0,
                      bottom: 0,
                      left: `${unlockThresholdPercent}%`,
                      width: '1px',
                      backgroundColor: UI_PALETTE.panelHighlight,
                      opacity: 0.9,
                    }}
                  />
                ) : null}
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: `${lowThresholdPercent}%`,
                    width: '1px',
                    backgroundColor: UI_PALETTE.bgDeepIndigo,
                    opacity: 0.75,
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}

export default App;
