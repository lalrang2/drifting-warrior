import { VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from '../../ui/theme';
import type { Camera, CameraSnapshot } from './Camera';
import { FIXED_TIMESTEP_SEC } from './GameLoop';
import {
  HOTBAR_ACTIONS,
  INPUT_ACTIONS,
  buildTokenActionLookup,
  cloneDefaultKeybinds,
  isPreventDefaultToken,
  loadSavedKeybinds,
  rebindActionToken,
  resolveKeyToken,
  resolveMouseButtonToken,
  sanitizeKeybindMap,
  saveKeybinds,
} from './InputBindings';
import type { InputAction, InputToken, KeybindMap } from './InputBindings';
import { INPUT_BUFFER_WINDOW_MS, InputBuffer } from './InputBuffer';
import {
  DEFAULT_ANALOG_DEADZONE,
  computeAimDirection,
  computeThrustVector,
  resolveDigitalAxes,
  sanitizeAxis,
} from './InputVector';
import type { InputVectorResult, Vector2 } from './InputVector';

export interface PointerCoordinates {
  virtualX: number;
  virtualY: number;
  clientX: number;
  clientY: number;
  insideCanvas: boolean;
  hasMoved: boolean;
}

export interface InputSnapshot {
  heldTokens: InputToken[];
  heldActions: InputAction[];
  justPressedActions: InputAction[];
  justReleasedActions: InputAction[];
  bufferedActions: InputAction[];
  thrustVector: InputVectorResult;
  wheelDeltaX: number;
  wheelDeltaY: number;
  wheelSteps: number;
  pointer: PointerCoordinates;
  attached: boolean;
}

export interface InputManagerOptions {
  canvas?: HTMLCanvasElement | null;
  targetWindow?: Window | null;
  targetDocument?: Document | null;
  virtualWidth?: number;
  virtualHeight?: number;
  keybinds?: KeybindMap;
  autoAttach?: boolean;
  persistKeybinds?: boolean;
  bufferWindowMs?: number;
  bufferedActions?: readonly InputAction[];
  now?: () => number;
}

function clampCoord(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return value < min ? min : value > max ? max : value;
}

function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') {
    return false;
  }
  const candidate = target as { tagName?: unknown; isContentEditable?: unknown };
  if (candidate.isContentEditable === true) {
    return true;
  }
  if (typeof candidate.tagName === 'string') {
    const tag = candidate.tagName.toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }
  return false;
}

function normalizeWheelDeltaY(event: WheelEvent, virtualHeight: number): number {
  if (!Number.isFinite(event.deltaY)) {
    return 0;
  }
  if (event.deltaMode === 1) {
    return event.deltaY * 16;
  }
  if (event.deltaMode === 2) {
    return event.deltaY * virtualHeight;
  }
  return event.deltaY;
}

export class InputManager {
  private canvas: HTMLCanvasElement | null;
  private attachedCanvas: HTMLCanvasElement | null = null;
  private readonly targetWindow: Window | null;
  private readonly targetDocument: Document | null;
  private readonly persistKeybinds: boolean;
  private readonly inputBuffer: InputBuffer;

  private virtualWidth: number;
  private virtualHeight: number;
  private keybinds: KeybindMap;
  private tokenActionLookup: Map<InputToken, InputAction[]>;

  private readonly heldTokens = new Set<InputToken>();
  private readonly justPressedTokens = new Set<InputToken>();
  private readonly justReleasedTokens = new Set<InputToken>();

  private analogAxisX = 0;
  private analogAxisY = 0;
  private analogDeadzone = DEFAULT_ANALOG_DEADZONE;

  private wheelDeltaX = 0;
  private wheelDeltaY = 0;
  private wheelSteps = 0;

  private readonly pointer: PointerCoordinates;
  private attached = false;
  private windowListenersAttached = false;
  private documentListenersAttached = false;

