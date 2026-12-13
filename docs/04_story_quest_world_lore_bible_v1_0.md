# Story, Quest & World Lore Bible (v1.0 — 50–100 Hour Campaign)
**Title:** Drifting Warrior: Race Against Time and Greed

---

## 1. Seven Architectural Grammars
Fictional in-world design principles (not real historical/Vedic quotations) that teach mechanics visually:
1. **Water Stewardship (Rootwater Basin):** Stepped tanks, channels, sluice rooms, root-fed cisterns. Water follows connected levels.
2. **Air & Balance (Spindle Heights):** Hollow towers, wind vanes, counterweights, tension bridges. Redirect pressure and weight rather than fighting it.
3. **Memory & Record (Drowned Archive):** Layered dry/wet libraries, carved indexes, acoustic galleries. Knowledge survives via cross-reference.
4. **Heat & Shade (Emberglass Reach):** Thermal stacks, reflective courts, deep verandas. Timing and orientation control heat.
5. **Resonance & Structure (Hollow Meridian):** Tuned pillars, arches, acoustic chambers. Sound reveals hidden geometry.
6. **Ecological Integration (Verdant Circuit):** Terraced gardens, root supports, pollinator corridors, local repair bays. Technology can support nature.
7. **Assembly & Consent (Aerie of Bells):** Open civic terraces, circular halls, shared sightlines, public warning bells. Decisions belong to communities.

**Regime Layering Rule:** Corrupt officials repurposed ancient civic buildings by bolting modern surveillance/control metal onto older stone. Material seams, blocked staircases, water marks, and tool marks tell the story environmentally.

---

