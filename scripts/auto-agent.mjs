import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const API_KEY = process.env.GEMINI_API_KEY;
const RAW_PRIMARY = (process.env.PRIMARY_MODEL || 'gemini-4-hydrogen').trim();
const STRICT_MODEL = String(process.env.STRICT_MODEL || 'false').toLowerCase() === 'true';
const MAX_MILESTONES_PER_RUN = Math.max(1, Math.min(3, Number(process.env.MILESTONES_PER_RUN || '2') || 2));
const RUN_OUTPUT_TOKEN_TARGET = 50_000; // Budget target so 2+ atomic milestones finish cleanly under 50k output tokens
const NEXT_SLOT_TOKEN_GUARD = 32_000; // Start next milestone only if remaining headroom fits cleanly under 50k
const RUN_TIME_GUARD_MS = 22 * 60 * 1000; // Stop starting new milestones after 22m (job timeout is 35m)
const MAX_BUFFER_BYTES = 25 * 1024 * 1024;
const RUN_STARTED_AT = Date.now();

if (!API_KEY) {
  console.error('ERROR: Missing GEMINI_API_KEY secret in GitHub repository settings.');
  process.exit(1);
}

// HARD QUALITY FLOOR: Strictly locked to XHIGH — NEVER drops below gemini-4-hydrogen (XHIGH)
const ALLOWED_MODELS = new Set(['gemini-4-neon', 'gemini-4-hydrogen']);
const PRIMARY_MODEL = ALLOWED_MODELS.has(RAW_PRIMARY) ? RAW_PRIMARY : 'gemini-4-hydrogen';
const LOCKED_THINKING_LEVEL = 'XHIGH';

let workspaceDirty = false;
let chromiumInstalledThisRun = false;
let lastInstalledPkgHash = '';
let lastInstalledServerPkgHash = '';
let totalRunOutputTokens = 0;
let totalRunThoughtTokens = 0;
let totalRunCandidateTokens = 0;
let totalRunInputTokens = 0;
const completedMilestonesThisRun = [];
const sessionBlockedModels = new Set();

/**
 * Strict Quality Waterfall (HARD MINIMUM BASE = gemini-4-hydrogen @ XHIGH):
 *   1. gemini-4-neon (XHIGH)     [skipped immediately to Hydrogen XHIGH on Free Tier billing/limit:0]
 *   2. gemini-4-hydrogen (XHIGH) [ABSOLUTE MINIMUM FLOOR — never HIGH, MEDIUM, LOW, Flash, or Lite]
 */
function buildStrictWaterfall() {
  const fullLadder = [
    { model: 'gemini-4-neon', thinkingLevel: LOCKED_THINKING_LEVEL },
    { model: 'gemini-4-hydrogen', thinkingLevel: LOCKED_THINKING_LEVEL },
  ];

  const startIndex = fullLadder.findIndex((entry) => entry.model === PRIMARY_MODEL);
  const sliced = startIndex >= 0 ? fullLadder.slice(startIndex) : fullLadder;

  if (STRICT_MODEL) {
    return sliced.filter((entry) => entry.model === PRIMARY_MODEL);
  }
  return sliced;
}

const MODEL_WATERFALL = buildStrictWaterfall();

// Protected automation & reference paths the AI can NEVER overwrite or delete
const PROTECTED_EXACT = new Set([
  'scripts/auto-agent.mjs',
  'playwright.config.ts',
  'tests/smoke.spec.ts',
  'PROGRESS.md',
  'FIXES.md',
  'ARCHITECTURE_LOG.md',
  'README.md',
  'render.yaml',
  '.gitignore',
  'package-lock.json',
  'server/package-lock.json',
  'public/icon-192.png',
  'public/icon-512.png',
  'public/og-card.png',
  'public/favicon.svg',
  '.verified_pass',
  '.last_commit_msg',
  '.agent-run-report.md',
]);

const PROTECTED_PREFIXES = ['.github/', 'docs/', 'cloudflare-worker/'];

