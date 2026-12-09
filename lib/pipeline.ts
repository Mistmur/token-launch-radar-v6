// Node-side radar pipeline: orchestrates dashboard/model.js on /input/snapshot.json
// to produce board.json and data.js, and runs strict pre-output gate verification.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const model = require('../dashboard/model.js');

const bySlug = (a: { slug: string }, b: { slug: string }) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);
const roundN = (x: number, d: number) => { const f = 10 ** d; return Math.round(x * f) / f; };

export function buildRadar(snapshot: any) {
  const u = model.classifyUniverse(snapshot);
  const marketMed7d = roundN(model.median(snapshot.protocols.filter((p: any) => p.change_7d !== null).map((p: any) => p.change_7d)), 2);
  const valModel = model.gateValuationTerms(u.valPeers, snapshot.as_of, marketMed7d);
  const oddsModel = model.fitPeerTokenOdds(u.oddsPeers, snapshot.as_of, marketMed7d);

  const evSnap = {
    intercept: valModel.beta[0],
    slope: valModel.beta[1],
    cat_effects: valModel.catEffects,
    odds_weights: oddsModel.weights,
    odds_cat_lo: oddsModel.catLo,
  };

  const oddsBySlug: Record<string, number> = Object.create(null);
  for (const p of u.rankedCandidates) {
    const a = model.ageDays(snapshot.as_of, p.listed_at);
    oddsBySlug[p.slug] = oddsModel.score(p, a);
  }
  const boot = model.runBootstrapRanks(u.valPeers, u.rankedCandidates, valModel, oddsBySlug, 200);

  const scored = u.rankedCandidates.map((p: any) => {
    const age_days = model.ageDays(snapshot.as_of, p.listed_at);
    const rel_7d = roundN((p.change_7d ?? marketMed7d) - marketMed7d, 2);
    const cat_effect = valModel.catEffects[p.category || 'Other'] || 0;
    const rc = model.recomputeRow({ tvl_usd: p.tvl_usd, category: p.category, change_7d: p.change_7d, rel_7d, age_days }, evSnap, marketMed7d, null);
    const farm = model.buildFarmEconomics(p, age_days, rc.conditional_value_usd, rc.peer_token_rate, marketMed7d, null);
    return {
      p, in_watchlist: Boolean(u.wlSet[p.slug]), age_days, rel_7d, cat_effect,
      conditional_value_usd: rc.conditional_value_usd,
      peer_token_rate: rc.peer_token_rate,
      implied_value_usd: rc.implied_value_usd,
      ...boot[p.slug],
      farm,
    };
  }).sort((a: any, b: any) => b.implied_value_usd - a.implied_value_usd || bySlug(a.p, b.p));

  const board = scored.map((s: any, i: number) => ({
    rank: i + 1, ...s.p, rel_7d: s.rel_7d, in_watchlist: s.in_watchlist, token_status: 'pre-token',
    age_days: s.age_days,
    conditional_value_usd: s.conditional_value_usd,
    peer_token_rate: s.peer_token_rate,
    implied_value_usd: s.implied_value_usd,
    val_p10_usd: s.val_p10_usd,
    val_p90_usd: s.val_p90_usd,
    rank_p10: s.rank_p10,
    rank_p90: s.rank_p90,
    cat_effect: s.cat_effect,
    farm_economics: {
      chain: s.farm.chain, stake_usd: s.farm.stake_usd, hold_days: s.farm.hold_days,
      total_gas_usd: s.farm.total_gas_usd, opp_cost_usd: s.farm.opp_cost_usd,
      hard_cost_usd: s.farm.hard_cost_usd, active_hours: s.farm.active_hours,
      gross_ev_usd: s.farm.gross_ev_usd, net_ev_usd: s.farm.net_ev_usd,
      net_per_hour: s.farm.net_per_hour, breakeven_stake_usd: s.farm.breakeven_stake_usd, verdict: s.farm.verdict,
    },
    farm_steps: s.farm.steps,
  }));

  const liveRows = u.live.slice()
    .sort((a: any, b: any) => (b.mcap_usd || 0) - (a.mcap_usd || 0) || b.tvl_usd - a.tvl_usd || bySlug(a, b))
    .map((p: any) => ({
      slug: p.slug, name: p.name, category: p.category, chains: p.chains, tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd, change_7d: p.change_7d, symbol: p.symbol, listed_at: p.listed_at,
      ratio: p.mcap_usd && p.tvl_usd > 0 ? roundN(p.mcap_usd / p.tvl_usd, 3) : null,
    }));

  const excludedRows = u.excluded.slice()
    .sort((a: any, b: any) => b.protocol.tvl_usd - a.protocol.tvl_usd || bySlug(a.protocol, b.protocol))
    .map((e: any) => ({
      slug: e.protocol.slug, name: e.protocol.name, category: e.protocol.category,
      chains: e.protocol.chains, tvl_usd: e.protocol.tvl_usd, change_7d: e.protocol.change_7d, reason: e.reason,
    }));

  const radar = {
    as_of: snapshot.as_of, source: snapshot.source, floor_usd: snapshot.floor_usd,
    model_version: model.MODEL_VERSION, market_med_7d: marketMed7d,
    accounting: {
      total_protocols: snapshot.protocols.length, watchlist_total: snapshot.watchlist.length,
      watchlist_covered: u.watchlist.length, early_clean: u.early.length, ranked_total: board.length,
      live_total: liveRows.length, live_with_mcap: u.valPeers.length,
      excluded_total: excludedRows.length, reason_counts: u.reasonCounts,
    },
    evidence: {
      intercept: valModel.beta[0], slope: valModel.beta[1], huber_delta: valModel.huberDelta, cat_shrink_k: valModel.catShrinkK,
      cat_effects: valModel.catEffects, q10_resid: valModel.q10Resid, q90_resid: valModel.q90Resid,
      val_cv: valModel.cv, val_wf: valModel.wf, val_wf_n: valModel.wfTestCount, val_wf_cutoff: valModel.wfCutoffDate,
      val_placebo_pass: valModel.placeboPass,
      starter_cv: valModel.starterCv, starter_wf: valModel.starterWf, ablations: valModel.ablations,
      odds_n: oddsModel.nPeers, odds_weights: oddsModel.weights, odds_cat_lo: oddsModel.catLo,
      odds_cv_auc: oddsModel.cvAuc, odds_cv_brier: oddsModel.cvBrier, odds_cv_ece: oddsModel.cvEce,
      odds_wf_auc: oddsModel.wfAuc, odds_wf_brier: oddsModel.wfBrier, odds_wf_n: oddsModel.wfTestCount,
      odds_placebo_auc: oddsModel.placeboAuc, odds_placebo_brier: oddsModel.placeboBrier,
      odds_ablations: oddsModel.oddsAblations,
      bootstrap_draws: 200,
    },
    scatter: u.valPeers.map((p: any) => ({ s: p.slug, n: p.name, c: p.category || 'Other', t: p.tvl_usd, m: p.mcap_usd })),
    rows: board.map((r: any) => ({
      rank: r.rank, slug: r.slug, name: r.name, category: r.category, chains: r.chains,
      tvl_usd: r.tvl_usd, change_7d: r.change_7d, rel_7d: r.rel_7d, listed_at: r.listed_at,
      age_days: r.age_days, in_watchlist: r.in_watchlist,
      conditional_value_usd: r.conditional_value_usd,
      peer_token_rate: r.peer_token_rate,
      implied_value_usd: r.implied_value_usd,
      val_p10_usd: r.val_p10_usd, val_p90_usd: r.val_p90_usd, rank_p10: r.rank_p10, rank_p90: r.rank_p90,
      cat_effect: r.cat_effect, farm: r.farm_economics,
    })),
    live: liveRows,
    excluded: excludedRows,
  };
  return { board, radar };
}

