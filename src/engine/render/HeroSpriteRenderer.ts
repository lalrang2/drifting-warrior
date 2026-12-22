import type { PlayerMovementState } from '../../data/schemas';
import { GROUND_JUMP_APEX_VY_THRESHOLD } from '../physics/GroundJumpLogic';

export const HERO_SPRITE_WIDTH = 24;
export const HERO_SPRITE_HEIGHT = 24;
export const HERO_BODY_WIDTH = 14;
export const HERO_BODY_HEIGHT = 14;
export const HERO_HAT_WIDTH = 18;
export const HERO_HAT_HEIGHT = 7;
export const HERO_NOZZLE_WIDTH = 4;
export const HERO_NOZZLE_HEIGHT = 4;

export type HeroFacing = 1 | -1;
export type HeroThrusterVisualMode = 'off' | 'thrust' | 'boost' | 'sputter';
export type HeroWalkStep = 0 | 1 | 2 | 3 | 4 | 5;
export type HeroJumpPose = 'none' | 'rise' | 'apex';
export type HeroSquashAnchor = 'center' | 'bottom';
export type HeroPixelGrid = Array<Array<string | null>>;

export interface HeroSpritePalette {
  outline: string;
  faceMask: string;
  hatLight: string;
  hatMid: string;
  hatShadow: string;
  hatBandLight: string;
  hatBandMid: string;
  hatBandShadow: string;
  bodyLight: string;
  bodyMid: string;
  bodyShadow: string;
  bodyDeep: string;
  scarfLight: string;
  scarfMid: string;
  scarfShadow: string;
  nozzleLight: string;
  nozzleMid: string;
  nozzleShadow: string;
  eyeGlow: string;
  eyeAmber: string;
  flameCore: string;
  flameGold: string;
  flameBoost: string;
  flameTip: string;
}

export const HERO_PALETTE: Readonly<HeroSpritePalette> = {
  outline: '#1A1E33',
  faceMask: '#212744',
  hatLight: '#F6E7CB',
  hatMid: '#D8C7A8',
  hatShadow: '#9E8C6C',
  hatBandLight: '#90E0EF',
  hatBandMid: '#5CA4A9',
  hatBandShadow: '#2D5D7B',
  bodyLight: '#90E0EF',
  bodyMid: '#48CAE4',
  bodyShadow: '#2D5D7B',
  bodyDeep: '#213B59',
  scarfLight: '#F2CC8F',
  scarfMid: '#E07A5F',
  scarfShadow: '#A44A3F',
  nozzleLight: '#A8B2D1',
  nozzleMid: '#4F5D75',
  nozzleShadow: '#343E54',
  eyeGlow: '#FFF3B0',
  eyeAmber: '#FFD166',
  flameCore: '#F6E7CB',
  flameGold: '#FFD166',
  flameBoost: '#48CAE4',
  flameTip: '#E07A5F',
};

export interface HeroSpriteFrameSpec {
  facing: HeroFacing;
  hasHat: boolean;
  bobOffsetY: 0 | 1;
  thrusterMode: HeroThrusterVisualMode;
  flamePulse: 0 | 1;
  hitFlash: boolean;
  walkStep?: HeroWalkStep;
  jumpPose?: HeroJumpPose;
  wallContactSide?: -1 | 0 | 1;
}

export interface HeroSpriteDrawOptions {
  facing?: HeroFacing;
  hasHat?: boolean;
  state?: PlayerMovementState;
  thrusterMode?: HeroThrusterVisualMode;
  lowStamina?: boolean;
  tickCount?: number;
  scaleX?: number;
  scaleY?: number;
  squashAnchor?: HeroSquashAnchor;
  tiltRad?: number;
  hitFlash?: boolean;
  vy?: number;
  jumpPose?: HeroJumpPose;
  wallContactSide?: -1 | 0 | 1;
}

export interface DetachedHatDrawOptions {
  facing?: HeroFacing;
  spinAngleRad?: number;
  hitFlash?: boolean;
  showGlint?: boolean;
}

const HAT_PATTERN: readonly string[] = [
  '......OOOOOO......',
  '.....O112233O.....',
  '....O11222233O....',
  '...OAAABBBBCCCO...',
  '.OO111122222233OO.',
  'O1122222222223333O',
  '.OOOOOOOOOOOOOOOO.',
];

