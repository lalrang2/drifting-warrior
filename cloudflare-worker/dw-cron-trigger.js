/**
 * Drifting Warrior — Sole Hourly Cloudflare Worker Cron Trigger
 * Fires GitHub Actions `workflow_dispatch` every hour at :17 UTC (:47 IST),
 * completely replacing GitHub's unreliable free-tier native cron scheduler.
 *
 * Required Worker Secret (Settings -> Variables and Secrets, or `npx wrangler secret put GH_PAT`):
 *   GH_PAT = Fine-grained GitHub PAT scoped ONLY to `lalrang2/drifting-warrior`
 *            with Repository permissions -> Actions: Read and write.
 */
export default {
  async fetch() {
    return new Response(
      JSON.stringify({
        service: "dw-cron-trigger",
        status: "ok",
        schedule: "17 * * * * (hourly at :17 UTC / :47 IST)",
      }),
      { headers: { "Content-Type": "application/json; charset=utf-8" } }
    );
  },

  async scheduled(event, env, ctx) {
    const repo = env.GH_REPO || "lalrang2/drifting-warrior";
    const workflow = env.GH_WORKFLOW || "auto-build.yml";
    const ref = env.GH_REF || "main";

    if (!env.GH_PAT) {
      console.error("Missing GH_PAT secret in Cloudflare Worker settings.");
      return;
    }

    const url = `https://api.github.com/repos/${repo}/actions/workflows/${workflow}/dispatches`;
    const payload = JSON.stringify({
      ref,
      inputs: {
        primary_model: "gemini-4-hydrogen",
        milestones_per_run: "2",
        strict_model: "true",
      },
    });

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${env.GH_PAT}`,
            Accept: "application/vnd.github+json",
            "User-Agent": "drifting-warrior-cron-worker",
            "X-GitHub-Api-Version": "2022-11-28",
            "Content-Type": "application/json",
          },
          body: payload,
          signal: AbortSignal.timeout(15_000),
        });

        if (res.status === 204) {
          console.log(`Dispatched ${repo}/${workflow} (${ref}) cleanly at ${new Date().toISOString()}`);
          return;
        }

        const body = await res.text();
        console.error(`GitHub dispatch attempt ${attempt} failed (${res.status}): ${body.slice(0, 400)}`);
        if (res.status < 500 || attempt === 2) return;
      } catch (err) {
        console.error(`GitHub dispatch attempt ${attempt} network error: ${err?.message || err}`);
        if (attempt === 2) return;
      }
      await new Promise((r) => setTimeout(r, 3_000));
    }
  },
};
