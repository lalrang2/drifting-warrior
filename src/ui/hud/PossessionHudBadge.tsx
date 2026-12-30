import type { CSSProperties } from 'react';
import type { PossessableArchetype } from '../../data/schemas';
import { UI_PALETTE } from '../theme';

export interface PossessionHudBadgeProps {
  active: boolean;
  archetype: PossessableArchetype | null;
  displayName?: string | null;
  abilityName: string | null;
  remainingSec: number;
  durationSec: number;
  vesselHp: number;
  vesselMaxHp: number;
  abilityCooldownRemainingSec: number;
  phaseCloaked?: boolean;
}

interface ArchetypeMeta {
  readonly title: string;
  readonly defaultAbility: string;
  readonly glyph: string;
  readonly accent: string;
}

const ARCHETYPE_META: Readonly<Record<PossessableArchetype, ArchetypeMeta>> = {
  CrusherOrb: {
    title: 'Crusher Orb',
    defaultAbility: 'Seismic Slam',
    glyph: '◆',
    accent: UI_PALETTE.warningAmber,
  },
  ScoutDrone: {
    title: 'Scout Drone',
    defaultAbility: 'Phase Cloak',
    glyph: '◈',
    accent: UI_PALETTE.staminaCyan,
  },
  ResonanceBot: {
    title: 'Resonance Bot',
    defaultAbility: 'Harmonic Pulse',
    glyph: '◎',
    accent: '#C77DFF',
  },
  ShieldSphere: {
    title: 'Shield Sphere',
    defaultAbility: 'Reflector Dome',
    glyph: '⬡',
    accent: UI_PALETTE.panelHighlight,
  },
  MagnetBot: {
    title: 'Magnet Bot',
    defaultAbility: 'Polarity Tether',
    glyph: '🧲',
    accent: UI_PALETTE.accentGold,
  },
  ThermalCore: {
    title: 'Thermal Core',
    defaultAbility: 'Solar Vent',
    glyph: '✦',
    accent: UI_PALETTE.dangerCoral,
  },
};

function safeNum(value: number, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clampPercent(numerator: number, denominator: number): number {
  if (denominator <= 0) {
    return 0;
  }
  const pct = (numerator / denominator) * 100;
  if (!Number.isFinite(pct)) {
    return 0;
  }
  return Math.max(0, Math.min(100, pct));
}

const containerStyle: CSSProperties = {
  position: 'absolute',
  top: 8,
  right: 8,
  minWidth: 186,
  maxWidth: 230,
  padding: '6px 8px',
  backgroundColor: 'rgba(33, 39, 68, 0.92)',
  border: `2px solid ${UI_PALETTE.outlineIndigo}`,
  boxShadow: `inset 0 0 0 1px ${UI_PALETTE.panelBorder}, 2px 2px 0 ${UI_PALETTE.outlineIndigo}`,
  color: UI_PALETTE.textPrimary,
  fontFamily: 'monospace',
  fontSize: 10,
  lineHeight: 1.25,
  textShadow: `1px 1px 0 ${UI_PALETTE.outlineIndigo}`,
  pointerEvents: 'none',
  boxSizing: 'border-box',
};

export function PossessionHudBadge({
  active,
  archetype,
  displayName,
  abilityName,
  remainingSec,
  durationSec,
  vesselHp,
  vesselMaxHp,
  abilityCooldownRemainingSec,
  phaseCloaked = false,
}: PossessionHudBadgeProps) {
  if (!active || !archetype) {
    return null;
  }

  const meta = ARCHETYPE_META[archetype];
  const safeDuration = Math.max(0.1, safeNum(durationSec, 10));
  const safeRemaining = Math.max(0, Math.min(safeDuration, safeNum(remainingSec, 0)));
  const timerPct = clampPercent(safeRemaining, safeDuration);
  const isLowTimer = safeRemaining < 2.5;

  const safeMaxHp = Math.max(1, Math.round(safeNum(vesselMaxHp, 1)));
  const safeHp = Math.max(0, Math.min(safeMaxHp, Math.round(safeNum(vesselHp, 0))));
  const hpPct = clampPercent(safeHp, safeMaxHp);

  const safeCooldown = Math.max(0, safeNum(abilityCooldownRemainingSec, 0));
  const resolvedName = displayName && displayName.length > 0 ? displayName : meta.title;
  const resolvedAbility = abilityName && abilityName.length > 0 ? abilityName : meta.defaultAbility;

  const abilityBadgeStatus = phaseCloaked
    ? 'CLOAKED'
    : safeCooldown <= 0.05
      ? 'READY'
      : `${safeCooldown.toFixed(1)}s`;
  const abilityBadgeColor = phaseCloaked
    ? UI_PALETTE.panelHighlight
    : safeCooldown <= 0.05
      ? UI_PALETTE.accentGold
      : UI_PALETTE.textMuted;

  return (
    <section
      data-testid="possession-hud-badge"
      data-archetype={archetype}
      data-cloaked={phaseCloaked ? 'true' : 'false'}
      style={containerStyle}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
          marginBottom: 4,
        }}
      >
        <span
          data-testid="possession-archetype"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            fontWeight: 700,
            fontSize: 11,
            color: meta.accent,
          }}
        >
          <span aria-hidden="true">{meta.glyph}</span>
          <span>{resolvedName}</span>
        </span>
        <span
          data-testid="possession-timer"
          style={{
            fontWeight: 700,
            color: isLowTimer ? UI_PALETTE.warningAmber : UI_PALETTE.staminaCyan,
          }}
        >
          {safeRemaining.toFixed(1)}s
        </span>
      </div>

      <div
        aria-label="Possession timer"
        style={{
          width: '100%',
          height: 5,
          backgroundColor: UI_PALETTE.bgDeepIndigo,
          border: `1px solid ${UI_PALETTE.outlineIndigo}`,
          marginBottom: 5,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${timerPct.toFixed(1)}%`,
            height: '100%',
            backgroundColor: isLowTimer ? UI_PALETTE.warningAmber : UI_PALETTE.staminaCyan,
          }}
        />
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
          marginBottom: 4,
        }}
      >
        <span style={{ color: UI_PALETTE.textMuted, fontSize: 9 }}>VESSEL HP</span>
        <span style={{ color: UI_PALETTE.textPrimary, fontSize: 9 }}>
          {safeHp}/{safeMaxHp}
        </span>
      </div>

      <div
        aria-label="Possessed vessel health"
        style={{
          width: '100%',
          height: 4,
          backgroundColor: UI_PALETTE.bgDeepIndigo,
          border: `1px solid ${UI_PALETTE.outlineIndigo}`,
          marginBottom: 5,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${hpPct.toFixed(1)}%`,
            height: '100%',
            backgroundColor: hpPct <= 30 ? UI_PALETTE.dangerCoral : UI_PALETTE.healthEmerald,
          }}
        />
      </div>

      <div
        data-testid="possession-ability-badge"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
          padding: '3px 5px',
          backgroundColor: UI_PALETTE.bgDeepIndigo,
          border: `1px solid ${phaseCloaked ? UI_PALETTE.panelHighlight : UI_PALETTE.panelBorder}`,
          marginBottom: 3,
        }}
      >
        <span style={{ color: UI_PALETTE.textPrimary, fontWeight: 700 }}>
          {resolvedAbility}
        </span>
        <span style={{ color: abilityBadgeColor, fontWeight: 700 }}>
          {abilityBadgeStatus}
        </span>
      </div>

      <div style={{ fontSize: 8, color: UI_PALETTE.textMuted }}>
        LMB/SPACE Ability · E/RMB Release
      </div>
    </section>
  );
}
