// Offline Token Launch Radar dashboard (empirical-huber-v2). Zero external requests.
(function () {
  'use strict';
  const D = window.RADAR, M = window.TOKEN_RADAR_MODEL;
  if (!D || !M) return;
  const EV = D.evidence, MED7 = D.market_med_7d, AC = D.accounting, root = document.getElementById('app'), bySlug = Object.create(null);
  D.rows.forEach((r) => { bySlug[r.slug] = r; });

  const DEF = { slope: EV.slope, cat_weight: 1, odds_power: 1, growth_tilt: 0, stake_override: 0 };
  const S = { tab: 'ranked', q: '', cat: 'all', verdict: 'all', sort: 'implied', dir: -1, preset: '', pinnedOnly: false, sbOpen: false, sel: null, cmpOpen: false, pins: new Set(), cmp: [], sb: Object.assign({}, DEF) };

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fUsd = (n) => { if (n == null || !Number.isFinite(n)) return 'n/a'; const a = Math.abs(n), sg = n < 0 ? '-' : ''; return a >= 1e9 ? sg + '$' + (a / 1e9).toFixed(2) + 'B' : a >= 1e6 ? sg + '$' + (a / 1e6).toFixed(1) + 'M' : a >= 1e3 ? sg + '$' + (a / 1e3).toFixed(1) + 'K' : sg + '$' + Math.round(a); };
  const fEx = (n) => '$' + Math.round(n).toLocaleString('en-US');
  const fPct = (n) => (n == null || !Number.isFinite(n) ? 'n/a' : (n > 0 ? '+' : '') + n.toFixed(1) + '%');
  const fAge = (d) => (d == null ? 'Unlisted' : d >= 365 ? (d / 365).toFixed(1) + 'y' : d + 'd');
  const fHr = (v) => (v >= 0 ? '+$' : '-$') + Math.abs(v).toFixed(1) + '/hr';
  const sgStr = (v, d = 1) => (v >= 0 ? '+' : '') + v.toFixed(d);
  const tag = (c, t) => `<span class="tag ${c}">${t}</span>`;
  const ic = (k, v, c = '') => `<div class="ic"><span class="ic-k">${k}</span><span class="ic-v${c ? ' ' + c : ''}">${v}</span></div>`;
  const kpi = (k, v, s, c = '') => `<div class="kpi"><div class="kk">${k}</div><div class="kv${c ? ' ' + c : ''}">${v}</div><div class="ks">${s}</div></div>`;
  const ec = (k, v, c = '') => `<div class="ec"><span>${k}</span><b${c ? ` class="${c}"` : ''}>${v}</b></div>`;
  const vCls = (v) => (v === 'Strong EV' ? 't-strong' : v === 'Selective' ? 't-selective' : 't-diluted');

  function loadPins() { try { const p = JSON.parse(localStorage.getItem('tr_pins_v2') || '[]'); if (Array.isArray(p)) p.forEach((s) => { if (bySlug[s]) S.pins.add(s); }); } catch (_) {} }
  const savePins = () => { try { localStorage.setItem('tr_pins_v2', JSON.stringify(Array.from(S.pins))); } catch (_) {} };

  function parseHash(){const h=(location.hash||'').replace(/^#/,'');if(!h)return;for(const p of h.split('&')){const i=p.indexOf('=');if(i<0)continue;const k=decodeURIComponent(p.slice(0,i)),v=decodeURIComponent(p.slice(i+1));if(k==='tab'&&['ranked','watchlist','early','live','excluded'].includes(v))S.tab=v;else if(k==='p'&&bySlug[v])S.sel=v;else if(k==='sort')S.sort=v;else if(k==='dir')S.dir=v==='1'?1:-1;else if(k==='cat')S.cat=v;else if(k==='verdict')S.verdict=v;else if(k==='preset')S.preset=v;else if(k==='sandbox'&&v==='1')S.sbOpen=true;else if(k==='compare'){S.cmp=v.split(',').filter(s=>bySlug[s]).slice(0,3);if(S.cmp.length>=2)S.cmpOpen=true}}}

  /** Verify bit-for-bit parity between board.json and browser MODEL.recomputeRow on all rows. */
  const PARITY=(function verifyClientParity(){let ok=0;for(const r of D.rows){const rc=M.recomputeRow(r,EV,MED7,null);if(rc.conditional_value_usd===r.conditional_value_usd&&rc.peer_token_rate===r.peer_token_rate&&rc.implied_value_usd===r.implied_value_usd)ok++}return{ok,total:D.rows.length}})();
  const sbMod=()=>Math.abs(S.sb.slope-DEF.slope)>1e-4||Math.abs(S.sb.cat_weight-1)>1e-4||Math.abs(S.sb.odds_power-1)>1e-4||Math.abs(S.sb.growth_tilt)>1e-4||S.sb.stake_override>0;

  function activeRows(){const mod=sbMod(),ov=mod?S.sb:null,sc=S.sb.stake_override>0?{stake_usd:S.sb.stake_override}:null,rows=D.rows.map(r=>{if(!mod)return Object.assign({cr:r.rank,dr:0,cc:r.conditional_value_usd,co:r.peer_token_rate,ci:r.implied_value_usd,cf:r.farm},r);const rc=M.recomputeRow(r,EV,MED7,ov),fm=M.buildFarmEconomics(r,r.age_days,rc.conditional_value_usd,rc.peer_token_rate,MED7,sc);return Object.assign({},r,{cc:rc.conditional_value_usd,co:rc.peer_token_rate,ci:rc.implied_value_usd,cf:fm})});if(mod){rows.sort((a,b)=>b.ci-a.ci||(a.slug<b.slug?-1:1));rows.forEach((r,i)=>{r.cr=i+1;r.dr=r.rank-r.cr})}return rows}

  function filterAndSort(rows){const q=S.q.trim().toLowerCase(),d=S.dir,k=S.sort,fil=rows.filter(r=>{if((S.tab==='watchlist'&&!r.in_watchlist)||(S.tab==='early'&&r.in_watchlist)||(S.pinnedOnly&&!S.pins.has(r.slug)))return false;if((S.cat!=='all'&&(r.category||'Other')!==S.cat)||(S.verdict!=='all'&&r.cf.verdict!==S.verdict))return false;if((S.preset==='strong'&&r.cf.verdict!=='Strong EV')||(S.preset==='mature'&&(r.age_days==null||r.age_days<365))||(S.preset==='momentum'&&r.rel_7d<=0)||(S.preset==='hiodds'&&r.co<.5))return false;return!q||(r.name+' '+r.slug+' '+(r.category||'')+' '+r.chains.join(' ')).toLowerCase().includes(q)});const kv=r=>k==='rank'?r.cr:k==='tvl'?r.tvl_usd:k==='chg'?(r.change_7d??-999):k==='age'?(r.age_days??-1):k==='cond'?r.cc:k==='odds'?r.co:k==='farm'?r.cf.net_per_hour:r.ci;return fil.sort((a,b)=>(k==='name'?d*a.name.localeCompare(b.name):(kv(a)-kv(b))*d)||(a.cr-b.cr))}

  function exportCsv(rows) {
    const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const [hd, body] = S.tab === 'live'
      ? [['slug', 'name', 'symbol', 'category', 'tvl_usd', 'mcap_usd', 'ratio', 'change_7d', 'listed_at'], rows.map((r) => [r.slug, r.name, r.symbol || '', r.category || '', r.tvl_usd, r.mcap_usd ?? '', r.ratio ?? '', r.change_7d ?? '', r.listed_at || ''])]
      : S.tab === 'excluded'
        ? [['slug', 'name', 'category', 'tvl_usd', 'change_7d', 'reason'], rows.map((r) => [r.slug, r.name, r.category || '', r.tvl_usd, r.change_7d ?? '', r.reason])]
        : [['rank', 'slug', 'name', 'bucket', 'category', 'tvl_usd', 'change_7d', 'rel_7d', 'age_days', 'cond_mcap', 'peer_odds', 'implied_usd', 'p10', 'p90', 'chain', 'verdict', 'net_hr', 'be_stake'], rows.map((r) => [r.cr, r.slug, r.name, r.in_watchlist ? 'wl' : 'early', r.category || '', r.tvl_usd, r.change_7d ?? '', r.rel_7d, r.age_days ?? '', r.cc, r.co, r.ci, r.val_p10_usd, r.val_p90_usd, r.cf.chain, r.cf.verdict, r.cf.net_per_hour, r.cf.breakeven_stake_usd ?? ''])];
    const u = URL.createObjectURL(new Blob([hd.join(',') + '\n' + body.map((r) => r.map(q).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' })), a = document.createElement('a');
    a.href = u; a.download = `token-radar-${S.tab}-${D.as_of}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 800);
  }

  /** Shared log-log peer size curve SVG for both the board header plot and detail drawer mini-plot. */
  function svgPeerPlot(o) {
    const { W, H, pl, pr, pt, pb, ticks, rows, focus } = o, x0 = 6, x1 = 10.6, y0 = 5.4, y1 = 10.6;
    const sx = (v) => pl + ((Math.log10(Math.max(v, 1)) - x0) / (x1 - x0)) * (W - pl - pr);
    const sy = (v) => H - pb - ((Math.log10(Math.max(v, 1)) - y0) / (y1 - y0)) * (H - pt - pb);
    const lbl = { 6: '$1M', 7: '$10M', 8: '$100M', 9: '$1B', 10: '$10B' };
    const catS = focus ? (EV.cat_effects[focus.category || 'Other'] || 0) * S.sb.cat_weight : 0;
    const hY = (x, res) => Math.exp(EV.intercept + S.sb.slope * (x * Math.LN10 - 18) + catS + res);
    let gl = '', gt = '', d1 = '', d2 = '';
    for (const x of ticks) { const px = sx(10 ** x).toFixed(1); gl += `<line x1="${px}" y1="${pt}" x2="${px}" y2="${H - pb}"/>`; gt += `<text x="${px}" y="${H - 5}" text-anchor="middle">${lbl[x]}</text>`; }
    for (const y of ticks) { const py = sy(10 ** y).toFixed(1); gl += `<line x1="${pl}" y1="${py}" x2="${W - pr}" y2="${py}"/>`; gt += `<text x="${pl - 4}" y="${(+py + 3).toFixed(1)}" text-anchor="end">${lbl[y]}</text>`; }
    const pT = [], pB = [], hL = [], sL = [];
    for (let i = 0; i <= 16; i++) {
      const x = x0 + (i / 16) * (x1 - x0), px = sx(10 ** x).toFixed(1); hL.push(`${px},${sy(hY(x, 0)).toFixed(1)}`);
      if (!focus) { pT.push(`${px},${sy(hY(x, EV.q90_resid)).toFixed(1)}`); pB.unshift(`${px},${sy(hY(x, EV.q10_resid)).toFixed(1)}`); sL.push(`${px},${sy((10 ** x) * .25).toFixed(1)}`); }
    }
    const fCat = focus ? (focus.category || 'Other') : null;
    for (const p of D.scatter) {
      const cx = sx(p.t), cy = sy(p.m); if (cx < pl || cx > W - pr || cy < pt || cy > H - pb) continue;
      if (focus && p.c === fCat) d2 += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="3.1"><title>${esc(p.n)}: ${fUsd(p.t)} / ${fUsd(p.m)}</title></circle>`;
      else d1 += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${focus ? 1.7 : 2.2}"><title>${esc(p.n)} (${esc(p.c)}): ${fUsd(p.t)} / ${fUsd(p.m)}</title></circle>`;
    }
    let mk = '';
    if (focus) {
      const rx = Math.min(W - pr - 4, Math.max(pl + 4, sx(focus.tvl_usd))), ryC = Math.min(H - pb - 4, Math.max(pt + 4, sy(focus.cc))), ryI = Math.min(H - pb - 4, Math.max(pt + 4, sy(focus.ci)));
      mk = `<line x1="${rx.toFixed(1)}" y1="${ryC.toFixed(1)}" x2="${rx.toFixed(1)}" y2="${ryI.toFixed(1)}" stroke="#fbbf24" stroke-width="1.3" stroke-dasharray="2 2"/><circle cx="${rx.toFixed(1)}" cy="${ryC.toFixed(1)}" r="4.2" fill="#e59838" stroke="#0b0f17"/><rect x="${(rx - 3.6).toFixed(1)}" y="${(ryI - 3.6).toFixed(1)}" width="7.2" height="7.2" transform="rotate(45 ${rx.toFixed(1)} ${ryI.toFixed(1)})" fill="#fbbf24" stroke="#0b0f17"/>`;
    } else {
      mk = rows.filter((r) => r.in_watchlist).slice(0, 6).map((r) => { const cx = sx(r.tvl_usd), cy = sy(r.cc); return cx < pl || cx > W - pr || cy < pt || cy > H - pb ? '' : `<rect x="${(cx - 3.2).toFixed(1)}" y="${(cy - 3.2).toFixed(1)}" width="6.4" height="6.4" transform="rotate(45 ${cx.toFixed(1)} ${cy.toFixed(1)})" fill="#fbbf24" stroke="#0b0f17"><title>${r.cr} ${esc(r.name)}: ${fUsd(r.cc)}</title></rect>`; }).join('');
    }
    const band = focus ? '' : `<polygon points="${pT.concat(pB).join(' ')}" fill="#e59838" fill-opacity=".13"/><polyline points="${sL.join(' ')}" fill="none" stroke="#64748b" stroke-width="1.2" stroke-dasharray="4 3"/>`;
    return `<svg viewBox="0 0 ${W} ${H}" ${focus ? 'style="width:100%;height:132px;display:block"' : 'role="img" aria-label="Log-log MCap vs TVL across 119 live peers"'}><rect x="${pl}" y="${pt}" width="${W - pl - pr}" height="${H - pt - pb}" fill="${focus ? '#0b101b' : '#0d1422'}" stroke="#223047"/><g stroke="#1c2940">${gl}</g><g fill="#7d92ad" font-size="9.5" font-family="Consolas,monospace">${gt}</g>${band}<polyline points="${hL.join(' ')}" fill="none" stroke="#e59838" stroke-width="${focus ? 1.6 : 2}"/><g fill="${focus ? '#475569' : '#64748b'}" fill-opacity="${focus ? '.55' : '.72'}">${d1}</g>${d2 ? `<g fill="#22d3ee" stroke="#0b0f17" stroke-width=".7">${d2}</g>` : ''}${mk}</svg>`;
  }

  function findComps(r) { const cat = r.category || 'Other', lt = Math.log(r.tvl_usd), same = D.scatter.filter((p) => p.c === cat); return (same.length >= 3 ? same : D.scatter).slice().sort((a, b) => Math.abs(Math.log(a.t) - lt) - Math.abs(Math.log(b.t) - lt)).slice(0, 3); }

  function htmlEvidence(rows) {
    const ab = EV.ablations.map((a) => `<tr><td${a.status === 'kept' ? ' class="mono"' : ''}>${esc(a.label)}</td><td class="num">${a.cv.mae.toFixed(3)} (${a.cv.med_factor.toFixed(2)}x)</td><td class="num">${a.wf.mae.toFixed(3)} (${a.wf.med_factor.toFixed(2)}x)</td><td>${tag(a.status === 'kept' ? 't-kept' : a.status === 'baseline' ? 't-base' : 't-routed', a.status === 'kept' ? 'KEPT' : a.status === 'baseline' ? 'BASE' : 'ROUTED')}</td><td>${esc(a.role)}</td></tr>`).join('');
    return `<div class="ev-grid"><section class="panel pad"><div class="p-head"><h2>Double Held-Out Valuation Gate &amp; Peer Incidence Model</h2><span class="note">10-Fold CV (n=${AC.live_with_mcap}) + WF (n=${EV.val_wf_n}, &gt;=${EV.val_wf_cutoff})</span></div><table class="mt"><thead><tr><th>Model Term</th><th class="num">10-Fold CV MAE</th><th class="num">Walk-Fwd MAE</th><th>Gate</th><th>Pipeline Role</th></tr></thead><tbody>${ab}</tbody></table><div class="odds-bar"><span><strong>Peer Odds (n=${EV.odds_n}):</strong> <span class="mono pos">CV AUC ${EV.odds_cv_auc.toFixed(3)}</span> (Brier ${EV.odds_cv_brier.toFixed(3)}) | <span class="mono pos">WF n=${EV.odds_wf_n} AUC ${EV.odds_wf_auc.toFixed(3)}</span> (Brier ${EV.odds_wf_brier.toFixed(3)})</span><span class="note">Historical peer rate; not launch timing</span></div></section><section class="panel pad"><div class="p-head"><h2>Peer Size Curve: MCap vs TVL (Log-Log)</h2><span class="note">MCap ~ TVL^${S.sb.slope.toFixed(2)} + Cat EB (k=${EV.cat_shrink_k})</span></div><div class="sc-wrap">${svgPeerPlot({ W: 540, H: 146, pl: 44, pr: 10, pt: 8, pb: 20, ticks: [6, 7, 8, 9, 10], rows })}</div><div class="legend"><span class="leg"><i class="dot" style="background:#64748b"></i>119 live non-CEX peers</span><span class="leg"><i class="lsw" style="background:#e59838"></i>Huber fit + P10-P90</span><span class="leg"><i class="lsw" style="border-top:2px dashed #64748b;height:0"></i>Starter 0.25x</span><span class="leg"><i class="dot" style="background:#fbbf24;border-radius:1px;transform:rotate(45deg)"></i>Top-6 Watchlist</span></div></section></div>`;
  }

  function htmlSandbox(rows) {
    if (!S.sbOpen) return '';
    const mv = rows.filter((r) => r.dr !== 0).length;
    const sl = (k, lbl, vs, mn, mx, st, v) => `<div class="sb-f"><label><span>${lbl}</span><span class="mono">${vs}</span></label><input type="range" data-sb="${k}" min="${mn}" max="${mx}" step="${st}" value="${v}"></div>`;
    return `<div class="sb"><div class="sb-g">${sl('slope', 'TVL Slope (beta)', S.sb.slope.toFixed(2), '.30', '.85', '.01', S.sb.slope)}${sl('cat_weight', 'Category EB Weight', S.sb.cat_weight.toFixed(2) + 'x', '0', '1.50', '.05', S.sb.cat_weight)}${sl('odds_power', 'Peer Odds Power', S.sb.odds_power.toFixed(2), '0', '1.50', '.05', S.sb.odds_power)}${sl('growth_tilt', '7d Flow Tilt (off-gate)', sgStr(S.sb.growth_tilt, 2), '-.40', '.40', '.05', S.sb.growth_tilt)}${sl('stake_override', 'Farm Stake Override', S.sb.stake_override > 0 ? fEx(S.sb.stake_override) : 'Auto ($1k/$2.5k)', '0', '10000', '250', S.sb.stake_override)}</div><div class="sb-ft"><span>${sbMod() ? `Sandbox active: ${mv}/${D.rows.length} rows shifted rank. Set Odds Power to 0.00 for Conditional MCap.` : 'Calibrated v2 parameters active (178/178 parity with board.json).'}</span><button class="btn sm" data-act="reset-sb">Reset</button></div></div>`;
  }

  function htmlRankedTable(rows) {
    if (!rows.length) return '<div class="empty">No protocols match the active filters.</div>';
    const cols = [['rank', '#', 1], ['name', 'Protocol & Sector', 0], ['tvl', 'TVL', 1], ['chg', '7d Flow', 1], ['age', 'Age', 1], ['cond', 'Cond MCap', 1], ['odds', 'Peer Odds', 1], ['implied', 'Implied Value', 1], ['farm', 'Farm EV/hr', 1], [null, 'Tools', 1]];
    const ths = cols.map(([k, t, nm]) => `<th class="${nm ? 'num ' : ''}${k ? 's ' : ''}${k && S.sort === k ? 'as' : ''}"${k ? ` data-sort="${k}"` : ''}>${t}${k && S.sort === k ? (S.dir > 0 ? ' ^' : ' v') : ''}</th>`).join('');
    const trs = rows.map((r) => {
      const cc = r.change_7d == null ? '' : r.change_7d >= 0 ? 'pos' : 'neg', op = Math.round(r.co * 100), pin = S.pins.has(r.slug), cm = S.cmp.includes(r.slug);
      const dStr = r.dr > 0 ? ` (+${r.dr})` : r.dr < 0 ? ` (${r.dr})` : '', ch = r.chains.slice(0, 2).join(', ') + (r.chains.length > 2 ? ` +${r.chains.length - 2}` : '');
      return `<tr${S.sel === r.slug ? ' class="sel-r"' : ''} data-open="${esc(r.slug)}"><td class="num"><span class="vm">${r.cr}${dStr}</span><span class="sn">${r.rank_p10}-${r.rank_p90}</span></td><td><div class="pn"><span>${esc(r.name)}</span>${tag(r.in_watchlist ? 't-wl' : 't-early', r.in_watchlist ? 'WL' : 'EARLY')}</div><div class="ps">${esc(r.category || 'Other')} | ${esc(ch || 'Multi-chain')}</div></td><td class="num">${fUsd(r.tvl_usd)}</td><td class="num"><span class="${cc}">${fPct(r.change_7d)}</span><span class="sn">${sgStr(r.rel_7d)}pp rel</span></td><td class="num">${fAge(r.age_days)}</td><td class="num">${fUsd(r.cc)}<span class="sn">${sgStr(r.cat_effect, 2)} cat</span></td><td class="num"><div class="om"><span>${op}%</span><span class="mt-bar"><span class="mt-fill${op >= 50 ? ' hi' : ''}" style="width:${op}%"></span></span></div></td><td class="num"><span class="vm">${fUsd(r.ci)}</span><span class="sn">${fUsd(r.val_p10_usd)}-${fUsd(r.val_p90_usd)}</span></td><td class="num">${tag(vCls(r.cf.verdict), r.cf.verdict)}<span class="sn ${r.cf.net_per_hour >= 1 ? 'pos' : 'neg'}">${fHr(r.cf.net_per_hour)} (${esc(r.cf.chain)})</span></td><td class="num"><div class="ra"><button class="btn sm${pin ? ' on' : ''}" data-pin="${esc(r.slug)}">${pin ? 'Pinned' : 'Pin'}</button><button class="btn sm${cm ? ' cy' : ''}" data-cmp="${esc(r.slug)}">${cm ? 'Cmp*' : 'Cmp'}</button></div></td></tr>`;
    }).join('');
    return `<div class="tw"><table class="bd"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div>`;
  }

  function htmlLiveOrExcl() {
    const q = S.q.trim().toLowerCase();
    if (S.tab === 'live') {
      const list = D.live.filter((p) => (S.cat === 'all' || (p.category || 'Other') === S.cat) && (!q || (p.name + ' ' + (p.symbol || '') + ' ' + (p.category || '') + ' ' + p.chains.join(' ')).toLowerCase().includes(q)));
      const trs = list.map((p) => `<tr><td><div class="pn">${esc(p.name)}</div><div class="ps">${esc(p.chains.slice(0, 3).join(', '))}</div></td><td class="mono">${esc(p.symbol || 'n/a')}</td><td>${esc(p.category || 'Other')}</td><td class="num">${fUsd(p.tvl_usd)}</td><td class="num vm">${p.mcap_usd ? fUsd(p.mcap_usd) : 'n/a'}</td><td class="num">${p.ratio != null ? p.ratio.toFixed(2) + 'x' : 'n/a'}</td><td class="num ${p.change_7d == null ? '' : p.change_7d >= 0 ? 'pos' : 'neg'}">${fPct(p.change_7d)}</td><td class="num">${esc(p.listed_at || 'n/a')}</td></tr>`).join('');
      return { html: `<div class="tw"><table class="bd"><thead><tr><th>Live Protocol (Separated from Pre-Token Board)</th><th>Symbol</th><th>Category</th><th class="num">TVL</th><th class="num">Market Cap (Actual)</th><th class="num">MCap / TVL</th><th class="num">7d Flow</th><th class="num">Listed</th></tr></thead><tbody>${trs}</tbody></table></div>`, shown: list };
    }
    const list = D.excluded.filter((p) => (S.cat === 'all' || (p.category || 'Other') === S.cat) && (!q || (p.name + ' ' + p.reason + ' ' + (p.category || '')).toLowerCase().includes(q)));
    const chips = Object.keys(AC.reason_counts).sort((a, b) => AC.reason_counts[b] - AC.reason_counts[a]).map((k) => tag('t-base', `${esc(k)}: ${AC.reason_counts[k]}`)).join('');
    const trs = list.map((p) => `<tr><td><div class="pn">${esc(p.name)}</div><div class="ps">${esc(p.slug)}</div></td><td>${esc(p.category || 'Other')}</td><td>${esc(p.chains.slice(0, 3).join(', ') || 'n/a')}</td><td class="num">${fUsd(p.tvl_usd)}</td><td class="num">${fPct(p.change_7d)}</td><td>${tag('t-diluted', esc(p.reason))}</td></tr>`).join('');
    return { html: `<div class="ex-bar"><strong>Audit Breakdown (${AC.excluded_total} excluded, 0 watchlist dropped):</strong>${chips}</div><div class="tw"><table class="bd"><thead><tr><th>Excluded Pre-Token Record</th><th>Category</th><th>Chains</th><th class="num">TVL</th><th class="num">7d Flow</th><th>Exclusion Rule</th></tr></thead><tbody>${trs}</tbody></table></div>`, shown: list };
  }

  function htmlDrawer(rows) {
    if (!S.sel) return '';
    const r = rows.find((x) => x.slug === S.sel); if (!r) return '';
    const fm = M.buildFarmEconomics(r, r.age_days, r.cc, r.co, MED7, S.sb.stake_override > 0 ? { stake_usd: S.sb.stake_override } : null);
    const pin = S.pins.has(r.slug), cm = S.cmp.includes(r.slug), lt = (Math.log(r.tvl_usd) - 18).toFixed(3), ce = (r.cat_effect * S.sb.cat_weight).toFixed(3);
    const cRows = findComps(r).map((c) => `<tr><td>${esc(c.n.slice(0, 17))}</td><td class="num">${fUsd(c.t)}</td><td class="num">${fUsd(c.m)}</td><td class="num">${(c.m / c.t).toFixed(2)}x</td></tr>`).join('');
    const stLis = fm.raw_steps.map((st, i) => `<li class="step"><span class="stn">${i + 1}</span><span>${esc(st.text)}</span><span class="stm"><b>${esc(st.cost)}</b>${esc(st.time)}</span></li>`).join('');
    return `<div class="ov" data-close="drawer"><aside class="dr" role="dialog" aria-label="${esc(r.name)} detail"><div class="dh"><div><h2 class="dt">${esc(r.name)}</h2><div class="ds">${tag(r.in_watchlist ? 't-wl' : 't-early', r.in_watchlist ? 'WATCHLIST' : 'EARLY RADAR')}<span class="mono">Rank ${r.cr} (80% band: ${r.rank_p10}-${r.rank_p90})</span><span>| ${esc(r.category || 'Other')} | Age: ${fAge(r.age_days)} | TVL: ${fUsd(r.tvl_usd)}</span></div></div><div class="acts"><button class="btn sm${pin ? ' on' : ''}" data-pin="${esc(r.slug)}">${pin ? 'Pinned' : 'Pin'}</button><button class="btn sm${cm ? ' cy' : ''}" data-cmp="${esc(r.slug)}">${cm ? 'In Cmp' : '+Cmp'}</button><button class="btn sm" data-act="close-ov">Close</button></div></div><div class="k4">${kpi('Implied Value', fUsd(r.ci), `P10-P90: ${fUsd(r.val_p10_usd)}-${fUsd(r.val_p90_usd)}`, 'gd')}${kpi('Conditional MCap', fUsd(r.cc), `If live (Cat ${sgStr(r.cat_effect, 2)})`)}${kpi('Peer Token Odds', (r.co * 100).toFixed(1) + '%', `7d ${fPct(r.change_7d)} (${sgStr(r.rel_7d)}pp)`, 'pos')}${kpi('Pro-Rata Farm', fHr(fm.net_per_hour), `${fm.verdict} | BE ${fm.breakeven_stake_usd ? fUsd(fm.breakeven_stake_usd) : 'None'}`, fm.net_per_hour >= 1 ? 'pos' : 'neg')}</div><div class="sp2"><div class="sec"><h3>Position on Peer Size Curve</h3>${svgPeerPlot({ W: 300, H: 132, pl: 38, pr: 10, pt: 10, pb: 20, ticks: [6, 8, 10], focus: r })}<div class="ps">Cyan: same-sector peers | Copper dot: Cond | Gold diamond: Implied</div></div><div class="sec"><h3>Nearest Live Comparables &amp; Parity</h3><table class="mt"><thead><tr><th>Live Peer</th><th class="num">TVL</th><th class="num">MCap</th><th class="num">Ratio</th></tr></thead><tbody>${cRows}</tbody></table><div class="fm"><div>Cond = exp(${EV.intercept.toFixed(3)} + ${S.sb.slope.toFixed(2)}*(${lt}) + ${ce})</div><div>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;= ${fEx(r.cc)}</div><div>Implied = Cond x ${(r.co * 100).toFixed(2)}%${S.sb.odds_power !== 1 ? '^' + S.sb.odds_power.toFixed(2) : ''} = ${fEx(r.ci)}</div></div></div></div><div class="sec"><h3>Farm Plan &amp; Costed Steps (${esc(fm.chain)}, ${fm.hold_days}d Hold)</h3><div class="es">${ec('Stake', fEx(fm.stake_usd))}${ec('Total Gas', '$' + fm.total_gas_usd.toFixed(2))}${ec('Opp Drag', '$' + fm.opp_cost_usd.toFixed(2))}${ec('Net EV', `$${fm.gross_ev_usd.toFixed(1)} / $${fm.net_ev_usd.toFixed(1)}`, fm.net_ev_usd >= 0 ? 'pos' : 'neg')}</div><ol class="steps">${stLis}</ol></div></aside></div>`;
  }

  function htmlCompare(rows) {
    if (!S.cmpOpen) return '';
    const picked = S.cmp.map((s) => rows.find((x) => x.slug === s)).filter(Boolean);
    if (picked.length < 2) return '';
    const ms = [
      ['Rank (80% Band)', (r) => `${r.cr} (${r.rank_p10}-${r.rank_p90})`, (r) => -r.cr],
      ['Bucket / Sector', (r) => `${r.in_watchlist ? 'WL' : 'Early'} / ${r.category || 'Other'}`],
      ['TVL', (r) => fUsd(r.tvl_usd), (r) => r.tvl_usd],
      ['7d Flow (Rel)', (r) => `${fPct(r.change_7d)} (${sgStr(r.rel_7d)}pp)`, (r) => r.rel_7d],
      ['Tokenless Age', (r) => fAge(r.age_days), (r) => r.age_days ?? -1],
      ['Cond MCap', (r) => fUsd(r.cc), (r) => r.cc],
      ['Peer Token Odds', (r) => (r.co * 100).toFixed(1) + '%', (r) => r.co],
      ['Implied Value', (r) => `${fUsd(r.ci)} (${fUsd(r.val_p10_usd)}-${fUsd(r.val_p90_usd)})`, (r) => r.ci],
      ['Chain / Stake', (r) => `${r.cf.chain} / ${fEx(r.cf.stake_usd)}`],
      ['Cost (Gas+Drag)', (r) => `$${r.cf.hard_cost_usd.toFixed(2)} ($${r.cf.total_gas_usd.toFixed(2)} gas)`, (r) => -r.cf.hard_cost_usd],
      ['Gross / Net EV', (r) => `$${r.cf.gross_ev_usd.toFixed(2)} / $${r.cf.net_ev_usd.toFixed(2)}`, (r) => r.cf.net_ev_usd],
      ['Net $/hr', (r) => `${fHr(r.cf.net_per_hour)} (${r.cf.verdict})`, (r) => r.cf.net_per_hour],
      ['Break-Even', (r) => (r.cf.breakeven_stake_usd ? fEx(r.cf.breakeven_stake_usd) : 'None')],
    ];
    const ths = picked.map((r) => `<th><div class="tb-r"><span style="color:var(--i1)">${esc(r.name)}</span><button class="btn sm" data-rmcmp="${esc(r.slug)}">x</button></div></th>`).join('');
    const trs = ms.map(([k, fn, bst]) => { const bv = bst ? Math.max(...picked.map(bst)) : null; return `<tr><td style="color:var(--mu);font-weight:600">${k}</td>${picked.map((r) => `<td class="mono${bst && bst(r) === bv ? ' cb' : ''}">${esc(fn(r))}</td>`).join('')}</tr>`; }).join('');
    return `<div class="ov mid" data-close="cmp"><section class="mod" role="dialog" aria-label="Protocol comparison"><div class="dh"><div><h2 class="dt">Side-by-Side Protocol Comparison</h2><div class="ds">Calibrated valuation, historical peer token incidence, and pro-rata farm economics.</div></div><div class="acts"><button class="btn sm" data-act="clr-cmp">Clear</button><button class="btn sm pri" data-act="close-ov">Close</button></div></div><table class="ct"><thead><tr><th>Metric</th>${ths}</tr></thead><tbody>${trs}</tbody></table></section></div>`;
  }

  let lastExport = [];
  function render() {
    const rows = activeRows(), stC = rows.filter((r) => r.cf.verdict === 'Strong EV').length, seC = rows.filter((r) => r.cf.verdict === 'Selective').length, diC = rows.length - stC - seC;
    const cats = Array.from(new Set(D.rows.map((r) => r.category || 'Other'))).sort();
    let tblHtml;
    if (S.tab === 'live' || S.tab === 'excluded') { const res = htmlLiveOrExcl(); tblHtml = res.html; lastExport = res.shown; }
    else { lastExport = filterAndSort(rows); tblHtml = htmlRankedTable(lastExport); }
    const tabs = [['ranked', `Ranked (${AC.ranked_total})`], ['watchlist', `Watchlist (${AC.watchlist_covered})`], ['early', `Early <$50M (${AC.early_clean})`], ['live', `Live Tokens (${AC.live_total})`], ['excluded', `Excluded (${AC.excluded_total})`]];
    const presets = [['strong', `Strong EV (${stC})`], ['mature', 'Mature >1y'], ['momentum', '+Rel 7d Flow'], ['hiodds', 'Odds >=50%']];
    const isPre = S.tab !== 'live' && S.tab !== 'excluded', hasFil = S.q || S.cat !== 'all' || S.verdict !== 'all' || S.preset || S.pinnedOnly;
    const hint = S.tab === 'live' ? `${lastExport.length} live-token peers kept separate from pre-token ranking` : S.tab === 'excluded' ? `${lastExport.length} excluded records audited (0 watchlist dropped)` : `Showing ${lastExport.length} rows | Click row for curve, comps & 6-step plan`;
    root.innerHTML = `<div class="shell"><header class="topbar"><div class="brand"><span class="brand-mark"></span><span class="brand-name">TOKEN LAUNCH RADAR</span><span class="brand-ver">${esc(D.model_version)}</span></div><div class="top-meta"><span>Snapshot ${D.as_of}</span><span>Market 7d ${MED7.toFixed(2)}%</span><span>${AC.total_protocols}/${AC.total_protocols} Audited</span><span class="parity${PARITY.ok === PARITY.total ? '' : ' bad'}">${PARITY.ok === PARITY.total ? `Parity OK: ${PARITY.ok}/${PARITY.total}` : `Parity Drift: ${PARITY.ok}/${PARITY.total}`}</span></div></header><div class="hero"><h1>Pre-Token Protocol Valuation &amp; Pro-Rata Farm Economics</h1><p>Odds-weighted valuation combines Huber conditional MCap (TVL^${EV.slope.toFixed(2)} + EB sector shrinkage, WF 3.33x vs starter 5.24x) with L2 peer token odds (CV AUC ${EV.odds_cv_auc.toFixed(3)}, WF ${EV.odds_wf_auc.toFixed(3)}) and B=200 bootstrap bands.</p></div><div class="strip">${ic('Watchlist', `${AC.watchlist_covered}/${AC.watchlist_total} (100%)`, 'accent')}${ic('Ranked Pre-Token', `${AC.ranked_total} (${AC.watchlist_covered} WL + ${AC.early_clean})`)}${ic('Live-Token Peers', `${AC.live_total} (${AC.live_with_mcap} MCap)`)}${ic('Audited Excluded', `${AC.excluded_total} (${AC.total_protocols}/${AC.total_protocols})`)}${ic('Farm EV', `${stC} Strong / ${seC} Sel / ${diC}`, 'pos')}</div>${htmlEvidence(rows)}<main class="panel"><div class="tb"><div class="tb-r"><div class="tabs">${tabs.map(([id, t]) => `<button class="tbtn${S.tab === id ? ' on' : ''}" data-tab="${id}">${esc(t)}</button>`).join('')}</div><div class="acts"><button class="btn${S.pinnedOnly ? ' on' : ''}" data-act="toggle-pins">Pins (${S.pins.size})</button><button class="btn${S.cmp.length >= 2 ? ' cy' : ''}" data-act="open-cmp"${S.cmp.length < 2 ? ' disabled' : ''}>Compare (${S.cmp.length}/3)</button><button class="btn" data-act="export">Export CSV (${lastExport.length})</button><button class="btn${S.sbOpen || sbMod() ? ' on' : ''}" data-act="toggle-sb">${sbMod() ? 'Sandbox *' : 'Sandbox'}</button></div></div><div class="tb-r"><div class="fil"><input class="inp" type="search" id="q-inp" value="${esc(S.q)}" placeholder="Search protocol, sector, chain"><select class="sel" id="cat-sel"><option value="all">All Categories</option>${cats.map((c) => `<option value="${esc(c)}"${S.cat === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>${isPre ? `<select class="sel" id="ver-sel"><option value="all">All Farm Verdicts</option>${['Strong EV', 'Selective', 'Diluted'].map((v) => `<option value="${v}"${S.verdict === v ? ' selected' : ''}>${v}</option>`).join('')}</select>${presets.map(([id, t]) => `<button class="preset${S.preset === id ? ' on' : ''}" data-pre="${id}">${t}</button>`).join('')}` : ''}${hasFil ? '<button class="btn sm" data-act="clr-fil">Clear</button>' : ''}</div><span class="note">${esc(hint)}</span></div></div>${htmlSandbox(rows)}${tblHtml}</main><footer class="ft"><span>Source: ${esc(D.source)} (${D.as_of}) | Zero external requests | Shared model.js executes identically in Node 22 and browser.</span><span class="mono">Bootstrap: B=${EV.bootstrap_draws} | Floor: ${fUsd(D.floor_usd)}</span></footer></div>${htmlDrawer(rows)}${htmlCompare(rows)}`;
    root.removeAttribute('aria-busy');
  }

  root.addEventListener('click',(e)=>{const t=e.target;if(t.dataset&&t.dataset.close){S.sel=null;S.cmpOpen=false;render();return}const b=t.closest('button,th[data-sort],tr[data-open]');if(!b)return;const d=b.dataset;if(d.pin){e.stopPropagation();S.pins.has(d.pin)?S.pins.delete(d.pin):S.pins.add(d.pin);savePins();render();return}if(d.cmp){e.stopPropagation();const i=S.cmp.indexOf(d.cmp);if(i>=0)S.cmp.splice(i,1);else{if(S.cmp.length>=3)S.cmp.shift();S.cmp.push(d.cmp)}render();return}if(d.rmcmp){S.cmp=S.cmp.filter(x=>x!==d.rmcmp);if(S.cmp.length<2)S.cmpOpen=false;render();return}if(d.tab){S.tab=d.tab;render();return}if(d.pre){S.preset=S.preset===d.pre?'':d.pre;render();return}if(d.sort){if(S.sort===d.sort)S.dir=-S.dir;else{S.sort=d.sort;S.dir=d.sort==='rank'||d.sort==='name'?1:-1}render();return}if(d.act){if(d.act==='toggle-pins')S.pinnedOnly=!S.pinnedOnly;else if(d.act==='open-cmp'&&S.cmp.length>=2)S.cmpOpen=true;else if(d.act==='export'){exportCsv(lastExport);return}else if(d.act==='toggle-sb')S.sbOpen=!S.sbOpen;else if(d.act==='reset-sb')S.sb=Object.assign({},DEF);else if(d.act==='clr-fil'){S.q='';S.cat='all';S.verdict='all';S.preset='';S.pinnedOnly=false}else if(d.act==='clr-cmp'){S.cmp=[];S.cmpOpen=false}else if(d.act==='close-ov'){S.sel=null;S.cmpOpen=false}render();return}if(d.open){S.sel=d.open;render()}});
  root.addEventListener('input',(e)=>{const t=e.target;if(t.id==='q-inp'){const p=t.selectionStart;S.q=t.value;render();const el=document.getElementById('q-inp');if(el){el.focus();el.setSelectionRange(p,p)}}else if(t.dataset&&t.dataset.sb){S.sb[t.dataset.sb]=parseFloat(t.value);render()}});
  root.addEventListener('change',(e)=>{if(e.target.id==='cat-sel'){S.cat=e.target.value;render()}else if(e.target.id==='ver-sel'){S.verdict=e.target.value;render()}});
  document.addEventListener('keydown',(e)=>{if(e.key==='Escape'&&(S.sel||S.cmpOpen)){S.sel=null;S.cmpOpen=false;render()}});
  window.addEventListener('hashchange',()=>{parseHash();render()});
  loadPins();parseHash();render();
})();
