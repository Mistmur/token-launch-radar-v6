// V10. Identical offline engine for the browser and the Node entrypoint.
(function(root){
'use strict';
const DAY_MS=86400000,HUBER_DELTA=1.1;
  const EXCL_CATS={'Cross Chain Bridge':'Cross-chain bridge',Bridge:'Bridge product','Canonical Bridge':'Canonical bridge','Liquid Staking':'Liquid staking derivative','Liquid Restaking':'Liquid restaking derivative','Restaked BTC':'Restaked BTC wrapper',CEX:'Centralized exchange'};
  const VERSIONED_RE=/\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/,WRAPPED_RE=/\b(wrapped|staked|staking)\b/i;
  const EXCH_RE=/^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
  const CHAIN_GAS={Solana:.04,Base:.08,Arbitrum:.14,Optimism:.1,Polygon:.05,BSC:.15,Binance:.15,Avalanche:.18,Sui:.03,Aptos:.03,Sonic:.04,Mantle:.06,Ink:.07,Unichain:.07,Monad:.05,Berachain:.08,'Hyperliquid L1':.05,Stellar:.02,Tron:.35,Flare:.05,Plasma:.06,Katana:.08,Corn:.08,Arc:.08,'Robinhood Chain':.08,Bittensor:.12,Sei:.04,Scroll:.12,Linea:.12,'zkSync Era':.12,Blast:.09,Gnosis:.03,Near:.03,Starknet:.1,TON:.06,Algorand:.01,Ripple:.01,Ronin:.01,Proton:.01,Noble:.02,Klaytn:.02,Kava:.02,XION:.02,CORE:.03,Provenance:.05,'Babylon Genesis':.05,'Reya Network':.05,Manta:.06,Stacks:.08,BSquared:.08,Mezo:.08,RSK:.15,Bitcoin:2.5,Ethereum:5.5};

  const bySlug=(a,b)=>(a.slug<b.slug?-1:a.slug>b.slug?1:0),clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x)),roundN=(x,d)=>{const f=10**d;return Math.round(x*f)/f},f2=x=>x.toFixed(2),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),sigmoid=z=>(z>=0?1/(1+Math.exp(-z)):Math.exp(z)/(1+Math.exp(z))),hasToken=p=>p.gecko_id!==null||p.symbol!==null||p.mcap_usd!==null;
  const median=arr=>{if(!arr.length)return 0;const s=arr.slice().sort((a,b)=>a-b),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])*.5};
  const quantile=(s,q)=>{if(!s.length)return 0;const i=(s.length-1)*q,lo=Math.floor(i),hi=Math.ceil(i);return s[lo]+(s[hi]-s[lo])*(i-lo)};
  const ageDays=(asOf,at)=>{if(!at)return null;const a=Date.parse(`${asOf}T00:00:00Z`),b=Date.parse(`${at}T00:00:00Z`);return Number.isFinite(a)&&Number.isFinite(b)?Math.max(0,Math.floor((a-b)/DAY_MS)):null};
  const slugNoise=s=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return((h>>>0)/4294967296)*2-1};


  function solveLinear(A,b){const n=b.length,M=A.map((r,i)=>r.concat([b[i]]));for(let c=0;c<n;c++){let p=c;for(let r=c+1;r<n;r++)if(Math.abs(M[r][c])>Math.abs(M[p][c]))p=r;[M[c],M[p]]=[M[p],M[c]];if(Math.abs(M[c][c])<1e-12)continue;for(let r=c+1;r<n;r++){const f=M[r][c]/M[c][c];for(let k=c;k<=n;k++)M[r][k]-=f*M[c][k]}}const x=new Array(n).fill(0);for(let i=n-1;i>=0;i--){let s=M[i][n];for(let j=i+1;j<n;j++)s-=M[i][j]*x[j];x[i]=Math.abs(M[i][i])>1e-12?s/M[i][i]:0}return x}

  /** Huber IRLS regression in log(mcap) space with MAD scale and L2 ridge on slopes. */
  function fitHuberSizeCurve(X,y,l2=.01,delta=HUBER_DELTA,iters=30){const n=X.length,d=X[0].length,w=new Array(n).fill(1);let b=new Array(d).fill(0);for(let it=0;it<iters;it++){const A=Array.from({length:d},(_,r)=>Array.from({length:d},(_,c)=>(r===c&&r>0?l2:0))),v=new Array(d).fill(0);for(let m=0;m<n;m++){const wm=w[m],xm=X[m],ym=y[m];for(let i=0;i<d;i++){v[i]+=wm*xm[i]*ym;for(let j=0;j<d;j++)A[i][j]+=wm*xm[i]*xm[j]}}b=solveLinear(A,v);const ar=X.map((xm,m)=>Math.abs(y[m]-dot(b,xm))),t=delta*Math.max(median(ar)*1.4826,.25);for(let m=0;m<n;m++)w[m]=ar[m]<=t?1:t/ar[m]}return b}


  function fitLogReg(X,y,l2=5,iters=50){const n=X.length,d=X[0].length,w=new Array(d).fill(0);for(let it=0;it<iters;it++){const H=Array.from({length:d},(_,r)=>Array.from({length:d},(_,c)=>(r===c&&r>0?l2:0))),g=Array.from({length:d},(_,r)=>(r>0?-l2*w[r]:0));for(let k=0;k<n;k++){const xk=X[k],pk=sigmoid(dot(w,xk)),wk=Math.max(pk*(1-pk),1e-6),df=y[k]-pk;for(let i=0;i<d;i++){g[i]+=df*xk[i];for(let j=0;j<d;j++)H[i][j]+=wk*xk[i]*xk[j]}}const st=solveLinear(H,g);let mx=0;for(let i=0;i<d;i++){w[i]+=st[i];mx=Math.max(mx,Math.abs(st[i]))}if(mx<1e-7)break}return w}
  function computeAuc(yT,yP){const ps=yT.map((y,i)=>[yP[i],y]).sort((a,b)=>a[0]-b[0]),pos=yT.reduce((s,y)=>s+y,0),neg=yT.length-pos;if(!pos||!neg)return .5;let rs=0,i=0;while(i<ps.length){let e=i;while(e<ps.length&&ps[e][0]===ps[i][0])e++;const ar=.5*(i+e-1)+1;for(let k=i;k<e;k++)if(ps[k][1]===1)rs+=ar;i=e}return(rs-pos*(pos+1)*.5)/(pos*neg)}


  function mulberry32(seed){let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)>>>0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296}}


