export type MouseButtonToken = 'MouseLeft' | 'MouseMiddle' | 'MouseRight';
export type InputToken = MouseButtonToken | string;

export type InputAction =
  | 'moveLeft'
  | 'moveRight'
  | 'moveUp'
  | 'moveDown'
  | 'jumpBoost'
  | 'airBrake'
  | 'hatThrow'
  | 'primaryAction'
  | 'combatStrike'
  | 'interact'
  | 'heal'
  | 'resonancePulse'
  | 'airDash'
  | 'shieldAura'
  | 'hotbar1'
  | 'hotbar2'
  | 'hotbar3'
  | 'hotbar4'
  | 'hotbar5'
  | 'hotbar6'
  | 'hotbar7'
  | 'hotbar8'
  | 'hotbar9'
  | 'inventory'
  | 'minimap'
  | 'journal'
  | 'hints'
  | 'pause';

export type KeybindMap = Record<InputAction, InputToken[]>;

export const KEYBIND_STORAGE_KEY = 'dw_keybinds_v1';

export const INPUT_ACTIONS: readonly InputAction[] = [
  'moveLeft',
  'moveRight',
  'moveUp',
  'moveDown',
  'jumpBoost',
  'airBrake',
  'hatThrow',
  'primaryAction',
  'combatStrike',
  'interact',
  'heal',
  'resonancePulse',
  'airDash',
  'shieldAura',
  'hotbar1',
  'hotbar2',
  'hotbar3',
  'hotbar4',
  'hotbar5',
  'hotbar6',
  'hotbar7',
  'hotbar8',
  'hotbar9',
  'inventory',
  'minimap',
  'journal',
  'hints',
  'pause',
] as const;

export const HOTBAR_ACTIONS: readonly InputAction[] = [
  'hotbar1',
  'hotbar2',
  'hotbar3',
  'hotbar4',
  'hotbar5',
  'hotbar6',
  'hotbar7',
  'hotbar8',
  'hotbar9',
] as const;

export const PREVENT_DEFAULT_TOKENS: ReadonlySet<InputToken> = new Set([
  'Space',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'MouseRight',
]);

export const DEFAULT_KEYBINDS: Readonly<KeybindMap> = {
  moveLeft: ['KeyA', 'ArrowLeft'],
  moveRight: ['KeyD', 'ArrowRight'],
  moveUp: ['KeyW', 'ArrowUp'],
  moveDown: ['KeyS', 'ArrowDown'],
  jumpBoost: ['Space'],
  airBrake: ['ShiftLeft', 'ShiftRight'],
  hatThrow: ['MouseRight', 'KeyE'],
  primaryAction: ['MouseLeft'],
  combatStrike: ['KeyJ'],
  interact: ['KeyF'],
  heal: ['KeyQ'],
  resonancePulse: ['KeyR'],
  airDash: ['KeyC'],
  shieldAura: ['KeyV'],
  hotbar1: ['Digit1'],
  hotbar2: ['Digit2'],
  hotbar3: ['Digit3'],
  hotbar4: ['Digit4'],
  hotbar5: ['Digit5'],
  hotbar6: ['Digit6'],
  hotbar7: ['Digit7'],
  hotbar8: ['Digit8'],
  hotbar9: ['Digit9'],
  inventory: ['KeyI'],
  minimap: ['KeyM'],
  journal: ['KeyB'],
  hints: ['KeyH'],
  pause: ['Escape'],
};

export function cloneDefaultKeybinds(): KeybindMap {
  const cloned = {} as KeybindMap;
  for (const action of INPUT_ACTIONS) {
    cloned[action] = [...DEFAULT_KEYBINDS[action]];
  }
  return cloned;
}

export function resolveMouseButtonToken(button: number): MouseButtonToken | null {
  switch (button) {
    case 0:
      return 'MouseLeft';
    case 1:
      return 'MouseMiddle';
    case 2:
      return 'MouseRight';
    default:
      return null;
  }
}

export function resolveKeyToken(code: string, key?: string): InputToken | null {
  const trimmedCode = code.trim();
  if (trimmedCode.length > 0) {
    return trimmedCode;
  }
  if (!key) {
    return null;
  }
  if (key === ' ' || key === 'Spacebar') {
    return 'Space';
  }
  if (key === 'Shift') {
    return 'ShiftLeft';
  }
  if (key === 'Esc' || key === 'Escape') {
    return 'Escape';
  }
  if (
    key === 'ArrowUp' ||
    key === 'ArrowDown' ||
    key === 'ArrowLeft' ||
    key === 'ArrowRight'
  ) {
    return key;
  }
  if (/^[a-zA-Z]$/.test(key)) {
    return `Key${key.toUpperCase()}`;
  }
  if (/^[0-9]$/.test(key)) {
    return `Digit${key}`;
  }
  return null;
}