export function verifyBoard(board: any[], snapshot: any): string | null {
  if (board.length < 100 || board.length > 4000) return `row count ${board.length} outside 100..4000`;
  const known = Object.create(null);
  for (const p of snapshot.protocols) known[p.slug] = true;
  const seen = Object.create(null);
  const distinct = Object.create(null);
  let prev = Infinity;
  for (let j = 0; j < board.length; j++) {
    const r = board[j];
    if (!known[r.slug] || seen[r.slug] || r.rank !== j + 1) return `invalid row at ${j}: ${r.slug}`;
    seen[r.slug] = true;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd < 1 || r.implied_value_usd > 1e14) return `bad value ${r.slug}`;
    if (r.implied_value_usd > prev) return `non-monotonic at ${r.rank}`;
    prev = r.implied_value_usd;
    distinct[r.implied_value_usd] = true;
    if (!Array.isArray(r.farm_steps) || r.farm_steps.length < 3 || r.farm_steps.length > 12) return `bad steps ${r.slug}`;
    for (const st of r.farm_steps) {
      if (st.trim().length < 20 || st.trim().length > 600) return `step length ${r.slug}`;
    }
  }
  if (Object.keys(distinct).length < 2) return 'identical implied values';
  for (const s of snapshot.watchlist) if (!seen[s]) return `missing watchlist ${s}`;
  return null;
}