const log=Math.log, exp=Math.exp, avg=a=>a.reduce((s,x)=>s+x,0)/a.length;
const family=p=>p.slug.split('-')[0], sector=p=>p.category||'Other';
function classifyUniverse(s){
 const watch=new Set(s.watchlist), live=[], excluded=[], review=[], candidates=[];
 const counts=new Map(), famTvl=new Map(), tokens=new Map();
 const sorted=s.protocols.slice().sort(bySlug);
 for(const p of sorted){
  const f=family(p);
  counts.set(f,1+(counts.get(f)||0));
  famTvl.set(f,(famTvl.get(f)||0)+p.tvl_usd);
  if(hasToken(p)&&!tokens.has(f))tokens.set(f,p.name);
 }
 const rows=sorted.map(p=>{
  const f=family(p), age=ageDays(s.as_of,p.listed_at), w=watch.has(p.slug);
  const reason=EXCL_CATS[p.category] || (VERSIONED_RE.test(p.name)?'Versioned pool':
   WRAPPED_RE.test(p.name)?'Wrapped or staking':EXCH_RE.test(p.name)?'Exchange brand':
   p.category==='Stablecoin Wrapper'?'Stablecoin wrapper':'');
  const related=!hasToken(p)?(tokens.get(f)||null):null;
  const lane=hasToken(p)?'Recorded':w?'Watchlist':reason?'Excluded':(p.tvl_usd>=s.floor_usd||related)?'Review':'Early';
  const revReason=p.tvl_usd>=s.floor_usd?'Above floor, off list · check parent':'Matches live-token family ('+related+') · check parent';
  const r={...p,siblings:counts.get(f)-1,otherTvl:Math.max(0,famTvl.get(f)-p.tvl_usd),related,lane,
   age,reason:lane==='Review'?revReason:lane==='Excluded'?reason:'',
   flag:lane==='Review'?(p.tvl_usd>=s.floor_usd?'Above floor, off list':'Live-token family match'):w&&related?'Live-token sibling ('+related+')':w&&reason?reason:''};
  (lane==='Recorded'?live:lane==='Excluded'?excluded:lane==='Review'?review:candidates).push(r);
  return r;
 });
 const eligible=rows.filter(p=>!EXCL_CATS[p.category]);
 const caps=eligible.filter(p=>p.mcap_usd>0);
 return {rows,candidates,live,excluded,review,caps,eligible};
}
const size=p=>log(p.tvl_usd/1e8), flow=p=>clamp(p.change_7d??0,-40,40)/20;
const age=p=>Math.min((p.age??1095)/365,3);
const base=p=>log(Math.max(1,Math.round(p.tvl_usd*.25*(1+clamp(p.change_7d??0,-60,120)/200)*(.6+Math.min(p.age??365,1095)/1095*.4))));
const asset=p=>+/curator|allocator|rwa|yield|cdp|lending|vault|staking pool|stablecoin/i.test(p.category);
function fitPrice(tr,terms){
 const vec=p=>[1,size(p),...terms.filter(t=>t!=='Sector').map(t=>t==='Asset pool'?asset(p):t==='Size × chains'?size(p)*log(Math.max(1,p.chains.length)):t==='Age'?age(p):t==='Flow'?flow(p):slugNoise(p.slug))];
 const X=tr.map(vec), y=tr.map(p=>log(p.mcap_usd));
 const b=fitHuberSizeCurve(X,y,64,1.35,18), cats=new Map();
 if(terms.includes('Sector'))tr.forEach((p,i)=>{
  const c=sector(p),a=cats.get(c)||[0,0];
  a[0]+=clamp(y[i]-dot(b,X[i]),-2.5,2.5);a[1]++;cats.set(c,a)
 });
 function adjust(p){const [s,n]=cats.get(sector(p))||[0,0];return s/(n+16)}
 return {b,adjust,vec,predict:p=>dot(b,vec(p))+adjust(p)};
}
const label=p=>+hasToken(p);
function fitRate(tr,terms){
 const cats=new Map(), families=new Map(), total=sumLabels(tr);
 function sumLabels(ps){return ps.reduce((a,p)=>a+label(p),0)}
 for(const p of tr){
  const c=sector(p), a=cats.get(c)||[0,0];a[0]+=label(p);a[1]++;cats.set(c,a);
  for(const k of [family(p),family(p)+'|'+c]){const b=families.get(k)||[0,0];b[0]+=label(p);b[1]++;families.set(k,b)}
 }
 // Leave each training family out of its sector feature. Test families are held out together.
 const vec=(p,train=false)=>{
  const [s,n]=cats.get(sector(p))||[0,0],a=age(p),v=size(p);
  const [hits,count]=train?families.get(family(p)+'|'+sector(p)):[0,0];
  const [pos,rows]=train?families.get(family(p)):[0,0];
  const prior=(total-pos)/(tr.length-rows);
  const q=(s-hits+12*prior)/(n-count+12);
  const x=[1];
  for(const t of terms){
   if(t==='Age')x.push(Math.min(a,2),Math.max(0,a-2),+(p.age==null));
   if(t==='Size')x.push(v,v*(a-1.5));
   if(t==='Sector')x.push(log(q/(1-q)));
   if(t==='Family')x.push(+(p.siblings>0),log(1+p.siblings),log(1+p.otherTvl/1e7));
   if(t==='Shape')x.push(Math.max(0, -v-1),Math.max(0,v-1));
   if(t==='Network')x.push(+p.chains.includes('Ethereum'),+p.chains.includes('Solana'));
   if(t==='Breadth')x.push(log(1+p.chains.length));
   if(t==='Asset pool')x.push(asset(p));
   if(t==='Product')x.push(+VERSIONED_RE.test(p.name),+WRAPPED_RE.test(p.name));
   if(t==='Noise')x.push(slugNoise(p.slug));
  }
  return x
 };
 const b=fitLogReg(tr.map(p=>vec(p,true)),tr.map(label),2,12);
 return {b,predict:p=>sigmoid(dot(b,vec(p))),vec}
}
function splits(ps){
 const groups=Array.from({length:10},()=>[]);
 const ids=new Map();
 for(const p of ps){const k=family(p);if(!ids.has(k))ids.set(k,ids.size%10);groups[ids.get(k)].push(p)}
 const cv=groups.map((test,i)=>[ps.filter(p=>ids.get(family(p))!==i),test]);
 const d=ps.filter(p=>p.listed_at).sort((a,b)=>a.age-b.age||bySlug(a,b));

 const later=[];for(const i of [4,3,2,1]){const lo=d[Math.floor(d.length*i/10)].age,hi=i===1?-1:d[Math.floor(d.length*(i-1)/10)].age;const test=d.filter(p=>p.age<lo&&p.age>=hi),held=new Set(test.map(family));later.push([d.filter(p=>p.age>=lo&&!held.has(family(p))),test])}return {cv,later}
}
function evaluate(ps,kind){
 const sp=splits(ps), price=kind==='price', tests=[];
 function run(terms,folds){
  const y=[],pred=[],out=new Map(),errors=[];
  for(const [tr,te] of folds){
   const model=terms===null?{predict:price?base:()=>avg(tr.map(label))}:price?fitPrice(tr,terms):fitRate(tr,terms);
   for(const p of te){
    const v=model.predict(p),t=price?log(p.mcap_usd):label(p);
    y.push(t);pred.push(v);errors.push(t-v);out.set(p.slug,{v,model});
   }
  }
  return {loss:avg(errors.map(x=>price?Math.abs(x):x*x)),metric:price?exp(median(errors.map(Math.abs))):computeAuc(y,pred),out,errors,n:y.length}
 }
 function test(name,terms,ref){
  const cv=run(terms,sp.cv),later=run(terms,sp.later);
  const pass=!ref||cv.loss<ref.cv.loss&&later.loss<ref.later.loss;
  const status=terms===null?'Base':name==='Noise'?'Control':!ref?'Core':pass?'Keep':'Omit';
  tests.push({name,status,cv:cv.loss,later:later.loss,first:cv.metric,last:later.metric});
  return {cv,later,pass,terms}
 }
 test(price?'Kit formula':'Train share',null);
 let active=test(price?'Log TVL':'Age',price?[]:['Age']);
 for(const name of price?['Sector','Asset pool','Size × chains','Flow','Age','Noise']:['Size','Family','Sector','Shape','Asset pool','Product','Network','Breadth','Noise']){
  const next=test(name,[...active.terms,name],active);
  if(next.pass&&name!=='Noise')active=next;
 }
 return {...active,tests,sp}
}