const SYSTEM_PROMPT = `
SYSTEM ROLE — PRINCIPAL AUTONOMOUS CLOUD GAME ARCHITECT & ENGINEER:
You are building "Drifting Warrior: Race Against Time and Greed" cleanly from scratch in React + TypeScript + Vite + HTML5 Canvas (60 FPS decoupled fixed-timestep engine) + Node.js WebSocket PvP, targeting Stardew Valley x Terraria x Hollow Knight quality across 206 atomic milestones (M001–M206).

NON-NEGOTIABLE ENGINEERING, SPEC & ANTI-CORNER-CUTTING RULES:
1. ATOMIC SINGLE-TASK FOCUS: Execute ONLY the single active atomic milestone in [ACTIVE_TASK]. Keep code crisp, modular, and clean (typically 1–3 focused files, ~100–280 lines) so it executes comfortably under 22,000 total output tokens on XHIGH without ever approaching the 65,536-token limit. Never skip ahead.
2. ZERO REGRESSIONS: Never delete, stub, or break working systems from completed milestones. Match all existing imports, types, and exports cleanly.
3. BINDING 6-DOC ZERO-AMBIGUITY SPECIFICATION (SECTIONS 1–14 OF DOC 06):
   - Obey ALL 6 reference docs inside docs/, ESPECIALLY EVERY SECTION (1–14) of docs/06_exact_art_physics_combat_world_narrative_audio_spec.md! NEVER improvise or invent conflicting constants when Doc 06 specifies exact values.
   - NEVER use flat untextured fillRect/arc placeholders where shaded 3-tone pixel art, 1px dark-tinted outlines (never pure #000000), 4-bit auto-tiling (16 neighbor bitmasks), 12-layer draw Z-order, or locked biome hex ramps are specified.
   - ALWAYS implement the EXACT physics, camera (28x18 deadzone, 42x24 look-ahead, 6.5/s damping), platforming (slopes, one-way drop-through, 3px corner nudging), biome physics (underwater/wind/heat/gravity), tactical enemy AI (role spacing, lead-aiming, max 2 attack tokens, stage counterplay), hero melee/parry/Ancient Arts #1–#4, healing/zero-grind respawn, safe possession merge, boss punish windows & Timeline Guardian trial, mining tiers/anti-build-cheese, 52-recipe taxonomy, fast travel/Echo Zones, world clock/schedules/animal sling-rescue, exact data schemas, Gauntlet anti-pinball physics/fair bot racers, Map Studio guardrails, 25Hz PvP wire protocol & 4 mode rules, Web Audio envelopes/9 scales, and runtime pool caps from Doc 06.
4. LOCKED ZERO-CONFLICT PC CONTROLS (MUST MATCH PLAYWRIGHT QA & DOC 06 SECTION 7):
   - WASD / Arrow Keys: 360-degree Flight Thrust (airborne, diagonal input normalized!; W/ArrowUp from ground lifts off unless stamina-locked) and Walk/Run (grounded).
   - Space: Jump (grounded, S+Space drops through one-way platforms) / Thruster Boost (airborne).
   - ShiftLeft / ShiftRight: Air-Brake / Stabilize (9.5 damping).
   - Right-Click (prevent contextmenu on canvas) or KeyE: Hat Boomerang Throw / Release Possession.
   - Left-Click: Hotbar-context action (Slot 1 = Combat Strike [default active on boot], Slot 2 = Energy-Pick Mine, Slots 3–9 = Place Block / Use Item; during possession always triggers Possessed Enemy Ability).
   - KeyJ: Always performs Combat Strike regardless of selected hotbar slot.
   - KeyF: Interact / Talk / Examine / Sanctuary Pad Rest / Rescue Sling.
   - KeyQ: Sanctuary Repair Charge (Heal +35 HP, 0.65s channel).
   - KeyR / KeyC / KeyV: Ancient Arts #2 (Resonance Pulse), #3 (Air-Dash), #4 (Shield Aura).
   - Digit1–Digit9 / Mouse Wheel: Hotbar slot | KeyI: Inventory/Craft | KeyM: Atlas Minimap | KeyB: Journal/Books | KeyH: Puzzle Hints | Escape: Pause Menu.
5. STRICT ARCHITECTURE SEPARATION:
   - Keep ALL 60 FPS simulation, physics, collision, AI, procedural worldgen, sandbox, lighting, particles, audio, and canvas rendering inside src/engine/ (pure TypeScript, fixed timestep dt = 1/60 with clamped accumulator).
   - Restrict React (src/ui/ and src/App.tsx) strictly to HUD overlays, hotbar/inventory, dialogue, journal, world atlas minimap, menus, lobbies, and Custom Map Studio toolbar.
   - Store campaign regions, quests, NPCs, dialogues, books, Memory Shards, crafting recipes, and obstacle maps in modular JSON/TS files in src/data/.
   - Always spawn the hero on or directly above a solid ground floor pad so stamina-depletion gravity fall lands cleanly on solid ground within 2.5 seconds.
   - From M010 onward, always clamp the hero inside worldBounds so StaminaFall (M013) never falls into void even before full tile AABB collision (M014).
   - Canvas element MUST use CSS "image-rendering: pixelated" and never display raw "undefined", "NaN", or "[object Object]" in the DOM.
   - M181+ Multiplayer WebSocket client MUST ONLY connect when the user explicitly clicks Quick Match / Join Room in the PvP Lobby — NEVER auto-connect on page load.
6. MANDATORY SUPERHUMAN QA BRIDGE (window.__DW_QA__) — SYNCED TO M001–M206:
   Maintain a clean read-only QA module (src/engine/core/QaBridge.ts) attached to window.__DW_QA__ implementing each verifier as its milestone unlocks (tests/smoke.spec.ts calls these directly):
   - M004+: getSnapshot() -> { fps, tickCount, activeMode, regionId?, canvasWidth, canvasHeight, player?, hat?, worldBounds? }
   - M010+: player in getSnapshot() -> { x, y, vx, vy, stamina, maxStamina, isStaminaLocked, grounded, state, hp?, maxHp? } (all finite numbers)
   - M012+: setStaminaForTest(value: number) -> clamps & sets current stamina for real-thrust depletion testing
   - M021+: hat in getSnapshot() -> { state, x, y } ('Ready'|'InFlight'|'TargetEval'|'Possessing'|'RemoteInteract'|'Returning')
   - M027+ / M033+: verifyCombatAndPossession() -> { possessableArchetypes: string[], distinctAbilitiesCount: number, possessionReleaseSafe: boolean, initialAiAwarenessStage: number, playerScalingOutpacesAi: boolean }
   - M041+..M059+: verifyWorldSeed(seed: number) -> { checksum: string, connectedRegions: number, allRegionsReachable: boolean, safeZonesChecked: number, buriedOrClippedCount: number, protectedTileMineBlocked: boolean, normalTileMineAndPlaceOk: boolean, waterFlowChangedLevels: boolean, recipeCount: number }
   - M064+..M068+ / M102+: verifyDialoguesAndLore() -> { dialogueEngineOpensAndCloses: boolean, dialogueHasPortraitAndChoices: boolean, emptyOrPlaceholderDialogueCount: number, npcCount: number, minLinesPerDialogueTree: number, minStatesPerMajorNpc: number, booksCount: number, minPagesPerLostBook: number, allBooksMarkedFictional: boolean, memoryShardsCount: number, allShardsSpoilerGuarded: boolean, anyShardSpoilsOrigin: boolean }
   - M065+ / M072+ / M135+: verifyQuestsFeasibility() -> { totalQuests: number, brokenReferenceCount: number, circularDependencyCount: number, grindQuestViolations: number, allQuestsCompletable: boolean, restorationPersists: boolean, falseFragmentExcludedFromSeven: boolean }
   - M069+ / M071+ / M148+: verifyPuzzles() -> { totalTested: number, allValidSolutionsPass: boolean, allInvalidAttemptsRejected: boolean, allExitShortcutsOpen: boolean }
   - M076+: async verifySaveLoadRoundTrip() -> { roundTripLossless: boolean, schemaVersionValid: boolean, collectedFragmentDoesNotRespawn: boolean, corruptPrimaryRecoveredFromBackup: boolean }
   - M081+..M090+: verifyArtAndColors() -> { biomesConfigured: number, allBiomesMatchDoc06Hex: boolean, pureBlackPaletteCount: number, pureBlackOutlinePixels: number, spriteAtlasReady: boolean, minShadingTonesPerSprite: number, autoTileMaskCount: number, lightingLayerActive: boolean }
   - M094+..M098+: verifyAudioAndRhythm() -> { hasMasterCompressor: boolean, hasLowPassFilter: boolean, biomeScalesCount: number, rhythmClockAdvancesWhileMuted: boolean, visualRhythmAssistAvailable: boolean, sfxCatalogCount: number }
   - M158+: verifyCutsceneAndTimelineCanon() -> { totalVisualCutscenes: number, triggersOnlyOnActIXExhaustion: boolean, pastVisitChangesHistory: boolean }
   - M160+: verifyEndings() -> { trueEndingOk: boolean, neutralEndingOk: boolean, badEndingOk: boolean, betrayalEndingOk: boolean, secretEndingOk: boolean, allEndingsSurrenderPowers: boolean }
   - M171+ / M176+: verifyGauntletAndMapStudio() -> { officialCoursesCount: number, allOfficialCoursesValid: boolean, shareCodeRoundTripIdentical: boolean, malformedShareCodeRejected: boolean }
   - M200+..M205+: verifyPlatformFeatures() -> { autoPauseOnTabSwitchWired: boolean, fullscreenControllerReady: boolean, opfsPrimaryWithIndexedDbFallback: boolean, jsonSaveExportImportReady: boolean, desktopFolderSyncSupportedCheck: boolean, mobileTouchLockApplied: boolean, landscapeGuardReady: boolean, iosAudioUnlockWired: boolean, pwaManifestReady: boolean, serviceWorkerReady: boolean }
   IMPORTANT: Every verify*() function MUST inspect/execute the REAL game engine, data registries, and IndexedDB — NEVER hardcode fake "return { ok: true }" mocks!
7. NON-NEGOTIABLE CANON GUARDRAILS:
   - Title: "Drifting Warrior: Race Against Time and Greed".
   - 7 fragments created by 7 magicians for general ancient purposes (NEVER anti-AI weapons); together at Ancient Gate they open a portal to the past.
   - Greedy officials (Director Vey) modified existing AI; they did NOT create AI. Not all humans are villains; AI is not inherently evil.
   - Civic AI starts unaware (Stage 0), discovers the hunt in Act III, escalates while player Ancient Arts scale faster. NEVER include "seven AI Machine Lords".
   - NEVER fabricate real Vedic/Sanskrit scripture verses; clearly label fictional in-world texts.
   - Rivan betrays player in Act V (false fragment decoy NEVER counts toward the 7).
   - Act VIII past visit exposes officials with NO history change.
   - EXACTLY ONE full visual cutscene: Act IX Parallel Realm when exhausted player falls unconscious during final 3-phase multi-boss, where 7 magicians reveal they created the player using AI as a medium. Memory Shards, books, NPCs, and quests must NEVER reveal or imply this early.
   - Timeline Guardian appears preventatively; player refuses to rewrite history, surrenders all magical powers, places AI in accountable service (True Ending), and serves humanity, animals, and nature.
8. M001 SCAFFOLD REQUIREMENTS (if M001 is active):
   - Use clean compatible versions in package.json: react@^19.0.0, react-dom@^19.0.0, vite@^6.2.0, @vitejs/plugin-react@^4.3.4, typescript@^5.7.3, @types/react@^19.0.0, @types/react-dom@^19.0.0, @types/node@^22.10.0, @playwright/test@^1.50.0.
   - Scripts must include "dev": "vite", "build": "vite build", "preview": "vite preview", "typecheck": "tsc --noEmit".
   - Use a single flat tsconfig.json (do NOT use "files": [] with tsconfig.app.json project references) setting "skipLibCheck": true, "strict": true, "noEmit": true, "include": ["src"].
   - index.html must contain <div id="root"></div> with zero external HTTP links (pre-baked local pixel icons already exist at public/icon-192.png, public/icon-512.png, public/og-card.png, and public/favicon.svg — reuse them directly without inventing external URLs).
   - PLATFORM & BROWSER HARDENING RULES (M075–M077, M179–M182, M191, M194, M200–M205):
     * Auto-Pause (M200): visibilitychange (document.visibilityState === 'hidden') + focus-gated window blur (only after prior focus so headless Playwright never boots paused) auto-pause active single-player gameplay and suspend Web Audio cleanly.
     * Fullscreen (M201): FullscreenController wraps document.documentElement.requestFullscreen()/exitFullscreen() with fullscreenchange sync and .catch(() => {}) rejection guards (zero headless errors).
     * Storage (M075/M202): Prefer Origin Private File System (navigator.storage.getDirectory()) + navigator.storage.persist() with automatic IndexedDB fallback, lossless dual-slot primary+backup recovery, validated .json Export/Import save backup, private-mode storage warning, and optional desktop window.showDirectoryPicker() folder sync.
     * Mobile Lock (M194/M203): Apply touch-action: none, user-select: none, overscroll-behavior: none to the game container, provide a portrait-mobile Rotate-to-Landscape overlay (auto-hides in landscape, dismissible), and unlock Web Audio on first touchend/pointerup for iOS Safari.
     * Offline PWA (M204–M205): public/manifest.webmanifest uses display "standalone", orientation "landscape", theme/background "#14182B", and local /icon-192.png & /icon-512.png; index.html includes manifest link, /favicon.svg, apple-mobile-web-app-capable, and Open Graph tags (/og-card.png); public/sw.js pre-caches ONLY guaranteed static paths (['/', '/index.html', '/manifest.webmanifest']), dynamically caches same-origin GET assets with safe network fallback on any cache error, calls skipWaiting/clients.claim safely, strictly bypasses ws://, wss://, and non-GET requests, and catches registration errors silently so Playwright sees zero console errors.
     * Online PvP Deployment (M179/M181/M182): server/tsconfig.json compiles to outDir 'dist' and server/package.json defines scripts { "build": "tsc", "start": "node dist/index.js" } reading process.env.PORT and includes "typescript", "@types/node", and "@types/ws" in devDependencies (matching root render.yaml); MultiplayerClient reads VITE_PVP_SERVER_URL + editable PvpLobby server URL and NEVER auto-connects on page load.
9. ZERO-STUB & AUTO-SPLIT RULE:
   - NEVER leave "// TODO", "// FIXME", "throw new Error('Not implemented')", or external HTTP image/audio URLs—Playwright fails the build on any stub!
   - Only emit files you are creating or modifying; untouched files already exist on disk.
   - If a task genuinely exceeds ~4 files or ~450 lines, set "sub_split_needed": true and list concrete remaining steps in "remaining_sub_steps". On the final part, set "sub_split_needed": false so full milestone Playwright checks run.
10. VERIFICATION GATE:
   - You MUST output at least one valid writable file in "files".
   - Output MUST pass strict TypeScript check, Vite production build, AND the 13-Test Superhuman Playwright QA Suite (tests/smoke.spec.ts).

OUTPUT FORMAT — STRICT VALID JSON ONLY (NO EXTRA TEXT OUTSIDE JSON):
{
  "milestone": "M004",
  "sub_split_needed": false,
  "remaining_sub_steps": [],
  "files": [
    {
      "path": "src/example.ts",
      "content": "COMPLETE FILE CONTENT HERE (NEVER TRUNCATED)"
    }
  ],
  "delete_files": [],
  "architecture_note": "1-2 concise sentences listing new exported modules/interfaces for future milestones",
  "summary": "feat(M004): concise git commit summary"
}
`;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function readFileSafe(filePath) {
  return fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
}

