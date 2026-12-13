# Milestone Production Plan & World Atlas (v3.1 — 206-Milestone Final Atomic Edition)
**Project:** Drifting Warrior: Race Against Time and Greed  
**Target Bar:** Stardew Valley × Terraria × Hollow Knight | **Campaign:** 50–100 Hours  
**Stack:** React + TypeScript + Vite + HTML5 Canvas (60 FPS) + WebSocket PvP + Offline PWA  
**Token Architecture:** 206 atomic micro-milestones (`M001`–`M206`, 1–2 compact files each) sized so 2+ milestones complete on `gemini-4-hydrogen (XHIGH)` under 50k output tokens with zero ceiling loops.

---

## 1. World Atlas & Regional Architecture
| Canonical Region | Vertical Tier | Architectural Identity, Knowledge Holder & Story Role |
| :--- | :--- | :--- |
| **0. The Low Crown** | Mid-Tier Hub | Opening civic hub layered over old foundations. NPCs: Mira Venn, Rivan. Teaches flight, hat, and side quest *Names We Lost*. |
| **1. Rootwater Basin** | Mid-Tier Ecology | Reclaimed forest, stepped aqueducts, root bridges. Grammar: Water Stewardship. NPC: Daya Rell. Fragment I & *Water Has a Memory*. |
| **2. Spindle Heights** | Sky / Floating | Floating wind towers, counterweights, wind tunnels. Grammar: Air & Balance. NPC: Tavi Orun. Fragment II & *A City Held by Breath*. |
| **3. The Drowned Archive** | Submerged Depths | Dry reading rooms & flooded library stacks. Grammar: Memory & Record. NPC: Nemi Tal, friendly preservation AI. Fragment III; AI Stage 1 starts here. |
| **4. Emberglass Reach** | Mid-Tier Thermal | Sun-baked stone, reflective courts, shade corridors. Grammar: Heat & Shade. NPC: Mahir Sen. Fragment IV, AI Stage 2, *The Grammar of Stone*. |
| **5. Hollow Meridian** | Subterranean | Resonant crystal caverns & vibration geometry. Grammar: Resonance & Structure. Fragment V, Rivan's betrayal, Director Vey's false-fragment ambush. |
| **6. Verdant Circuit** | Mid-Tier Foundry | Rewilded industrial garden & maintenance bays. Grammar: Ecological Integration. NPC: Aven Dho. Fragment VI & ethical-AI/animal refuge chains. |
| **7. Aerie of Bells** | High Sky | Highest open assembly terraces & aligned bell towers. Grammar: Assembly & Consent (synthesizes all 6 prior grammars). NPC: Iri Sol. Fragment VII. |
| **8. Hall of Accord & Ancient Gate** | Deep Sanctum / Temporal | Past-era civic complex (Act VIII, no history change) & future executive stronghold (Act IX multi-boss, Parallel Realm cutscene, Timeline Guardian). |

---

## 2. Complete 206-Milestone Atomic Blueprint (M001–M206)

### Phase 1 — Core Engine & Hollow-Knight-Grade Game Feel (M001–M020)
- **M001:** Fresh Project Scaffold (Start From 0): package.json (React 19, Vite 6, TS 5.7, Playwright), flat tsconfig.json, vite.config.ts, index.html, minimal src/main.tsx & src/App.tsx mounting #root.
- **M002:** Core Folders & Typed EventBus: Create src/engine/core/EventBus.ts (typed pub/sub bus) and baseline modular directories (src/engine/, src/ui/, src/data/, src/state/).
- **M003:** Fixed-Timestep GameLoop: Pure TypeScript src/engine/core/GameLoop.ts running on requestAnimationFrame with dt=1/60, clamped max frame delta 0.05s, pause/resume, live FPS and tickCount.
- **M004:** Crisp Pixel Canvas Shell & QA Bridge: 640x360 integer-scaled HTML5 canvas (image-rendering: pixelated, imageSmoothingEnabled=false), thin React shell, and window.__DW_QA__.getSnapshot().
- **M005:** Camera Tracking & Look-Ahead: src/engine/core/Camera.ts with smooth tracking, velocity look-ahead, zoom bounds, and world-edge clamps.
- **M006:** 5-Layer Parallax Sky & Horizon Renderer: Aerial-perspective 5-layer parallax math (0.05x/0.15x/0.35x/0.65x/1.0x) rendering Low Crown sky gradient and layered silhouettes.
- **M007:** Unified InputManager (Keyboard & Mouse): src/engine/core/InputManager.ts with locked PC controls (WASD/Arrows, Space, Shift, Right-Click/E, Left-Click/J, F, Escape, prevent contextmenu on canvas).
- **M008:** 120ms Input Buffering & Safe Vector Norm: 120ms action input buffer for jump/hat/interact and normalized 2D thrust vector with zero-vector guard against opposing-key NaN.
- **M009:** Hero Entity & Shaded Round Sprite: 24x24 round hero (14x14 body, 18x7 wide-brimmed hat, dual thruster nozzles, 3-tone shading, 1px dark-tinted outline) spawned above a solid ground pad.
- **M010:** 360-Degree Floaty Thruster Flight Physics: src/engine/physics/PlayerController.ts with exact Doc 06 constants (thrust 520, boost 860, maxAir 165/245, drag 2.4, flight gravity 55, diagonal normalization) wired to window.__DW_QA__.player.
- **M011:** Thruster Exhaust Particles & Posture Tilt: Visible thruster flame particles, boost teal/gold flare, and velocity-tilted hero rendering.
- **M012:** Thruster Stamina Pool & Drain: 0-100 stamina pool (hover 14/s, thrust 20/s, boost 38/s), <25 amber warning pulse, and window.__DW_QA__.setStaminaForTest().
- **M013:** Stamina Depletion & StaminaFall Gravity: At stamina <= 0 enter StaminaFall lock (isStaminaLocked=true), full gravity 720 (terminal 340), responsive horizontal air steering 280, sputtering smoke.
- **M014:** Solid Floor & Tile AABB Collision Solver: Separated X/Y AABB collision against floor pads, walls, and ceilings with zero floor-tunneling or corner snags.
- **M015:** Ground Walking, Running & Stamina Recharge: Crisp ground traction (walk 115, accel 950, decel 1100), rapid ground stamina recharge +55/s, and thruster unlock at >= 20%.
- **M016:** Ground Jumping, Variable Height & Coyote Time: Jump impulse -255, early-release multiplier x0.48, 100ms coyote time, and 120ms buffered jump.
- **M017:** Air-Brake & Wall-Slide / Elastic Wall Bounce: Shift air-brake damping 9.5, wall-slide max downward speed 85, and high-speed wall bounce restitution 0.35.
- **M018:** Movement Juice & Micro Feedback: Landing squash (1.22,0.78) and jump stretch (0.84,1.18) over 140ms, 50ms hit-stop frames, 2.5px decaying screen-shake, landing dust bursts.
- **M019:** Thin React Core HUD & Pause Overlay: src/ui/hud/CoreHud.tsx displaying stamina bar (<25 amber pulse), HP bar, movement state, and Escape pause menu (with Fullscreen toggle hook).
- **M020:** Phase 1 Movement Playground Lock: Low Crown test playground with slopes, vertical shafts, platforms, and stamina pads verifying 60 FPS and all Phase 1 Playwright checks.

