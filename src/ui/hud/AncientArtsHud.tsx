import type { CSSProperties, ReactElement } from 'react';
import {
  ANCIENT_ART_IDS,
  ANCIENT_ART_SPECS,
} from '../../engine/mechanics/AncientArts';
import type {
  AncientArtId,
  AncientArtSlotSnapshot,
  AncientArtsSnapshot,
} from '../../engine/mechanics/AncientArts';
import { UI_PALETTE, UI_Z_LAYERS } from '../theme';

export interface AncientArtsHudProps {
  readonly snapshot?: AncientArtsSnapshot | null;
  readonly slots?: readonly AncientArtSlotSnapshot[];
  readonly stamina?: number;
  readonly isStaminaLocked?: boolean;
  readonly keybindLabels?: Partial<Record<AncientArtId, string>>;
  readonly onActivateArt?: (artId: 2 | 3 | 4) => void;
  readonly compact?: boolean;
  readonly hideWhenAllLocked?: boolean;
  readonly showHeader?: boolean;
  readonly style?: CSSProperties;
}

const ARTS_HUD_PALETTE = {
  outline: '#1A1E33',
  panelBg: '#14182B',
  lockedBg: '#1D223B',
  lockedBorder: '#4F5D75',
  mutedText: '#9AA5C4',
  amberWarn: '#F4A261',
  amberBorder: '#E07A5F',
  activeGlow: '#FFF3B0',
  cooldownVeil: 'rgba(20, 24, 43, 0.78)',
  artAccent: {
    1: '#5CA4A9',
    2: '#C77DFF',
    3: '#56CFE1',
    4: '#FFD166',
  } as Readonly<Record<AncientArtId, string>>,
  artHighlight: {
    1: '#72EFDD',
    2: '#E0AAFF',
    3: '#CAF0F8',
    4: '#FFF3B0',
  } as Readonly<Record<AncientArtId, string>>,
} as const;

interface PixelIconCell {
  readonly x: number;
  readonly y: number;
  readonly fill: string;
}

const ART_ICON_GRIDS: Readonly<Record<AncientArtId, readonly string[]>> = {
  1: [
    '....OO....',
    '..OOHHOO..',
    'OOHGGGGHOO',
    'OMMHHHHMMO',
    'OMHMMMMHMO',
    'OSSSSSSSSO',
    '.OOGGGGOO.',
    '.OH.OO.HO.',
    '..O....O..',
    '..........',
  ],
  2: [
    '...OOOO...',
    '..OHGGHO..',
    '.OHMOOMHO.',
    'OHMO..OMHO',
    'OMO.HH.OMO',
    'OMO.HG.OMO',
    'OSMO..OMSO',
    '.OSMOOMSO.',
    '..OSSSSO..',
    '...OOOO...',
  ],
  3: [
    '....OOO...',
    '...OHHMO..',
    '.OOOHHHMO.',
    'OHCCHHHMMO',
    'OCCMMMMMSO',
    'OOSMMMMSSO',
    '.OOSSMMMO.',
    '...OSSMO..',
    '....OOO...',
    '..........',
  ],
  4: [
    '..OOOOOO..',
    '.OHGGGGHO.',
    'OHGGMMGGHO',
    'OGMMHHMMGO',
    'OGMHMMHMGO',
    'OGMMSSMMGO',
    '.OGSSSSGO.',
    '.OOGSSGOO.',
    '..OOGGOO..',
    '...OOOO...',
  ],
};

const ART_ICON_PALETTES: Readonly<
  Record<AncientArtId, Readonly<Record<string, string>>>
> = {
  1: {
    O: ARTS_HUD_PALETTE.outline,
    H: '#FFF3B0',
    G: '#FFD166',
    M: '#72EFDD',
    S: '#2E6F8E',
  },
  2: {
    O: ARTS_HUD_PALETTE.outline,
    H: '#F6E7CB',
    G: '#E0AAFF',
    M: '#C77DFF',
    S: '#7B4FA2',
  },
  3: {
    O: ARTS_HUD_PALETTE.outline,
    H: '#CAF0F8',
    C: '#72EFDD',
    M: '#56CFE1',
    S: '#2E6F8E',
  },
  4: {
    O: ARTS_HUD_PALETTE.outline,
    H: '#FFF3B0',
    G: '#FFD166',
    M: '#48CAE4',
    S: '#2B5B78',
  },
};