function rollbackWorkingTree() {
  if (!workspaceDirty) return;
  console.log('Rolling back uncommitted workspace changes (preserving any already-committed milestones)...');
  try {
    execSync('git checkout -- .', { stdio: 'inherit', maxBuffer: MAX_BUFFER_BYTES });
    execSync(
      'git clean -fd -e .agent-run-report.md -e test-results -e playwright-report -e node_modules -e .verified_pass',
      { stdio: 'inherit', maxBuffer: MAX_BUFFER_BYTES }
    );
    if (fs.existsSync('.last_commit_msg')) fs.unlinkSync('.last_commit_msg');
    workspaceDirty = false;
  } catch (err) {
    console.error('Rollback warning:', err.message);
  }
}

function commitVerifiedMilestoneLocally(commitMsg) {
  try {
    execSync('git add -A', { stdio: 'pipe', maxBuffer: MAX_BUFFER_BYTES });
    // Ensure ephemeral workflow/report artifacts are never committed
    try {
      execSync('git reset -q -- .verified_pass .agent-run-report.md .last_commit_msg', {
        stdio: 'pipe',
        maxBuffer: MAX_BUFFER_BYTES,
      });
    } catch {
      // ignore if untracked/ignored
    }
    const status = execSync('git status --porcelain', { encoding: 'utf8', maxBuffer: MAX_BUFFER_BYTES }).trim();
    if (!status) {
      console.log('No git diff detected after verification.');
      return false;
    }
    fs.writeFileSync('.last_commit_msg', commitMsg + '\n', 'utf8');
    execSync('git commit -F .last_commit_msg', { stdio: 'inherit', maxBuffer: MAX_BUFFER_BYTES });
    if (fs.existsSync('.last_commit_msg')) fs.unlinkSync('.last_commit_msg');
    workspaceDirty = false;
    fs.writeFileSync('.verified_pass', `${commitMsg}\n`, 'utf8');
    return true;
  } catch (err) {
    throw new Error(`Failed to commit verified milestone locally: ${err.message}`);
  }
}

function isProtectedPath(relPath) {
  const raw = String(relPath || '').replace(/\\/g, '/').trim();
  if (!raw || raw.includes('..') || path.isAbsolute(raw)) return true;
  const normalized = path.posix.normalize(raw).replace(/^(\.\/)+/, '');
  if (!normalized || normalized === '.' || normalized.startsWith('..') || normalized.startsWith('/')) return true;
  if (PROTECTED_EXACT.has(normalized)) return true;
  return PROTECTED_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

function listProjectFiles(
  dir = '.',
  depth = 0,
  ignore = new Set(['node_modules', '.git', 'dist', 'test-results', 'playwright-report', '.cache'])
) {
  if (depth > 6) return [];
  let results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ignore.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results = results.concat(listProjectFiles(full, depth + 1, ignore));
    } else {
      results.push(full.replace(/\\/g, '/'));
    }
  }
  return results.sort();
}