  constructor(options: InputManagerOptions = {}) {
    this.canvas = options.canvas ?? null;
    this.targetWindow =
      options.targetWindow === undefined
        ? typeof window !== 'undefined'
          ? window
          : null
        : options.targetWindow;
    this.targetDocument =
      options.targetDocument === undefined
        ? typeof document !== 'undefined'
          ? document
          : null
        : options.targetDocument;
    this.virtualWidth =
      typeof options.virtualWidth === 'number' && options.virtualWidth > 0
        ? options.virtualWidth
        : VIRTUAL_WIDTH;
    this.virtualHeight =
      typeof options.virtualHeight === 'number' && options.virtualHeight > 0
        ? options.virtualHeight
        : VIRTUAL_HEIGHT;
    this.persistKeybinds = options.persistKeybinds ?? true;
    this.keybinds = options.keybinds
      ? sanitizeKeybindMap(options.keybinds)
      : loadSavedKeybinds();
    this.tokenActionLookup = buildTokenActionLookup(this.keybinds);
    this.inputBuffer = new InputBuffer({
      bufferWindowMs: options.bufferWindowMs ?? INPUT_BUFFER_WINDOW_MS,
      bufferedActions: options.bufferedActions,
      now: options.now,
    });

    this.pointer = {
      virtualX: this.virtualWidth * 0.5,
      virtualY: this.virtualHeight * 0.5,
      clientX: 0,
      clientY: 0,
      insideCanvas: false,
      hasMoved: false,
    };

    if (options.autoAttach ?? true) {
      this.attach(this.canvas);
    }
  }

  public attach(canvas?: HTMLCanvasElement | null): void {
    if (canvas !== undefined) {
      this.canvas = canvas;
    }
    this.attached = true;
    this.attachWindowListeners();
    this.attachDocumentListeners();
    if (this.canvas) {
      this.attachCanvasListeners(this.canvas);
    }
  }

  public detach(): void {
    this.detachCanvasListeners();
    this.detachDocumentListeners();
    this.detachWindowListeners();
    this.attached = false;
    this.clearHeldInputs(true);
  }

  public destroy(): void {
    this.detach();
    this.canvas = null;
  }

  public setCanvas(canvas: HTMLCanvasElement | null): void {
    if (this.attachedCanvas === canvas && this.canvas === canvas) {
      return;
    }
    this.detachCanvasListeners();
    this.canvas = canvas;
    if (this.attached && canvas) {
      this.attachCanvasListeners(canvas);
    }
  }

  public getCanvas(): HTMLCanvasElement | null {
    return this.canvas;
  }

  public isAttached(): boolean {
    return this.attached;
  }

  public setVirtualSize(width: number, height: number): void {
    if (Number.isFinite(width) && width > 0) {
      this.virtualWidth = width;
      this.pointer.virtualX = clampCoord(this.pointer.virtualX, 0, this.virtualWidth);
    }
    if (Number.isFinite(height) && height > 0) {
      this.virtualHeight = height;
      this.pointer.virtualY = clampCoord(this.pointer.virtualY, 0, this.virtualHeight);
    }
  }

  public getVirtualSize(): { width: number; height: number } {
    return {
      width: this.virtualWidth,
      height: this.virtualHeight,
    };
  }

  public getKeybinds(): KeybindMap {
    return sanitizeKeybindMap(this.keybinds);
  }

  public setKeybinds(map: KeybindMap, persist = this.persistKeybinds): void {
    this.keybinds = sanitizeKeybindMap(map);
    this.tokenActionLookup = buildTokenActionLookup(this.keybinds);
    if (persist) {
      saveKeybinds(this.keybinds);
    }
  }

  public rebindAction(
    action: InputAction,
    slotIndex: number,
    newToken: InputToken,
    persist = this.persistKeybinds,
  ): KeybindMap {
    const next = rebindActionToken(this.keybinds, action, slotIndex, newToken);
    this.setKeybinds(next, persist);
    return this.getKeybinds();
  }

  public resetKeybinds(persist = this.persistKeybinds): KeybindMap {
    const defaults = cloneDefaultKeybinds();
    this.setKeybinds(defaults, persist);
    return defaults;
  }

  public getActionsForToken(token: InputToken): readonly InputAction[] {
    return this.tokenActionLookup.get(token) ?? [];
  }

  public getInputBuffer(): InputBuffer {
    return this.inputBuffer;
  }

  public bufferAction(action: InputAction, customWindowMs?: number): void {
    this.inputBuffer.record(action, customWindowMs);
  }

  public isActionBuffered(action: InputAction): boolean {
    return this.inputBuffer.has(action);
  }

