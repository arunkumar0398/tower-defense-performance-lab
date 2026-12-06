# Performance measurements

The requirement is at least 45 FPS on 95% of frames and fewer than 5% of frames over 33 ms while **5,000 enemies, 100 towers, and 1,000 projectiles are active simultaneously**. The desktop hardware gate has not been verified. The earlier cloud-browser observations and the software diagnostics below must not be compared as a before/after pair.

## Visible deployed-browser run

| Field | Observed value |
| --- | --- |
| Date | 2026-12-06 |
| Page | Deployed Outpost 17 browser game |
| Browser/device/GPU | Cloud browser; exact browser version, device, CPU/GPU unavailable |
| Tab visibility/focus | Active visible page in the cloud browser UI; page visibility/focus APIs could not be read through this automation surface |
| Viewport / DPR | Screenshot 1,340 × 944; DPR unavailable |
| Fixture | 5,000 enemies · 100 towers · 1,000 projectiles; counts shown together in the live UI |
| Warm-up / sample / repeats | 5 seconds / 10 seconds / one run per mode; 10 RAF samples per mode |
| Source build | Deployed build did not expose a commit identifier; prior record identifies `c80285c00d6dd91c319454dcd82fbf545cc5e91b` for the same comparison |

| Configuration | Average FPS | Frames ≤22.22 ms | Frames >33 ms | p95 RAF interval | Samples |
| --- | ---: | ---: | ---: | ---: | ---: |
| Initial implementation | 1 | 0% | 100% | 1,016.5 ms | 10 |
| Baseline at 50% workload (2,500 / 50 / 500) | 1 | 0% | 100% | 1,016.5 ms | 10 |
| + Spatial grid | 1 | 0% | 100% | 1,016.6 ms | 10 |
| + Projectile and effect pools | 1 | 0% | 100% | 1,016.5 ms | 10 |
| + Batched stress rendering | 1 | 0% | 100% | 1,016.5 ms | 10 |

For 10 samples, nearest-rank p95 is the maximum sample. The near-one-second cadence was reproduced in the visible cloud-browser run at both 100% and 50% workload. That load-independent cadence is strong evidence of browser/environment scheduling constraints in this run, though page visibility and focus APIs were unavailable to confirm the cause. It does not establish a foreground desktop hardware limit. The optimization steps showed no measurable delta in this environment.

## Repeated headless software diagnostics (December 6, 2026)

- Source: `eaba75a4bd485fef98c87900552e929af33eb45c`, production Vite build. Only this report is updated afterward.
- Environment: headless Chromium 158.0.8127.0, ANGLE SwiftShader on a cloud CPU, 1440 × 1000 at DPR 1. Browser renderer: `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`.
- Fixture: 5,000 enemies, 100 towers, 1,000 projectiles. The runner's live-count check passed in every repeat. Three repeats per configuration, 5-second warm-up and 15-second sample, sequential runs. The initial comparison has grid, object pools, and batching off; step 3 keeps them on. Within step 3, `base` disables the three newer changes; `cull`, `angles`, and `scratch` each enable one.
- Percentile and percentage columns report medians across the three runs, not pooled frame samples. FPS and sample counts are listed in repeat order.

| Engine Room step / variant | Frame samples | Avg FPS | p95 (ms) | ≤22.22 ms | >33 ms | Valid software runs | Pass |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 / `base` | 204 / 225 / 230 | 13.6 / 15.0 / 15.3 | 133.3 | 8.4% | 91.6% | 0/3 | 0/3 |
| 3 / `base` | 349 / 344 / 358 | 23.2 / 22.9 / 23.8 | 83.3 | 19.3% | 80.7% | 0/3 | 0/3 |
| 3 / `cull` | 355 / 388 / 359 | 23.6 / 25.8 / 23.9 | 83.3 | 20.9% | 79.1% | 0/3 | 0/3 |
| 3 / `angles` | 379 / 376 / 371 | 25.3 / 25.0 / 24.8 | 83.3 | 22.6% | 77.4% | 0/3 | 0/3 |
| 3 / `scratch` | 389 / 397 / 348 | 25.9 / 26.4 / 23.2 | 66.8 | 22.4% | 77.6% | 0/3 | 0/3 |
| 3 / `all` | 361 / 370 / 348 | 24.0 / 24.6 / 23.2 | 83.3 | 20.8% | 79.2% | 0/3 | 0/3 |

These are diagnostic numbers, not hardware acceptance evidence. Runs captured 204–397 frames; 0/18 met the runner validity checks, which include a 600-frame minimum. No hardware renderer or desktop input-responsiveness result was recorded. Do not rank the three small changes on invalid runs, or treat a cloud-versus-software difference as an optimization gain.

## Campaign memory diagnostic (separate run)

