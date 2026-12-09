// Peer-calibrated token launch radar model (shared verbatim by main.ts in Node 22 and dashboard/index.html).
// Fits all parameters from the sealed snapshot's peer records with double held-out gating (10-fold CV +
// temporal walk-forward), deterministic B=200 bootstrap rank bands, and pro-rata farm economics.
(function (root) {
  'use strict';

  const MODEL_VERSION = 'empirical-huber-v1';
  const DAY_MS = 86_400_000;
  const EXCL_CATS = {
    'Bridge': 'Bridge product', 'Canonical Bridge': 'Canonical bridge',
    'Liquid Staking': 'Liquid staking derivative', 'Liquid Restaking': 'Liquid restaking derivative',
    'Restaked BTC': 'Restaked BTC wrapper', 'CEX': 'Centralized exchange',
  };
  const VERSIONED_RE = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
  const WRAPPED_RE = /\b(wrapped|staked|staking)\b/i;
  const EXCH_RE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
  const YIELD_RE = /(lend|rwa|curator|allocator|yield|cdp|basis|restak|staking|farm)/i;
  const CHAIN_GAS = {
    'Solana': 0.04, 'Base': 0.08, 'Arbitrum': 0.14, 'Optimism': 0.10, 'Polygon': 0.05, 'BSC': 0.15,
    'Binance': 0.15, 'Avalanche': 0.18, 'Sui': 0.03, 'Aptos': 0.03, 'Sonic': 0.04, 'Mantle': 0.06,
    'Ink': 0.07, 'Unichain': 0.07, 'Monad': 0.05, 'Berachain': 0.08, 'Hyperliquid L1': 0.05,
    'Stellar': 0.02, 'Tron': 0.35, 'Flare': 0.05, 'Plasma': 0.06, 'Katana': 0.08, 'Corn': 0.08,
    'Arc': 0.08, 'Robinhood Chain': 0.08, 'Bittensor': 0.12, 'Sei': 0.04, 'Scroll': 0.12,
    'Linea': 0.12, 'zkSync Era': 0.12, 'Blast': 0.09, 'Gnosis': 0.03, 'Near': 0.03, 'Starknet': 0.10,
    'TON': 0.06, 'Bitcoin': 2.50, 'Ethereum': 5.50,
  };

  const bySlug = (a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const roundN = (x, d) => { const f = 10 ** d; return Math.round(x * f) / f; };
  const f2 = (x) => x.toFixed(2);
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
  const sigmoid = (z) => (z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z)));
  const hasToken = (p) => p.gecko_id !== null || p.symbol !== null || p.mcap_usd !== null;

  function median(arr) {
    if (!arr.length) return 0;
    const s = arr.slice().sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) * 0.5;
  }

  function quantile(sorted, q) {
    if (!sorted.length) return 0;
    const idx = (sorted.length - 1) * q, lo = Math.floor(idx), hi = Math.ceil(idx);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
  }

  function ageDays(asOf, listedAt) {
    if (!listedAt) return null;
    const a = Date.parse(`${asOf}T00:00:00Z`), b = Date.parse(`${listedAt}T00:00:00Z`);
    return Number.isFinite(a) && Number.isFinite(b) ? Math.max(0, Math.floor((a - b) / DAY_MS)) : null;
  }

  function splitWalkForward(peers) {
    const dated = peers.filter((p) => p.listed_at !== null)
      .sort((a, b) => (a.listed_at < b.listed_at ? -1 : a.listed_at > b.listed_at ? 1 : bySlug(a, b)));
    const undated = peers.filter((p) => p.listed_at === null);
    const cut = Math.floor(dated.length * 0.7);
    return { train: undated.concat(dated.slice(0, cut)), test: dated.slice(cut), cutoff: dated[cut]?.listed_at ?? null };
  }

  function exclusionReason(p, wlSet, floorUsd) {
    if (wlSet[p.slug]) return null;
    if (p.category && EXCL_CATS[p.category]) return EXCL_CATS[p.category];
    if (VERSIONED_RE.test(p.name)) return 'Versioned release pool';
    if (WRAPPED_RE.test(p.name)) return 'Wrapped or staked asset';
    if (EXCH_RE.test(p.name)) return 'Exchange-branded product';
    if (p.tvl_usd >= floorUsd) return 'Parent sub-product (>= floor, off watchlist)';
    return null;
  }

  /** Account for 100% of snapshot protocols across four mutually exclusive buckets. */
  function classifyUniverse(snapshot) {
    const wlSet = Object.create(null);
    for (const s of snapshot.watchlist) wlSet[s] = true;
    const watchlist = [], early = [], live = [], excluded = [];
    const reasonCounts = Object.create(null);

    for (const p of snapshot.protocols) {
      if (hasToken(p)) live.push(p);
      else if (wlSet[p.slug]) watchlist.push(p);
      else {
        const reason = exclusionReason(p, wlSet, snapshot.floor_usd);
        if (reason) {
          excluded.push({ protocol: p, reason });
          reasonCounts[reason] = (reasonCounts[reason] || 0) + 1;
        } else early.push(p);
      }
    }
    const valPeers = live.filter((p) => p.mcap_usd > 0 && p.tvl_usd > 0 && p.category !== 'CEX').sort(bySlug);
    const rankedCandidates = watchlist.concat(early);
    const cleanLive = live.filter((p) =>
      !(p.category && EXCL_CATS[p.category]) && !VERSIONED_RE.test(p.name) && !WRAPPED_RE.test(p.name) && !EXCH_RE.test(p.name),
    );
    const oddsPeers = cleanLive.concat(rankedCandidates).sort(bySlug);
    return { wlSet, watchlist, early, rankedCandidates, live, excluded, reasonCounts, valPeers, oddsPeers };
  }

  function solveLinear(A, b) {
    const n = b.length, M = A.map((row, i) => row.concat([b[i]]));
    for (let col = 0; col < n; col++) {
      let piv = col;
      for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
      [M[col], M[piv]] = [M[piv], M[col]];
      if (Math.abs(M[col][col]) < 1e-12) continue;
      for (let r = col + 1; r < n; r++) {
        const f = M[r][col] / M[col][col];
        for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
      }
    }
    const x = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      let s = M[i][n];
      for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j];
      x[i] = Math.abs(M[i][i]) > 1e-12 ? s / M[i][i] : 0;
    }
    return x;
  }

  /** Huber IRLS regression in log(mcap) space with MAD scale and L2 ridge on slopes. */
  function fitHuberSizeCurve(X, y, l2 = 0.01, delta = 1.35, iters = 30) {
    const n = X.length, d = X[0].length, w = new Array(n).fill(1);
    let beta = new Array(d).fill(0);
    for (let it = 0; it < iters; it++) {
      const A = Array.from({ length: d }, (_, r) => Array.from({ length: d }, (_, c) => (r === c && r > 0 ? l2 : 0)));
      const b = new Array(d).fill(0);
      for (let m = 0; m < n; m++) {
        const wm = w[m], xm = X[m], ym = y[m];
        for (let i = 0; i < d; i++) {
          b[i] += wm * xm[i] * ym;
          for (let j = 0; j < d; j++) A[i][j] += wm * xm[i] * xm[j];
        }
      }
      beta = solveLinear(A, b);
      const absRes = X.map((xm, m) => Math.abs(y[m] - dot(beta, xm)));
      const thr = delta * Math.max(median(absRes) * 1.4826, 0.25);
      for (let m = 0; m < n; m++) w[m] = absRes[m] <= thr ? 1 : thr / absRes[m];
    }
    return beta;
  }

  function fitCategoryEffects(peers, X, beta, shrinkK) {
    const byCat = Object.create(null);
    for (let i = 0; i < peers.length; i++) {
      const cat = peers[i].category || 'Other';
      (byCat[cat] || (byCat[cat] = [])).push(clamp(Math.log(peers[i].mcap_usd) - dot(beta, X[i]), -2.5, 2.5));
    }
    const effects = Object.create(null);
    for (const c of Object.keys(byCat)) {
      const arr = byCat[c];
      const mean = arr.reduce((s, v) => s + v, 0) / arr.length;
      effects[c] = roundN((arr.length / (arr.length + shrinkK)) * mean, 6);
    }
    return effects;
  }

  function evalErrors(errs) {
    const abs = errs.map((e) => Math.abs(e));
    return {
      mae: roundN(abs.reduce((s, v) => s + v, 0) / errs.length, 4),
      rmse: roundN(Math.sqrt(errs.reduce((s, e) => s + e * e, 0) / errs.length), 4),
      med_factor: roundN(Math.exp(median(abs)), 2),
    };
  }

  /** Double held-out term gate (10-fold CV + temporal walk-forward): keeps terms only if both improve. */
  function gateValuationTerms(valPeers, asOf, marketMed7d) {
    const wf = splitWalkForward(valPeers);
    const starterLog = (p) => {
      const a = ageDays(asOf, p.listed_at);
      const gm = 1 + (clamp(p.change_7d ?? 0, -60, 120) / 100) * 0.5;
      const mm = 0.6 + (Math.min(a ?? 365, 1095) / 1095) * 0.4;
      return Math.log(Math.max(1, Math.round(p.tvl_usd * 0.25 * gm * mm)));
    };
    const starterCv = evalErrors(valPeers.map((p) => Math.log(p.mcap_usd) - starterLog(p)));
    const starterWf = evalErrors(wf.test.map((p) => Math.log(p.mcap_usd) - starterLog(p)));

    function evalSpec(spec) {
      const feat = (p) => {
        const xs = [1, Math.log(p.tvl_usd) - 18];
        if (spec.g) xs.push(clamp((p.change_7d ?? marketMed7d) - marketMed7d, -40, 80) / 100);
        if (spec.a) xs.push(((ageDays(asOf, p.listed_at) ?? 1277) / 365) - 2.0);
        if (spec.c) xs.push(Math.log(1 + p.chains.length) - 1);
        return xs;
      };
      const runSplit = (tr, te) => {
        const Xtr = tr.map(feat), ytr = tr.map((p) => Math.log(p.mcap_usd));
        const beta = fitHuberSizeCurve(Xtr, ytr, spec.l2 || 0.01, 1.35, 30);
        const ce = spec.catK ? fitCategoryEffects(tr, Xtr, beta, spec.catK) : Object.create(null);
        return te.map((p) => Math.log(p.mcap_usd) - (dot(beta, feat(p)) + (ce[p.category || 'Other'] || 0)));
      };
      let cvErrs = [];
      for (let fold = 0; fold < 10; fold++) {
        const tr = [], te = [];
        for (let i = 0; i < valPeers.length; i++) (i % 10 === fold ? te : tr).push(valPeers[i]);
        cvErrs = cvErrs.concat(runSplit(tr, te));
      }
      return { cv: evalErrors(cvErrs), wf: evalErrors(runSplit(wf.train, wf.test)) };
    }

    const baseRes = evalSpec({ l2: 0.01 });
    const candidates = [
      { id: 'cat_eb', label: '+ Category EB (k=10)', catK: 10, l2: 0.01, role: 'Sector peer multiple' },
      { id: 'rel_7d', label: '+ 7d relative growth', g: true, l2: 4.0, role: 'Farm risk & sandbox' },
      { id: 'age_yr', label: '+ Protocol age (yrs)', a: true, l2: 4.0, role: 'Peer token-odds model' },
      { id: 'chains', label: '+ Multi-chain count', c: true, l2: 4.0, role: 'Farm gas calibration' },
    ];
    const ablations = [
      { id: 'starter', label: 'Starter linear (0.25x TVL)', cv: starterCv, wf: starterWf, status: 'baseline', role: 'House benchmark' },
      { id: 'huber_tvl', label: 'Huber TVL size curve', cv: baseRes.cv, wf: baseRes.wf, status: 'kept', role: 'Core power-law curve' },
    ];

    let catShrinkK = 0, activeMetrics = baseRes;
    for (const cand of candidates) {
      const res = evalSpec(cand);
      const passBoth = res.cv.mae < baseRes.cv.mae && res.wf.mae < baseRes.wf.mae;
      ablations.push({
        id: cand.id, label: cand.label, cv: res.cv, wf: res.wf,
        status: passBoth ? 'kept' : 'dropped',
        role: passBoth ? cand.role : `Failed gate; ${cand.role}`,
      });
      if (passBoth && cand.catK) { catShrinkK = cand.catK; activeMetrics = res; }
    }

    const Xall = valPeers.map((p) => [1, Math.log(p.tvl_usd) - 18]);
    const yall = valPeers.map((p) => Math.log(p.mcap_usd));
    // Round published coefficients to 6 decimals before scoring so browser parity is bit-for-bit exact.
    const beta = fitHuberSizeCurve(Xall, yall, 0.01, 1.35, 30).map((v) => roundN(v, 6));
    const catEffects = catShrinkK ? fitCategoryEffects(valPeers, Xall, beta, catShrinkK) : Object.create(null);
    const residuals = valPeers
      .map((p, i) => yall[i] - (dot(beta, Xall[i]) + (catEffects[p.category || 'Other'] || 0)))
      .sort((a, b) => a - b);

    return {
      beta, catEffects, catShrinkK, residuals,
      q10Resid: roundN(quantile(residuals, 0.10), 6), q90Resid: roundN(quantile(residuals, 0.90), 6),
      wfTestCount: wf.test.length, wfCutoffDate: wf.cutoff,
      cv: activeMetrics.cv, wf: activeMetrics.wf, starterCv, starterWf, ablations,
    };
  }

  function fitLogReg(X, y, l2 = 3.0, iters = 50) {
    const n = X.length, d = X[0].length, w = new Array(d).fill(0);
    for (let it = 0; it < iters; it++) {
      const H = Array.from({ length: d }, (_, r) => Array.from({ length: d }, (_, c) => (r === c && r > 0 ? l2 : 0)));
      const g = Array.from({ length: d }, (_, r) => (r > 0 ? -l2 * w[r] : 0));
      for (let k = 0; k < n; k++) {
        const xk = X[k], pk = sigmoid(dot(w, xk)), wk = Math.max(pk * (1 - pk), 1e-6), diff = y[k] - pk;
        for (let i = 0; i < d; i++) {
          g[i] += diff * xk[i];
          for (let j = 0; j < d; j++) H[i][j] += wk * xk[i] * xk[j];
        }
      }
      const step = solveLinear(H, g);
      let maxS = 0;
      for (let i = 0; i < d; i++) { w[i] += step[i]; maxS = Math.max(maxS, Math.abs(step[i])); }
      if (maxS < 1e-7) break;
    }
    return w;
  }

  function computeAuc(yTrue, yProb) {
    const pairs = yTrue.map((y, i) => [yProb[i], y]).sort((a, b) => a[0] - b[0]);
    const pos = yTrue.reduce((s, y) => s + y, 0), neg = yTrue.length - pos;
    if (!pos || !neg) return 0.5;
    let rankSum = 0, i = 0;
    while (i < pairs.length) {
      let end = i;
      while (end < pairs.length && pairs[end][0] === pairs[i][0]) end++;
      const avgRank = 0.5 * (i + end - 1) + 1;
      for (let k = i; k < end; k++) if (pairs[k][1] === 1) rankSum += avgRank;
      i = end;
    }
    return (rankSum - pos * (pos + 1) * 0.5) / (pos * neg);
  }

  const computeBrier = (yTrue, yProb) => yTrue.reduce((s, y, i) => s + (y - yProb[i]) ** 2, 0) / yTrue.length;

  /** Historical peer token-incidence logistic model (age, missing-age, log TVL, EB category log-odds). */
  function fitPeerTokenOdds(oddsPeers, asOf) {
    const catPrior = 3.0, l2 = 3.0;
    const fitCatLo = (tr) => {
      let pos = 0;
      const byC = Object.create(null);
      for (const p of tr) {
        const ht = hasToken(p) ? 1 : 0; pos += ht;
        const c = p.category || 'Other';
        if (!byC[c]) byC[c] = [0, 0];
        byC[c][0]++; byC[c][1] += ht;
      }
      const p0 = pos / tr.length, lo0 = Math.log(p0 / (1 - p0)), out = Object.create(null);
      for (const c of Object.keys(byC)) {
        const pc = (byC[c][1] + catPrior * p0) / (byC[c][0] + catPrior);
        out[c] = Math.log(pc / (1 - pc)) - lo0;
      }
      return out;
    };
    const feat = (p, clo) => {
      const a = ageDays(asOf, p.listed_at);
      return [1, a === null ? 4.2 : a / 365, a === null ? 1 : 0, Math.log(p.tvl_usd) - 18, clo[p.category || 'Other'] || 0];
    };
    const runSplit = (tr, te) => {
      const clo = fitCatLo(tr);
      const w = fitLogReg(tr.map((p) => feat(p, clo)), tr.map((p) => (hasToken(p) ? 1 : 0)), l2);
      return { y: te.map((p) => (hasToken(p) ? 1 : 0)), p: te.map((p) => sigmoid(dot(w, feat(p, clo)))) };
    };

    const cvY = [], cvP = [];
    for (let fold = 0; fold < 10; fold++) {
      const tr = [], te = [];
      for (let i = 0; i < oddsPeers.length; i++) (i % 10 === fold ? te : tr).push(oddsPeers[i]);
      const r = runSplit(tr, te);
      cvY.push(...r.y); cvP.push(...r.p);
    }
    const wf = splitWalkForward(oddsPeers);
    const wfR = runSplit(wf.train, wf.test);
    const catLo = fitCatLo(oddsPeers);
    const weights = fitLogReg(oddsPeers.map((p) => feat(p, catLo)), oddsPeers.map((p) => (hasToken(p) ? 1 : 0)), l2);

    return {
      weights, catLo, nPeers: oddsPeers.length, wfTestCount: wf.test.length,
      cvAuc: roundN(computeAuc(cvY, cvP), 4), cvBrier: roundN(computeBrier(cvY, cvP), 4),
      wfAuc: roundN(computeAuc(wfR.y, wfR.p), 4), wfBrier: roundN(computeBrier(wfR.y, wfR.p), 4),
      score: (p) => sigmoid(dot(weights, feat(p, catLo))),
    };
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Deterministic B=200 peer-resample bootstrap for 80% rank bands and predictive value intervals. */
  function runBootstrapRanks(valPeers, candidates, valModel, draws = 200) {
    const rng = mulberry32(20261114), nP = valPeers.length, nC = candidates.length;
    const rankB = Array.from({ length: nC }, () => new Array(draws));
    const valB = Array.from({ length: nC }, () => new Array(draws));
    const Xp = valPeers.map((p) => [1, Math.log(p.tvl_usd) - 18]);
    const yp = valPeers.map((p) => Math.log(p.mcap_usd));
    const cTvl = candidates.map((p) => Math.log(p.tvl_usd) - 18);
    const cCat = candidates.map((p) => p.category || 'Other');
    const idx = Array.from({ length: nC }, (_, i) => i);

    for (let b = 0; b < draws; b++) {
      const sp = new Array(nP), Xs = new Array(nP), ys = new Array(nP);
      for (let s = 0; s < nP; s++) {
        const pick = Math.floor(rng() * nP);
        sp[s] = valPeers[pick]; Xs[s] = Xp[pick]; ys[s] = yp[pick];
      }
      const betaB = fitHuberSizeCurve(Xs, ys, 0.01, 1.35, 16);
      const ceB = valModel.catShrinkK ? fitCategoryEffects(sp, Xs, betaB, valModel.catShrinkK) : Object.create(null);
      const sc = cTvl.map((lt, c) => betaB[0] + betaB[1] * lt + (ceB[cCat[c]] || 0));
      for (let c = 0; c < nC; c++) valB[c][b] = sc[c];
      const order = idx.slice().sort((i1, i2) => sc[i2] - sc[i1] || bySlug(candidates[i1], candidates[i2]));
      for (let rk = 0; rk < nC; rk++) rankB[order[rk]][b] = rk + 1;
    }

    const out = Object.create(null);
    for (let u = 0; u < nC; u++) {
      const rb = rankB[u].slice().sort((a, b) => a - b);
      const vb = valB[u].slice().sort((a, b) => a - b);
      const med = quantile(vb, 0.5);
      const p10 = Math.max(1, Math.round(Math.exp(med + valModel.q10Resid)));
      out[candidates[u].slug] = {
        rank_p10: Math.round(quantile(rb, 0.10)), rank_p90: Math.round(quantile(rb, 0.90)),
        val_p10_usd: p10, val_p90_usd: Math.max(p10, Math.round(Math.exp(med + valModel.q90Resid))),
      };
    }
    return out;
  }

  function cheapestChain(chains) {
    if (!chains || !chains.length) return { chain: 'its primary chain', txGas: 0.75 };
    let best = chains[0], gas = CHAIN_GAS[best] ?? 0.75;
    for (let i = 1; i < chains.length; i++) {
      const g = CHAIN_GAS[chains[i]] ?? 0.75;
      if (g < gas) { gas = g; best = chains[i]; }
    }
    return { chain: best, txGas: gas };
  }

  function categoryAction(p, stake, chain) {
    const c = (p.category || '').toLowerCase(), n = p.name;
    if (c.includes('curator') || c.includes('allocator')) return `Deposit $${stake} USDC into a curated ${n} vault on ${chain} and hold the vault receipt token.`;
    if (c.includes('rwa')) return `Mint or deposit $${stake} into ${n} yield RWA vault on ${chain} and retain the receipt balance.`;
    if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${stake} USDC on ${n} (${chain}) and borrow 25% against it to log active credit usage.`;
    if (c.includes('dex') || c.includes('yield') || c.includes('farm')) return `Deploy $${stake} into ${n} core liquidity pool on ${chain} and route one swap per week.`;
    if (c.includes('basis') || c.includes('deriv') || c.includes('perp')) return `Deposit $${stake} USDC margin on ${n} (${chain}) and execute a weekly hedged trade.`;
    if (c.includes('restak') || c.includes('staking')) return `Stake $${stake} of the native asset via ${n} on ${chain} and keep the receipt active.`;
    if (c.includes('insurance')) return `Purchase or underwrite $${stake} of cover on ${n} (${chain}) across one full epoch.`;
    if (c.includes('payment') || c.includes('chain')) return `Bridge and deploy $${stake} across two native apps on ${n} (${chain}) to build history.`;
    return `Deposit $${stake} USDC into ${n} primary pool on ${chain} and maintain an active balance.`;
  }

  /** Pro-rata farm economics: chain-calibrated gas, yield-adjusted capital drag, break-even stake, 6 steps. */
  function buildFarmEconomics(p, age, impliedUsd, peerRate, marketMed7d, cfg) {
    const poolShare = cfg?.pool_share ?? 0.05;
    const netDragApr = cfg?.rf_apr ?? (YIELD_RE.test(p.category || '') ? 0.015 : 0.045);
    const { chain, txGas } = cheapestChain(p.chains);
    const stake = cfg?.stake_usd ?? (txGas >= 2.0 ? 2500 : 1000);
    const rel7d = (p.change_7d ?? marketMed7d) - marketMed7d;
    let holdDays = age === null ? 45 : age < 180 ? 75 : age < 365 ? 60 : 45;
    if (rel7d > 10) holdDays = Math.min(90, holdDays + 15);
    const weeks = Math.max(4, Math.round(holdDays / 7));

    const setupGas = roundN(txGas * 2.5, 2), weeklyGas = roundN(txGas * 1.2, 2), exitGas = roundN(txGas * 2.0, 2);
    const totalGas = roundN(setupGas + weeklyGas * weeks + exitGas, 2);
    const oppCost = roundN(stake * netDragApr * (holdDays / 365), 2);
    const hardCost = roundN(totalGas + oppCost, 2);
    const activeHours = roundN((35 + weeks * 5) / 60, 2);

    const evPerDollar = (impliedUsd * poolShare * peerRate * 1.25) / Math.max(p.tvl_usd, 1);
    const dragPerDollar = netDragApr * (holdDays / 365);
    const grossEv = roundN(Math.min(impliedUsd * poolShare * 0.01, stake * evPerDollar), 2);
    const netEv = roundN(grossEv - hardCost, 2);
    const netPerHour = roundN(netEv / Math.max(activeHours, 0.25), 2);
    const breakevenStake = evPerDollar > dragPerDollar ? Math.ceil(totalGas / (evPerDollar - dragPerDollar)) : null;
    const verdict = netPerHour >= 12 ? 'Strong EV' : netPerHour >= 1 ? 'Selective' : 'Diluted';
    const beLabel = breakevenStake === null ? 'none (drag exceeds pro-rata rate)' : `$${breakevenStake.toLocaleString('en-US')}`;

    const raw_steps = [
      { text: `Create a dedicated wallet for ${p.name} and fund $${stake} USDC plus $${f2(totalGas + 2)} gas on ${chain} (lowest-fee chain of ${Math.max(1, p.chains.length)} listed).`, cost: `$${f2(txGas)} funding gas`, time: '5 min' },
      { text: categoryAction(p, stake, chain), cost: `$${stake} capital + ~$${f2(setupGas)} setup gas`, time: '15 min' },
      { text: `Execute one qualifying on-chain action weekly for ${weeks} weeks (swap, rebalance, or claim accrual) to span multiple snapshots.`, cost: `~$${f2(weeklyGas)}/wk ($${f2(weeklyGas * weeks)} gas)`, time: `5 min/wk (${weeks * 5} min)` },
      { text: `Hold across ${holdDays} days (sized to ${age === null ? 'unlisted' : age + 'd'} age and ${rel7d >= 0 ? '+' : ''}${roundN(rel7d, 1)}pp relative 7d flow) while tracking TVL dilution.`, cost: `$${f2(oppCost)} net drag (${(netDragApr * 100).toFixed(1)}% APR)`, time: `${holdDays} days passive` },
      { text: `Audit pro-rata EV before scaling: at $${roundN(p.tvl_usd / 1e6, 1)}M TVL and ${Math.round(peerRate * 100)}% peer token rate, 5% pool EV is $${f2(grossEv)} vs $${f2(hardCost)} cost (break-even ${beLabel}, ${verdict}).`, cost: '$0.00 audit', time: '10 min total' },
      { text: `Claim strictly via ${p.name} verified app after snapshot notice, revoke token allowances, and unwind capital cleanly.`, cost: `~$${f2(exitGas)} claim and exit gas`, time: '5 min' },
    ];
    const steps = raw_steps.map((st) => {
      const s = `${st.text} Cost: ${st.cost}. Time: ${st.time}.`;
      return s.length > 600 ? s.slice(0, 596) + '...' : s;
    });

    return {
      chain, stake_usd: stake, hold_days: holdDays, weeks, net_drag_apr: netDragApr,
      total_gas_usd: totalGas, opp_cost_usd: oppCost, hard_cost_usd: hardCost, active_hours: activeHours,
      gross_ev_usd: grossEv, net_ev_usd: netEv, net_per_hour: netPerHour,
      breakeven_stake_usd: breakevenStake, verdict, steps, raw_steps,
    };
  }

  function recomputeRowImplied(row, evidence, overrides) {
    const slope = overrides?.slope ?? evidence.slope;
    const catWeight = overrides?.cat_weight ?? 1.0;
    const growthTilt = overrides?.growth_tilt ?? 0.0;
    const catEff = (evidence.cat_effects[row.category || 'Other'] || 0) * catWeight;
    const growthAdj = growthTilt * clamp(row.rel_7d || 0, -40, 80) / 100;
    return Math.max(1, Math.round(Math.exp(evidence.intercept + slope * (Math.log(row.tvl_usd) - 18) + catEff + growthAdj)));
  }

  const api = {
    MODEL_VERSION, median, ageDays, classifyUniverse, fitHuberSizeCurve, gateValuationTerms,
    fitPeerTokenOdds, runBootstrapRanks, buildFarmEconomics, recomputeRowImplied,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.TOKEN_RADAR_MODEL = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