  public hasBufferedAction(action: InputAction): boolean {
    return this.inputBuffer.has(action);
  }

  public getBufferedActionRemainingMs(action: InputAction): number {
    return this.inputBuffer.getRemainingMs(action);
  }

  public consumeBufferedAction(action: InputAction): boolean {
    return this.inputBuffer.consume(action);
  }

  public clearBufferedAction(action?: InputAction): void {
    this.inputBuffer.clear(action);
  }

  public setAnalogMoveAxes(
    x: number,
    y: number,
    deadzone = this.analogDeadzone,
  ): void {
    this.analogAxisX = sanitizeAxis(x);
    this.analogAxisY = sanitizeAxis(y);
    if (typeof deadzone === 'number' && Number.isFinite(deadzone)) {
      this.analogDeadzone = Math.max(0, Math.min(0.95, deadzone));
    }
  }

  public clearAnalogMoveAxes(): void {
    this.analogAxisX = 0;
    this.analogAxisY = 0;
  }

  public getMoveAxes(): Vector2 {
    return resolveDigitalAxes({
      left: this.isActionHeld('moveLeft'),
      right: this.isActionHeld('moveRight'),
      up: this.isActionHeld('moveUp'),
      down: this.isActionHeld('moveDown'),
    });
  }

  public getThrustVector(): InputVectorResult {
    return computeThrustVector({
      left: this.isActionHeld('moveLeft'),
      right: this.isActionHeld('moveRight'),
      up: this.isActionHeld('moveUp'),
      down: this.isActionHeld('moveDown'),
      analogX: this.analogAxisX,
      analogY: this.analogAxisY,
      analogDeadzone: this.analogDeadzone,
    });
  }

  public getNormalizedThrustVector(): Vector2 {
    const thrust = this.getThrustVector();
    return { x: thrust.x, y: thrust.y };
  }

  public getAimDirection(
    originX: number,
    originY: number,
    fallbackX = 1,
    fallbackY = 0,
    camera?: Camera | CameraSnapshot,
  ): Vector2 {
    const target = camera
      ? this.getPointerWorld(camera)
      : { x: this.pointer.virtualX, y: this.pointer.virtualY };
    return computeAimDirection(
      originX,
      originY,
      target.x,
      target.y,
      fallbackX,
      fallbackY,
    );
  }

  public setTokenState(token: InputToken, pressed: boolean): void {
    if (pressed) {
      this.pressToken(token);
    } else {
      this.releaseToken(token);
    }
  }

  public isTokenHeld(token: InputToken): boolean {
    return this.heldTokens.has(token);
  }

  public isTokenJustPressed(token: InputToken): boolean {
    return this.justPressedTokens.has(token);
  }

  public isTokenJustReleased(token: InputToken): boolean {
    return this.justReleasedTokens.has(token);
  }

  public isActionHeld(action: InputAction): boolean {
    const tokens = this.keybinds[action];
    for (let i = 0; i < tokens.length; i += 1) {
      if (this.heldTokens.has(tokens[i])) {
        return true;
      }
    }
    return false;
  }

  public isActionJustPressed(action: InputAction): boolean {
    const tokens = this.keybinds[action];
    for (let i = 0; i < tokens.length; i += 1) {
      if (this.justPressedTokens.has(tokens[i])) {
        return true;
      }
    }
    return false;
  }

  public isActionJustReleased(action: InputAction): boolean {
    if (this.isActionHeld(action)) {
      return false;
    }
    const tokens = this.keybinds[action];
    for (let i = 0; i < tokens.length; i += 1) {
      if (this.justReleasedTokens.has(tokens[i])) {
        return true;
      }
    }
    return false;
  }

  public getHeldTokens(): InputToken[] {
    return Array.from(this.heldTokens);
  }

  public getHeldActions(): InputAction[] {
    return INPUT_ACTIONS.filter((action) => this.isActionHeld(action));
  }

  public getJustPressedActions(): InputAction[] {
    return INPUT_ACTIONS.filter((action) => this.isActionJustPressed(action));
  }

  public getJustReleasedActions(): InputAction[] {
    return INPUT_ACTIONS.filter((action) => this.isActionJustReleased(action));
  }

