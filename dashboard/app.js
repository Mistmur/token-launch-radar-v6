// Offline Token Launch Radar V10 dashboard. Refits both models directly from sealed snapshot rows.
(()=>{
'use strict';
const {snapshot:s,board,draws}=window.RADAR, M=window.Radar, U=M.refit(s), P=U.v, R=U.r;
const $=id=>document.getElementById(id), app=$('app');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sum=(a,f)=>a.reduce((n,p)=>n+f(p),0), pct=(x,n=0)=>(x*100).toFixed(n)+'%', f=x=>x.toFixed(3);
const num=x=>x.toLocaleString('en-US'), usd=x=>x==null?'n/a':(x<0?'-':'')+'$'+Math.abs(x).toFixed(2);
const money=x=>x==null?'n/a':x>=1e9?'$'+(x/1e9).toFixed(2)+'B':x>=1e6?'$'+(x/1e6).toFixed(2)+'M':x>=1e3?'$'+(x/1e3).toFixed(1)+'K':usd(x);
const delta=x=>x==null?'n/a':(x>0?'+':'')+x.toFixed(1)+'%', days=p=>p.age==null?'Unknown':p.age>=365?(p.age/365).toFixed(1)+'y':p.age+'d';
const tone=x=>x==null?'':x<0?'down':x>0?'up':'';
const check=M.buildBoard({...U,ranked:U.ranked.map((p,i)=>({...p,range:board[i]?.range,top10:board[i]?.top10}))});
const matches=check.filter((p,i)=>JSON.stringify(p)===JSON.stringify(board[i])).length;
const all=new Set(U.rows.map(p=>p.slug)), ids=new Set(board.map(p=>p.slug));
const watches=s.watchlist.filter(x=>ids.has(x)).length;
const ordered=board.every((p,i)=>p.rank===i+1&&(!i||M.order(board[i-1],p)<=0));
const valid=matches===board.length&&matches===check.length&&watches===s.watchlist.length&&all.size===s.protocols.length&&ids.size===board.length&&ordered;
const lanes=['Watchlist','Early','Review','Recorded','Excluded'];
const groups=Object.fromEntries(lanes.map(l=>[l,U.rows.filter(p=>p.lane===l)]));
const laneBar=lanes.map((l,i)=>'<i style="flex:'+groups[l].length+'" class="c'+i+'"></i>').join('');
const badge=p=>'<span class="lane l'+lanes.indexOf(p.lane)+'">'+p.lane+'</span>';
const tag=o=>'<span class="tag '+o.verdict+'">'+o.verdict+'</span>';
const settings={lane:'Ranked',q:'',category:'',chain:'',verdict:'',stressOnly:false,stake:0,pool:5,active:40,days:0,sort:'rank',dir:1};
let S={...settings}, visible=[], pins=[], rows=[], activeDetail='';
try{pins=JSON.parse(localStorage.getItem('radar-pins-v10')||'[]').filter(k=>ids.has(k)).slice(0,4)}catch{}
const find=k=>rows.find(p=>p.slug===k);
const scenario=()=>[S.stake,S.pool,S.active,S.days];
function recalc(){
 rows=board.map(p=>{
  const farm=M.plan(p,...scenario());
  const stress=M.plan(p,S.stake,S.pool/2,Math.min(100,S.active*2),S.days);
  const low=M.plan({...p,implied_value_usd:p.band[0]},...scenario());
  return {...p,...farm,lowNet:low.net,stressHour:stress.hour,stressNet:stress.net};
 });
 const pass=rows.filter(p=>p.verdict==='Priority'&&p.stressNet>0);
 $('picks').innerHTML='<b>'+pass.length+' pass stress</b> '+pass.slice().sort((a,b)=>b.stressHour-a.stressHour).slice(0,3).map(p=>'<button data-open="'+esc(p.slug)+'">'+esc(p.name)+' '+usd(p.stressHour)+'/h</button>').join('');
}
function updateStress(available){
 const btn=$('stress');
 const n=available.filter(p=>p.verdict==='Priority'&&p.stressNet>0).length;
 btn.disabled=raw();
 btn.textContent='Stress pass · '+n;
 btn.setAttribute('aria-pressed',String(S.stressOnly&&!raw()));
 btn.title='Priority rows still above zero after halving the pool and doubling active TVL (max 100%)';
}
const choices=(k,label,a)=>'<select aria-label="'+label+'" id="'+k+'"><option value="">'+label+'</option>'+a.map(v=>'<option>'+esc(v)+'</option>').join('')+'</select>';
const picker=(k,label,a,suffix='')=>'<label>'+label+' <select id="'+k+'">'+a.map(v=>'<option value="'+v+'" '+(S[k]===v?'selected':'')+'>'+(v===0&&k!=='pool'?'Auto':num(v)+suffix)+'</option>').join('')+'</select></label>';
const unique=a=>[...new Set(a.filter(Boolean))].sort();
function cover(){
 return `<div class="wrap">
 <header class="flex"><div class="brand"><h1>Token Launch Radar</h1><span class="date">DefiLlama snapshot · ${s.as_of}</span></div>
 <div class="h-right"><span class="parity ${valid?'':'warn'}">${valid?'Refit & Parity OK':'Mismatch'} ${matches}/${board.length}</span><button id="audit">Model checks</button></div></header>
 <section class="overview">
 <div class="ledger"><div class="flex"><h2>${board.length} ranked <span>of ${all.size} protocols</span></h2><strong class="up">${watches}/${s.watchlist.length} watchlist covered</strong></div>
 <div class="bar">${laneBar}</div><div class="legend">${lanes.map((l,i)=>'<button data-lane="'+l+'"><i class="c'+i+'"></i>'+l+' <b>'+groups[l].length+'</b></button>').join('')}</div>
 <div class="reject">Off board · ${groups.Review.length} parent/identity reviews · ${esc(U.excluded.slice().sort((a,b)=>b.tvl_usd-a.tvl_usd).slice(0,2).map(p=>p.name+' excluded').join(' · '))}</div></div>
 <div class="metrics"><h2>Implied value = conditional launch cap × peer record rate</h2>
 <div class="strip">
 <div>10-fold CV<b>${U.first.toFixed(2)}×</b><small>${P.cv.n} caps · Huber + EB</small></div>
 <div>Later cohort<b>${U.last.toFixed(2)}×</b><small>Kit baseline ${P.tests[0].last.toFixed(2)}×</small></div>
 <div>80% band<b>${pct(U.cvCover[1])} CV</b><small>${Math.round(U.cover[1]*P.later.n)}/${P.later.n} later (${U.missHigh} hi)</small></div>
 <div>Record AUC<b>${f(R.cv.metric)}</b><small>Brier ${R.cv.loss.toFixed(3)} · ${R.cv.n} peers</small></div></div></div>
 </section>
 <div class="trust"><span>${draws} paired rank refits · Peer rate is snapshot record share, not launch/airdrop odds. Click any row for 8-step plan.</span><div id="picks"></div></div>
 <main id="main-board">
 <nav class="flex"><div id="tabs"></div><div class="actions"><button id="compare">Compare</button><button id="csv">CSV</button><button id="json">JSON</button></div></nav>
 <div class="tools"><input type="search" id="q" aria-label="Find a protocol" placeholder="Search protocol, chain, category or slug">
 ${choices('category','All categories',unique(U.rows.map(p=>p.category)))}
 ${choices('chain','All chains',unique(U.rows.flatMap(p=>p.chains)))}
 ${choices('verdict','All decisions',['Priority','Marginal','Skip','Pause','Verify'])}
 <button id="stress" aria-pressed="false"></button><button id="reset">Reset</button><button id="config" aria-expanded="false">Scenario</button></div>
 <div id="params" hidden>${picker('stake','Budget $',[0,250,500,1000,2500,5000,10000])}${picker('pool','Pool',[0,1,2,5,10],'%')}${picker('active','Active TVL',[20,40,60,100],'%')}${picker('days','Hold',[0,28,42,56,70,84,112],'d')}<span>4.5% T-bill carry (0% assumed yield) · 10 bp friction</span></div>
 <div class="flex summary"><strong id="count" aria-live="polite"></strong><span id="basis"></span></div>
 <div id="table" class="table-wrap"></div></main></div><dialog id="modal" aria-labelledby="title"></dialog>`
}
const ends=board.flatMap(p=>[p.band[0],p.band[3]]), lo=Math.log(Math.min(...ends)), hi=Math.log(Math.max(...ends));
function whisker(p){
 const [a,b,c,d]=p.band, x=v=>1+98*(Math.log(v)-lo)/(hi-lo);
 return `<div class="whisker" title="Log scale · 80% band ${money(a)} to ${money(d)}"><i style="left:${x(a)}%;width:${x(d)-x(a)}%"></i><em style="left:${x(b)}%;width:${x(c)-x(b)}%"></em><b style="left:${x(p.implied_value_usd)}%"></b></div><small>${money(b)} to ${money(c)}</small>`
}
const rankCols=[['rank','Rank'],['name','Protocol'],['tvl_usd','TVL'],['change_7d','7d'],['age','Age'],['cap','Cond. Cap'],['rate','Peer Rate'],['implied_value_usd','Implied · P25-75'],['hour','Net / h'],['verdict','Decision']];
const rawCols=[['name','Protocol'],['category','Category'],['tvl_usd','TVL'],['change_7d','7d'],['age','Age'],['mcap_usd','Market Cap'],['reason','Status / Note']];
const raw=()=>['Review','Recorded','Excluded'].includes(S.lane);
function sortRows(a,b){
 const x=a[S.sort], y=b[S.sort];
 if(x==null||y==null)return (x==null)-(y==null);
 return S.dir*(typeof x==='number'?x-y:x.localeCompare(y))||a.slug.localeCompare(b.slug)
}
function refresh(){
 const q=S.q.toLowerCase().trim(), other=raw();
 const source=other?groups[S.lane]:S.lane==='Pinned'?rows.filter(p=>pins.includes(p.slug)):S.lane==='Ranked'?rows:rows.filter(p=>p.lane===S.lane);
 const available=source.filter(p=>(!S.category||S.category===p.category)&&(!S.chain||p.chains.includes(S.chain))&&(other||!S.verdict||S.verdict===p.verdict)&&[p.name,p.slug,p.category,p.symbol,...p.chains].join(' ').toLowerCase().includes(q));
 updateStress(available);
 visible=available.filter(p=>other||!S.stressOnly||(p.verdict==='Priority'&&p.stressNet>0)).sort(sortRows);
 $('tabs').innerHTML=['Ranked',...lanes,'Pinned'].map(l=>'<button data-lane="'+l+'" aria-pressed="'+(S.lane===l)+'">'+l+' <b>'+(l==='Ranked'?rows.length:l==='Pinned'?pins.length:groups[l].length)+'</b></button>').join('');
 $('compare').textContent='Compare ('+pins.length+')';
 $('verdict').disabled=other; $('config').disabled=other;
 $('count').textContent=visible.length+' of '+source.length+(other?' protocols':' pre-token candidates · '+visible.filter(p=>p.verdict==='Priority').length+' priority');
 $('basis').textContent=other?(S.lane==='Recorded'?'Token recorded in snapshot · unranked':S.lane==='Review'?'Above floor or matches live-token family · verify independence':'Screened out (bridges, wrapped, staking, CEX)'):(S.stake?'$'+num(S.stake)+' stake':'Auto stake ($1k / $2.5k)')+' · '+(S.days?S.days+'d hold':'Auto hold (42-84d)')+' · '+S.pool+'% pool / '+S.active+'% active TVL · stress '+S.pool/2+'% / '+Math.min(100,S.active*2)+'%';
 const cols=other?rawCols:rankCols;
 const head=cols.map(([k,t])=>'<th aria-sort="'+(S.sort===k?(S.dir===1?'ascending':'descending'):'none')+'"><button data-sort="'+k+'">'+t+(S.sort===k?(S.dir===1?' ▲':' ▼'):'')+'</button></th>').join('');
 const body=visible.map(p=>{
  const key=esc(p.slug), name='<button class="name" data-open="'+key+'">'+esc(p.name)+'</button>';
  const common=[money(p.tvl_usd),'<span class="'+tone(p.change_7d)+'">'+delta(p.change_7d)+'</span>',days(p)];
  const chainSub=esc(p.chain)+(p.assumed?'*':'');
  const warnBadge=p.related?'<span class="flag-pill">Check parent: '+esc(p.related)+'</span>':'';
  const cells=other?[name+'<small>'+esc(p.chains.slice(0,3).join(', '))+'</small>',esc(p.category||'Other'),...common,money(p.mcap_usd),esc(p.reason||p.symbol||p.gecko_id||'Market cap')]:
   ['<strong>'+p.rank+'</strong><small>'+p.range.join('-')+'</small>',
   '<button data-pin="'+key+'" class="pin" aria-label="Pin '+esc(p.name)+'" aria-pressed="'+pins.includes(p.slug)+'">'+(pins.includes(p.slug)?'★':'☆')+'</button><div>'+name+'<div class="meta">'+badge(p)+' <small>'+esc(p.category||'Other')+'</small> '+warnBadge+'</div></div>',
   ...common,money(p.cap),'<span class="rate" style="--p:'+pct(p.rate)+'">'+pct(p.rate,1)+'</span>',
   '<strong>'+money(p.implied_value_usd)+'</strong>'+whisker(p),
   '<b class="'+tone(p.hour)+'">'+usd(p.hour)+'</b><small>'+usd(p.cost)+' cost</small>',tag(p)+'<small>'+chainSub+'</small>'];
  return '<tr data-row="'+key+'">'+cells.map((c,i)=>'<td data-label="'+cols[i][1]+'">'+c+'</td>').join('')+'</tr>'
 }).join('');
 $('table').innerHTML=body?'<table class="board '+(other?'raw':'')+'"><thead><tr>'+head+'</tr></thead><tbody>'+body+'</tbody></table>':'<div class="empty">'+(S.lane==='Pinned'&&!pins.length?'Star protocols on the ranked board to compare them side by side.':'No matches. Reset filters to view the full board.')+'</div>';
}
const pair=(key,value)=>'<div class="pair"><span>'+key+'</span><b>'+value+'</b></div>';
function show(title,content,kind=''){
 const el=$('modal'); el.className=kind;
 el.innerHTML='<div class="modalhead flex"><h2 id="title">'+esc(title)+'</h2><button id="close" aria-label="Close">×</button></div><div class="inside">'+content+'</div>';
 if(!el.open)el.showModal(); el.scrollTop=0
}
function plot(p){
 const x=v=>26+(Math.log10(v)-6.5)*86, y=v=>146-(Math.log10(Math.max(10000,v))-4)*24;
 const pts=U.caps.map(r=>'<circle cx="'+x(r.tvl_usd)+'" cy="'+y(r.mcap_usd)+'" r="'+(p.category===r.category?4:2.5)+'" fill="'+(p.category===r.category?'#1d4ed8':'#cbd5e1')+'"><title>'+esc(r.name)+' '+money(r.mcap_usd)+'</title></circle>').join('');
 const line=[5e6,1e10].map(t=>x(t)+','+y(Math.exp(U.fit.predict({...p,tvl_usd:t*p.pricingTVL/p.tvl_usd})))).join(' ');
 return `<svg viewBox="0 0 356 170" role="img" aria-label="Peer market caps against TVL on logarithmic axes"><g stroke="#e2e8f0"><path d="M26 26H340 M26 74H340 M26 122H340 M26 146H340"/></g><g font-size="10" fill="#475569"><text y="20">$1B</text><text y="68">$10M</text><text y="116">$100K</text><text x="32" y="162">$5M</text><text x="148" y="162">TVL $100M</text><text x="302" y="162">$10B</text></g>${pts}<polyline points="${line}" stroke="#1d4ed8" stroke-width="2" fill="none"/><circle cx="${x(p.tvl_usd)}" cy="${y(p.cap)}" r="5.5" stroke="white" stroke-width="2" fill="#b91c1c"/></svg>`
}
function detail(key){
 const p=find(key)||U.rows.find(a=>a.slug===key);
 if(!p)return;
 activeDetail=key;
 const base=badge(p)+' <b>'+esc(p.category||'Other')+'</b> · TVL '+money(p.tvl_usd)+' · 7d '+delta(p.change_7d)+' · Tracked '+days(p);
 if(!p.rank)return show(p.name,base+'<p>'+esc(p.reason||p.gecko_id||p.symbol||'Market cap recorded')+(p.related?' · possible parent match: '+esc(p.related):'')+' · Mcap '+money(p.mcap_usd)+'</p><p>Chains: '+esc(p.chains.join(', ')||'None listed')+'</p>');
 const peers=U.caps.slice().sort((a,b)=>(+(b.category===p.category))-(+(a.category===p.category))||Math.abs(Math.log(a.tvl_usd/p.tvl_usd))-Math.abs(Math.log(b.tvl_usd/p.tvl_usd))).slice(0,3);
 const risk=p.verdict==='Pause'?'TVL fell at least 10% this week. Pause deposits and inspect withdrawal liquidity.':p.related?'Matches live-token family ('+p.related+'). Confirm separate token issuance before committing capital.':p.flag?'Confirm parent ownership and token record before testing.':p.siblings?'Shared slug prefix in snapshot. Check for a parent token.':p.verdict==='Skip'?'Modeled costs meet or exceed allocation at this stake.':p.verdict==='Verify'?'Confirm chain fee assumptions, eligibility or missing inputs before scaling.':p.verdict==='Marginal'?'Positive net EV, below the $15/h Priority hurdle.':'Clears $15/h Priority hurdle. Verify official contracts and exit liquidity before sizing.';
 const stress=M.plan(p,S.stake,S.pool/2,Math.min(100,S.active*2),S.days);
 const tierVals=[...new Set([250,1000,2500,5000,p.stake])].sort((a,b)=>a-b);
 const tiers=tierVals.map(v=>{
  const t=M.plan(p,v,S.pool,S.active,p.days);
  return '<button data-tier="'+v+'" aria-pressed="'+(p.stake===v)+'">$'+num(v)+' <b class="'+tone(t.hour)+'">'+usd(t.hour)+'/h</b></button>'
 }).join('');
 const steps=p.steps.map(t=>'<li><span>'+esc(t.text)+'</span><div>'+t.tx+' tx</div><b>'+usd(t.cost)+'</b><div>'+t.min+' min</div></li>').join('');
 const tilt=x=>x==null?'Unknown':money(x)+' ('+(x>p.implied_value_usd?'+':'')+((x/p.implied_value_usd-1)*100).toFixed(1)+'%)';
 show('#'+p.rank+' '+p.name,`
 <div class="flex context"><div>${base}${p.related?' <span class="flag-pill">Check parent: '+esc(p.related)+'</span>':''}</div><button data-pin="${esc(key)}">${pins.includes(key)?'★ Pinned':'☆ Pin to compare'}</button></div>
 <div class="detail">
 <section><h3>Implied value breakdown</h3>
 ${pair('7d midpoint TVL',money(p.pricingTVL))}
 ${pair('Conditional launch cap','$'+num(p.cap))}
 ${pair('× Peer record rate',pct(p.rate,4))}
 <div class="total">${pair('Implied value','$'+num(p.implied_value_usd))}</div>
 ${pair('80% value band',money(p.band[0])+' to '+money(p.band[3]))}
 ${pair('50% core band',money(p.band[1])+' to '+money(p.band[2]))}
 ${pair('Rank P10-90',p.range.join(' to ')+' ('+pct(p.top10)+' top 10)')}
 ${pair('Half TVL',tilt(p.halfSize))}${pair('Flat 7d flow',tilt(p.flat))}${pair('Up to 1y younger',tilt(p.younger))}
 <h3>Peer size curve</h3>${plot(p)}
 <small>Blue = same sector · Crimson = model cap · TVL vs Mcap</small>
 ${peers.map(a=>pair(esc(a.name),money(a.tvl_usd)+' -> '+money(a.mcap_usd))).join('')}
 <p>Slope ${f(U.fit.b[1]+U.fit.b[3]*Math.log(Math.max(1,p.chains.length)))} · asset pool ×${f(Math.exp(U.fit.b[2]*U.fit.vec(p)[2]))} · sector ×${f(p.sectorFactor)}.</p></section>
 <section><div class="flex"><h3>Farm plan · ${esc(p.chain)}</h3>${tag(p)}</div>
 <div class="notice ${p.related||p.verdict==='Pause'?'warnbox':''}">${esc(risk)} ${p.verdict==='Pause'||p.verdict==='Skip'?'Illustrative costs only.':''}</div>
 <div class="planline">$${num(p.stake)} budget · ${p.days} days · ${p.tx} tx at ${usd(p.unit)}${p.assumed?' fallback':''} · ${p.min} min · ${usd(p.cost)} total cost</div>
 <div class="tiers"><span>Stake tiers:</span>${tiers}</div><ol>${steps}</ol>
 <div class="economic"><div>
 ${pair('Pool / active TVL',S.pool+'% / '+S.active+'%')}${pair('Pro rata allocation',usd(p.gross))}
 ${pair('Gas + 10 bp friction',usd(p.gas)+' + '+usd(p.friction))}${pair('4.5% T-bill carry',usd(p.carry))}</div>
 <div>${pair('Break-even stake',p.breakStake==null?'Unattainable':'$'+num(p.breakStake))}${pair('Break-even pool',pct(p.be/100,2))}${pair('No allocation (0% yield)',usd(-p.cost))}${pair('Net EV',usd(p.net))}<div class="total">${pair('Per active hour',usd(p.hour))}</div></div></div>
 <div class="stress-row">${pair('Stress test (half pool, '+stress.active+'% active TVL)',usd(stress.net)+' net · '+usd(stress.hour)+'/h')}</div>
 <div class="${tone(p.lowNet)}">${pair('Low valuation bound (base pool at '+money(p.band[0])+')',usd(p.lowNet)+' net')}</div>
 <small>Allocation = implied value × pool × min(1%, budget / active TVL). 4.5% T-bill carry assumes 0% verified protocol yield. No verified drop or principal protection.</small>
 </section></div>`,'wide')
}
function audit(){
 function grid(e,title,price){
  const score=(a,b)=>price?a.toFixed(2)+'× / '+f(b):b.toFixed(4)+' / '+f(a);
  return '<section><h3>'+title+' · '+e.cv.n+' peers</h3><p>'+(price?'Median error factor / mean abs log error':'Brier loss / AUC')+'</p><table><thead><tr><th>Term</th><th>10-fold CV</th><th>Later '+e.later.n+'</th><th>Gate</th></tr></thead><tbody>'+e.tests.map(t=>'<tr><td>'+t.name+'</td><td>'+score(t.first,t.cv)+'</td><td>'+score(t.last,t.later)+'</td><td class="'+(t.status==='Keep'?'up':'')+'">'+t.status+'</td></tr>').join('')+'</tbody></table></section>'
 }
 const bins=[0,.2,.4,.6,.8].map(lo=>{
  const a=U.eligible.filter(p=>{const v=R.cv.out.get(p.slug).v;return v>=lo&&v<lo+.2});
  return '<tr><td>'+pct(lo)+' to '+pct(lo+.2)+'</td><td>'+a.length+'</td><td>'+(a.length?pct(sum(a,p=>R.cv.out.get(p.slug).v)/a.length,1):'n/a')+'</td><td>'+(a.length?pct(a.filter(p=>p.lane==='Recorded').length/a.length,1):'n/a')+'</td></tr>'
 }).join('');
 show('Model checks & reconciliation',`<div class="audit"><div>
 ${grid(P,'Conditional market cap',true)}
 <h3>Interval calibration (signed finite-sample quantiles)</h3>
 <div class="cov-grid">
 <div class="cov-box"><b>Nested 10-fold CV (${P.cv.n} caps)</b>${pair('50% / 80% coverage',pct(U.cvCover[0],1)+' / '+pct(U.cvCover[1],1))}${pair('Median 80% width',U.cvWidth.toFixed(0)+'×')}${pair('80% log score',U.cvLoss.toFixed(2))}</div>
 <div class="cov-box"><b>Later listings (${P.later.n} caps)</b>${pair('50% / 80% coverage',pct(U.cover[0],1)+' / '+pct(U.cover[1],1))}${pair('Misses (hi / lo)',U.missHigh+' high / '+U.missLow+' low')}${pair('80% log score',U.intervalLoss.toFixed(2))}</div></div>
 <p>Nested CV hits the nominal 50%/80% targets cleanly. Later-listed tokens show right-tail upside skew (${U.missHigh} of ${U.missHigh+U.missLow} misses above upper bound), reported transparently instead of inflating width 10×. Value bands hold peer rate fixed; rank P10-90 uses ${draws} paired family bootstraps.</p>
 <h3>Reconciliation</h3>${pair('Browser refit parity (incl. plans)',matches+' / '+board.length)}
 ${pair('Snapshot protocols accounted',all.size+' / '+s.protocols.length)}${pair('Watchlist covered',watches+' / '+s.watchlist.length)}
 ${pair('Parent/identity checks in Review',groups.Review.length+' protocols')}${pair('Board implied total','$'+num(sum(board,p=>p.implied_value_usd)))}
 </div><div>${grid(R,'Token record classifier (no 7d flow)',false)}
 <h3>Peer record calibration (10-fold out-of-family)</h3><table><thead><tr><th>Bin</th><th>Peers</th><th>Fitted</th><th>Recorded</th></tr></thead><tbody>${bins}</tbody></table>
 <p>Family feature adds own-TVL-independent sibling TVL (log(1 + otherTvl/$10M)), lifting CV AUC to ${f(R.cv.metric)} and cutting Brier to ${R.cv.loss.toFixed(4)} with zero weekly flow inversion or -5% cliff. All 5 non-watchlist Early rows matching a live-token prefix are routed to Review; Watchlist sibling matches remain ranked with Verify warnings.</p>
 <p>ln(cap) = ${f(U.fit.b[0])} + (${f(U.fit.b[1])} + ${f(U.fit.b[3])} × ln(chains)) × ln(midpoint TVL / $100M) + (${f(U.fit.b[2])} × asset pool) + shrunk sector offset (k=16). Same-snapshot cross-section diagnostics only, not a historical backtest.</p>
 </div></div>`,'wide')
}
function compare(){
 const chosen=pins.map(find);
 if(!chosen.length)return show('Compare protocols','Star up to four ranked rows on the board, then open Compare.');
 const items=[['Rank',p=>'#'+p.rank],['Rank P10-90',p=>p.range.join(' to ')],['Implied',p=>money(p.implied_value_usd)],['Peer rate',p=>pct(p.rate,1)],['Chain',p=>esc(p.chain)],['Budget / hold',p=>'$'+num(p.stake)+' / '+p.days+'d'],['Total cost',p=>usd(p.cost)],['Net / h',p=>usd(p.hour)],['Stress / h',p=>usd(p.stressHour)],['Low-bound net',p=>usd(p.lowNet)],['Break-even pool',p=>pct(p.be/100,2)],['Decision',tag]];
 show('Compare protocols','<div class="comparison">'+chosen.map(p=>'<section><button class="name" data-open="'+esc(p.slug)+'">'+esc(p.name)+'</button>'+items.map(([l,fn])=>pair(l,fn(p))).join('')+'</section>').join('')+'</div>')
}
function download(format){
 const data=visible.map(p=>{if(raw())return p;const {farm,farm_steps,steps,...rest}=p;return {...rest,steps}});
 const quote=x=>{let v=typeof x==='object'&&x?JSON.stringify(x):String(x??'');if(typeof x==='string'&&/^[=+@-]/.test(x))v="'"+v;return '"'+v.replaceAll('"','""')+'"'};
 const fields=Object.keys(data[0]||{});
 const file=format==='json'?JSON.stringify(data,null,2):[fields.join(','),...data.map(p=>fields.map(k=>quote(p[k])).join(','))].join('\r\n');
 const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([file])); a.download='radar-'+S.lane+'.'+format; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
function togglePin(key){
 if(!pins.includes(key)&&pins.length===4)return show('Four protocols pinned','Unstar one protocol before adding another.');
 pins=pins.includes(key)?pins.filter(x=>x!==key):[...pins,key];
 try{localStorage.setItem('radar-pins-v10',JSON.stringify(pins))}catch{}
 refresh(); if($('modal').open&&activeDetail===key)detail(key)
}
function mount(){app.innerHTML=cover();app.setAttribute('aria-busy','false');recalc();refresh()}
app.addEventListener('click',event=>{
 const btn=event.target.closest('button'), el=btn||event.target.closest('tr');
 if(!el)return;
 const {sort,lane,pin,open,row,tier}=el.dataset;
 if(lane){S.lane=lane;S.stressOnly=false;S.sort=raw()?'tvl_usd':'rank';S.dir=raw()?-1:1;if(raw()){$('params').hidden=true;$('config').setAttribute('aria-expanded','false')}refresh()}
 else if(sort){S.dir=S.sort===sort?-S.dir:['name','rank','category','verdict','reason'].includes(sort)?1:-1;S.sort=sort;refresh()}
 else if(pin)togglePin(pin);
 else if(tier){S.stake=+tier;const st=$('stake');if(st)st.value=String(S.stake);recalc();refresh();if(activeDetail)detail(activeDetail)}
 else if(open||row)detail(open||row);
 else if(el.id==='stress'){S.stressOnly=!S.stressOnly;refresh()}
 else if(el.id==='config'){$('params').hidden=!$('params').hidden;el.setAttribute('aria-expanded',!$('params').hidden)}
 else if(el.id==='audit')audit();
 else if(el.id==='close'){$('modal').close();activeDetail=''}
 else if(el.id==='compare')compare();
 else if(el.id==='reset'){S={...settings};activeDetail='';mount()}
 else if(['csv','json'].includes(el.id))download(el.id)
});
app.addEventListener('input',e=>{if(e.target.id==='q'){S.q=e.target.value;refresh()}});
app.addEventListener('change',e=>{
 const k=e.target.id;
 if(!Object.hasOwn(settings,k)||k==='q')return;
 if(typeof settings[k]==='number'){S[k]=+e.target.value;recalc()}else{S[k]=e.target.value;if(k==='verdict')S.stressOnly=false}
 refresh()
});
mount()
})();
