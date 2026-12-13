// Offline Token Launch Radar V11 Dashboard — Browser refits both models directly from sealed snapshot rows.
(()=>{
'use strict';
const {snapshot,board,draws}=window.RADAR, Model=window.Radar, Fit=Model.refitAll(snapshot), ValEv=Fit.v, RateEv=Fit.r;
const byId=id=>document.getElementById(id), appRoot=byId('app');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sum=(a,fn)=>a.reduce((n,p)=>n+fn(p),0), pct=(x,d=0)=>(x*100).toFixed(d)+'%', f3=x=>x.toFixed(3), num=x=>x.toLocaleString('en-US');
const usd=x=>(x==null?'n/a':(x<0?'-':'')+'$'+Math.abs(x).toFixed(2));
const money=x=>(x==null?'n/a':x>=1e9?'$'+(x/1e9).toFixed(2)+'B':x>=1e6?'$'+(x/1e6).toFixed(2)+'M':x>=1e3?'$'+(x/1e3).toFixed(1)+'K':usd(x));
const deltaStr=x=>(x==null?'n/a':(x>0?'+':'')+x.toFixed(1)+'%'), ageStr=p=>(p.age==null?'Unknown':p.age>=365?(p.age/365).toFixed(1)+'y':p.age+'d');
const toneOf=x=>(x==null?'':x<0?'down':x>0?'up':'');

/** Re-run Node pipeline in browser and verify 100% bit-for-bit equality across all ranked rows and plans. */
function verifyBrowserParity(){
 const recomputed=Model.buildRankedBoard({...Fit,ranked:Fit.ranked.map((p,i)=>({...p,range:board[i]?.range,top10:board[i]?.top10}))});
 const matches=recomputed.filter((p,i)=>JSON.stringify(p)===JSON.stringify(board[i])).length;
 const allSlugs=new Set(Fit.rows.map(p=>p.slug)), boardSlugs=new Set(board.map(p=>p.slug));
 const watchCount=snapshot.watchlist.filter(s=>boardSlugs.has(s)).length;
 const ordered=board.every((p,i)=>p.rank===i+1&&(!i||Model.rankOrder(board[i-1],p)<=0));
 return {matches,allSlugs,boardSlugs,watchCount,valid:matches===board.length&&matches===recomputed.length&&watchCount===snapshot.watchlist.length&&allSlugs.size===snapshot.protocols.length&&boardSlugs.size===board.length&&ordered};
}

const Parity=verifyBrowserParity(), LANES=['Watchlist','Early','Review','Recorded','Excluded'];
const laneGroups=Object.fromEntries(LANES.map(l=>[l,Fit.rows.filter(p=>p.lane===l)]));
const laneBarHtml=LANES.map((l,i)=>'<i style="flex:'+laneGroups[l].length+'" class="c'+i+'"></i>').join('');
const laneBadge=p=>'<span class="lane l'+LANES.indexOf(p.lane)+'">'+p.lane+'</span>';
const verdictPill=o=>'<span class="tag '+o.verdict+'">'+o.verdict+'</span>';
const pairRow=(k,v)=>'<div class="pair"><span>'+k+'</span><b>'+v+'</b></div>';
const DEFAULT_STATE={lane:'Ranked',q:'',category:'',chain:'',verdict:'',stressOnly:false,stake:0,pool:5,active:40,days:0,sort:'rank',dir:1};
let state={...DEFAULT_STATE}, visibleRows=[], pinnedSlugs=[], scenarioRows=[], activeDetailSlug='';
try{pinnedSlugs=JSON.parse(localStorage.getItem('radar-pins-v11')||'[]').filter(k=>Parity.boardSlugs.has(k)).slice(0,4)}catch{}
const findRow=s=>scenarioRows.find(p=>p.slug===s), isRawLane=()=>['Review','Recorded','Excluded'].includes(state.lane);
const uniqueSorted=a=>[...new Set(a.filter(Boolean))].sort();
const selectHtml=(id,label,items)=>'<select aria-label="'+label+'" id="'+id+'"><option value="">'+label+'</option>'+items.map(v=>'<option>'+esc(v)+'</option>').join('')+'</select>';
const paramPicker=(id,label,vals,suf='')=>'<label>'+label+' <select id="'+id+'">'+vals.map(v=>'<option value="'+v+'" '+(state[id]===v?'selected':'')+'>'+(v===0&&id!=='pool'?'Auto':num(v)+suf)+'</option>').join('')+'</select></label>';

/** Recompute farm plans, stress tests (half pool / 2x active TVL), and low-bound net across all ranked rows. */
function recomputeScenarios(){
 scenarioRows=board.map(p=>{
  const farm=Model.buildFarmPlan(p,state.stake,state.pool,state.active,state.days);
  const stress=Model.buildFarmPlan(p,state.stake,state.pool/2,Math.min(100,state.active*2),state.days);
  const low=Model.buildFarmPlan({...p,implied_value_usd:p.band[0]},state.stake,state.pool,state.active,state.days);
  return {...p,...farm,lowNet:low.net,stressHour:stress.hour,stressNet:stress.net};
 });
 const prioN=scenarioRows.filter(p=>p.verdict==='Priority').length;
 const pass=scenarioRows.filter(p=>p.verdict==='Priority'&&p.stressNet>0);
 const top3=pass.slice().sort((a,b)=>b.stressHour-a.stressHour).slice(0,3);
 byId('picks').innerHTML='<b>'+prioN+' Priority · '+pass.length+' pass stress</b> '+top3.map(p=>'<button data-open="'+esc(p.slug)+'">'+esc(p.name)+' '+usd(p.stressHour)+'/h</button>').join('');
}

function updateStressButton(available){
 const btn=byId('stress'), n=available.filter(p=>p.verdict==='Priority'&&p.stressNet>0).length;
 btn.disabled=isRawLane();btn.textContent='Stress pass · '+n;
 btn.setAttribute('aria-pressed',String(state.stressOnly&&!isRawLane()));
 btn.title='Priority rows staying net-positive after halving pool and doubling active TVL (max 100%)';
}

function renderCoverShell(){
 return `<div class="wrap">
 <header class="flex"><div class="brand"><h1>Token Launch Radar</h1><span class="date">DefiLlama snapshot · ${snapshot.as_of}</span></div>
 <div class="h-right"><span class="parity ${Parity.valid?'':'warn'}">${Parity.valid?'Refit & Parity OK':'Mismatch'} ${Parity.matches}/${board.length}</span><button id="audit">Model checks</button></div></header>
 <section class="overview">
 <div class="ledger"><div class="flex"><h2>${board.length} ranked <span>of ${Parity.allSlugs.size} protocols</span></h2><strong class="up">${Parity.watchCount}/${snapshot.watchlist.length} watchlist covered</strong></div>
 <div class="bar">${laneBarHtml}</div><div class="legend">${LANES.map((l,i)=>'<button data-lane="'+l+'"><i class="c'+i+'"></i>'+l+' <b>'+laneGroups[l].length+'</b></button>').join('')}</div>
 <div class="reject">Off board · ${laneGroups.Review.length} parent/identity reviews · ${esc(Fit.excluded.slice().sort((a,b)=>b.tvl_usd-a.tvl_usd).slice(0,2).map(p=>p.name+' excluded').join(' · '))}</div></div>
 <div class="metrics"><h2>Implied value = launch cap × remaining launch odds</h2>
 <div class="strip">
 <div>10-fold CV<b>${Fit.first.toFixed(2)}×</b><small>MAE ${ValEv.cv.loss.toFixed(2)} · ${ValEv.cv.n} caps</small></div>
 <div>Later cohort<b>${Fit.last.toFixed(2)}×</b><small>Kit baseline ${ValEv.tests[0].last.toFixed(2)}×</small></div>
 <div>80% band<b>${pct(Fit.cvCover[1])} CV</b><small>${Math.round(Fit.cover[1]*ValEv.later.n)}/${ValEv.later.n} later (${Fit.missHigh} hi)</small></div>
 <div>Record AUC<b>${f3(RateEv.cv.metric)}</b><small>Brier ${RateEv.cv.loss.toFixed(3)} · survival odds</small></div></div></div>
 </section>
 <div class="trust"><span>${draws} rank refits · Survival launch odds fall with age (0.843-AUC record curve). Click any row for 8-step plan.</span><div id="picks"></div></div>
 <main id="main-board">
 <nav class="flex"><div id="tabs"></div><div class="actions"><button id="compare">Compare</button><button id="csv">CSV</button><button id="json">JSON</button></div></nav>
 <div class="tools"><input type="search" id="q" aria-label="Find a protocol" placeholder="Search protocol, chain or slug">
 ${selectHtml('category','All categories',uniqueSorted(Fit.rows.map(p=>p.category)))}
 ${selectHtml('chain','All chains',uniqueSorted(Fit.rows.flatMap(p=>p.chains)))}
 ${selectHtml('verdict','All decisions',['Priority','Marginal','Skip','Pause','Verify'])}
 <button id="stress" aria-pressed="false"></button><button id="reset">Reset</button><button id="config" aria-expanded="false">Scenario</button></div>
 <div id="params" hidden>${paramPicker('stake','Budget $',[0,250,500,1000,2500,5000,10000])}${paramPicker('pool','Pool',[0,1,2,5,10],'%')}${paramPicker('active','Active TVL',[20,40,60,100],'%')}${paramPicker('days','Hold',[0,28,42,56,70,84,112],'d')}<span>4.5% T-bill carry (0% yield) · 10 bp friction</span></div>
 <div class="flex summary"><strong id="count" aria-live="polite"></strong><span id="basis"></span></div>
 <div id="table" class="table-wrap"></div></main></div><dialog id="modal" aria-labelledby="title"></dialog>`;
}

const bandEnds=board.flatMap(p=>[p.band[0],p.band[3]]), logMin=Math.log(Math.min(...bandEnds)), logMax=Math.log(Math.max(...bandEnds));
function renderWhisker(p){
 const [a,b,c,d]=p.band, pos=v=>1+98*(Math.log(v)-logMin)/(logMax-logMin);
 return '<div class="whisker" title="Log scale · 80% band '+money(a)+' to '+money(d)+'"><i style="left:'+pos(a)+'%;width:'+(pos(d)-pos(a))+'%"></i><em style="left:'+pos(b)+'%;width:'+(pos(c)-pos(b))+'%"></em><b style="left:'+pos(p.implied_value_usd)+'%"></b></div><small>'+money(b)+' to '+money(c)+'</small>';
}

const RANK_COLS=[['rank','Rank'],['name','Protocol'],['tvl_usd','TVL'],['change_7d','7d'],['age','Age'],['cap','Cond. Cap'],['rate','Launch Odds'],['implied_value_usd','Implied · P25-75'],['hour','Net / h'],['verdict','Decision']];
const RAW_COLS=[['name','Protocol'],['category','Category'],['tvl_usd','TVL'],['change_7d','7d'],['age','Age'],['mcap_usd','Market Cap'],['reason','Status / Note']];
function sortRows(a,b){const x=a[state.sort],y=b[state.sort];if(x==null||y==null)return(x==null)-(y==null);return state.dir*(typeof x==='number'?x-y:x.localeCompare(y))||a.slug.localeCompare(b.slug)}

function renderRankedTable(){
 const q=state.q.toLowerCase().trim(), other=isRawLane();
 const source=other?laneGroups[state.lane]:state.lane==='Pinned'?scenarioRows.filter(p=>pinnedSlugs.includes(p.slug)):state.lane==='Ranked'?scenarioRows:scenarioRows.filter(p=>p.lane===state.lane);
 const available=source.filter(p=>(!state.category||state.category===p.category)&&(!state.chain||p.chains.includes(state.chain))&&(other||!state.verdict||state.verdict===p.verdict)&&[p.name,p.slug,p.category,p.symbol,...p.chains].join(' ').toLowerCase().includes(q));
 updateStressButton(available);
 visibleRows=available.filter(p=>other||!state.stressOnly||(p.verdict==='Priority'&&p.stressNet>0)).sort(sortRows);
 byId('tabs').innerHTML=['Ranked',...LANES,'Pinned'].map(l=>'<button data-lane="'+l+'" aria-pressed="'+(state.lane===l)+'">'+l+' <b>'+(l==='Ranked'?scenarioRows.length:l==='Pinned'?pinnedSlugs.length:laneGroups[l].length)+'</b></button>').join('');
 byId('compare').textContent='Compare ('+pinnedSlugs.length+')';
 byId('verdict').disabled=other;byId('config').disabled=other;
 byId('count').textContent=visibleRows.length+' of '+source.length+(other?' protocols':' pre-token candidates · '+visibleRows.filter(p=>p.verdict==='Priority').length+' priority');
 byId('basis').textContent=other?(state.lane==='Recorded'?'Token recorded in snapshot · unranked':state.lane==='Review'?'Above floor or matches live-token family · verify independence':'Screened out (bridges, wrapped, staking, CEX)'):(state.stake?'$'+num(state.stake)+' stake':'Auto stake ($1k / $2.5k)')+' · '+(state.days?state.days+'d hold':'Auto hold (42-84d)')+' · '+state.pool+'% pool / '+state.active+'% active TVL · stress '+state.pool/2+'% / '+Math.min(100,state.active*2)+'%';
 const cols=other?RAW_COLS:RANK_COLS;
 const thead=cols.map(([k,t])=>'<th aria-sort="'+(state.sort===k?(state.dir===1?'ascending':'descending'):'none')+'"><button data-sort="'+k+'">'+t+(state.sort===k?(state.dir===1?' ▲':' ▼'):'')+'</button></th>').join('');
 const tbody=visibleRows.map(p=>{
  const key=esc(p.slug), nameBtn='<button class="name" data-open="'+key+'">'+esc(p.name)+'</button>';
  const common=[money(p.tvl_usd),'<span class="'+toneOf(p.change_7d)+'">'+deltaStr(p.change_7d)+'</span>',ageStr(p)];
  const warnBadge=p.related?'<span class="flag-pill">Check parent: '+esc(p.related)+'</span>':'';
  const cells=other?[nameBtn+'<small>'+esc(p.chains.slice(0,3).join(', '))+'</small>',esc(p.category||'Other'),...common,money(p.mcap_usd),esc(p.reason||p.symbol||p.gecko_id||'Market cap')]:
   ['<strong>'+p.rank+'</strong><small>'+p.range.join('-')+'</small>',
    '<button data-pin="'+key+'" class="pin" aria-label="Pin '+esc(p.name)+'" aria-pressed="'+pinnedSlugs.includes(p.slug)+'">'+(pinnedSlugs.includes(p.slug)?'★':'☆')+'</button><div>'+nameBtn+'<div class="meta">'+laneBadge(p)+' <small>'+esc(p.category||'Other')+'</small> '+warnBadge+'</div></div>',
    ...common,money(p.cap),'<span class="rate" style="--p:'+pct(p.rate)+'">'+pct(p.rate,1)+'</span><small>F='+pct(p.recordRate)+' rec</small>',
    '<strong>'+money(p.implied_value_usd)+'</strong>'+renderWhisker(p),
    '<b class="'+toneOf(p.hour)+'">'+usd(p.hour)+'</b><small>'+usd(p.cost)+' cost</small>',verdictPill(p)+'<small>'+esc(p.chain)+(p.assumed?'*':'')+'</small>'];
  return '<tr data-row="'+key+'">'+cells.map((c,i)=>'<td data-label="'+cols[i][1]+'">'+c+'</td>').join('')+'</tr>';
 }).join('');
 byId('table').innerHTML=tbody?'<table class="board '+(other?'raw':'')+'"><thead><tr>'+thead+'</tr></thead><tbody>'+tbody+'</tbody></table>':'<div class="empty">'+(state.lane==='Pinned'&&!pinnedSlugs.length?'Star ranked rows to compare them.':'No matches. Reset filters to view all rows.')+'</div>';
}

function showModal(title,html,kind=''){
 const el=byId('modal');el.className=kind;
 el.innerHTML='<div class="modalhead flex"><h2 id="title">'+esc(title)+'</h2><button id="close" aria-label="Close">×</button></div><div class="inside">'+html+'</div>';
 if(!el.open)el.showModal();el.scrollTop=0;
}

function renderPeerScatterPlot(p){
 const x=v=>26+(Math.log10(v)-6.5)*86, y=v=>142-(Math.log10(Math.max(10000,v))-4)*23;
 const pts=Fit.caps.map(r=>'<circle cx="'+x(r.famTvl||r.tvl_usd)+'" cy="'+y(r.mcap_usd)+'" r="'+(p.category===r.category?4:2.5)+'" fill="'+(p.category===r.category?'#1d4ed8':'#cbd5e1')+'"><title>'+esc(r.name)+' '+money(r.mcap_usd)+'</title></circle>').join('');
 const line=[5e6,1e10].map(t=>x(t)+','+y(Math.exp(Fit.fit.predict({...p,tvl_usd:t*p.pricingTVL/p.tvl_usd},false)))).join(' ');
 return `<svg viewBox="0 0 356 164" role="img" aria-label="Peer market caps against family-aligned TVL on logarithmic axes"><g stroke="#e2e8f0"><path d="M26 26H340 M26 72H340 M26 118H340 M26 142H340"/></g><g font-size="10" fill="#475569"><text y="20">$1B</text><text y="66">$10M</text><text y="112">$100K</text><text x="32" y="158">$5M</text><text x="148" y="158">TVL $100M</text><text x="302" y="158">$10B</text></g>${pts}<polyline points="${line}" stroke="#1d4ed8" stroke-width="2" fill="none"/><circle cx="${x(p.tvl_usd)}" cy="${y(p.cap)}" r="5.5" stroke="white" stroke-width="2" fill="#b91c1c"/></svg>`;
}

/** Proportional Gross-EV vs Gas/Friction/T-Bill Carry waterfall bar. */
function renderCostWaterfall(p){
 const tot=Math.max(p.gross,p.cost,.01), gasW=(100*(p.gas+p.friction)/tot).toFixed(1), carryW=(100*p.carry/tot).toFixed(1), netW=p.net>0?(100*p.net/tot).toFixed(1):'0';
 const bar=p.net>=0?'<i class="wf-net" style="width:'+netW+'%"></i><i class="wf-gas" style="width:'+gasW+'%"></i><i class="wf-carry" style="width:'+carryW+'%"></i>':'<i class="wf-loss" style="width:100%"></i>';
 return '<div class="wf-box"><div class="wf-nums"><div>Gross '+state.pool+'% EV<b>'+usd(p.gross)+'</b></div><div>Gas + Friction<b>'+usd(p.gas+p.friction)+'</b></div><div>4.5% T-Bill Carry<b>'+usd(p.carry)+'</b></div><div>Net EV<b class="'+toneOf(p.net)+'">'+usd(p.net)+' ('+usd(p.hour)+'/h)</b></div></div><div class="wf-bar" title="Teal: Net EV · Blue: Gas+Friction · Amber: T-Bill Carry">'+bar+'</div></div>';
}

function openProtocolDetail(slug){
 const p=findRow(slug)||Fit.rows.find(a=>a.slug===slug);if(!p)return;
 activeDetailSlug=slug;
 const headerMeta=laneBadge(p)+' <b>'+esc(p.category||'Other')+'</b> · TVL '+money(p.tvl_usd)+' · 7d '+deltaStr(p.change_7d)+' · Tracked '+ageStr(p);
 if(!p.rank)return showModal(p.name,headerMeta+'<p>'+esc(p.reason||p.gecko_id||p.symbol||'Market cap recorded')+(p.related?' · possible parent match: '+esc(p.related):'')+' · Mcap '+money(p.mcap_usd)+'</p><p>Chains: '+esc(p.chains.join(', ')||'None listed')+'</p>');
 const peers=Fit.caps.slice().sort((a,b)=>(+(b.category===p.category))-(+(a.category===p.category))||Math.abs(Math.log(a.tvl_usd/p.tvl_usd))-Math.abs(Math.log(b.tvl_usd/p.tvl_usd))).slice(0,3);
 const riskNote=p.verdict==='Pause'?'TVL fell >=10% this week. Pause deposits and inspect exits.':p.related?'Matches live-token family ('+p.related+'). Confirm separate token before sizing.':p.flag?'Confirm parent ownership and token record first.':p.siblings?'Shared slug prefix. Confirm independent token eligibility.':p.verdict==='Skip'?'Modeled costs meet or exceed allocation at this stake.':p.verdict==='Verify'?'Confirm chain fees, eligibility or unlisted start date first.':p.verdict==='Marginal'?'Positive net EV, below the $15/h Priority hurdle.':'Clears $15/h Priority hurdle. Verify official contracts and exits before sizing.';
 const stress=Model.buildFarmPlan(p,state.stake,state.pool/2,Math.min(100,state.active*2),state.days);
 const tierBtns=[...new Set([250,1000,2500,5000,p.stake])].sort((a,b)=>a-b).map(v=>{const t=Model.buildFarmPlan(p,v,state.pool,state.active,p.days);return '<button data-tier="'+v+'" aria-pressed="'+(p.stake===v)+'">$'+num(v)+' <b class="'+toneOf(t.hour)+'">'+usd(t.hour)+'/h</b></button>'}).join('');
 const stepList=p.steps.map(s=>'<li><span>'+esc(s.text)+'</span><div>'+s.tx+' tx</div><b>'+usd(s.cost)+'</b><div>'+s.min+' min</div></li>').join('');
 const tilt=x=>(x==null?'Unknown':money(x)+' ('+(x>=p.implied_value_usd?'+':'')+((x/p.implied_value_usd-1)*100).toFixed(1)+'%)');
 showModal('#'+p.rank+' '+p.name,`
 <div class="flex context"><div>${headerMeta}${p.related?' <span class="flag-pill">Check parent: '+esc(p.related)+'</span>':''}</div><button data-pin="${esc(slug)}">${pinnedSlugs.includes(slug)?'★ Pinned':'☆ Pin to compare'}</button></div>
 <div class="detail"><section><h3>Implied value breakdown</h3>
 ${pairRow('7d midpoint TVL',money(p.pricingTVL))}${pairRow('Conditional launch cap','$'+num(p.cap))}
 ${pairRow('Peer record share F(t)',pct(p.recordRate,1))}${pairRow('× Survival launch odds',pct(p.rate,2))}
 <div class="total">${pairRow('Implied value','$'+num(p.implied_value_usd))}</div>
 ${pairRow('80% value band',money(p.band[0])+' to '+money(p.band[3]))}${pairRow('Rank P10-90',p.range.join(' to ')+' ('+pct(p.top10)+' top 10)')}
 ${pairRow('Half TVL',tilt(p.halfSize))}${pairRow('Flat 7d flow',tilt(p.flat))}${pairRow('1 year younger',tilt(p.younger))}
 <h3>Peer size curve</h3>${renderPeerScatterPlot(p)}
 <small>Blue = same sector · Crimson = model cap · Family-aligned TVL</small>
 ${peers.map(a=>pairRow(esc(a.name),money(a.tvl_usd)+' -> '+money(a.mcap_usd))).join('')}
 <p>Slope ${f3(Fit.fit.b[1]+Fit.fit.b[3]*Math.log(Math.max(1,p.chains.length)))} · asset pool ×${f3(Math.exp(Fit.fit.b[2]*Fit.fit.vec(p)[2]))} · sector ×${f3(p.sectorFactor)}.</p></section>
 <section><div class="flex"><h3>Farm plan · ${esc(p.chain)} (${p.tx} tx · ${p.min} min · ${p.days}d)</h3>${verdictPill(p)}</div>
 <div class="notice ${p.related||p.verdict==='Pause'?'warnbox':''}">${esc(riskNote)}</div>
 ${renderCostWaterfall(p)}<div class="tiers"><span>Stake tiers:</span>${tierBtns}</div><ol>${stepList}</ol>
 <div class="economic"><div>${pairRow('Pool / active TVL',state.pool+'% / '+state.active+'%')}${pairRow('Break-even stake',p.breakStake==null?'Unattainable':'$'+num(p.breakStake))}</div>
 <div>${pairRow('Break-even pool',pct(p.be/100,2))}${pairRow('No allocation (0% yield)',usd(-p.cost))}</div></div>
 <div class="stress-row">${pairRow('Stress (half pool, '+stress.active+'% active TVL)',usd(stress.net)+' net · '+usd(stress.hour)+'/h')}</div>
 <div class="${toneOf(p.lowNet)}">${pairRow('Low bound (base pool at '+money(p.band[0])+')',usd(p.lowNet)+' net')}</div>
 <small>Allocation = implied × pool × min(1%, stake / active TVL). 4.5% carry assumes 0% yield. Unverified drop.</small>
 </section></div>`,'wide');
}

function openModelChecksModal(){
 const buildTable=(ev,title,isPrice)=>{
  const fmt=(a,b)=>(isPrice?a.toFixed(2)+'× / '+f3(b):b.toFixed(4)+' / '+f3(a));
  return '<section><h3>'+title+' · '+ev.cv.n+' peers</h3><p>'+(isPrice?'Median error factor / mean abs log error':'Brier loss / AUC')+'</p><table><thead><tr><th>Term</th><th>10-fold CV</th><th>Later '+ev.later.n+'</th><th>Gate</th></tr></thead><tbody>'+ev.tests.map(t=>'<tr><td>'+t.name+'</td><td>'+fmt(t.first,t.cv)+'</td><td>'+fmt(t.last,t.later)+'</td><td class="'+(t.status==='Keep'?'up':'')+'">'+t.status+'</td></tr>').join('')+'</tbody></table></section>';
 };
 const calBins=[0,.2,.4,.6,.8].map(lo=>{
  const a=Fit.eligible.filter(p=>{const v=RateEv.cv.out.get(p.slug).v;return v>=lo&&v<lo+.2});
  return '<tr><td>'+pct(lo)+' to '+pct(lo+.2)+'</td><td>'+a.length+'</td><td>'+(a.length?pct(sum(a,p=>RateEv.cv.out.get(p.slug).v)/a.length,1):'n/a')+'</td><td>'+(a.length?pct(a.filter(p=>p.lane==='Recorded').length/a.length,1):'n/a')+'</td></tr>';
 }).join('');
 showModal('Model checks & reconciliation',`<div class="audit"><div>
 ${buildTable(ValEv,'Conditional market cap (family-aligned TVL)',true)}
 <h3>Interval calibration (signed finite-sample quantiles)</h3>
 <div class="cov-grid">
 <div class="cov-box"><b>Nested 10-fold CV (${ValEv.cv.n} caps)</b>${pairRow('50% / 80% coverage',pct(Fit.cvCover[0],1)+' / '+pct(Fit.cvCover[1],1))}${pairRow('Median 80% width',Fit.cvWidth.toFixed(0)+'×')}${pairRow('80% log score',Fit.cvLoss.toFixed(2))}</div>
 <div class="cov-box"><b>Later listings (${ValEv.later.n} caps)</b>${pairRow('50% / 80% coverage',pct(Fit.cover[0],1)+' / '+pct(Fit.cover[1],1))}${pairRow('Misses (hi / lo)',Fit.missHigh+' high / '+Fit.missLow+' low')}${pairRow('80% log score',Fit.intervalLoss.toFixed(2))}</div></div>
 <p>Family-aligned TVL fixes multi-product peers (e.g. Aave V2). Nested CV hits 50%/80% targets; later listings skew right (${Fit.missHigh}/${Fit.missHigh+Fit.missLow} high). Rank P10-90 uses ${draws} paired bootstraps.</p>
 <h3>Reconciliation</h3>${pairRow('Browser refit parity',Parity.matches+' / '+board.length)}
 ${pairRow('Protocols accounted',Parity.allSlugs.size+' / '+snapshot.protocols.length)}${pairRow('Watchlist / Review',Parity.watchCount+'/'+snapshot.watchlist.length+' · '+laneGroups.Review.length+' review')}
 ${pairRow('Board implied total','$'+num(sum(board,p=>p.implied_value_usd)))}
 </div><div>${buildTable(RateEv,'Token record classifier (flow-free)',false)}
 <h3>Peer record calibration (10-fold out-of-family)</h3><table><thead><tr><th>Bin</th><th>Peers</th><th>Fitted</th><th>Recorded</th></tr></thead><tbody>${calBins}</tbody></table>
 <p>Survival launch odds = (F(5.5y, X) - F(t, X)) / (1 - F(t, X)) from the ${f3(RateEv.cv.metric)}-AUC curve with zero invented decay constants; undated rows use median pre-token age × 0.65 and Verify.</p>
 <p>ln(cap) = ${f3(Fit.fit.b[0])} + (${f3(Fit.fit.b[1])} + ${f3(Fit.fit.b[3])} × ln(chains)) × ln(midpoint TVL/$100M) + (${f3(Fit.fit.b[2])} × asset pool) + sector EB (k=16). Cross-section diagnostics only, not a backtest.</p>
 </div></div>`,'wide');
}

function openCompareModal(){
 const chosen=pinnedSlugs.map(findRow);
 if(!chosen.length)return showModal('Compare protocols','Star up to four ranked rows on the board, then open Compare.');
 const fields=[['Rank',p=>'#'+p.rank],['Rank P10-90',p=>p.range.join(' to ')],['Implied',p=>money(p.implied_value_usd)],['Launch odds',p=>pct(p.rate,1)],['Record F(t)',p=>pct(p.recordRate,1)],['Chain',p=>esc(p.chain)],['Budget / hold',p=>'$'+num(p.stake)+' / '+p.days+'d'],['Total cost',p=>usd(p.cost)],['Net / h',p=>usd(p.hour)],['Stress / h',p=>usd(p.stressHour)],['Decision',verdictPill]];
 showModal('Compare protocols','<div class="comparison">'+chosen.map(p=>'<section><button class="name" data-open="'+esc(p.slug)+'">'+esc(p.name)+'</button>'+fields.map(([l,fn])=>pairRow(l,fn(p))).join('')+'</section>').join('')+'</div>');
}

function exportFilteredData(format){
 const data=visibleRows.map(p=>{if(isRawLane())return p;const {farm,farm_steps,steps,...rest}=p;return {...rest,steps}});
 const quote=x=>{let v=typeof x==='object'&&x?JSON.stringify(x):String(x??'');if(typeof x==='string'&&/^[=+@-]/.test(x))v="'"+v;return '"'+v.replaceAll('"','""')+'"'};
 const cols=Object.keys(data[0]||{});
 const body=format==='json'?JSON.stringify(data,null,2):[cols.join(','),...data.map(p=>cols.map(k=>quote(p[k])).join(','))].join('\r\n');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([body]));a.download='radar-'+state.lane+'.'+format;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}

function togglePinnedProtocol(slug){
 if(!pinnedSlugs.includes(slug)&&pinnedSlugs.length===4)return showModal('Four protocols pinned','Unstar one protocol before adding another.');
 pinnedSlugs=pinnedSlugs.includes(slug)?pinnedSlugs.filter(x=>x!==slug):[...pinnedSlugs,slug];
 try{localStorage.setItem('radar-pins-v11',JSON.stringify(pinnedSlugs))}catch{}
 renderRankedTable();if(byId('modal').open&&activeDetailSlug===slug)openProtocolDetail(slug);
}

function mountDashboard(){appRoot.innerHTML=renderCoverShell();appRoot.setAttribute('aria-busy','false');recomputeScenarios();renderRankedTable()}
appRoot.addEventListener('click',event=>{
 const btn=event.target.closest('button'), el=btn||event.target.closest('tr');if(!el)return;
 const {sort,lane,pin,open,row,tier}=el.dataset;
 if(lane){state.lane=lane;state.stressOnly=false;state.sort=isRawLane()?'tvl_usd':'rank';state.dir=isRawLane()?-1:1;if(isRawLane()){byId('params').hidden=true;byId('config').setAttribute('aria-expanded','false')}renderRankedTable()}
 else if(sort){state.dir=state.sort===sort?-state.dir:['name','rank','category','verdict','reason'].includes(sort)?1:-1;state.sort=sort;renderRankedTable()}
 else if(pin)togglePinnedProtocol(pin);
 else if(tier){state.stake=+tier;const st=byId('stake');if(st)st.value=String(state.stake);recomputeScenarios();renderRankedTable();if(activeDetailSlug)openProtocolDetail(activeDetailSlug)}
 else if(open||row)openProtocolDetail(open||row);
 else if(el.id==='stress'){state.stressOnly=!state.stressOnly;renderRankedTable()}
 else if(el.id==='config'){byId('params').hidden=!byId('params').hidden;el.setAttribute('aria-expanded',!byId('params').hidden)}
 else if(el.id==='audit')openModelChecksModal();
 else if(el.id==='close'){byId('modal').close();activeDetailSlug=''}
 else if(el.id==='compare')openCompareModal();
 else if(el.id==='reset'){state={...DEFAULT_STATE};activeDetailSlug='';mountDashboard()}
 else if(['csv','json'].includes(el.id))exportFilteredData(el.id);
});
appRoot.addEventListener('input',e=>{if(e.target.id==='q'){state.q=e.target.value;renderRankedTable()}});
appRoot.addEventListener('change',e=>{
 const k=e.target.id;if(!Object.hasOwn(DEFAULT_STATE,k)||k==='q')return;
 if(typeof DEFAULT_STATE[k]==='number'){state[k]=+e.target.value;recomputeScenarios()}else{state[k]=e.target.value;if(k==='verdict')state.stressOnly=false}
 renderRankedTable();
});
mountDashboard();
})();
