import type { InputAction } from './InputBindings';

export const INPUT_BUFFER_WINDOW_MS = 120;
export const INPUT_BUFFER_WINDOW_SEC = INPUT_BUFFER_WINDOW_MS / 1000;

export const DEFAULT_BUFFERED_ACTIONS: readonly InputAction[] = [
  'jumpBoost',
  'hatThrow',
  'interact',
  'combatStrike',
  'primaryAction',
  'airDash',
  'resonancePulse',
  'shieldAura',
  'heal',
] as const;

export interface InputBufferOptions {
  bufferWindowMs?: number;
  bufferedActions?: readonly InputAction[];
  now?: () => number;
}

export interface InputBufferSnapshot {
  windowMs: number;
  active: Partial<Record<InputAction, number>>;
}

interface BufferedEntry {
  remainingMs: number;
  expiresAtWallMs: number;
}

function defaultNowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function sanitizePositiveMs(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return fallback;
  }
  return value;
}

export class InputBuffer {
  private bufferWindowMs: number;
  private readonly bufferableActions: Set<InputAction>;
  private readonly nowFn: () => number;
  private readonly entries = new Map<InputAction, BufferedEntry>();

  constructor(options: InputBufferOptions = {}) {
    this.bufferWindowMs = sanitizePositiveMs(
      options.bufferWindowMs,
      INPUT_BUFFER_WINDOW_MS,
    );
    this.bufferableActions = new Set<InputAction>(
      options.bufferedActions ?? DEFAULT_BUFFERED_ACTIONS,
    );
    this.nowFn = options.now ?? defaultNowMs;
  }

  public getBufferWindowMs(): number {
    return this.bufferWindowMs;
  }

  public setBufferWindowMs(ms: number): void {
    this.bufferWindowMs = sanitizePositiveMs(ms, INPUT_BUFFER_WINDOW_MS);
  }

  public isActionBufferable(action: InputAction): boolean {
    return this.bufferableActions.has(action);
  }

  public setActionBufferable(action: InputAction, enabled: boolean): void {
    if (enabled) {
      this.bufferableActions.add(action);
    } else {
      this.bufferableActions.delete(action);
      this.entries.delete(action);
    }
  }

  public getBufferedActionSet(): ReadonlySet<InputAction> {
    return this.bufferableActions;
  }

  public record(action: InputAction, customWindowMs?: number): void {
    const windowMs = sanitizePositiveMs(customWindowMs, this.bufferWindowMs);
    const now = this.nowFn();
    this.entries.set(action, {
      remainingMs: windowMs,
      expiresAtWallMs: now + windowMs,
    });
  }

  public recordIfBufferable(action: InputAction, customWindowMs?: number): boolean {
    if (!this.bufferableActions.has(action)) {
      return false;
    }
    this.record(action, customWindowMs);
    return true;
  }

  public getRemainingMs(action: InputAction): number {
    const entry = this.entries.get(action);
    if (!entry) {
      return 0;
    }
    const now = this.nowFn();
    const wallRemainingMs = entry.expiresAtWallMs - now;
    const remainingMs = Math.min(entry.remainingMs, wallRemainingMs);
    if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
      this.entries.delete(action);
      return 0;
    }
    return remainingMs;
  }

  public has(action: InputAction): boolean {
    return this.getRemainingMs(action) > 0;
  }

  public consume(action: InputAction): boolean {
    if (!this.has(action)) {
      return false;
    }
    this.entries.delete(action);
    return true;
  }

  public advance(dtSec: number): void {
    if (this.entries.size === 0) {
      return;
    }
    const safeDtSec =
      typeof dtSec === 'number' && Number.isFinite(dtSec) && dtSec > 0 ? dtSec : 0;
    const dtMs = safeDtSec * 1000;
    const now = this.nowFn();

    for (const [action, entry] of this.entries.entries()) {
      if (dtMs > 0) {
        entry.remainingMs -= dtMs;
        entry.expiresAtWallMs = Math.min(
          entry.expiresAtWallMs,
          now + entry.remainingMs,
        );
      }
      const effectiveRemaining = Math.min(
        entry.remainingMs,
        entry.expiresAtWallMs - now,
      );
      if (!Number.isFinite(effectiveRemaining) || effectiveRemaining <= 0) {
        this.entries.delete(action);
      }
    }
  }

  public clear(action?: InputAction): void {
    if (action !== undefined) {
      this.entries.delete(action);
      return;
    }
    this.entries.clear();
  }

  public getBufferedActions(): InputAction[] {
    const active: InputAction[] = [];
    for (const action of Array.from(this.entries.keys())) {
      if (this.has(action)) {
        active.push(action);
      }
    }
    return active;
  }

  public getSnapshot(): InputBufferSnapshot {
    const active: Partial<Record<InputAction, number>> = {};
    for (const action of Array.from(this.entries.keys())) {
      const remaining = this.getRemainingMs(action);
      if (remaining > 0) {
        active[action] = Math.round(remaining * 100) / 100;
      }
    }
    return {
      windowMs: this.bufferWindowMs,
      active,
    };
  }
}

export function createInputBuffer(options?: InputBufferOptions): InputBuffer {
  return new InputBuffer(options);
}
