# Exact Production Specification — Zero-Ambiguity Implementation Bible (v2.0 — Complete Lock)
**Project:** Drifting Warrior: Race Against Time and Greed  
**Role:** Companion to `01`–`05` in `/docs/`. Eliminates all `TBD` gaps in visuals, physics, combat, world dimensions, puzzles, narrative depth, and Web Audio so the autonomous builder never resorts to flat rectangles, generic switches, arbitrary physics, or repetitive bleeps.

---

## 1. Procedural Pixel-Art, Palette, Auto-Tiling & Lighting Spec (`M081`–`M091`)

### 1.1 Virtual Canvas & Pixel Grid Rules (MANDATORY)
- **Internal Resolution:** $640 \times 360$ virtual pixels (`16:9`), integer-scaled to fill viewport with `image-rendering: pixelated` and `ctx.imageSmoothingEnabled = false`.
- **Tile Size:** $16 \times 16$ pixels. Every world tile, sprite, and UI icon is pre-baked into offscreen `HTMLCanvasElement` atlases at startup—**NEVER** draw raw untextured `fillRect` boxes or flat `arc` circles for terrain, hero, or enemies.
- **Outline & Shading Rule:**
  - Every character, enemy, and foreground prop MUST have a **1px dark-tinted outline** (hue-shifted toward deep indigo/plum/umber—**never** pure `#000000`).
  - Every sprite and tile MUST use **at least 3-tone shading**: warm highlight (top-left light source), saturated midtone, and cool hue-shifted shadow, plus subtle 2×2 Bayer checkerboard dithering on stone, foliage, and sky gradients.
  - **Regime Layering Visual Rule:** Modern AI/regime tiles (bolted steel plates, rivets, red/amber LED strips) must visibly overlap weathered ancient carved stone seams.

### 1.2 Locked 9-Biome Hex Color Ramps (Celeste × Stardew Valley Blend)
| Region | Sky Top -> Horizon | Primary Terrain (Light / Mid / Shadow) | Ancient Stone / Accent | Regime Metal / Hazard | Ambient Glow |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **0. The Low Crown** | `#2B3359` -> `#6A7AA6` | `#A89F91` / `#7C7267` / `#4A433D` | `#D8C7A8` / `#5CA4A9` | `#4F5D75` / `#E07A5F` | `#F2CC8F` |
| **1. Rootwater Basin** | `#2E5E6E` -> `#9AD1C8` | `#6AB04C` / `#3D7A47` / `#224833` | `#B8B29A` / `#48CAE4` | `#52606D` / `#F4A261` | `#90E0EF` |
| **2. Spindle Heights** | `#3A6EA5` -> `#DCEEFB` | `#C9D6DF` / `#8FA3B5` / `#52657A` | `#E8D8B0` / `#72EFDD` | `#3D4852` / `#FF9F1C` | `#CAF0F8` |
| **3. Drowned Archive** | `#14213D` -> `#284B63` | `#5C7AEA` / `#354F73` / `#1B2A4A` | `#C7B89E` / `#64DFDF` | `#3B4252` / `#E63946` | `#80FFDB` |
| **4. Emberglass Reach** | `#6B2D2C` -> `#F4A261` | `#E76F51` / `#B54834` / `#6A241E` | `#F1D3A1` / `#FFD166` | `#4A4E69` / `#FF4D6D` | `#FFE599` |
| **5. Hollow Meridian** | `#1A1423` -> `#372549` | `#774C60` / `#4A2E4B` / `#26162E` | `#B75D69` / `#C77DFF` | `#3C3F58` / `#FF5D8F` | `#E0AAFF` |
| **6. Verdant Circuit** | `#2D4A3E` -> `#A3C9A8` | `#84A98C` / `#52796F` / `#2F3E46` | `#CAD2C5` / `#56CFE1` | `#5C677D` / `#F9C74F` | `#B7E4C7` |
| **7. Aerie of Bells** | `#4A55A2` -> `#F8E8EE` | `#E2D9C8` / `#B4A792` / `#736859` | `#F4E2B8` / `#FFD700` | `#495057` / `#EF476F` | `#FFF3B0` |
| **8. Hall of Accord** | `#1F2937` -> `#8ECAE6` (Past) / `#3A1F2B` (Future) | `#D9C5A0` / `#9E8C6C` / `#5E503F` | `#F6E7CB` / `#00B4D8` | `#2B2D42` / `#D90429` | `#FFD166` |

### 1.3 Sprite Dimensions, Silhouettes & Animation Frame Counts
- **Hero (Drifting Warrior):** $24 \times 24$ px canvas (round body $14 \times 14$ px centered, distinct wide-brimmed ancient hat $18 \times 7$ px on top, dual side/bottom thruster nozzles $4 \times 4$ px).
  - Required animation cycles: `Idle` (4f, 6 FPS bob), `Thrust` (4f, 12 FPS tilted into velocity + nozzle flare), `Boost` (4f, 16 FPS stretched + bright teal/gold core), `StaminaFall` (3f, 10 FPS sputtering gray smoke), `Walk` (6f, 10 FPS bouncy round step), `Jump` (2f: rise/apex), `HatThrow` (3f: windup/release/hatless), `Hit` (2f: white flash + squash).
- **Round Enemies:** $20 \times 20$ px (standard) to $28 \times 28$ px (heavy). All share a readable round chassis with glowing optical eye/core that flashes bright amber/red for **400ms** before every attack telegraph.
- **Bosses:** $48 \times 48$ px to $64 \times 64$ px multi-part articulated round/armored rigs with distinct phase-damage cracks and glowing weak cores.
- **NPCs & Wildlife:** NPCs $20 \times 24$ px with unique silhouette props (Mira's satchel, Daya's water staff, Tavi's wind-goggles, Iri's bell chime) + $32 \times 32$ px expressive pixel dialogue portraits (`neutral`, `happy`, `worried`, `determined`). Wildlife $8 \times 8$ px to $12 \times 12$ px (birds, glowing moths, pond frogs, root-foxes).

### 1.4 4-Bit Auto-Tiling & 5-Layer Parallax Depth
- **16-Variant Neighbor Bitmask (`N=1, E=2, S=4, W=8`):** Every solid terrain tile checks its 4 cardinal neighbors and selects the matching pre-baked edge variant:
  - Exposed Top (`N=0`): lush grass/moss overhang, snow/ash crust, or riveted metal lip + 2px top highlight.
  - Exposed Bottom (`S=0`): beveled stone underside + occasional hanging vines/stalactites.
  - Exposed Sides (`E=0` or `W=0`): rounded 2px corner chamfer and vertical trim.
  - Interior (`15`): subtle brick/stone mortar seams and rare 10% decorative crack/fossil/rivet variants.
- **5-Layer Parallax Math:** Layer 0 (Sky gradient + celestial body, scroll $0.05\times$), Layer 1 (Distant horizon silhouettes tinted 45% toward horizon color, $0.15\times$), Layer 2 (Mid-far architecture/aqueducts/floating towers tinted 25%, $0.35\times$), Layer 3 (Near-background ruins/trees/pipes, $0.65\times$), Layer 4 (Gameplay tilemap + entities, $1.0\times$), Layer 5 (Optional foreground silhouette beams/vines, $1.15\times$).
- **Dynamic 2D Lighting & Bloom:** Render an offscreen darkness/ambient tint canvas at half resolution ($320 \times 180$), punch radial soft light cones for torches, runes, thrusters, and fragments using `globalCompositeOperation = 'destination-out'`, then composite additive bloom halos (`'lighter'`) at 35% opacity.

---

## 2. Exact Flight, Stamina & Ground Physics Constants (`M010`–`M018`)

All simulation runs in `src/engine/physics/PlayerController.ts` at fixed $\Delta t = 1/60\text{ s}$ (clamped max frame delta $0.05\text{ s}$). Units are in virtual pixels (`px`) and seconds (`s`).

### 2.1 Airborne $360^\circ$ Thruster Flight
- **Hitbox:** Circle/rounded-AABB $12 \times 14$ px centered on hero.
- **Normal Thrust Acceleration:** $a_{\text{thrust}} = 520\text{ px/s}^2$ (diagonal input normalized to unit vector so diagonals are never faster).
- **Boost Acceleration:** $a_{\text{boost}} = 860\text{ px/s}^2$.
- **Max Air Speed:** $v_{\text{max,air}} = 165\text{ px/s}$ (normal), $v_{\text{max,boost}} = 245\text{ px/s}$ (boosting).
- **Floaty Momentum / Air Drag:** Exponential velocity damping $v \leftarrow v \cdot (1 - 2.4 \cdot \Delta t)$ when coasting (gives signature slippery, momentum-driven drift without feeling out of control).
- **Air-Brake / Stabilize (`Shift` / `LT`):** Increases damping to $v \leftarrow v \cdot (1 - 9.5 \cdot \Delta t)$ and zeroes micro-drift below $8\text{ px/s}$.
- **Gentle Flight Gravity:** $g_{\text{flight}} = 55\text{ px/s}^2$ (subtle downward float when not thrusting upward).

