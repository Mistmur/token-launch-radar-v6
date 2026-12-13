# Token Launch Radar V11

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Mistmur/token-launch-radar-v6/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Mistmur/token-launch-radar-v6/reward.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

An offline Make.fun research dashboard built directly from the sealed `token-radar-01` DefiLlama snapshot. Zero network access, external dependencies, or hardcoded protocol lists are used at runtime.

## Run

Use Node 22.18 or later from this repository:

```sh
node main.ts --input /path/to/kit/input --output /path/to/out
```

Open `out/dashboard/index.html` locally. The competition defaults are `/input` and `/output`.

## Architecture

- `main.ts` and `lib/pipeline.ts` execute the deterministic model, verify 758-protocol 5-lane accounting, enforce strict monotonicity in TVL, 7-day flow, and survival age hazard, check exact 8-step cost sums, and serialize `board.json`, `data.js`, and `dossier.json`.
- `dashboard/model.js` is shared verbatim between Node and the browser (`classifyUniverse`, `fitHuberValuation`, `fitTokenRecordModel`, `calibrateIntervalBands`, `runBootstrapRanks`, `buildFarmPlan`).
- `dashboard/app.js` refits both models directly from the embedded snapshot and runs `verifyBrowserParity()` across all 173 ranked rows and default farm plans.
- `screenshots/` holds four offline browser captures aligned to the default `Auto` scenario.
- `vendor/makefun-board.ts` is the unchanged kit dossier writer.

## V11 Upgrades

1. **Survival Remaining Launch Odds (Falling Monotonically with Age)**: Derives conditional remaining launch odds `P(launches by horizon H | still pre-token at age t) = (F(5.5y, X) - F(t, X)) / (1 - F(t, X))` directly from our flow-free calibrated out-of-family logistic record model (`CV AUC 0.843`, `Brier 0.1583`) with zero invented decay constants. Young active protocols are no longer penalized for short tracking history, while 4+ year no-token veterans decay smoothly instead of flatlining at 3 years.
2. **Family-Aligned TVL Valuation (`fitHuberValuation`)**: Aligns multi-product live peers (such as `aave-v2`) to family total TVL when fitting parent market cap, cutting 10-fold CV log MAE (`1.488 -> 1.465`), improving later-cohort median miss (`2.26×` vs Kit `5.24×`), and reporting both nested 10-fold CV interval coverage (`81.1%` on the 80% band) and later-cohort coverage side by side.
3. **Strict 5-Lane 758 Identity Hygiene**: Keeps all 40 mandatory Watchlist protocols and 133 clean Early candidates on the ranked board (`173` total), routes all 23 parent/identity cases (`18` above-floor off-watchlist + `5` live-token family matches) to `Review`, and flags Watchlist sibling matches (`mezo-earn`) inline.
4. **Actionable 10-Row Editorial Cover & Visual Cost Waterfall**: Fits all top-10 protocols cleanly on the cover with top stress-tested `Priority` opportunities surfaced directly above the table, adds a proportional Gross-EV vs Gas/Friction/T-Bill Carry waterfall bar and clickable stake tiers inside the detail view, keeps clean semantic source code under 62 KB untruncated in `dossier.text`, and stays under 850 KB total `dossier.json`.

License MIT. Branch `feature/v11-radar`.
