# Systems Bible & Technical Design Document (v1.1 — Cloud Automation Edition)
**Project:** Drifting Warrior: Race Against Time and Greed

---

## 1. Engine Module Boundaries (`src/`)
Keep every system decoupled so changes in one module never corrupt another:
| Module | Owns | Must NOT Own |
| :--- | :--- | :--- |
| **Input (`src/engine/core/InputManager.ts`)** | Keyboard, mouse, gamepad, touch -> unified gameplay actions + 120ms buffering. | Story flags or enemy rules. |
| **Player (`src/engine/physics/PlayerController.ts`)** | $360^\circ$ flight, stamina pool, gravity fall, ground walking/jumping, collision response. | Quest rewards or UI layout. |
| **Camera (`src/engine/core/Camera.ts`)** | Zoomed-out framing, look-ahead, clamps, 5-layer parallax math. | Gameplay truth (e.g., enemy HP). |
| **Hat (`src/engine/mechanics/HatPossession.ts`)** | Throw arc, target eligibility, possession timer/hand-off, remote switch routing. | Quest progression data. |
| **Combat & AI (`src/engine/entities/`)** | Hitboxes, i-frames, knockback, enemy state machines, bosses, `aiAwarenessStage`. | Save serialization or lore text. |
| **Sandbox (`src/engine/sandbox/`)** | Chunked $16 \times 16$ tiles, mining, `isAncientProtected`, placement, crafting, water flow. | Narrative dialogue state. |
| **World (`src/engine/world/`)** | Seeded PRNG (`worldSeed` + `#295150`), macro-region graph, Prefab Stamper + Safe-Zone Guarantee. | Editor-only UI controls. |
| **Narrative & Persistence (`src/state/`)** | Story flags, quests, books, Memory Shards, `EndingCalculator`, versioned OPFS + IndexedDB hybrid `SaveManager` with `.json` export/import. | Low-level physics or rendering. |
| **UI (`src/ui/`)** | Thin React overlays (HUD, hotbar, dialogue, journal, Atlas minimap, editor, lobbies). | 60 FPS simulation loops. |

---

## 2. Core State Machines
- **Player Movement States:** `AirborneDrift`, `AirborneThrust`, `AirborneBoost`, `AirBrake`, `AirDash`, `StaminaFall`, `WallSlide`, `GroundIdle`, `GroundWalk`, `GroundJump`, `Possessing`, `Tumble`, `HitKnockback`, `ScriptedCutscene`.
- **Hat States:** `Ready` -> `InFlight` -> `TargetEval` -> (`Possessing` | `RemoteInteract`) -> `Returning` -> `Ready`. Failure/interruption must never leave the hat permanently unavailable.
- **AI Escalation Stages (`aiAwarenessStage`):** `0: Unaware` (Prologue–Act II) -> `1: Investigating` (Act III) -> `2: Active Pursuit` (Act IV) -> `3: Regional Lockdown` (Act V–VI) -> `4: Final Mobilization` (Act VII–IX).

---

## 3. Persistence & Save/Load Requirements (`SaveManager.ts`)
- **Versioned Schema:** Store `schemaVersion`, `worldSeed`, modified chunk diffs, player position/upgrades/Ancient Arts, inventory/hotbar, 7 main fragments (separate from optional shards/decoy), quests, books, Memory Shards, `aiAwarenessStage`, story flags, and settings.
- **Safety Rules:** Atomic writes with a backup slot so an interrupted save never corrupts the previous valid save. Loading must restore all related systems consistently (e.g., collected fragments never respawn).
- **Multi-GB Hybrid Storage (`M075`–`M077`, `M202`):** Prefer Origin Private File System (`navigator.storage.getDirectory()`) with `navigator.storage.persist()` and automatic IndexedDB fallback, expose validated `.json` Save Export/Import, display a non-blocking warning in private/restricted storage mode, and support optional desktop folder sync (`window.showDirectoryPicker()`).

---

## 4. Accessibility & Audio Specifications
- **Web Audio (`src/engine/audio/`):** Procedural multi-channel biome music, SFX, and a beat-synced `RhythmClock` driving music-timed gates and gong puzzles.
- **Accessibility:** Remappable controls, Gamepad API + mobile touch controls, optional 3-tier puzzle hints (Level 1: environmental cue, Level 2: journal reminder, Level 3: direct relationship hint), and **Visual Rhythm-Assist Mode** so all music puzzles are 100% playable muted.
- **Platform Hardening, Fullscreen, Mobile Lock & Offline PWA (`M200`–`M205`):** Auto-pause active single-player gameplay and suspend Web Audio on `visibilitychange` (`hidden`) and focus-gated `window.blur`; provide rejection-safe Fullscreen API toggles in both Pause and Settings menus; enforce `touch-action: none`, `user-select: none`, `overscroll-behavior: none`, portrait-mobile Rotate-to-Landscape prompt, and iOS Safari first-tap Web Audio unlock; ship `public/manifest.webmanifest` (pre-baked local icons) and WebSocket-safe offline Service Worker (`public/sw.js`).

---

## 5. Mandatory QA & Regression Acceptance Criteria
1. **Build & Boot:** `npm run build` succeeds with zero TypeScript errors; the 13-test Playwright `tests/smoke.spec.ts` suite boots with zero console/page errors and verifies engine, campaign, Gauntlet/Map Studio, PvP, OPFS/IndexedDB, Fullscreen, Auto-Pause, Mobile Lock, and Offline PWA.
2. **Movement:** $360^\circ$ floaty thruster flight drains stamina; 0 stamina drops hero smoothly into ground walking/jumping with rapid recharge.
3. **Seed Safety:** Both baseline QA seed `#295150` and random seeds connect all 9 regions with clear-air buffers and solid floor pads around every NPC, sanctuary door, and exit.
4. **Sandbox Integrity:** Players mine/craft/build freely, but `isAncientProtected: true` tiles cannot be mined to bypass puzzles.
5. **Canon Lock:** AI starts unaware (Stage 0); 7 fragments open Ancient Gate (decoy excluded); past visit changes no history; origin revealed ONLY in Act IX Parallel Realm cutscene; all endings preserve power surrender.