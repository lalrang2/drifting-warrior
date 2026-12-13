import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { ActiveMode, RegionId } from './data/schemas';
import {
  PixelCanvas,
  computeIntegerCanvasMetrics,
  createGameLoop,
  engineEventBus,
  engineQaBridge,
} from './engine';
import { UI_PALETTE, UI_Z_LAYERS, VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from './ui/theme';

interface ShellHudStatus {
  fps: number;
  tickCount: number;
  activeMode: ActiveMode;
  regionId: RegionId;
  paused: boolean;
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
    const activeMode: ActiveMode = 'Story';
    const regionId: RegionId = 0;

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
        displayWidth: latestMetrics.displayWidth,
        displayHeight: latestMetrics.displayHeight,
        integerScale: latestMetrics.integerScale,
      });
    };

    const gameLoop = createGameLoop({
      onUpdate: () => {},
      onRender: () => {
        pixelCanvas.renderBaselineScene(
          gameLoop.getTickCount(),
          gameLoop.getElapsedSec(),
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
    });
    engineQaBridge.attachToWindow();

    const handleResize = (): void => {
      latestMetrics = pixelCanvas.resizeToViewport(
        window.innerWidth,
        window.innerHeight,
        'auto',
      );
      syncReactHud(gameLoop);
    };

    window.addEventListener('resize', handleResize);
    const unsubPause = engineEventBus.on('engine:pauseChanged', () => {
      syncReactHud(gameLoop);
    });
    const hudTimer = window.setInterval(() => {
      syncReactHud(gameLoop);
    }, 250);

    pixelCanvas.renderBaselineScene(0, 0);
    syncReactHud(gameLoop);
    gameLoop.start();

    return () => {
      window.clearInterval(hudTimer);
      unsubPause();
      window.removeEventListener('resize', handleResize);
      unregisterQa();
      gameLoop.destroy();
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
          </div>
        </div>
      </div>
    </main>
  );
}

export default App;