// Growth is a transparent scenario, separate from the structural token-record model.
// Use the geometric midpoint of today's TVL and one repeat of this week's move.
const trend=p=>Math.sqrt(1+flow(p)/5);
const midpoint=p=>({...p,tvl_usd:p.tvl_usd*trend(p)});
const priceAt=(model,p)=>model.predict(midpoint(p));
function calibrate(train,terms){
 const errors=[];
 for(const [a,b] of splits(train).cv){
  const fit=fitPrice(a,terms);
  for(const p of b)errors.push(log(p.mcap_usd)-priceAt(fit,p));
 }
 errors.sort((a,b)=>a-b);
 const n=errors.length;
 const q=[.1,.25,.75,.9].map(t=>errors[clamp((t<.5?Math.floor:Math.ceil)((n+1)*t)-1,0,n-1)]);
 const full=fitPrice(train,terms);
 return p=>q.map(v=>priceAt(full,p)+v)
}
// Cross-fit the token signal. Each row uses a fit that has never seen its prefix group.
const order=(a,b)=>b.implied_value_usd-a.implied_value_usd||bySlug(a,b);
function refit(s){
 const u=classifyUniverse(s), v=evaluate(u.caps,'price'), r=evaluate(u.eligible,'rate');
 const fit=fitPrice(u.caps,v.terms);
 const interval=calibrate(u.caps,v.terms);
 function moved(k){
  const e=u.caps.filter(p=>v[k].out.has(p.slug)).map(p=>Math.abs(log(p.mcap_usd)-priceAt(v[k].out.get(p.slug).model,p)));
  return [exp(median(e)),avg(e)]
 }
 const [first,cv]=moved('cv'),[last,later]=moved('later');
 v.tests.push({name:'7d midpoint',first,cv,last,later,status:'Scenario'});
 const hits=[[],[]],width=[],loss=[];
 let missHigh=0,missLow=0;
 for(const [train,test] of v.sp.later){
  const band=calibrate(train,v.terms);
  for(const p of test){
   const [low,q1,q3,high]=band(p),y=log(p.mcap_usd);
   width.push(exp(high-low));loss.push(high-low+10*Math.max(0,low-y,y-high));
   hits[0].push(+(y>=q1&&y<=q3));hits[1].push(+(y>=low&&y<=high));
   if(y>high)missHigh++;else if(y<low)missLow++;
  }
 }
 const cvHits=[[],[]],cvW=[],cvL=[];
 for(const [train,test] of v.sp.cv){
  const band=calibrate(train,v.terms);
  for(const p of test){
   const [low,q1,q3,high]=band(p),y=log(p.mcap_usd);
   cvW.push(exp(high-low));cvL.push(high-low+10*Math.max(0,low-y,y-high));
   cvHits[0].push(+(y>=q1&&y<=q3));cvHits[1].push(+(y>=low&&y<=high));
  }
 }
 const ranked=u.candidates.map(p=>{
  const {v:raw,model}=r.cv.out.get(p.slug),rate=roundN(raw,10);
  const cap=Math.round(exp(priceAt(fit,p)));
  const value=Math.max(1,Math.round(cap*rate));
  const neutral={...p,change_7d:0};
  const score=x=>Math.round(Math.round(exp(priceAt(fit,x)))*roundN(model.predict(x),10));
  return {...p,cap,rate,implied_value_usd:value,pricingTVL:Math.round(midpoint(p).tvl_usd),
   band:interval(p).map(x=>Math.round(exp(x)*rate)),sectorFactor:roundN(exp(fit.adjust(p)),10),
   halfSize:score({...p,tvl_usd:p.tvl_usd/2}),flat:p.change_7d==null?null:score(neutral),younger:p.age==null?null:score({...p,age:Math.max(0,p.age-365)})};
 }).sort(order).map((p,i)=>({...p,rank:i+1}));
 return {...u,v,r,fit,ranked,cover:hits.map(avg),width:median(width),intervalLoss:avg(loss),missHigh,missLow,cvCover:cvHits.map(avg),cvWidth:median(cvW),cvLoss:avg(cvL),first,last}
}
// Fixed feature specification, shared resampling weights for cap and incidence.
// Every repeat preserves the same group holdouts as the point estimates.
function bootstrap(u,B=200){
 const rng=mulberry32(71213),ranks=new Map(u.ranked.map(p=>[p.slug,[]]));
 const main=u.r.sp.cv.map(([tr,te])=>[tr,te.filter(p=>ranks.has(p.slug))]);
 const families=[...new Set(u.eligible.map(family))];
 for(let i=0;i<B;i++){
  const freq=new Map();
  for(let j=0;j<families.length;j++){
   const k=families[Math.floor(rng()*families.length)];
   freq.set(k,(freq.get(k)||0)+1)
  }
  const draw=ps=>ps.flatMap(p=>Array(freq.get(family(p))||0).fill(p));
  const curve=fitPrice(draw(u.caps),u.v.terms),a=[];
  for(const [tr,te] of main){
   const m=fitRate(draw(tr),u.r.terms);
   for(const p of te)a.push({slug:p.slug,implied_value_usd:Math.round(Math.round(exp(priceAt(curve,p)))*roundN(m.predict(p),10))});
  }
  a.sort(order).forEach((p,j)=>ranks.get(p.slug).push(j+1));
 }
 for(const p of u.ranked){
  const a=ranks.get(p.slug).sort((x,y)=>x-y);
  p.range=[.1,.9].map(q=>Math.round(quantile(a,q)));
  p.top10=a.filter(n=>n<=10).length/B;
 }
}
function buildBoard(u){
 return u.ranked.map(p=>{
  const {steps,...farm}=plan(p);
  return {...p,farm_steps:steps.map(t=>t.text+' · '+t.tx+' tx · $'+f2(t.cost)+' · '+t.min+' min'),farm};
 })
}

