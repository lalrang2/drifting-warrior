import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { ActiveMode, RegionId } from './data/schemas';
import {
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
  position: 'absolute',
  top: '8px',
  left: '8px',
  padding: '4px 8px',
  backgroundColor: 'rgba(33, 39, 68, 0.86)',
  border: `1px solid ${UI_PALETTE.panelBorder}`,
  color: UI_PALETTE.textPrimary,
  fontSize: '10px',
  lineHeight: 1.3,
  letterSpacing: '0.5px',
  textShadow: `1px 1px 0 ${UI_PALETTE.outlineIndigo}`,
  pointerEvents: 'none',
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

    const syncReactHud = (loopRef: ReturnType<typeof createGameLoop>): void => {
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
        if (hotbarRequest !== null && hotbarRequest !== activeHotbarSlot) {
          activeHotbarSlot = hotbarRequest;
          syncReactHud(gameLoop);
        } else {
          const wheelSteps = inputManager.getWheelSteps();
          if (wheelSteps !== 0) {
            const nextSlot =
              (((activeHotbarSlot + wheelSteps) % HOTBAR_SLOT_COUNT) + HOTBAR_SLOT_COUNT) %
              HOTBAR_SLOT_COUNT;
            if (nextSlot !== activeHotbarSlot) {
              activeHotbarSlot = nextSlot;
              syncReactHud(gameLoop);
            }
          }
        }

        playerController.update(inputManager, dt);
        heroEntity.updateRenderState(dt);
        pixelCanvas.getParticlePool().emitHeroThrusterExhaust(heroEntity, dt);
        pixelCanvas.getParticlePool().update(dt);
        camera.update(heroEntity.getCameraTarget(), dt);
        inputManager.endStep(dt);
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

  return (
    <main style={shellStyle} data-testid="app-shell">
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
        </div>
      </div>
    </main>
  );
}

export default App;
