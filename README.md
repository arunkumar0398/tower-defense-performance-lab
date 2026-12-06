# Outpost 17 — Tower Defense Performance Lab

A self-contained browser tower-defense game and repeatable performance benchmark. The campaign has 50 waves; the separate Engine Room can hold 5,000 moving enemies, 100 active towers, and 1,000 live projectiles at once.

**Play:** https://outpost-17-defense-lab.arun-ak-0098.chatgpt.site  
**Repository:** https://github.com/arunkumar0398/tower-defense-performance-lab

## Run locally

```bash
npm ci
npm run dev
```

Open the local address printed by Vite. Build the production bundle with `npm run build`. The output is written to `dist/`.

## Architecture

- **Vite + TypeScript** build a static, client-only application.
- **PixiJS 8 / WebGL** draws the battlefield. All sprites and map art are generated locally from canvas textures; there are no API calls, hosted assets, accounts, or runtime services.
- **HTML and CSS** provide the responsive command panel, campaign controls, status displays, and accessible buttons.
- One `requestAnimationFrame`-driven Pixi ticker feeds a fixed 60 Hz simulation step. Simulation speed advances the accumulator and never starts a loop per entity. Catch-up work is bounded after slow frames.
- Enemies advance by distance along a fixed polyline route. Seeded wave composition makes benchmark fixtures and campaign progression repeatable.
- Campaign and stress fixtures share the same movement, targeting, collision, and projectile logic. The stress fixture resets escaped enemies to the route entrance and refills retired projectiles so configured live counts remain stable. Its final benchmark step renders hostiles as colored markers in one PixiJS `ParticleContainer`; the campaign retains the detailed sprite and health-bar presentation.

## Game systems

| System | Role |
| --- | --- |
| Pulse Array | Fast, direct damage to one target |
| Siege Mortar | Slow projectile with area damage |
| Frost Beacon | Applies a temporary movement slow |
| Scout | Standard hostile |
| Runner | Low health, high speed |
| Brute | High health and heavier base damage |
| Warden | Armored mid-speed hostile |

The player starts with 420 supply credits and 20 outpost integrity. A wave is started manually after setup; clearing it grants a supply bonus. Enemies grant bounty on elimination. Tower upgrades stop at level 4. Selling returns a portion of the installation and upgrade value. Enemy health, speed, and mix scale over 50 waves.

## Balance and progression decisions

- **Opening economy:** Start with 420 credits and 20 integrity. The three tower costs (120, 180, and 150) let players choose different opening coverage. Waves start on player command, and clearing a wave awards credits so the player gets a build interval.
- **Tower progression:** Upgrades use each tower's base upgrade price, then add 120 credits for each successive level. Level 4 is the cap. Selling returns a partial value based on the tower's base cost and level; it recovers resources for repositioning without refunding the full installation.
- **Wave scaling:** Enemy health rises by 10.5% per wave and speed by 1.2% per wave; bounty increases by one credit for each five waves, while the enemy mix changes over the 50-wave campaign. This keeps the route and rules compact while increasing pressure over time.

## Performance approach

The first implementation is retained as **Baseline** in the Engine Room. It uses full enemy scans for tower acquisition and does not reuse projectile/effect objects or hide full-health bars. The subsequent modes turn on one optimization group at a time:

1. **Spatial grid:** places active enemies into 32-pixel cells and limits target and splash queries to nearby cells. The grid is rebuilt once per simulation step and shared by tower and splash queries.
2. **Projectile and effect pools:** reuses projectile and short-lived impact objects instead of repeatedly allocating them.
3. **Batched stress rendering:** represents the 5,000 stress enemies with lightweight particles in a single `ParticleContainer`, skips health bars for undamaged enemies, and culls offscreen projectile sprites. The 100 towers and 1,000 projectiles remain individual game sprites. The particle layer still submits all stress markers; particle-level offscreen culling is not implemented.

PixiJS uses the WebGL renderer. Entity texture types are grouped by render layer; the map and route are cached as static textures. Device pixel ratio is capped at 1.5 to limit fill and texture cost on dense screens. Rendering optimizations are measured because viewport checks themselves have CPU cost.

## Benchmark method

The Engine Room preset creates 5,000 enemies, 100 towers, and 1,000 projectiles in one deterministic fixture. The enemies move and can be targeted; towers acquire targets and fire; projectiles travel, collide, and are replenished. The fixture runs at 1× simulation speed. Its UI reports live counts, average FPS, the share of frames at 45 FPS or better, the share over 33 ms, and the exact warm-up/measurement phase.