Reached wave 50 and won with 20 health remaining. The temporary test driver used actual game placement, economy and combat rules, with fixed 60 Hz simulation steps advanced without wall-clock waits and a render every six steps. No test hook is deployed. Chromium DevTools sampled JavaScript heap before and after a forced collection at each completed wave. These are wave-boundary heap samples, not peak heap, GPU allocations, browser RSS, or a normal-speed playthrough.

| Wave | Post-GC JS heap (MiB) | Pre-GC JS heap (MiB) | DOM nodes |
| --- | ---: | ---: | ---: |
| 0 | 2.94 | 4.66 | 458 |
| 1 | 3.33 | 3.50 | 459 |
| 10 | 3.86 | 4.00 | 459 |
| 20 | 4.06 | 4.20 | 459 |
| 30 | 4.07 | 4.46 | 459 |
| 40 | 4.10 | 4.58 | 459 |
| 50 | 4.12 | 4.63 | 459 |

Across waves 41–50 the post-GC heap stayed between 4.10 and 4.13 MiB. This is not a whole-browser memory or leak guarantee.

The unmodified production build also passed the software browser smoke test (placement, wave start, pause, restart and fixture counts; zero page errors). This did not measure input latency under load.

## Desktop acceptance still pending

Run the production preview on a known hardware-accelerated foreground desktop. Lower the workload for a control, then run the exact fixture above. Repeat three times with at least 600 valid samples per run, verify interactive controls separately, and compare the same builds. Acceptance requires at least 95% of frames at or below 22.22 ms and fewer than 5% over 33 ms. Profile a normal 50-wave campaign before claiming general memory stability. The current live deployment is not the measured experiment branch.

## CPU Canvas alternative: same full-load fixture, no hardware GPU

The previous experiment is preserved above. This separate run changes the renderer only at step 3: `all` uses the existing Pixi/WebGL renderer through SwiftShader, and `cpu` uses the new 600 × 380 Canvas 2D bitmap. Both enable the same simulation optimizations. The same cloud CPU, headless Chromium 158.0.8127.0, 1440 × 1000 viewport, DPR 1, 5-second warm-up and 15-second sample were used. Each repeat confirmed 5,000 enemies, 100 towers and 1,000 projectiles. The Canvas view simplifies graphics, not the simulation.

| Final renderer | Repeat | Samples | Avg FPS | p95 (ms) | ≤22.22 ms | >33 ms | Sim steps | Discarded catch-up time (ms) | Frame-time gate |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Pixi + SwiftShader | 1 | 381 | 25.37 | 83.30 | 26.25% | 73.75% | 899 | 0 | Below sample minimum and thresholds |
| Pixi + SwiftShader | 2 | 415 | 27.55 | 66.70 | 26.99% | 73.01% | 902 | 0 | Below sample minimum and thresholds |
| Pixi + SwiftShader | 3 | 399 | 26.57 | 66.80 | 25.06% | 74.94% | 899 | 0 | Below sample minimum and thresholds |
| CPU Canvas | 1 | 880 | 58.60 | 16.80 | 97.61% | 2.39% | 901 | 0 | Pass |
| CPU Canvas | 2 | 880 | 58.60 | 16.80 | 97.61% | 2.39% | 901 | 0 | Pass |
| CPU Canvas | 3 | 881 | 58.67 | 16.80 | 97.73% | 2.27% | 901 | 0 | Pass |

The browser smoke test observed a changing stress bitmap, the exact full-load counts, and a working help control during the stress run (one click-to-visible automation observation, 48 ms, not a latency benchmark). Reset returned to the normal renderer and wave 1 spawned. The standard production smoke test passed as well. No conclusions about other hardware, normal-play peak memory, or official test acceptance follow from this run. The accelerated campaign heap diagnostic above is unchanged; those measurements predate the CPU stress view. The live deployment was not changed by this experiment.

## Correctness regressions fixed on the PR branch

- A deterministic 433 ms frame-budget case now reports 333 ms discarded at 1× after the 100 ms input clamp; a 3× case also verifies overflow discarded at the six-step cap. The accounting uses simulation-time milliseconds.
- The browser smoke test starts a campaign enemy so culling marks its full-health bar non-renderable, then switches to the no-cull stress baseline and asserts that all 5,000 health bars are renderable after sprite reuse.
- GitHub Actions runs both production browser smoke scripts after installing Playwright Chromium.

## Automated audit on merged `main` (December 6, 2026)

These results came from the separate verification package for commit `81b1d006a705f952793bac7b1f44ea88903f424e`. They are distinct from the earlier visible-cloud run and from the previous software diagnostics above. Pixi rows used headless Chromium + SwiftShader; CPU Canvas rows used the same simulation and a Canvas 2D renderer. Each row used 5 s warm-up, 15 s sampling, and three sequential repeats. Full-load runs confirmed 5,000 enemies, 100 towers, and 1,000 projectiles simultaneously. Frame counts are per repeat; other columns are medians, not pooled samples.

