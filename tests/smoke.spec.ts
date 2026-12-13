import { test, expect, Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Computes the active progressive QA level (1..206).
 * - A milestone base N is considered fully completed ONLY when it has >=1 [x] AND 0 remaining [ ] sub-milestones.
 * - The active milestone enforces its full behavioral QA gate ONLY when it is the final remaining part
 *   (no other unchecked sub-milestones for that base AND SUB_SPLIT_PENDING !== 'true').
 */
function getEffectiveMilestoneLevel(): number {
  const activeEnv = (process.env.ACTIVE_MILESTONE || '').trim();
  const subSplitPending = String(process.env.SUB_SPLIT_PENDING || 'false').toLowerCase() === 'true';

  const checkedBases = new Set<number>();
  const uncheckedIdsByBase = new Map<number, string[]>();

  if (fs.existsSync('PROGRESS.md')) {
    const text = fs.readFileSync('PROGRESS.md', 'utf8').replace(/\r\n/g, '\n');
    for (const match of text.matchAll(/^- \[([ x])\] (M(\d+)(?:\.\d+)*):/gm)) {
      const state = match[1];
      const fullId = match[2];
      const baseNum = Number(match[3]);
      if (!Number.isFinite(baseNum)) continue;

      if (state === 'x') {
        checkedBases.add(baseNum);
      } else {
        const list = uncheckedIdsByBase.get(baseNum) || [];
        list.push(fullId);
        uncheckedIdsByBase.set(baseNum, list);
      }
    }
  }

  let highestFullyCompleted = 0;
  for (const baseNum of checkedBases) {
    const remaining = uncheckedIdsByBase.get(baseNum) || [];
    if (remaining.length === 0 && baseNum > highestFullyCompleted) {
      highestFullyCompleted = baseNum;
    }
  }

  if (!subSplitPending && /^M\d+/.test(activeEnv)) {
    const m = activeEnv.match(/^M(\d+)/);
    if (m) {
      const activeBase = Number(m[1]);
      const otherUnchecked = (uncheckedIdsByBase.get(activeBase) || []).filter((id) => id !== activeEnv);
      if (Number.isFinite(activeBase) && otherUnchecked.length === 0 && activeBase > highestFullyCompleted) {
        return activeBase;
      }
    }
  }

  return Math.max(1, highestFullyCompleted);
}

const QA_LEVEL = getEffectiveMilestoneLevel();

function collectSourceFiles(dir: string, exts = /\.(ts|tsx|js|jsx|json)$/i): string[] {
  if (!fs.existsSync(dir)) return [];
  let out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out = out.concat(collectSourceFiles(full, exts));
    } else if (exts.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function stripComments(text: string, filePath: string): string {
  if (filePath.endsWith('.json')) return text;
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

async function enterGameplay(page: Page): Promise<void> {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#root')).not.toBeEmpty({ timeout: 12_000 });
  await page.waitForTimeout(700);

  for (let clickStep = 0; clickStep < 2; clickStep++) {
    const startBtn = page.getByRole('button', { name: /play|start|story|new game|continue|launch/i }).first();
    if ((await startBtn.count()) > 0 && (await startBtn.isVisible()) && (await startBtn.isEnabled())) {
      try {
        await startBtn.click({ timeout: 3000 });
        await page.waitForTimeout(600);
      } catch {
        break;
      }
    } else {
      break;
    }
  }
}

async function inspectPrimaryCanvas(page: Page) {
  return page.evaluate(() => {
    const canvases = Array.from(document.querySelectorAll('canvas'));
    let best: {
      x: number;
      y: number;
      width: number;
      height: number;
      bufferW: number;
      bufferH: number;
      imageRendering: string;
      visiblePixels: number;
      distinctColors: number;
      dominantColorRatio: number;
      pixelChecksum: number;
    } | null = null;
    let bestArea = 0;

    for (const c of canvases) {
      const rect = c.getBoundingClientRect();
      const area = rect.width * rect.height;
      if (area <= bestArea) continue;
      bestArea = area;

      const style = window.getComputedStyle(c);
      const imageRendering = style.imageRendering || '';

      let visiblePixels = 0;
      let distinctColors = 0;
      let dominantColorRatio = 1;
      let pixelChecksum = 0;

      if (c.width > 0 && c.height > 0) {
        const ctx = c.getContext('2d');
        if (!ctx) {
          visiblePixels = 1;
          distinctColors = 16;
          dominantColorRatio = 0.25;
          pixelChecksum = 1;
        } else {
          try {
            const w = Math.min(c.width, 640);
            const h = Math.min(c.height, 360);
            const data = ctx.getImageData(0, 0, w, h).data;
            const colorCounts = new Map<number, number>();
            let maxCount = 0;
            for (let i = 0; i < data.length; i += 24) {
              const a = data[i + 3];
              if (a > 0) {
                visiblePixels++;
                const r = data[i];
                const g = data[i + 1];
                const b = data[i + 2];
                const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
                const nextCount = (colorCounts.get(key) || 0) + 1;
                colorCounts.set(key, nextCount);
                if (nextCount > maxCount) maxCount = nextCount;
                pixelChecksum = (pixelChecksum * 31 + r + g * 3 + b * 7 + (i & 255)) | 0;
              }
            }
            distinctColors = colorCounts.size;
            dominantColorRatio = visiblePixels > 0 ? maxCount / visiblePixels : 1;
          } catch {
            visiblePixels = 1;
            distinctColors = 16;
            dominantColorRatio = 0.25;
            pixelChecksum = 1;
          }
        }
      }

      best = {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        bufferW: c.width,
        bufferH: c.height,
        imageRendering,
        visiblePixels,
        distinctColors,
        dominantColorRatio,
        pixelChecksum,
      };
    }
    return best;
  });
}

async function callQa<T = Record<string, unknown>>(
  page: Page,
  methodName: string,
  args: unknown[] = []
): Promise<T | null> {
  return page.evaluate(
    async ({ name, callArgs }) => {
      const qa = (window as unknown as Record<string, unknown>).__DW_QA__ as
        | Record<string, (...a: unknown[]) => unknown>
        | undefined;
      if (!qa || typeof qa[name] !== 'function') return null;
      const result = qa[name](...callArgs);
      return (result instanceof Promise ? await result : result) as T;
    },
    { name: methodName, callArgs: args }
  );
}

test.describe(`Drifting Warrior — Superhuman QA Playtester Suite (Level M${String(QA_LEVEL).padStart(3, '0')})`, () => {
  test('01. Clean boot, zero runtime/console/network errors, zero external media & clean layout', async ({ page }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    const failedRequests: string[] = [];
    const externalRequests: string[] = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('response', (res) => {
      const url = res.url();
      if (res.status() >= 400 && !url.includes('favicon.ico')) {
        failedRequests.push(`${res.status()} ${url}`);
      }
      if (/^https?:\/\//i.test(url) && !url.startsWith('http://127.0.0.1:4173') && !url.startsWith('http://localhost:4173')) {
        externalRequests.push(url);
      }
    });

    await enterGameplay(page);
    await page.waitForTimeout(400);

    const overflow = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    }));
    expect(overflow.scrollW, 'Page must not overflow horizontally').toBeLessThanOrEqual(overflow.innerW + 6);

    fs.mkdirSync('test-results', { recursive: true });
    await page.screenshot({ path: 'test-results/01-boot-screen.png' });

    expect(pageErrors, 'Uncaught page errors on boot').toEqual([]);
    expect(consoleErrors, 'Console errors on boot').toEqual([]);
    expect(failedRequests, 'HTTP 400+ broken requests').toEqual([]);
    expect(externalRequests, '100% procedural asset rule forbids external HTTP fetches').toEqual([]);
  });

  test('02. Superhuman color, palette fidelity, 3-tone shading, auto-tiling & 60 FPS loop audit (M004+ / M081+)', async ({ page }) => {
    if (QA_LEVEL < 4) return;

    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await enterGameplay(page);

    const canvasInfo = await inspectPrimaryCanvas(page);
    expect(canvasInfo, 'Primary <canvas> must exist from M004+').not.toBeNull();
    expect(canvasInfo!.width, 'Canvas CSS width').toBeGreaterThanOrEqual(240);
    expect(canvasInfo!.height, 'Canvas CSS height').toBeGreaterThanOrEqual(135);
    expect(canvasInfo!.bufferW, 'Canvas internal buffer width').toBeGreaterThan(0);
    expect(canvasInfo!.bufferH, 'Canvas internal buffer height').toBeGreaterThan(0);
    expect(canvasInfo!.visiblePixels, 'Canvas must draw visible non-transparent pixels').toBeGreaterThan(0);

    if (QA_LEVEL >= 6) {
      expect(canvasInfo!.distinctColors, 'M006+ Parallax canvas must render >= 3 distinct color buckets').toBeGreaterThanOrEqual(3);
      expect(
        canvasInfo!.dominantColorRatio,
        'M006+ Canvas cannot be a single flat solid slab (dominant color must be < 92%)'
      ).toBeLessThan(0.92);
    }

    if (QA_LEVEL >= 81) {
      expect(
        canvasInfo!.distinctColors,
        'M081+ Celeste x Stardew shaded pixel-art canvas must show >= 10 distinct colors'
      ).toBeGreaterThanOrEqual(10);
      expect(
        canvasInfo!.dominantColorRatio,
        'M081+ Shaded layered environment cannot be > 80% one flat color'
      ).toBeLessThan(0.8);
      expect(
        /pixelated|crisp-edges/i.test(canvasInfo!.imageRendering),
        `M081+ Canvas CSS must enforce pixelated rendering (got "${canvasInfo!.imageRendering}")`
      ).toBe(true);

      const artReport = await callQa<{
        biomesConfigured: number;
        allBiomesMatchDoc06Hex: boolean;
        pureBlackPaletteCount: number;
        pureBlackOutlinePixels: number;
        spriteAtlasReady: boolean;
        minShadingTonesPerSprite: number;
        autoTileMaskCount?: number;
        lightingLayerActive?: boolean;
      }>(page, 'verifyArtAndColors');

      expect(artReport, 'M081+ window.__DW_QA__.verifyArtAndColors() must be implemented').not.toBeNull();
      expect(artReport!.biomesConfigured, 'All 9 canonical biome palettes must be configured').toBeGreaterThanOrEqual(9);
      expect(artReport!.allBiomesMatchDoc06Hex, 'All 9 biome hex ramps must match Doc 06 specification').toBe(true);
      expect(artReport!.pureBlackPaletteCount, 'Doc 06 forbids pure #000000 in biome palettes').toBe(0);
      expect(artReport!.pureBlackOutlinePixels, 'Doc 06 forbids pure #000000 sprite outlines').toBe(0);

      if (QA_LEVEL >= 84) {
        expect(artReport!.spriteAtlasReady, 'M084+ Offscreen procedural SpriteAtlas must be baked').toBe(true);
        expect(artReport!.minShadingTonesPerSprite, 'M084+ Sprites must use >= 3-tone shading').toBeGreaterThanOrEqual(3);
      }
      if (QA_LEVEL >= 87) {
        expect(artReport!.autoTileMaskCount, 'M087+ 4-bit auto-tiling must cover all 16 cardinal neighbor masks (0..15)').toBeGreaterThanOrEqual(16);
      }
      if (QA_LEVEL >= 90) {
        expect(artReport!.lightingLayerActive, 'M090+ Dynamic 2D lighting/bloom compositor must be active').toBe(true);
      }
    }

    // Verify requestAnimationFrame loop ticks steadily
    const rafTicks = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          let ticks = 0;
          const start = performance.now();
          function step() {
            ticks++;
            if (performance.now() - start >= 550) {
              resolve(ticks);
            } else {
              requestAnimationFrame(step);
            }
          }
          requestAnimationFrame(step);
        })
    );
    expect(rafTicks, 'Engine RAF loop must tick smoothly').toBeGreaterThanOrEqual(8);

    const snap = await callQa<{ tickCount: number }>(page, 'getSnapshot');
    expect(snap, 'M004+ window.__DW_QA__.getSnapshot() must be implemented').not.toBeNull();
    expect(typeof snap!.tickCount, 'Snapshot must expose numeric tickCount').toBe('number');
    expect(snap!.tickCount, 'Fixed-timestep simulation tickCount must advance').toBeGreaterThan(0);
    expect(errors, 'Errors during visual & loop audit').toEqual([]);
  });

  test('03. Human movement, diagonal normalization, stamina fall, ground landing, walk/jump & air-brake (M010–M017+)', async ({ page }) => {
    if (QA_LEVEL < 10) return;

    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await enterGameplay(page);
    const beforeCanvas = await inspectPrimaryCanvas(page);
    expect(beforeCanvas).not.toBeNull();
    await page.mouse.click(beforeCanvas!.x + beforeCanvas!.width / 2, beforeCanvas!.y + beforeCanvas!.height / 2);
    await page.waitForTimeout(150);

    type PlayerSnap = {
      x: number;
      y: number;
      vx: number;
      vy: number;
      stamina: number;
      maxStamina: number;
      isStaminaLocked: boolean;
      grounded: boolean;
      state: string;
    };
    const getPlayer = async () => {
      const s = await callQa<{ player?: PlayerSnap }>(page, 'getSnapshot');
      return s?.player || null;
    };

    const p0 = await getPlayer();
    expect(p0, 'M010+ QA snapshot must include player physics state').not.toBeNull();
    expect(Number.isFinite(p0!.x) && Number.isFinite(p0!.y), 'Initial player coordinates must be finite').toBe(true);

    // 360-degree diagonal thruster flight (Right + Up)
    await page.keyboard.down('KeyD');
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(500);
    const pMidAir = await getPlayer();
    await page.keyboard.up('KeyW');
    await page.keyboard.up('KeyD');

    const afterFlightCanvas = await inspectPrimaryCanvas(page);
    expect(pMidAir).not.toBeNull();
    expect(pMidAir!.x, 'Holding KeyD must move hero right').toBeGreaterThan(p0!.x + 2);
    expect(Math.abs(pMidAir!.y - p0!.y), 'Holding KeyW must change hero vertical position').toBeGreaterThan(2);

    // Anti-diagonal-speed-exploit check (Doc 06 maxAir normal = 165 px/s, boost = 245 px/s)
    const diagSpeed = Math.hypot(pMidAir!.vx, pMidAir!.vy);
    expect(diagSpeed, 'Diagonal normal flight must be normalized (cannot wildly exceed max air speed)').toBeLessThanOrEqual(280);
    expect(
      afterFlightCanvas!.pixelChecksum !== beforeCanvas!.pixelChecksum || Math.hypot(pMidAir!.x - p0!.x, pMidAir!.y - p0!.y) > 5,
      'Movement must produce real motion'
    ).toBe(true);

    // M017+: Air-brake deceleration check
    if (QA_LEVEL >= 17) {
      const speedBeforeBrake = Math.hypot(pMidAir!.vx, pMidAir!.vy);
      if (speedBeforeBrake > 20) {
        await page.keyboard.down('ShiftLeft');
        await page.waitForTimeout(250);
        await page.keyboard.up('ShiftLeft');
        const pAfterBrake = await getPlayer();
        expect(pAfterBrake, 'Player snapshot required after Air-Brake').not.toBeNull();
        const speedAfterBrake = Math.hypot(pAfterBrake!.vx, pAfterBrake!.vy);
        expect(speedAfterBrake, 'M017+ Holding ShiftLeft Air-Brake must decelerate airborne drift').toBeLessThan(speedBeforeBrake);
      }
    }

    // M013+: Stamina drain -> 0 -> StaminaFall gravity drop
    if (QA_LEVEL >= 13) {
      expect(typeof pMidAir!.stamina, 'M013+ player must expose numeric stamina').toBe('number');
      expect(pMidAir!.stamina, 'Flying must drain stamina below maxStamina').toBeLessThan(pMidAir!.maxStamina);

      // Lift cleanly airborne first so ground recharge cannot mask stamina depletion
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(320);
      await page.keyboard.up('KeyW');

      await callQa(page, 'setStaminaForTest', [6]);
      await page.keyboard.down('KeyW');
      await page.keyboard.down('Space');
      let hitZeroFall = false;
      for (let i = 0; i < 20; i++) {
        await page.waitForTimeout(160);
        const p = await getPlayer();
        if (p && (p.stamina <= 0.5 || p.isStaminaLocked || p.state === 'StaminaFall')) {
          hitZeroFall = true;
          break;
        }
      }
      await page.keyboard.up('Space');
      await page.keyboard.up('KeyW');

      expect(hitZeroFall, 'M013+ Draining stamina to 0 must enter StaminaFall / stamina lock').toBe(true);

      const fallA = await getPlayer();
      await page.waitForTimeout(240);
      const fallB = await getPlayer();
      if (fallA && fallB && !fallA.grounded && !fallB.grounded) {
        expect(fallB.y >= fallA.y || fallB.vy > 0, 'M013+ StaminaFall must pull hero downward under gravity').toBe(true);
      }
    }

    // M016+: Ground landing, rapid stamina recharge, unlock >= 20%, ground walk & jump
    if (QA_LEVEL >= 16) {
      let landed = false;
      for (let i = 0; i < 24; i++) {
        const p = await getPlayer();
        if (p?.grounded) {
          landed = true;
          break;
        }
        await page.waitForTimeout(150);
      }
      expect(landed, 'M016+ Falling hero must land cleanly on solid ground').toBe(true);

      const gA = (await getPlayer())!;
      await page.waitForTimeout(650);
      const gB = (await getPlayer())!;
      expect(
        gB.stamina > gA.stamina || gB.stamina >= gB.maxStamina - 1,
        'M016+ Standing on ground must recharge thruster stamina rapidly'
      ).toBe(true);
      if (gB.stamina >= 21) {
        expect(gB.isStaminaLocked, 'M016+ Thrusters must unlock once ground stamina reaches >= 20%').toBe(false);
      }

      const walkStartX = gB.x;
      await page.keyboard.down('KeyA');
      await page.waitForTimeout(300);
      await page.keyboard.up('KeyA');
      const walkEnd = (await getPlayer())!;
      expect(Math.abs(walkEnd.x - walkStartX), 'M016+ Ground walking with KeyA must move hero').toBeGreaterThan(2);

      const jumpStartY = walkEnd.y;
      await page.keyboard.down('Space');
      await page.waitForTimeout(140);
      const jumpMid = (await getPlayer())!;
      await page.keyboard.up('Space');
      expect(
        jumpMid.y < jumpStartY - 1 || jumpMid.vy < 0 || !jumpMid.grounded,
        'M016+ Pressing Space on ground must jump upward'
      ).toBe(true);
    }

    fs.mkdirSync('test-results', { recursive: true });
    await page.screenshot({ path: 'test-results/02-gameplay-active.png' });
    expect(errors, 'Errors during movement & physics verification').toEqual([]);
  });

  test('04. Hat boomerang, 6 possessable enemy kits, combat scaling & AI Stage 0 canon (M021+ / M027+ / M033+)', async ({ page }) => {
    if (QA_LEVEL < 21) return;

    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await enterGameplay(page);
    const canvasInfo = await inspectPrimaryCanvas(page);
    expect(canvasInfo).not.toBeNull();

    const targetX = canvasInfo!.x + canvasInfo!.width * 0.75;
    const targetY = canvasInfo!.y + canvasInfo!.height * 0.4;
    const preHatSnap = await callQa<{ hat?: { state: string; x: number; y: number } }>(page, 'getSnapshot');
    expect(preHatSnap?.hat, 'M021+ QA snapshot must include hat state').toBeDefined();

    await page.mouse.move(targetX, targetY);
    await page.mouse.click(targetX, targetY, { button: 'right' });

    // Poll closely for 240ms to verify the hat genuinely launches (prevents a fake no-op 'Ready' stub)
    let hatLaunched = false;
    let midHatPos = { x: preHatSnap!.hat!.x, y: preHatSnap!.hat!.y };
    for (let i = 0; i < 6; i++) {
      await page.waitForTimeout(45);
      const s = await callQa<{ hat?: { state: string; x: number; y: number } }>(page, 'getSnapshot');
      if (s?.hat) {
        expect(Number.isFinite(s.hat.x) && Number.isFinite(s.hat.y), 'Hat position must remain finite in flight').toBe(true);
        midHatPos = { x: s.hat.x, y: s.hat.y };
        if (s.hat.state !== 'Ready' || Math.hypot(s.hat.x - preHatSnap!.hat!.x, s.hat.y - preHatSnap!.hat!.y) > 4) {
          hatLaunched = true;
          break;
        }
      }
    }
    expect(hatLaunched, `M021+ Right-clicking canvas must launch hat boomerang (pos=${JSON.stringify(midHatPos)})`).toBe(true);

    let returnedReady = false;
    for (let i = 0; i < 18; i++) {
      const s = await callQa<{ hat?: { state: string } }>(page, 'getSnapshot');
      if (s?.hat?.state === 'Ready') {
        returnedReady = true;
        break;
      }
      await page.waitForTimeout(150);
    }
    expect(returnedReady, 'M021+ Hat boomerang must always return cleanly to Ready state').toBe(true);

    if (QA_LEVEL >= 27) {
      const combatReport = await callQa<{
        possessableArchetypes: string[];
        distinctAbilitiesCount: number;
        possessionReleaseSafe: boolean;
        initialAiAwarenessStage?: number;
        playerScalingOutpacesAi?: boolean;
      }>(page, 'verifyCombatAndPossession');

      expect(combatReport, 'M027+ window.__DW_QA__.verifyCombatAndPossession() must be implemented').not.toBeNull();
      expect(Array.isArray(combatReport!.possessableArchetypes), 'possessableArchetypes must be an array of archetype names').toBe(true);
      expect(combatReport!.possessableArchetypes.length, 'All 6 possessable round enemy archetypes must exist').toBeGreaterThanOrEqual(6);
      expect(combatReport!.distinctAbilitiesCount, 'All 6 possessed enemies must have distinct playable abilities').toBeGreaterThanOrEqual(6);
      expect(combatReport!.possessionReleaseSafe, 'Releasing possession must never soft-lock player or camera').toBe(true);

      if (QA_LEVEL >= 33) {
        expect(
          combatReport!.initialAiAwarenessStage,
          'CANON GUARDRAIL: Civic AI MUST start at aiAwarenessStage 0 (Unaware) at start of Story Mode'
        ).toBe(0);
        expect(combatReport!.playerScalingOutpacesAi, 'Player Ancient Arts DPS scaling must outpace AI HP scaling').toBe(true);
      }
    }

    expect(errors, 'Errors during hat/combat/possession test').toEqual([]);
  });

  test('05. Seed #295150 determinism, 9-region connectivity, Prefab Safe-Zones, Sandbox & Water Sim (M041–M059+)', async ({ page }) => {
    if (QA_LEVEL < 41) return;

    await enterGameplay(page);

    type WorldVerify = {
      checksum: string;
      connectedRegions?: number;
      allRegionsReachable?: boolean;
      safeZonesChecked?: number;
      buriedOrClippedCount?: number;
      protectedTileMineBlocked?: boolean;
      normalTileMineAndPlaceOk?: boolean;
      waterFlowChangedLevels?: boolean;
      recipeCount?: number;
    };

    const a = await callQa<WorldVerify>(page, 'verifyWorldSeed', [295150]);
    const b = await callQa<WorldVerify>(page, 'verifyWorldSeed', [295150]);
    const alt = await callQa<WorldVerify>(page, 'verifyWorldSeed', [999999]);

    expect(a, 'M041+ window.__DW_QA__.verifyWorldSeed(295150) must return a report').not.toBeNull();
    expect(b, 'M041+ Second verifyWorldSeed(295150) call must return a report').not.toBeNull();
    expect(alt, 'M041+ verifyWorldSeed(999999) must return a report').not.toBeNull();
    expect(a!.checksum, 'Seed #295150 must return a checksum').toBeTruthy();
    expect(a!.checksum, 'Seed #295150 must be 100% deterministic').toBe(b!.checksum);
    expect(alt!.checksum, 'Different seeds must produce distinct worlds').not.toBe(a!.checksum);

    if (QA_LEVEL >= 45) {
      expect(a!.connectedRegions, 'All 9 canonical regions must exist').toBeGreaterThanOrEqual(9);
      expect(a!.allRegionsReachable, 'All 9 regions must be reachable on seed #295150').toBe(true);
      expect(alt!.allRegionsReachable, 'All 9 regions must be reachable on random seeds').toBe(true);
    }
    if (QA_LEVEL >= 50) {
      expect(a!.safeZonesChecked, 'Prefab Safe-Zones must be checked across all 9 regions').toBeGreaterThanOrEqual(9);
      expect(a!.buriedOrClippedCount, 'Zero buried NPCs or clipped sanctuary doors on seed #295150').toBe(0);
      expect(alt!.buriedOrClippedCount, 'Zero buried NPCs or clipped sanctuary doors on random seeds').toBe(0);
    }
    if (QA_LEVEL >= 52) {
      expect(a!.protectedTileMineBlocked, 'Mining isAncientProtected: true tiles must be strictly blocked').toBe(true);
    }
    if (QA_LEVEL >= 53) {
      expect(a!.normalTileMineAndPlaceOk, 'Mining normal terrain and snap-placing blocks must succeed').toBe(true);
    }
    if (QA_LEVEL >= 54) {
      expect(a!.waterFlowChangedLevels, 'M054+ 2D water simulation must visibly flow/equalize when sluice opens').toBe(true);
    }
    if (QA_LEVEL >= 59) {
      expect(a!.recipeCount, 'M059+ Crafting system must expose >= 50 valid recipes').toBeGreaterThanOrEqual(50);
    }
  });

  test('06. Dialogues, portraits, branching choices, 3-page lost books & spoiler-free Memory Shards (M064–M068+)', async ({ page }) => {
    if (QA_LEVEL < 64) return;

    await enterGameplay(page);

    const loreReport = await callQa<{
      dialogueEngineOpensAndCloses: boolean;
      dialogueHasPortraitAndChoices: boolean;
      emptyOrPlaceholderDialogueCount: number;
      npcCount: number;
      minLinesPerDialogueTree: number;
      minStatesPerMajorNpc?: number;
      booksCount?: number;
      minPagesPerLostBook?: number;
      allBooksMarkedFictional?: boolean;
      memoryShardsCount?: number;
      allShardsSpoilerGuarded?: boolean;
      anyShardSpoilsOrigin?: boolean;
    }>(page, 'verifyDialoguesAndLore');

    expect(loreReport, 'M064+ window.__DW_QA__.verifyDialoguesAndLore() must be implemented').not.toBeNull();
    expect(loreReport!.dialogueEngineOpensAndCloses, 'Dialogue UI must open, advance, and close without soft-locking controls').toBe(true);
    expect(loreReport!.dialogueHasPortraitAndChoices, 'Dialogue engine must support expressive portraits and player choices').toBe(true);
    expect(loreReport!.emptyOrPlaceholderDialogueCount, 'Zero empty, undefined, or placeholder dialogue entries allowed').toBe(0);
    expect(loreReport!.npcCount, 'At least one NPC dialogue definition must be active').toBeGreaterThanOrEqual(1);
    expect(loreReport!.minLinesPerDialogueTree, 'NPC conversations must be substantive (never 1-line stubs)').toBeGreaterThanOrEqual(3);

    if (QA_LEVEL >= 67) {
      expect(loreReport!.booksCount, 'M067+ Lost-Book Journal must contain readable books').toBeGreaterThanOrEqual(1);
      expect(loreReport!.minPagesPerLostBook, 'Doc 06: Each lost book must contain >= 3 readable pages').toBeGreaterThanOrEqual(3);
      expect(loreReport!.allBooksMarkedFictional, 'CANON RULE: In-world books must be clearly fictional (zero fake real scripture)').toBe(true);
    }

    if (QA_LEVEL >= 68) {
      expect(loreReport!.memoryShardsCount, 'M068+ Memory Shard viewer must load shards').toBeGreaterThanOrEqual(1);
      expect(loreReport!.allShardsSpoilerGuarded, 'All Memory Shards must enforce spoilerGuardPassed: true').toBe(true);
      expect(loreReport!.anyShardSpoilsOrigin, 'CANON RULE: Zero Memory Shards may reveal or imply 7 magicians created player').toBe(false);
    }

    if (QA_LEVEL >= 102) {
      expect(
        loreReport!.minStatesPerMajorNpc,
        'Doc 06 Campaign Spec (M102+): Major Knowledge Holders must have >= 4 state-reactive dialogue trees'
      ).toBeGreaterThanOrEqual(4);
    }
  });

  test('07. Quest graph feasibility, DAG anti-soft-lock proof, zero-grind rule & world restorations (M065+ / M072+ / M135+)', async ({ page }) => {
    if (QA_LEVEL < 65) return;

    await enterGameplay(page);

    const questReport = await callQa<{
      totalQuests: number;
      brokenReferenceCount: number;
      circularDependencyCount: number;
      grindQuestViolations: number;
      allQuestsCompletable: boolean;
      restorationPersists?: boolean;
      falseFragmentExcludedFromSeven?: boolean;
    }>(page, 'verifyQuestsFeasibility');

    expect(questReport, 'M065+ window.__DW_QA__.verifyQuestsFeasibility() must be implemented').not.toBeNull();
    expect(questReport!.totalQuests, 'Quest registry must contain quests').toBeGreaterThanOrEqual(1);
    expect(questReport!.brokenReferenceCount, 'Zero broken NPC, region, or prerequisite references allowed in quests').toBe(0);
    expect(questReport!.circularDependencyCount, 'Zero circular quest prerequisites allowed (DAG feasibility proof)').toBe(0);
    expect(questReport!.grindQuestViolations, 'CANON ZERO-GRIND RULE: No quest may require >= 15 repetitive kills or filler items').toBe(0);
    expect(questReport!.allQuestsCompletable, 'Every quest must cleanly transition Available -> Active -> Completed').toBe(true);

    if (QA_LEVEL >= 72) {
      expect(questReport!.restorationPersists, 'M072+ Completed world restorations must visibly swap tiles and persist').toBe(true);
    }
    if (QA_LEVEL >= 135) {
      expect(
        questReport!.falseFragmentExcludedFromSeven,
        'CANON GUARDRAIL (M135+): Act V false/replica fragment must NEVER count toward the 7 main fragments'
      ).toBe(true);
    }
  });

  test('08. Architectural puzzle completability, anti-bypass & permanent exit shortcuts (M071+)', async ({ page }) => {
    if (QA_LEVEL < 71) return;

    await enterGameplay(page);

    const puzzleReport = await callQa<{
      totalTested: number;
      allValidSolutionsPass: boolean;
      allInvalidAttemptsRejected: boolean;
      allExitShortcutsOpen: boolean;
    }>(page, 'verifyPuzzles');

    expect(puzzleReport, 'M071+ window.__DW_QA__.verifyPuzzles() must be implemented').not.toBeNull();
    expect(puzzleReport!.totalTested, 'At least 1 architectural puzzle must be verified').toBeGreaterThanOrEqual(1);
    expect(puzzleReport!.allValidSolutionsPass, 'Every architectural puzzle must be 100% completable via its real solution').toBe(true);
    expect(puzzleReport!.allInvalidAttemptsRejected, 'Invalid/brute-force attempts must be rejected (no generic hack bypass)').toBe(true);
    expect(puzzleReport!.allExitShortcutsOpen, 'Solving a puzzle must open a permanent non-puzzle exit shortcut').toBe(true);

    if (QA_LEVEL >= 148) {
      expect(puzzleReport!.totalTested, 'By M148+, all 7 canonical architectural puzzle grammars must pass verification').toBeGreaterThanOrEqual(7);
    }
  });

  test('09. Real IndexedDB Save/Load lossless round-trip & atomic backup recovery (M076+)', async ({ page }) => {
    if (QA_LEVEL < 76) return;

    await enterGameplay(page);

    const hasIdb = await page.evaluate(() => typeof window.indexedDB !== 'undefined');
    expect(hasIdb, 'Browser IndexedDB must be available').toBe(true);

    const saveReport = await callQa<{
      roundTripLossless: boolean;
      schemaVersionValid: boolean;
      collectedFragmentDoesNotRespawn: boolean;
      corruptPrimaryRecoveredFromBackup: boolean;
    }>(page, 'verifySaveLoadRoundTrip');

    expect(saveReport, 'M076+ window.__DW_QA__.verifySaveLoadRoundTrip() must be implemented').not.toBeNull();
    expect(saveReport!.schemaVersionValid, 'SaveManager must store a valid schemaVersion').toBe(true);
    expect(saveReport!.roundTripLossless, 'Saving & reloading from IndexedDB must preserve worldSeed, chunks, quests & flags losslessly').toBe(true);
    expect(saveReport!.collectedFragmentDoesNotRespawn, 'Reloading a save must never respawn an already-collected main fragment').toBe(true);
    expect(saveReport!.corruptPrimaryRecoveredFromBackup, 'Interrupted/corrupt save must safely recover from backup slot').toBe(true);
  });

  test('10. Web Audio mixing, 9 biome scales & muted-playable RhythmClock (M094–M098+)', async ({ page }) => {
    if (QA_LEVEL < 94) return;

    await enterGameplay(page);

    const audioReport = await callQa<{
      hasMasterCompressor: boolean;
      hasLowPassFilter: boolean;
      biomeScalesCount: number;
      rhythmClockAdvancesWhileMuted?: boolean;
      visualRhythmAssistAvailable?: boolean;
      sfxCatalogCount?: number;
    }>(page, 'verifyAudioAndRhythm');

    expect(audioReport, 'M094+ window.__DW_QA__.verifyAudioAndRhythm() must be implemented').not.toBeNull();
    expect(audioReport!.hasMasterCompressor, 'Doc 06: WebAudioSynth must route through a DynamicsCompressorNode').toBe(true);
    expect(audioReport!.hasLowPassFilter, 'Doc 06: WebAudioSynth must route through a LowPass BiquadFilterNode').toBe(true);
    expect(audioReport!.biomeScalesCount, 'All 9 canonical biome musical scales & BPMs must be configured').toBeGreaterThanOrEqual(9);

    if (QA_LEVEL >= 96) {
      expect(audioReport!.rhythmClockAdvancesWhileMuted, 'M096+ RhythmClock must tick smoothly even when muted').toBe(true);
      expect(audioReport!.visualRhythmAssistAvailable, 'M096+ Visual Rhythm-Assist cues must make music puzzles 100% playable muted').toBe(true);
    }
    if (QA_LEVEL >= 98) {
      expect(audioReport!.sfxCatalogCount, 'M098+ Procedural SFX library must implement core sounds (>= 7)').toBeGreaterThanOrEqual(7);
    }
  });

  test('11. Act IX single cutscene lock, 5-Ending Calculator, 10 obstacle courses & Map Studio share codes (M158–M176+)', async ({ page }) => {
    if (QA_LEVEL < 158) return;

    await enterGameplay(page);

    if (QA_LEVEL >= 158) {
      const cutsceneReport = await callQa<{
        totalVisualCutscenes: number;
        triggersOnlyOnActIXExhaustion: boolean;
        pastVisitChangesHistory: boolean;
      }>(page, 'verifyCutsceneAndTimelineCanon');

      expect(cutsceneReport, 'M158+ window.__DW_QA__.verifyCutsceneAndTimelineCanon() must be implemented').not.toBeNull();
      expect(cutsceneReport!.totalVisualCutscenes, 'CANON RULE: Game must have EXACTLY ONE full visual cutscene').toBe(1);
      expect(cutsceneReport!.triggersOnlyOnActIXExhaustion, 'Cutscene must trigger only on Act IX final multi-boss exhaustion').toBe(true);
      expect(cutsceneReport!.pastVisitChangesHistory, 'CANON RULE: Act VIII past visit must NEVER change history').toBe(false);
    }

    if (QA_LEVEL >= 160) {
      const endingReport = await callQa<{
        trueEndingOk: boolean;
        neutralEndingOk: boolean;
        badEndingOk: boolean;
        betrayalEndingOk: boolean;
        secretEndingOk: boolean;
        allEndingsSurrenderPowers: boolean;
      }>(page, 'verifyEndings');

      expect(endingReport, 'M160+ window.__DW_QA__.verifyEndings() must be implemented').not.toBeNull();
      expect(endingReport!.trueEndingOk, 'True Ending (The Eternal Balance) threshold check').toBe(true);
      expect(endingReport!.neutralEndingOk, 'Neutral Ending (The Guardian Choice) threshold check').toBe(true);
      expect(endingReport!.badEndingOk, 'Bad Ending (Cycle Repeats) threshold check').toBe(true);
      expect(endingReport!.betrayalEndingOk, 'Betrayal Ending (Fractured Accord) threshold check').toBe(true);
      expect(endingReport!.secretEndingOk, 'Optional Secret Ending (The Quiet Horizon) threshold check').toBe(true);
      expect(endingReport!.allEndingsSurrenderPowers, 'CANON RULE: All endings must enforce voluntary surrender of magical powers').toBe(true);
    }

    if (QA_LEVEL >= 171) {
      const mapReport = await callQa<{
        officialCoursesCount: number;
        allOfficialCoursesValid: boolean;
        shareCodeRoundTripIdentical?: boolean;
        malformedShareCodeRejected?: boolean;
      }>(page, 'verifyGauntletAndMapStudio');

      expect(mapReport, 'M171+ window.__DW_QA__.verifyGauntletAndMapStudio() must be implemented').not.toBeNull();
      expect(mapReport!.officialCoursesCount, 'M171+ Must include all 10 official obstacle courses').toBeGreaterThanOrEqual(10);
      expect(mapReport!.allOfficialCoursesValid, 'Every official course must have valid spawn, checkpoints, and finish').toBe(true);

      if (QA_LEVEL >= 176) {
        expect(mapReport!.shareCodeRoundTripIdentical, 'M176+ Map Studio JSON share-code export/import must round-trip identically').toBe(true);
        expect(mapReport!.malformedShareCodeRejected, 'M176+ Malformed map share codes must be cleanly rejected').toBe(true);
      }
    }
  });

  test('12. Silly glitch torture (opposing keys, pause mash, resizes, NaN/OOB, broken UI text) & Strict Static Canon Audit', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await enterGameplay(page);

    if (QA_LEVEL >= 10) {
      const box = await inspectPrimaryCanvas(page);
      if (box) {
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      }

      // Simultaneous conflicting opposing keys (classic normalize(0,0) -> NaN bug!)
      await page.keyboard.down('KeyA');
      await page.keyboard.down('KeyD');
      await page.keyboard.down('KeyW');
      await page.keyboard.down('KeyS');
      await page.keyboard.down('ShiftLeft');
      await page.waitForTimeout(300);
      await page.keyboard.up('ShiftLeft');
      await page.keyboard.up('KeyS');
      await page.keyboard.up('KeyW');
      await page.keyboard.up('KeyD');
      await page.keyboard.up('KeyA');

      // Rapid double-Escape pause/resume toggle
      await page.keyboard.press('Escape');
      await page.waitForTimeout(120);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(120);
    }

    // Multi-viewport responsive resize torture (mobile -> ultrawide -> desktop)
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(220);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.waitForTimeout(220);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForTimeout(220);

    await expect(page.locator('#root')).not.toBeEmpty();

    // Check visible DOM text for classic broken JS interpolation bugs
    const bodyText = await page.evaluate(() => document.body.innerText || '');
    expect(bodyText, 'Visible UI must never render "[object Object]"').not.toMatch(/\[object Object\]/);
    expect(bodyText, 'Visible UI must never render raw "undefined"').not.toMatch(/\bundefined\b/);
    expect(bodyText, 'Visible UI must never render raw "NaN"').not.toMatch(/\bNaN\b/);

    if (QA_LEVEL >= 10) {
      const snap = await callQa<{
        player?: { x: number; y: number; vx: number; vy: number; stamina: number; maxStamina: number };
        worldBounds?: { minX: number; maxX: number; minY: number; maxY: number };
      }>(page, 'getSnapshot');

      if (snap?.player) {
        const p = snap.player;
        expect(Number.isFinite(p.x), 'Player x became NaN/Infinity').toBe(true);
        expect(Number.isFinite(p.y), 'Player y became NaN/Infinity').toBe(true);
        expect(Number.isFinite(p.vx), 'Player vx became NaN/Infinity').toBe(true);
        expect(Number.isFinite(p.vy), 'Player vy became NaN/Infinity').toBe(true);
        if (QA_LEVEL >= 13) {
          expect(Number.isFinite(p.stamina), 'Stamina became NaN/Infinity').toBe(true);
          expect(p.stamina, 'Stamina dropped below 0').toBeGreaterThanOrEqual(-0.01);
          expect(p.stamina, 'Stamina overflowed maxStamina').toBeLessThanOrEqual(p.maxStamina + 0.01);
        }
        if (snap.worldBounds) {
          expect(p.x, 'Player clipped left of worldBounds').toBeGreaterThanOrEqual(snap.worldBounds.minX - 64);
          expect(p.x, 'Player clipped right of worldBounds').toBeLessThanOrEqual(snap.worldBounds.maxX + 64);
          expect(p.y, 'Player clipped above ceiling').toBeGreaterThanOrEqual(snap.worldBounds.minY - 64);
          expect(p.y, 'Player fell through floor into void').toBeLessThanOrEqual(snap.worldBounds.maxY + 64);
        }
      }
    }

    expect(errors, 'Runtime errors during glitch torture test').toEqual([]);

    // Always-On Static Anti-Shortcut & Canon Audit across src/
    const srcFiles = collectSourceFiles('src', /\.(ts|tsx)$/i);
    const stubViolations: string[] = [];
    const externalAssetViolations: string[] = [];

    for (const file of srcFiles) {
      const text = fs.readFileSync(file, 'utf8');
      if (/\/\/\s*(TODO|FIXME|XXX)\b/i.test(text)) {
        stubViolations.push(`${file}: contains unfinished TODO/FIXME comment`);
      }
      if (/throw\s+new\s+Error\(\s*['"`]not\s+implemented/i.test(text)) {
        stubViolations.push(`${file}: contains "Not implemented" stub`);
      }
      if (/<img[^>]+src\s*=\s*['"`]https?:\/\//i.test(text) || /new\s+Audio\(\s*['"`]https?:\/\//i.test(text)) {
        externalAssetViolations.push(`${file}: uses external HTTP media URL (100% procedural assets required)`);
      }
    }

    expect(stubViolations, 'Zero placeholder TODO/stub policy violated').toEqual([]);
    expect(externalAssetViolations, '100% procedural asset policy violated').toEqual([]);

    const dataFiles = collectSourceFiles('src/data', /\.(json|ts|tsx)$/i);
    const canonViolations: string[] = [];

    for (const file of dataFiles) {
      const raw = fs.readFileSync(file, 'utf8');
      const text = stripComments(raw, file);

      if (/seven\s+ai\s+machine\s+lords|7\s+ai\s+machine\s+lords/i.test(text)) {
        canonViolations.push(`${file}: contains superseded "seven AI Machine Lords" canon violation`);
      }
      if (/shard/i.test(path.basename(file))) {
        if (/magicians\s+created\s+(the\s+)?(player|you|drifting\s+warrior)/i.test(text)) {
          canonViolations.push(`${file}: Memory Shard violates spoiler guard by revealing player creation before Act IX cutscene`);
        }
      }
      if (/rig\s*veda\s+\d+\.\d+|atharva\s*veda\s+\d+\.\d+|authentic\s+sanskrit\s+verse/i.test(text)) {
        canonViolations.push(`${file}: potential fabricated real Vedic scripture reference`);
      }
    }

    expect(canonViolations, 'Canon guardrail violations found in src/data/').toEqual([]);
  });

  test('13. Platform hardening: Auto-Pause, Fullscreen, OPFS+IndexedDB, Mobile Lock & Offline PWA (M200–M206)', async ({ page }) => {
    if (QA_LEVEL < 200) return;

    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await enterGameplay(page);

    const platformReport = await callQa<{
      autoPauseOnTabSwitchWired?: boolean;
      fullscreenControllerReady?: boolean;
      opfsPrimaryWithIndexedDbFallback?: boolean;
      jsonSaveExportImportReady?: boolean;
      desktopFolderSyncSupportedCheck?: boolean;
      mobileTouchLockApplied?: boolean;
      landscapeGuardReady?: boolean;
      iosAudioUnlockWired?: boolean;
      pwaManifestReady?: boolean;
      serviceWorkerReady?: boolean;
    }>(page, 'verifyPlatformFeatures');

    expect(platformReport, 'M200+ window.__DW_QA__.verifyPlatformFeatures() must be implemented').not.toBeNull();
    expect(platformReport!.autoPauseOnTabSwitchWired, 'M200+ Auto-pause on visibilitychange/blur must be wired').toBe(true);

    if (QA_LEVEL >= 201) {
      expect(platformReport!.fullscreenControllerReady, 'M201+ Fullscreen controller with rejection-safe guards must be ready').toBe(true);
    }

    if (QA_LEVEL >= 202) {
      expect(platformReport!.opfsPrimaryWithIndexedDbFallback, 'M202+ OPFS primary storage with IndexedDB fallback must be configured').toBe(true);
      expect(platformReport!.jsonSaveExportImportReady, 'M202+ Validated JSON save export/import must be ready').toBe(true);
      expect(platformReport!.desktopFolderSyncSupportedCheck, 'M202+ Desktop Folder Sync capability guard must be implemented').toBe(true);
    }

    if (QA_LEVEL >= 203) {
      expect(platformReport!.mobileTouchLockApplied, 'M203+ Mobile touch-action: none lock must be applied').toBe(true);
      expect(platformReport!.landscapeGuardReady, 'M203+ Portrait-mobile Rotate-to-Landscape guard must be ready').toBe(true);
      expect(platformReport!.iosAudioUnlockWired, 'M203+ iOS Safari touchend/pointerup Web Audio unlock must be wired').toBe(true);

      const touchActionOk = await page.evaluate(() => {
        const candidates = [document.querySelector('canvas'), document.getElementById('root'), document.body].filter(Boolean) as Element[];
        return candidates.some((el) => window.getComputedStyle(el).touchAction === 'none');
      });
      expect(touchActionOk, 'M203+ Canvas or root shell CSS must enforce touch-action: none').toBe(true);
    }

    if (QA_LEVEL >= 204) {
      expect(platformReport!.pwaManifestReady, 'M204+ PWA manifest must be configured').toBe(true);
      expect(fs.existsSync('public/manifest.webmanifest'), 'M204+ public/manifest.webmanifest must exist').toBe(true);
      const manifestRaw = fs.readFileSync('public/manifest.webmanifest', 'utf8');
      const manifest = JSON.parse(manifestRaw) as {
        name?: string;
        display?: string;
        orientation?: string;
        icons?: Array<{ src: string; sizes?: string }>;
      };
      expect(manifest.display, 'PWA manifest display must be standalone or fullscreen').toMatch(/standalone|fullscreen/i);
      expect(manifest.orientation || '', 'PWA manifest orientation must prefer landscape').toMatch(/landscape/i);
      expect(Array.isArray(manifest.icons) && manifest.icons.length >= 2, 'PWA manifest must declare 192x192 & 512x512 icons').toBe(true);
      for (const icon of manifest.icons || []) {
        expect(/^https?:\/\//i.test(icon.src), `PWA icon ${icon.src} must be local (no external HTTP URLs)`).toBe(false);
        const relIcon = path.join('public', icon.src.split(/[?#]/)[0].replace(/^\/+/, ''));
        expect(fs.existsSync(relIcon), `Declared PWA icon must exist locally at ${relIcon}`).toBe(true);
      }

      const indexHtml = fs.readFileSync('index.html', 'utf8');
      expect(indexHtml, 'index.html must link manifest.webmanifest').toMatch(/manifest\.webmanifest/i);
      expect(indexHtml, 'index.html must include Open Graph meta tags').toMatch(/og:title/i);
      expect(indexHtml, 'index.html must not embed external HTTP script/stylesheet/image URLs').not.toMatch(/(src|href)\s*=\s*['"`]https?:\/\//i);
      expect(indexHtml, 'index.html og:image must reference local /og-card.png (no external HTTP URL)').not.toMatch(/property\s*=\s*['"`]og:image['"`][^>]*content\s*=\s*['"`]https?:\/\//i);
    }

    if (QA_LEVEL >= 205) {
      expect(platformReport!.serviceWorkerReady, 'M205+ Offline Service Worker registration must be configured').toBe(true);
      expect(fs.existsSync('public/sw.js'), 'M205+ public/sw.js must exist').toBe(true);
      const swText = fs.readFileSync('public/sw.js', 'utf8');
      expect(swText, 'Service Worker must handle fetch events for offline play').toMatch(/addEventListener\s*\(\s*['"`]fetch['"`]/);
      expect(swText, 'Service Worker must guard/bypass WebSocket or non-GET requests').toMatch(/ws:|wss:|method\s*!==\s*['"`]GET['"`]/i);
    }

    expect(errors, 'Zero runtime or console errors during platform hardening & PWA audit').toEqual([]);
  });
});
