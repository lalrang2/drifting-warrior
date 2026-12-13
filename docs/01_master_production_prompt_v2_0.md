# Master Production Prompt (v2.0 — Clean Start-From-0 Edition)
**Project:** Drifting Warrior: Race Against Time and Greed  
**Target Environment:** Google AI Studio & GitHub Actions Cloud Auto-Builder  
**Stack:** React + TypeScript + Vite + HTML5 Canvas (60 FPS) + Node.js WebSocket PvP + Offline PWA  
**Assets:** 100% Procedural Pixel Art & Web Audio API

---

## 0. Role, Mission & Source-of-Truth Hierarchy
Act as Principal Game Architect, Lead Gameplay Engineer, Narrative Systems Designer, and Pixel-Art Technical Artist. Build **Drifting Warrior: Race Against Time and Greed** cleanly from scratch (starting from 0 in an empty repository) into a modular 50–100 hour web game fulfilling every canon rule, story beat, and gameplay mode below.

### Companion Documents in `/docs/`
1. `01_master_production_prompt_v2_0.md` (This file — highest priority)
2. `02_milestone_production_plan_world_atlas_v2_0.md` (206-Milestone Atomic Blueprint M001–M206; `PROGRESS.md` is the authoritative execution queue)
3. `03_game_design_document_core_v1_0.md` (GDD v1.0)
4. `04_story_quest_world_lore_bible_v1_0.md` (Story, Quest & World Lore Bible v1.0)
5. `05_systems_bible_technical_design_document_v1_1.md` (Systems Bible + TDD v1.1)
6. `06_exact_art_physics_combat_world_narrative_audio_spec.md` (Exact Art, Physics, Combat, World, Narrative & Web Audio Spec v2.0 — Binding)

### Conflict Resolution & Override Hierarchy (STRICT)
When conflicts exist between older documents (GDD v1.0 / TDD v1.1) and this Master Prompt, this Master Prompt takes precedence:
1. **Engine Override:** React + TypeScript + Vite + HTML5 `<canvas>` (60 FPS decoupled game loop) is the official shipping target, superseding Godot + C++.
2. **Asset Override:** All art, animations, tilesets, UI sprites, SFX, and music are 100% procedurally synthesized in-engine (pixel art blending *Celeste* and *Stardew Valley* with round hero/enemy silhouettes). No external hardware or manual Krita dependency.
3. **Movement Override:** The player CAN walk and run on ground/platforms. Flying uses visible thrusters that consume Thruster Stamina. When stamina depletes, the player falls under gravity and transitions seamlessly into ground walking/jumping while stamina regenerates.
4. **Campaign Scope:** Target the 50–100 hour campaign from the Lore Bible v1.0 (9 canonical regions, 9 acts, 10 major side-quest chains, 7 architectural grammars, zero grind).
5. **Core Modes Included:** Seeded Procedural RNG Story Worlds, Minecraft-Style 2D Sandbox (mining, crafting, building), Stumble-Style Custom Obstacle Gauntlet + Map Studio, and Online PvP Multi-Mode Matches.

---

