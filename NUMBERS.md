# Performance measurements

The requirement is at least 45 FPS on 95% of frames and fewer than 5% of frames over 33 ms while **5,000 enemies, 100 towers, and 1,000 projectiles are active simultaneously**. The measured browser run below fails that target. Its environment is not sufficiently characterized to attribute the failure to the workload alone.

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

## Automated headless software-rendering track

| Status | Detail |
| --- | --- |
| Measurement | Blocked; no benchmark samples collected |
| Cause | Playwright's bundled Chromium was absent. `/usr/bin/chromium` is a launcher whose target `/usr/lib/chromium/chromium` is missing. Playwright's official browser download endpoint returned HTTP 403 in this environment. |
| Intended method | Software track: headless Chromium with ANGLE SwiftShader. Hardware track: visible Chromium without SwiftShader flags. Results must remain separate. |
| Runner | `npm run measure`; defaults to 3 repeats per mode, 15 seconds of measurement, and 600 minimum samples. Raw frame rows and environment metadata are written to `artifacts/performance-results.json`. |
| Current local availability | Neither track has produced samples in this workspace. Playwright Chromium is absent; `/usr/bin/chromium` points to a missing binary; the browser download endpoint returned HTTP 403. The hardware track also requires a usable display and GPU. |

## Acceptance and memory status

- **Full-load performance:** not met in the visible cloud-browser run. No passing workload has been established, so the maximum passing load is unknown.
- **Instrumented phase timings:** added locally, but not yet measured in a browser. Instrumentation overhead is also unverified.
- **Culling cleanup:** now runs once per rendered frame and skips per-enemy sprite checks in batched stress mode. This code change has not been performance-measured; the deployed browser results above predate it.
- **Route-angle cache:** enemy orientation now reuses precomputed route-segment angles rather than calling `atan2` for every moving enemy each simulation step. This code change has not been performance-measured.
- **Path-interpolation scratch result:** `pointAt` now reuses a private result object to avoid per-call object allocations in the enemy movement loop. This code change has not been performance-measured.
- **Isolated A/B controls:** the local build accepts `tdPerf=base|cull|angles|scratch|all`; the runner accepts `BENCH_VARIANTS` and `BENCH_STEPS` so these changes can be compared at the same stress mode. No valid comparison has run yet.
- **50-wave memory profile:** not measured. No memory-stability claim is made.
- **Optimizations:** no new simulation/render optimization was selected from the latest run because it produced no usable phase profile. The previous grid, pools, and enemy batching remain documented comparisons, not evidence of a target pass.

## Next measurement gate

Run at least 600 foreground samples after a 5-second warm-up, with at least three repeats on a known, visible desktop browser/device. Keep the current cloud-browser and SwiftShader results separate. For isolated changes, run `BENCH_VARIANTS=base,cull,angles,scratch,all BENCH_STEPS=3`; record raw intervals, p50/p95/p99/max, percentage ≤22.22 ms, percentage >33 ms, phase timings, focus/visibility, exact build, and exact entity counts. Optimize the next dominant phase only after comparing those variants under identical conditions.
