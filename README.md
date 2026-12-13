# Drifting Warrior: Race Against Time and Greed

Autonomous Cloud-Built 2D Indie Action-Adventure (`React + TypeScript + Vite + HTML5 Canvas + WebSocket PvP + Offline PWA`) — **v9.3 Final Verified Cloudflare-Only Edition (`M001`–`M206`)**.

## Complete 22-File Package (Nothing Missing)
- **`.github/workflows/auto-build.yml`** — Pure `workflow_dispatch` runner (GitHub's unreliable free-tier `schedule:` cron is completely removed; triggered cleanly every hour by Cloudflare Worker `dw-cron-trigger`, or manually via **Run workflow**), Node 22, npm/Playwright caches, and clean rebase-push.
- **`cloudflare-worker/dw-cron-trigger.js` & `cloudflare-worker/wrangler.toml`** — **Sole hourly heartbeat (`17 * * * *` -> every hour at `:47` IST, 24 runs/day)** calling GitHub `workflow_dispatch` locked to `gemini-4-hydrogen (XHIGH)` (`strict_model: "true"`, `2` milestones/run), with built-in HTTP healthcheck and automatic retry on transient GitHub `5xx`/network errors.
- **`docs/01`–`docs/06`** — All 6 core design, world atlas, GDD, lore bible, systems TDD, and zero-ambiguity art/physics/combat/narrative/audio specs, fully aligned 1-to-1 with `M001`–`M206` and all platform/PWA requirements.
- **`scripts/auto-agent.mjs`** — Autonomous Gemini engineer locked to `gemini-4-hydrogen (XHIGH)` minimum floor, static-first `/docs` context caching, per-milestone local commits, changed-files-only self-healing, `MAX_TOKENS` split escape hatch, fail-fast 6-doc guard (aborts immediately if `docs/` is missing), POSIX-normalized protected paths, and `--autostash` safe rebase.
- **`PROGRESS.md` (`M001`–`M206`)** — Complete 206-milestone atomic roadmap integrating Auto-Pause + Web Audio suspend (`M200`), Fullscreen API (`M019`, `M191`, `M201`), Multi-GB OPFS + IndexedDB hybrid saves + JSON Export/Import + Desktop Folder Sync (`M075`–`M077`, `M202`), Mobile touch-lock/landscape + iOS audio unlock (`M194`, `M203`), Offline PWA (`M204`–`M205`), and configurable Online PvP (`M179`–`M190`, `render.yaml`).
- **`public/favicon.svg`, `public/icon-192.png`, `public/icon-512.png`, `public/og-card.png`** — Pre-baked local pixel-art assets obeying Doc 06 palettes (zero pure `#000000`, zero external HTTP URLs).
- **`playwright.config.ts` & `tests/smoke.spec.ts`** — 13-Test Superhuman Playwright QA Suite covering engine, physics, combat, seeded worlds, lore, saves, pixel art, audio, endings, Gauntlet/Map Studio, glitch torture, and all platform/PWA checks.
- **`FIXES.md`, `ARCHITECTURE_LOG.md`, `.gitignore`, `render.yaml`** — Priority polish queue, engineering memory log, ignore rules, and 1-click Render PvP server blueprint.

---

## Step 1 — Push to `lalrang2/drifting-warrior`
- **Option A — Clean Start from `M001` (Recommended if earlier run ran without `docs/`):** Replace/reset `main` with this complete 22-file package so every milestone from `M001` onward builds strictly from all 6 aligned design docs.
- **Option B — Keep `M001`–`M002`:** Keep `- [x] M001` and `- [x] M002` checked in `PROGRESS.md`, upload `docs/`, updated `.github/workflows/auto-build.yml`, and `cloudflare-worker/`, and add a 1-line audit task to `FIXES.md` so the next run realigns `M001`–`M002` to `docs/01`–`docs/06` before `M003`.
- **GitHub Settings Check (One-Time):**
  - **Settings -> Secrets and variables -> Actions -> `GEMINI_API_KEY`** saved.
  - **Settings -> Actions -> General -> Workflow permissions** set to **Read and write permissions**.

---

## Step 2 — Deploy the Sole Hourly Cloudflare Trigger (`dw-cron-trigger`)
Inside `cloudflare-worker/` in PowerShell:
```powershell
cd cloudflare-worker
npx wrangler login
npx wrangler deploy
npx wrangler secret put GH_PAT
```
Paste your fine-grained GitHub Personal Access Token (scoped ONLY to `lalrang2/drifting-warrior` with **Repository permissions -> Actions: Read and write**). `wrangler.toml` automatically binds **`17 * * * *`** (fires once every hour at `:47` IST).

---

## Step 3 — Live Game Hosting on Cloudflare Workers Static Assets
In your **`drifting-warrior`** Cloudflare project (**Settings -> Builds & deployments**):
- **Production branch:** `main`
- **Build command:** `npm run build`
- **Deploy command:** `npx wrangler deploy --assets=./dist --name=drifting-warrior --compatibility-date=2026-01-01`
- **Root directory:** `/`

Every verified commit pushed by GitHub Actions automatically rebuilds and updates your live game at **`https://drifting-warrior.<your-subdomain>.workers.dev`**.