## 2. Main Story Acts (9 Acts + Prologue)
- **Prologue — The City That Counts (The Low Crown):** Introduce civic hub, non-hostile service drones, **Mira Venn** (archivist), **Rivan** (companion), and first ancient symbol beneath regime checkpoints.
- **Act I — Water Finds Its Way (Rootwater Basin — Fragment I):** Meet **Daya Rell**. Restore blocked water channels, find missing text, solve Water Stewardship sluice sanctuary, recover Fragment I. AI remains unaware.
- **Act II — The City Suspended (Spindle Heights — Fragment II):** Meet **Tavi Orun**. Align wind vanes/counterweights, find wind-marker book, solve Wind Observatory puzzle, recover Fragment II + Ancient Art #1. Distant monitoring detects an anomaly.
- **Act III — The Archive Without Names (Drowned Archive — Fragment III):** Meet **Nemi Tal** and a friendly preservation AI. Cross-reference dry/flooded stacks, solve archive puzzle, recover Fragment III. **AI Awareness Stage 1 begins here.**
- **Act IV — The Sun Beneath Stone (Emberglass Reach — Fragment IV):** Meet **Mahir Sen**. Reopen blocked cooling passages, solve light-and-shadow Sun Vault puzzle, recover Fragment IV + Ancient Art #2. AI Stage 2 patrols escalate.
- **Act V — The False Measure (Hollow Meridian — Fragment V + Betrayal):** Meet Tunnel Keepers, recover Fragment V in Resonance Sanctuary. **Rivan betrays the player** (coerced by **Director Vey's** false promise to free detained loved ones) and leads the player to a **replica/false fragment** ambush. Decoy is exposed and **excluded** from the 7-fragment count. AI Stage 3 pursuit begins.
- **Act VI — The Garden That Remembers (Verdant Circuit — Fragment VI):** Meet **Aven Dho**. Separate corrupted command layer from useful local maintenance bots, solve ecological balance puzzle, recover Fragment VI + Ancient Art #3 + proof of Vey's AI override.
- **Act VII — The Last Bell (Aerie of Bells — Fragment VII):** Meet **Iri Sol**. Complete synthesis trials uniting all 6 prior grammars, confront Rivan (choice: cooperation without forgiveness, supervised restitution, or rejection), solve beat-synced Assembly Sanctuary bell puzzle, recover Fragment VII, activate Ancient Gate.
- **Act VIII — The Past Does Not Bend (Past-Era Hall of Accord):** Observe thriving civic complex and witness greedy officials modifying existing AI safeguards. **No history change.** Return to the future.
- **Act IX — A Future Worth Repairing (Future Hall of Accord):** 3-phase multi-boss (Director Vey Executive Mech -> Civic AI Avatar -> Combined Human-AI Hybrid) with ally support -> Player falls unconscious from exhaustion -> **THE ONLY FULL VISUAL CUTSCENE (Parallel Realm):** 7 magicians reveal they created the player using AI as a medium -> **Timeline Guardian** preventative confrontation (tests intent because holding 7 fragments grants capacity to alter time) -> Player refuses to rewrite history, surrenders all magical powers, and enters Ending Epilogue.

---

## 3. Ten Major Side-Quest Chains (Zero Grind)
1. **Names We Lost (Mira Venn, Low Crown):** Recover 3 ledger sections, reopen sealed reading room, choose public vs. sheltered release.
2. **Water Has a Memory (Daya Rell, Rootwater Basin):** Trace mineral marks, open bypass gate, choose old flow vs. fairer split across two settlements.
3. **A City Held by Breath (Tavi Orun, Spindle Heights):** Fix 3 wind vanes & counterweights, reopen suspended courier route.
4. **The Index Beneath the Water (Nemi Tal, Drowned Archive):** Infer dry/wet/acoustic catalogue, recover index plate, cross-link journal lore.
5. **The Grammar of Stone (Mahir Sen, Emberglass/Meridian):** Architecture-detective chain comparing tool marks, repairing damaged bridge load path.
6. **A Garden in the Machine (Aven Dho, Verdant Circuit):** Reroute local maintenance bots, restore pollinator corridor, write community audit charter.
7. **Bells for the Living (Iri Sol, Aerie of Bells):** Repair bell support, restore distributed public warning network for finale coordination.
8. **The Price of a Promise (Rivan, post-Act V):** Expose Vey's broken bargain, rescue detained people, decide Rivan's finale role.
9. **The Small Lives Route (Animal Caretakers):** Move injured animals from hazard zone, restore quiet habitat refuge.
10. **The Robot Who Kept the Garden (Maintenance AI, Verdant Circuit):** Compare original local task vs. regime override, restore safe audited service.

---

## 4. Memory Shards (Strict Spoiler Guard)
6 optional sets (*Hands That Built*, *Voices of the Hall*, *The Quiet Override*, *A Shelter for Wings*, *The Last Repair*, *The Dissenting Engineer*). **Hard Rule:** Never reveal or imply that the 7 magicians created the player.

---

## 5. Ending Variables, Outcomes & Data Schemas
- **6 Variables:** `communityTrust`, `knowledgeRecovery`, `aiAccountability`, `rivanResolution`, `ecologicalRecovery`, `officialControl`.
- **4 Main Endings + Optional Secret Hook:**
  1. **True Ending — The Eternal Balance:** High trust, accountable AI under distributed human oversight, ecological recovery, Hall of Accord returned to public use, player surrenders powers and serves humanity, animals, and nature.
  2. **Neutral Ending — The Guardian's Choice:** Crisis resolved, partial reform, slower uneven recovery, powers surrendered.
  3. **Bad Ending — Cycle Repeats:** Centralized infrastructure remains intact; new authority inherits control; powers still lost.
  4. **Betrayal Ending:** Mishandled betrayal lets Vey/Rivan network retain leverage; institutions remain compromised.
  5. **Optional Secret Ending:** Gated hook tied to optional 8th fragment (*Fragment of Will*) — never required for the 7-fragment gate.
- **Required JSON Data Schemas (`src/data/`):** `QuestDefinition`, `QuestObjective`, `CharacterDefinition`, `RegionDefinition`, `LoreEntry`, `StoryFlag`, `FragmentRecord`, `EndingProfile`.