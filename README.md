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

## Performance approach

The first implementation is retained as **Baseline** in the Engine Room. It uses full enemy scans for tower acquisition and does not reuse projectile/effect objects or hide full-health bars. The subsequent modes turn on one optimization group at a time:

1. **Spatial grid:** places active enemies into 32-pixel cells and limits target and splash queries to nearby cells. The grid is rebuilt once per simulation step and shared by tower and splash queries.
2. **Projectile and effect pools:** reuses projectile and short-lived impact objects instead of repeatedly allocating them.
3. **Batched stress rendering:** represents the 5,000 stress enemies with lightweight particles in a single `ParticleContainer`, skips health bars for undamaged enemies, and prunes offscreen enemies/projectiles. The 100 towers and 1,000 projectiles remain individual game sprites.

PixiJS uses the WebGL renderer. Entity texture types are grouped by render layer; the map and route are cached as static textures. Device pixel ratio is capped at 1.5 to limit fill and texture cost on dense screens. Rendering optimizations are measured because viewport checks themselves have CPU cost.

## Benchmark method

The Engine Room preset creates 5,000 enemies, 100 towers, and 1,000 projectiles in one deterministic fixture. The enemies move and can be targeted; towers acquire targets and fire; projectiles travel, collide, and are replenished. The fixture runs at 1× simulation speed. Its UI reports live counts, average FPS, the share of frames at 45 FPS or better, the share over 33 ms, and the exact warm-up/measurement phase.

Each run warms up for 5 seconds and measures for 10 seconds using wall-clock deadlines, so an overloaded animation loop cannot stretch the experiment. Frame durations use the renderer's uncapped elapsed time. `npm run measure` repeats each of the four configurations three times and writes raw rows to `artifacts/performance-results.json`. It uses Playwright and an installed Chromium; set `CHROMIUM_PATH` to the browser executable if needed. Start the Vite server first, or set `BENCH_URL` to a deployed URL. The script records browser version, viewport, and run conditions in the JSON output. `NUMBERS.md` is the concise human-readable comparison.

The measured result is machine/browser specific. The frame target is met only when at least 95% of sampled frames are 22.22 ms or faster and fewer than 5% exceed 33 ms. The workload control scales all three entity counts together so the baseline breaking point can be shown and reproduced.

## Measurement limits

The included headless benchmark is useful for repeatable comparison, but it is not a substitute for the requested live demo on the deployed link. Browser frame pacing, GPU support, and software versus hardware WebGL affect results. Use the same device and browser for every before/after run, record those conditions, and do not present a result from one device as a universal guarantee. Browser heap reporting is not assumed to be available; memory claims require a supported browser metric or an external profiler.

## Design decision log

| Decision | Reason |
| --- | --- |
| One compact map and one fixed route | Keeps the eight-hour scope on complete play, readable combat, and measurable performance rather than level tooling. |
| PixiJS WebGL with local textures | Provides GPU sprite rendering while keeping runtime assets self-contained. A clear compatibility message appears if WebGL cannot initialize. |
| Fixed-step simulation with a bounded catch-up accumulator | Keeps game rules stable across refresh rates and prevents a slow frame from creating an unbounded update spiral. |
| Route-distance movement, not per-enemy pathfinding | The route is static; distance and segment interpolation are enough and avoid redundant path searches. |
| Spatial hash for nearby combat queries | Targeting and splash damage need local neighbors, not a scan of every enemy. The baseline remains available to measure the change. |
| One grid build per simulation step | Sharing the same buckets between tower targeting and splash damage avoids repeating a full-enemy indexing pass. |
| Compact projectile arrays in one reverse pass | Removing every retired projectile with `indexOf`/`splice` makes bursts quadratic; one compaction pass keeps storage bounded and predictable. |
| Reuse short-lived projectiles and effects | Stress and combat create frequent transient entities; reuse reduces allocation and garbage-collection pressure. |
| Batch stress enemies in a `ParticleContainer` | Thousands of detailed display objects are a major rendering cost. A single batched layer preserves moving, colored hostiles while cutting scene-graph and draw overhead; towers and projectiles still use the real sprites. |
| Hide full-health bars and offscreen sprites in the final render mode | These visuals convey no new information for undamaged enemies and should not consume draw work outside the viewport. The benchmark checks the CPU cost of the visibility test. |
| Campaign and benchmark share the simulation | Stress results include the real movement, targeting, collision, and projectile logic. Only the mass-hostile visual representation is simplified for the final rendering comparison. |
| Generate visual textures locally and use system font fallbacks | The game remains playable without external services, downloaded assets, or network font requests. |
| Deploy the static `dist/` build as a public Sites version | Serves the self-contained browser game at a durable public URL without adding a runtime backend. The GitHub repo remains the source of truth and CI runs build checks. |

## Deployment

The static hosting manifest is `.openai/hosting.json`; the published build serves the Vite `dist/` directory. GitHub Actions runs the typecheck and production build on pushes and pull requests. The public play URL above was verified in a browser.

## Demo recording checklist

- Record the deployed URL in a browser, show your face, and speak in English.
- Within the first 30 seconds, show the baseline counts and measured drop, then rerun the same workload with the spatial grid enabled.
- Show a before/after result for the projectile/effect pool and render-pruning steps.
- Show the final simultaneous workload, then demonstrate tower placement, upgrade/sale, pause/speed controls, and campaign play.
- Keep the recording between 2 and 5 minutes. Include the final URL and verified values in `NUMBERS.md` after the live run.