  public getBufferedActions(): InputAction[] {
    return this.inputBuffer.getBufferedActions();
  }

  public getHotbarJustPressedSlot(): number | null {
    for (let i = 0; i < HOTBAR_ACTIONS.length; i += 1) {
      if (this.isActionJustPressed(HOTBAR_ACTIONS[i])) {
        return i;
      }
    }
    return null;
  }

  public getWheelDeltaX(): number {
    return this.wheelDeltaX;
  }

  public getWheelDeltaY(): number {
    return this.wheelDeltaY;
  }

  public getWheelSteps(): number {
    return this.wheelSteps;
  }

  public getPointer(): PointerCoordinates {
    return { ...this.pointer };
  }

  public getPointerWorld(camera: Camera | CameraSnapshot): { x: number; y: number } {
    if (typeof (camera as Camera).screenToWorld === 'function') {
      return (camera as Camera).screenToWorld(this.pointer.virtualX, this.pointer.virtualY);
    }
    const snap = camera as CameraSnapshot;
    const zoom = Number.isFinite(snap.zoom) && snap.zoom > 0 ? snap.zoom : 1;
    const camX = Number.isFinite(snap.x) ? snap.x : 0;
    const camY = Number.isFinite(snap.y) ? snap.y : 0;
    return {
      x: this.pointer.virtualX / zoom + camX,
      y: this.pointer.virtualY / zoom + camY,
    };
  }

  public clearHeldInputs(clearStepTransitions = false): void {
    for (const token of this.heldTokens) {
      this.justReleasedTokens.add(token);
    }
    this.heldTokens.clear();
    this.justPressedTokens.clear();
    this.analogAxisX = 0;
    this.analogAxisY = 0;
    this.inputBuffer.clear();
    if (clearStepTransitions) {
      this.justReleasedTokens.clear();
    }
    this.wheelDeltaX = 0;
    this.wheelDeltaY = 0;
    this.wheelSteps = 0;
  }

  public endStep(dtSec: number = FIXED_TIMESTEP_SEC): void {
    this.justPressedTokens.clear();
    this.justReleasedTokens.clear();
    this.wheelDeltaX = 0;
    this.wheelDeltaY = 0;
    this.wheelSteps = 0;
    this.inputBuffer.advance(dtSec);
  }

  public endFrame(dtSec: number = FIXED_TIMESTEP_SEC): void {
    this.endStep(dtSec);
  }

  public getSnapshot(): InputSnapshot {
    return {
      heldTokens: this.getHeldTokens(),
      heldActions: this.getHeldActions(),
      justPressedActions: this.getJustPressedActions(),
      justReleasedActions: this.getJustReleasedActions(),
      bufferedActions: this.getBufferedActions(),
      thrustVector: this.getThrustVector(),
      wheelDeltaX: this.wheelDeltaX,
      wheelDeltaY: this.wheelDeltaY,
      wheelSteps: this.wheelSteps,
      pointer: this.getPointer(),
      attached: this.attached,
    };
  }

  private pressToken(token: InputToken): void {
    if (!this.heldTokens.has(token)) {
      this.heldTokens.add(token);
      this.justPressedTokens.add(token);
      const actions = this.tokenActionLookup.get(token);
      if (actions) {
        for (let i = 0; i < actions.length; i += 1) {
          this.inputBuffer.recordIfBufferable(actions[i]);
        }
      }
    }
  }

  private releaseToken(token: InputToken): void {
    if (this.heldTokens.delete(token)) {
      this.justReleasedTokens.add(token);
    }
  }

