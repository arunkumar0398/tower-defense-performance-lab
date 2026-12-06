# Performance comparison

No performance values are pre-filled. Populate this table from the measured browser runs; do not replace the pending cells with estimates. The task's target workload is 5,000 enemies, 100 towers, and 1,000 active projectiles simultaneously.

## Test conditions

| Field | Value |
| --- | --- |
| Browser/version | Pending live measurement |
| Device/CPU/GPU | Pending live measurement |
| Viewport / DPR | 1440 × 1000 / 1.0 for the included harness |
| Fixture | 5,000 enemies · 100 towers · 1,000 projectiles |
| Warm-up / sample | 5 seconds / 10 seconds |
| Repeats | 3 per configuration; report median |
| Build | Record the tested commit SHA |

## Before/after results

| Configuration | Enemies / towers / projectiles | Avg FPS | Frames ≥45 FPS | Frames >33 ms | p95 frame time | Median run / notes |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Initial implementation (baseline) | 5,000 / 100 / 1,000 | Pending | Pending | Pending | Pending | Pending |
| + Spatial grid | 5,000 / 100 / 1,000 | Pending | Pending | Pending | Pending | Pending |
| + Projectile and effect pools | 5,000 / 100 / 1,000 | Pending | Pending | Pending | Pending | Pending |
| + Render pruning | 5,000 / 100 / 1,000 | Pending | Pending | Pending | Pending | Pending |

## Baseline breaking point

Pending measurement. Use the workload control to sweep the three counts together. Record the highest passing workload and first failing workload, along with the same frame thresholds and test conditions above.

## 50-wave memory check

Pending measurement. Record the browser metric/profiler used, initial and final values, run duration, and whether memory returned to a stable range after cleanup. If the browser does not expose reliable heap usage, state that rather than estimating it.