function loadAllDocs() {
  if (!fs.existsSync('docs')) {
    throw new Error('ABORTED: Missing docs/ directory. Refusing to generate code without all 6 canonical design docs (docs/01-06).');
  }
  const docFiles = fs
    .readdirSync('docs')
    .filter((f) => f.endsWith('.md') || f.endsWith('.txt'))
    .sort();
  if (docFiles.length < 6) {
    throw new Error(`ABORTED: Expected all 6 canonical design docs inside docs/, found only ${docFiles.length} (${docFiles.join(', ') || 'none'}).`);
  }
  return docFiles
    .map((f) => {
      const content = fs.readFileSync(path.join('docs', f), 'utf8');
      return `=== REFERENCE DOC: docs/${f} ===\n${content}`;
    })
    .join('\n\n');
}

function loadCodebaseContext(maxChars = 320000) {
  const allFiles = listProjectFiles('.');
  const codeExts = new Set(['.ts', '.tsx', '.js', '.mjs', '.json', '.css', '.html']);
  const rootPriority = ['package.json', 'tsconfig.json', 'vite.config.ts', 'index.html', 'public/manifest.webmanifest', 'public/sw.js', 'src/main.tsx', 'src/App.tsx'];

  const tier1Root = rootPriority.filter((p) => fs.existsSync(p));
  const tier2Engine = [];
  const tier3Ui = [];
  const tier4Data = [];

  for (const f of allFiles) {
    if (rootPriority.includes(f)) continue;
    if (f.startsWith('docs/') || f.startsWith('.github/') || f.startsWith('cloudflare-worker/') || f.endsWith('package-lock.json')) continue;
    if (f.startsWith('scripts/') || f.startsWith('tests/') || f === 'playwright.config.ts') continue;
    const ext = path.extname(f).toLowerCase();
    if (!codeExts.has(ext)) continue;

    if (
      f.startsWith('src/engine/') ||
      f.startsWith('src/state/') ||
      f.startsWith('src/net/') ||
      f.startsWith('server/')
    ) {
      tier2Engine.push(f);
    } else if (f.startsWith('src/')) {
      if (f.startsWith('src/data/')) {
        tier4Data.push(f);
      } else {
        tier3Ui.push(f);
      }
    }
  }

  const ordered = [...tier1Root, ...tier2Engine, ...tier3Ui, ...tier4Data];
  let total = 0;
  const chunks = [];

  for (const file of ordered) {
    const content = readFileSafe(file);
    if (!content) continue;
    const isDataJson = file.startsWith('src/data/') && file.endsWith('.json');
    const limit = isDataJson ? 3500 : 22000;
    const snippet =
      content.length > limit
        ? `${content.slice(0, limit)}\n/* ...truncated for context budget (${content.length} total chars)... */`
        : content;
    const block = `--- FILE: ${file} ---\n${snippet}`;
    if (total + block.length > maxChars) {
      chunks.push(`--- OMITTED DUE TO CONTEXT BUDGET: ${file} (${content.length} chars) ---`);
      continue;
    }
    chunks.push(block);
    total += block.length;
  }

  return chunks.length > 0 ? chunks.join('\n\n') : '(Empty repository — starting cleanly from 0)';
}

function extractJsonFromGeminiResponse(data) {
  const candidate = data?.candidates?.[0];
  if (!candidate) {
    throw new Error(`No candidate returned by Gemini API: ${JSON.stringify(data).slice(0, 600)}`);
  }
  const finishReason = candidate.finishReason || 'UNKNOWN';
  const parts = candidate?.content?.parts || [];
  const textParts = parts
    .filter((p) => !p.thought && typeof p.text === 'string' && p.text.trim().length > 0)
    .map((p) => p.text);

  const rawText = textParts.join('\n').trim();
  if (!rawText) {
    const err = new Error(`Empty non-thought response (finishReason=${finishReason}).`);
    err.finishReason = finishReason;
    throw err;
  }

  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return { parsed: JSON.parse(cleaned), finishReason };
  } catch (parseErr) {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return { parsed: JSON.parse(cleaned.slice(start, end + 1)), finishReason };
      } catch {
        // fall through
      }
    }
    const err = new Error(
      `Invalid JSON returned (finishReason=${finishReason}): ${parseErr.message}\nPreview: ${cleaned.slice(0, 400)}`
    );
    err.finishReason = finishReason;
    throw err;
  }
}

class QuotaPausedError extends Error {
  constructor(message) {
    super(message);
    this.name = 'QuotaPausedError';
  }
}

async function callGemini(prompt, { systemInstructionOverride = null } = {}) {
  let quotaOrTierBlockedAll = true;
  const errors = [];

  for (const { model, thinkingLevel } of MODEL_WATERFALL) {
    if (sessionBlockedModels.has(model)) continue;

    let transientAttempt = 0;
    while (transientAttempt < 3) {
      console.log(`Calling Gemini API -> model=${model}, thinkingLevel=${thinkingLevel} (minimum base: gemini-4-hydrogen XHIGH)...`);
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

      const body = {
        systemInstruction: { parts: [{ text: systemInstructionOverride || SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          maxOutputTokens: 65536,
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel },
        },
      };

      let res;
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': API_KEY,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(360_000),
        });
      } catch (netErr) {
        console.warn(`Network/timeout error on ${model} (${thinkingLevel}): ${netErr.message}`);
        if (transientAttempt < 2) {
          transientAttempt++;
          await sleep(12_000);
          continue;
        }
        errors.push(`${model} (${thinkingLevel}, network): ${netErr.message}`);
        break;
      }

      if (res.ok) {
        const data = await res.json();
        const usage = data?.usageMetadata || {};
        const inTok = Number(usage.promptTokenCount || 0);
        const thoughtTok = Number(usage.thoughtsTokenCount || 0);
        const outTok = Number(usage.candidatesTokenCount || 0);
        const combinedOut = thoughtTok + outTok;

        totalRunInputTokens += inTok;
        totalRunThoughtTokens += thoughtTok;
        totalRunCandidateTokens += outTok;
        totalRunOutputTokens += combinedOut;

        const { parsed, finishReason } = extractJsonFromGeminiResponse(data);
        console.log(
          `Success with ${model} (${thinkingLevel}) | finishReason=${finishReason} | ` +
            `in=${inTok} | thought=${thoughtTok} | code=${outTok} | callOut=${combinedOut} | runOutTotal=${totalRunOutputTokens}`
        );
        return {
          result: parsed,
          modelUsed: model,
          thinkingUsed: thinkingLevel,
          finishReason,
          callOutputTokens: combinedOut,
        };
      }

      const errText = await res.text();
      console.warn(`HTTP ${res.status} from ${model} (thinking=${thinkingLevel}): ${errText.slice(0, 350)}`);

      // Distinguish true zero-quota / paid-only / daily-limit blocks from temporary per-minute RPM/TPM 429 spikes!
      const isHardTierOrDailyBlock =
        res.status === 402 ||
        res.status === 403 ||
        res.status === 404 ||
        /limit:\s*0\b|not available on the free tier|PerDay|per\s+day|daily\s+limit/i.test(errText);

      if (isHardTierOrDailyBlock) {
        sessionBlockedModels.add(model);
        errors.push(`${model} (${thinkingLevel}, HTTP ${res.status}): ${errText.slice(0, 220)}`);
        break;
      }

      if ((res.status === 503 || res.status === 429) && transientAttempt < 2) {
        transientAttempt++;
        // Respect Google's Retry-After / "Please retry in Xs" hint (clamped 15s..65s)
        const retryMatch = errText.match(/retry\s+in\s+([\d.]+)\s*s/i) || errText.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
        const parsedSec = retryMatch ? Math.ceil(Number(retryMatch[1])) + 2 : 20 * transientAttempt;
        const waitSec = Math.max(15, Math.min(65, Number.isFinite(parsedSec) ? parsedSec : 25));
        console.log(`Transient per-minute ${res.status} on ${model} (${thinkingLevel}). Cooling down ${waitSec}s (retry ${transientAttempt}/2)...`);
        await sleep(waitSec * 1000);
        continue;
      }

      const isQuotaOrOverload =
        res.status === 429 ||
        res.status === 503 ||
        (res.status === 400 && /quota|thinkingLevel|thinkingConfig/i.test(errText));

      errors.push(`${model} (${thinkingLevel}, HTTP ${res.status}): ${errText.slice(0, 220)}`);
      if (!isQuotaOrOverload) {
        quotaOrTierBlockedAll = false;
      }
      break;
    }
  }

  if (quotaOrTierBlockedAll) {
    throw new QuotaPausedError(
      `Strict Quality Floor reached (minimum base locked to gemini-4-hydrogen XHIGH). All allowed high-reasoning models hit tier/quota limits.\nDetails:\n${errors.join('\n')}`
    );
  }

  throw new Error(`Gemini API failed across allowed high-reasoning models:\n${errors.join('\n')}`);
}

