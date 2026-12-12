# Token Launch Radar V8

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Mistmur/token-launch-radar-v6/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Mistmur/token-launch-radar-v6/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

An offline Make.fun research dashboard. The only market input is the sealed token-radar-01 snapshot. No account, network, package install or private data is needed at runtime.

## Run

Use Node 22.18 or later from this repository.

```sh
node main.ts --input /path/to/kit/input --output /path/to/out
```

Open `out/dashboard/index.html` locally. The competition defaults are `/input` and `/output`. Use a fresh output directory so earlier screenshots cannot enter the dossier.

## Layout

- `main.ts` and `lib/pipeline.ts` build and verify the board.
- `dashboard/model.js` runs in Node and the browser. `dashboard/app.js` refits both models from the embedded snapshot and compares point values, ranking and default plans with the generated board. Rank intervals are computed during the build.
- `screenshots/` holds offline browser captures. The fourth image shows model validation.
- `vendor/makefun-board.ts` is the unchanged kit dossier writer.

## Interpretation

The watchlist, early and review lanes have no token recorded. An off-list protocol over the floor needs independent verification of its parent. Bridge and wrapper screens apply outside the required watchlist. A token record alone does not establish current trading or independent issuance.

Rank is conditional peer capitalization times a cross-fitted peer token-record share. Matching first slug segments stay together in validation. Optional terms must lower loss on both prefix folds and later listing groups. Both checks use one snapshot and inform model selection. The diagnostics cannot establish future launch probability or timing. Bands use out-of-fold cap residuals. Each later coverage check learns its quantiles from earlier listings only. The 200 joint bootstrap refits hold selected terms fixed. The table reports 10th to 90th percentile ranks. Top ten stability averages the inclusion frequencies of the current top ten.

Pricing uses ridge-regularized Huber regression on log TVL, an asset-pool category flag and log size times log chain count. Sector residuals are clipped and shrunk toward zero. Each held-out absolute log residual produces bounds around the corresponding fold prediction. The nominal 80% cap band covered 24 of 27 later listings. This small diagnostic sample gives no guarantee of future coverage. Value intervals fix the token rate. The rate fit also uses product and network indicators. Possible links inferred from slug prefixes require manual verification.

Use Ranking audit to inspect the top implied value under one change at a time. Positive under stress lists up to three Priority rows across the entire board by stressed net per hour. The stress filter applies to the selected subset. The approximate minimum stake covers modeled costs before cent rounding and respects the 1% capture cap.

Budget, allocation, active liquidity, opportunity cost, fees, times and routes are hypothetical. Verify availability, eligibility, exits and actual charges before acting. No rewards are assumed to exist. An impairment or loss can exceed the modeled costs. The scenario only changes economics and leaves the submitted order intact.

License MIT. The V8 competition build is on feature/v8-evidence. The badges track the repository on Make.fun.