const BODY_LEFT = 5;
const BODY_TOP = 8;
const HAT_LEFT = 3;
const HAT_TOP = 2;
const LEFT_NOZZLE_X = 2;
const RIGHT_NOZZLE_X = 18;
const NOZZLE_TOP = 16;
const HERO_FOOT_ANCHOR_Y = 10;

function setPixel(grid: HeroPixelGrid, x: number, y: number, color: string): void {
  if (x >= 0 && x < HERO_SPRITE_WIDTH && y >= 0 && y < HERO_SPRITE_HEIGHT) {
    grid[y][x] = color;
  }
}

function isInRoundBodyMask(rx: number, ry: number): boolean {
  if (rx < 0 || rx >= HERO_BODY_WIDTH || ry < 0 || ry >= HERO_BODY_HEIGHT) {
    return false;
  }
  const dx = rx - 6.5;
  const dy = ry - 6.5;
  return dx * dx + dy * dy <= 50.0;
}

function isBodyOutlineCell(rx: number, ry: number): boolean {
  return (
    !isInRoundBodyMask(rx - 1, ry) ||
    !isInRoundBodyMask(rx + 1, ry) ||
    !isInRoundBodyMask(rx, ry - 1) ||
    !isInRoundBodyMask(rx, ry + 1)
  );
}

function resolveHatTokenColor(token: string, palette: HeroSpritePalette): string | null {
  switch (token) {
    case 'O':
      return palette.outline;
    case '1':
      return palette.hatLight;
    case '2':
      return palette.hatMid;
    case '3':
      return palette.hatShadow;
    case 'A':
      return palette.hatBandLight;
    case 'B':
      return palette.hatBandMid;
    case 'C':
      return palette.hatBandShadow;
    default:
      return null;
  }
}

function resolveNozzlePortColor(
  mode: HeroThrusterVisualMode,
  pulse: 0 | 1,
  palette: HeroSpritePalette,
): string {
  if (mode === 'boost') {
    return pulse === 0 ? palette.flameBoost : palette.flameGold;
  }
  if (mode === 'thrust') {
    return palette.flameGold;
  }
  if (mode === 'sputter') {
    return palette.flameTip;
  }
  return palette.nozzleShadow;
}

function paintNozzle(
  grid: HeroPixelGrid,
  x0: number,
  y0: number,
  mode: HeroThrusterVisualMode,
  pulse: 0 | 1,
  palette: HeroSpritePalette,
): void {
  const port = resolveNozzlePortColor(mode, pulse, palette);
  for (let ny = 0; ny < HERO_NOZZLE_HEIGHT; ny += 1) {
    for (let nx = 0; nx < HERO_NOZZLE_WIDTH; nx += 1) {
      let color = palette.outline;
      if (ny === 1 && nx === 1) {
        color = palette.nozzleLight;
      } else if ((ny === 1 && nx === 2) || (ny === 2 && nx === 1)) {
        color = palette.nozzleMid;
      } else if (ny === 2 && nx === 2) {
        color = palette.nozzleShadow;
      } else if (ny === 3 && (nx === 1 || nx === 2)) {
        color = port;
      }
      setPixel(grid, x0 + nx, y0 + ny, color);
    }
  }
}