// Scenario assumptions only. Product routes, eligibility, prices and fees require verification.
const routes=[
 [/curator|allocator/i,'locate the named manager, inspect vault mandates, caps and withdrawal queues','test a vault deposit and match shares to the preview','check share price and exit queue','redeem shares after the queue clears'],
 [/leveraged|lending|collateral|cdp/i,'check supply caps, oracle status and available withdrawal liquidity','test a supply-only position without borrowing or leverage','check utilization and collateral restrictions','withdraw supplied assets and clear approvals'],
 [/dex|liquidity/i,'inspect pool depth, fee tier and both assets for depeg risk','test balanced liquidity only if both assets are already held','compare fees against divergence loss','remove liquidity and collect fees'],
 [/rwa|cedefi|card|otc/i,'verify jurisdiction, identity checks, minimum size and redemption rights','test an allowed subscription only after approval','review issuer statements and redemption windows','request redemption and reconcile settlement'],
 [/deriv|basis|prediction/i,'check regional restrictions, settlement rules and funding exposure','test collateral deposit only, without a leveraged bet','review funding and collateral release rules','cancel open orders and withdraw free collateral'],
 [/payment|^chain$/i,'check native fees, supported wallets and a reversible funding route','test a small native transfer to a second address you control','verify finality and available balance','return unused funds on the same network'],
 [/insurance/i,'check exclusions, applicable cover and the claims window','obtain a quote and stop if the premium exceeds budget','verify cover dates and incident notices','let cover expire and release unused funds'],
 [/staking|restaking|btc|wrapper/i,'verify custody, lock period, redemption path and slashing terms','test a small mint or delegation only if redeemable','check backing and exit delays','request release and verify the underlying asset'],
 [/yield|farm|index|stablecoin|incentive/i,'inspect the underlying basket, lock terms and reward source','test a deposit and reconcile the receipt amount','inspect basket drift and pending rewards','redeem units and revoke unused allowances']
];
function plan(p,stake=0,pool=5,active=40,days=0){
 const route=routes.find(a=>a[0].test(p.category))||[null,'verify supported assets and withdrawal terms','test the smallest reversible action','check receipts and liquidity','reverse the test and reconcile the balance'];
 const gas=c=>CHAIN_GAS[c]??.75,chain=p.chains.slice().sort((a,b)=>gas(a)-gas(b))[0]||'unconfirmed network';
 const unit=gas(chain);
 stake=stake|| (unit>=2?2500:1000);
 days=days|| ((p.age==null?56:p.age<180?70:p.age<365?56:42)+(/stak|btc|wrapper|insurance|rwa|cedefi|card|otc/i.test(p.category)?14:0));
 const weeks=Math.floor(days/7),friction=roundN(stake*.001,2),carry=roundN(stake*.045*days/365,2);
 const stress=p.change_7d!=null&&p.change_7d<=-10;
 const lp=/dex|liquidity/i.test(p.category),restricted=/rwa|cedefi|card|otc/i.test(p.category);
 const locked=/stak|btc|wrapper|insurance/i.test(p.category);
 const threshold=roundN(.1*p.tvl_usd,0);
 const steps=[];
 function add(text,tx,min,extra=0){steps.push({text,tx,min,cost:roundN(unit*tx+extra,2)})}
 add(p.name+' on '+chain+' · '+route[1]+'. Verify the official app, asset and contract.'+(p.related?' Check possible token link to '+p.related+'.':p.flag||p.siblings?' Resolve parent or wrapper first.':''),0,restricted?30:p.flag||p.siblings?18:10);
 add('Day 1 · Reserve up to $'+stake+' on '+chain+' in a separate wallet. Budget native fees before signing.',1,6);
 add('Pilot · '+route[2]+'. Limit the pilot to $'+Math.min(stake*.05,100)+'.',lp?3:2,lp?18:12);
 add((locked||restricted?'After release window · Verify redemption.':'Day 2 · Prove a partial exit.')+' Scale only if eligible and within budget. Allow 10 bp round trip.',2,locked||restricted?20:12,friction);
 add('Weekly × '+weeks+' · '+route[3]+'. Log the receipt. Stop on impaired exits, depeg or a 10% weekly TVL loss (~$'+roundN(threshold/1e6,2)+'M here).',0,weeks*(lp?9:locked?7:5));
 add('Through day '+days+' · Charge 4.5% T-bill carry (assuming 0% verified protocol yield). Recheck dilution and official terms halfway.',0,5,carry);
 add('Day '+days+' · '+route[4]+'. Check settlement and revoke any remaining permissions.',lp?3:2,locked?18:10);
 add('Only if announced · Verify eligibility and contract through the official app. Skip unsolicited claims. Keep the receipt.',1,8);
 const cost=roundN(steps.reduce((a,x)=>a+x.cost,0),2),min=steps.reduce((a,x)=>a+x.min,0);
 const share=Math.min(.01,stake/(p.tvl_usd*active/100)),gross=roundN(p.implied_value_usd*pool/100*share,2);
 const net=roundN(gross-cost,2),hour=roundN(net*60/min,2),be=100*cost/(share*p.implied_value_usd);
 const stop=p.flag||p.related||p.siblings||!p.chains.length||CHAIN_GAS[chain]==null||restricted||locked?'Verify':/insurance|payment|^chain$|prediction|card|deriv|basis/i.test(p.category)?'Verify':null;
 const verdict=stress?'Pause':(stop||p.change_7d==null||p.age==null)?'Verify':hour>=15?'Priority':net>0?'Marginal':'Skip';
 const margin=p.implied_value_usd*pool/(p.tvl_usd*active)-.001-.045*days/365;
 const first=margin>0?Math.ceil(steps.reduce((n,t)=>n+t.tx,0)*unit/margin):Infinity;
 const breakStake=first<=p.tvl_usd*active*.0001?first:null;
 const tx=steps.reduce((n,t)=>n+t.tx,0);
 return {chain,unit,tx,breakStake,assumed:CHAIN_GAS[chain]==null,stake,pool,active,days,gas:roundN(tx*unit,2),friction,carry,cost,min,gross,net,hour,be,verdict,steps};
}
const api={refit,bootstrap,buildBoard,plan,order};
if(typeof module!=='undefined')module.exports=api;
root.Radar=api
})(globalThis);
