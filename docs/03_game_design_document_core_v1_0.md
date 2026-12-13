# Game Design Document — Core Reference (v1.0)
**Title:** Drifting Warrior: Race Against Time and Greed  
**Note:** Technical stack (React + TypeScript + HTML5 Canvas), procedural assets, ground walking + thruster stamina, and 50–100 hr scope are governed by `01_master_production_prompt_v2_0.md`. This file preserves the core gameplay pillars, player promise, canon guardrails, and hazard/feature checklists.

---

## 1. Player Promise & Design Pillars
**One-Sentence Promise:** Explore a freely explorable 2D world by floating on thrusters, master ancient arts and Vedic-inspired knowledge, uncover seven forgotten fragments, survive an evolving AI threat, and discover why the past must be understood without being rewritten.

| Pillar | Meaning | Design Test |
| :--- | :--- | :--- |
| **Free 2D Flight** | Explore a side-view world in all directions using thrusters and floaty movement. | Does the area provide meaningful routes above, below, left, and right? |
| **Ancient Knowledge as Gameplay** | Recover and apply ancient knowledge (Vedic-inspired ideas & lost books) to solve fragment puzzles. | Could the puzzle be solved by pressing a modern hack button? If yes, reject it. |
| **Exploration with Purpose** | NPC tasks, books, clues, Memory Shards, Echo Zones, and secrets connect exploration to the main quest. | Does exploration reveal useful knowledge, a meaningful secret, or world detail? |
| **Equal Combat & Puzzle Value** | Combat and exploration/puzzles are both central pillars. | Does the game provide meaningful time and challenge for both? |
| **Escalating Race** | AI becomes stronger while the player learns ancient arts at a faster rate. | Can the player feel escalation without becoming permanently outmatched? |
| **Balance Over Domination** | Place AI in service of people; player surrenders power to serve humans, animals, and nature. | Does the ending reject replacing one form of domination with another? |

---

## 2. Core Gameplay Loop
1. Explore a connected semi-open region by flying, gliding, and walking.
2. Identify unusual ancient structures, clues, people, sealed areas, or points of interest.
3. Help a person who possesses ancient knowledge by completing their requested community task.
4. Earn a hint, text reference, clue, or direction from that person.
5. Locate missing books and interpret recovered information.
6. Apply the knowledge to an ancient puzzle or trial (never solvable by modern tech alone).
7. Overcome traversal obstacles and combat threats protecting the route.
8. Reach a fragment sanctuary and recover the fragment.
9. Learn ancient arts that scale faster than AI escalation.
10. Repeat across all regions until all 7 main fragments activate the Ancient Gate.

---

## 3. Core Mechanics & Visual Identity
- **Visual Direction:** Pixel art blending *Celeste* and *Stardew Valley*. Side-view 2D with zoomed-out readable camera and multi-layer parallax. Round silhouettes for both player and enemies; visible functional hat and thruster exhaust.
- **Flight & Movement:** Free $360^\circ$ floaty, slippery, momentum-driven thruster flight consuming stamina; transitions smoothly into ground walking/jumping on depletion.
- **Hat-Throw & Possession:** Throwable boomerang hat for possessing eligible round enemies (gaining unique abilities) and triggering remote puzzle switches without bypassing puzzle logic.
- **Combat:** Aerial and ground positioning above, below, and around round AI robots, turrets, corrupt officials, and multi-phase bosses.
- **Puzzles:** Vedic/ancient-text logic (never fabricating fake Sanskrit as real scripture), lost-book hunts, music/tone puzzles, tempo-synced rhythm obstacles, environmental arrangements, and possession puzzles.

---

## 4. Environmental Hazards & Obstacles
- **Core Hazards:** Wind zones/tunnels with calm pockets, music-timed poles/gates, moving rock formations, spinning rings, closing gates, timed electric fields, gravity-reversal zones, collapsing platforms.
- **Optional/Gauntlet Hazards:** Floating debris/minefields, timed laser/energy traps, flappy-style narrow boost gates.

---

## 5. Canon Corrections & Superseded Ideas (DO NOT REINTRODUCE)
- **NOT** top-down, isometric, or a restricted left-to-right side-scroller.
- **NOT** cartoon/non-pixel art.
- **NOT** anti-AI weapons: the 7 fragments were created for general ancient purposes.
- **NOT** "seven AI Machine Lords" guarding fragments: ancient-knowledge puzzles guard them.
- **NOT** AI-created protagonist: 7 magicians created the player using AI as a medium, revealed **ONLY** in the single Act IX Parallel Realm visual cutscene (never in Memory Shards or mid-game).
- **NOT** changing history: past visit exposes corrupt officials modifying existing AI without rewriting the timeline.