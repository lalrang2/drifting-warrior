export {
  CAMERA_ARENA_BLEND_SEC,
  CAMERA_DEADZONE_HEIGHT,
  CAMERA_DEADZONE_WIDTH,
  CAMERA_DEFAULT_ZOOM,
  CAMERA_FOLLOW_DAMPING,
  CAMERA_LOOKAHEAD_FACTOR_X,
  CAMERA_LOOKAHEAD_FACTOR_Y,
  CAMERA_LOOKAHEAD_MAX_X,
  CAMERA_LOOKAHEAD_MAX_Y,
  CAMERA_LOOKAHEAD_SMOOTH_RATE,
  CAMERA_MAX_ZOOM,
  CAMERA_MIN_ZOOM,
  CAMERA_ZOOM_SMOOTH_RATE,
  Camera,
  clampValue,
  createBoundsFromSize,
  createCamera,
  sanitizeNumber,
} from './core/Camera';
export type {
  CameraBounds,
  CameraOptions,
  CameraSnapshot,
  CameraTarget,
} from './core/Camera';
export {
  EventBus,
  TypedEventBus,
  createEventBus,
  engineEventBus,
} from './core/EventBus';
export type {
  AnyEventHandler,
  EngineEventMap,
  EventHandler,
  PauseReason,
  UnsubscribeFn,
} from './core/EventBus';
export {
  FIXED_TIMESTEP_SEC,
  GameLoop,
  MAX_FRAME_DELTA_SEC,
  MAX_STEPS_PER_FRAME,
  createGameLoop,
} from './core/GameLoop';
export type {
  FixedUpdateCallback,
  GameLoopOptions,
  GameLoopSnapshot,
  RenderCallback,
} from './core/GameLoop';
export {
  DEFAULT_KEYBINDS,
  HOTBAR_ACTIONS,
  INPUT_ACTIONS,
  KEYBIND_STORAGE_KEY,
  PREVENT_DEFAULT_TOKENS,
  buildTokenActionLookup,
  cloneDefaultKeybinds,
  isPreventDefaultToken,
  loadSavedKeybinds,
  rebindActionToken,
  resolveKeyToken,
  resolveMouseButtonToken,
  sanitizeKeybindMap,
  saveKeybinds,
} from './core/InputBindings';
export type {
  InputAction,
  InputToken,
  KeybindMap,
  MouseButtonToken,
} from './core/InputBindings';
export {
  DEFAULT_BUFFERED_ACTIONS,
  INPUT_BUFFER_WINDOW_MS,
  INPUT_BUFFER_WINDOW_SEC,
  InputBuffer,
  createInputBuffer,
} from './core/InputBuffer';
export type {
  InputBufferOptions,
  InputBufferSnapshot,
} from './core/InputBuffer';
export {
  InputManager,
  createInputManager,
} from './core/InputManager';
export type {
  InputManagerOptions,
  InputSnapshot,
  PointerCoordinates,
} from './core/InputManager';
export {
  DEFAULT_ANALOG_DEADZONE,
  VECTOR_ZERO_EPSILON,
  computeAimDirection,
  computeThrustVector,
  normalizeAnalogStick,
  normalizeVector2D,
  resolveDigitalAxes,
  sanitizeAxis,
} from './core/InputVector';
export type {
  DigitalMoveInput,
  InputVectorResult,
  ThrustVectorInput,
  Vector2,
} from './core/InputVector';
export {
  QaBridge,
  attachQaBridge,
  engineQaBridge,
} from './core/QaBridge';
export type {
  DwQaApi,
  QaCameraSnapshot,
  QaHatSnapshot,
  QaPlayerSnapshot,
  QaSnapshot,
  QaSnapshotSource,
  QaWorldBounds,
} from './core/QaBridge';
export {
  HERO_DEFAULT_MAX_HP,
  HERO_DEFAULT_MAX_REPAIR_CHARGES,
  HERO_DEFAULT_MAX_STAMINA,
  HERO_DROP_THROUGH_DURATION_SEC,
  HERO_HITBOX_HALF_HEIGHT,
  HERO_HITBOX_HALF_WIDTH,
  HERO_HITBOX_HEIGHT,
  HERO_HITBOX_WIDTH,
  HERO_LOW_STAMINA_THRESHOLD,
  HERO_SPAWN_CLEARANCE_PX,
  HERO_SPRITE_OFFSET_Y,
  HERO_SQUASH_RECOVER_SEC,
  HERO_STAMINA_UNLOCK_THRESHOLD,
  HeroEntity,
  LOW_CROWN_FLOOR_TOP_Y,
  LOW_CROWN_GROUND_PAD,
  LOW_CROWN_SOLID_PADS,
  LOW_CROWN_SPAWN_PAD,
  LOW_CROWN_SPAWN_X,
  LOW_CROWN_SPAWN_Y,
  clampStaminaValue,
  createDefaultLowCrownHero,
  createHeroEntity,
  isHorizontalOverPad,
  resolveSpawnAbovePad,
} from './entities/HeroEntity';
export type {
  HeroEntityOptions,
  HeroEntitySnapshot,
  HeroHitboxBounds,
  HeroRenderState,
  SolidGroundPad,
} from './entities/HeroEntity';
export {
  COLLISION_CORNER_NUDGE_MAX_PX,
  COLLISION_DROP_THROUGH_DURATION_SEC,
  COLLISION_GROUND_PROBE_PX,
  COLLISION_MAX_SUBSTEPS,
  COLLISION_MAX_SUBSTEP_PX,
  COLLISION_ONE_WAY_SNAP_TOLERANCE_PX,
  COLLISION_SEAM_EPSILON,
  COLLISION_SLOPE_ASCENT_TOLERANCE_PX,
  COLLISION_SLOPE_STEP_DOWN_BASE_PX,
  CollisionSolver,
  createCollisionSolver,
  getSlopeDirection,
  getSlopeHeights,
  getSlopeSurfaceY,
  isSlopeRect,
  isValidCollisionRect,
  rectsOverlapAabb,
} from './physics/CollisionSolver';
export type {
  CollisionQueryInput,
  CollisionRect,
  CollisionResult,
  TileCollisionProvider,
} from './physics/CollisionSolver';
export {
  FLIGHT_AIR_DRAG,
  FLIGHT_BOOST_ACCEL,
  FLIGHT_GRAVITY,
  FLIGHT_MAX_AIR_SPEED,
  FLIGHT_MAX_BOOST_SPEED,
  FLIGHT_MICRO_DRIFT_EPSILON,
  FLIGHT_THRUST_ACCEL,
  FLIGHT_UPWARD_GRAVITY_CUTOFF,
  GROUND_SLOPE_DOWNHILL_SCALE,
  GROUND_SLOPE_UPHILL_SCALE,
  GROUND_STOP_DECEL,
  GROUND_WALK_ACCEL,
  GROUND_WALK_SPEED,
  GROUND_WALK_STATE_THRESHOLD,
  PlayerController,
  STAMINA_DEFAULT_MAX,
  STAMINA_DRAIN_BOOST,
  STAMINA_DRAIN_HOVER,
  STAMINA_DRAIN_THRUST,
  STAMINA_EXPANDED_MAX,
  STAMINA_FALL_AIR_STEER_ACCEL,
  STAMINA_FALL_GRAVITY,
  STAMINA_FALL_MAX_STEER_SPEED,
  STAMINA_FALL_TERMINAL_VEL,
  STAMINA_LIGHT_THRUST_THRESHOLD,
  STAMINA_LOW_WARNING_THRESHOLD,
  STAMINA_MIN,
  STAMINA_REGEN_GLIDE,
  STAMINA_REGEN_GROUND,
  STAMINA_REGEN_GROUND_EXPANDED,
  STAMINA_SPUTTER_LOCK_EPSILON,
  STAMINA_STALL_UPWARD_DAMP,
  STAMINA_UNLOCK_THRESHOLD,
  computeStaminaRatePerSec,
  createPlayerController,
  readFlightInputFromManager,
} from './physics/PlayerController';
export type {
  PlayerClampedEdge,
  PlayerControllerOptions,
  PlayerControllerStepResult,
  PlayerFlightInput,
  StaminaRateContext,
} from './physics/PlayerController';
export {
  HERO_BODY_HEIGHT,
  HERO_BODY_WIDTH,
  HERO_HAT_HEIGHT,
  HERO_HAT_WIDTH,
  HERO_NOZZLE_HEIGHT,
  HERO_NOZZLE_WIDTH,
  HERO_PALETTE,
  HERO_SPRITE_HEIGHT,
  HERO_SPRITE_WIDTH,
  HeroSpriteRenderer,
  buildHeroPixelGrid,
  createHeroSpriteRenderer,
  resolveHeroThrusterMode,
} from './render/HeroSpriteRenderer';
export type {
  HeroFacing,
  HeroPixelGrid,
  HeroSpriteDrawOptions,
  HeroSpriteFrameSpec,
  HeroSpritePalette,
  HeroThrusterVisualMode,
  HeroWalkStep,
} from './render/HeroSpriteRenderer';
export {
  LOW_CROWN_PARALLAX_PALETTE,
  PARALLAX_LAYER_SPECS,
  PARALLAX_SCROLL_FACTORS,
  ParallaxRenderer,
  computeParallaxOffset,
  computeWrappedOffset,
  createParallaxRenderer,
  hexToRgb,
  mixHexColors,
  rgbToHex,
} from './render/ParallaxRenderer';
export type {
  ParallaxCameraInput,
  ParallaxLayerId,
  ParallaxLayerOffsets,
  ParallaxLayerSpec,
  ParallaxOffset,
  ParallaxPaletteConfig,
  ParallaxRendererOptions,
} from './render/ParallaxRenderer';
export {
  HERO_FOOTSTEP_DUST_INTERVAL_SEC,
  HERO_LEFT_NOZZLE_OFFSET_X,
  HERO_NOZZLE_OFFSET_Y,
  HERO_RIGHT_NOZZLE_OFFSET_X,
  MAX_PARTICLE_POOL_SIZE,
  ParticlePool,
  computeHeroNozzlePositions,
  createParticlePool,
} from './render/ParticlePool';
export type {
  HeroNozzlePositions,
  Particle,
  ParticleKind,
  ParticlePoolSnapshot,
  ParticleShape,
  ParticleSpawnOptions,
} from './render/ParticlePool';
export {
  LOW_CROWN_PALETTE,
  LOW_CROWN_WORLD_HEIGHT,
  LOW_CROWN_WORLD_WIDTH,
  PixelCanvas,
  computeIntegerCanvasMetrics,
  snapPixelCoord,
} from './render/PixelCanvas';
export type {
  CameraDrawState,
  CanvasDisplayMetrics,
} from './render/PixelCanvas';