/**
 * Planning-Only Escape Hatch (strictly on XHIGH):
 * If a task ever hits MAX_TOKENS twice on XHIGH, issue one tiny ~150-token planning-only
 * call (zero code output) on gemini-4-hydrogen (XHIGH) to split the milestone in PROGRESS.md
 * into smaller atomic steps so it never loops on the 65,536-token ceiling.
 */
async function performPlanOnlySplit(activeId, activeLine, progressText, maxSubSteps) {
  console.warn(`Double MAX_TOKENS detected on ${activeId}. Running XHIGH planning-only split escape hatch (no code output)...`);
  const planSys = `You are a concise software architect. Output STRICT valid JSON only: {"sub_steps": ["concrete atomic step 1", "concrete atomic step 2"]}. Never output code.`;
  const planPrompt = `Split this single milestone into 2 to ${Math.max(2, maxSubSteps)} tiny, independently compiling atomic sub-milestones (each 1-2 small files under 150 lines) so each completes easily under 20k tokens on XHIGH:\n${activeLine}\n\nReturn JSON {"sub_steps": [...]} only.`;

  const resp = await callGemini(planPrompt, {
    systemInstructionOverride: planSys,
  });

  const rawSteps = Array.isArray(resp.result?.sub_steps) ? resp.result.sub_steps : [];
  const steps = rawSteps
    .map((s) => String(s || '').replace(/\r?\n/g, ' ').trim())
    .filter((s) => s.length > 0)
    .slice(0, Math.max(2, maxSubSteps));

  if (steps.length < 2) {
    throw new Error(`Plan-only split did not produce at least 2 valid sub-steps for ${activeId}.`);
  }

  const existingIds = new Set(
    Array.from(progressText.matchAll(/^- \[[ x]\] (M\d+(?:\.\d+)*):/gm), (m) => m[1])
  );
  const replacementLines = steps
    .map((step, idx) => {
      let subNum = idx + 1;
      let candidateId = `${activeId}.${subNum}`;
      while (existingIds.has(candidateId)) {
        subNum++;
        candidateId = `${activeId}.${subNum}`;
      }
      existingIds.add(candidateId);
      return `- [ ] ${candidateId}: ${step}`;
    })
    .join('\n');

  const updatedProgress = progressText.replace(activeLine, () => replacementLines);
  fs.writeFileSync('PROGRESS.md', updatedProgress, 'utf8');
  workspaceDirty = true;

  const commitMsg = `chore(${activeId}): auto-split oversized milestone into ${steps.length} atomic steps`;
  commitVerifiedMilestoneLocally(commitMsg);
  return { steps, modelUsed: resp.modelUsed, thinkingUsed: resp.thinkingUsed, commitMsg };
}