export function isPreventDefaultToken(token: InputToken): boolean {
  return PREVENT_DEFAULT_TOKENS.has(token);
}

function deduplicateTokens(tokens: readonly InputToken[]): InputToken[] {
  const result: InputToken[] = [];
  for (const rawToken of tokens) {
    if (typeof rawToken !== 'string') {
      continue;
    }
    const trimmed = rawToken.trim();
    if (trimmed.length > 0 && !result.includes(trimmed)) {
      result.push(trimmed);
    }
  }
  return result;
}

export function sanitizeKeybindMap(raw: unknown): KeybindMap {
  const base = cloneDefaultKeybinds();
  if (!raw || typeof raw !== 'object') {
    return base;
  }
  const record = raw as Record<string, unknown>;
  for (const action of INPUT_ACTIONS) {
    const candidate = record[action];
    if (!Array.isArray(candidate)) {
      continue;
    }
    const cleaned = deduplicateTokens(candidate as InputToken[]);
    if (cleaned.length > 0) {
      base[action] = cleaned;
    }
  }
  return base;
}

export function rebindActionToken(
  map: Readonly<KeybindMap>,
  action: InputAction,
  slotIndex: number,
  newToken: InputToken,
): KeybindMap {
  const normalized = newToken.trim();
  const next = sanitizeKeybindMap(map);
  if (normalized.length === 0) {
    return next;
  }

  const targetTokens = next[action];
  const safeIndex = Math.max(0, Math.min(slotIndex, Math.max(0, targetTokens.length - 1)));
  const previousToken = targetTokens[safeIndex] ?? DEFAULT_KEYBINDS[action][0];

  for (const otherAction of INPUT_ACTIONS) {
    if (otherAction === action) {
      continue;
    }
    const otherTokens = next[otherAction];
    const existingIdx = otherTokens.indexOf(normalized);
    if (existingIdx !== -1) {
      if (previousToken && previousToken !== normalized && !otherTokens.includes(previousToken)) {
        otherTokens[existingIdx] = previousToken;
      } else if (otherTokens.length > 1) {
        otherTokens.splice(existingIdx, 1);
      } else {
        otherTokens[existingIdx] = previousToken || DEFAULT_KEYBINDS[otherAction][0];
      }
      next[otherAction] = deduplicateTokens(otherTokens);
      if (next[otherAction].length === 0) {
        next[otherAction] = [...DEFAULT_KEYBINDS[otherAction]];
      }
    }
  }

  const updated = [...targetTokens];
  updated[safeIndex] = normalized;
  const cleaned = deduplicateTokens(updated);
  next[action] = cleaned.length > 0 ? cleaned : [...DEFAULT_KEYBINDS[action]];
  return next;
}

export function buildTokenActionLookup(map: Readonly<KeybindMap>): Map<InputToken, InputAction[]> {
  const lookup = new Map<InputToken, InputAction[]>();
  for (const action of INPUT_ACTIONS) {
    for (const token of map[action]) {
      const list = lookup.get(token);
      if (list) {
        if (!list.includes(action)) {
          list.push(action);
        }
      } else {
        lookup.set(token, [action]);
      }
    }
  }
  return lookup;
}

function getSafeStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function loadSavedKeybinds(
  storage?: Pick<Storage, 'getItem'> | null,
): KeybindMap {
  const target = storage === undefined ? getSafeStorage() : storage;
  if (!target) {
    return cloneDefaultKeybinds();
  }
  try {
    const raw = target.getItem(KEYBIND_STORAGE_KEY);
    if (!raw) {
      return cloneDefaultKeybinds();
    }
    return sanitizeKeybindMap(JSON.parse(raw) as unknown);
  } catch {
    return cloneDefaultKeybinds();
  }
}

export function saveKeybinds(
  map: Readonly<KeybindMap>,
  storage?: Pick<Storage, 'setItem'> | null,
): boolean {
  const target = storage === undefined ? getSafeStorage() : storage;
  if (!target) {
    return false;
  }
  try {
    target.setItem(KEYBIND_STORAGE_KEY, JSON.stringify(sanitizeKeybindMap(map)));
    return true;
  } catch {
    return false;
  }
}
