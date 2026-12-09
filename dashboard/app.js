// Interactive Token Launch Radar UI. Reads window.RADAR (from ../data.js) and verifies parity
// directly against window.TOKEN_RADAR_MODEL (from model.js). Zero external requests.
(function () {
  'use strict';

  const DATA = window.RADAR, MODEL = window.TOKEN_RADAR_MODEL;
  if (!DATA || !MODEL) return;
  const root = document.getElementById('app'), EV = DATA.evidence, ACC = DATA.accounting;

  const state = {
    tab: 'pre-token', q: '', category: 'all', verdict: 'all', sort: 'implied', dir: -1,
    selected: null, sandboxOpen: false, slope: EV.slope, catWeight: 1.0, growthTilt: 0.0, stakeUsd: 1000, poolShare: 0.05,
  };

  function fmtUsd(n) {
    if (n === null || n === undefined || !Number.isFinite(n)) return 'n/a';
    const abs = Math.abs(n), sign = n < 0 ? '-' : '';
    if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
    if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
    return `${sign}$${abs.toFixed(abs >= 100 ? 0 : 2)}`;
  }

  const fmtPct = (n) => (n === null || n === undefined || !Number.isFinite(n) ? 'n/a' : `${n > 0 ? '+' : ''}${n.toFixed(1)}%`);
  const fmtAge = (d) => (d === null || d === undefined ? 'unlisted' : d >= 365 ? `${(d / 365).toFixed(1)}y` : `${d}d`);

  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'html') node.innerHTML = v;
        else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, String(v));
      }
    }
    for (const ch of children.flat()) {
      if (ch === null || ch === undefined || ch === false) continue;
      node.appendChild(typeof ch === 'string' ? document.createTextNode(ch) : ch);
    }
    return node;
  }

  function verifyClientParity() {
    let matched = 0;
    for (const r of DATA.rows) if (MODEL.recomputeRowImplied(r, EV, null) === r.implied_value_usd) matched++;
    const reconciled = ACC.ranked_total + ACC.live_total + ACC.excluded_total === ACC.total_protocols;
    return { matched, total: DATA.rows.length, ok: matched === DATA.rows.length && reconciled };
  }
  const PARITY = verifyClientParity();

  const isSandboxModified = () =>
    Math.abs(state.slope - EV.slope) > 0.001 || Math.abs(state.catWeight - 1) > 0.001 ||
    Math.abs(state.growthTilt) > 0.001 || state.stakeUsd !== 1000 || Math.abs(state.poolShare - 0.05) > 0.001;

  function activePreTokenRows() {
    if (!isSandboxModified()) return DATA.rows;
    const ov = { slope: state.slope, cat_weight: state.catWeight, growth_tilt: state.growthTilt };
    const cfg = { stake_usd: state.stakeUsd, pool_share: state.poolShare };
    return DATA.rows.map((r) => {
      const implied = MODEL.recomputeRowImplied(r, EV, ov);
      const scale = implied / Math.max(r.implied_value_usd, 1);
      return {
        ...r, implied_value_usd: implied,
        val_p10_usd: Math.max(1, Math.round(r.val_p10_usd * scale)),
        val_p90_usd: Math.max(1, Math.round(r.val_p90_usd * scale)),
        farm: MODEL.buildFarmEconomics(r, r.age_days, implied, r.peer_token_rate, DATA.market_med_7d, cfg),
      };
    }).sort((a, b) => b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : 1))
      .map((r, i) => ({ ...r, rank: i + 1 }));
  }

  function readHash() {
    const p = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    if (p.get('tab')) state.tab = p.get('tab');
    if (p.get('q')) state.q = p.get('q');
    if (p.get('category')) state.category = p.get('category');
    if (p.get('verdict')) state.verdict = p.get('verdict');
    if (p.get('sort')) state.sort = p.get('sort');
    if (p.get('dir')) state.dir = Number(p.get('dir')) >= 0 ? 1 : -1;
    if (p.get('p')) state.selected = p.get('p');
    if (p.get('sandbox') === '1') state.sandboxOpen = true;
  }

  function writeHash() {
    const p = new URLSearchParams();
    if (state.tab !== 'pre-token') p.set('tab', state.tab);
    if (state.q) p.set('q', state.q);
    if (state.category !== 'all') p.set('category', state.category);
    if (state.verdict !== 'all') p.set('verdict', state.verdict);
    if (state.sort !== 'implied') p.set('sort', state.sort);
    if (state.dir !== -1) p.set('dir', String(state.dir));
    if (state.selected) p.set('p', state.selected);
    const s = p.toString();
    window.history.replaceState(null, '', s ? `#${s}` : `${window.location.pathname}${window.location.search}`);
  }

  /** Inline SVG log-log scatter of 119 live peers comparing Huber fit vs Starter linear curve. */
  function buildScatterSvg() {
    const W = 540, H = 138, pL = 42, pR = 12, pT = 10, pB = 22, minX = 6.6, maxX = 10.6, minY = 4.6, maxY = 10.6;
    const sx = (lx) => pL + ((lx - minX) / (maxX - minX)) * (W - pL - pR);
    const sy = (ly) => H - pB - ((ly - minY) / (maxY - minY)) * (H - pT - pB);
    const ln10 = Math.LN10;
    const hY = (lx, d = 0) => (EV.intercept + EV.slope * (lx * ln10 - 18) + d) / ln10;
    const xs = [6.7, 7.5, 8.5, 9.5, 10.45];

    const poly = xs.map((x) => `${sx(x).toFixed(1)},${sy(Math.min(maxY, hY(x, EV.q90_resid))).toFixed(1)}`)
      .concat(xs.slice().reverse().map((x) => `${sx(x).toFixed(1)},${sy(Math.max(minY, hY(x, EV.q10_resid))).toFixed(1)}`)).join(' ');
    const hLine = xs.map((x) => `${sx(x).toFixed(1)},${sy(hY(x)).toFixed(1)}`).join(' ');
    const sLine = [6.7, 10.45].map((x) => `${sx(x).toFixed(1)},${sy(Math.min(maxY, Math.log10(0.22) + x)).toFixed(1)}`).join(' ');

    const gx = [7, 8, 9, 10].map((v) => {
      const x = sx(v).toFixed(1), lbl = v === 7 ? '$10M' : v === 8 ? '$100M' : v === 9 ? '$1B' : '$10B';
      return `<line x1="${x}" y1="${pT}" x2="${x}" y2="${H - pB}" stroke="#edf1f7"/><text x="${x}" y="${H - 6}" text-anchor="middle" fill="#64748b" font-size="10" font-family="Consolas,monospace">${lbl}</text>`;
    }).join('');
    const gy = [6, 8, 10].map((v) => {
      const y = sy(v).toFixed(1), lbl = v === 6 ? '$1M' : v === 8 ? '$100M' : '$10B';
      return `<line x1="${pL}" y1="${y}" x2="${W - pR}" y2="${y}" stroke="#edf1f7"/><text x="${pL - 5}" y="${Number(y) + 3}" text-anchor="end" fill="#64748b" font-size="10" font-family="Consolas,monospace">${lbl}</text>`;
    }).join('');
    const dots = DATA.scatter.map((pt) =>
      `<circle cx="${sx(Math.min(maxX, Math.max(minX, Math.log10(pt.t)))).toFixed(1)}" cy="${sy(Math.min(maxY, Math.max(minY, Math.log10(pt.m)))).toFixed(1)}" r="2.3" fill="#64748b" fill-opacity="0.52"/>`,
    ).join('');
    const topPts = DATA.rows.slice(0, 6).map((r) =>
      `<circle cx="${sx(Math.min(maxX, Math.log10(r.tvl_usd))).toFixed(1)}" cy="${sy(Math.min(maxY, Math.log10(r.implied_value_usd))).toFixed(1)}" r="3.3" fill="#b45309" stroke="#fff" stroke-width="1"/>`,
    ).join('');

    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Log-log scatter of 119 live peers vs Huber curve and linear baseline">${gx}${gy}<polygon points="${poly}" fill="#1e40af" fill-opacity="0.09"/>${dots}<polyline points="${sLine}" fill="none" stroke="#b91c1c" stroke-width="1.3" stroke-dasharray="4 3"/><polyline points="${hLine}" fill="none" stroke="#1e40af" stroke-width="2"/>${topPts}</svg>`;
  }

  function renderEvidence() {
    const abRows = EV.ablations.map((a) => {
      const cls = a.status === 'kept' ? 'tag-strong' : a.status === 'baseline' ? 'tag-live' : 'tag-dil';
      return el('tr', null,
        el('td', { text: a.label }),
        el('td', { class: 'num', text: `${a.cv.mae.toFixed(3)} (${a.cv.med_factor}x)` }),
        el('td', { class: 'num', text: `${a.wf.mae.toFixed(3)} (${a.wf.med_factor}x)` }),
        el('td', null, el('span', { class: `tag ${cls}`, text: a.status.toUpperCase() })),
        el('td', { text: a.role }),
      );
    });
    const left = el('section', { class: 'panel panel-pad' },
      el('div', { class: 'panel-head' },
        el('h2', { text: 'Double Held-Out Term Gate (10-Fold CV + Walk-Forward)' }),
        el('span', { class: 'panel-note', text: `n=${ACC.live_with_mcap} peers | WF n=${EV.val_wf_n} (>= ${EV.val_wf_cutoff})` }),
      ),
      el('table', { class: 'mini-table' },
        el('thead', null, el('tr', null, el('th', { text: 'Specification' }), el('th', { class: 'num', text: '10-Fold CV' }), el('th', { class: 'num', text: 'Walk-Fwd' }), el('th', { text: 'Gate' }), el('th', { text: 'Role' }))),
        el('tbody', null, abRows),
      ),
      el('div', { class: 'odds-bar' },
        el('span', null, el('strong', { text: 'Peer Token Odds (L2 Logistic): ' }), `CV AUC ${EV.odds_cv_auc.toFixed(3)} (Brier ${EV.odds_cv_brier.toFixed(3)}) | WF AUC ${EV.odds_wf_auc.toFixed(3)} (Brier ${EV.odds_wf_brier.toFixed(3)}) on n=${EV.odds_n}`),
        el('span', { class: 'mono', text: `B=${EV.bootstrap_draws} bootstrap` }),
      ),
    );
    const right = el('section', { class: 'panel panel-pad' },
      el('div', { class: 'panel-head' },
        el('h2', { text: `Empirical Size Curve: MCap ~ TVL^${EV.slope.toFixed(2)}` }),
        el('span', { class: 'panel-note', text: `Market 7d median: ${fmtPct(DATA.market_med_7d)}` }),
      ),
      el('div', { class: 'scatter-wrap', html: buildScatterSvg() }),
      el('div', { class: 'legend-row' },
        el('span', { class: 'dot-key' }, el('span', { class: 'swatch', style: 'background:#1e40af' }), `Huber (${EV.val_wf.med_factor}x WF)`),
        el('span', { class: 'dot-key' }, el('span', { class: 'swatch', style: 'background:#b91c1c' }), `Starter (${EV.starter_wf.med_factor}x WF)`),
        el('span', { class: 'dot-key' }, el('span', { class: 'swatch', style: 'background:#b45309;height:6px;width:6px;border-radius:50%' }), 'Top-6 WL'),
        el('span', { class: 'dot-key' }, el('span', { class: 'swatch', style: 'background:#64748b;height:6px;width:6px;border-radius:50%' }), '119 live peers'),
      ),
    );
    return el('div', { class: 'evidence-grid' }, left, right);
  }

  function filteredPreToken() {
    const q = state.q.trim().toLowerCase(), key = state.sort;
    return activePreTokenRows().filter((r) => {
      if (state.tab === 'watchlist' && !r.in_watchlist) return false;
      if (state.tab === 'early' && r.in_watchlist) return false;
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.verdict !== 'all' && r.farm.verdict !== state.verdict) return false;
      return !q || `${r.name} ${r.slug} ${r.category || ''} ${r.chains.join(' ')} ${r.farm.chain}`.toLowerCase().includes(q);
    }).sort((a, b) => {
      const av = key === 'name' ? a.name.toLowerCase() : key === 'tvl' ? a.tvl_usd : key === 'growth' ? (a.change_7d ?? -Infinity)
        : key === 'age' ? (a.age_days ?? Infinity) : key === 'odds' ? a.peer_token_rate : key === 'farm' ? a.farm.net_per_hour : a.implied_value_usd;
      const bv = key === 'name' ? b.name.toLowerCase() : key === 'tvl' ? b.tvl_usd : key === 'growth' ? (b.change_7d ?? -Infinity)
        : key === 'age' ? (b.age_days ?? Infinity) : key === 'odds' ? b.peer_token_rate : key === 'farm' ? b.farm.net_per_hour : b.implied_value_usd;
      return av < bv ? -state.dir : av > bv ? state.dir : (a.slug < b.slug ? -1 : 1);
    });
  }

  function renderControls() {
    const cats = Array.from(new Set(DATA.rows.map((r) => r.category || 'Other'))).sort();
    const tabs = [
      ['pre-token', `Pre-token (${ACC.ranked_total})`], ['watchlist', `Watchlist (${ACC.watchlist_covered})`],
      ['early', `Early <$50M (${ACC.early_clean})`], ['live', `Live Peers (${ACC.live_total})`], ['excluded', `Excluded Audit (${ACC.excluded_total})`],
    ];
    const search = el('input', { type: 'search', class: 'input', id: 'q', value: state.q, placeholder: 'Search name, category, chain', 'aria-label': 'Search protocols' });
    search.addEventListener('input', () => { state.q = search.value; writeHash(); render(); });
    const catSel = el('select', { class: 'select', id: 'cat', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      cats.map((c) => el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null })),
    );
    catSel.addEventListener('change', () => { state.category = catSel.value; writeHash(); render(); });
    const verdSel = el('select', { class: 'select', id: 'verdict', 'aria-label': 'Filter by farm verdict' },
      el('option', { value: 'all', text: 'All farm verdicts' }),
      ['Strong EV', 'Selective', 'Diluted'].map((v) => el('option', { value: v, text: v, selected: v === state.verdict ? 'selected' : null })),
    );
    verdSel.addEventListener('change', () => { state.verdict = verdSel.value; writeHash(); render(); });
    const isPre = state.tab !== 'live' && state.tab !== 'excluded';
    return el('div', { class: 'controls' },
      el('div', { class: 'tabs', role: 'tablist' }, tabs.map(([id, lbl]) =>
        el('button', { type: 'button', class: 'tab-btn', 'aria-pressed': state.tab === id ? 'true' : 'false', text: lbl, onclick: () => { state.tab = id; writeHash(); render(); } }),
      )),
      el('div', { class: 'filter-group' },
        search, isPre ? catSel : null, isPre ? verdSel : null,
        isPre ? el('button', { type: 'button', class: `btn${state.sandboxOpen || isSandboxModified() ? ' active' : ''}`, text: isSandboxModified() ? 'Sandbox (Active)' : 'Model Sandbox', onclick: () => { state.sandboxOpen = !state.sandboxOpen; render(); } }) : null,
      ),
    );
  }

  function renderSandbox() {
    if (!state.sandboxOpen) return null;
    const rng = (lbl, txt, min, max, step, val, fn) => el('div', { class: 'sb-field' },
      el('label', null, el('span', { text: lbl }), el('span', { class: 'mono', text: txt })),
      el('input', { type: 'range', min, max, step, value: val, oninput: (e) => { fn(Number(e.target.value)); render(); } }),
    );
    return el('div', { class: 'sandbox' },
      rng('TVL Exponent (beta)', state.slope.toFixed(2), 0.30, 0.85, 0.01, state.slope, (v) => { state.slope = v; }),
      rng('Category EB Weight', `${Math.round(state.catWeight * 100)}%`, 0, 1.5, 0.1, state.catWeight, (v) => { state.catWeight = v; }),
      rng('Optional 7d Tilt', state.growthTilt.toFixed(2), 0, 0.6, 0.05, state.growthTilt, (v) => { state.growthTilt = v; }),
      rng('Farm Stake (USD)', fmtUsd(state.stakeUsd), 250, 10000, 250, state.stakeUsd, (v) => { state.stakeUsd = v; }),
      el('button', { type: 'button', class: 'btn', text: 'Reset Fit', onclick: () => { state.slope = EV.slope; state.catWeight = 1; state.growthTilt = 0; state.stakeUsd = 1000; state.poolShare = 0.05; render(); } }),
    );
  }

  function sortTh(key, label, isNum) {
    const active = state.sort === key;
    return el('th', { scope: 'col', class: isNum ? 'num' : null },
      el('button', {
        type: 'button', class: `sort-btn${active ? ' is-sorted' : ''}`, text: label + (active ? (state.dir < 0 ? ' v' : ' ^') : ''),
        onclick: () => { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = key === 'name' || key === 'age' ? 1 : -1; } writeHash(); render(); },
      }),
    );
  }

  function renderPreTokenTable() {
    const list = filteredPreToken();
    const filtered = state.tab !== 'pre-token' || state.q || state.category !== 'all' || state.verdict !== 'all' || isSandboxModified();
    const activeBar = filtered ? el('div', { class: 'active-bar' },
      el('div', { class: 'chip-list' },
        el('strong', { text: `${list.length} matching rows` }),
        state.tab === 'watchlist' ? el('span', { class: 'chip', text: 'Watchlist >=$50M' }) : null,
        state.tab === 'early' ? el('span', { class: 'chip', text: 'Early <$50M' }) : null,
        state.category !== 'all' ? el('span', { class: 'chip', text: `Category: ${state.category}` }) : null,
        state.verdict !== 'all' ? el('span', { class: 'chip', text: `Farm: ${state.verdict}` }) : null,
        state.q ? el('span', { class: 'chip', text: `Query: "${state.q}"` }) : null,
      ),
      el('div', { class: 'chip-list' },
        el('span', { class: 'mono', text: `TVL ${fmtUsd(list.reduce((s, r) => s + r.tvl_usd, 0))} | Strong EV: ${list.filter((r) => r.farm.verdict === 'Strong EV').length} | Selective: ${list.filter((r) => r.farm.verdict === 'Selective').length}` }),
        el('button', { type: 'button', class: 'btn', text: 'Reset', onclick: () => { state.tab = 'pre-token'; state.q = ''; state.category = 'all'; state.verdict = 'all'; state.sort = 'implied'; state.dir = -1; writeHash(); render(); } }),
      ),
    ) : null;

    if (!list.length) return el('div', { class: 'panel' }, activeBar, el('div', { class: 'empty-state' }, el('p', { text: 'No pre-token protocols match the current filters.' })));

    const maxLog = Math.log(Math.max(...list.map((r) => r.implied_value_usd), 2));
    const minLog = Math.log(Math.min(...list.map((r) => r.implied_value_usd), 1));
    const span = Math.max(maxLog - minLog, 0.5);

    const tbody = el('tbody', null, list.map((r) => {
      const barW = Math.max(8, Math.round(((Math.log(r.implied_value_usd) - minLog) / span) * 100));
      const vCls = r.farm.verdict === 'Strong EV' ? 'tag-strong' : r.farm.verdict === 'Selective' ? 'tag-sel' : 'tag-dil';
      return el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false', tabindex: '0',
        onclick: () => { state.selected = r.slug; writeHash(); render(); },
        onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); state.selected = r.slug; writeHash(); render(); } },
      },
        el('td', { class: 'rank-cell' }, `#${r.rank}`, el('span', { class: 'rank-band', text: `${r.rank_p10}-${r.rank_p90}` })),
        el('td', null,
          el('div', { class: 'proto-name' }, r.name, el('span', { class: `tag ${r.in_watchlist ? 'tag-wl' : 'tag-early'}`, text: r.in_watchlist ? 'WL' : 'Early' })),
          el('div', { class: 'proto-sub', text: `${r.category || 'Other'} | ${r.chains.slice(0, 3).join(', ')}${r.chains.length > 3 ? ` +${r.chains.length - 3}` : ''}` }),
        ),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num' }, el('span', { class: r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg', text: fmtPct(r.change_7d) }), el('span', { class: 'rank-band', text: `rel ${r.rel_7d >= 0 ? '+' : ''}${r.rel_7d.toFixed(1)}pp` })),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'odds-cell' }, el('span', { class: 'mono', text: `${Math.round(r.peer_token_rate * 100)}%` }), el('div', { class: 'odds-track' }, el('i', { style: `width:${Math.round(r.peer_token_rate * 100)}%` })))),
        el('td', null, el('div', { class: 'val-cell' },
          el('div', { class: 'val-top' }, el('div', { class: 'val-bar' }, el('i', { style: `width:${barW}%` })), el('strong', { class: 'mono', text: fmtUsd(r.implied_value_usd) })),
          el('span', { class: 'val-range', text: `${fmtUsd(r.val_p10_usd)} to ${fmtUsd(r.val_p90_usd)}` }),
        )),
        el('td', null, el('div', { class: 'farm-cell' },
          el('span', { class: `mono ${r.farm.net_per_hour >= 1 ? 'pos' : 'neg'}`, text: `${r.farm.net_per_hour >= 0 ? '+' : ''}$${r.farm.net_per_hour.toFixed(1)}/hr` }),
          el('span', { class: `tag ${vCls}`, text: r.farm.verdict }),
        )),
      );
    }));

    return el('div', { class: 'panel' }, activeBar, el('div', { class: 'table-wrap' },
      el('table', { class: 'board' },
        el('thead', null, el('tr', null,
          sortTh('implied', 'Rank (80%)', false), sortTh('name', 'Protocol & Category', false),
          sortTh('tvl', 'TVL', true), sortTh('growth', '7d / Rel', true), sortTh('age', 'Age', true),
          sortTh('odds', 'Peer Odds', true), sortTh('implied', 'Implied Value (P10-P90)', true), sortTh('farm', 'Farm EV / hr', true),
        )),
        tbody,
      ),
    ));
  }

  function renderLiveTable() {
    const q = state.q.trim().toLowerCase();
    const list = DATA.live.filter((r) => !q || `${r.name} ${r.symbol || ''} ${r.category || ''} ${r.chains.join(' ')}`.toLowerCase().includes(q));
    return el('div', { class: 'panel' },
      el('div', { class: 'active-bar' },
        el('strong', { text: `${list.length} live-token protocols strictly separated from pre-token rankings` }),
        el('span', { class: 'mono', text: `${ACC.live_with_mcap} non-CEX with recorded market cap calibrate the Huber curve` }),
      ),
      el('div', { class: 'table-wrap' }, el('table', { class: 'board' },
        el('thead', null, el('tr', null, el('th', { text: 'Status' }), el('th', { text: 'Protocol & Ticker' }), el('th', { text: 'Category' }), el('th', { class: 'num', text: 'TVL' }), el('th', { class: 'num', text: 'Market Cap' }), el('th', { class: 'num', text: 'MCap / TVL' }), el('th', { class: 'num', text: '7d' }))),
        el('tbody', null, list.slice(0, 80).map((r) => el('tr', null,
          el('td', null, el('span', { class: 'tag tag-live', text: 'LIVE' })),
          el('td', null, el('div', { class: 'proto-name' }, r.name, r.symbol ? el('span', { class: 'tag tag-early', text: r.symbol }) : null)),
          el('td', { text: r.category || 'Other' }),
          el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
          el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
          el('td', { class: 'num', text: r.ratio !== null ? `${r.ratio.toFixed(2)}x` : 'n/a' }),
          el('td', { class: `num ${r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'}`, text: fmtPct(r.change_7d) }),
        ))),
      )),
    );
  }

  function renderExcludedTable() {
    const q = state.q.trim().toLowerCase();
    const list = DATA.excluded.filter((r) => !q || `${r.name} ${r.category || ''} ${r.reason}`.toLowerCase().includes(q));
    const chips = Object.entries(ACC.reason_counts).sort((a, b) => b[1] - a[1]).map(([k, v]) => el('span', { class: 'chip', text: `${k}: ${v}` }));
    return el('div', { class: 'panel' },
      el('div', { class: 'reason-strip' }, el('strong', { text: `${ACC.excluded_total} non-token exclusions:` }), chips),
      el('div', { class: 'table-wrap' }, el('table', { class: 'board' },
        el('thead', null, el('tr', null, el('th', { text: 'Protocol' }), el('th', { text: 'Category' }), el('th', { class: 'num', text: 'TVL' }), el('th', { text: 'Deterministic Exclusion Rule' }))),
        el('tbody', null, list.map((r) => el('tr', null,
          el('td', { class: 'proto-name', text: r.name }), el('td', { text: r.category || 'Other' }),
          el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }), el('td', null, el('span', { class: 'tag tag-dil', text: r.reason })),
        ))),
      )),
    );
  }

  function renderDetailDrawer() {
    if (!state.selected) return null;
    const rows = activePreTokenRows(), r = rows.find((x) => x.slug === state.selected);
    if (!r) return null;
    const ov = isSandboxModified() ? { slope: state.slope, cat_weight: state.catWeight, growth_tilt: state.growthTilt } : null;
    const farm = MODEL.buildFarmEconomics(r, r.age_days, r.implied_value_usd, r.peer_token_rate, DATA.market_med_7d, isSandboxModified() ? { stake_usd: state.stakeUsd, pool_share: state.poolShare } : null);
    const recomp = MODEL.recomputeRowImplied(r, EV, ov);
    const liveMcap = DATA.live.filter((p) => p.mcap_usd > 0 && p.category !== 'CEX');
    let comps = liveMcap.filter((p) => p.category === r.category);
    if (comps.length < 3) comps = liveMcap;
    comps = comps.slice().sort((a, b) => Math.abs(Math.log(a.tvl_usd) - Math.log(r.tvl_usd)) - Math.abs(Math.log(b.tvl_usd) - Math.log(r.tvl_usd))).slice(0, 3);
    const vCls = farm.verdict === 'Strong EV' ? 'tag-strong' : farm.verdict === 'Selective' ? 'tag-sel' : 'tag-dil';

    return el('div', { class: 'drawer-backdrop', onclick: (e) => { if (e.target.classList.contains('drawer-backdrop')) { state.selected = null; writeHash(); render(); } } },
      el('aside', { class: 'drawer', role: 'dialog', 'aria-label': `${r.name} detail` },
        el('div', { class: 'drawer-head' },
          el('div', null,
            el('h2', null, r.name, ' ', el('span', { class: `tag ${r.in_watchlist ? 'tag-wl' : 'tag-early'}`, text: r.in_watchlist ? 'Watchlist' : 'Early Radar' })),
            el('div', { class: 'proto-sub', text: `Rank #${r.rank} of ${rows.length} (80% bootstrap #${r.rank_p10}-#${r.rank_p90}) | ${r.category || 'Other'} | Chains: ${r.chains.join(', ')}` }),
          ),
          el('button', { type: 'button', class: 'btn', text: 'Close', onclick: () => { state.selected = null; writeHash(); render(); } }),
        ),
        el('div', { class: 'drawer-grid' },
          el('div', { class: 'kv' }, el('span', { text: 'Implied Value' }), el('b', { text: fmtUsd(r.implied_value_usd) })),
          el('div', { class: 'kv' }, el('span', { text: '80% Peer Range' }), el('b', { text: `${fmtUsd(r.val_p10_usd)}-${fmtUsd(r.val_p90_usd)}` })),
          el('div', { class: 'kv' }, el('span', { text: 'TVL / 7d' }), el('b', { text: `${fmtUsd(r.tvl_usd)} (${fmtPct(r.change_7d)})` })),
          el('div', { class: 'kv' }, el('span', { text: 'Age / Peer Odds' }), el('b', { text: `${fmtAge(r.age_days)} | ${Math.round(r.peer_token_rate * 100)}%` })),
        ),
        el('section', { class: 'drawer-sec' },
          el('h3', null, 'Valuation Formula & Live Peer Comparables', el('span', { class: 'panel-note', text: `Exact parity: ${fmtUsd(recomp)} matches board` })),
          el('div', { class: 'formula-box', text: `exp(${EV.intercept.toFixed(2)} + ${(ov ? state.slope : EV.slope).toFixed(2)} * (ln(TVL) - 18)) * ${Math.exp(r.cat_effect).toFixed(2)}x sector EB = ${fmtUsd(recomp)}` }),
          el('table', { class: 'mini-table' },
            el('thead', null, el('tr', null, el('th', { text: 'Live Peer' }), el('th', { text: 'Category' }), el('th', { class: 'num', text: 'TVL' }), el('th', { class: 'num', text: 'Actual MCap' }), el('th', { class: 'num', text: 'MCap/TVL' }))),
            el('tbody', null, comps.map((c) => el('tr', null, el('td', { text: `${c.name}${c.symbol ? ` (${c.symbol})` : ''}` }), el('td', { text: c.category || 'Other' }), el('td', { class: 'num', text: fmtUsd(c.tvl_usd) }), el('td', { class: 'num', text: fmtUsd(c.mcap_usd) }), el('td', { class: 'num', text: c.ratio !== null ? `${c.ratio.toFixed(2)}x` : 'n/a' })))),
          ),
        ),
        el('section', { class: 'drawer-sec' },
          el('h3', null, `Pro-Rata Farm Economics (${farm.chain})`, el('span', { class: `tag ${vCls}`, text: `${farm.verdict} (${farm.net_per_hour >= 0 ? '+' : ''}$${farm.net_per_hour.toFixed(2)}/hr)` })),
          el('div', { class: 'drawer-grid' },
            el('div', { class: 'kv' }, el('span', { text: 'Stake / Hold' }), el('b', { text: `${fmtUsd(farm.stake_usd)} / ${farm.hold_days}d` })),
            el('div', { class: 'kv' }, el('span', { text: 'Gas + Drag Cost' }), el('b', { text: `$${farm.hard_cost_usd.toFixed(2)} (${farm.active_hours}h)` })),
            el('div', { class: 'kv' }, el('span', { text: '5% Pool Gross EV' }), el('b', { text: `$${farm.gross_ev_usd.toFixed(2)}` })),
            el('div', { class: 'kv' }, el('span', { text: 'Break-Even Stake' }), el('b', { text: farm.breakeven_stake_usd === null ? 'None at 5%' : fmtUsd(farm.breakeven_stake_usd) })),
          ),
          el('ol', { class: 'step-list' }, farm.raw_steps.map((st, idx) => el('li', { class: 'step-item' },
            el('span', { class: 'step-num', text: `${idx + 1}.` }),
            el('div', null, el('div', { text: st.text }), el('div', { class: 'step-meta' }, el('span', { text: `Cost: ${st.cost}` }), el('span', { text: `Time: ${st.time}` }))),
          ))),
        ),
      ),
    );
  }

  function render() {
    const focusId = document.activeElement?.id, caret = focusId === 'q' ? document.activeElement.selectionStart : null;
    const top = el('header', { class: 'topbar' },
      el('div', { class: 'brand' }, el('span', { class: 'brand-mark' }), el('span', { text: 'Token Launch Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: `Snapshot ${DATA.as_of}` }), el('span', { text: DATA.model_version }),
        el('span', { class: 'parity-pill', text: PARITY.ok ? `Parity OK: ${PARITY.matched}/${PARITY.total}` : 'Parity mismatch' }),
      ),
    );
    const hero = el('section', { class: 'hero' },
      el('h1', { text: '178 Pre-Token Protocols Ranked by Peer-Calibrated Implied Value' }),
      el('p', { text: `All ${ACC.watchlist_covered} watchlist protocols (>= $50M TVL) plus ${ACC.early_clean} clean early protocols ranked via Huber sub-linear size curve and empirical-Bayes sector shrinkage fitted on ${ACC.live_with_mcap} live peers. Implied values and farm economics are model estimates, not launch promises.` }),
    );
    const integrity = el('section', { class: 'integrity-strip', 'aria-label': 'Snapshot protocol reconciliation' },
      [['Watchlist', `${ACC.watchlist_covered}/${ACC.watchlist_total}`], ['Clean Early', String(ACC.early_clean)], ['Live Tokens', String(ACC.live_total)], ['Excluded', String(ACC.excluded_total)], ['Accounted', `${ACC.ranked_total + ACC.live_total + ACC.excluded_total}/${ACC.total_protocols}`]]
        .map(([l, v]) => el('div', { class: 'integrity-cell' }, el('span', { class: 'integrity-label', text: l }), el('span', { class: 'integrity-val', text: v }))),
    );
    const body = state.tab === 'live' ? renderLiveTable() : state.tab === 'excluded' ? renderExcludedTable() : renderPreTokenTable();
    root.replaceChildren(el('div', { class: 'shell' }, top, hero, integrity, renderEvidence(), renderControls(), renderSandbox(), body), renderDetailDrawer());
    root.setAttribute('aria-busy', 'false');
    if (focusId) {
      const f = document.getElementById(focusId);
      if (f) { f.focus(); if (caret !== null && f.setSelectionRange) f.setSelectionRange(caret, caret); }
    }
  }

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.selected) { state.selected = null; writeHash(); render(); } });
  readHash();
  render();
})();