function paintNozzleFlame(
  grid: HeroPixelGrid,
  x0: number,
  y0: number,
  mode: HeroThrusterVisualMode,
  pulse: 0 | 1,
  palette: HeroSpritePalette,
): void {
  if (mode === 'off') {
    return;
  }
  if (mode === 'sputter') {
    if (pulse === 0) {
      setPixel(grid, x0 + 1, y0, palette.flameTip);
      setPixel(grid, x0 + 2, y0, palette.nozzleLight);
    } else {
      setPixel(grid, x0 + 1, y0, palette.nozzleMid);
    }
    return;
  }
  if (mode === 'boost') {
    setPixel(grid, x0 + 1, y0, palette.flameCore);
    setPixel(grid, x0 + 2, y0, palette.flameCore);
    setPixel(grid, x0, y0, palette.hatBandLight);
    setPixel(grid, x0 + 3, y0, palette.flameGold);
    setPixel(grid, x0 + 1, y0 + 1, palette.flameBoost);
    setPixel(grid, x0 + 2, y0 + 1, palette.flameGold);
    setPixel(grid, x0 + 1, y0 + 2, pulse === 0 ? palette.flameBoost : palette.hatBandLight);
    setPixel(grid, x0 + 2, y0 + 2, pulse === 0 ? palette.flameGold : palette.flameBoost);
    setPixel(grid, x0 + 1 + pulse, y0 + 3, palette.flameBoost);
    return;
  }
  setPixel(grid, x0 + 1, y0, palette.flameCore);
  setPixel(grid, x0 + 2, y0, palette.flameCore);
  setPixel(grid, x0 + 1, y0 + 1, palette.flameGold);
  setPixel(grid, x0 + 2, y0 + 1, palette.flameGold);
  if (pulse === 1) {
    setPixel(grid, x0 + 1, y0 + 2, palette.flameTip);
  } else {
    setPixel(grid, x0 + 2, y0 + 2, palette.flameTip);
  }
}

function paintBoot(
  grid: HeroPixelGrid,
  x0: number,
  y0: number,
  palette: HeroSpritePalette,
  hitFlash: boolean,
): void {
  const inner = hitFlash ? palette.hatLight : palette.nozzleMid;
  const cap = hitFlash ? palette.hatLight : palette.nozzleLight;
  setPixel(grid, x0, y0, cap);
  setPixel(grid, x0 + 1, y0, inner);
  setPixel(grid, x0, y0 + 1, palette.outline);
  setPixel(grid, x0 + 1, y0 + 1, palette.outline);
}

function paintWalkFeet(
  grid: HeroPixelGrid,
  spec: HeroSpriteFrameSpec,
  palette: HeroSpritePalette,
): void {
  const step = spec.walkStep ?? 0;
  if (step === 0) {
    return;
  }
  const footY = Math.min(22, BODY_TOP + spec.bobOffsetY + HERO_BODY_HEIGHT - 1);
  let frontX = 13;
  let backX = 9;
  if (step === 1 || step === 2) {
    frontX = 14;
    backX = 8;
  } else if (step === 3) {
    frontX = 12;
    backX = 10;
  } else if (step === 4 || step === 5) {
    frontX = 10;
    backX = 13;
  }
  if (spec.facing === -1) {
    frontX = HERO_SPRITE_WIDTH - 2 - frontX;
    backX = HERO_SPRITE_WIDTH - 2 - backX;
  }
  paintBoot(grid, backX, footY, palette, spec.hitFlash);
  paintBoot(grid, frontX, footY, palette, spec.hitFlash);
}

function paintJumpFeet(
  grid: HeroPixelGrid,
  spec: HeroSpriteFrameSpec,
  palette: HeroSpritePalette,
): void {
  const jumpPose = spec.jumpPose ?? 'none';
  if (jumpPose === 'none') {
    return;
  }
  let frontX = jumpPose === 'rise' ? 13 : 14;
  let backX = jumpPose === 'rise' ? 9 : 8;
  const frontY = jumpPose === 'rise' ? 20 : 22;
  const backY = jumpPose === 'rise' ? 21 : 22;
  if (spec.facing === -1) {
    frontX = HERO_SPRITE_WIDTH - 2 - frontX;
    backX = HERO_SPRITE_WIDTH - 2 - backX;
  }
  paintBoot(grid, backX, backY, palette, spec.hitFlash);
  paintBoot(grid, frontX, frontY, palette, spec.hitFlash);
}

function paintWallSlideBrace(
  grid: HeroPixelGrid,
  spec: HeroSpriteFrameSpec,
  palette: HeroSpritePalette,
): void {
  const side = spec.wallContactSide ?? 0;
  if (side === 0) {
    return;
  }
  const palmX = side === 1 ? 18 : 4;
  const handColor = spec.hitFlash ? palette.hatLight : palette.scarfLight;
  const cuffColor = spec.hitFlash ? palette.hatLight : palette.scarfMid;
  setPixel(grid, palmX, 13, palette.outline);
  setPixel(grid, palmX + (side === 1 ? 1 : -1), 13, palette.outline);
  setPixel(grid, palmX, 14, cuffColor);
  setPixel(grid, palmX + (side === 1 ? 1 : -1), 14, handColor);
  setPixel(grid, palmX, 15, palette.outline);
  setPixel(grid, palmX + (side === 1 ? 1 : -1), 15, palette.outline);

  const wallFootX = side === 1 ? 15 : 7;
  const trailFootX = side === 1 ? 9 : 13;
  paintBoot(grid, wallFootX, 20, palette, spec.hitFlash);
  paintBoot(grid, trailFootX, 22, palette, spec.hitFlash);
}

