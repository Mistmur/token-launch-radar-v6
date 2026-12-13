# Token Launch Radar V10

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Mistmur/token-launch-radar-v6/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Mistmur/token-launch-radar-v6/reward.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

An offline Make.fun research dashboard built directly from the sealed `token-radar-01` snapshot. No network access, external libraries, or private data are required at runtime.

## Run

Use Node 22.18 or later from this repository:

```sh
node main.ts --input /path/to/kit/input --output /path/to/out
```

Open `out/dashboard/index.html` locally. The competition defaults are `/input` and `/output`.

## Layout

- `main.ts` and `lib/pipeline.ts` execute the deterministic model, verify 758-protocol accounting, lane separation, monotonicity, and exact 8-step cost sums, and serialize `board.json`, `data.js`, and `dossier.json`.
- `dashboard/model.js` is shared verbatim between Node and the browser. `dashboard/app.js` refits both models directly from the embedded snapshot and checks 100% row-for-row parity (including default farm plans) against `board.json`.
- `screenshots/` holds four offline browser captures aligned to the default `Auto` scenario: full-width board, protocol detail with 8-step plan, stress-filtered view, and model validation checks.
- `vendor/makefun-board.ts` is the unchanged kit dossier writer.

## V10 Improvements Over V9

1. **Cleaner Protocol Identity Separation (173 Ranked, 23 Review)**: Keeps all 40 mandatory Watchlist protocols and 133 clean below-floor Early candidates on the main board. Routes all 23 unverified identity rows into `Review` — the 18 above-floor off-watchlist items plus 5 below-floor sub-products matching a recorded live-token prefix (`manta-cedefi`, `metalx-swap`, `gmx-solana`, `kava-mint`, `flying-tulip-ftusd`). Any Watchlist row sharing a live-token prefix (`mezo-earn`) stays ranked with an explicit inline parent-check badge and `Verify` status.
2. **Stronger Flow-Free Token-Record Classifier (CV AUC 0.840, Brier 0.1589)**: Adds own-TVL-independent sibling TVL (`log(1 + otherTvl / $10M)`) to the out-of-family logistic model while keeping weekly TVL flow completely out of token-record odds. Beats V9 across 30/30 repeated family-grouped splits and beats V8 without weekly flow inversion or the -5% cliff.
3. **Dual Interval Calibration Transparency**: Preserves honest signed finite-sample quantiles from inner family folds (rather than inflating bands 10×) and reports both nested 10-fold CV coverage (`81.1%` on the 80% band, `51.1%` on the 50% band, log score `7.55`) and later-listing cohort coverage (`74.1%`, explicitly noting 6 of 7 misses are right-tail upside spikes on newer listings).
4. **Verified Chain Gas Coverage & Scenario Honesty**: Adds empirical fee estimates for 17 established production networks while retaining `$0.75` fallback + `Verify` for unconfirmed networks, discloses that the 4.5% T-bill carry assumes 0% verified protocol yield, and keeps cover and detail captures synchronized to the default `Auto` scenario with interactive stake-tier buttons inside the detail view.
5. **Full-Width Editorial Layout**: Restores an uncluttered full-width ranked table on desktop (zero truncated names, clean responsive cards from 320px to 1440px) with a restrained cool-paper palette and compact screenshots under 1.0 MiB total dossier size.

License MIT. Branch `feature/v10-radar`.
