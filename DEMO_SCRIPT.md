# Cactro screen-recording script — Outpost 17

Target length: about 4 minutes. Record the deployed game in a browser, keep your face visible in a webcam overlay, and speak in English. Do not submit the Cactro form as part of this recording task.

## Before recording

- Open the deployed link and keep the game and `NUMBERS.md` available on screen.
- Show the baseline visually, then switch to Grid within the first 30 seconds. The short live transition is a visual demonstration; use the repeated benchmark table for performance claims.
- To show the 1% fixture live on the deployed page, open DevTools Console and run `window.__towerDefenseBenchStart(0, 0.01)` for baseline, then `window.__towerDefenseBenchStart(1, 0.01)` for Grid. Label it as a test-only fixture (50 enemies / 1 tower / 10 projectiles); the production workload control bottoms out at 50%.
- Call every Pixi full-load result diagnostic: its runs have fewer than 600 samples. Do not claim a measured Pixi optimization gain from them.
- Say that the CPU Canvas result is a headless renderer comparison, not foreground desktop acceptance. Replace no values unless the refreshed run has matching sample validity and conditions.

## Spoken script and screen cues

### 0:00–0:30 — Intro and first optimization

**Show:** Face and deployed game. Start at baseline and switch to Grid before 0:30; keep live workload counters visible.

**Say:** “Hi, I’m Arunkumar. This is Outpost 17, a complete 50-wave tower defense game with a performance lab. I’ll show the original baseline and how the optimizations change the workload. Here is the baseline; now I’m switching on the spatial grid. You can see the same battlefield update live. This first transition is a visual demonstration; I’ll separate it from the longer measured runs.”

### 0:30–1:05 — Baseline breaking point

**Show:** The baseline workload sweep result in `NUMBERS.md`; if available, show the test-only 1% fixture in the browser. Also show the full 5,000 / 100 / 1,000 fixture.

**Say:** “The smallest workload tested was 50 enemies, one tower, and ten projectiles. It averaged 42.82 FPS, and 36.24 percent of frames exceeded 33 milliseconds. That was the first measured failure in this sweep, not a precise threshold below it. At the full fixture of 5,000 enemies, 100 towers, and 1,000 projectiles, the baseline averaged 15.35 FPS, but those runs captured fewer than 600 frames. I’m showing that as a diagnostic result, not a valid acceptance measurement.”

### 1:05–2:20 — Optimization comparisons

**Show:** The rows for baseline, Grid, Pools, and Pixi batching in `NUMBERS.md`. Briefly advance through each stage in the browser so the changed mode is visible; keep each before-and-after result row on screen and calculate the difference aloud.

**Say:** “The spatial grid narrows tower target and splash queries to nearby cells. Baseline to Grid changed the observed average by minus 1.23 FPS and increased frames over 33 milliseconds by 1.51 percentage points. Pooling changed the next observation by plus 0.20 FPS and plus 0.72 points over 33 milliseconds. Batching changed it by plus 10.30 FPS and minus 15.18 points over 33 milliseconds. I’m calculating those differences from the displayed medians. In a separate step-3 comparison, the baseline median was 23.2 FPS: culling was 23.9, precomputed angles 25.0, scratch interpolation 25.9, and all three together 24.0. Their observed FPS deltas were plus 0.7, plus 1.8, plus 2.7, and plus 0.8; the share over 33 milliseconds changed by minus 1.6, minus 3.3, minus 3.1, and minus 1.5 points. All these Pixi runs are below 600 samples, so these are diagnostic deltas, not valid performance-gain claims.”

### 2:20–3:00 — Final renderer comparison

**Show:** Full-load Pixi and CPU Canvas result rows; keep the 5,000 / 100 / 1,000 counts visible.

**Say:** “CPU Canvas is a separate renderer comparison with the same runtime simulation changes. It recorded 881 samples in each of three headless runs, averaging 58.67 FPS. 97.73 percent of frames were at or below 22.22 milliseconds, and 2.27 percent exceeded 33 milliseconds. It passed the numeric gates in this cloud CPU test. Pixi did not reach 600 samples, so this is not a valid paired performance-gain claim and it does not prove foreground desktop performance.”

### 3:00–3:45 — Gameplay and additional checks

**Show:** Place a tower, upgrade or sell it, start a wave, pause, and change speed. Show the wave and health panels. Then show the memory/cadence lines in `NUMBERS.md`.

**Say:** “The campaign includes three distinct tower types, four enemy types, upgrades, selling, currency, scoring, pause, restart, and speed controls. Automated checks completed a full 50-wave campaign and matched game state after 960 simulation steps at both synthetic 60 and 120 hertz cadences. The 3-times campaign memory run completed wave 50, with retained JavaScript heap staying around 6.2 mebibytes at the last ten wave boundaries. These automated checks do not replace a physical-display or foreground responsiveness check.”

### 3:45–4:00 — Limits and close

**Show:** The offscreen-rendering note and the deployed game.

**Say:** “One known rendering gap remains: Pixi still submits offscreen stress particles. The controlled test confirmed the behavior, but did not measure GPU cost. Foreground desktop performance and physical refresh-rate checks are still manual. The evidence and limits are recorded in `NUMBERS.md`. Thanks for watching.”

## Recording checklist

- Keep your face visible for the whole recording and speak in English.
- Keep the total length between 2 and 5 minutes.
- Make the first baseline-to-Grid transition visible before 0:30.
- Show counts and sample totals whenever quoting performance figures.
- Do not claim a Pixi performance pass or a foreground hardware result from the headless diagnostics.
- Complete the foreground run and final on-camera recording manually; keep the form submission as a separate manual step.