### Phase 2 — Hat Possession, Combat & Boss Architecture (M021–M040)
- **M021:** Hat Boomerang State Machine: src/engine/mechanics/HatPossession.ts (Ready -> InFlight -> TargetEval -> Returning -> Ready; throw 340, max range 150, return 390, 1.4s safety timeout) wired to window.__DW_QA__.hat.
- **M022:** Hat Aim Reticle, Spin & Wall Deflection: Mouse aim reticle, spinning hat visual trail, and clean wall deflection back toward hero.
- **M023:** Remote Puzzle Interaction: Hat activates distant levers, switches, and ancient bells with golden chime ripple and range indicator without bypassing isAncientProtected locks.
- **M024:** Enemy Possession Framework Core: Transfer control into eligible round enemies for 10.0s with circular ring gauge, early E/Right-Click release (400ms i-frames + full stamina), and safe camera hand-off.
- **M025:** Possessable Archetypes 1 & 2 (Crusher Orb & Scout Drone): Crusher Orb (60 HP, 130 roll, Seismic Slam 35 dmg smashing cracked stone) and Scout Drone (35 HP, 200 flight, 2.5s Phase Cloak through laser gates).
- **M026:** Possessable Archetypes 3 & 4 (Resonance Bot & Shield Sphere): Resonance Bot (45 HP, 120 hover, Harmonic Pulse revealing walls/ringing pillars) and Shield Sphere (75 HP, 95 hover, Reflector Dome reflecting bolts x1.5).
- **M027:** Possessable Archetypes 5 & 6 (Magnet Bot & Thermal Core): Magnet Bot (50 HP, 140 hover, Polarity Tether 25 dmg) and Thermal Core (55 HP, 115 float, Solar Vent melting wax locks), plus window.__DW_QA__.verifyCombatAndPossession().
- **M028:** Aerial & Ground Combat Core: src/engine/mechanics/CombatSystem.ts with hero 100 base HP (scaling to 180), hat-strike 18 dmg (scaling to 48), 750ms i-frames, knockback, and readable round hitboxes.
- **M029:** Round Enemy AI State Machine: Patrol, 400ms amber/red optical flash telegraph, pursue, attack cooldown, and stun states for round robots.
- **M030:** Security Turrets & Pooled Projectiles: Telegraphed energy-bolt turrets, Shield Sphere reflection routing, and pooled projectile updates.
- **M031:** Ancient Arts Framework & Art #1 (Stamina Expansion): Modular Ancient Arts unlock system expanding max stamina 100 -> 140 and scaling player DPS x1.28 per Act.
- **M032:** Ancient Arts #2, #3 & #4: Implement Resonance Pulse, Air-Dash, and Shield Aura active/passive abilities with clean HUD cooldown indicators.
- **M033:** AI Escalation Manager: src/engine/entities/AiEscalationManager.ts tracking global aiAwarenessStage (0: Unaware at Story start -> 4: Final Mobilization) with x1.12 HP scaling outpaced by player Ancient Arts.
- **M034:** Multi-Phase Boss Engine Core: Reusable articulated 48x48-64x64 BossEngine.ts state machine with arena locks, phase transitions, and glowing weak-core hitboxes.
- **M035:** Boss Telegraph & Attack Pattern Primitives: 600ms sweeping laser telegraphs, ground shockwaves, seeker orbs, and gravity-flip pulse attack building blocks.
- **M036:** Boss HUD Bar & Phase-Crack Visuals: Top-screen segmented boss health bar, phase markers, and visual armor-crack rendering.
- **M037:** Combat Juice, Parry Timing & Knockback Tuning: Directional hit sparks, invulnerability blink, hat-strike combo feel, and knockback decay.
- **M038:** Phase 2 Prototype 3-Phase Boss: Complete test boss validating arena locks, turret possession counterplay, and clean victory unlock.
- **M039:** Phase 2 Combat & Possession Test Arena: Dedicated combat and possession showcase room for verifying all 6 archetypes and boss flow.
- **M040:** Phase 2 Combat Architecture Lock: End-to-end verification of hat boomerang, all 6 enemy kits, AI Stage 0 canon, and boss state transitions.

