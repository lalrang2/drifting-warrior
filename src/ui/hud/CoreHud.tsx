import { useCallback, useEffect, useState } from 'react';
import type { CSSProperties, RefObject } from 'react';
import type { PlayerMovementState, RegionId } from '../../data/schemas';
import {
  HERO_DEFAULT_MAX_HP,
  HERO_DEFAULT_MAX_STAMINA,
  HERO_LOW_STAMINA_THRESHOLD,
  HERO_STAMINA_UNLOCK_THRESHOLD,
} from '../../engine';
import {
  UI_PALETTE,
  UI_Z_LAYERS,
  VIRTUAL_HEIGHT,
  VIRTUAL_WIDTH,
} from '../theme';

export interface CoreHudProps {
  fps: number;
  regionId: RegionId;
  paused: boolean;
  integerScale: number;
  hp: number;
  maxHp: number;
  repairCharges?: number;
  maxRepairCharges?: number;
  stamina: number;
  maxStamina: number;
  isStaminaLocked: boolean;
  isLowStamina: boolean;
  grounded: boolean;
  isJumping: boolean;
  isAirBraking: boolean;
  isWallSliding: boolean;
  movementState: PlayerMovementState;
  fullscreenTargetRef?: RefObject<HTMLElement | null>;
  onResume?: () => void;
  onFullscreenToggle?: () => void;
}

const REGION_TITLES: Record<RegionId, string> = {
  0: 'The Low Crown',
  1: 'Rootwater Basin',
  2: 'Spindle Heights',
  3: 'The Drowned Archive',
  4: 'Emberglass Reach',
  5: 'Hollow Meridian',
  6: 'Verdant Circuit',
  7: 'Aerie of Bells',
  8: 'Hall of Accord',
};

const panelBaseStyle: CSSProperties = {
  backgroundColor: 'rgba(33, 39, 68, 0.9)',
  border: `1px solid ${UI_PALETTE.panelBorder}`,
  boxShadow: `1px 1px 0 ${UI_PALETTE.outlineIndigo}`,
  color: UI_PALETTE.textPrimary,
  fontFamily: 'monospace',
  textShadow: `1px 1px 0 ${UI_PALETTE.outlineIndigo}`,
};

const pauseButtonStyle: CSSProperties = {
  width: '100%',
  padding: '6px 10px',
  backgroundColor: UI_PALETTE.bgDeepIndigo,
  border: `1px solid ${UI_PALETTE.panelHighlight}`,
  color: UI_PALETTE.textPrimary,
  fontFamily: 'monospace',
  fontSize: '10px',
  letterSpacing: '0.5px',
  cursor: 'pointer',
  textShadow: `1px 1px 0 ${UI_PALETTE.outlineIndigo}`,
};

function sanitizePositive(value: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : fallback;
}

function sanitizeNonNegative(value: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : 0;
}

function resolveMovementLabel(
  isStaminaLocked: boolean,
  isWallSliding: boolean,
  isAirBraking: boolean,
  isJumping: boolean,
  grounded: boolean,
  stamina: number,
  maxStamina: number,
): string {
  if (isStaminaLocked) {
    if (isWallSliding) return 'LOCKED / WALL';
    if (isJumping) return 'LOCKED / JUMP';
    return 'LOCKED';
  }
  if (isWallSliding) return 'WALL SLIDE';
  if (isAirBraking) return 'AIR BRAKE';
  if (isJumping) return 'JUMP';
  if (grounded && stamina < maxStamina) return 'RECHARGE';
  return 'THRUST';
}