### 2.2 Thruster Stamina Pool & Gravity Fall
- **Pool Range:** $0.0$ to $100.0$ (expandable to $140.0$ via Ancient Art #1).
- **Drain Rates:**
  - Hovering / light thrust: $14\text{ /s}$
  - Full directional thrust: $20\text{ /s}$
  - Boost thrust: $38\text{ /s}$
- **Low-Stamina Warning:** Below $25.0$ -> HUD bar pulses amber, thruster flame flickers, soft pitch-down sputter SFX.
- **Depletion (`stamina <= 0`):** Enters `StaminaFall` state (`isStaminaLocked = true`). Gravity increases to full $g_{\text{fall}} = 720\text{ px/s}^2$ (terminal velocity $340\text{ px/s}$). Horizontal air steering remains responsive ($280\text{ px/s}^2$) so players can aim their landing.
- **Regeneration & Re-Engage:**
  - On solid ground (standing/walking): $+55\text{ /s}$ (full recharge in ~1.8s).
  - Gliding without thrust (not locked): $+8\text{ /s}$.
  - Unlock threshold: `isStaminaLocked` clears once `stamina >= 20.0`.

### 2.3 Ground Walking, Running, Jumping & Juice
- **Walk / Run Speed:** $v_{\text{walk}} = 115\text{ px/s}$, ground acceleration $950\text{ px/s}^2$, ground friction/deceleration $1100\text{ px/s}^2$ (crisp Hollow-Knight-grade stop).
- **Jump Physics:** Initial velocity $v_{\text{jump}} = -255\text{ px/s}$. Releasing Jump early while rising multiplies $v_y \leftarrow v_y \cdot 0.48$ (variable jump height).
- **Coyote Time & Input Buffering:** `100ms` coyote time after walking off a ledge; `120ms` jump/hat input buffer.
- **Wall-Slide & Bounce:** Touching a wall while falling caps downward speed at $85\text{ px/s}$; airborne high-speed wall impact ($|v| > 180\text{ px/s}$) applies elastic bounce restitution $e = 0.35$ + 2-frame hit-stop + dust puff.
- **Movement Juice:** Landing squash $(1.22, 0.78)$ lerping back to $(1.0, 1.0)$ over `140ms`; jump stretch $(0.84, 1.18)$; hit-stop `50ms` on melee/hat impact; micro screen-shake amplitude `2.5px` decaying over `160ms`.

---

## 3. Hat Possession, 6 Archetypes, Combat & Act IX Multi-Boss Spec (`M021`–`M040`, `M155`–`M157`)

### 3.1 Hat Boomerang & Possession Constants
- **Throw Speed:** $340\text{ px/s}$, **Max Range:** $150\text{ px}$, **Return Speed:** $390\text{ px/s}$ (homing smoothly to hero; hard safety timeout `1.4s` guarantees hat never gets stuck).
- **Remote Interaction:** Hits levers, pressure bells, and ancient switches within range, emitting a golden chime + ring ripple. Cannot trigger switches behind `isAncientProtected` locked doors without solving the architectural puzzle.
- **Possession Rules:** Duration `10.0s` (visible circular ring gauge around possessed enemy). Press `E` / `Right-Click` to release early (ejects hero upward with `400ms` invulnerability and full stamina).

### 3.2 The 6 Possessable Round Enemy Archetypes (Distinct Playable Kits)
| Archetype | Base HP | Movement While Possessed | Unique Primary Ability (`Left-Click` / `Space`) | Puzzle / Combat Role |
| :--- | :---: | :--- | :--- | :--- |
| **1. Crusher Orb** | 60 | Heavy ground roll ($130\text{ px/s}$), high knockback | **Seismic Slam:** Smashes cracked stone walls & stuns nearby bots ($35\text{ dmg}$). | Opens hidden caves & breaks armored shields. |
| **2. Scout Drone** | 35 | Fast $360^\circ$ flight ($200\text{ px/s}$), zero stamina drain | **Phase Cloak:** Passes safely through timed laser/electric gates for `2.5s`. | Reaches switches behind security beams. |
| **3. Resonance Bot** | 45 | Smooth hover ($120\text{ px/s}$) | **Harmonic Pulse:** Emits visible soundwave ring revealing hidden walls & ringing tuning pillars. | Core Hollow Meridian & Aerie acoustics. |
| **4. Shield Sphere** | 75 | Slow hover ($95\text{ px/s}$) | **Reflector Dome:** Blocks & reflects enemy energy bolts back at $1.5\times$ damage. | Counters executive turrets & boss lasers. |
| **5. Magnet Bot** | 50 | Agile hover ($140\text{ px/s}$) | **Polarity Tether:** Pulls metal counterweights/crates or flings scrap projectiles ($25\text{ dmg}$). | Spindle Heights & Verdant Circuit mechanisms. |
| **6. Thermal Core** | 55 | Float ($115\text{ px/s}$), heat-immune | **Solar Vent:** Melts frozen/sealed wax locks & powers thermal updraft vents. | Emberglass Reach & Drowned Archive locks. |

### 3.3 Combat Scaling & AI Escalation Formula
- **Hero Base Stats:** Max HP `100` (scales to `180` across campaign), Hat Strike `18 dmg` (scales to `48 dmg` with Ancient Arts), Invulnerability Frames `750ms`.
- **Asymmetric Scaling Rule:** Player effective DPS scales by $\times 1.28$ per Act via Ancient Arts, while enemy HP scales by only $\times 1.12$ per `aiAwarenessStage` (`0`–`4`). Difficulty rises through smarter telegraph combinations and patrol coordination, **never** bullet-sponge HP.

### 3.4 Act IX 3-Phase Multi-Boss Spec (`M155`–`M158`)
1. **Phase 1 — Director Vey's Executive Mech (`450 HP`):** Armored bipedal/hovering round-core mech. Attacks: (a) Sweeping Gold Laser (telegraphed `600ms` line), (b) Deployable Shield Turrets (possessable with Hat to reflect shots), (c) Ground Shockwave requiring thruster lift. Helped communities disable its outer shield generator at 50% HP.
2. **Phase 2 — Civic AI Avatar (`520 HP`):** Geometric floating sphere surrounded by rotating data-rings. Attacks: (a) Beat-Synced Rhythm Beams tied to `RhythmClock`, (b) Gravity-Flip Pulse (`3s`), (c) Seeker Orbs (possessable to shatter its ring armor).
3. **Phase 3 — Combined Human-AI Hybrid (`650 HP`):** Vey overrides the Avatar directly. Attacks combine sweeping lasers, collapsing arena floor tiles, and high-speed dashes.
   - **Mandatory Exhaustion Trigger:** When Phase 3 reaches `15% HP` (or after `75s` of Phase 3 survival), a scripted surge drains hero stamina to `0` and drops hero unconscious -> triggers **THE ONLY FULL VISUAL CUTSCENE (Parallel Realm)** where the 7 magicians reveal they created the player using AI as a medium -> hero returns with restored resolve to finish the Hybrid, then faces the **Timeline Guardian** preventatively.

---

## 4. World Dimensions, Ore Curves, Liquid Sim & 7 Architectural Puzzles (`M041`–`M054`, `M069`–`M071`)

### 4.1 Macro-Region Dimensions & Seed `#295150`
- **Region Size:** Each of the 9 canonical regions spans **$12 \times 8$ chunks** ($192 \times 128$ tiles = $3072 \times 2048$ virtual px), connected via verified inter-region portals in the Macro-Region Graph.
- **Prefab Safe-Zone Guarantee:** Before blending RNG Simplex noise terrain, the Prefab Stamper MUST carve a clear-air rectangle of at least **$18 \times 12$ tiles** above a **$20 \times 3$ tile** solid `isAncientProtected: true` floor pad for every Knowledge Holder NPC, settlement hub, Fragment Sanctuary entrance, and region portal.
- **Ore & Resource Distribution (per region):** Stone/Timber (common surface/upper, `12%` vein density), Scrap Metal (near regime structures, `8%`), Emberglass (Emberglass Reach mid/deep, `5%`), Resonance Crystal (Hollow Meridian deep, `4%`).
- **2D Water Simulation:** Runs at `10 Hz` (every 6th physics frame) on active chunks only. Each water cell stores level `0..8`; flows downward first, then equalizes horizontally with neighbors. Sluice gates toggle `isSolid` to visibly flood/drain Rootwater Basin and Drowned Archive basins.

### 4.2 Concrete Mechanics for All 7 Architectural Grammars (Zero "Generic Switch" Puzzles)
| Grammar | Region | Interactive World Elements | Exact Solution Rule |
| :--- | :--- | :--- | :--- |
| **1. Water Stewardship** | Rootwater Basin | Stepped stone cisterns, 3 sluice valves, mineral water-line marks | Match water levels in all 3 stepped tanks to the ancient mineral marks carved on the walls so overflow floats the sanctuary counterweight bridge. |
| **2. Air & Balance** | Spindle Heights | Rotatable wind vanes, counterweight pulleys, visible wind tunnels | Rotate 3 wind vanes to redirect gusts into the hollow central tower, lifting the heavy stone counterweight to align the observatory sightline. |
| **3. Memory & Record** | Drowned Archive | Dry/wet index plaques, acoustic echo tubes, water-lock doors | Cross-reference 3 catalogue symbols found in dry, flooded, and cave stacks to set the 3-dial archive index (never brute-forceable without reading the recovered clues). |
| **4. Heat & Shade** | Emberglass Reach | Pivoting bronze mirrors, sun-shaft beams, thermal vents | Angle 3 mirrors to bounce a sunbeam through shade corridors onto the solar receiver while avoiding overheating vents (cooling in shade pockets). |
| **5. Resonance & Structure** | Hollow Meridian | 4 tuned crystal pillars, Resonance Bot / Hat bell strikes | Strike the 4 pillars in ascending pitch order matching the acoustic echo ripples revealed in the cavern walls to shatter the harmonic seal. |
| **6. Ecological Integration** | Verdant Circuit | Local maintenance bots, irrigation valves, solar shutters | Reroute 2 maintenance bots (via Hat/local terminal) to tend water & light simultaneously so living roots grow across the gap to the Living Foundry. |
| **7. Assembly & Consent** | Aerie of Bells | 5 aligned civic bell towers synced to `RhythmClock` | Ring the 5 bells on-beat (with full Visual Rhythm-Assist rings) in the sequence synthesizing the 6 prior regional glyphs to open the Assembly Sanctuary. |

---

## 5. Narrative Depth, Book Prose & Exact Ending Thresholds (`M101`–`M162`)

### 5.1 Anti-Shortcut Content Minimums
- **Knowledge Holder Dialogues:** Every major NPC (Mira Venn, Daya Rell, Tavi Orun, Nemi Tal, Mahir Sen, Aven Dho, Iri Sol, Rivan) MUST have at least **4 distinct state-reactive dialogue trees** (`initial`, `task_active`, `region_restored`, `post_betrayal`), with **4–8 substantive lines** per conversation and at least **1 meaningful player choice** per quest chain. **Anti-Orphan Rule (`M064` -> `M102`):** The starter Low Crown NPC introduced at `M064` MUST be **Mira Venn** (`id: 'mira_venn'`) so when `M102` expands Mira Venn and Rivan to all 4 state-reactive trees, zero orphan 1-tree placeholder NPCs remain to break `minStatesPerMajorNpc >= 4`.
- **Lost Books & Architectural Notes:** Each of the 7 required lost books MUST contain **3 readable pages** (`120–180 words` total) clearly labeled as fictional in-world texts (never fabricated real Vedic scripture), embedding the exact logical clue needed for that region's architectural puzzle.
- **Memory Shards (18 total across 6 sets):** Each shard contains a vivid 3-line audio/visual echo transcript and metadata `spoilerGuardPassed: true`. **Zero** shards may mention or imply the 7 magicians creating the player.

### 5.2 Exact 6-Variable Ending Calculator (`src/state/EndingCalculator.ts`)
Each variable is tracked cleanly on a `0` to `100` scale:
- `communityTrust` (0–100): `+15` per major region restoration + `+10` per completed civic side chain.
- `knowledgeRecovery` (0–100): `+12` per recovered lost book + `+5` per architecture investigation / Memory Shard set.
- `aiAccountability` (0–100): `+25` for helping Drowned Archive preservation AI, `+35` for Verdant Circuit maintenance charter (*A Garden in the Machine*), `+40` for *The Robot Who Kept the Garden*.
- `ecologicalRecovery` (0–100): `+35` for Rootwater Basin restoration, `+35` for *The Small Lives Route* animal refuge, `+30` for Verdant Circuit pollinator corridor.
- `rivanResolution` (`'unconfronted' | 'rejected' | 'supervised_restitution' | 'cooperated'`): Set explicitly by Act VII & *The Price of a Promise*.
- `officialControl` (0–100, starts at `100`): Drops by `-15` per exposed regime override/ledger/detention record.

**Deterministic Ending Selection Priority:**
1. **Optional Secret Ending (*The Quiet Horizon*):** True Ending criteria met **AND** optional 8th fragment (`hasFragmentOfWill === true`). Still surrenders all magical powers; adds extended epilogue of thriving human-AI-nature harmony.
2. **True Ending (*The Eternal Balance*):** `communityTrust >= 65` AND `aiAccountability >= 60` AND `ecologicalRecovery >= 60` AND `officialControl <= 40` AND `rivanResolution !== 'unconfronted'`.
3. **Betrayal Ending (*Fractured Accord*):** `rivanResolution === 'unconfronted'` OR (`officialControl > 70` AND `aiAccountability < 30`).
4. **Bad Ending (*Cycle Repeats*):** `officialControl > 60` AND `communityTrust < 40`.
5. **Neutral Ending (*The Guardian's Choice*):** Fallback when crisis is resolved but restoration/accountability thresholds are partially met.

---

## 6. Procedural Web Audio Music, Mixing & RhythmClock Spec (`M093`–`M098`)

### 6.1 Master Audio Graph (Zero Ear Fatigue)
All sound in `src/engine/audio/WebAudioSynth.ts` MUST route through:
`[Voices] -> [BiquadFilter (LowPass 2800Hz)] -> [StereoPanner] -> [Master Gain (0.65)] -> [DynamicsCompressorNode (-18dB threshold, 4:1 ratio)] -> [AudioContext.destination]`.
- **Voice Separation:** Every biome track layers **4 independent channels**: (1) Warm Triangle/Sine Sub-Bass, (2) Filtered Sawtooth/Triangle Ambient Pad with slow `1.2s` attack/release envelope, (3) Plucked Sine/FM Lead Melody with subtle delay echo, (4) Soft Noise-Burst Percussion/Shaker.

### 6.2 Locked Biome Musical Scales & BPM Table
| Region | Musical Mode / Scale | Root | BPM | Mood & Instrumentation |
| :--- | :--- | :---: | :---: | :--- |
| **0. Low Crown** | Dorian | D | 92 | Reflective urban pulse, soft Rhodes-like sine chords |
| **1. Rootwater Basin** | Major Pentatonic | G | 86 | Warm Stardew-style plucked harp & gentle water marimba |
| **2. Spindle Heights** | Lydian | F | 104 | Airy floating flute-sine lead, sweeping wind filter pad |
| **3. Drowned Archive** | Natural Minor | C | 76 | Echoing underwater glass-bell tones, deep sub-bass |
| **4. Emberglass Reach** | Phrygian Dominant | E | 98 | Sun-baked plucked strings, dry shaker percussion |
| **5. Hollow Meridian** | Whole-Tone / Dorian | A | 82 | Resonant crystal chimes, long cavern delay tail |
| **6. Verdant Circuit** | Mixolydian | D | 100 | Hopeful organic synth-pluck + warm rhythmic pulse |
| **7. Aerie of Bells** | Major / Lydian | B♭ | 110 | Sweeping open brass-pad + harmonic temple bell overtones |
| **8. Hall of Accord / Boss** | Harmonic Minor | D | 124 (Boss) / 80 (Past) | Driving bass ostinato + urgent arpeggio (Boss); solemn choral pad (Past) |

### 6.3 Beat-Synced `RhythmClock` & Procedural SFX
- **`RhythmClock`:** Tracks exact `AudioContext.currentTime` phase against current biome BPM, firing `onBeat(beatIndex)` and `onHalfBeat` events. Broadcasts normalized `beatProgress (0..1)` so music-timed gates, platforms, and Aerie bells pulse visually in perfect sync (**100% playable muted** via Visual Rhythm-Assist rings).
- **Required Procedural SFX:** Thruster hum (filtered pink noise + pitch-mapped to speed), low-stamina sputter (gated noise burst), footstep taps (short filtered impulse), hat boomerang whoosh (bandpass frequency sweep), possession chime (ascending major 7th arpeggio), mining crack/break (pitched noise + woody thud), fragment fanfare (warm 4-note resonant chord).
---

## 7. Complete Controls, Input Disambiguation, Gamepad/Touch, Camera, Platforming & Biome Physics (`M005`–`M020`, `M046`–`M054`, `M109`–`M118`, `M192`–`M194`)

### 7.1 Zero-Conflict PC Controls & Hotbar Disambiguation (`M007`–`M008`, `M055`, `M059`)
- **Movement & Ground-to-Flight Hand-Off:**
  - `WASD` / `Arrow Keys`: Crisp walking/running on solid ground (`115 px/s`); $360^\circ$ directional thruster flight when airborne (diagonal vectors normalized to unit length; zero-vector guard prevents `NaN` on opposing keys). Pressing `W` / `ArrowUp` while grounded immediately ignites thrusters into `AirborneThrust` takeoff unless `isStaminaLocked === true`.
  - `Space`: Triggers `GroundJump` (`-255 px/s`) when grounded (or within `100ms` coyote time); triggers `AirborneBoost` (`860 px/s^2`, `38/s` stamina drain) while airborne.
  - `ShiftLeft` / `ShiftRight`: `AirBrake` (`9.5` damping, zeroes micro-drift `< 8 px/s`) while airborne.
- **Zero-Conflict Action & UI Keybinds:**
  - `Right-Click` (always `preventDefault()` on `contextmenu` over `<canvas>`) or `KeyE`: Hat Boomerang Throw / Early Possession Release.
  - `Left-Click`: Strictly disambiguated by active Hotbar slot—**Slot 1** is permanently locked to **Combat / Hat-Blade** (default active on boot); **Slot 2** is permanently locked to **Energy-Pick** (mines non-protected tiles); **Slots 3–9** hold placeable blocks, gadgets, or consumables. While possessing an enemy, `Left-Click` and `Space` ALWAYS activate the possessed enemy's unique ability.
  - `KeyJ`: Always executes **Primary Combat Strike** regardless of active Hotbar slot.
  - `KeyF`: Interact / Talk / Examine / Sanctuary Pad Rest / Pick Up or Deliver Injured Animal.
  - `KeyQ`: Channel **Sanctuary Repair Charge** (Heal).
  - `KeyR`: Ancient Art #2 (**Resonance Pulse**).
  - `KeyC`: Ancient Art #3 (**Air-Dash**).
  - `KeyV`: Ancient Art #4 (**Shield Aura**).
  - `Digit1`–`Digit9` / Mouse Wheel: Select Hotbar slot (`1`–`9`).
  - `KeyI`: Inventory & Crafting Workbench | `KeyM`: World Atlas Minimap & Fast Travel | `KeyB`: Quest Journal & Lost-Book Reader | `KeyH`: 3-Tier Puzzle Hint Drawer | `Escape`: Toggle Pause Menu / Close Active Modal.
- **Key Remapping Persistence (`M192`):** All PC bindings persist in `localStorage['dw_keybinds_v1']` (and mirror into `SaveDataV1.settings`). Rebinding an already-used key swaps the two actions cleanly (never leaves an action unbound); `Reset Defaults` restores the exact map above.

### 7.2 Console Gamepad & Mobile Touch Controls (`M193`–`M194`)
- **Gamepad API (`GamepadAdapter.ts`, standard W3C mapping):**
  - Left Analog Stick (radial deadzone `0.15`, full analog thrust magnitude scaling): $360^\circ$ flight / ground movement.
  - Right Analog Stick (deadzone `0.20`): Aims Hat Boomerang reticle (falls back to movement facing direction when neutral).
  - `A / Cross (btn 0)`: Ground Jump / Airborne Boost | `LT / L2 (btn 6)`: Air-Brake | `RB / R1 (btn 5)`: Hat Throw / Release Possession | `X / Square (btn 2)`: Primary Combat / Tool Action | `Y / Triangle (btn 3)`: Interact (`F`) | `B / Circle (btn 1)`: Air-Dash (`C`) | `LB / L1 (btn 4)`: Heal (`Q`) | `D-Pad Left/Right`: Cycle Hotbar | `D-Pad Up/Down`: Resonance Pulse (`R`) / Shield Aura (`V`) | `Start (btn 9)`: Pause | `Select/Back (btn 8)`: World Atlas Minimap.
- **Mobile Touch Controls (`TouchControls.tsx`):** Auto-activates only on `window.matchMedia('(pointer: coarse)')` or manual Touch toggle in Settings. Bottom-left: floating `96 × 96 px` translucent virtual flight/walk joystick (`12px` deadzone). Bottom-right cluster: `Jump/Boost` (`52px`), `Attack/Tool` (`48px`), drag-to-aim `Hat` pad (`52px` — drag sets aim vector, release throws), compact `Brake`, `Interact`, and `Heal` pills (`38px`). Zero touch elements block center gameplay view. Enforce `touch-action: none`, `user-select: none`, and `overscroll-behavior: none` on the game container/canvas, display a dismissible portrait-mobile `Rotate to Landscape` overlay (`OrientationGuard.tsx`, auto-hides in landscape), and wire first `touchend`/`pointerup` Web Audio unlock for iOS Safari (`M203`).

### 7.3 Camera Tracking, Framing & Transitions (`M005`, `M034`, `M045`)
- **Central Deadzone:** `28 × 18 px` box centered on hero; camera anchor updates only when hero exits deadzone.
- **Velocity Look-Ahead:** Target offset `lookAheadX = clamp(vx * 0.28, -42, 42)`, `lookAheadY = clamp(vy * 0.22, -24, 24)`, smoothed independently at rate `4.0/s` so abrupt flight reversals never cause camera whip.
- **Follow Damping:** Frame-rate-independent exponential smoothing `cam += (target - cam) * (1 - Math.exp(-6.5 * dt))`. Keep camera coordinates as full floats in simulation; round `Math.round(camX), Math.round(camY)` strictly at canvas draw time to guarantee zero pixel shimmer.
- **Zoom Bounds & Boss Clamping:** Default zoom `1.0x` (`640 × 360` virtual view); legal zoom bounds `0.85x` (wide boss arenas / Gauntlet races) to `1.25x` (sanctuary dialogue close-ups). Entering a locked boss arena smoothly clamps camera to `arenaBounds` over `400ms`.
- **Region Portal Transition:** `250ms` fade to deep indigo (`#14182B`, never `#000000`) -> load target region chunks & crossfade biome audio (`1.2s`) -> `250ms` fade-in with `600ms` spawn invulnerability.

### 7.4 Slopes, One-Way Platforms, Moving Platforms & Corner Nudging (`M014`, `M016`, `M020`)
- **Slopes:** Support `45°` (`1:1`) and `26.5°` (`2:1`) ramp tiles. Grounded hero snaps smoothly to exact surface height `y = tileBottom - slopeHeight(localX)` when walking up or down (no stair-step bouncing); horizontal walk speed scales `0.90x` uphill and `1.05x` downhill.
- **One-Way Platforms:** Collide only when `vy >= 0` and previous-tick hero bottom was `<= platformTop + 3 px`. Holding `S / ArrowDown` + pressing `Space` while grounded on a one-way platform disables collision with that platform for `220ms` for instant drop-through.
- **Moving Platforms:** Add exact platform frame delta `(platformDx, platformDy)` to grounded hero position BEFORE running solid-tile AABB collision resolution so hero never slips off moving ledges.
- **Celeste-Style Corner Nudging:** When rising (`vy < 0`) or flying horizontally into a solid tile edge and only the outer `<= 3 px` edge of the hero's `12 × 14 px` hitbox overlaps the corner while adjacent space is open, nudge the hero `1–3 px` cleanly into the gap instead of killing momentum.

### 7.5 Elemental & Biome Physics Constants (`M054`, `M109`, `M113`, `M118`, `M156`, `M165`)
- **Underwater (Rootwater Basin & Drowned Archive):** Zero suffocating oxygen-death meter (exploration remains joyful). Submerged hero experiences `0.78x` max speed, fluid drag `4.2`, gentle upward buoyancy `-35 px/s^2`, reduced thruster stamina drain (`0.75x`), muffled low-pass audio (`1100 Hz`), and rising pixel bubble particles.
- **Wind Tunnels (Spindle Heights):** Directional force `360 px/s^2` capped at `210 px/s` drift; visualized with translucent streaked wind ribbons and drifting leaves. Solid wind-breaks carve explicit **Calm Pockets** (`0` wind force) where players can hover or recharge safely.
- **Heat & Shade (Emberglass Reach):** Direct sun shafts increment `heatGauge (0..100)` at `+14/s`; shade corridors and shadow pockets cool it at `-35/s`. For `heatGauge > 80`, thruster stamina drains `1.35x` faster with an amber shimmer border; at `100`, hero takes `6 HP/s` until cooled below `80` (`Thermal Core` possession and `Amber Salve` grant `100%` heat immunity).
- **Gravity-Reversal Zones (`M156`, `M165`):** Invert `g_flight` (`-55 px/s^2`) and `g_fall` (`-720 px/s^2`), flip hero sprite vertically, and treat ceilings as walkable ground (`GroundJump` impulse `+255 px/s` downward). Directional `WASD` controls NEVER invert (up on keyboard always thrusts up on screen).

---

## 8. Tactical Enemy AI, Hero Combat, Healing/Death, Possession & Boss Pacing (`M024`–`M040`, `M155`–`M159`)

### 8.1 Tactical Enemy AI Rules (`M029`–`M030`, `M033`)
Every regular enemy MUST execute a structured tactical state machine (`Patrol -> Alert -> Reposition/Flank -> 400ms Telegraph -> Attack -> Recovery -> Stun`)—never naive straight-line contact chasing:
- **Perception, Line-of-Sight & Leash:** Vision radius `220 px` (`280 px` at `aiAwarenessStage >= 3`) verified by tile-grid DDA raycast; enemies disengage and return cleanly to patrol anchors if hero remains `> 360 px` away (or out of sight) for `4.0s`.
- **Role-Based Tactical Spacing:**
  - *Melee / Heavy (`Crusher Orb`, `Thermal Core`):* Close distance cleanly, predict hero's drop trajectory during `StaminaFall` to pressure landings, and decelerate before slamming walls.
  - *Ranged / Support (`Scout Drone`, `Resonance Bot`, `Shield Sphere`, `Magnet Bot`):* Maintain a `95–155 px` tactical orbit around the hero and navigate terrain corners smoothly using 8-direction `32 px` obstacle-avoidance whisker rays.
- **Velocity Lead-Aiming:** Ranged bolts compute `intercept = heroPos + heroVel * leadFactor`, with `leadFactor` scaling cleanly by `aiAwarenessStage`: Stage `0–1` = `0.0` (direct aim), Stage `2` = `0.35`, Stage `3` = `0.60`, Stage `4` = `0.78` (capped so Air-Brake or Air-Dash always rewards skilled dodging).
- **Anti-Stacking & Attack-Token Coordinator:** Nearby allies apply soft separation repulsion within `28 px` so enemy sprites never overlap into an unreadable blob. A regional `CombatCoordinator` grants at most **`2` simultaneous Attack Tokens** to non-boss enemies; tokenless enemies circle, flank, or hold cover until a token frees up.
- **Stage-Reactive Counterplay (`aiAwarenessStage >= 2`):**
  - `Scout Drone` performs a `65 px` lateral evasive sidestep against incoming hat throws (`4.5s` cooldown).
  - `Shield Sphere` rotates its `110°` frontal deflector arc toward hero/hat threats (vulnerable from behind, flank, or during its `0.9s` post-shot recovery window).
  - Nearby patrols shift aggressively to intercept whenever hero enters `StaminaFall`.
- **Stage 0 Civics & Non-Spam Respawns:** At `aiAwarenessStage === 0`, civic service drones in hubs remain strictly neutral/non-hostile (enemies attack only inside explicit Sanctuary combat trials). Defeated world enemies stay cleared until the player rests at a Sanctuary Pad or reloads the region—NEVER respawn enemies on a mid-room timer.

### 8.2 Hero Melee, Hat-Deflect Parry, Ancient Arts #1–#4 & HP Curve (`M028`, `M031`–`M032`, `M037`)
- **Primary Combat Strike (`Left-Click` on Slot 1 / `KeyJ`):** Crisp 2-hit directional wind-arc sweep (`26 × 22 px` hitbox in aim/facing direction, `260ms` cooldown, `450ms` combo chain window):
  - *Hit 1:* `14` base dmg (scales to `38` across campaign), knockback `110 px/s`.
  - *Hit 2:* `18` base dmg (scales to `48`), knockback `160 px/s`, wider arc trail.
  - *Aerial Pogo Sweep (`S / ArrowDown` + Attack while airborne):* Swings `24 × 20 px` downward; striking an enemy, projectile, or metal hazard bounces hero upward (`vy = -190 px/s`) and refunds `+12` stamina.
- **Hat-Deflect Parry:** Connecting melee strike or hat launch against an enemy projectile or active melee swing within a **`160ms` parry window** triggers `55ms` hit-stop, golden shock-ring particles, reflects enemy bolts at `1.5x` damage back toward sender, staggers melee attackers for `0.9s`, and restores `+25` stamina.
- **Exact Ancient Arts #1–#4 Specifications:**
  1. **Art #1 — Stamina Expansion (Unlocked Act II, `M111`):** Passive max stamina `100 -> 140`, ground recharge `+55/s -> +70/s`.
  2. **Art #2 — Resonance Pulse (Unlocked Act IV, `M120`, `KeyR`):** `4.0s` cooldown, `12` stamina. Emits expanding `110 px` acoustic ring dealing `22` scaled dmg, interrupting enemy telegraphs, ringing nearby crystal pillars, and revealing hidden cracked walls/Echo Zones.
  3. **Art #3 — Air-Dash (Unlocked Act VI, `M141`, `KeyC`):** `1.8s` cooldown, `15` stamina. `220ms` burst at `320 px/s` along movement vector with `180ms` invulnerability frames and teal afterimage trail (breaks brief drift cleanly; usable even during `StaminaFall` once `stamina >= 15`).
  4. **Art #4 — Shield Aura (Unlocked Act VII, `M148`, `KeyV`):** `8.0s` cooldown, `20` stamina. Projects a `1.4s` golden-teal ward absorbing `1` full hit (up to `40` dmg) and auto-reflecting incoming projectiles at `1.5x` dmg.
- **Hero Max HP Progression (`100 -> 180`):** Base `100 HP`; `+10 max HP` permanently per genuine main Fragment recovered (`7 × 10 = +70`); `+10 max HP` permanently upon completing `3` regional community restorations (`180 max HP` total).

### 8.3 Sanctuary Pads, Healing, 0-HP Zero-Grind Respawn & Damage Table (`M028`, `M038`, `M075`)
- **Sanctuary Rest Pads:** Every Knowledge Holder hub, settlement safe-zone, and pre-boss antechamber features a glowing carved **Sanctuary Pad**. Pressing `KeyF` on a pad fully refills HP, stamina, and all **3 Sanctuary Repair Charges**, triggers atomic IndexedDB auto-save, and sets the active respawn anchor.
- **In-Combat Healing (`KeyQ`):** Spends `1` **Sanctuary Repair Charge** (max `3`; refilled at Sanctuary Pads, or `+1` charge recovered every `6` enemy takedowns) to channel for `0.65s` (cancelled cleanly if hit without losing charge) and restore **`35 HP`** with green-gold sparkles. Crafted herbal consumables in Hotbar Slots `3–9` heal `25–50 HP` instantaneously on `1.5s` potion cooldown without consuming Repair Charges.
- **0-HP Knockout & Respawn (Zero-Grind Guarantee):** At `0 HP`, play a `0.7s` collapse fade and respawn cleanly at the last activated Sanctuary Pad with full HP, full stamina, and full Repair Charges. **Zero inventory items, zero resources, zero quests, and zero fragments are EVER lost on knockout.** Active boss arenas reset to Phase 1, EXCEPT after the Act IX Parallel Realm cutscene triggers—which checkpoints directly at the restored-resolve Phase 3 finish.
- **Canonical Damage Table:**
  - `StaminaFall` ground impact: **`0 dmg`** (zero fall damage ever).
  - Standard enemy contact / melee strike: `12`–`18` dmg (`+2` per `aiAwarenessStage`).
  - Turret / drone energy bolt: `14` dmg (parryable & reflectable).
  - Electric field / laser sweep / rolling boulder: `18`–`22` dmg + `750ms` i-frames + safe knockback (`180 px/s`).
  - Boss major attacks (gold laser, ground shockwave, rhythm beam, hybrid dash): `22`–`28` dmg.

### 8.4 Enemy Possession Edge Cases (`M024`–`M027`)
- **Target Eligibility:** All 6 standard round enemy archetypes and deployable boss minions (Phase 1 Shield Turrets, Phase 2 Seeker Orbs) are possessable at **any HP** (`Shield Sphere` requires flank/rear hit or hitting during its `0.9s` recovery window). Main bosses and NPCs deflect the hat with a metallic spark + chime and immediately trigger `Returning`.
- **Safe Hero Merge:** Upon possession, the hero body merges safely inside the possessed chassis (displaying the hero's wide-brimmed ancient hat visibly on top). Hero receives **`0` direct damage** while inside; if the possessed enemy reaches `0 HP`, the vessel bursts cleanly and ejects hero upward with `400ms` i-frames, `50%` stamina, and only `10` overflow shock damage.
- **Faction Aggro & Anti-Chain-Stun:** Hostile robots immediately recognize the hat-topped vessel as an enemy and fire upon it (enabling crossfire and Shield Sphere reflection). After release or expiry, that enemy receives `1.5s` possession immunity (brief stun recovery) so a single enemy cannot be chain-locked indefinitely.

### 8.5 Boss Pacing, Punish Windows & Timeline Guardian Exact Format (`M034`–`M038`, `M155`–`M159`)
- **Mandatory 3-Beat Boss Cadence:** Every boss attack enforces **Telegraph (`500–650ms` clear visual line/flash + audio cue) -> Active Attack (`600–1400ms`) -> Guaranteed Punish Window (`1.3s–1.8s` glowing weak-core exposure)**. Bosses NEVER overlap two arena-wide attacks simultaneously.
- **Phase Transitions:** Grant `1.2s` transition invulnerability, spawn armor-crack debris + safe radial pushback, and deploy `1–2` possessable minions/turrets/orbs so hat possession remains central to every boss fight.
- **Timeline Guardian (`M159`) Exact Design:** A **hybrid playable restraint trial + moral confrontation** (NOT a bloated 4th bullet-sponge HP bar). Over `45s` (or until `3` temporal tuning pillars are harmonized), the Guardian projects non-lethal sweeping temporal rings (`0` cheap-shot deaths; reaching `1 HP` triggers steadfast resolve shield) while asking `3` direct philosophical probes testing whether the hero will exploit the 7 fragments to rewrite history. Refusing to alter the past and voluntarily surrendering all 7 fragments and magical powers completes the trial and invokes `EndingCalculator`.

---

## 9. Sandbox Economy, Mining Tiers, Anti-Cheese Rules, 52-Recipe Blueprint, Fast Travel & Echo Zones (`M042`–`M060`, `M092`, `M124`–`M151`)

### 9.1 Mining Reach, 3 Pick Tiers & Strict Anti-Build-Cheese (`M042`, `M051`–`M053`)
- **Energy-Pick Reach & Break Formula:** Max mining reach = `5 tiles` (`80 px`) from hero center. Break time = `tile.hardness / toolPower` seconds with 4-stage animated pixel crack overlays:
  - *Tier 1 Starter Energy-Pick (`toolPower = 1.0`):* Dirt/Wood (`hardness 0.4` -> `0.4s`), Stone (`0.8` -> `0.8s`), Scrap Metal (`1.1` -> `1.1s`). Cannot mine Tier 2/3 ores (sparks + tooltip *"Requires Tempered/Harmonic Pick"*).
  - *Tier 2 Tempered Pick (`toolPower = 1.8`, crafted from Scrap + Stone):* Mines Emberglass (`hardness 1.8` -> `1.0s`) and Regime Alloy (`2.0` -> `1.1s`).
  - *Tier 3 Harmonic Pick (`toolPower = 2.6`, crafted from Emberglass + Resonance Crystal):* Mines Resonance Crystal (`hardness 2.1` -> `0.8s`) and clears dense rock rapidly.
- **Strict Anti-Build-Cheese Rule:** Alongside blocking mining/explosions on `isAncientProtected: true` tiles, `BlockPlacement.ts` MUST strictly block placing player blocks inside active boss arena bounds, inside marked puzzle rooms (`isPuzzleZone: true`), or overlapping any hero/NPC/enemy hitbox—rendering a translucent red preview frame + muted thud SFX.

### 9.2 Inventory Capacities, Enemy Loot Drops & Exact 52-Recipe Taxonomy (`M048`, `M055`–`M059`)
- **Inventory & Stack Limits:** `36` total slots (`9` Quick Hotbar + `27` Backpack). Stack caps: Raw Blocks & Ores = `99`, Consumables & Gadgets = `20`, Tools & Relics = `1`.
- **Enemy Loot Drops:** Defeated round enemies drop `1–3` `Scrap Metal` (`80%` chance) and `1` `Power Cell` (`25%` chance), auto-magnetizing toward the hero within `40 px`.
- **Mandatory 52-Recipe Category Blueprint (`src/data/recipes.json` — zero filler):**
  1. *Tools & Utility Upgrades (`6`):* Tempered Pick (T2), Harmonic Pick (T3), Bright Lantern, Wind Compass, Field Repair Kit, Acoustic Tuning Fork.
  2. *Consumables (`8`):* Rootwater Tonic (`+35 HP`), Sunleaf Tea (`+50 HP`), Breeze Crisp (`+60` instant stamina), Amber Salve (`-50` heat + `20s` heat immunity), Resonance Draught (`-30%` Art cooldown for `30s`), Mineral Broth (`+25 HP` & `+30` stamina), Feather Balm (`-20%` hover drain for `30s`), Shield Wax (`+20` temporary barrier).
  3. *Traversal & Exploration Gadgets (`10`):* Rope Ladder, Timber Bridge, Portable Stamina Recharge Beacon (`+40/s` aura), Wall Torch, Glow Crystal Lamp, Wind Vane, Signal Flare, Pressure Plate, Acoustic Chime, Buoyant Float Pad.
  4. *Community Restoration Kits (`10`):* Aqueduct Mortar, Wind-Tower Gear, Archive Index Frame, Shade Louver, Harmonic Arch Key, Irrigation Valve, Pollinator Planter, Bell Timber Brace, Wildlife Shelter Nest, Civic Bench.
  5. *Structural & Biome Building Blocks (`18`):* Dressed Stone, Carved Ancient Brick, Rootwood Beam, Emberglass Pane, Resonance Glass, Riveted Steel, Mossy Terrace, Sanctuary Lantern Post, Timber Wall, Stone Arch, Copper Pipe, Slate Roof, Hanging Vine Trellis, Glass Skylight, Warm Brick Floor, Acoustic Tile, Solar Shutter, Flagstone Step.

### 9.3 World Atlas Fast Travel & Echo Zone Mechanics (`M045`, `M092`, `M124`–`M125`, `M151`)
- **Atlas Fast Travel:** Activating any region's main **Sanctuary Pad** unlocks it permanently in `unlockedSanctuaries`. Opening World Atlas (`KeyM`) lets the player click any discovered Sanctuary Pad to fast-travel with the standard `250ms` indigo transition (disabled only during active boss fights or scripted sequences).
- **Echo Zones:** Shimmering `64 × 64 px` violet-gold harmonic distortions hidden in secret alcoves across Regions `0–7`. Stepping inside and pressing `KeyF` or pulsing `Resonance Pulse` (`KeyR`) phase-shifts hidden ancient geometry for `12.0s` (with pulsing outline cues), revealing secret platforms, optional blueprints, spoiler-free historical echoes, or—inside the hidden Act VII Echo Zone—the optional **8th Fragment (`Fragment of Will`)** challenge.

---

## 10. Living World Clock, NPC Routines, Wildlife Rescue, Onboarding, Dialogue UX & Post-Credits (`M061`–`M080`, `M101`, `M143`, `M161`)

- **Time-of-Day Cycle (`WorldClock.ts`, `M061`):** `1` full in-game day = **`12 real minutes`** (`Dawn 05:00–07:30`, `Day 07:30–17:30`, `Dusk 17:30–20:00`, `Night 20:00–05:00`). Night darkness tint NEVER exceeds `0.42` opacity so silhouettes, ledges, and hazards remain 100% readable.
- **NPC Safe-Zone Schedules (`NpcManager.ts`, `M062`):** Major Knowledge Holders walk calmly between `2–3` waypoints strictly **inside their Prefab Safe-Zone** (e.g., archive desk by day, lantern terrace at dusk) and display an always-visible golden diamond pin on the World Atlas Minimap so quest NPCs are never lost.
- **Wildlife AI & Injured Animal Sling-Rescue (`M073`, `M143`):** Restored areas spawn `4–8` ambient wildlife sprites: birds scatter skyward when hero boosts within `48 px`, frogs leap into water, glowing moths orbit lanterns at dusk/night, and root-foxes step curiously toward a grounded hero. During *The Small Lives Route* (`M143`), pressing `KeyF` beside an injured animal lifts it into a glowing protective sling (`0.85x` air speed, animal takes `0` damage while carried) until gently set down (`KeyF`) on the marked **Quiet Habitat Refuge** pad.
- **First-10-Minutes Diegetic Onboarding (`M019`, `M101`):** Low Crown teaches core controls directly in-world via painted pixel keycap plaques beside 6 natural landmarks (zero wall-of-text tutorial popups): (1) Lift off over courtyard step (`W`), (2) Stabilize onto landing pad (`Shift`), (3) Safe `StaminaFall` & ground jump (`Space`), (4) Ring civic bell with Hat (`Right-Click / E`), (5) Speak to Mira Venn (`F`), (6) Mine loose rubble (`Slot 2 + Left-Click`).
- **Dialogue UX & Post-Credits Free-Roam (`M064`, `M161`):** Pressing `Space` / `KeyF` / `Left-Click` while text is typing instantly finishes the current line; a second press advances to the next line so unread prose is never accidentally skipped. Includes a compact `Log` toggle displaying the last `20` spoken lines. After any Ending Epilogue (`M161`), the save flags `campaignCompleted: true` and returns the hero cleanly to a **Post-Credits Free-Roam** state directly before the Act IX Hall of Accord entrance so players can complete remaining side quests, craft, explore, or chase the optional Secret Ending without restarting.

---

## 11. Exact Core Data Schemas & Persistence Contract (`M063`–`M077`, `M101`–`M162`)

To guarantee zero interface drift across all 206 milestones, `src/data/` and `src/state/` MUST conform to these exact schemas:
- **`SaveDataV1` (`SaveManager.ts` + `OpfsStorage.ts` — OPFS primary via `navigator.storage.getDirectory()` + `navigator.storage.persist()` with automatic IndexedDB fallback stores `saves_primary` & `saves_backup`, plus validated `.json` Export/Import, private-mode warning, and optional desktop `window.showDirectoryPicker()` sync):**
  - `schemaVersion: 1`, `slotId: 1 | 2 | 3`, `savedAtIso: string`, `playtimeSec: number`, `worldSeed: number` (default `295150`), `regionId: number` (`0..8`), `lastSanctuaryId: string`, `player: { x, y, hp, maxHp, stamina, maxStamina, repairCharges, unlockedArts: number[], pickTier: 1 | 2 | 3 }`, `inventory: { hotbar: ItemSlot[9], backpack: ItemSlot[27], activeSlot: number }`, `modifiedChunks: Record<string, TileDelta[]>`, `quests: Record<string, 'Available' | 'Active' | 'Completed'>`, `genuineFragments: string[]` (ONLY `frag_1`..`frag_7`), `decoyFragmentExposed: boolean`, `hasFragmentOfWill: boolean`, `aiAwarenessStage: 0 | 1 | 2 | 3 | 4`, `booksRead: string[]`, `memoryShardsFound: string[]`, `restorationsCompleted: string[]`, `unlockedSanctuaries: string[]`, `storyFlags: Record<string, boolean | string | number>`, `endingVars: { communityTrust, knowledgeRecovery, aiAccountability, ecologicalRecovery, rivanResolution, officialControl }`, `campaignCompleted: boolean`, `settings: UserSettings`.
- **`QuestDefinition`:** `{ id, title, regionId, giverNpcId, category: 'main' | 'side' | 'restoration', prerequisites: string[], objectives: { id, text, type, targetId, requiredCount: number /* STRICTLY <= 14 */ }[], rewards: { storyFlags?, endingDeltas?, restorationId?, itemDrops? } }`.
- **`DialogueTree`:** `{ id, npcId, stateKey: 'initial' | 'task_active' | 'region_restored' | 'post_betrayal', lines: { speaker, mood: 'neutral' | 'happy' | 'worried' | 'determined', text }[], choices?: { label, setsFlag?, endingDelta?, nextLineIndex? }[] }`.
- **`LostBook`:** `{ id, regionId, title, isFictionalInWorld: true, fictionalDisclaimer: string, pages: [string, string, string], puzzleClueKey: string }`.
- **`MemoryShard`:** `{ id, setId, regionId, title, echoLines: [string, string, string], spoilerGuardPassed: true }`.
- **`RegionPortal`:** `{ id, fromRegion: number, toRegion: number, spawnX: number, spawnY: number, requiresFlags?: string[] }`.

---

## 12. Stumble Gauntlet Physics, Fair Bot Racers & Custom Map Studio Guardrails (`M163`–`M178`)

### 12.1 Chaotic Obstacle Constants & Anti-Pinball Physics (`M163`–`M167`)
- **Spinning Hazard Rings (`M163`):** Angular speed `1.4–2.8 rad/s`; bumper arms impart `220 px/s` knockback + `380ms` tumble (non-lethal).
- **Collapsing Platforms (`M163`):** Shake + dust particles for `0.65s` on touch -> drop away for `3.0s` -> fade-respawn over `0.4s`.
- **Moving / Swinging Boulders (`M164`):** Patrol speed `80–140 px/s` or pendulum period `2.6s`; impact knockback `240 px/s`.
- **Rhythmic Blast Gates (`M164`):** Strictly locked to `RhythmClock` (`2 beats open / 2 beats shut` with Visual Rhythm-Assist warning flash `0.5` beat prior to closing).
- **Timed Electric Fields (`M165`):** `2.0s` ON / `1.5s` OFF cycle (`0.45s` spark-up telegraph); passable safely via `Scout Drone` Phase Cloak or `Air-Dash` i-frames.
- **Bounce Pads, Conveyors & Boost Gates (`M166`):** Bounce pad launches at `340 px/s` along pad normal; conveyor adds `±95 px/s` horizontal velocity while grounded; narrow flappy-style Boost Gate restores `+40` stamina and grants `0.7s` speed surge (`270 px/s`) on clean transit.
- **Anti-Pinball Knockback & Checkpoints (`M167`):** Round-body collision restitution `0.65`, tumble lock **`450ms`**, knockback velocity strictly capped at **`310 px/s`**, and **`600ms` post-tumble knockback immunity** so chained obstacles never pinball-trap a player. Void falls respawn at the last crossed Checkpoint Flag in `350ms` with `100%` stamina.

### 12.2 3-Round Knockout Brackets & Fair Waypoint Bot Racers (`M168`–`M169`)
- **Bracket Structure:** `16` racers enter Round 1 (**Qualify Race**, top `8` qualify) -> Round 2 (**Survival Arena**, last `4` standing after `60s` or hazard ring-outs advance) -> Round 3 (**Crown / Fragment Final**, first to grab the suspended Fragment wins).
- **Fair Bot AI (Zero Rubber-Band Cheating):** Bots follow authored per-course `navWaypoints`, budget stamina honestly (`boost` only if `stamina > 55`; touch down on platforms when `stamina < 25`), time gates with `RhythmClock`, and suffer identical tumble physics. Three skill tiers (`Casual` / `Agile` / `Ace`) vary reaction latency (`240ms / 140ms / 75ms`) instead of cheating top speeds.

### 12.3 Custom Map Studio Guardrails (`M172`–`M177`)
- **Dimensions:** Width `40–180 tiles` (`640–2880 px`), Height `24–90 tiles` (`384–1440 px`).
- **Performance Entity Cap:** Max **`64`** dynamic obstacles/hazards per custom map (live toolbar badge `Hazards: X / 64`).
- **Undo/Redo Stack:** `50` command history snapshots.
- **Validation & Share Codes (`MapSerializer.ts`):** Export/Playtest requires exactly `1` Spawn Marker, `>= 1` Finish Marker, and valid tile indices; serializes as `version: 1` compact JSON -> URL-safe Base64 string capped at **`64 KB`**; malformed/tampered codes fail validation cleanly with an explicit error banner and zero uncaught exceptions.

---

## 13. Online PvP Authoritative Netcode, Wire Protocol & 4 Mode Rules (`M179`–`M190`)

### 13.1 Netcode Parameters & Typed Wire Protocol (`M179`–`M184`, `M189`)
- **Tick & Sync Rate:** Authoritative Node.js WebSocket server (`server/index.ts`) broadcasts compact delta state snapshots at **`25 Hz` (`40ms` interval)** with `5.0s` ping/pong heartbeat.
- **Prediction & Interpolation:** Local player simulates immediately at `60 Hz`; reconciles smoothly if server drift `> 18 px` (hard snap only if `> 64 px`). Remote entities interpolate across an **`80ms` jitter buffer** (`2` snapshots).
- **Anti-Cheat, Disconnects & Host Migration:** Server clamps movement speeds, validates cooldowns, and owns match clocks. Dropped clients receive a `5.0s` reconnect grace window before an AI bot seamlessly fills their slot; if the room host leaves, ownership migrates automatically to the lowest-ping connected client.
- **Strict Wire Message Types:** `JOIN_ROOM`, `QUICK_MATCH`, `READY_TOGGLE`, `CUSTOMIZE_HERO`, `INPUT_CMD`, `STATE_SNAPSHOT`, `HAT_EVENT`, `BLOCK_EDIT`, `MATCH_STATE`, `PING`, `PONG`, `ERROR`.

### 13.2 Universal PvP Possession Policy & Exact Mode Rules (`M185`–`M188`)
- **Zero-Grief PvP Possession Policy:** A player's hat **NEVER** hijacks another human player's hero controls. Hitting a rival player with your hat knocks them back (`220 px/s`) and temporarily steals/disarms their hat for `2.5s`, while shared neutral **Arena Robots** (Crusher, Shield, Scout, Magnet) spawn on timed arena pads (`every 18s`) and can be possessed freely.
- **Mode 1 — Stumble Gauntlet Race (`M185`):** `2–8` players (+ bot backfill), synchronized `RhythmClock` obstacles, `180s` limit; first finisher starts a `15s` countdown; ranked by finish time then checkpoint distance.
- **Mode 2 — Hat-Possession Arena Brawl (`M186`):** `2–6` players, `120s` timer or first to `7` KOs. Ring-outs or `0 HP` award `+1` point (`3.0s` respawn with `1.2s` spawn shield).
- **Mode 3 — Fragment Rush (`M187`):** `2v2` or `3v3` Capture-the-Gate (`180s` or first to `3` captures). Fragment carrier cannot `AirborneBoost` (`maxAir = 145 px/s`); each team gets `30` defensive build blocks with a strict `4 × 4 tile` no-build perimeter around both gates and spawns.
- **Mode 4 — Build & Battle (`M188`):** `60s` Fortification Phase behind a central energy barrier (`80` mixed Stone/Wood/Turret/Bounce blocks per team) -> Barrier drops into `150s` Siege Phase to destroy the rival team's `300 HP` Ancient Core (defenses remain minable by Energy-Pick or smashable by Crusher Orb).

---

## 14. Rendering Z-Order, SFX Envelopes, Browser Lifecycle, Accessibility & Runtime Caps (`M004`, `M093`–`M099`, `M191`–`M206`)

### 14.1 Strict 12-Layer Canvas Draw Order & Pixel Typography
Render every frame in exact back-to-front order:
`0: Sky Gradient & Celestial Body (0.05x)` -> `1: Distant Horizon Silhouettes (0.15x)` -> `2: Mid-Far Architecture (0.35x)` -> `3: Near-Background Ruins/Foliage (0.65x)` -> `4: Background Tile Layer (dimmed 30%)` -> `5: Water & Liquid Layer` -> `6: Foreground Auto-Tiled Terrain & Prefabs (1.0x)` -> `7: Interactables, Sanctuary Pads, Wildlife & NPCs` -> `8: Enemies, Bosses, Hero, Hat & Projectiles` -> `9: Particles, Hit Sparks & Weather` -> `10: Half-Res 2D Lighting & Additive Bloom Compositor` -> `11: Diegetic Keycap Prompts, Rhythm-Assist Rings, Floating Text & Optional Foreground Silhouette Beams (1.15x)`.
- **Pixel Typography:** Use crisp integer-sized monospace pixel styling (`8px` micro-labels, `10px` HUD/tooltips, `12px` dialogue/menus) with `1px` dark-tinted drop shadow (`#1A1E33`, never pure `#000000`) and zero blurry fractional transforms.

### 14.2 Exact Procedural SFX Envelopes & Web Audio Unlock (`M093`–`M098`)
- **First-Gesture Unlock:** Resume `AudioContext` cleanly inside the first `pointerdown` or `keydown` handler. Before unlock (or when muted), `RhythmClock` runs cleanly on `performance.now()` with zero browser autoplay console warnings.
- **Exact SFX Synthesis Specs (`SfxSynth.ts`):**
  - *Thruster Hum:* Filtered pink noise (`Bandpass 240–620 Hz`, `Q=2.2`, gain mapped `0.04..0.16` to velocity).
  - *Low-Stamina Sputter:* Square-gated noise pulses (`12 Hz` LFO, `Bandpass 420 Hz`, `180ms` bursts).
  - *Footstep Tap:* `35ms` filtered noise impulse (`LowPass 900 Hz`, attack `2ms`, decay `30ms`, slight `±8%` pitch jitter).
  - *Hat Whoosh:* Bandpass noise sweep `300 Hz -> 1400 Hz -> 450 Hz` over `220ms` (`Q=3.5`).
  - *Possession Chime:* 4-note ascending Major 7th sine/triangle arpeggio (`C5–E5–G5–B5`, `45ms` steps, `260ms` release).
  - *Mining Crack / Break:* Short `55ms` triangle pitch-drop (`260 Hz -> 90 Hz`) + `40ms` high-passed crisp noise snap.
  - *Parry Clang:* Dual detuned FM bell (`880 Hz` & `1325 Hz`, `180ms` metallic decay) + bright chime transient.
  - *Fragment Fanfare:* Warm 4-note resonant Lydian chord (`D4–F#4–A4–C#5`, `1.4s` lush decay through master low-pass).

### 14.3 Browser Lifecycle, Colorblind Redundancy, Progressive HUD & 60 FPS Pool Caps (`M191`–`M199`)
- **Tab-Switch Auto-Pause, Web Audio Suspend, Fullscreen & Offline PWA (`M200`–`M205`):** `document.visibilitychange` (`hidden`) and focus-gated `window.blur` (active only after prior focus so headless Playwright never boots paused) automatically pause Story Mode and Solo Gauntlet, suspend Web Audio cleanly, and clear all held keys in `InputManager` (Online PvP keeps heartbeat alive without freezing sockets). Expose rejection-safe Fullscreen API toggles (`FullscreenController.ts`) in both `CoreHud.tsx` Pause Menu and `SettingsMenu.tsx`. Ship `public/manifest.webmanifest` (referencing pre-baked local `/icon-192.png`, `/icon-512.png`, `/favicon.svg`, and `/og-card.png` with zero external HTTP URLs) and `public/sw.js` pre-caching guaranteed static paths while strictly bypassing `ws://`, `wss://`, and non-GET requests.
- **Colorblind & Shape Redundancy:** Pair every color signal with a distinct geometric cue—low stamina (`<25`) displays a pulsing triangle alert icon; enemy telegraphs draw a contracting crosshair ring; `isAncientProtected` blocks flash hexagonal runes; Visual Rhythm-Assist rings contract cleanly onto a center pip.
- **Progressive HUD Reveal:** In Story Mode, keep the $640 \times 360$ canvas uncluttered—Core HP/Stamina bars always visible top-left; Hotbar stays compact until Slot `2+` is used or `1–9` pressed; World Atlas Minimap toggles via `KeyM` (with optional always-visible corner mode in Settings).
- **Single-Click Main Menu Entry (`M197`):** Keep the Story Seed input (default `295150`) inline on `MainMenu.tsx` alongside the primary **`Play Story`** button so clicking `Play Story` launches directly into active gameplay in **1 single click** (never hidden behind a mandatory 2-step confirmation modal), while Gauntlet, Map Studio, Online PvP, and Settings open their respective modes cleanly.
- **Hard 60 FPS Object Pool & Memory Caps (`M196`):** Pre-allocate reusable object pools capped at **`240` active particles**, **`64` active projectiles**, and **`24` floating texts**. Automatically prune unmodified offscreen chunks more than `2` regions away from the active region so RAM remains flat across 50+ hour sessions.