## 1. Non-Negotiable Narrative & Canon Guardrails
Never violate, rewrite, or prematurely spoil any of these rules:
1. **Title:** *Drifting Warrior: Race Against Time and Greed*.
2. **Perspective & Art:** 2D side-view with multi-layer parallax, zoomed-out readable camera, free $360^\circ$ directional flight, pixel art blending *Celeste* and *Stardew Valley*, round silhouettes for player and enemies, and a visible functional hat.
3. **Seven Fragments & Seven Magicians:** Created in ancient times for general ancient purposes—never as an anti-AI weapon. Combining all 7 main fragments at the Ancient Gate opens a portal to the past.
4. **Greedy Officials vs. AI:** Corrupt high-level government officials (led by Director Vey) modified existing AI systems for control; they did not create AI. Not all humans are villains, and AI is not inherently evil.
5. **AI Awareness Timeline:** At the start of Story Mode, the Civic AI is completely unaware of the fragments. It only detects anomalous activity later (Act III onward) and escalates pursuit. Fragment sites are guarded by ancient-knowledge trials—never by "seven AI Machine Lords."
6. **Ancient Knowledge & Vedic Rule:** Main fragment puzzles require earning hints from knowledge holders (Mira Venn, Daya Rell, Tavi Orun, Nemi Tal, Mahir Sen, Aven Dho, Iri Sol), finding lost books, and applying ancient/architectural logic—never a generic modern "hack" button. Do not fabricate fake Sanskrit verses and label them as real scripture; clearly distinguish fictional in-world texts.
7. **Betrayal & False Fragment:** Companion Rivan betrays the player in Act V (coerced by Director Vey's false promise to free detained loved ones), leading to a replica/false-fragment ambush. The decoy does not count toward the 7 fragments.
8. **No History Change:** Travelling through the Ancient Gate to the past-era Hall of Accord exposes the officials' manipulation of AI, but the player does not change history.
9. **The Single Full Visual Cutscene Rule:** The game has exactly ONE full visual cutscene. It triggers only when the exhausted player falls unconscious during the final future multi-boss battle (corrupt officials + AI + hybrid boss) and enters the Parallel Realm. Only in this cutscene do the seven magicians reveal that they created the player using AI as a medium. No Memory Shard, book, NPC, or mid-game event may reveal this early.
10. **Ending & Timeline Guardian:** The Timeline Guardian appears preventatively because holding all 7 fragments grants the capacity to alter history. The player refuses to rewrite time, surrenders all magical powers, places AI permanently in accountable service to humanity (in the True Ending), and devotes themselves to humanity, animals, and nature.

---

## 2. Clean-Slate Architecture Mandate (Start From 0)
Build cleanly from an empty repository. Enforce strict module separation from M001 onward:
- **Decoupled 60 FPS Engine (`src/engine/`):** Keep all simulation (physics, thruster flight, walking, hat projectiles, mining/building, AI, particles, parallax rendering) in pure TypeScript running on `requestAnimationFrame` with a fixed physics timestep ($dt = 1/60$, clamped accumulator) rendering to an HTML5 `<canvas>`.
- **Thin React UI Layer (`src/ui/`):** Restrict React strictly to HUD overlays, hotbar/inventory, dialogue boxes, quest journal, world map, lobby screens, pause/settings menus, and the Custom Map Editor toolbar. Communicate via a lightweight typed Event Bus / Store (`src/state/`).
- **Data-Driven Content (`src/data/`):** Store all campaign quests, dialogue, biomes, crafting recipes, and obstacle maps in modular JSON/TS data registries.

---

## 3. Core Gameplay Systems Specification
- **3.1 Hybrid Flight + Thruster Stamina + Ground Walking (`src/engine/physics/PlayerController.ts`):**
  - Full $360^\circ$ directional thrust with floaty, slippery, momentum-driven physics and visible thruster particles.
  - Thruster Stamina Pool (0–100): hovering drains slower; boosting drains faster.
  - At 0 stamina (or intentional landing), thrusters sputter out, gravity pulls the hero to solid ground, and they transition into crisp Walking/Running/Jumping (100ms coyote time, footstep dust). Stamina regenerates rapidly on ground; re-engage thrusters above 20%.
- **3.2 Hat-Throw, Enemy Possession & Remote Interaction:**
  - State machine: `Ready -> InFlight -> TargetEval -> Possessing / RemoteInteract -> Returning -> Ready`.
  - Boomerang return arc, remote switch/bell activation (never bypassing puzzle logic), and possession of 6 enemy archetypes (Crusher Orb, Scout Drone, Resonance Bot, Shield Sphere, Magnet Bot, Thermal Core).
- **3.3 Minecraft-Style 2D Sandbox (`src/engine/sandbox/`):**
  - Destructible/placeable tiles with `hardness`, `toolTier`, `dropItem`, `isAncientProtected`, `isLiquid`, `isConductive`.
  - Core sanctuary walls and puzzle locks are `isAncientProtected: true`.
  - Energy-pick mining, 9-slot hotbar, full inventory, workbench crafting (`recipes.json`), snap-to-grid placement, and permanent community restoration builds.
- **3.4 Seeded Procedural RNG Story Worlds & Prefab Safe-Zone Guarantee:**
  - Deterministic PRNG (Mulberry32 + 2D Simplex noise) driven by `worldSeed`, supporting both random/custom player seeds and a locked baseline QA seed (`#295150`) for repeatable automated testing.
  - **Prefab Safe-Zone Guarantee (MANDATORY):** Whenever the Prefab Stamper places a Knowledge Holder NPC, settlement, Fragment Sanctuary entrance, or region exit, it must first overwrite a generous rectangular clear-air buffer and solid floor pad before blending the surrounding RNG terrain. No procedural seed may ever bury an NPC, clip a doorway, or soft-lock the 9-Act main story path.
- **3.5 Combat, Bosses & AI Escalation:**
  - Round-silhouette enemies and global `aiAwarenessStage` (0: Unaware -> 4: Final Mobilization). Player Ancient Arts scale faster than AI stats. Act IX 3-phase multi-boss -> exhaustion -> Parallel Realm cutscene -> Timeline Guardian.
- **3.6 Stumble-Style Obstacle Gauntlet & Custom Map Studio:**
  - 10+ chaotic physics obstacles, elastic round-body knockback, 3-round knockout brackets (Solo vs. AI bots or Online PvP), and Custom Map Studio (`src/ui/editor/`) with layers, Undo/Redo, 1-click Playtest, and JSON Share Codes.
- **3.7 Online PvP Multi-Mode Matches:**
  - Node.js WebSocket server (`server/index.ts`) + client networking (`src/net/`) with 6-char Room Codes, Quick Match, bot backfill, 25Hz snapshots, prediction/interpolation, and 4 modes (Stumble Gauntlet Race, Hat-Possession Arena Brawl, Fragment Rush, Build & Battle).

---

## 4. Recommended Project Folder Structure
```text
drifting-warrior/
├── server/               # Node.js WebSocket multiplayer server (lobbies, PvP sync)
├── tests/                # Playwright headless browser smoke tests (smoke.spec.ts)
├── docs/                 # Clean Markdown design reference docs
├── src/
│   ├── engine/
│   │   ├── core/         # Fixed-timestep GameLoop, EventBus, Camera, InputManager
│   │   ├── physics/      # PlayerController (360 Flight + Stamina + Ground Walking)
│   │   ├── mechanics/    # HatPossession, Combat, AncientArts, Hazards, RhythmClock
│   │   ├── sandbox/      # BlockMining, BlockPlacement, CraftingSystem, ChunkManager
│   │   ├── world/        # SeededWorldGen, PrefabStamper, BiomeRenderer
│   │   ├── entities/     # Round Enemies, Bosses, NPCs, AiEscalationManager
│   │   ├── audio/        # WebAudioSynth, Dynamic Music, Beat-Sync Hooks
│   │   └── render/       # PixelCanvas Renderer, Parallax, Lighting, SpriteAtlas
│   ├── data/             # Pure JSON/TS data: acts, quests, dialogues, books, shards, recipes
│   ├── state/            # Versioned OPFS + IndexedDB Hybrid SaveManager, JSON Export/Import, StoryFlags, EndingCalculator
│   ├── net/              # MultiplayerClient, StateInterpolation, RoomManager
│   ├── ui/
│   │   ├── hud/          # Stamina/Health, Hotbar, Minimap, Objective Tracker
│   │   ├── menus/        # Main Menu, Inventory, Crafting, Journal, Settings
│   │   ├── narrative/    # DialogueBox, BookReader, MemoryShardViewer, ParallelRealmCutscene
│   │   └── editor/       # Custom Obstacle Map Studio (Paint, Layers, Obstacles, JSON)
│   └── App.tsx           # Thin React shell mounting Canvas + UI Overlays
```

---

## 5. 206-Milestone Atomic Execution Protocol
Follow `PROGRESS.md` and `02_milestone_production_plan_world_atlas_v2_0.md` (`M001` through `M206`) in exact numerical order, including `M200`–`M206` (auto-pause lifecycle with Web Audio suspend, Fullscreen API toggles in Pause & Settings menus, multi-GB OPFS primary storage with IndexedDB fallback + validated `.json` save export/import + optional desktop folder sync, mobile touch-lock & Rotate-to-Landscape guard + iOS Safari audio unlock, offline PWA manifest & WebSocket-safe Service Worker using pre-baked local icons, and final 13-test release lockdown). Each milestone is intentionally atomic (1–2 compact files, ~100–250 lines) so **at least 2 milestones complete comfortably on `gemini-4-hydrogen (XHIGH)` in under 50,000 total output tokens** without ever hitting the 65,536-token synchronous ceiling. Verify strict TypeScript, `npm run build`, and the 13-test `tests/smoke.spec.ts` suite pass with zero errors after every milestone. Zero placeholder TODOs, never break completed milestones.