  private updatePointerCoords(clientX: number, clientY: number): void {
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) {
      return;
    }
    const canvas = this.canvas;
    if (!canvas) {
      this.pointer.clientX = clientX;
      this.pointer.clientY = clientY;
      this.pointer.virtualX = clampCoord(clientX, 0, this.virtualWidth);
      this.pointer.virtualY = clampCoord(clientY, 0, this.virtualHeight);
      this.pointer.insideCanvas = false;
      this.pointer.hasMoved = true;
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const width = rect.width > 0 ? rect.width : canvas.width || this.virtualWidth;
    const height = rect.height > 0 ? rect.height : canvas.height || this.virtualHeight;
    const rawVx = ((clientX - rect.left) / width) * this.virtualWidth;
    const rawVy = ((clientY - rect.top) / height) * this.virtualHeight;
    const inside =
      rawVx >= 0 &&
      rawVx <= this.virtualWidth &&
      rawVy >= 0 &&
      rawVy <= this.virtualHeight;

    this.pointer.clientX = clientX;
    this.pointer.clientY = clientY;
    this.pointer.virtualX = clampCoord(rawVx, 0, this.virtualWidth);
    this.pointer.virtualY = clampCoord(rawVy, 0, this.virtualHeight);
    this.pointer.insideCanvas = inside;
    this.pointer.hasMoved = true;
  }

  private attachWindowListeners(): void {
    if (this.windowListenersAttached) {
      return;
    }
    const win = this.targetWindow;
    const keyTarget = win ?? this.targetDocument;
    if (keyTarget) {
      keyTarget.addEventListener('keydown', this.onKeyDown as EventListener);
      keyTarget.addEventListener('keyup', this.onKeyUp as EventListener);
    }
    if (win) {
      win.addEventListener('blur', this.onWindowBlur);
      win.addEventListener('mouseup', this.onWindowMouseUp);
      win.addEventListener('pointerup', this.onWindowPointerUp);
      win.addEventListener('pointercancel', this.onWindowPointerCancel);
      win.addEventListener('mousemove', this.onWindowMouseMove);
      win.addEventListener('pointermove', this.onWindowPointerMove);
    }
    this.windowListenersAttached = Boolean(win || keyTarget);
  }

  private detachWindowListeners(): void {
    if (!this.windowListenersAttached) {
      return;
    }
    const win = this.targetWindow;
    const keyTarget = win ?? this.targetDocument;
    if (keyTarget) {
      keyTarget.removeEventListener('keydown', this.onKeyDown as EventListener);
      keyTarget.removeEventListener('keyup', this.onKeyUp as EventListener);
    }
    if (win) {
      win.removeEventListener('blur', this.onWindowBlur);
      win.removeEventListener('mouseup', this.onWindowMouseUp);
      win.removeEventListener('pointerup', this.onWindowPointerUp);
      win.removeEventListener('pointercancel', this.onWindowPointerCancel);
      win.removeEventListener('mousemove', this.onWindowMouseMove);
      win.removeEventListener('pointermove', this.onWindowPointerMove);
    }
    this.windowListenersAttached = false;
  }

  private attachDocumentListeners(): void {
    if (this.documentListenersAttached || !this.targetDocument) {
      return;
    }
    this.targetDocument.addEventListener('visibilitychange', this.onVisibilityChange);
    this.targetDocument.addEventListener('focusin', this.onFocusIn);
    this.documentListenersAttached = true;
  }

  private detachDocumentListeners(): void {
    if (!this.documentListenersAttached || !this.targetDocument) {
      return;
    }
    this.targetDocument.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.targetDocument.removeEventListener('focusin', this.onFocusIn);
    this.documentListenersAttached = false;
  }

  private attachCanvasListeners(canvas: HTMLCanvasElement): void {
    if (this.attachedCanvas === canvas) {
      return;
    }
    this.detachCanvasListeners();
    canvas.addEventListener('contextmenu', this.onCanvasContextMenu);
    canvas.addEventListener('mousedown', this.onCanvasMouseDown);
    canvas.addEventListener('pointerdown', this.onCanvasPointerDown);
    canvas.addEventListener('mousemove', this.onCanvasMouseMove);
    canvas.addEventListener('pointermove', this.onCanvasPointerMove);
    canvas.addEventListener('mouseleave', this.onCanvasLeave);
    canvas.addEventListener('pointerleave', this.onCanvasLeave);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.attachedCanvas = canvas;
  }