export function CoreHud({
  fps,
  regionId,
  paused,
  integerScale,
  hp,
  maxHp,
  repairCharges = 3,
  maxRepairCharges = 3,
  stamina,
  maxStamina,
  isStaminaLocked,
  isLowStamina,
  grounded,
  isJumping,
  isAirBraking,
  isWallSliding,
  movementState,
  fullscreenTargetRef,
  onResume,
  onFullscreenToggle,
}: CoreHudProps) {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    typeof document !== 'undefined' && Boolean(document.fullscreenElement),
  );

  useEffect(() => {
    if (typeof document === 'undefined') {
      return undefined;
    }
    const syncFullscreen = (): void => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
    };
  }, []);

  const handleFullscreenClick = useCallback(() => {
    if (onFullscreenToggle) {
      onFullscreenToggle();
      return;
    }
    if (typeof document === 'undefined') {
      return;
    }
    if (document.fullscreenElement) {
      if (typeof document.exitFullscreen === 'function') {
        void document.exitFullscreen().catch(() => {});
      }
      return;
    }
    const target = fullscreenTargetRef?.current ?? document.documentElement;
    if (target && typeof target.requestFullscreen === 'function') {
      void target.requestFullscreen().catch(() => {});
    }
  }, [fullscreenTargetRef, onFullscreenToggle]);

  const safeFps = Math.max(0, Math.round(sanitizeNonNegative(fps)));
  const safeScale = Math.max(1, Math.round(sanitizePositive(integerScale, 1)));
  const regionName = REGION_TITLES[regionId] ?? REGION_TITLES[0];

  const safeMaxHp = sanitizePositive(maxHp, HERO_DEFAULT_MAX_HP);
  const safeHp = Math.min(safeMaxHp, sanitizeNonNegative(hp));
  const hpPercent = Math.max(0, Math.min(100, (safeHp / safeMaxHp) * 100));
  const isLowHp = hpPercent <= 30;
  const safeMaxCharges = Math.max(1, Math.floor(sanitizePositive(maxRepairCharges, 3)));
  const safeCharges = Math.min(safeMaxCharges, Math.floor(sanitizeNonNegative(repairCharges)));

  const safeMaxStamina = sanitizePositive(maxStamina, HERO_DEFAULT_MAX_STAMINA);
  const safeStamina = Math.min(safeMaxStamina, sanitizeNonNegative(stamina));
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
  const staminaLabel = resolveMovementLabel(
    isStaminaLocked,
    isWallSliding,
    isAirBraking,
    isJumping,
    grounded,
    safeStamina,
    safeMaxStamina,
  );

  return (
    <>
      <style>{`
        @keyframes dwAmberPulse {
          0%, 100% { background-color: ${UI_PALETTE.warningAmber}; opacity: 1; }
          50% { background-color: ${UI_PALETTE.dangerCoral}; opacity: 0.72; }
        }
        @keyframes dwAmberBorderPulse {
          0%, 100% { border-color: ${UI_PALETTE.warningAmber}; }
          50% { border-color: ${UI_PALETTE.dangerCoral}; }
        }
        @keyframes dwWarnIconPulse {
          0%, 100% { transform: scale(1); opacity: 1; }
          50% { transform: scale(1.12); opacity: 0.65; }
        }
      `}</style>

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
        <div
          data-testid="engine-status-badge"
          style={{
            ...panelBaseStyle,
            padding: '4px 8px',
            fontSize: '10px',
            lineHeight: 1.3,
            letterSpacing: '0.5px',
          }}
        >
          <span>Drifting Warrior</span>
          {' | '}
          <span style={{ color: UI_PALETTE.panelHighlight }}>{regionName}</span>
          {' | '}
          <span>{`${VIRTUAL_WIDTH}x${VIRTUAL_HEIGHT} (${safeScale}x)`}</span>
          {' | '}
          <span style={{ color: UI_PALETTE.accentGold }}>{`${safeFps} FPS`}</span>
          {paused ? (
            <>
              {' | '}
              <span style={{ color: UI_PALETTE.warningAmber }}>PAUSED</span>
            </>
          ) : null}
        </div>

        <div
          data-testid="hp-hud"
          data-low-hp={isLowHp ? 'true' : 'false'}
          style={{
            ...panelBaseStyle,
            width: '164px',
            padding: '4px 6px',
            borderColor: isLowHp ? UI_PALETTE.dangerCoral : UI_PALETTE.panelBorder,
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
            }}
          >
            <span style={{ color: isLowHp ? UI_PALETTE.dangerCoral : UI_PALETTE.healthEmerald }}>
              {`HP ${Math.round(safeHp)}/${Math.round(safeMaxHp)}`}
            </span>
            <span style={{ display: 'inline-flex', gap: '2px', alignItems: 'center' }}>
              {Array.from({ length: safeMaxCharges }, (_, idx) => (
                <span
                  key={idx}
                  style={{
                    width: '5px',
                    height: '5px',
                    display: 'inline-block',
                    backgroundColor:
                      idx < safeCharges ? UI_PALETTE.accentGold : UI_PALETTE.outlineIndigo,
                    border: `1px solid ${UI_PALETTE.panelBorder}`,
                  }}
                />
              ))}
            </span>
          </div>
          <div
            style={{
              width: '100%',
              height: '6px',
              backgroundColor: UI_PALETTE.outlineIndigo,
              border: `1px solid ${UI_PALETTE.panelBorder}`,
              boxSizing: 'border-box',
              overflow: 'hidden',
            }}
          >
            <div
              data-testid="hp-bar-fill"
              style={{
                width: `${hpPercent}%`,
                height: '100%',
                backgroundColor: isLowHp ? UI_PALETTE.dangerCoral : UI_PALETTE.healthEmerald,
                borderTop: `1px solid ${UI_PALETTE.textPrimary}`,
                boxSizing: 'border-box',
              }}
            />
          </div>
        </div>

        <div
          data-testid="stamina-hud"
          data-low-stamina={isLowStamina ? 'true' : 'false'}
          data-stamina-locked={isStaminaLocked ? 'true' : 'false'}
          data-grounded={grounded ? 'true' : 'false'}
          data-jumping={isJumping ? 'true' : 'false'}
          data-air-braking={isAirBraking ? 'true' : 'false'}
          data-wall-sliding={isWallSliding ? 'true' : 'false'}
          data-movement-state={movementState}
          data-warning-pulse={isLowStamina ? 'amber' : 'none'}
          style={{
            ...panelBaseStyle,
            width: '164px',
            padding: '4px 6px',
            borderColor: isLowStamina ? UI_PALETTE.warningAmber : UI_PALETTE.panelBorder,
            animation: isLowStamina
              ? 'dwAmberBorderPulse 0.65s ease-in-out infinite'
              : 'none',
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
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                color: isLowStamina ? UI_PALETTE.warningAmber : UI_PALETTE.panelHighlight,
              }}
            >
              {isLowStamina ? (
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
                  <polygon points="5,0 10,9 0,9" fill={UI_PALETTE.outlineIndigo} />
                  <polygon points="5,1.5 8.5,8 1.5,8" fill={UI_PALETTE.warningAmber} />
                  <rect x="4.5" y="3.5" width="1" height="2.5" fill={UI_PALETTE.outlineIndigo} />
                  <rect x="4.5" y="6.7" width="1" height="1" fill={UI_PALETTE.outlineIndigo} />
                </svg>
              ) : null}
              <span>{staminaLabel}</span>
            </span>
            <span style={{ color: isLowStamina ? UI_PALETTE.accentGold : UI_PALETTE.textPrimary }}>
              {`${Math.round(safeStamina)}/${Math.round(safeMaxStamina)}`}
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
                backgroundColor: isLowStamina ? UI_PALETTE.warningAmber : UI_PALETTE.staminaCyan,
                borderTop: `1px solid ${
                  isLowStamina ? UI_PALETTE.accentGold : UI_PALETTE.panelHighlight
                }`,
                boxSizing: 'border-box',
                animation: isLowStamina ? 'dwAmberPulse 0.65s ease-in-out infinite' : 'none',
              }}
            />
            {isStaminaLocked ? (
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

      {paused ? (
        <div
          data-testid="pause-overlay"
          role="dialog"
          aria-label="Game Paused"
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: UI_Z_LAYERS.pauseMenu,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(20, 24, 43, 0.76)',
            pointerEvents: 'auto',
          }}
        >
          <div
            style={{
              ...panelBaseStyle,
              width: '236px',
              padding: '12px',
              border: `2px solid ${UI_PALETTE.panelBorder}`,
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              alignItems: 'stretch',
            }}
          >
            <div style={{ textAlign: 'center' }}>
              <div
                style={{
                  fontSize: '12px',
                  color: UI_PALETTE.accentGold,
                  letterSpacing: '1px',
                }}
              >
                PAUSED
              </div>
              <div style={{ fontSize: '9px', color: UI_PALETTE.textMuted, marginTop: '2px' }}>
                {regionName}
              </div>
            </div>

            <button
              type="button"
              data-testid="pause-resume-btn"
              onClick={() => onResume?.()}
              style={pauseButtonStyle}
            >
              Resume (Esc)
            </button>

            <button
              type="button"
              data-testid="pause-fullscreen-btn"
              onClick={handleFullscreenClick}
              style={{
                ...pauseButtonStyle,
                borderColor: UI_PALETTE.panelBorder,
                color: UI_PALETTE.panelHighlight,
              }}
            >
              {isFullscreen ? 'Exit Fullscreen' : 'Toggle Fullscreen'}
            </button>

            <div
              style={{
                fontSize: '8px',
                color: UI_PALETTE.textMuted,
                textAlign: 'center',
                lineHeight: 1.4,
                borderTop: `1px solid ${UI_PALETTE.panelBorder}`,
                paddingTop: '6px',
              }}
            >
              WASD Flight/Walk | Space Jump/Boost | Shift Brake
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

export default CoreHud;
