export const VIRTUAL_WIDTH = 640;
export const VIRTUAL_HEIGHT = 360;
export const TILE_SIZE = 16;

export const UI_PALETTE = {
  bgDeepIndigo: '#14182B',
  outlineIndigo: '#1A1E33',
  panelSurface: '#212744',
  panelBorder: '#4F5D75',
  panelHighlight: '#90E0EF',
  textPrimary: '#F6E7CB',
  textMuted: '#A8B2D1',
  accentGold: '#FFD166',
  warningAmber: '#FF9F1C',
  dangerCoral: '#E07A5F',
  healthEmerald: '#6AB04C',
  staminaCyan: '#48CAE4',
} as const;

export const UI_Z_LAYERS = {
  hud: 10,
  touchControls: 20,
  narrativeOverlay: 30,
  modal: 40,
  pauseMenu: 50,
  cutscene: 60,
  orientationGuard: 70,
} as const;