  private detachCanvasListeners(): void {
    const canvas = this.attachedCanvas;
    if (!canvas) {
      return;
    }
    canvas.removeEventListener('contextmenu', this.onCanvasContextMenu);
    canvas.removeEventListener('mousedown', this.onCanvasMouseDown);
    canvas.removeEventListener('pointerdown', this.onCanvasPointerDown);
    canvas.removeEventListener('mousemove', this.onCanvasMouseMove);
    canvas.removeEventListener('pointermove', this.onCanvasPointerMove);
    canvas.removeEventListener('mouseleave', this.onCanvasLeave);
    canvas.removeEventListener('pointerleave', this.onCanvasLeave);
    canvas.removeEventListener('wheel', this.onWheel);
    this.attachedCanvas = null;
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    if (isEditableEventTarget(event.target)) {
      return;
    }
    const token = resolveKeyToken(event.code, event.key);
    if (!token) {
      return;
    }
    if (isPreventDefaultToken(token)) {
      event.preventDefault();
    }
    if (event.repeat) {
      return;
    }
    this.pressToken(token);
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    const token = resolveKeyToken(event.code, event.key);
    if (!token) {
      return;
    }
    if (!isEditableEventTarget(event.target) && isPreventDefaultToken(token)) {
      event.preventDefault();
    }
    this.releaseToken(token);
  };

  private readonly onCanvasContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
  };

  private readonly onCanvasMouseDown = (event: MouseEvent): void => {
    const token = resolveMouseButtonToken(event.button);
    if (!token) {
      return;
    }
    this.updatePointerCoords(event.clientX, event.clientY);
    if (token === 'MouseRight' || token === 'MouseMiddle') {
      event.preventDefault();
    }
    this.pressToken(token);
  };

  private readonly onCanvasPointerDown = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') {
      return;
    }
    const token = resolveMouseButtonToken(event.button);
    if (!token) {
      return;
    }
    this.updatePointerCoords(event.clientX, event.clientY);
    if (token === 'MouseRight' || token === 'MouseMiddle') {
      event.preventDefault();
    }
    this.pressToken(token);
  };

  private readonly onWindowMouseUp = (event: MouseEvent): void => {
    const token = resolveMouseButtonToken(event.button);
    if (!token) {
      return;
    }
    this.updatePointerCoords(event.clientX, event.clientY);
    this.releaseToken(token);
  };

  private readonly onWindowPointerUp = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') {
      return;
    }
    const token = resolveMouseButtonToken(event.button);
    if (!token) {
      return;
    }
    this.updatePointerCoords(event.clientX, event.clientY);
    this.releaseToken(token);
  };

  private readonly onWindowPointerCancel = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') {
      return;
    }
    this.releaseToken('MouseLeft');
    this.releaseToken('MouseMiddle');
    this.releaseToken('MouseRight');
  };

  private readonly onCanvasMouseMove = (event: MouseEvent): void => {
    this.updatePointerCoords(event.clientX, event.clientY);
  };

  private readonly onCanvasPointerMove = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') {
      return;
    }
    this.updatePointerCoords(event.clientX, event.clientY);
  };

  private readonly onWindowMouseMove = (event: MouseEvent): void => {
    this.updatePointerCoords(event.clientX, event.clientY);
  };

  private readonly onWindowPointerMove = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') {
      return;
    }
    this.updatePointerCoords(event.clientX, event.clientY);
  };

  private readonly onCanvasLeave = (): void => {
    this.pointer.insideCanvas = false;
  };

  private readonly onWheel = (event: WheelEvent): void => {
    if (!event.ctrlKey) {
      event.preventDefault();
    }
    const normalizedY = normalizeWheelDeltaY(event, this.virtualHeight);
    const rawX = Number.isFinite(event.deltaX) ? event.deltaX : 0;
    this.wheelDeltaX += rawX;
    this.wheelDeltaY += normalizedY;
    if (normalizedY > 0) {
      this.wheelSteps += 1;
    } else if (normalizedY < 0) {
      this.wheelSteps -= 1;
    }
    this.updatePointerCoords(event.clientX, event.clientY);
  };

  private readonly onWindowBlur = (): void => {
    this.clearHeldInputs();
  };

  private readonly onVisibilityChange = (): void => {
    if (this.targetDocument && this.targetDocument.visibilityState === 'hidden') {
      this.clearHeldInputs();
    }
  };

  private readonly onFocusIn = (event: FocusEvent): void => {
    if (isEditableEventTarget(event.target)) {
      this.clearHeldInputs();
    }
  };
}

export function createInputManager(options?: InputManagerOptions): InputManager {
  return new InputManager(options);
}