function compileIconCells(artId: AncientArtId): readonly PixelIconCell[] {
  const grid = ART_ICON_GRIDS[artId];
  const palette = ART_ICON_PALETTES[artId];
  const cells: PixelIconCell[] = [];
  for (let y = 0; y < grid.length; y += 1) {
    const row = grid[y];
    for (let x = 0; x < row.length; x += 1) {
      const token = row[x];
      if (token === '.') {
        continue;
      }
      const fill = palette[token];
      if (fill) {
        cells.push({ x, y, fill });
      }
    }
  }
  return cells;
}

const COMPILED_ART_ICONS: Readonly<Record<AncientArtId, readonly PixelIconCell[]>> = {
  1: compileIconCells(1),
  2: compileIconCells(2),
  3: compileIconCells(3),
  4: compileIconCells(4),
};

function sanitizeFinite(value: number | undefined, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function formatKeybindChip(hint: string): string {
  const trimmed = hint.trim();
  if (trimmed === 'Passive') {
    return 'PAS';
  }
  if (trimmed.startsWith('Key') && trimmed.length > 3) {
    return trimmed.slice(3).toUpperCase();
  }
  if (trimmed.startsWith('Digit') && trimmed.length > 5) {
    return trimmed.slice(5);
  }
  return trimmed.slice(0, 3).toUpperCase();
}

function formatCooldownText(sec: number): string {
  const safe = Math.max(0, sanitizeFinite(sec, 0));
  if (safe >= 9.5) {
    return `${Math.round(safe)}s`;
  }
  return `${safe.toFixed(1)}s`;
}

function createFallbackSlot(artId: AncientArtId): AncientArtSlotSnapshot {
  const spec = ANCIENT_ART_SPECS[artId];
  return {
    artId,
    name: spec.name,
    kind: spec.kind,
    unlockAct: spec.unlockAct,
    unlocked: false,
    keybindHint: spec.keybindHint,
    staminaCost: spec.staminaCost,
    cooldownSec: spec.cooldownSec,
    cooldownRemainingSec: 0,
    cooldownFraction: 0,
    activeRemainingSec: 0,
    active: false,
    readyToUse: false,
  };
}

function normalizeSlots(
  snapshot: AncientArtsSnapshot | null | undefined,
  slotsOverride: readonly AncientArtSlotSnapshot[] | undefined,
): AncientArtSlotSnapshot[] {
  const source = slotsOverride ?? snapshot?.slots ?? [];
  const byId = new Map<AncientArtId, AncientArtSlotSnapshot>();
  for (let i = 0; i < source.length; i += 1) {
    const slot = source[i];
    if (slot && (slot.artId === 1 || slot.artId === 2 || slot.artId === 3 || slot.artId === 4)) {
      byId.set(slot.artId, slot);
    }
  }
  return ANCIENT_ART_IDS.map((id) => byId.get(id) ?? createFallbackSlot(id));
}

function ArtPixelIcon({
  artId,
  sizePx,
  dimmed,
}: {
  readonly artId: AncientArtId;
  readonly sizePx: number;
  readonly dimmed: boolean;
}): ReactElement {
  const cells = COMPILED_ART_ICONS[artId];
  return (
    <svg
      width={sizePx}
      height={sizePx}
      viewBox="0 0 10 10"
      shapeRendering="crispEdges"
      aria-hidden="true"
      style={{
        display: 'block',
        opacity: dimmed ? 0.36 : 1,
      }}
    >
      {cells.map((cell, idx) => (
        <rect
          key={idx}
          x={cell.x}
          y={cell.y}
          width={1}
          height={1}
          fill={cell.fill}
        />
      ))}
    </svg>
  );
}

export function AncientArtsHud({
  snapshot,
  slots,
  stamina,
  isStaminaLocked,
  keybindLabels,
  onActivateArt,
  compact = false,
  hideWhenAllLocked = false,
  showHeader = false,
  style,
}: AncientArtsHudProps): ReactElement | null {
  const normalizedSlots = normalizeSlots(snapshot, slots);
  const unlockedCount = normalizedSlots.reduce(
    (count, slot) => count + (slot.unlocked ? 1 : 0),
    0,
  );

  if (hideWhenAllLocked && unlockedCount === 0) {
    return null;
  }

  const dpsMult = sanitizeFinite(snapshot?.dpsMultiplier, 1);
  const slotW = compact ? 24 : 28;
  const slotH = compact ? 26 : 30;
  const iconSize = compact ? 13 : 16;

  return (
    <div
      data-testid="ancient-arts-hud"
      data-unlocked-count={unlockedCount}
      data-dps-mult={dpsMult.toFixed(2)}
      style={{
        display: 'inline-flex',
        flexDirection: 'column',
        gap: '2px',
        fontFamily: 'monospace',
        pointerEvents: 'none',
        userSelect: 'none',
        zIndex: UI_Z_LAYERS.hud,
        ...style,
      }}
    >
      {showHeader ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '6px',
            padding: '1px 4px',
            backgroundColor: UI_PALETTE.bgDeepIndigo,
            border: `1px solid ${ARTS_HUD_PALETTE.lockedBorder}`,
            boxShadow: `0 1px 0 ${ARTS_HUD_PALETTE.outline}`,
            fontSize: '8px',
            lineHeight: '10px',
            color: UI_PALETTE.textPrimary,
            textShadow: `1px 1px 0 ${ARTS_HUD_PALETTE.outline}`,
          }}
        >
          <span>ARTS {unlockedCount}/4</span>
          <span style={{ color: '#FFD166' }}>x{dpsMult.toFixed(2)}</span>
        </div>
      ) : null}

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: compact ? '3px' : '4px',
          padding: compact ? '2px' : '3px',
          backgroundColor: ARTS_HUD_PALETTE.panelBg,
          border: `1px solid ${ARTS_HUD_PALETTE.lockedBorder}`,
          boxShadow: `0 0 0 1px ${ARTS_HUD_PALETTE.outline}`,
        }}
      >
        {normalizedSlots.map((slot) => {
          const spec = ANCIENT_ART_SPECS[slot.artId];
          const accent = ARTS_HUD_PALETTE.artAccent[slot.artId];
          const highlight = ARTS_HUD_PALETTE.artHighlight[slot.artId];
          const cooldownRem = Math.max(
            0,
            sanitizeFinite(slot.cooldownRemainingSec, 0),
          );
          const cooldownFrac = clamp01(sanitizeFinite(slot.cooldownFraction, 0));
          const activeRem = Math.max(0, sanitizeFinite(slot.activeRemainingSec, 0));
          const isOnCooldown = slot.unlocked && slot.kind === 'active' && cooldownRem > 0;
          const isActiveNow = slot.unlocked && slot.active;

          const hasLiveStaminaCheck =
            typeof stamina === 'number' && Number.isFinite(stamina);
          const enoughStamina = hasLiveStaminaCheck
            ? stamina >= spec.staminaCost
            : slot.readyToUse || isOnCooldown || slot.kind === 'passive';
          const staminaLockBlocked =
            Boolean(isStaminaLocked) && slot.artId !== 3;
          const readyNow =
            slot.unlocked &&
            (slot.kind === 'passive'
              ? true
              : !isOnCooldown &&
                (hasLiveStaminaCheck
                  ? enoughStamina && !staminaLockBlocked
                  : slot.readyToUse));
          const lowStaminaBlocked =
            slot.unlocked &&
            slot.kind === 'active' &&
            !isOnCooldown &&
            !readyNow;

          let borderColor: string = ARTS_HUD_PALETTE.lockedBorder;
          if (slot.unlocked) {
            if (isActiveNow) {
              borderColor = ARTS_HUD_PALETTE.activeGlow;
            } else if (lowStaminaBlocked) {
              borderColor = ARTS_HUD_PALETTE.amberBorder;
            } else if (isOnCooldown) {
              borderColor = ARTS_HUD_PALETTE.lockedBorder;
            } else {
              borderColor = accent;
            }
          }

          const keyChip =
            keybindLabels?.[slot.artId] ??
            formatKeybindChip(slot.keybindHint || spec.keybindHint);
          const bottomLabel = !slot.unlocked
            ? `A${spec.unlockAct}`
            : slot.kind === 'passive'
              ? `${Math.round(sanitizeFinite(snapshot?.maxStamina, 140))}`
              : isOnCooldown
                ? formatCooldownText(cooldownRem)
                : isActiveNow && activeRem > 0
                  ? formatCooldownText(activeRem)
                  : `${spec.staminaCost}`;

          const clickable =
            Boolean(onActivateArt) &&
            slot.unlocked &&
            slot.kind === 'active' &&
            readyNow;

          const slotStyle: CSSProperties = {
            position: 'relative',
            width: `${slotW}px`,
            height: `${slotH}px`,
            padding: 0,
            margin: 0,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: slot.unlocked
              ? ARTS_HUD_PALETTE.panelBg
              : ARTS_HUD_PALETTE.lockedBg,
            border: `1px solid ${borderColor}`,
            boxShadow: `inset 0 0 0 1px ${ARTS_HUD_PALETTE.outline}`,
            color: UI_PALETTE.textPrimary,
            fontFamily: 'monospace',
            cursor: clickable ? 'pointer' : 'default',
            pointerEvents: clickable ? 'auto' : 'none',
          };

          const content = (
            <>
              {isOnCooldown ? (
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    bottom: 0,
                    height: `${Math.round(cooldownFrac * 100)}%`,
                    backgroundColor: ARTS_HUD_PALETTE.cooldownVeil,
                    borderTop: `1px solid ${highlight}`,
                    pointerEvents: 'none',
                  }}
                />
              ) : null}

              {isActiveNow ? (
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    border: `1px solid ${highlight}`,
                    opacity: 0.7,
                    pointerEvents: 'none',
                  }}
                />
              ) : null}

              <span
                style={{
                  position: 'absolute',
                  top: '1px',
                  left: '2px',
                  fontSize: '8px',
                  lineHeight: '8px',
                  fontWeight: 700,
                  color: slot.unlocked
                    ? highlight
                    : ARTS_HUD_PALETTE.mutedText,
                  textShadow: `1px 1px 0 ${ARTS_HUD_PALETTE.outline}`,
                }}
              >
                {keyChip}
              </span>

              {slot.unlocked && slot.kind === 'passive' ? (
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    top: '2px',
                    right: '2px',
                    width: '3px',
                    height: '3px',
                    backgroundColor: highlight,
                    boxShadow: `0 0 0 1px ${ARTS_HUD_PALETTE.outline}`,
                  }}
                />
              ) : null}

              <div
                style={{
                  position: 'relative',
                  marginTop: '3px',
                  marginBottom: '4px',
                }}
              >
                <ArtPixelIcon
                  artId={slot.artId}
                  sizePx={iconSize}
                  dimmed={!slot.unlocked || isOnCooldown}
                />
              </div>

              <span
                style={{
                  position: 'absolute',
                  bottom: '1px',
                  left: 0,
                  right: 0,
                  textAlign: 'center',
                  fontSize: '8px',
                  lineHeight: '8px',
                  fontWeight: 700,
                  color: !slot.unlocked
                    ? ARTS_HUD_PALETTE.mutedText
                    : isActiveNow
                      ? ARTS_HUD_PALETTE.activeGlow
                      : isOnCooldown
                        ? UI_PALETTE.textPrimary
                        : lowStaminaBlocked
                          ? ARTS_HUD_PALETTE.amberWarn
                          : highlight,
                  textShadow: `1px 1px 0 ${ARTS_HUD_PALETTE.outline}`,
                }}
              >
                {bottomLabel}
              </span>
            </>
          );

          const commonProps = {
            'data-testid': `ancient-art-slot-${slot.artId}`,
            'data-art-id': slot.artId,
            'data-unlocked': slot.unlocked ? 'true' : 'false',
            'data-ready': readyNow ? 'true' : 'false',
            'data-active': isActiveNow ? 'true' : 'false',
            'data-cooldown': isOnCooldown ? cooldownRem.toFixed(1) : '0',
            title: `${spec.name} (${spec.keybindHint}) - ${spec.description}`,
            style: slotStyle,
          };

          if (clickable && onActivateArt && slot.artId !== 1) {
            const activeId = slot.artId as 2 | 3 | 4;
            return (
              <button
                key={slot.artId}
                type="button"
                aria-label={`${spec.name} (${keyChip})`}
                onMouseDown={(event) => event.stopPropagation()}
                onClick={() => onActivateArt(activeId)}
                {...commonProps}
              >
                {content}
              </button>
            );
          }

          return (
            <div key={slot.artId} {...commonProps}>
              {content}
            </div>
          );
        })}
      </div>
    </div>
  );
}
