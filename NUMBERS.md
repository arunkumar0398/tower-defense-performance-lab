# Performance comparison

Live results from the public build. The required target workload is 5,000 enemies, 100 towers, and 1,000 active projectiles simultaneously. The 45 FPS / 33 ms target was **not met** in this browser run.

## Test conditions

| Field | Value |
| --- | --- |
| Browser/version | Chrome cloud browser; exact version unavailable |
| Device/CPU/GPU | Not exposed by the browser environment |
| Viewport / DPR | Browser screenshot 1,340 × 944; DPR unavailable |
| Fixture | 5,000 enemies · 100 towers · 1,000 projectiles |
| Warm-up / sample | 5 seconds / 10 seconds |
| Repeats | 1 per configuration; 10 sampled frames per result |
| Build | `c80285c00d6dd91c319454dcd82fbf545cc5e91b` |

## Before/after results

| Configuration | Enemies / towers / projectiles | Avg FPS | Frames ≥45 FPS | Frames >33 ms | p95 frame time | Median run / notes |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Initial implementation (baseline) | 5,000 / 100 / 1,000 | 1 | 0% | 100% | 1,016.5 ms | Avg frame 1,016.5 ms; 10 frames |
| + Spatial grid | 5,000 / 100 / 1,000 | 1 | 0% | 100% | 1,016.5 ms | 0% change vs baseline; 10 frames |
| + Projectile and effect pools | 5,000 / 100 / 1,000 | 1 | 0% | 100% | 1,016.5 ms | 0% change vs grid; 10 frames |
| + Batched stress rendering | 5,000 / 100 / 1,000 | 1 | 0% | 100% | 1,016.5 ms | 0% change vs pools; 10 frames |

## Baseline breaking point

At the first measured maximum workload (5,000 / 100 / 1,000), the baseline failed: 0% of sampled frames met 45 FPS and 100% exceeded 33 ms. A single 50% workload check (2,500 / 50 / 500) also failed in this environment. No passing workload was established, so the highest passing point is not yet known.

## 50-wave memory check

Not measured. This browser environment did not expose a reliable heap metric, and a complete 50-wave memory profile was not run. No memory-stability claim is made.

## Interpretation

The live browser run demonstrates the failure point visually and confirms that the stress fixture holds the exact entity counts. The measured frame pacing is unusable and the three implemented optimization steps did not improve it in this environment. The browser/device details and single 10-frame sample limit generalization; repeat on a foreground desktop browser with a known device before attributing the result to all hardware. The stated 45 FPS target remains unverified and currently unmet by the observed run.
