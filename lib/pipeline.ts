// Build the entry from exactly the same engine the offline dashboard loads.
import { createRequire } from 'node:module';
const engine = createRequire(import.meta.url)('../dashboard/model.js');
const DRAWS = 200;

type Protocol = {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  symbol: string | null;
  gecko_id: string | null;
  mcap_usd: number | null;
  chains: string[];
};

type Snapshot = {
  as_of: string;
  protocols: Protocol[];
  watchlist: string[];
  floor_usd: number;
};

type Plan = {
  cost: number;
  min: number;
  tx: number;
  gross: number;
  breakStake: number | null;
  unit: number;
  gas: number;
  friction: number;
  carry: number;
  net: number;
  hour: number;
  stake: number;
  pool: number;
  active: number;
  chain: string;
  days: number;
};

type Candidate = Protocol & {
  rank: number;
  implied_value_usd: number;
  cap: number;
  recordRate: number;
  rate: number;
  halfSize: number;
  flat: number | null;
  younger: number | null;
  age: number | null;
  lane: string;
  related: string | null;
  range: number[];
  band: number[];
  top10: number;
  farm: Plan & { verdict: string };
  farm_steps: string[];
};

function indexSnapshot(snapshot: Snapshot) {
  const protocols = new Map<string, Protocol>();
  for (const p of snapshot.protocols) {
    if (!p.slug || protocols.has(p.slug)) throw new Error('Duplicate or blank protocol slug');
    if (!(p.tvl_usd > 0) || !Number.isFinite(p.tvl_usd)) throw new Error('Invalid TVL for ' + p.slug);
    protocols.set(p.slug, p);
  }
  const watch = new Set(snapshot.watchlist);
  if (watch.size !== snapshot.watchlist.length) throw new Error('Duplicate watchlist entry');
  for (const slug of watch) {
    if (!protocols.has(slug)) throw new Error('Unknown watchlist slug ' + slug);
  }
  return { protocols, watch };
}

function verifyMembership(snapshot: Snapshot, model: ReturnType<typeof engine.refit>) {
  const { protocols, watch } = indexSnapshot(snapshot);
  const visited = new Set<string>();
  for (const item of [...model.ranked, ...model.live, ...model.review, ...model.excluded]) {
    const source = protocols.get(item.slug);
    if (!source || visited.has(item.slug)) throw new Error('Overlapping or unknown lane ' + item.slug);
    visited.add(item.slug);
    const token = source.symbol !== null || source.gecko_id !== null || source.mcap_usd !== null;
    if (token !== (item.lane === 'Recorded')) throw new Error('Token lane mismatch ' + item.slug);
    if (watch.has(item.slug) !== (item.lane === 'Watchlist')) throw new Error('Watchlist lane mismatch ' + item.slug);
    if (item.lane === 'Early' && item.related) throw new Error('Live-token family leaked into Early ' + item.slug);
    if ((item.lane === 'Excluded' || item.lane === 'Review') && !item.reason) throw new Error('Missing lane reason ' + item.slug);
  }
  if (visited.size !== protocols.size) throw new Error('Unassigned protocols');
}

function verifySplits(model: ReturnType<typeof engine.refit>) {
  const prefix = (p: Protocol) => p.slug.split('-')[0];
  for (const stage of [model.v, model.r]) {
    for (const [label, partitions] of Object.entries(stage.sp)) {
      const tested = new Set<string>();
      for (const [training, test] of partitions as [Protocol[], Protocol[]][]) {
        const trained = new Set(training.map(prefix));
        if (!training.length || !test.length) throw new Error('Empty model partition');
        for (const p of test) {
          if (trained.has(prefix(p))) throw new Error('Shared test prefix ' + p.slug);
          if (tested.has(p.slug)) throw new Error('Duplicate test case ' + p.slug);
          tested.add(p.slug);
        }
        if (label === 'later') {
          const first = test.map(p => p.listed_at).sort()[0];
          if (!first || training.some(p => !p.listed_at || p.listed_at >= first)) {
            throw new Error('Listing cohorts overlap');
          }
        }
      }
      if (tested.size !== stage[label].n) throw new Error('Inconsistent holdout count');
    }
  }
}

export function buildRadar(snapshot: Snapshot) {
  const fit = engine.refit(snapshot);
  verifyMembership(snapshot, fit);
  verifySplits(fit);
  engine.bootstrap(fit, DRAWS);
  const board: Candidate[] = engine.buildBoard(fit);
  const radar = { snapshot, board, draws: DRAWS };
  return { board, radar };
}

const cents = (dollars: number) => Math.round(dollars * 100);