Each run warms up for 5 seconds and samples for 15 seconds using wall-clock deadlines. At 45 FPS this yields at least 675 samples; runs with fewer than 600 samples are marked invalid. Frame intervals use the ticker's uncapped elapsed time; they include browser scheduling and are not CPU-only render times. The benchmark also records CPU time for simulation, movement, grid construction, targeting, projectile work, maintenance, and culling; simulation steps and dropped accumulator time; and per-sample visibility/focus state. Renderer timing is CPU-side submission time, not GPU completion time. `npm run measure` repeats each of the four existing lab configurations three times by default and writes raw frame rows plus browser/environment metadata to `artifacts/performance-results.json`. Use `BENCH_VARIANTS=base,cull,angles,scratch,all BENCH_STEPS=3` to compare each runtime hot-path change at the same full stress configuration. The default track uses headless Chromium with ANGLE SwiftShader for software-rendering comparisons. Set `BENCH_RENDER_MODE=hardware BENCH_HEADLESS=false` to request a visible Chromium run without SwiftShader flags; run it on a machine with hardware acceleration and a usable display. Set `CHROMIUM_PATH` to the browser executable when Playwright's bundled Chromium is unavailable, `BENCH_REPEATS` to change repeats, `BENCH_MULTIPLIER` to select a workload from 50% to 200%, or `BENCH_URL` to change the page. Start the Vite preview server first. `NUMBERS.md` separates software and hardware-browser results.

The measured result is machine/browser specific. The frame target is met only when at least 95% of sampled frames are 22.22 ms or faster and fewer than 5% exceed 33 ms at the full simultaneous workload. The workload control scales all three entity counts together so the baseline breaking point can be shown and reproduced. A good comparison uses a warm-up followed by at least 600 visible foreground samples and three repeats on the same setup. Do not silently remove slow samples; label background, hidden-tab, or constrained-environment runs separately. Raw samples preserve the nearest-rank p50, p95, and p99 calculations for audit.


The merged-main automated audit confirms that the Pixi full-load rows did not reach 600 samples and therefore cannot support a performance-pass or optimization-gain claim. CPU Canvas passed the numerical gates in three headless SwiftShader runs; this is a renderer comparison, not foreground desktop acceptance. The audit also covered upgrade and sale, game over, a full 50-wave campaign, synthetic 60/120 Hz cadence, and an offscreen fixture. Pixi still submits offscreen stress particles; the foreground hardware run remains pending.

## Measurement limits

The included headless benchmark is useful for repeatable software-rendering comparisons, but it is not a substitute for a visible, focused hardware-accelerated run on a known device. Browser frame pacing, GPU support, and software versus hardware WebGL affect results. Use the same device and browser for every before/after run, record those conditions, and do not present a result from one device as a universal guarantee. Browser heap reporting is not assumed to be available; memory claims require a supported browser metric or an external profiler. Instrumentation overhead must be compared against the same build without phase instrumentation before those phase timings are used to rank small costs.

## Design decision log

| Decision | Reason |
| --- | --- |
| One compact map and one fixed route | Keeps the eight-hour scope on complete play, readable combat, and measurable performance rather than level tooling. |
| PixiJS WebGL with local textures | Provides GPU sprite rendering while keeping runtime assets self-contained. A clear compatibility message appears if WebGL cannot initialize. |
| Fixed-step simulation with a bounded catch-up accumulator | Keeps game rules stable across refresh rates and prevents a slow frame from creating an unbounded update spiral. Time rejected by both the frame-delta clamp and the step cap is counted as discarded simulation time. |
| Route-distance movement, not per-enemy pathfinding | The route is static; distance and segment interpolation are enough and avoid redundant path searches. |
| Precompute fixed route-segment angles | Every enemy on the same segment shares a constant orientation; calculating it once avoids repeated `atan2` work on each movement step. |
| Reuse a private path-interpolation scratch result | `pointAt` is called for every moving enemy each step; its result is consumed immediately, so a module-local scratch object avoids two transient allocations per call without changing game state. |
| Spatial hash for nearby combat queries | Targeting and splash damage need local neighbors, not a scan of every enemy. The baseline remains available to measure the change. |
| One grid build per simulation step | Sharing the same buckets between tower targeting and splash damage avoids repeating a full-enemy indexing pass. |
| Compact projectile arrays in one reverse pass | Removing every retired projectile with `indexOf`/`splice` makes bursts quadratic; one compaction pass keeps storage bounded and predictable. |
| Reuse short-lived projectiles and effects | Stress and combat create frequent transient entities; reuse reduces allocation and garbage-collection pressure. |
| Restore pooled sprite renderability when culling is disabled | A sprite hidden by a previous culling pass must render again in the baseline comparison; reset this state on reuse without adding a full per-frame traversal. |
| Batch stress enemies in a `ParticleContainer` | Thousands of detailed display objects are a major rendering cost. A single batched layer preserves moving, colored hostiles while cutting scene-graph and draw overhead; towers and projectiles still use the real sprites. |
| Run culling once per render frame and skip unused enemy-sprite culling in particle mode | Culling inside each fixed simulation step repeats during catch-up. The batched stress fixture does not render per-enemy sprites, so visiting their sprite records is wasted CPU work. Particle markers themselves are not offscreen-culled yet. |
| Campaign and benchmark share the simulation | Stress results include the real movement, targeting, collision, and projectile logic. Only the mass-hostile visual representation is simplified for the final rendering comparison. |
| Generate visual textures locally and use system font fallbacks | The game remains playable without external services, downloaded assets, or network font requests. |
| Deploy the static `dist/` build as a public Sites version | Serves the self-contained browser game at a durable public URL without adding a runtime backend. The GitHub repo remains the source of truth and CI runs build checks. |