| Full-load stage | Samples per repeat | Avg FPS | p95 (ms) | ≤22.22 ms | >33 ms | Simulation ticks | Discarded simulation time (ms) | Valid runs / passes |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Initial baseline | 231 / 222 / 231 | 15.35 | 116.80 | 9.09% | 90.91% | 865 | 616.7 | 0/3 / 0/3 |
| + Spatial grid | 212 / 213 / 198 | 14.12 | 133.40 | 7.58% | 92.42% | 835 | 1099.7 | 0/3 / 0/3 |
| + Projectile/effect pools | 204 / 215 / 226 | 14.32 | 133.40 | 6.86% | 93.14% | 838 | 1016.8 | 0/3 / 0/3 |
| + Pixi batching/culling | 371 / 389 / 363 | 24.62 | 83.30 | 22.04% | 77.96% | 899 | 0.1 | 0/3 / 0/3 |
| Pixi + all runtime changes | 403 / 373 / 367 | 24.73 | 83.20 | 22.52% | 77.48% | 901 | 0.1 | 0/3 / 0/3 |
| CPU Canvas + same runtime changes | 881 / 881 / 881 | 58.67 | 16.80 | 97.73% | 2.27% | 901 | 0.0 | 3/3 / 3/3 |

The Pixi samples are below the 600-frame validity floor, so they are diagnostic and do not establish optimization gains or an acceptance pass. CPU Canvas is a separate renderer comparison; it passes the frame-time thresholds in these headless runs, but does not establish foreground desktop performance.

### Baseline workload sweep

The smallest tested baseline workload was 1% (50 enemies, 1 tower, 10 projectiles). It was the first sampled workload and failed the frame thresholds in all three repeats. This is a first measured failure, not a precisely located threshold below 1%. The production workload control bottoms out at 50%; 1% was exercised by a test-only runner.

| Workload | Fixture (enemies / towers / projectiles) | Samples per repeat | Avg FPS | p95 (ms) | ≤22.22 ms | >33 ms | Valid runs / passes |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1% | 50 / 1 / 10 | 643 / 642 / 689 | 42.82 | 33.40 | 63.76% | 36.24% | 3/3 / 0/3 |
| 10% | 500 / 10 / 100 | 524 / 524 / 509 | 34.90 | 50.00 | 44.08% | 55.92% | 0/3 / 0/3 |
| 25% | 1,250 / 25 / 250 | 446 / 434 / 435 | 28.94 | 66.70 | 30.49% | 69.51% | 0/3 / 0/3 |
| 50% | 2,500 / 50 / 500 | 317 / 331 / 303 | 21.09 | 83.40 | 15.14% | 84.86% | 0/3 / 0/3 |
| 75% | 3,750 / 75 / 750 | 257 / 262 / 252 | 17.10 | 100.10 | 11.07% | 88.93% | 0/3 / 0/3 |

Only the 1% row meets the 600-sample minimum; it still fails both frame thresholds. Do not infer a more precise break point from this sweep.

### Gameplay, refresh cadence, rendering, and memory audit

- Purchase / upgrade / sell passed: 420 → 300 → 150 → 234 credits, with no tower remaining.
- The unattended wave-1 loss reached zero health; restart reset the game. A complete 50-wave run won with 20 health and score 1,046,320.
- A normal browser animation ticker at built-in 3× speed completed 50 waves in 638.1 s. Post-GC JavaScript heap was 6.198–6.212 MiB at waves 41–50. This is retained heap at wave boundaries, not peak, GPU, or process memory, and is not a 1× hardware run.
- Synthetic 60 Hz and 120 Hz frame cadences each produced 960 fixed simulation steps over 16 s, no discarded time, and identical gameplay snapshots. This does not replace tests on two physical displays.
- In a controlled offscreen fixture, moving 1,000 enemies farther offscreen did not change CPU Canvas pixels; returning one onscreen did. The Canvas path still scans the entities. Pixi kept all 5,000 particles in its submission list, so particle-level offscreen culling remains unimplemented and GPU cost was not measured.
- The CPU stress smoke test opened Help at full load (40 ms in this automation observation); this is not an input-latency benchmark. Campaign smoke covered placement, wave start, pause, and restart.
- The deployed HTML includes a host-added Cloudflare script, but all ten compiled JavaScript/CSS assets matched the audited local production build byte-for-byte. This is asset parity, not hosted timing evidence.

The raw frame records and audit logs are in the separate `Outpost_17_Automated_Verification.zip` evidence package; that archive is not included in this GitHub repository. Manual foreground performance, physical refresh-rate checks, user-perceived control responsiveness, and the on-camera recording remain outstanding.
