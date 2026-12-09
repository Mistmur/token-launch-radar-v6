// Peer-calibrated token launch radar model (shared verbatim by main.ts and dashboard/index.html).
// (1) Huber sub-linear TVL curve + EB sector shrinkage (double held-out gated, 119 live non-CEX peers)
// (2) L2 logistic peer token-incidence odds (age, 7d flow, TVL, sector, 422 clean peers).
// Headline implied_value_usd = round(conditional_mcap * peer_token_rate); verified bit-for-bit in browser.
(function (root) {
  'use strict';
  const MODEL_VERSION = 'empirical-huber-v2', DAY_MS = 86_400_000;
  const EXCL_CATS = { Bridge: 'Bridge product', 'Canonical Bridge': 'Canonical bridge', 'Liquid Staking': 'Liquid staking derivative', 'Liquid Restaking': 'Liquid restaking derivative', 'Restaked BTC': 'Restaked BTC wrapper', CEX: 'Centralized exchange' };
  const VERSIONED_RE = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/, WRAPPED_RE = /\b(wrapped|staked|staking)\b/i;
  const EXCH_RE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
  const YIELD_RE = /(lend|rwa|curator|allocator|yield|cdp|basis|restak|staking|farm)/i;
  const CHAIN_GAS = { Solana: .04, Base: .08, Arbitrum: .14, Optimism: .1, Polygon: .05, BSC: .15, Binance: .15, Avalanche: .18, Sui: .03, Aptos: .03, Sonic: .04, Mantle: .06, Ink: .07, Unichain: .07, Monad: .05, Berachain: .08, 'Hyperliquid L1': .05, Stellar: .02, Tron: .35, Flare: .05, Plasma: .06, Katana: .08, Corn: .08, Arc: .08, 'Robinhood Chain': .08, Bittensor: .12, Sei: .04, Scroll: .12, Linea: .12, 'zkSync Era': .12, Blast: .09, Gnosis: .03, Near: .03, Starknet: .1, TON: .06, Bitcoin: 2.5, Ethereum: 5.5 };

  const bySlug = (a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const roundN = (x, d) => { const f = 10 ** d; return Math.round(x * f) / f; };
  const f2 = (x) => x.toFixed(2);
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
  const sigmoid = (z) => (z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z)));
  const hasToken = (p) => p.gecko_id !== null || p.symbol !== null || p.mcap_usd !== null;
  const median = (arr) => { if (!arr.length) return 0; const s = arr.slice().sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) * .5; };
  const quantile = (s, q) => { if (!s.length) return 0; const i = (s.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };
  const ageDays = (asOf, at) => { if (!at) return null; const a = Date.parse(`${asOf}T00:00:00Z`), b = Date.parse(`${at}T00:00:00Z`); return Number.isFinite(a) && Number.isFinite(b) ? Math.max(0, Math.floor((a - b) / DAY_MS)) : null; };

  function splitWalkForward(peers) {
    const dated = peers.filter((p) => p.listed_at !== null).sort((a, b) => (a.listed_at < b.listed_at ? -1 : a.listed_at > b.listed_at ? 1 : bySlug(a, b)));
    const cut = Math.floor(dated.length * .7);
    return { train: peers.filter((p) => p.listed_at === null).concat(dated.slice(0, cut)), test: dated.slice(cut), cutoff: dated[cut]?.listed_at ?? null };
  }
  function runKFold(items, k, fn) {
    for (let f = 0; f < k; f++) { const tr = [], te = []; for (let i = 0; i < items.length; i++) (i % k === f ? te : tr).push(items[i]); fn(tr, te); }
  }
  function exclusionReason(p, wlSet, floorUsd) {
    if (wlSet[p.slug]) return null;
    if (p.category && EXCL_CATS[p.category]) return EXCL_CATS[p.category];
    if (VERSIONED_RE.test(p.name)) return 'Versioned release pool';
    if (WRAPPED_RE.test(p.name)) return 'Wrapped or staked asset';
    if (EXCH_RE.test(p.name)) return 'Exchange-branded product';
    return p.tvl_usd >= floorUsd ? 'Parent sub-product (>= floor, off watchlist)' : null;
  }

  /** Account for 100% of snapshot protocols across four mutually exclusive buckets. */
  function classifyUniverse(snapshot) {
    const wlSet = Object.create(null), reasonCounts = Object.create(null), watchlist = [], early = [], live = [], excluded = [];
    for (const s of snapshot.watchlist) wlSet[s] = true;
    for (const p of snapshot.protocols) {
      if (hasToken(p)) live.push(p);
      else if (wlSet[p.slug]) watchlist.push(p);
      else { const r = exclusionReason(p, wlSet, snapshot.floor_usd); if (r) { excluded.push({ protocol: p, reason: r }); reasonCounts[r] = (reasonCounts[r] || 0) + 1; } else early.push(p); }
    }
    const valPeers = live.filter((p) => p.mcap_usd > 0 && p.tvl_usd > 0 && p.category !== 'CEX').sort(bySlug);
    const rankedCandidates = watchlist.concat(early);
    const cleanLive = live.filter((p) => !(p.category && EXCL_CATS[p.category]) && !VERSIONED_RE.test(p.name) && !WRAPPED_RE.test(p.name) && !EXCH_RE.test(p.name));
    return { wlSet, watchlist, early, rankedCandidates, live, excluded, reasonCounts, valPeers, oddsPeers: cleanLive.concat(rankedCandidates).sort(bySlug) };
  }

  function solveLinear(A,b){const n=b.length,M=A.map((r,i)=>r.concat([b[i]]));for(let c=0;c<n;c++){let p=c;for(let r=c+1;r<n;r++)if(Math.abs(M[r][c])>Math.abs(M[p][c]))p=r;[M[c],M[p]]=[M[p],M[c]];if(Math.abs(M[c][c])<1e-12)continue;for(let r=c+1;r<n;r++){const f=M[r][c]/M[c][c];for(let k=c;k<=n;k++)M[r][k]-=f*M[c][k]}}const x=new Array(n).fill(0);for(let i=n-1;i>=0;i--){let s=M[i][n];for(let j=i+1;j<n;j++)s-=M[i][j]*x[j];x[i]=Math.abs(M[i][i])>1e-12?s/M[i][i]:0}return x}

  /** Huber IRLS regression in log(mcap) space with MAD scale and L2 ridge on slopes. */
  function fitHuberSizeCurve(X,y,l2=.01,delta=1.35,iters=30){const n=X.length,d=X[0].length,w=new Array(n).fill(1);let b=new Array(d).fill(0);for(let it=0;it<iters;it++){const A=Array.from({length:d},(_,r)=>Array.from({length:d},(_,c)=>(r===c&&r>0?l2:0))),v=new Array(d).fill(0);for(let m=0;m<n;m++){const wm=w[m],xm=X[m],ym=y[m];for(let i=0;i<d;i++){v[i]+=wm*xm[i]*ym;for(let j=0;j<d;j++)A[i][j]+=wm*xm[i]*xm[j]}}b=solveLinear(A,v);const ar=X.map((xm,m)=>Math.abs(y[m]-dot(b,xm))),t=delta*Math.max(median(ar)*1.4826,.25);for(let m=0;m<n;m++)w[m]=ar[m]<=t?1:t/ar[m]}return b}

  function fitCategoryEffects(peers,X,beta,k){const by=Object.create(null),out=Object.create(null);for(let i=0;i<peers.length;i++){const c=peers[i].category||'Other';(by[c]||(by[c]=[])).push(clamp(Math.log(peers[i].mcap_usd)-dot(beta,X[i]),-2.5,2.5))}for(const c of Object.keys(by)){const a=by[c];out[c]=roundN((a.length/(a.length+k))*(a.reduce((s,v)=>s+v,0)/a.length),6)}return out}
  const evalErrors=(e)=>{const a=e.map(Math.abs);return{mae:roundN(a.reduce((s,v)=>s+v,0)/e.length,4),rmse:roundN(Math.sqrt(e.reduce((s,x)=>s+x*x,0)/e.length),4),med_factor:roundN(Math.exp(median(a)),2)}};

  /** Double held-out gate (10-fold CV + temporal walk-forward) for conditional MCap terms. */
  function gateValuationTerms(valPeers, asOf, marketMed7d) {
    const wf = splitWalkForward(valPeers);
    const starterLog = (p) => Math.log(Math.max(1, Math.round(p.tvl_usd * .25 * (1 + clamp(p.change_7d ?? 0, -60, 120) / 200) * (.6 + Math.min(ageDays(asOf, p.listed_at) ?? 365, 1095) / 1095 * .4))));
    const starterCv = evalErrors(valPeers.map((p) => Math.log(p.mcap_usd) - starterLog(p)));
    const starterWf = evalErrors(wf.test.map((p) => Math.log(p.mcap_usd) - starterLog(p)));
    function evalSpec(sp) {
      const feat = (p) => { const xs = [1, Math.log(p.tvl_usd) - 18]; if (sp.g) xs.push(clamp((p.change_7d ?? marketMed7d) - marketMed7d, -40, 80) / 100); if (sp.a) xs.push(((ageDays(asOf, p.listed_at) ?? 1277) / 365) - 2); if (sp.c) xs.push(Math.log(1 + p.chains.length) - 1); return xs; };
      const run = (tr, te) => { const Xt = tr.map(feat), yt = tr.map((p) => Math.log(p.mcap_usd)), b = fitHuberSizeCurve(Xt, yt, sp.l2 || .01, 1.35, 30), ce = sp.catK ? fitCategoryEffects(tr, Xt, b, sp.catK) : Object.create(null); return te.map((p) => Math.log(p.mcap_usd) - (dot(b, feat(p)) + (ce[p.category || 'Other'] || 0))); };
      let cvE = []; runKFold(valPeers, 10, (tr, te) => { cvE = cvE.concat(run(tr, te)); });
      return { cv: evalErrors(cvE), wf: evalErrors(run(wf.train, wf.test)) };
    }
    const base = evalSpec({ l2: .01 });
    const cands = [
      { id: 'cat_eb', label: '+ Category EB (k=10)', catK: 10, l2: .01, role: 'Active in conditional MCap' },
      { id: 'rel_7d', label: '+ 7d TVL flow', g: true, l2: 4, role: 'Active in peer odds + farm' },
      { id: 'age_yr', label: '+ Tokenless age', a: true, l2: 4, role: 'Active in peer odds + hold' },
      { id: 'chains', label: '+ Multi-chain count', c: true, l2: 4, role: 'Calibrates farm gas chain' },
    ];
    const ablations = [
      { id: 'starter', label: 'Starter linear (0.25x TVL)', cv: starterCv, wf: starterWf, status: 'baseline', role: 'House benchmark' },
      { id: 'huber_tvl', label: 'Huber TVL size curve', cv: base.cv, wf: base.wf, status: 'kept', role: 'Core power-law curve' },
    ];
    let catShrinkK = 0, active = base;
    for (const c of cands) { const res = evalSpec(c), ok = res.cv.mae < base.cv.mae && res.wf.mae < base.wf.mae; ablations.push({ id: c.id, label: c.label, cv: res.cv, wf: res.wf, status: ok ? 'kept' : 'routed', role: c.role }); if (ok && c.catK) { catShrinkK = c.catK; active = res; } }
    const Xall = valPeers.map((p) => [1, Math.log(p.tvl_usd) - 18]), yall = valPeers.map((p) => Math.log(p.mcap_usd));
    const beta = fitHuberSizeCurve(Xall, yall, .01, 1.35, 30).map((v) => roundN(v, 6));
    const catEffects = catShrinkK ? fitCategoryEffects(valPeers, Xall, beta, catShrinkK) : Object.create(null);
    const residuals = valPeers.map((p, i) => yall[i] - (dot(beta, Xall[i]) + (catEffects[p.category || 'Other'] || 0))).sort((a, b) => a - b);
    return { beta, catEffects, catShrinkK, residuals, q10Resid: roundN(quantile(residuals, .1), 6), q90Resid: roundN(quantile(residuals, .9), 6), wfTestCount: wf.test.length, wfCutoffDate: wf.cutoff, cv: active.cv, wf: active.wf, starterCv, starterWf, ablations };
  }

  function fitLogReg(X,y,l2=3,iters=50){const n=X.length,d=X[0].length,w=new Array(d).fill(0);for(let it=0;it<iters;it++){const H=Array.from({length:d},(_,r)=>Array.from({length:d},(_,c)=>(r===c&&r>0?l2:0))),g=Array.from({length:d},(_,r)=>(r>0?-l2*w[r]:0));for(let k=0;k<n;k++){const xk=X[k],pk=sigmoid(dot(w,xk)),wk=Math.max(pk*(1-pk),1e-6),df=y[k]-pk;for(let i=0;i<d;i++){g[i]+=df*xk[i];for(let j=0;j<d;j++)H[i][j]+=wk*xk[i]*xk[j]}}const st=solveLinear(H,g);let mx=0;for(let i=0;i<d;i++){w[i]+=st[i];mx=Math.max(mx,Math.abs(st[i]))}if(mx<1e-7)break}return w}

  function computeAuc(yT,yP){const ps=yT.map((y,i)=>[yP[i],y]).sort((a,b)=>a[0]-b[0]),pos=yT.reduce((s,y)=>s+y,0),neg=yT.length-pos;if(!pos||!neg)return .5;let rs=0,i=0;while(i<ps.length){let e=i;while(e<ps.length&&ps[e][0]===ps[i][0])e++;const ar=.5*(i+e-1)+1;for(let k=i;k<e;k++)if(ps[k][1]===1)rs+=ar;i=e}return(rs-pos*(pos+1)*.5)/(pos*neg)}
  const computeBrier=(yT,yP)=>yT.reduce((s,y,i)=>s+(y-yP[i])**2,0)/yT.length;
  const oddsFeatures=(p,age,catLo,med7)=>[1,age===null?4.2:age/365,age===null?1:0,Math.log(p.tvl_usd)-18,catLo[p.category||'Other']||0,clamp(p.change_7d??med7,-50,50)/100,p.change_7d!==null&&p.change_7d<-5?1:0];

  /** Historical peer token-incidence logistic model validated by 10-fold CV + walk-forward. */
  function fitPeerTokenOdds(oddsPeers,asOf,med7){const pr=2.5,l2=3,fitC=(tr)=>{let pos=0;const by=Object.create(null),out=Object.create(null);for(const p of tr){const ht=hasToken(p)?1:0;pos+=ht;const c=p.category||'Other';if(!by[c])by[c]=[0,0];by[c][0]++;by[c][1]+=ht}const p0=pos/tr.length,lo0=Math.log(p0/(1-p0));for(const c of Object.keys(by)){const pc=(by[c][1]+pr*p0)/(by[c][0]+pr);out[c]=roundN(Math.log(pc/(1-pc))-lo0,6)}return out};const run=(tr,te)=>{const cl=fitC(tr),w=fitLogReg(tr.map(p=>oddsFeatures(p,ageDays(asOf,p.listed_at),cl,med7)),tr.map(p=>hasToken(p)?1:0),l2);return{y:te.map(p=>hasToken(p)?1:0),p:te.map(p=>sigmoid(dot(w,oddsFeatures(p,ageDays(asOf,p.listed_at),cl,med7))))}};const cvY=[],cvP=[];runKFold(oddsPeers,10,(tr,te)=>{const r=run(tr,te);cvY.push(...r.y);cvP.push(...r.p)});const wf=splitWalkForward(oddsPeers),wfR=run(wf.train,wf.test),catLo=fitC(oddsPeers);const weights=fitLogReg(oddsPeers.map(p=>oddsFeatures(p,ageDays(asOf,p.listed_at),catLo,med7)),oddsPeers.map(p=>hasToken(p)?1:0),l2).map(v=>roundN(v,6));return{weights,catLo,nPeers:oddsPeers.length,wfTestCount:wf.test.length,cvAuc:roundN(computeAuc(cvY,cvP),4),cvBrier:roundN(computeBrier(cvY,cvP),4),wfAuc:roundN(computeAuc(wfR.y,wfR.p),4),wfBrier:roundN(computeBrier(wfR.y,wfR.p),4),score:(p,age)=>sigmoid(dot(weights,oddsFeatures(p,age,catLo,med7)))}}

  function mulberry32(seed){let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)>>>0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296}}

  /** Deterministic B=200 bootstrap over live peers for 80% rank ranges and value intervals. */
  function runBootstrapRanks(valPeers,cands,vm,oddsS,draws=200){const rng=mulberry32(20261114),nP=valPeers.length,nC=cands.length,rB=Array.from({length:nC},()=>new Array(draws)),vB=Array.from({length:nC},()=>new Array(draws)),Xp=valPeers.map(p=>[1,Math.log(p.tvl_usd)-18]),yp=valPeers.map(p=>Math.log(p.mcap_usd)),cT=cands.map(p=>Math.log(p.tvl_usd)-18),cC=cands.map(p=>p.category||'Other'),cO=cands.map(p=>Math.log(Math.max(oddsS[p.slug],.01))),idx=Array.from({length:nC},(_,i)=>i);for(let b=0;b<draws;b++){const sp=new Array(nP),Xs=new Array(nP),ys=new Array(nP);for(let s=0;s<nP;s++){const k=Math.floor(rng()*nP);sp[s]=valPeers[k];Xs[s]=Xp[k];ys[s]=yp[k]}const bB=fitHuberSizeCurve(Xs,ys,.01,1.35,16),ceB=vm.catShrinkK?fitCategoryEffects(sp,Xs,bB,vm.catShrinkK):Object.create(null),sc=cT.map((lt,c)=>bB[0]+bB[1]*lt+(ceB[cC[c]]||0)+cO[c]);for(let c=0;c<nC;c++)vB[c][b]=sc[c];const ord=idx.slice().sort((i1,i2)=>sc[i2]-sc[i1]||bySlug(cands[i1],cands[i2]));for(let rk=0;rk<nC;rk++)rB[ord[rk]][b]=rk+1}const out=Object.create(null);for(let u=0;u<nC;u++){const rb=rB[u].slice().sort((a,b)=>a-b),vb=vB[u].slice().sort((a,b)=>a-b),med=quantile(vb,.5),p10=Math.max(1,Math.round(Math.exp(med+vm.q10Resid)));out[cands[u].slug]={rank_p10:Math.round(quantile(rb,.1)),rank_p90:Math.round(quantile(rb,.9)),val_p10_usd:p10,val_p90_usd:Math.max(p10,Math.round(Math.exp(med+vm.q90Resid)))}}return out}

  function cheapestChain(chains) {
    if (!chains || !chains.length) return { chain: 'its primary chain', txGas: .75 };
    let best = chains[0], gas = CHAIN_GAS[best] ?? .75;
    for (let i = 1; i < chains.length; i++) { const g = CHAIN_GAS[chains[i]] ?? .75; if (g < gas) { gas = g; best = chains[i]; } }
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

  /** Pro-rata farm economics: chain gas, yield-adjusted capital drag, break-even stake, net $/hr, 6 steps. */
  function buildFarmEconomics(p, age, condUsd, peerRate, marketMed7d, cfg) {
    const poolShare = cfg?.pool_share ?? .05, netDragApr = cfg?.rf_apr ?? (YIELD_RE.test(p.category || '') ? .015 : .045);
    const { chain, txGas } = cheapestChain(p.chains), stake = cfg?.stake_usd ?? (txGas >= 2 ? 2500 : 1000);
    const rel7d = (p.change_7d ?? marketMed7d) - marketMed7d;
    let holdDays = age === null ? 45 : age < 180 ? 75 : age < 365 ? 60 : 45;
    if (rel7d > 10) holdDays = Math.min(90, holdDays + 15);
    const weeks = Math.max(4, Math.round(holdDays / 7));
    const setupGas = roundN(txGas * 2.5, 2), weeklyGas = roundN(txGas * 1.2, 2), exitGas = roundN(txGas * 2, 2);
    const totalGas = roundN(setupGas + weeklyGas * weeks + exitGas, 2), oppCost = roundN(stake * netDragApr * (holdDays / 365), 2);
    const hardCost = roundN(totalGas + oppCost, 2), activeHours = roundN((35 + weeks * 5) / 60, 2);
    const expectedVal = condUsd * peerRate, evPerDollar = (expectedVal * poolShare * 1.25) / Math.max(p.tvl_usd, 1), dragPerDollar = netDragApr * (holdDays / 365);
    const grossEv = roundN(Math.min(expectedVal * poolShare * .01, stake * evPerDollar), 2), netEv = roundN(grossEv - hardCost, 2);
    const netPerHour = roundN(netEv / Math.max(activeHours, .25), 2);
    const breakevenStake = evPerDollar > dragPerDollar ? Math.ceil(totalGas / (evPerDollar - dragPerDollar)) : null;
    const verdict = netPerHour >= 12 ? 'Strong EV' : netPerHour >= 1 ? 'Selective' : 'Diluted';
    const beLabel = breakevenStake === null ? 'none (drag exceeds pro-rata rate)' : `$${breakevenStake.toLocaleString('en-US')}`;
    const raw_steps = [
      { text: `Create a dedicated wallet for ${p.name} and fund $${stake} USDC plus $${f2(totalGas + 2)} gas on ${chain} (lowest-fee chain of ${Math.max(1, p.chains.length)} listed).`, cost: `$${f2(txGas)} funding gas`, time: '5 min' },
      { text: categoryAction(p, stake, chain), cost: `$${stake} capital + ~$${f2(setupGas)} setup gas`, time: '15 min' },
      { text: `Execute one qualifying on-chain action weekly for ${weeks} weeks (swap, rebalance, or claim accrual) to span multiple snapshots.`, cost: `~$${f2(weeklyGas)}/wk ($${f2(weeklyGas * weeks)} gas)`, time: `5 min/wk (${weeks * 5} min)` },
      { text: `Hold across ${holdDays} days (sized to ${age === null ? 'unlisted' : age + 'd'} age and ${rel7d >= 0 ? '+' : ''}${roundN(rel7d, 1)}pp relative 7d flow) while tracking TVL dilution.`, cost: `$${f2(oppCost)} net drag (${(netDragApr * 100).toFixed(1)}% APR)`, time: `${holdDays} days passive` },
      { text: `Audit pro-rata EV before scaling: at $${roundN(p.tvl_usd / 1e6, 1)}M TVL and ${Math.round(peerRate * 100)}% peer odds, 5% pool EV is $${f2(grossEv)} vs $${f2(hardCost)} cost (break-even ${beLabel}, ${verdict}).`, cost: '$0.00 audit', time: '10 min total' },
      { text: `Claim strictly via ${p.name} verified app after snapshot notice, revoke token allowances, and unwind capital cleanly.`, cost: `~$${f2(exitGas)} claim and exit gas`, time: '5 min' },
    ];
    const steps = raw_steps.map((st) => { const s = `${st.text} Cost: ${st.cost}. Time: ${st.time}.`; return s.length > 600 ? s.slice(0, 596) + '...' : s; });
    return { chain, stake_usd: stake, hold_days: holdDays, weeks, net_drag_apr: netDragApr, total_gas_usd: totalGas, opp_cost_usd: oppCost, hard_cost_usd: hardCost, active_hours: activeHours, gross_ev_usd: grossEv, net_ev_usd: netEv, net_per_hour: netPerHour, breakeven_stake_usd: breakevenStake, verdict, steps, raw_steps };
  }

  /** Recompute conditional MCap, peer odds, and odds-weighted implied value bit-for-bit in browser. */
  function recomputeRow(row, evidence, marketMed7d, overrides) {
    const slope = overrides?.slope ?? evidence.slope, catW = overrides?.cat_weight ?? 1, gTilt = overrides?.growth_tilt ?? 0, oddsPower = overrides?.odds_power ?? 1;
    const cond = Math.max(1, Math.round(Math.exp(evidence.intercept + slope * (Math.log(row.tvl_usd) - 18) + (evidence.cat_effects[row.category || 'Other'] || 0) * catW + gTilt * clamp(row.rel_7d || 0, -40, 80) / 100)));
    const odds = sigmoid(dot(evidence.odds_weights, oddsFeatures(row, row.age_days, evidence.odds_cat_lo, marketMed7d)));
    return { conditional_value_usd: cond, peer_token_rate: roundN(odds, 4), implied_value_usd: Math.max(1, Math.round(cond * (odds ** oddsPower))) };
  }

  const api = { MODEL_VERSION, median, ageDays, classifyUniverse, fitHuberSizeCurve, gateValuationTerms, fitPeerTokenOdds, runBootstrapRanks, buildFarmEconomics, recomputeRow };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.TOKEN_RADAR_MODEL = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