| Keep the CPU stress renderer separate from Pixi | Canvas 2D gives a CPU-rendering comparison without changing movement, targeting, damage, or the fixed simulation. Its simplified graphics are not presented as a Pixi optimization or a hardware-GPU result. |
| Treat offscreen particle culling as an open optimization | The controlled fixture confirms Pixi retains all stress particles. A visibility change should be benchmarked on a supported renderer before claiming it reduces frame cost. |

## Deployment

The static hosting manifest is `.openai/hosting.json`; the published build serves the Vite `dist/` directory. GitHub Actions runs the typecheck, production build, and Playwright browser smoke checks on pushes and pull requests. The public play URL above was verified in a browser.

## Demo recording checklist

- Record the deployed URL in a browser, show your face, and speak in English.
- Within the first 30 seconds, show the baseline counts and measured drop, then rerun the same workload with the spatial grid enabled.
- Show a before/after result for the projectile/effect pool and render-pruning steps.
- Show the final simultaneous workload, then demonstrate tower placement, upgrade/sale, pause/speed controls, and campaign play.
- Keep the recording between 2 and 5 minutes. Include the final URL and verified values in `NUMBERS.md` after the live run.

## CPU-friendly stress view

Open the built game with `?tdPerf=cpu`, start the Engine Room baseline, then advance to the last comparison. That last step replaces Pixi rendering with a 600 × 380 Canvas 2D bitmap: a cached map and bounded markers drawn from the live positions of enemies, towers, projectiles, and effects. Movement, targeting, damage, entity counts, and the fixed simulation tick are unchanged. Sprites and lighting are simplified in this view only. The normal campaign and the earlier Engine Room steps still use Pixi and require a working WebGL context (a software implementation is sufficient).

For a same-machine comparison of the two final views, start the production preview and run the following on a shell with Playwright Chromium (or set `CHROMIUM_PATH` to a compatible Chromium executable):

```sh
BENCH_RENDER_MODE=software BENCH_VARIANTS=all,cpu BENCH_STEPS=3 BENCH_REPEATS=3 npm run measure
node scripts/smoke-cpu.mjs
```

Expect the comparison script to return status 2 if any row is invalid, even when other rows pass. Inspect `artifacts/performance-results.json` and the separate per-run metrics in [NUMBERS.md](NUMBERS.md); browser-run validity is not the same as a threshold pass.

## Reproduce the merged-main automated verification

The automated report in [NUMBERS.md](NUMBERS.md#automated-checks-on-merged-main-dec-6-2026) names the source revision and records the exact workload, rendered path, frame validity and discarded simulation time. The [evidence archive](performance-evidence/Outpost_17_Automated_Verification.zip) contains raw JSON, browser checks, the 50-wave memory trace, and local probe scripts with reproduction notes. These scripts are audit tools, not part of the deployed app.

From the measured checkout, run `npm ci`, `npm run typecheck`, and `npm run build`. Start `npm run preview` in another terminal; install Playwright Chromium or set `CHROMIUM_PATH`. Then run `npm run smoke` and `npm run smoke:cpu`. For performance, use `BENCH_VARIANTS=base BENCH_STEPS=0,1,2,3 BENCH_REPEATS=3 npm run measure` and save its JSON before running the paired CPU/Pixi command above. Keep runs sequential. The baseline sweep also used deliberately smaller test fixtures; values below the stock UI's 50% preset are evidence from the local runner, not extra UI modes.

**Automated scope:** The cloud CPU results are not a physical foreground-browser acceptance run. The 60/120 Hz test compares simulation state under synthetic frame schedules, and the 50-wave trace uses the browser's real animation ticker at the built-in 3× game speed. The Pixi particle list retains offscreen markers; the Canvas renderer skips their pixel writes but still iterates over the entity list.

**Manual (Cactro):** Check foreground responsiveness, validate any available physical refresh rates, and record the on-camera English demo. No dedicated GPU is required by the brief; report the rendering/device setup actually used.