export function resolveHeroThrusterMode(state?: PlayerMovementState): HeroThrusterVisualMode {
  switch (state) {
    case 'AirborneBoost':
    case 'AirDash':
      return 'boost';
    case 'AirborneThrust':
    case 'AirborneDrift':
      return 'thrust';
    case 'StaminaFall':
      return 'sputter';
    default:
      return 'off';
  }
}

export function resolveHeroJumpPose(
  options: HeroSpriteDrawOptions,
  tickCount = 0,
): HeroJumpPose {
  if (options.state !== 'GroundJump') {
    return 'none';
  }
  if (options.jumpPose && options.jumpPose !== 'none') {
    return options.jumpPose;
  }
  if (typeof options.vy === 'number' && Number.isFinite(options.vy)) {
    return options.vy < -GROUND_JUMP_APEX_VY_THRESHOLD ? 'rise' : 'apex';
  }
  return Math.floor(tickCount / 10) % 2 === 0 ? 'rise' : 'apex';
}

export function buildHeroPixelGrid(
  spec: HeroSpriteFrameSpec,
  palette: HeroSpritePalette = HERO_PALETTE,
): HeroPixelGrid {
  const grid: HeroPixelGrid = Array.from({ length: HERO_SPRITE_HEIGHT }, () =>
    Array<string | null>(HERO_SPRITE_WIDTH).fill(null),
  );
  const jumpPose = spec.jumpPose ?? 'none';
  const bodyY = BODY_TOP + spec.bobOffsetY;
  const visorLeft = spec.facing === 1 ? 4 : 2;
  const visorRight = visorLeft + 7;
  const eyeLeftX = spec.facing === 1 ? 6 : 4;
  const eyeRightX = spec.facing === 1 ? 9 : 7;

  for (let ry = 0; ry < HERO_BODY_HEIGHT; ry += 1) {
    for (let rx = 0; rx < HERO_BODY_WIDTH; rx += 1) {
      if (!isInRoundBodyMask(rx, ry)) {
        continue;
      }
      let color: string;
      if (isBodyOutlineCell(rx, ry)) {
        color = palette.outline;
      } else if (
        ry >= 2 &&
        ry <= 5 &&
        rx >= visorLeft &&
        rx <= visorRight &&
        !((ry === 2 || ry === 5) && (rx === visorLeft || rx === visorRight))
      ) {
        if ((rx === eyeLeftX || rx === eyeRightX) && (ry === 3 || ry === 4)) {
          color = ry === 3 ? palette.eyeGlow : palette.eyeAmber;
        } else {
          color = palette.faceMask;
        }
      } else if (ry === 6 || ry === 7) {
        const scarfScore = rx * 0.7 + ry * 0.5;
        if (ry === 6 && scarfScore < 8.0) {
          color = palette.scarfLight;
        } else if (ry === 6 || rx < 5) {
          color = palette.scarfMid;
        } else {
          color = palette.scarfShadow;
        }
      } else {
        const lightDot = (rx - 6.5) * -0.7 - (ry - 6.5) * 0.7;
        if (lightDot > 2.2) {
          color = palette.bodyLight;
        } else if (lightDot > -1.4) {
          color = palette.bodyMid;
        } else if (lightDot > -4.6) {
          color = palette.bodyShadow;
        } else {
          color = palette.bodyDeep;
        }
      }
      if (spec.hitFlash && color !== palette.outline) {
        color = palette.hatLight;
      }
      setPixel(grid, BODY_LEFT + rx, bodyY + ry, color);
    }
  }

  paintWalkFeet(grid, spec, palette);
  paintJumpFeet(grid, spec, palette);

  const nozzleY = NOZZLE_TOP + spec.bobOffsetY;
  paintNozzle(grid, LEFT_NOZZLE_X, nozzleY, spec.thrusterMode, spec.flamePulse, palette);
  paintNozzle(grid, RIGHT_NOZZLE_X, nozzleY, spec.thrusterMode, spec.flamePulse, palette);
  paintNozzleFlame(grid, LEFT_NOZZLE_X, nozzleY + HERO_NOZZLE_HEIGHT, spec.thrusterMode, spec.flamePulse, palette);
  paintNozzleFlame(grid, RIGHT_NOZZLE_X, nozzleY + HERO_NOZZLE_HEIGHT, spec.thrusterMode, spec.flamePulse, palette);
  paintWallSlideBrace(grid, spec, palette);

  if (spec.hasHat) {
    const hatLift = jumpPose === 'rise' ? -1 : 0;
    const hatY = HAT_TOP + spec.bobOffsetY + hatLift;
    for (let hy = 0; hy < HERO_HAT_HEIGHT; hy += 1) {
      const row = HAT_PATTERN[hy];
      for (let hx = 0; hx < HERO_HAT_WIDTH; hx += 1) {
        const color = resolveHatTokenColor(row.charAt(hx), palette);
        if (color) {
          setPixel(
            grid,
            HAT_LEFT + hx,
            hatY + hy,
            spec.hitFlash && color !== palette.outline ? palette.hatLight : color,
          );
        }
      }
    }
  }

  return grid;
}