function planIssue(row: Candidate) {
  const plan = row.farm;
  if (!Array.isArray(row.farm_steps) || row.farm_steps.length !== 8) return 'incomplete route';
  let cost = 0;
  let minutes = 0;
  let transactions = 0;
  for (const step of row.farm_steps) {
    if (step.trim().length < 20 || step.length > 600) return 'invalid step length';
    const parts = step.match(/ · (\d+) tx · \$(\d+\.\d\d) · (\d+) min$/);
    if (!parts) return 'unpriced step';
    transactions += Number(parts[1]);
    cost += cents(Number(parts[2]));
    minutes += Number(parts[3]);
  }
  if (minutes !== plan.min || transactions !== plan.tx) return 'route quantities differ';
  if (cost !== cents(plan.cost)) return 'route expenses differ';
  if (cost !== cents(plan.gas) + cents(plan.carry) + cents(plan.friction)) return 'cost components differ';
  if (cents(plan.gross) - cost !== cents(plan.net)) return 'net mismatch';
  if (cents(plan.net * 60 / minutes) !== cents(plan.hour)) return 'hourly mismatch';
  const hold = (row.age == null ? 56 : row.age < 180 ? 70 : row.age < 365 ? 56 : 42) +
    (/stak|btc|wrapper|insurance|rwa|cedefi|card|otc/i.test(row.category || '') ? 14 : 0);
  if (plan.stake !== (plan.unit >= 2 ? 2500 : 1000) || plan.pool !== 5 || plan.active !== 40 || plan.days !== hold) return 'unexpected scenario';
  const activeValue = row.tvl_usd * plan.active / 100;
  const poolValue = row.implied_value_usd * plan.pool / 100;
  const share = Math.min(0.01, plan.stake / activeValue);
  if (cents(share * poolValue) !== cents(plan.gross)) return 'allocation mismatch';
  if (cents(plan.tx * plan.unit) !== cents(plan.gas)) return 'gas mismatch';
  const spread = poolValue / activeValue - 0.001 - 0.045 * plan.days / 365;
  const stake = spread > 0 ? Math.ceil(plan.gas / spread) : Infinity;
  if (plan.breakStake !== (stake <= 0.01 * activeValue ? stake : null)) return 'invalid break-even stake';
  if (row.chains.length && !row.chains.includes(plan.chain)) return 'network not in snapshot';
  return null;
}

export function verifyBoard(board: Candidate[], snapshot: Snapshot): string | null {
  const { protocols, watch } = indexSnapshot(snapshot);
  if (board.length < 100 || board.length > 4000) return 'board length outside bounds';
  const seen = new Set<string>();
  let previous = Infinity;
  for (const [i, row] of board.entries()) {
    const original = protocols.get(row.slug);
    if (!original || seen.has(row.slug)) return 'duplicate or unknown slug ' + row.slug;
    if (original.name !== row.name || original.tvl_usd !== row.tvl_usd) return 'source mismatch ' + row.slug;
    if (original.symbol !== null || original.gecko_id !== null || original.mcap_usd !== null) {
      return 'ranked token record ' + row.slug;
    }
    if (row.category !== original.category || row.change_7d !== original.change_7d ||
        row.listed_at !== original.listed_at || JSON.stringify(row.chains) !== JSON.stringify(original.chains)) {
      return 'source attributes differ ' + row.slug;
    }
    if ((row.flat == null) !== (original.change_7d == null) || (row.younger == null) !== (row.age == null) ||
        !Number.isSafeInteger(row.halfSize) || row.halfSize < 1 || row.halfSize > row.implied_value_usd) return 'invalid sensitivity ' + row.slug;
    if (row.younger != null && row.younger < row.implied_value_usd) return 'inverted age hazard ' + row.slug;
    if (row.lane !== (watch.has(row.slug) ? 'Watchlist' : 'Early') ||
        (!watch.has(row.slug) && (original.tvl_usd >= snapshot.floor_usd || row.related))) return 'unverified candidate ' + row.slug;
    if (row.related && row.farm.verdict !== 'Verify' && row.farm.verdict !== 'Pause') return 'unflagged parent link ' + row.slug;
    if (row.flat != null && ((row.implied_value_usd - row.flat) * (row.change_7d ?? 0) < 0)) return 'inverted flow ' + row.slug;
    seen.add(row.slug);
    const value = row.implied_value_usd;
    if (!Number.isSafeInteger(value) || value < 1 || value > 1e14) return 'invalid dollars ' + row.slug;
    if (row.rank !== i + 1 || value > previous) return 'incorrect rank ' + row.slug;
    if (!(row.rate > 0 && row.rate <= 1) || !(row.recordRate > 0 && row.recordRate <= 1)) return 'invalid peer rate ' + row.slug;
    if (Math.max(1, Math.round(row.rate * row.cap)) !== value) return 'pricing mismatch ' + row.slug;
    if (row.range.length !== 2 || row.range[0] < 1 || row.range[1] > board.length ||
        row.range[1] < row.range[0]) return 'invalid rank band ' + row.slug;
    if (!(row.top10 >= 0 && row.top10 <= 1)) return 'invalid rank frequency ' + row.slug;
    if (row.band.length !== 4 || row.band.some((v,j) => !Number.isFinite(v) || (j && v < row.band[j-1]))) {
      return 'invalid value band ' + row.slug;
    }
    const problem = planIssue(row);
    if (problem) return problem + ' for ' + row.slug;
    previous = value;
  }
  if (board[0].implied_value_usd === previous) return 'no variation';
  for (const slug of watch) if (!seen.has(slug)) return 'missing watchlist slug ' + slug;
  return null;
}
