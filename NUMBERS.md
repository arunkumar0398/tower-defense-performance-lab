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