### Phase 3 — Terraria-Grade Procedural Worlds & Sandbox (M041–M060)
- **M041:** Deterministic Seeded PRNG & Simplex Noise: src/engine/world/SeededWorldGen.ts using Mulberry32 + 2D Simplex noise driven by worldSeed (supporting custom seeds + locked baseline QA seed #295150) wired to window.__DW_QA__.verifyWorldSeed().
- **M042:** Tile Registry & Block Metadata: src/engine/sandbox/TileRegistry.ts defining hardness, toolTier, dropItem, isAncientProtected, isLiquid, and isConductive.
- **M043:** Chunked 16x16 Tile Engine: src/engine/sandbox/ChunkManager.ts storing 16x16 tile chunks (16px tiles) with foreground/background layers and dirty-chunk tracking.
- **M044:** Chunk Frustum Culling & Live Tile Collision: Cull offscreen chunks during rendering and connect PlayerController AABB collision directly to live ChunkManager queries.
- **M045:** Macro-Region Graph Generator: Connects all 9 canonical regions (each 12x8 chunks = 192x128 tiles) via verified bi-directional portals on seed #295150 and random seeds.
- **M046:** Biome Terrain Profiles Part 1 (Regions 0–4): Procedural terrain, caves, aqueduct valleys, sky islands, flooded stacks, and sun-baked ledges for Low Crown through Emberglass Reach.
- **M047:** Biome Terrain Profiles Part 2 (Regions 5–8): Procedural crystal caverns, industrial garden terraces, sky bell spires, and deep sanctum strata for Hollow Meridian through Hall of Accord.
- **M048:** Procedural Ore & Resource Veins: Exact Doc 06 ore density curves (stone/timber 12%, scrap metal 8%, emberglass 5%, resonance crystal 4%).
- **M049:** Handcrafted Sanctuary Prefab Templates: Reusable prefab blueprints for Knowledge Holder hubs, settlements, Fragment Sanctuary entrances, and region portals.
- **M050:** Prefab Stamper & Mandatory Safe-Zone Guarantee: src/engine/world/PrefabStamper.ts carving >= 18x12 clear-air buffer above 20x3 solid isAncientProtected floor pad before RNG blending (0 buried NPCs or clipped doors).
- **M051:** Energy-Pick Mining Beam & Tile Cracks: src/engine/sandbox/BlockMining.ts with mining beam, hardness progress, animated crack stages, and collectible drops.
- **M052:** Ancient Protection Enforcement: Strictly block mining/explosions on isAncientProtected: true sanctuary tiles with resonant shield-spark feedback.
- **M053:** Snap-to-Grid Block Placement: src/engine/sandbox/BlockPlacement.ts placing wood, masonry, glass, ladders, bridges, torches, and wind-vanes with overlap/range checks.
- **M054:** 2D Water & Liquid Flow Simulation: src/engine/sandbox/WaterSim.ts running at 10Hz on active chunks (levels 0..8), downward flow, horizontal equalization, and sluice-gate toggling.
- **M055:** Inventory Data Store & 9-Slot Hotbar State: src/state/InventoryStore.ts managing 9-slot quick hotbar, full grid inventory, stack limits, and item pickups.
- **M056:** Crafting Recipes Data Part 1 (25 Core Recipes): src/data/recipes.json containing first 25 structural, tool, light, ladder, bridge, and restoration recipes.
- **M057:** Crafting Recipes Data Part 2 (50+ Total Recipes): Expand src/data/recipes.json to 50+ recipes adding emberglass, resonance, wind-vane, garden, and gadget items.
- **M058:** Crafting Engine & Workbench Validator: src/engine/sandbox/CraftingSystem.ts validating ingredients, tool tiers, and atomic recipe crafting.
- **M059:** Hotbar, Inventory & Workbench React UI: src/ui/hud/Hotbar.tsx (keys 1-9/scroll) and src/ui/menus/InventoryModal.tsx pixel-styled crafting workbench.
- **M060:** Phase 3 Sandbox & Chunk Persistence Lock: Stress-test seeded worldgen, safe zones, protected mining rejection, building, water flow, and 50+ recipes.

### Phase 4 — Stardew-Grade Living World, NPCs & Persistence (M061–M080)
- **M061:** Time-of-Day Cycle & Ambient Clock: src/engine/world/WorldClock.ts cycling dawn, day, dusk, and night warmth without sacrificing gameplay readability.
- **M062:** NPC Entity & Daily Schedule Manager: src/engine/entities/NpcManager.ts managing NPC placement, routines, KeyF interaction prompts, and restoration reactions.
- **M063:** Branching Dialogue Engine Core: src/state/DialogueEngine.ts handling state-reactive dialogue trees, story-flag conditions, player choices, and control lock/unlock.
- **M064:** Typewriter Dialogue Box & Portrait UI: src/ui/narrative/DialogueBox.tsx with 32x32 4-mood portraits, player choices, 1 starter Low Crown NPC dialogue tree (>= 3 lines), and window.__DW_QA__.verifyDialoguesAndLore().
- **M065:** Knowledge-Holder Quest & DAG Engine: src/state/QuestManager.ts (Available -> Active -> Completed) with DAG circular-dependency check, zero-grind validator, 1 starter Low Crown quest, and window.__DW_QA__.verifyQuestsFeasibility().
- **M066:** Quest Journal & Objective Tracker UI: src/ui/hud/ObjectiveTracker.tsx and src/ui/menus/QuestJournal.tsx searchable quest log.
- **M067:** Lost-Book Schema & Fictional-Text Reader: src/ui/narrative/BookReader.tsx displaying 3-page in-world books (120-180 words, clearly fictional — zero fake real scripture) with 1 starter Low Crown architectural book.
- **M068:** Memory Shard Viewer & Spoiler-Guard Filter: src/ui/narrative/MemoryShardViewer.tsx enforcing spoilerGuardPassed: true with 1 starter spoiler-free Memory Shard so zero shards reveal or imply 7 magicians created the player.
- **M069:** Architectural Puzzle Framework Core: src/engine/mechanics/PuzzleEngine.ts with anti-bypass validation, permanent exit shortcuts, and window.__DW_QA__.verifyPuzzles().
- **M070:** Architectural Puzzle Mechanics Set 1: Implement Water Stewardship (stepped cisterns), Air & Balance (wind vanes/counterweight), and Memory & Record (3-dial cross-reference).
- **M071:** Architectural Puzzle Mechanics Set 2: Implement Heat & Shade (pivoting mirrors), Resonance & Structure (4 tuned pillars), Ecological Integration (dual bots), and Assembly & Consent (5 beat-synced bells).
- **M072:** Persistent World-State Restoration Engine: src/state/RestorationManager.ts applying permanent before/after tile swaps and NPC state updates for community repairs with 1 starter Low Crown restoration fixture.
- **M073:** Wildlife & Habitat Refuge Layer: src/engine/entities/WildlifeManager.ts spawning non-hostile 8x8-12x12 birds, glowing moths, pond frogs, and root-foxes in restored areas.
- **M074:** Story Flags, Fragment Counter & Ending Variables: src/state/StoryState.ts tracking 7 genuine fragments strictly separate from decoy/8th shard plus 6 ending variables (0..100).
- **M075:** Pluggable IndexedDB SaveManager Core: src/state/SaveManager.ts with a clean async StorageBackend interface and IndexedDB backend storing versioned schemaVersion, worldSeed, modified chunk diffs, inventory, quests, fragments, and story flags.
- **M076:** Atomic Backup Slot & Corruption Recovery: Dual-slot primary+backup IndexedDB writes with automatic recovery on corrupt primary save + window.__DW_QA__.verifySaveLoadRoundTrip().
- **M077:** Save Slot Selector, Auto-Save & Backup UI: src/ui/menus/SaveSlotMenu.tsx multi-slot save/load manager, non-intrusive auto-save badge, and restricted/private-storage warning hook.
- **M078:** 3-Tier Optional Puzzle Hint Engine: Data-driven Level 1 (environmental cue), Level 2 (journal reminder), and Level 3 (direct relationship hint) framework.
- **M079:** Phase 4 Baseline Narrative Wiring Pack: Wire starter Low Crown NPC, 3-page fictional book, spoiler-free Memory Shard, quest, and restoration test fixture.
- **M080:** Phase 4 Narrative & Persistence Lock: Verify dialogue, quest DAG feasibility, puzzles, persistent restorations, and IndexedDB backup recovery pass all Playwright gates.

### Phase 5 — Pixel Art, Lighting & Dynamic Audio Pipeline (M081–M100)
- **M081:** Locked 9-Biome Hex Palette Engine: src/engine/render/PaletteEngine.ts implementing all 9 Doc 06 biome hex ramps (zero pure #000000), 2x2 Bayer dithering, and window.__DW_QA__.verifyArtAndColors().
- **M082:** Procedural Hero Sprite Atlas: src/engine/render/HeroSprites.ts pre-baking all 8 Doc 06 24x24 animation cycles (Idle 4f, Thrust 4f, Boost 4f, StaminaFall 3f, Walk 6f, Jump 2f, HatThrow 3f, Hit 2f) with 3-tone shading & 1px hue-shifted outline.
- **M083:** Procedural Enemy & Boss Sprite Atlas: src/engine/render/EnemySprites.ts pre-baking 20x20-28x28 sheets for all 6 round archetypes plus articulated 48x48-64x64 boss parts.
- **M084:** Procedural NPC, Portrait & Wildlife Atlas: src/engine/render/NpcSprites.ts pre-baking 20x24 NPCs with unique props, 32x32 4-mood portraits, and 8x8-12x12 wildlife sprites.
- **M085:** 4-Bit Auto-Tiling Engine Core: src/engine/render/AutoTileEngine.ts generating all 16 cardinal neighbor bitmasks (N=1,E=2,S=4,W=8) with overhangs, bevels, rounded chamfers, and bolted regime metal overlay.
- **M086:** Auto-Tiling Biome Tilesets Part 1 (Regions 0–4): Pre-baked 16-mask tilesets for Low Crown, Rootwater Basin, Spindle Heights, Drowned Archive, and Emberglass Reach.
- **M087:** Auto-Tiling Biome Tilesets Part 2 (Regions 5–8): Pre-baked 16-mask tilesets for Hollow Meridian, Verdant Circuit, Aerie of Bells, and Hall of Accord (Past & Future).
- **M088:** 5-Layer Parallax Vistas Part 1 (Regions 0–4): Custom multi-layer horizon silhouettes and distant architecture for Low Crown through Emberglass Reach.
- **M089:** 5-Layer Parallax Vistas Part 2 (Regions 5–8): Custom multi-layer crystal caverns, industrial gardens, sky bell spires, and Past/Future Hall of Accord vistas.
- **M090:** Dynamic 2D Lighting & Bloom Compositor: src/engine/render/LightingRenderer.ts using 320x180 half-res ambient tint canvas, destination-out radial light cones, and 35% additive lighter bloom halos.
- **M091:** Weather & Ambient Particle Engine: src/engine/render/WeatherParticles.ts rendering spores, rain, wind currents, heat shimmer, bubbles, and bell-resonance ripples.
- **M092:** Interactive World Atlas Minimap: src/ui/hud/WorldAtlasMinimap.tsx fog-of-war map displaying discovered landmarks, quests, and 9-region links.
- **M093:** Web Audio Master Bus & 4-Channel Synth Core: src/engine/audio/WebAudioSynth.ts routing 4 channels through LowPass 2800Hz -> StereoPanner -> MasterGain 0.65 -> DynamicsCompressorNode (-18dB, 4:1).
- **M094:** 9-Biome Musical Scales & Crossfader: src/engine/audio/BiomeMusicData.ts implementing all 9 Doc 06 scales/roots/BPMs (92,86,104,76,98,82,100,110,124/80) + window.__DW_QA__.verifyAudioAndRhythm().
- **M095:** Beat-Synced RhythmClock Engine: src/engine/audio/RhythmClock.ts tracking exact AudioContext.currentTime (with performance.now fallback when muted) emitting onBeat, onHalfBeat, and beatProgress (0..1).
- **M096:** Visual Rhythm-Assist Rings & Synced World Hooks: Pulsing visual beat rings on music-timed gates, platforms, and bells so audio puzzles are 100% playable muted.
- **M097:** Procedural SFX Pack 1 (Movement & Hat): src/engine/audio/SfxSynth.ts synthesizing pitch-mapped thruster hum, low-stamina sputter, footsteps, and hat bandpass whoosh.
- **M098:** Procedural SFX Pack 2 (Possession, Mining & Fanfare): Synthesizing major-7th possession chime, mining crack/thud, combat impact, UI clicks, and 4-note fragment fanfare.
- **M099:** Pixel UI Frame & Icon Atlas: Unified Celeste x Stardew pixel panel borders, hotbar item icons, and crisp HUD visual polish.
- **M100:** Phase 5 Visual & Audio Pipeline Lock: Verify all 9 biome palettes, sprite atlases, 16-mask auto-tiling, lighting, Web Audio compressor, and muted RhythmClock pass Playwright.

### Phase 6 — 50–100 Hour Campaign Part 1: Prologue & Acts I–IV (M101–M130)
- **M101:** Prologue: Low Crown Hub & Regime Layering — Opening civic hub layout, non-hostile service drones, and ancient carved symbol hidden beneath bolted checkpoint metal.
- **M102:** Prologue: Mira Venn & Rivan Cast Dialogues — 4 state-reactive dialogue trees each (initial, task_active, region_restored, post_betrayal; 4-8 lines/tree + meaningful choices).
- **M103:** Prologue: Main Symbol & Side Chain Names We Lost — Recover 3 ledger sections, reopen sealed reading room, public vs. sheltered release choice, and permanent archive restoration.
- **M104:** Act I: Rootwater Basin World & Aqueducts — Reclaimed forest geometry, dry stepped reservoirs, root bridges, and carved mineral water-line marks.
- **M105:** Act I: Daya Rell Dialogues & Channel Task — 4 state-reactive dialogue trees for Daya Rell plus blocked water-channel clearing community task.
- **M106:** Act I: Rootwater Lost Book #1 & Memory Shards — 3-page fictional Water Stewardship book (120-180 words) plus 3 spoiler-free Hands That Built shards.
- **M107:** Act I: Water Sanctuary & Fragment I — Stepped-cistern sluice puzzle, combat trial, Fragment I recovery, and exit shortcut (AI remains Stage 0 unaware).
- **M108:** Act I: Side Chain Water Has a Memory — Trace mineral marks, open bypass gate, choose old flow vs. fairer settlement water split + permanent shortcut.
- **M109:** Act II: Spindle Heights Wind Network — Floating sky towers, counterweights, visible wind tunnels with calm pockets, and bolted-on regime signal relays.
- **M110:** Act II: Tavi Orun Dialogues & Wind Task — 4 state-reactive dialogue trees for Tavi Orun plus wind-vane alignment community task.
- **M111:** Act II: Spindle Lost Book #2 & Wind Observatory — 3-page fictional wind-marker book, Air & Balance counterweight puzzle, Fragment II + Ancient Art #1.
- **M112:** Act II: Side Chain A City Held by Breath — Repair 3 wind vanes and counterweights to reopen suspended courier route; distant monitoring logs first faint anomaly.
- **M113:** Act III: Drowned Archive Submerged Stacks — Dry reading rooms, flooded library galleries, pressure locks, and acoustic echo tubes.
- **M114:** Act III: Nemi Tal & Friendly Preservation AI — 4 state-reactive dialogue trees for Nemi Tal plus friendly preservation AI interaction (aiAccountability +25 hook).
- **M115:** Act III: Archive Lost Book #3 & Fragment III — 3-page fictional index book, 3-dial Memory & Record cross-reference puzzle, Fragment III, and AI Awareness Stage 1 trigger.
- **M116:** Act III: Side Chain The Index Beneath the Water — Infer dry/wet/acoustic catalogue, recover index plate, and cross-link journal lore.
- **M117:** Prologue–Act III Integration & Canon Lock: Verify seamless Prologue-to-Act-III progression, books, shards, quests, and AI Stage 0 -> 1 transition.
- **M118:** Act IV: Emberglass Reach Thermal Courts — Sun-baked stone courts, deep shade corridors, thermal vents, and emberglass ore veins.
- **M119:** Act IV: Mahir Sen Dialogues & Cooling Task — 4 state-reactive dialogue trees for Mahir Sen plus blocked cooling-passage restoration task.
- **M120:** Act IV: Emberglass Lost Book #4 & Sun Vault — 3-page fictional solar-stone book, Heat & Shade pivoting-mirror sunbeam puzzle, Fragment IV + Ancient Art #2.
- **M121:** Act IV: AI Awareness Stage 2 Patrol Escalation — Coordinated round drone/turret pursuit patrols across Emberglass Reach and revisited hubs.
- **M122:** Act IV: Side Chain The Grammar of Stone (Part 1) — Architecture-detective tool-mark inspection clues across ancient stone and regime seams.
- **M123:** Act IV: Side Chain The Grammar of Stone (Part 2) — Repair damaged bridge load path, unlock permanent shortcut, and award knowledgeRecovery.
- **M124:** Mid-Game Exploration Secrets (Regions 0–2): Crusher Orb cracked-wall caves, Echo Zones, and optional crafting blueprints in Low Crown, Rootwater, and Spindle.
- **M125:** Mid-Game Exploration Secrets (Regions 3–4): Thermal Core wax locks, submerged archive vaults, and Echo Zones in Drowned Archive and Emberglass Reach.
- **M126:** Memory Shard Sets 1–3 Complete: Populate all 9 shards across Hands That Built, Voices of the Hall, and The Quiet Override (all spoilerGuardPassed: true).
- **M127:** Acts I–IV Combat & Scaling Balance Pass: Verify x1.28 Ancient Art DPS scaling cleanly outpaces x1.12 AI HP scaling across Stages 0-2.
- **M128:** Acts I–IV 3-Tier Puzzle Hints: Populate Level 1/2/3 optional puzzle hints for Fragments I through IV sanctuaries.
- **M129:** Acts I–IV Restored Wildlife & Hub Polish: Verify restored Low Crown, Rootwater, Spindle, Archive, and Emberglass areas visibly thrive with wildlife.
- **M130:** Phase 6 Campaign Part 1 Lock: Full Playwright & canon QA audit across Prologue and Acts I-IV.

### Phase 7 — 50–100 Hour Campaign Part 2: Acts V–IX, Cutscene & Endings (M131–M162)
- **M131:** Act V: Hollow Meridian Crystal Caverns — Subterranean resonant arches, tuned crystal halls, acoustic vibration geometry, and resonance crystal veins.
- **M132:** Act V: Tunnel Keepers & Evacuation Task — Tunnel Keeper cast dialogues, evacuation corridor community task, and subtle hindsight clues from Rivan.
- **M133:** Act V: Meridian Lost Book #5 & Resonance Sanctuary — 3-page fictional acoustic book, 4-pillar ascending-pitch Resonance puzzle, and Fragment V recovery.
- **M134:** Act V: Rivan's Betrayal & False-Fragment Ambush — Director Vey's replica-fragment chamber, ambush fight, coerced betrayal reveal, and Tunnel Keeper escape.
- **M135:** Act V: Decoy Exclusion & AI Stage 3 Lockdown — Strictly exclude replica decoy from the 7-fragment count and trigger AI Awareness Stage 3 regional pursuit.
- **M136:** Act V: Side Chain The Price of a Promise (Part 1) — Investigate detention records exposing Director Vey's broken promise to free Rivan's loved ones.
- **M137:** Act V: Side Chain The Price of a Promise (Part 2) — Rescue detained citizens and unlock Rivan finale choices (rejected / supervised_restitution / cooperated).
- **M138:** Act V Betrayal & Decoy Exclusion Lock: Verify Act V betrayal flags, decoy exclusion from 7-count, and Stage 3 escalation.
- **M139:** Act VI: Verdant Circuit Living Foundry World — Rewilded terraced industrial garden, root supports, and regime-blocked local maintenance bays.
- **M140:** Act VI: Aven Dho Dialogues & Foundry Task — 4 state-reactive dialogue trees for Aven Dho plus separating corrupted command layer from local maintenance bots.
- **M141:** Act VI: Verdant Lost Book #6 & Fragment VI — 3-page fictional ecological book, dual-bot irrigation/light puzzle, Fragment VI + Ancient Art #3 + Vey override evidence.
- **M142:** Act VI: Side Chain A Garden in the Machine — Reroute maintenance bots, restore pollinator corridor, and write community audit charter (aiAccountability +35).
- **M143:** Act VI: Side Chain The Small Lives Route — Move injured animals from hazard zone and restore permanent quiet wildlife refuge (ecologicalRecovery +35).
- **M144:** Act VI: Side Chain The Robot Who Kept the Garden — Compare original local garden task vs. regime override and restore safe audited AI service (aiAccountability +40).
- **M145:** Act VII: Aerie of Bells Sky Assembly Terraces — Highest open civic terraces, circular halls, aligned bell towers, and AI Awareness Stage 4 mobilization.
- **M146:** Act VII: Iri Sol Dialogues & Synthesis Trials — 4 state-reactive dialogue trees for Iri Sol plus synthesis trials uniting all 6 prior architectural grammars.
- **M147:** Act VII: Side Chain Bells for the Living — Repair bell support and restore distributed public warning network for Act IX finale ally coordination.
- **M148:** Act VII: Aerie Lost Book #7 & Assembly Sanctuary — 3-page fictional assembly book, beat-synced 5-bell RhythmClock puzzle (100% playable muted), Fragment VII + Ancient Art #4 (Shield Aura).
- **M149:** Act VII: Rivan Confrontation & Ancient Gate — Resolve Rivan's finale role and unlock Ancient Gate portal strictly upon holding all 7 genuine main fragments.
- **M150:** Memory Shard Sets 4–6 Complete: Populate remaining 9 shards (A Shelter for Wings, The Last Repair, The Dissenting Engineer — 18 total, zero origin spoilers).
- **M151:** Optional 8th Fragment Hook (Fragment of Will): Optional hidden Echo Zone questline for Secret Ending hook — never required for the 7-fragment gate.
- **M152:** Act VIII: Past-Era Hall of Accord World — Thriving ancient civic complex rendered in Past palette (#1F2937 -> #8ECAE6) with harmonic choral audio.
- **M153:** Act VIII: Past Investigation & Zero History Change — Witness greedy officials modifying existing AI safeguards; return to future with pastVisitChangesHistory: false.
- **M154:** Act IX: Future Executive Stronghold & Allies — Future crimson stronghold (#3A1F2B) where helped communities coordinate to support the final assault.
- **M155:** Act IX: Final Boss Phase 1 (Vey Executive Mech) — 450 HP bipedal/hovering mech: 600ms gold laser, possessable shield turrets, shockwave, 50% ally shield disable.
- **M156:** Act IX: Final Boss Phase 2 (Civic AI Avatar) — 520 HP rotating data-ring sphere: RhythmClock beams, 3s gravity-flip pulse, possessable seeker orbs.
- **M157:** Act IX: Final Boss Phase 3 (Human-AI Hybrid) — 650 HP hybrid boss: combined lasers, collapsing floor, high-speed dashes, and mandatory 15% HP / 75s exhaustion trigger.
- **M158:** Act IX: The Single Parallel Realm Cutscene — src/ui/narrative/ParallelRealmCutscene.tsx: THE ONLY full visual cutscene where 7 magicians reveal creation via AI + window.__DW_QA__.verifyCutsceneAndTimelineCanon().
- **M159:** Act IX: Hybrid Finish & Timeline Guardian — Finish Hybrid with restored resolve; Timeline Guardian preventative confrontation; player refuses to rewrite time and surrenders all magical powers.
- **M160:** 6-Variable EndingCalculator & All 5 Endings: src/state/EndingCalculator.ts implementing exact Doc 06 priority (Secret -> True -> Betrayal -> Bad -> Neutral), all preserving power surrender + window.__DW_QA__.verifyEndings().
- **M161:** Epilogue Sequences & Post-Credits Summary: Tailored epilogue cards depicting community restoration, accountable AI, wildlife refuges, and voluntary power surrender.
- **M162:** Phase 7 Full Campaign Canon Lock: End-to-end Story Mode verification from Prologue through all 5 endings.

### Phase 8 — Stumble-Style Obstacle Gauntlet & Custom Map Studio (M163–M178)
- **M163:** Chaotic Obstacles Pack 1A (Rings & Collapsing): Spinning hazard rings and crumbling-respawn collapsing platforms with clear visual telegraphs.
- **M164:** Chaotic Obstacles Pack 1B (Boulders & Gates): Moving rolling/swinging boulders and rhythmic closing blast gates.
- **M165:** Chaotic Obstacles Pack 2A (Electric & Gravity): Timed electric fields (Scout-Drone cloakable) and gravity-reversal zones.
- **M166:** Chaotic Obstacles Pack 2B (Bounce, Conveyors & Boost): Elastic bounce pads, conveyor belts, and narrow flappy-style boost gates.
- **M167:** Stumble Round-Body Knockback & Checkpoints: Elastic player/hazard bounce physics, comical ragdoll-tumble recovery, and instant checkpoint respawns.
- **M168:** Gauntlet AI Bot Racers: Smart flight-and-walking AI bots navigating obstacle courses with stamina budgeting and knockback recovery.
- **M169:** 3-Round Knockout Bracket Controller: Qualify Race -> Survival Arena -> Crown/Fragment Final bracket state machine and leaderboard overlay.
- **M170:** Official Obstacle Courses Part 1 (Courses 1–5): src/data/official_obstacle_maps.json handcrafted starter courses 1-5 across Regions 0-4.
- **M171:** Official Obstacle Courses Part 2 (Courses 6–10): Expand src/data/official_obstacle_maps.json to all 10 valid courses across all 9 biomes + window.__DW_QA__.verifyGauntletAndMapStudio().
- **M172:** Custom Map Studio Core Canvas & Brush Tools: src/ui/editor/MapStudio.tsx tile paint/erase, pan/zoom camera, and biome palette selector.
- **M173:** Custom Map Studio Layers & Undo/Redo Stack: Background/foreground/collision layer switcher and command-pattern Undo/Redo history.
- **M174:** Custom Map Studio Placeable Hazards & Sliders: Obstacle placement palette with speed, timing, and phase property sliders.
- **M175:** Custom Map Studio Markers & 1-Click Playtest: Spawn, checkpoint, and finish markers plus instant 1-click Playtest launch and return.
- **M176:** Map Serializer & JSON Share Codes: src/engine/world/MapSerializer.ts compact JSON export/import and strict schema validation rejecting malformed codes.
- **M177:** Local Custom Map Library (IndexedDB): Save, rename, duplicate, delete, and launch custom maps stored in browser IndexedDB.
- **M178:** Phase 8 Gauntlet & Map Studio Lock: Verify all 10 official courses, AI bot brackets, editor playtest, and JSON share-code round-trip.

### Phase 9 — Online PvP Multi-Mode Architecture (M179–M190)
- **M179:** WebSocket Authoritative Relay Server Core: server/index.ts, server/tsconfig.json (outDir: dist), and server/package.json (scripts build: tsc, start: node dist/index.js, Render PORT env) managing rooms, 6-char Room Codes, heartbeat, and authoritative clocks.
- **M180:** Quick Match Queue & AI Bot Backfill: server/matchmaker.ts pairing players automatically and backfilling empty lobby slots with AI bots.
- **M181:** Lazy Client Networking (Offline-Safe & Configurable Endpoint): src/net/MultiplayerClient.ts supporting VITE_PVP_SERVER_URL + editable runtime ws/wss endpoint, connecting ONLY on explicit Join/Quick Match (zero boot console errors offline) with ping and reconnect.
- **M182:** PvP Lobby & Hero Customization UI: src/ui/menus/PvpLobby.tsx Room Code join, editable PvP Server URL field (for Render/Railway/local Node host), hero color/hat picker, Ready toggles, and Ping indicator.
- **M183:** 25Hz State Snapshot Synchronization: src/net/StateSync.ts compact 25Hz player, hat, and hazard state serialization.
- **M184:** Client-Side Prediction & Remote Interpolation: src/net/Interpolation.ts responsive local physics with smooth remote entity interpolation.
- **M185:** PvP Mode 1: Stumble Gauntlet Race — Synchronized obstacle timers supporting official and custom maps with live race standings.
- **M186:** PvP Mode 2: Hat-Possession Arena Brawl — Shared arena robots, hat-steal knockouts, and ring-out match scoring.
- **M187:** PvP Mode 3: Fragment Rush — Team capture-the-gate mode with defensive block placement and flag return rules.
- **M188:** PvP Mode 4: Build & Battle — 60-second sandbox fortification phase followed by aerial and ground siege combat.
- **M189:** Host Migration, Disconnect Recovery & Anti-Desync: Graceful peer disconnect handling, host reassignment, and state reconciliation.
- **M190:** Phase 9 Multiplayer Architecture Lock: Verify server TypeScript check, offline zero-error boot, and PvP sync behavior.

### Phase 10 — Polish, Platform Hardening, Offline PWA & Release Lockdown (M191–M206)
- **M191:** Settings Menu, Fullscreen & Audio/Visual Sliders: src/ui/menus/SettingsMenu.tsx persistent music/SFX sliders, Fullscreen toggle button, screen-shake toggle, pixel-scaling, and high-contrast option.
- **M192:** Persistent Key Remapping Engine: Click-to-rebind all PC actions in Settings with conflict handling and Reset-to-Defaults.
- **M193:** Console Gamepad API Support: src/engine/core/GamepadAdapter.ts analog 360 flight stick, boost/air-brake triggers, and hat/combat buttons.
- **M194:** Responsive Mobile Touch Controls: src/ui/hud/TouchControls.tsx coarse-pointer virtual 96x96 joystick, Jump/Boost/Attack/drag-aim Hat/Brake/Interact/Heal buttons, and touch-action: none gesture lock.
- **M195:** Accessibility & Puzzle Fairness Suite: 3-tier puzzle hint UI drawer, Visual Rhythm-Assist toggle (100% playable muted), and crisp readable captions.
- **M196:** 60 FPS Object Pooling & Memory Hardening: Object pools for particles/projectiles/floating text and automatic inactive-chunk memory pruning.
- **M197:** Animated Pixel-Art Main Menu: src/ui/menus/MainMenu.tsx live parallax Low Crown title backdrop with Story Seed Picker (#295150), Gauntlet, Map Studio, Online PvP, and Settings.
- **M198:** Fresh-Save End-to-End & Canon Guardrail QA: Verify fresh-save playthrough, backup recovery, seed #295150 + random seeds, and every Canon Guardrail.
- **M199:** Vite Production Bundle & Chunk Optimization: Optimize Vite production build, lazy-load heavy editor/menus, and verify zero runtime/console warnings.
- **M200:** Auto-Pause Lifecycle & Background Audio Suspend: Create src/engine/core/LifecycleGuard.ts hooking visibilitychange (document.hidden) and focus-gated window blur (only after prior focus so headless Playwright never boots paused) to auto-pause active single-player gameplay and suspend Web Audio + window.__DW_QA__.verifyPlatformFeatures() baseline.
- **M201:** Fullscreen Controller & Pause/Settings Wiring: Create src/engine/core/FullscreenController.ts wrapping document.documentElement.requestFullscreen()/exitFullscreen() with fullscreenchange sync and safe .catch(() => {}) rejection guards; wire live Toggle Fullscreen buttons in CoreHud.tsx Pause Menu and SettingsMenu.tsx.
- **M202:** Multi-GB OPFS Storage Upgrade, JSON Save Export/Import & Desktop Folder Sync: Upgrade src/state/OpfsStorage.ts & src/state/SaveManager.ts (OPFS primary with navigator.storage.persist() + IndexedDB fallback), add validated .json Export/Import save backup + Private-Mode storage warning + optional Desktop Chrome/Edge "Link Local Save Folder" (window.showDirectoryPicker) in SaveSlotMenu.tsx.
- **M203:** Mobile Screen Lock, Rotate-to-Landscape Overlay & iOS Audio Unlock: Enforce touch-action: none, user-select: none, and overscroll-behavior: none on the game container, add src/ui/hud/OrientationGuard.tsx portrait-mobile "Rotate to Landscape" prompt (auto-hides in landscape, dismissible), and wire first touchend/pointerup Web Audio unlock for iOS Safari.
- **M204:** Offline PWA Manifest, Local Icons & Social Preview Meta Tags: Create public/manifest.webmanifest (name "Drifting Warrior: Race Against Time and Greed", display "standalone", orientation "landscape", theme/bg "#14182B") referencing pre-baked local /icon-192.png and /icon-512.png, and wire manifest, /favicon.svg, apple-mobile-web-app-capable, and Open Graph (/og-card.png) meta tags in index.html with zero external HTTP URLs.
- **M205:** Offline Service Worker (PWA Caching, WebSocket-Safe & Playwright-Safe): Create public/sw.js and src/engine/core/PwaRegistration.ts pre-caching guaranteed static paths (/, /index.html, /manifest.webmanifest) and dynamically caching same-origin Vite assets for offline Story/Gauntlet/Map Studio play while strictly bypassing ws://, wss://, and non-GET requests with zero Playwright console errors.
- **M206:** Final Production Release Lockdown: Final 13-test Superhuman Playwright verification (engine, campaign, Gauntlet, Map Studio, PvP, OPFS/IndexedDB, Fullscreen, Auto-Pause, Mobile Lock, and Offline PWA), complete ARCHITECTURE_LOG.md, and release sign-off.