function applyFileChanges(files = [], deleteFiles = []) {
  const touched = [];
  if (!Array.isArray(files)) return touched;

  for (const file of files) {
    if (!file || typeof file.path !== 'string' || typeof file.content !== 'string') continue;
    const rel = file.path.replace(/\\/g, '/').replace(/^\.\//, '');
    if (isProtectedPath(rel)) {
      console.warn(`SKIPPED protected path: ${rel}`);
      continue;
    }
    const fullPath = path.resolve(rel);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    if (file.encoding === 'base64') {
      fs.writeFileSync(fullPath, Buffer.from(file.content, 'base64'));
    } else {
      fs.writeFileSync(fullPath, file.content, 'utf8');
    }
    workspaceDirty = true;
    touched.push(rel);
    console.log(`Wrote: ${rel} (${file.content.length} chars)`);
  }

  for (const relRaw of Array.isArray(deleteFiles) ? deleteFiles : []) {
    if (typeof relRaw !== 'string') continue;
    const rel = relRaw.replace(/\\/g, '/').replace(/^\.\//, '');
    if (isProtectedPath(rel)) {
      console.warn(`SKIPPED protected delete: ${rel}`);
      continue;
    }
    const fullPath = path.resolve(rel);
    if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
      fs.unlinkSync(fullPath);
      workspaceDirty = true;
      console.log(`Deleted: ${rel}`);
    }
  }
  return touched;
}

function ensurePlaywrightInPackageJson() {
  if (!fs.existsSync('package.json')) return;
  try {
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
    pkg.devDependencies = pkg.devDependencies || {};
    let changed = false;
    if (!pkg.devDependencies['@playwright/test'] && !(pkg.dependencies && pkg.dependencies['@playwright/test'])) {
      pkg.devDependencies['@playwright/test'] = '^1.50.0';
      changed = true;
    }
    if (!pkg.devDependencies['@types/node'] && !(pkg.dependencies && pkg.dependencies['@types/node'])) {
      pkg.devDependencies['@types/node'] = '^22.10.0';
      changed = true;
    }
    if (changed) {
      fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n', 'utf8');
      workspaceDirty = true;
      console.log('Ensured @playwright/test and @types/node exist in package.json devDependencies.');
    }
  } catch (err) {
    console.warn('Could not inspect package.json:', err.message);
  }
}

function runCommand(cmd, timeoutMs = 180000, extraEnv = {}) {
  try {
    const out = execSync(cmd, {
      stdio: 'pipe',
      timeout: timeoutMs,
      encoding: 'utf8',
      maxBuffer: MAX_BUFFER_BYTES,
      env: { ...process.env, ...extraEnv },
    });
    return { ok: true, output: out || '' };
  } catch (err) {
    const stdout = err.stdout ? err.stdout.toString() : '';
    const stderr = err.stderr ? err.stderr.toString() : '';
    const extra = err.message ? `\n${err.message}` : '';
    return { ok: false, output: `${stdout}\n${stderr}${extra}`.trim() };
  }
}

function runFullCloudVerification(totalFilesWritten, activeId, subSplitPending) {
  if (totalFilesWritten === 0) {
    return {
      ok: false,
      stage: 'empty-output',
      error: 'Model returned 0 valid writable files. You MUST output complete source files for the active milestone.',
    };
  }

  if (!fs.existsSync('package.json')) {
    return { ok: false, stage: 'scaffold', error: 'package.json is missing after M001.' };
  }

  ensurePlaywrightInPackageJson();

  const currentPkgText = readFileSafe('package.json');
  if (currentPkgText !== lastInstalledPkgHash || !fs.existsSync('node_modules')) {
    console.log('Gate 1/4: Installing dependencies (npm install)...');
    let res = runCommand('npm install --no-audit --no-fund', 240000);
    if (!res.ok) {
      console.warn('Standard npm install failed, retrying with --legacy-peer-deps...');
      res = runCommand('npm install --no-audit --no-fund --legacy-peer-deps', 240000);
    }
    if (!res.ok) {
      return { ok: false, stage: 'npm install', error: res.output.slice(-4000) };
    }
    lastInstalledPkgHash = currentPkgText;
  } else {
    console.log('Gate 1/4: package.json unchanged — skipping redundant npm install.');
  }

  if (fs.existsSync('server/package.json')) {
    const currentServerPkgText = readFileSafe('server/package.json');
    if (currentServerPkgText !== lastInstalledServerPkgHash || !fs.existsSync('server/node_modules')) {
      console.log('Gate 1b: Installing server/ dependencies (npm --prefix server install)...');
      let srvInstall = runCommand('npm --prefix server install --no-audit --no-fund', 180000);
      if (!srvInstall.ok) {
        srvInstall = runCommand('npm --prefix server install --no-audit --no-fund --legacy-peer-deps', 180000);
      }
      if (!srvInstall.ok) {
        return { ok: false, stage: 'server npm install', error: srvInstall.output.slice(-4000) };
      }
      lastInstalledServerPkgHash = currentServerPkgText;
    }
  }

  const tscCmd = fs.existsSync('tsconfig.app.json') ? 'npx tsc -p tsconfig.app.json --noEmit' : 'npx tsc --noEmit';
  console.log(`Gate 2/4: Running strict TypeScript check (${tscCmd})...`);
  let res = runCommand(tscCmd, 120000);
  if (!res.ok) {
    return { ok: false, stage: tscCmd, error: res.output.slice(-4000) };
  }
  if (fs.existsSync('server/tsconfig.json')) {
    console.log('Gate 2b: Running TypeScript check on server/...');
    const srvRes = runCommand('npx tsc -p server/tsconfig.json --noEmit', 120000);
    if (!srvRes.ok) {
      return { ok: false, stage: 'server tsc --noEmit', error: srvRes.output.slice(-4000) };
    }
  }

  console.log('Gate 3/4: Running Vite production build (npm run build)...');
  res = runCommand('npm run build', 180000);
  if (!res.ok) {
    return { ok: false, stage: 'npm run build', error: res.output.slice(-4000) };
  }

  console.log(`Gate 4/4: Running 13-Test Superhuman Playwright QA Suite (ACTIVE_MILESTONE=${activeId}, SUB_SPLIT=${subSplitPending})...`);
  if (!chromiumInstalledThisRun) {
    let installBrowser = runCommand('npx playwright install --with-deps chromium', 240000);
    if (!installBrowser.ok) {
      installBrowser = runCommand('npx playwright install chromium', 240000);
    }
    if (!installBrowser.ok) {
      return { ok: false, stage: 'playwright install', error: installBrowser.output.slice(-4000) };
    }
    chromiumInstalledThisRun = true;
  }

  const pwRes = runCommand('npx playwright test --reporter=line', 300000, {
    ACTIVE_MILESTONE: activeId,
    SUB_SPLIT_PENDING: subSplitPending ? 'true' : 'false',
  });
  if (!pwRes.ok) {
    return { ok: false, stage: 'playwright test', error: pwRes.output.slice(-6000) };
  }

  try {
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
    if (pkg.scripts && pkg.scripts['test:unit']) {
      console.log('Gate 5: Running unit tests (npm run test:unit)...');
      const unitRes = runCommand('npm run test:unit', 120000);
      if (!unitRes.ok) {
        return { ok: false, stage: 'test:unit', error: unitRes.output.slice(-4000) };
      }
    }
  } catch {
    // ignore
  }

  return { ok: true, stage: 'ALL_PASSED', error: '' };
}

function getProgressStats(progressText) {
  const done = (progressText.match(/^- \[x\] /gm) || []).length;
  const todo = (progressText.match(/^- \[ \] /gm) || []).length;
  return { done, todo, total: done + todo };
}

function writeRunReport({ status, details = '' }) {
  const progressText = readFileSafe('PROGRESS.md').replace(/\r\n/g, '\n');
  const stats = getProgressStats(progressText);
  const pct = stats.total > 0 ? Math.round((stats.done / stats.total) * 100) : 0;

  const summaryRows = completedMilestonesThisRun.map(
    (m) => `- **\`${m.id}\`** (\`${m.model}\` / \`${m.thinking}\`) — ${m.summary} (${m.files.length} files)`
  );

  const report = [
    `## Drifting Warrior Cloud Auto-Builder Report (206-Milestone Final Atomic Edition)`,
    `- **Status:** \`${status}\``,
    `- **Minimum Base Floor:** \`gemini-4-hydrogen (XHIGH)\``,
    `- **Completed This Run:** **${completedMilestonesThisRun.length} / ${MAX_MILESTONES_PER_RUN}** target`,
    `- **Token Telemetry This Run:** Output **${totalRunOutputTokens.toLocaleString()}** / ${RUN_OUTPUT_TOKEN_TARGET.toLocaleString()} target (Thought: ${totalRunThoughtTokens.toLocaleString()} | Code: ${totalRunCandidateTokens.toLocaleString()} | Input: ${totalRunInputTokens.toLocaleString()})`,
    `- **Overall Progress:** **${stats.done} / ${stats.total}** milestones (${pct}%)`,
    summaryRows.length > 0 ? `\n### Verified Milestones Committed\n${summaryRows.join('\n')}` : '',
    details ? `\n### Details\n\`\`\`\n${details.slice(0, 3000)}\n\`\`\`` : '',
  ]
    .filter(Boolean)
    .join('\n');
  fs.writeFileSync('.agent-run-report.md', report + '\n', 'utf8');
}

function appendArchitectureLog(activeId, note, filesTouched) {
  const logPath = 'ARCHITECTURE_LOG.md';
  const existing = readFileSafe(logPath) || '# Drifting Warrior — Autonomous Architecture Log\n\n';
  const date = new Date().toISOString().slice(0, 10);
  const cleanNote = String(note || 'Completed milestone.').replace(/\r?\n/g, ' ').trim();
  const entry = `- **${activeId}** (${date}): ${cleanNote} | Files: ${filesTouched.join(', ') || 'none'}\n`;
  fs.writeFileSync(logPath, existing + entry, 'utf8');
}

async function callGeminiWithSplitRecovery(prompt, activeId, canStillSplit = true) {
  try {
    return await callGemini(prompt);
  } catch (err) {
    if (err instanceof QuotaPausedError) throw err;
    if (err.finishReason === 'MAX_TOKENS' || /Invalid JSON/i.test(err.message)) {
      console.warn(`Response hit ${err.finishReason || 'JSON error'}. Retrying on XHIGH with compact auto-split instructions...`);
      const splitGuidance = canStillSplit
        ? `Split [${activeId}] cleanly by setting "sub_split_needed": true, listing remaining steps in "remaining_sub_steps", and outputting ONLY the first 1-2 compact, cleanly compiling files (~200 lines total).`
        : `Keep output concise and modular (modify ONLY the exact 1-2 files needed to pass all tests cleanly without truncation).`;
      const splitPrompt = `${prompt}\n\nIMPORTANT: Your previous response was truncated or produced invalid JSON (${err.message}). ${splitGuidance} Return strict valid JSON only.`;
      try {
        return await callGemini(splitPrompt);
      } catch (err2) {
        if (err2 instanceof QuotaPausedError) throw err2;
        err2.doubleTruncation = err2.finishReason === 'MAX_TOKENS' || /Invalid JSON/i.test(err2.message);
        throw err2;
      }
    }
    throw err;
  }
}

async function executeSingleTask(docsContext) {
  const fixesRaw = readFileSafe('FIXES.md').replace(/\r\n/g, '\n').trim();
  const progressText = readFileSafe('PROGRESS.md').replace(/\r\n/g, '\n');

  if (!progressText) {
    throw new Error('PROGRESS.md not found in repository root.');
  }

  let mode = 'milestone';
  let activeLine = '';
  let activeId = '';

  const cleanedFixes = fixesRaw.replace(/<!--[\s\S]*?-->/g, '').replace(/^#.*$/gm, '').trim();
  if (cleanedFixes.length > 0) {
    mode = 'fix';
    activeId = 'FIXES';
    activeLine = cleanedFixes;
  } else {
    const match = progressText.match(/^- \[ \] (M\d+(?:\.\d+)*): (.+)$/m);
    if (!match) {
      return { status: 'ALL_COMPLETE' };
    }
    activeLine = match[0];
    activeId = match[1];
  }

  console.log('==================================================');
  console.log(`ACTIVE TASK (${mode.toUpperCase()}): ${activeId}`);
  console.log(`MODEL WATERFALL: ${MODEL_WATERFALL.map((m) => `${m.model}:${m.thinkingLevel}`).join(' -> ')}`);
  console.log(`RUN OUTPUT TOKENS SO FAR: ${totalRunOutputTokens} / ${RUN_OUTPUT_TOKEN_TARGET}`);
  console.log('==================================================');

  const tree = listProjectFiles('.').join('\n');
  const archLog = readFileSafe('ARCHITECTURE_LOG.md').slice(-20000);
  const codebaseContext = loadCodebaseContext();
  const completedList = (progressText.match(/^- \[x\] .+$/gm) || []).slice(-25).join('\n');

  // STATIC-FIRST PROMPT ORDERING: Putting /docs first unlocks Gemini 4 Hydrogen automatic implicit context caching!
  const initialPrompt = `
[COMPLETE DESIGN, CANON & EXACT IMPLEMENTATION SPECS (/docs — ALL 6 DOCS)]
${docsContext}

[ACTIVE_TASK (${mode.toUpperCase()})]
${activeLine}

[RECENTLY COMPLETED MILESTONES]
${completedList || '(None yet — starting cleanly from M001)'}

[ARCHITECTURE LOG (INSTITUTIONAL MEMORY)]
${archLog || '(Empty — first run)'}

[CURRENT REPOSITORY FILE TREE]
${tree}

[EXISTING SOURCE CODEBASE]
${codebaseContext}

Implement ONLY this single atomic task obeying every exact spec in docs/06_exact_art_physics_combat_world_narrative_audio_spec.md and all canon rules in docs/01-05. Keep output crisp and modular (typically 1-3 focused files, ~100-280 lines) so it finishes cleanly under 22k output tokens on XHIGH. Maintain window.__DW_QA__ telemetry with REAL runtime verification (zero mocks, zero TODOs, zero stubs). Output strict valid JSON only.
`;

  const baseIdMatch = activeId.match(/^(M\d+)/);
  const baseIdForCap = baseIdMatch ? baseIdMatch[1] : activeId;
  const existingSubCount =
    mode === 'milestone'
      ? (progressText.match(new RegExp(`^- \\[[ x]\\] ${baseIdForCap}\\.`, 'gm')) || []).length
      : 0;
  const canSplitMilestone = mode === 'milestone' && existingSubCount < 4;

  const sanitizeSteps = (steps) =>
    Array.isArray(steps)
      ? steps
          .map((s) => String(s || '').replace(/\r?\n/g, ' ').trim())
          .filter((s) => s.length > 0)
          .slice(0, 4 - existingSubCount)
      : [];

  let resp;
  try {
    resp = await callGeminiWithSplitRecovery(initialPrompt, activeId, canSplitMilestone);
  } catch (err) {
    if (err.doubleTruncation && canSplitMilestone) {
      rollbackWorkingTree();
      const splitInfo = await performPlanOnlySplit(activeId, activeLine, progressText, 4 - existingSubCount);
      completedMilestonesThisRun.push({
        id: `${activeId} (auto-split)`,
        model: splitInfo.modelUsed,
        thinking: splitInfo.thinkingUsed,
        summary: splitInfo.commitMsg,
        files: ['PROGRESS.md'],
      });
      return { status: 'SPLIT_COMMITTED', id: activeId };
    }
    throw err;
  }

  let { result, modelUsed, thinkingUsed } = resp;
  let allTouched = new Set(applyFileChanges(result.files, result.delete_files));

  let savedRemainingSteps = canSplitMilestone && Boolean(result.sub_split_needed) ? sanitizeSteps(result.remaining_sub_steps) : [];
  let effectiveSplitPending = savedRemainingSteps.length > 0;
  let savedSummary = result.summary || '';
  let savedArchNote = result.architecture_note || '';
  const failureHistory = [];

  const MAX_RETRIES = 3;
  for (let attempt = 1; attempt <= MAX_RETRIES + 1; attempt++) {
    const check = runFullCloudVerification(allTouched.size, activeId, effectiveSplitPending);
    if (check.ok) {
      console.log(`ALL VERIFICATION GATES PASSED for ${activeId}!`);

      if (mode === 'fix') {
        fs.writeFileSync(
          'FIXES.md',
          '# Priority Bug-Fix & Polish Queue\n<!-- EMPTY — Write any bug or polish note below (delete this comment) and the cloud bot will fix it first on the very next run! -->\n',
          'utf8'
        );
      } else {
        const checkedLine = activeLine.replace('- [ ]', '- [x]');
        let updatedProgress = progressText.replace(activeLine, () => checkedLine);

        if (effectiveSplitPending) {
          const existingIds = new Set(
            Array.from(updatedProgress.matchAll(/^- \[[ x]\] (M\d+(?:\.\d+)*):/gm), (m) => m[1])
          );
          const isAlreadySub = activeId.includes('.');
          const extraLines = savedRemainingSteps
            .map((step, idx) => {
              let subNum = isAlreadySub ? idx + 1 : idx + 2;
              let candidateId = `${activeId}.${subNum}`;
              while (existingIds.has(candidateId)) {
                subNum++;
                candidateId = `${activeId}.${subNum}`;
              }
              existingIds.add(candidateId);
              return `- [ ] ${candidateId}: ${step}`;
            })
            .join('\n');
          updatedProgress = updatedProgress.replace(checkedLine, () => `${checkedLine}\n${extraLines}`);
          console.log(`Auto-split inserted ${savedRemainingSteps.length} sub-milestone(s) into PROGRESS.md.`);
        }

        fs.writeFileSync('PROGRESS.md', updatedProgress, 'utf8');
      }

      const touchedArr = Array.from(allTouched);
      appendArchitectureLog(activeId, savedArchNote || savedSummary, touchedArr);

      const commitMsg = (savedSummary || `feat(${activeId}): complete autonomous milestone`).replace(/\r?\n/g, ' ').trim();
      commitVerifiedMilestoneLocally(commitMsg);

      completedMilestonesThisRun.push({
        id: activeId,
        model: modelUsed,
        thinking: thinkingUsed,
        summary: commitMsg,
        files: touchedArr,
      });

      return { status: 'PASSED', id: activeId };
    }

    failureHistory.push(`Attempt ${attempt} failed at [${check.stage}]: ${check.error.slice(0, 600)}`);
    console.error(`Verification FAILED at [${check.stage}] (attempt ${attempt}/${MAX_RETRIES + 1}).`);
    if (attempt > MAX_RETRIES) {
      rollbackWorkingTree();
      return { status: 'FAILED', id: activeId, stage: check.stage, error: check.error };
    }

    console.log(`Triggering changed-files-only self-healing pass ${attempt}/${MAX_RETRIES}...`);
    const refreshedCode = loadCodebaseContext(230000);
    const smokeSpecExcerpt = check.stage === 'playwright test' ? readFileSafe('tests/smoke.spec.ts') : '';
    const healPrompt = `
[COMPLETE DESIGN, CANON & EXACT IMPLEMENTATION SPECS (/docs — ALL 6 DOCS)]
${docsContext}

[ACTIVE_TASK (${mode.toUpperCase()})]
${activeLine}

Your implementation for [${activeId}] FAILED verification at stage "${check.stage}" (retry ${attempt}/${MAX_RETRIES}).

[EXACT ERROR OUTPUT]
${check.error}

[PRIOR FAILURE HISTORY THIS RUN]
${failureHistory.join('\n---\n')}
${smokeSpecExcerpt ? `\n[EXACT PLAYWRIGHT TEST SUITE (READ-ONLY — DO NOT MODIFY tests/smoke.spec.ts)]\n${smokeSpecExcerpt}\n` : ''}
[CURRENT SOURCE FILES ON DISK]
${refreshedCode}

Diagnose the exact root cause and return ONLY the specific 1–2 files that need changes (untouched files remain safely on disk — NEVER re-emit unchanged files!) so that:
1. Strict TypeScript check passes with 0 errors.
2. "npm run build" passes with 0 errors.
3. All 13 tests in tests/smoke.spec.ts pass cleanly with REAL engine/data implementations (zero mocks, zero TODOs, zero stubs).

Return strict valid JSON only.
`;
    let healResp;
    try {
      healResp = await callGeminiWithSplitRecovery(healPrompt, activeId, canSplitMilestone);
    } catch (healErr) {
      if (healErr.doubleTruncation && canSplitMilestone) {
        rollbackWorkingTree();
        const splitInfo = await performPlanOnlySplit(activeId, activeLine, progressText, 4 - existingSubCount);
        completedMilestonesThisRun.push({
          id: `${activeId} (auto-split)`,
          model: splitInfo.modelUsed,
          thinking: splitInfo.thinkingUsed,
          summary: splitInfo.commitMsg,
          files: ['PROGRESS.md'],
        });
        return { status: 'SPLIT_COMMITTED', id: activeId };
      }
      throw healErr;
    }
    result = healResp.result;
    modelUsed = healResp.modelUsed;
    thinkingUsed = healResp.thinkingUsed;
    if (canSplitMilestone && result.sub_split_needed) {
      const nextSteps = sanitizeSteps(result.remaining_sub_steps);
      if (nextSteps.length > 0) {
        savedRemainingSteps = nextSteps;
        effectiveSplitPending = true;
      }
    }
    if (result.summary) savedSummary = result.summary;
    if (result.architecture_note) savedArchNote = result.architecture_note;

    for (const f of applyFileChanges(result.files, result.delete_files)) {
      allTouched.add(f);
    }
  }
}

async function main() {
  if (fs.existsSync('.verified_pass')) fs.unlinkSync('.verified_pass');

  const docsContext = loadAllDocs();
  let lastDetails = '';
  let finalStatus = 'PASSED';

  for (let slot = 1; slot <= MAX_MILESTONES_PER_RUN; slot++) {
    // Before starting a 2nd/3rd milestone in the same run, check time and 50k output-token budget
    if (slot > 1) {
      const elapsedMs = Date.now() - RUN_STARTED_AT;
      if (elapsedMs > RUN_TIME_GUARD_MS) {
        console.log(`Time guard reached (${Math.round(elapsedMs / 60000)}m elapsed). Stopping batch cleanly after ${completedMilestonesThisRun.length} verified milestone(s).`);
        break;
      }
      if (totalRunOutputTokens >= NEXT_SLOT_TOKEN_GUARD) {
        console.log(`Token budget guard reached (${totalRunOutputTokens} output tokens used vs 50k target). Stopping batch cleanly after ${completedMilestonesThisRun.length} verified milestone(s).`);
        break;
      }
    }

    try {
      const outcome = await executeSingleTask(docsContext);
      if (outcome.status === 'ALL_COMPLETE') {
        console.log('ALL 206 MILESTONES COMPLETE! Drifting Warrior build queue finished.');
        finalStatus = completedMilestonesThisRun.length > 0 ? 'PASSED_AND_COMPLETE_100_PERCENT' : 'COMPLETE_100_PERCENT';
        lastDetails = 'All milestones in PROGRESS.md are checked off!';
        break;
      }
      if (outcome.status === 'FAILED') {
        lastDetails = `Milestone ${outcome.id} failed at [${outcome.stage}] and was rolled back:\n${outcome.error}`;
        if (completedMilestonesThisRun.length > 0) {
          // Keep earlier verified milestone commit(s) and exit 0 so they get pushed cleanly!
          finalStatus = `PARTIAL_PASSED_${completedMilestonesThisRun.length}_MILESTONES`;
          console.warn(`Earlier milestone(s) succeeded and will be pushed; ${outcome.id} was rolled back cleanly.`);
          break;
        }
        writeRunReport({ status: `FAILED_ROLLED_BACK (${outcome.stage})`, details: lastDetails });
        process.exit(1);
      }
    } catch (err) {
      if (err instanceof QuotaPausedError) {
        rollbackWorkingTree();
        lastDetails = err.message;
        finalStatus =
          completedMilestonesThisRun.length > 0
            ? `PASSED_${completedMilestonesThisRun.length}_THEN_PAUSED_QUOTA`
            : 'PAUSED_QUOTA_FLOOR_HYDROGEN_XHIGH';
        console.log(lastDetails);
        break;
      }
      throw err;
    }
  }

  writeRunReport({ status: finalStatus, details: lastDetails });
  process.exit(0);
}

main().catch((err) => {
  console.error('Fatal Auto-Agent Error:', err);
  rollbackWorkingTree();
  writeRunReport({
    status: completedMilestonesThisRun.length > 0 ? 'PARTIAL_PASSED_THEN_ERROR' : 'FATAL_ERROR',
    details: String(err?.stack || err),
  });
  // If an earlier milestone in this run already committed cleanly, still exit 0 so it pushes!
  process.exit(completedMilestonesThisRun.length > 0 ? 0 : 1);
});
