# Token Launch Radar V9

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

## V9 decisions

The board ranks all 40 watchlist records and 138 screened records below the threshold. The 18 above-floor omissions from the official watchlist stay in Review until parentage can be checked. A missing token record is inconclusive. A matching slug prefix is a warning, not proof of common ownership.

Click a row on wide screens to inspect pricing and economics beside the board. Click its name for the complete route. On small screens a row opens the route directly. Use Scenario for common overrides. The stress filter applies to your subset. The links above it always show the three highest stressed hourly results among eligible Priority cases across all ranked rows.

### Pricing

A Huber regression with ridge shrinkage estimates log market cap from log size, an asset pool indicator and the interaction of log size and log chain count, with a shrunk sector adjustment. The weekly scenario takes the geometric midpoint of current TVL and one repeat of the seven-day move, clipped to ±40%. Missing movement uses flat pricing and a verification flag. This is an explicit sensitivity assumption. It removes the previous cliff just below −5%. The −10% exit warning remains a separate risk rule.

A logistic regression estimates the prevalence of a token record across 518 peers. It excludes weekly flow, with each scored row held out alongside matching slug prefixes. Age uses tracking time capped at three years. Missing age uses the cap and an indicator. Multiply the rounded conditional cap by the structural rate and round to dollars for the board. This does not predict issuance or timing.

Model checks compare ten family folds and four later listing cohorts in one snapshot. They inform term selection and are not an independent backtest. Signed log-cap residuals from inner group folds determine outward 10/25/75/90 percentiles. Later-dated coverage recalibrates on the preceding peers. For the nominal 80% band, the log interval score is log width plus ten times the log distance beyond either bound. Smaller is better. Value bands fix the record rate. The blue bars share a log axis spanning all ranked bounds. The rank ranges use 200 paired family bootstraps with fixed terms.

### Scenario assumptions

Auto selects $1,000 at low fees and $2,500 when estimated cost per transaction reaches $2. Holding periods are 70 days below 180 tracked days, 56 below one year or if unknown, and 42 otherwise. Restricted and locked routes add 14 days. The fee fallback is $0.75 and forces verification. The default 5% pool and 40% active TVL are scenario inputs. Stress halves the pool and doubles participation up to 100%. The low-bound net independently tests the base pool at the low valuation. No allocation, eligibility, yield, fees or withdrawal terms are verified. Losses can exceed modeled costs.

License MIT. Local V9 candidate on feature/v9-radar. The badges track the competition repository.