export class HeroSpriteRenderer {
  private readonly palette: HeroSpritePalette;
  private readonly frameCache = new Map<string, HTMLCanvasElement>();
  private readonly hatFrameCache = new Map<string, HTMLCanvasElement>();

  constructor(palette: HeroSpritePalette = HERO_PALETTE) {
    this.palette = { ...palette };
  }

  public getPalette(): HeroSpritePalette {
    return { ...this.palette };
  }

  public getCachedFrameCount(): number {
    return this.frameCache.size;
  }

  public warmDefaultFrames(): number {
    if (typeof document === 'undefined') {
      return 0;
    }
    const facings: readonly HeroFacing[] = [1, -1];
    const modes: readonly HeroThrusterVisualMode[] = ['off', 'thrust', 'boost', 'sputter'];
    const bobs: readonly (0 | 1)[] = [0, 1];
    const pulses: readonly (0 | 1)[] = [0, 1];
    const walkSteps: readonly HeroWalkStep[] = [0, 1, 2, 3, 4, 5];
    const jumpPoses: readonly HeroJumpPose[] = ['rise', 'apex'];
    const wallSides: readonly (-1 | 1)[] = [-1, 1];
    for (const facing of facings) {
      this.getHatFrameCanvas(facing, false);
      for (const thrusterMode of modes) {
        for (const bobOffsetY of bobs) {
          for (const flamePulse of pulses) {
            this.getFrameCanvas({
              facing,
              hasHat: true,
              bobOffsetY,
              thrusterMode,
              flamePulse,
              hitFlash: false,
              walkStep: 0,
              jumpPose: 'none',
              wallContactSide: 0,
            });
            if (bobOffsetY === 0) {
              this.getFrameCanvas({
                facing,
                hasHat: false,
                bobOffsetY: 0,
                thrusterMode,
                flamePulse,
                hitFlash: false,
                walkStep: 0,
                jumpPose: 'none',
                wallContactSide: 0,
              });
            }
          }
        }
      }
      for (const walkStep of walkSteps) {
        const walkBob: 0 | 1 = walkStep === 2 || walkStep === 5 ? 1 : 0;
        this.getFrameCanvas({
          facing,
          hasHat: true,
          bobOffsetY: walkBob,
          thrusterMode: 'off',
          flamePulse: 0,
          hitFlash: false,
          walkStep,
          jumpPose: 'none',
          wallContactSide: 0,
        });
      }
      for (const jumpPose of jumpPoses) {
        this.getFrameCanvas({
          facing,
          hasHat: true,
          bobOffsetY: jumpPose === 'apex' ? 1 : 0,
          thrusterMode: 'off',
          flamePulse: 0,
          hitFlash: false,
          walkStep: 0,
          jumpPose,
          wallContactSide: 0,
        });
      }
      for (const wallContactSide of wallSides) {
        this.getFrameCanvas({
          facing,
          hasHat: true,
          bobOffsetY: 0,
          thrusterMode: 'off',
          flamePulse: 0,
          hitFlash: false,
          walkStep: 0,
          jumpPose: 'none',
          wallContactSide,
        });
      }
    }
    return this.frameCache.size;
  }

