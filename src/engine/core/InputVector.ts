export const VECTOR_ZERO_EPSILON = 1e-6;
export const DEFAULT_ANALOG_DEADZONE = 0.15;

export interface Vector2 {
  x: number;
  y: number;
}

export interface InputVectorResult {
  x: number;
  y: number;
  rawX: number;
  rawY: number;
  magnitude: number;
  active: boolean;
}

export interface DigitalMoveInput {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
}

export interface ThrustVectorInput extends DigitalMoveInput {
  analogX?: number;
  analogY?: number;
  analogDeadzone?: number;
}

export function sanitizeAxis(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }
  return value === 0 ? 0 : value;
}

export function resolveDigitalAxes(input: DigitalMoveInput): Vector2 {
  const rawX = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const rawY = (input.down ? 1 : 0) - (input.up ? 1 : 0);
  return {
    x: rawX === 0 ? 0 : rawX,
    y: rawY === 0 ? 0 : rawY,
  };
}

export function normalizeVector2D(
  rawX: number,
  rawY: number,
): InputVectorResult {
  const cleanX = sanitizeAxis(rawX);
  const cleanY = sanitizeAxis(rawY);
  const magSq = cleanX * cleanX + cleanY * cleanY;

  if (
    !Number.isFinite(magSq) ||
    magSq <= VECTOR_ZERO_EPSILON * VECTOR_ZERO_EPSILON
  ) {
    return {
      x: 0,
      y: 0,
      rawX: cleanX,
      rawY: cleanY,
      magnitude: 0,
      active: false,
    };
  }

  const mag = Math.hypot(cleanX, cleanY);
  if (!Number.isFinite(mag) || mag <= VECTOR_ZERO_EPSILON) {
    return {
      x: 0,
      y: 0,
      rawX: cleanX,
      rawY: cleanY,
      magnitude: 0,
      active: false,
    };
  }

  const nx = cleanX / mag;
  const ny = cleanY / mag;
  if (!Number.isFinite(nx) || !Number.isFinite(ny)) {
    return {
      x: 0,
      y: 0,
      rawX: cleanX,
      rawY: cleanY,
      magnitude: 0,
      active: false,
    };
  }

  return {
    x: nx === 0 ? 0 : nx,
    y: ny === 0 ? 0 : ny,
    rawX: cleanX,
    rawY: cleanY,
    magnitude: 1,
    active: true,
  };
}

export function normalizeAnalogStick(
  rawX: number,
  rawY: number,
  deadzone = DEFAULT_ANALOG_DEADZONE,
): InputVectorResult {
  const cleanX = sanitizeAxis(rawX);
  const cleanY = sanitizeAxis(rawY);
  const safeDeadzone =
    typeof deadzone === 'number' && Number.isFinite(deadzone)
      ? Math.max(0, Math.min(0.95, deadzone))
      : DEFAULT_ANALOG_DEADZONE;

  const mag = Math.hypot(cleanX, cleanY);
  if (
    !Number.isFinite(mag) ||
    mag <= safeDeadzone ||
    mag <= VECTOR_ZERO_EPSILON
  ) {
    return {
      x: 0,
      y: 0,
      rawX: cleanX,
      rawY: cleanY,
      magnitude: 0,
      active: false,
    };
  }

  const rescaled = Math.min(1, (mag - safeDeadzone) / (1 - safeDeadzone));
  const dirX = cleanX / mag;
  const dirY = cleanY / mag;
  const x = dirX * rescaled;
  const y = dirY * rescaled;

  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(rescaled) ||
    rescaled <= VECTOR_ZERO_EPSILON
  ) {
    return {
      x: 0,
      y: 0,
      rawX: cleanX,
      rawY: cleanY,
      magnitude: 0,
      active: false,
    };
  }

  return {
    x: x === 0 ? 0 : x,
    y: y === 0 ? 0 : y,
    rawX: cleanX,
    rawY: cleanY,
    magnitude: rescaled,
    active: true,
  };
}

export function computeThrustVector(
  input: ThrustVectorInput,
): InputVectorResult {
  const digital = resolveDigitalAxes(input);
  const hasDigital = digital.x !== 0 || digital.y !== 0;
  const analog = normalizeAnalogStick(
    input.analogX ?? 0,
    input.analogY ?? 0,
    input.analogDeadzone ?? DEFAULT_ANALOG_DEADZONE,
  );

  if (!hasDigital && !analog.active) {
    return {
      x: 0,
      y: 0,
      rawX: 0,
      rawY: 0,
      magnitude: 0,
      active: false,
    };
  }

  if (hasDigital && !analog.active) {
    return normalizeVector2D(digital.x, digital.y);
  }

  if (!hasDigital && analog.active) {
    return analog;
  }

  return normalizeVector2D(digital.x + analog.x, digital.y + analog.y);
}

export function computeAimDirection(
  originX: number,
  originY: number,
  targetX: number,
  targetY: number,
  fallbackX = 1,
  fallbackY = 0,
): Vector2 {
  const dx = sanitizeAxis(targetX) - sanitizeAxis(originX);
  const dy = sanitizeAxis(targetY) - sanitizeAxis(originY);
  const normalized = normalizeVector2D(dx, dy);
  if (normalized.active) {
    return { x: normalized.x, y: normalized.y };
  }
  const fallback = normalizeVector2D(fallbackX, fallbackY);
  if (fallback.active) {
    return { x: fallback.x, y: fallback.y };
  }
  return { x: 1, y: 0 };
}