  public getHatFrameCanvas(
    facing: HeroFacing = 1,
    hitFlash = false,
  ): HTMLCanvasElement | null {
    if (typeof document === 'undefined') {
      return null;
    }
    const key = `${facing}:${hitFlash ? 1 : 0}`;
    const cached = this.hatFrameCache.get(key);
    if (cached) {
      return cached;
    }
    const canvas = document.createElement('canvas');
    canvas.width = HERO_HAT_WIDTH;
    canvas.height = HERO_HAT_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return null;
    }
    ctx.imageSmoothingEnabled = false;
    for (let hy = 0; hy < HERO_HAT_HEIGHT; hy += 1) {
      const row = HAT_PATTERN[hy];
      for (let hx = 0; hx < HERO_HAT_WIDTH; hx += 1) {
        const color = resolveHatTokenColor(row.charAt(hx), this.palette);
        if (color) {
          const drawX = facing === -1 ? HERO_HAT_WIDTH - 1 - hx : hx;
          ctx.fillStyle =
            hitFlash && color !== this.palette.outline ? this.palette.hatLight : color;
          ctx.fillRect(drawX, hy, 1, 1);
        }
      }
    }
    this.hatFrameCache.set(key, canvas);
    return canvas;
  }

  public getFrameCanvas(spec: HeroSpriteFrameSpec): HTMLCanvasElement | null {
    if (typeof document === 'undefined') {
      return null;
    }
    const walkStep = spec.walkStep ?? 0;
    const jumpPose = spec.jumpPose ?? 'none';
    const wallSide = spec.wallContactSide ?? 0;
    const key = `${spec.facing}:${spec.hasHat ? 1 : 0}:${spec.bobOffsetY}:${spec.thrusterMode}:${spec.flamePulse}:${spec.hitFlash ? 1 : 0}:${walkStep}:${jumpPose}:${wallSide}`;
    const cached = this.frameCache.get(key);
    if (cached) {
      return cached;
    }
    const canvas = document.createElement('canvas');
    canvas.width = HERO_SPRITE_WIDTH;
    canvas.height = HERO_SPRITE_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return null;
    }
    ctx.imageSmoothingEnabled = false;
    const grid = buildHeroPixelGrid(spec, this.palette);
    for (let y = 0; y < HERO_SPRITE_HEIGHT; y += 1) {
      for (let x = 0; x < HERO_SPRITE_WIDTH; x += 1) {
        const color = grid[y][x];
        if (color) {
          ctx.fillStyle = color;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
    this.frameCache.set(key, canvas);
    return canvas;
  }

  public drawHero(
    ctx: CanvasRenderingContext2D,
    centerX: number,
    centerY: number,
    options: HeroSpriteDrawOptions = {},
  ): void {
    const tickCount = Math.max(0, Math.floor(options.tickCount ?? 0));
    let thrusterMode = options.thrusterMode ?? resolveHeroThrusterMode(options.state);
    if (
      options.lowStamina &&
      (thrusterMode === 'thrust' || thrusterMode === 'boost') &&
      tickCount % 6 < 2
    ) {
      thrusterMode = 'sputter';
    }
    const jumpPose = resolveHeroJumpPose(options, tickCount);
    const isWalking = options.state === 'GroundWalk' && thrusterMode === 'off';
    const walkStep: HeroWalkStep = isWalking
      ? ((Math.floor(tickCount / 6) % 6) as HeroWalkStep)
      : 0;
    const wallContactSide: -1 | 0 | 1 =
      options.state === 'WallSlide' ? (options.wallContactSide ?? 0) : 0;
    const bobDivisor =
      thrusterMode === 'boost'
        ? 4
        : thrusterMode === 'thrust'
          ? 5
          : thrusterMode === 'sputter'
            ? 6
            : 10;
    const pulseDivisor = thrusterMode === 'boost' ? 3 : 4;
    const bobCycle = Math.floor(tickCount / bobDivisor) % 4;
    const bobOffsetY: 0 | 1 =
      wallContactSide !== 0
        ? 0
        : jumpPose !== 'none'
          ? jumpPose === 'apex'
            ? 1
            : 0
          : isWalking
            ? walkStep === 2 || walkStep === 5
              ? 1
              : 0
            : bobCycle === 1 || bobCycle === 2
              ? 1
              : 0;
    const spec: HeroSpriteFrameSpec = {
      facing: options.facing ?? 1,
      hasHat: options.hasHat ?? true,
      bobOffsetY,
      thrusterMode,
      flamePulse: Math.floor(tickCount / pulseDivisor) % 2 === 0 ? 0 : 1,
      hitFlash: Boolean(options.hitFlash),
      walkStep,
      jumpPose,
      wallContactSide,
    };
    const frame = this.getFrameCanvas(spec);
    if (!frame) {
      return;
    }
    const snapX = Math.round(Number.isFinite(centerX) ? centerX : 0);
    const snapY = Math.round(Number.isFinite(centerY) ? centerY : 0);
    const scaleX = options.scaleX ?? 1;
    const scaleY = options.scaleY ?? 1;
    const tiltRad = options.tiltRad ?? 0;
    const squashAnchor = options.squashAnchor ?? 'center';
    const pivotY = squashAnchor === 'bottom' && tiltRad === 0 ? HERO_FOOT_ANCHOR_Y : 0;

    ctx.imageSmoothingEnabled = false;
    if (scaleX === 1 && scaleY === 1 && tiltRad === 0) {
      ctx.drawImage(frame, snapX - HERO_SPRITE_WIDTH / 2, snapY - HERO_SPRITE_HEIGHT / 2);
      return;
    }
    ctx.save();
    ctx.translate(snapX, snapY + pivotY);
    if (tiltRad !== 0) {
      ctx.rotate(tiltRad);
    }
    if (scaleX !== 1 || scaleY !== 1) {
      ctx.scale(scaleX, scaleY);
    }
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(frame, -HERO_SPRITE_WIDTH / 2, -HERO_SPRITE_HEIGHT / 2 - pivotY);
    ctx.restore();
  }

  public drawDetachedHat(
    ctx: CanvasRenderingContext2D,
    centerX: number,
    centerY: number,
    options: DetachedHatDrawOptions = {},
  ): void {
    const facing = options.facing ?? 1;
    const hatCanvas = this.getHatFrameCanvas(facing, Boolean(options.hitFlash));
    if (!hatCanvas) {
      return;
    }
    const snapX = Math.round(Number.isFinite(centerX) ? centerX : 0);
    const snapY = Math.round(Number.isFinite(centerY) ? centerY : 0);
    const rawCos =
      typeof options.spinAngleRad === 'number' && Number.isFinite(options.spinAngleRad)
        ? Math.cos(options.spinAngleRad)
        : 1;
    const flipSign = rawCos < 0 ? -1 : 1;
    const spinScaleX = Math.max(0.42, Math.abs(rawCos));

    ctx.imageSmoothingEnabled = false;
    if (options.showGlint) {
      const phase = Math.abs(rawCos) > 0.6;
      ctx.fillStyle = phase ? this.palette.hatBandLight : this.palette.flameGold;
      ctx.fillRect(snapX - flipSign * 9, snapY + 1, 2, 1);
      ctx.fillStyle = phase ? this.palette.flameGold : this.palette.hatBandLight;
      ctx.fillRect(snapX + flipSign * 7, snapY - 2, 1, 1);
    }

    ctx.save();
    ctx.translate(snapX, snapY);
    if (flipSign !== 1 || spinScaleX !== 1) {
      ctx.scale(flipSign * spinScaleX, 1);
    }
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      hatCanvas,
      -Math.floor(HERO_HAT_WIDTH / 2),
      -Math.floor(HERO_HAT_HEIGHT / 2),
    );
    ctx.restore();
  }
}

export function createHeroSpriteRenderer(
  palette?: HeroSpritePalette,
): HeroSpriteRenderer {
  return new HeroSpriteRenderer(palette);
}
