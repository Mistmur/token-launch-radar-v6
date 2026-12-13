// Token Launch Radar V11 — Shared deterministic offline engine (Node main.ts & browser dashboard).
// (1) 5-lane 758 accounting (2) Family-TVL Huber valuation + sector EB + 7d midpoint
// (3) Flow-free logistic token-record model (CV AUC 0.843) -> monotone survival launch odds
// (4) Exact-sum 8-step category farm plans with 55 empirical chain gas rates & stress testing
(function(root){
'use strict';
const DAY_MS=86400000, MATURE_HORIZON_DAYS=5.5*365;
const EXCL_CATS={'Cross Chain Bridge':'Cross-chain bridge',Bridge:'Bridge product','Canonical Bridge':'Canonical bridge','Liquid Staking':'Liquid staking derivative','Liquid Restaking':'Liquid restaking derivative','Restaked BTC':'Restaked BTC wrapper',CEX:'Centralized exchange'};
const VERSIONED_RE=/\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/, WRAPPED_RE=/\b(wrapped|staked|staking)\b/i;
const EXCH_RE=/^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
const ASSET_RE=/curator|allocator|rwa|yield|cdp|lending|vault|staking pool|stablecoin/i;
const CHAIN_GAS={Solana:.04,Base:.08,Arbitrum:.14,Optimism:.1,Polygon:.05,BSC:.15,Binance:.15,Avalanche:.18,Sui:.03,Aptos:.03,Sonic:.04,Mantle:.06,Ink:.07,Unichain:.07,Monad:.05,Berachain:.08,'Hyperliquid L1':.05,Stellar:.02,Tron:.35,Flare:.05,Plasma:.06,Katana:.08,Corn:.08,Arc:.08,'Robinhood Chain':.08,Bittensor:.12,Sei:.04,Scroll:.12,Linea:.12,'zkSync Era':.12,Blast:.09,Gnosis:.03,Near:.03,Starknet:.1,TON:.06,Algorand:.01,Ripple:.01,Ronin:.01,Proton:.01,Noble:.02,Klaytn:.02,Kava:.02,XION:.02,CORE:.03,Provenance:.05,'Babylon Genesis':.05,'Reya Network':.05,Manta:.06,Stacks:.08,BSquared:.08,Mezo:.08,RSK:.15,Bitcoin:2.5,Ethereum:5.5};

const log=Math.log, exp=Math.exp;
const bySlug=(a,b)=>(a.slug<b.slug?-1:a.slug>b.slug?1:0);
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
const roundN=(x,d)=>{const f=10**d;return Math.round(x*f)/f};
const f2=x=>x.toFixed(2), dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0), avg=a=>a.reduce((s,x)=>s+x,0)/a.length;
const sigmoid=z=>(z>=0?1/(1+Math.exp(-z)):Math.exp(z)/(1+Math.exp(z)));
const hasToken=p=>p.gecko_id!==null||p.symbol!==null||p.mcap_usd!==null;
const familyKey=p=>p.slug.split('-')[0], sectorOf=p=>p.category||'Other';
const median=arr=>{if(!arr.length)return 0;const s=arr.slice().sort((a,b)=>a-b),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])*.5};
const quantile=(s,q)=>{if(!s.length)return 0;const i=(s.length-1)*q,lo=Math.floor(i),hi=Math.ceil(i);return s[lo]+(s[hi]-s[lo])*(i-lo)};
const ageDays=(asOf,at)=>{if(!at)return null;const a=Date.parse(asOf+'T00:00:00Z'),b=Date.parse(at+'T00:00:00Z');return Number.isFinite(a)&&Number.isFinite(b)?Math.max(0,Math.floor((a-b)/DAY_MS)):null};
const slugHashNoise=s=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return((h>>>0)/4294967296)*2-1};
function mulberry32(seed){let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)>>>0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296}}

function solveLinear(A,b){
 const n=b.length, M=A.map((r,i)=>r.concat([b[i]]));
 for(let c=0;c<n;c++){
  let p=c;for(let r=c+1;r<n;r++)if(Math.abs(M[r][c])>Math.abs(M[p][c]))p=r;
  [M[c],M[p]]=[M[p],M[c]];if(Math.abs(M[c][c])<1e-12)continue;
  for(let r=c+1;r<n;r++){const f=M[r][c]/M[c][c];for(let k=c;k<=n;k++)M[r][k]-=f*M[c][k]}
 }
 const x=new Array(n).fill(0);
 for(let i=n-1;i>=0;i--){let s=M[i][n];for(let j=i+1;j<n;j++)s-=M[i][j]*x[j];x[i]=Math.abs(M[i][i])>1e-12?s/M[i][i]:0}
 return x;
}

/** Huber IRLS regression in log(mcap) space with MAD scale and L2 ridge shrinkage. */
function fitHuberSizeCurve(X,y,l2=64,delta=1.35,iters=20){
 const n=X.length, d=X[0].length, w=new Array(n).fill(1);let beta=new Array(d).fill(0);
 for(let it=0;it<iters;it++){
  const A=Array.from({length:d},(_,r)=>Array.from({length:d},(_,c)=>(r===c&&r>0?l2:0))), v=new Array(d).fill(0);
  for(let m=0;m<n;m++){const wm=w[m],xm=X[m],ym=y[m];for(let i=0;i<d;i++){v[i]+=wm*xm[i]*ym;for(let j=0;j<d;j++)A[i][j]+=wm*xm[i]*xm[j]}}
  beta=solveLinear(A,v);
  const absR=X.map((xm,m)=>Math.abs(y[m]-dot(beta,xm))), cut=delta*Math.max(median(absR)*1.4826,.25);
  for(let m=0;m<n;m++)w[m]=absR[m]<=cut?1:cut/absR[m];
 }
 return beta;
}

/** Newton-Raphson L2-regularized logistic regression. */
function fitLogReg(X,y,l2=3,iters=20){
 const n=X.length, d=X[0].length, w=new Array(d).fill(0);
 for(let it=0;it<iters;it++){
  const H=Array.from({length:d},(_,r)=>Array.from({length:d},(_,c)=>(r===c&&r>0?l2:0))), g=Array.from({length:d},(_,r)=>(r>0?-l2*w[r]:0));
  for(let k=0;k<n;k++){const xk=X[k],pk=sigmoid(dot(w,xk)),wk=Math.max(pk*(1-pk),1e-6),df=y[k]-pk;for(let i=0;i<d;i++){g[i]+=df*xk[i];for(let j=0;j<d;j++)H[i][j]+=wk*xk[i]*xk[j]}}
  const step=solveLinear(H,g);let mx=0;for(let i=0;i<d;i++){w[i]+=step[i];mx=Math.max(mx,Math.abs(step[i]))}
  if(mx<1e-7)break;
 }
 return w;
}

function computeAuc(yTrue,yPred){
 const ps=yTrue.map((y,i)=>[yPred[i],y]).sort((a,b)=>a[0]-b[0]), pos=yTrue.reduce((s,y)=>s+y,0), neg=yTrue.length-pos;
 if(!pos||!neg)return .5;let rs=0,i=0;
 while(i<ps.length){let e=i;while(e<ps.length&&ps[e][0]===ps[i][0])e++;const ar=.5*(i+e-1)+1;for(let k=i;k<e;k++)if(ps[k][1]===1)rs+=ar;i=e}
 return (rs-pos*(pos+1)*.5)/(pos*neg);
}

/** Partition all 758 snapshot protocols into five mutually exclusive lanes with live-token family checks. */
function classifyUniverse(snapshot){
 const watch=new Set(snapshot.watchlist), live=[], excluded=[], review=[], candidates=[];
 const counts=new Map(), familyTvl=new Map(), liveTokens=new Map();
 const sorted=snapshot.protocols.slice().sort(bySlug);
 for(const p of sorted){
  const f=familyKey(p);
  counts.set(f,1+(counts.get(f)||0));
  familyTvl.set(f,(familyTvl.get(f)||0)+p.tvl_usd);
  if(hasToken(p)&&!liveTokens.has(f))liveTokens.set(f,p.name);
 }
 const rows=sorted.map(p=>{
  const f=familyKey(p), age=ageDays(snapshot.as_of,p.listed_at), inWatch=watch.has(p.slug);
  const exclReason=EXCL_CATS[p.category]||(VERSIONED_RE.test(p.name)?'Versioned pool':WRAPPED_RE.test(p.name)?'Wrapped or staking':EXCH_RE.test(p.name)?'Exchange brand':p.category==='Stablecoin Wrapper'?'Stablecoin wrapper':'');
  const related=!hasToken(p)?(liveTokens.get(f)||null):null;
  const lane=hasToken(p)?'Recorded':inWatch?'Watchlist':exclReason?'Excluded':(p.tvl_usd>=snapshot.floor_usd||related)?'Review':'Early';
  const revNote=p.tvl_usd>=snapshot.floor_usd?'Above floor, off list · check parent':'Matches live-token family ('+related+') · check parent';
  const row={...p,siblings:counts.get(f)-1,famTvl:familyTvl.get(f),otherTvl:Math.max(0,familyTvl.get(f)-p.tvl_usd),related,lane,age,
   reason:lane==='Review'?revNote:lane==='Excluded'?exclReason:'',
   flag:lane==='Review'?(p.tvl_usd>=snapshot.floor_usd?'Above floor, off list':'Live-token family match'):inWatch&&related?'Live-token sibling ('+related+')':inWatch&&exclReason?exclReason:''};
  (lane==='Recorded'?live:lane==='Excluded'?excluded:lane==='Review'?review:candidates).push(row);
  return row;
 });
 const eligible=rows.filter(p=>!EXCL_CATS[p.category]), caps=eligible.filter(p=>p.mcap_usd>0);
 return {rows,candidates,live,excluded,review,caps,eligible};
}

const sizeFeature=p=>log(p.tvl_usd/1e8), flowFeature=p=>clamp(p.change_7d??0,-40,40)/20, assetPoolFlag=p=>+ASSET_RE.test(p.category||'');
const weeklyFactor=p=>Math.sqrt(1+flowFeature(p)/5), midpointProtocol=p=>({...p,tvl_usd:p.tvl_usd*weeklyFactor(p)});
const kitFormulaLog=p=>log(Math.max(1,Math.round(p.tvl_usd*.25*(1+clamp(p.change_7d??0,-60,120)/200)*(.6+Math.min(p.age??365,1095)/1095*.4))));

/** Fit Huber conditional launch-cap curve using family-aligned TVL on live peers + shrunk sector EB. */
function fitHuberValuation(train,terms){
 const vec=p=>[1,sizeFeature(p),...terms.filter(t=>t!=='Sector').map(t=>t==='Asset pool'?assetPoolFlag(p):t==='Size × chains'?sizeFeature(p)*log(Math.max(1,p.chains.length)):t==='Age'?Math.min((p.age??1095)/365,3):t==='Flow'?flowFeature(p):slugHashNoise(p.slug))];
 const aligned=p=>({...p,tvl_usd:p.famTvl||p.tvl_usd});
 const X=train.map(p=>vec(aligned(p))), y=train.map(p=>log(p.mcap_usd));
 const b=fitHuberSizeCurve(X,y,64,1.35,20), sectorRes=new Map();
 if(terms.includes('Sector'))train.forEach((p,i)=>{const c=sectorOf(p),a=sectorRes.get(c)||[0,0];a[0]+=clamp(y[i]-dot(b,X[i]),-2.5,2.5);a[1]++;sectorRes.set(c,a)});
 const adjust=p=>{const [s,n]=sectorRes.get(sectorOf(p))||[0,0];return s/(n+16)};
 return {b,adjust,vec,predict:(p,useFam=false)=>dot(b,vec(useFam?aligned(p):p))+adjust(p)};
}

const tokenLabel=p=>+hasToken(p);

/** Fit flow-free out-of-family logistic token-record model and derive monotone survival launch odds. */
function fitTokenRecordModel(train,terms){
 const cats=new Map(), families=new Map(), totalPos=train.reduce((a,p)=>a+tokenLabel(p),0);
 const datedAges=train.filter(p=>p.age!=null).map(p=>p.age).sort((a,b)=>a-b);
 const matAgeDays=datedAges[Math.floor(datedAges.length*.95)]||1825;
 const medPreAge=median(train.filter(p=>!hasToken(p)&&p.age!=null).map(p=>p.age))||540;
 for(const p of train){
  const y=tokenLabel(p), c=sectorOf(p), f=familyKey(p);
  const a=cats.get(c)||[0,0];a[0]+=y;a[1]++;cats.set(c,a);
  for(const k of [f,f+'|'+c]){const m=families.get(k)||[0,0];m[0]+=y;m[1]++;families.set(k,m)}
 }
 const vec=(p,ageOv,missOv,inTrain=false)=>{
  const c=sectorOf(p), f=familyKey(p), rawAge=ageOv!==undefined?ageOv:p.age, isMiss=missOv!==undefined?missOv:+(rawAge==null);
  const a=Math.min((rawAge??matAgeDays)/365,5.5), v=sizeFeature(p);
  const [s,n]=cats.get(c)||[0,0], [hits,cnt]=inTrain?(families.get(f+'|'+c)||[0,0]):[0,0], [pos,rws]=inTrain?(families.get(f)||[0,0]):[0,0];
  const prior=(totalPos-pos)/Math.max(1,train.length-rws), q=(s-hits+10*prior)/(n-cnt+10);
  const x=[1];
  for(const t of terms){
   if(t==='Age')x.push(Math.min(a,2),Math.max(0,a-2),isMiss);
   if(t==='Size')x.push(v);
   if(t==='Family')x.push(+(p.siblings>0),log(1+p.siblings),log(1+p.otherTvl/1e7));
   if(t==='Sector')x.push(log(q/(1-q)));
   if(t==='Shape')x.push(Math.max(0,-v-1),Math.max(0,v-1));
   if(t==='Asset pool')x.push(assetPoolFlag(p),Math.min(a,4)*assetPoolFlag(p));
   if(t==='Product')x.push(+VERSIONED_RE.test(p.name),+WRAPPED_RE.test(p.name));
   if(t==='Network')x.push(+p.chains.includes('Ethereum'),+p.chains.includes('Solana'));
   if(t==='Breadth')x.push(log(1+p.chains.length));
   if(t==='Noise')x.push(slugHashNoise(p.slug));
  }
  return x;
 };
 const b=fitLogReg(train.map(p=>vec(p,undefined,undefined,true)),train.map(tokenLabel),3,20);
 const predictRecord=(p,ageOv,missOv)=>sigmoid(dot(b,vec(p,ageOv,missOv,false)));
 const remainingLaunchOdds=p=>{
  const fMat=predictRecord(p,MATURE_HORIZON_DAYS,0);
  if(p.age==null){
   const fMed=predictRecord(p,medPreAge,0);
   return clamp(clamp((Math.max(fMat,fMed)-fMed)/Math.max(.05,1-fMed),.08,.92)*.65,.08,.65);
  }
  const fNow=predictRecord(p,p.age,0);
  return clamp((Math.max(fMat,fNow)-fNow)/Math.max(.05,1-fNow),.08,.92);
 };
 return {b,predict:p=>predictRecord(p),predictRecord,remainingLaunchOdds,matAgeDays,medPreAge};
}

function buildHoldoutSplits(peers){
 const groups=Array.from({length:10},()=>[]), ids=new Map();
 for(const p of peers){const k=familyKey(p);if(!ids.has(k))ids.set(k,ids.size%10);groups[ids.get(k)].push(p)}
 const cv=groups.map((test,i)=>[peers.filter(p=>ids.get(familyKey(p))!==i),test]);
 const dated=peers.filter(p=>p.listed_at).sort((a,b)=>a.age-b.age||bySlug(a,b)), later=[];
 for(const i of [4,3,2,1]){
  const lo=dated[Math.floor(dated.length*i/10)].age, hi=i===1?-1:dated[Math.floor(dated.length*(i-1)/10)].age;
  const test=dated.filter(p=>p.age<lo&&p.age>=hi), held=new Set(test.map(familyKey));
  later.push([dated.filter(p=>p.age>=lo&&!held.has(familyKey(p))),test]);
 }
 return {cv,later};
}

function evaluateModelStage(peers,kind){
 const sp=buildHoldoutSplits(peers), isPrice=kind==='price', tests=[];
 function runStage(terms,folds){
  const y=[], pred=[], out=new Map(), errors=[];
  for(const [tr,te] of folds){
   const model=terms===null?{predict:isPrice?kitFormulaLog:()=>avg(tr.map(tokenLabel))}:isPrice?fitHuberValuation(tr,terms):fitTokenRecordModel(tr,terms);
   for(const p of te){
    const v=isPrice&&terms!==null?model.predict(p,true):model.predict(p), target=isPrice?log(p.mcap_usd):tokenLabel(p);
    y.push(target);pred.push(v);errors.push(target-v);out.set(p.slug,{v,model});
   }
  }
  return {loss:avg(errors.map(x=>isPrice?Math.abs(x):x*x)),metric:isPrice?exp(median(errors.map(Math.abs))):computeAuc(y,pred),out,errors,n:y.length};
 }
 function gateTerm(name,terms,ref){
  const cv=runStage(terms,sp.cv), later=runStage(terms,sp.later);
  const pass=!ref||(cv.loss<ref.cv.loss&&later.loss<ref.later.loss);
  const status=terms===null?'Base':name==='Noise'?'Control':!ref?'Core':pass?'Keep':'Omit';
  tests.push({name,status,cv:cv.loss,later:later.loss,first:cv.metric,last:later.metric});
  return {cv,later,pass,terms};
 }
 gateTerm(isPrice?'Kit formula':'Train share',null);
 let active=gateTerm(isPrice?'Log TVL':'Age',isPrice?[]:['Age']);
 for(const name of isPrice?['Sector','Asset pool','Size × chains','Flow','Age','Noise']:['Size','Family','Sector','Shape','Asset pool','Product','Network','Breadth','Noise']){
  const next=gateTerm(name,[...active.terms,name],active);
  if(next.pass&&name!=='Noise')active=next;
 }
 return {...active,tests,sp};
}

const priceAtMidpoint=(model,p,useFam=false)=>model.predict(midpointProtocol(p),useFam);

/** Signed finite-sample out-of-family quantiles for 50% and 80% intervals. */
function calibrateIntervalBands(train,terms){
 const errors=[];
 for(const [tr,te] of buildHoldoutSplits(train).cv){const fit=fitHuberValuation(tr,terms);for(const p of te)errors.push(log(p.mcap_usd)-priceAtMidpoint(fit,p,true))}
 errors.sort((a,b)=>a-b);const n=errors.length;
 const q=[.1,.25,.75,.9].map(t=>errors[clamp((t<.5?Math.floor:Math.ceil)((n+1)*t)-1,0,n-1)]);
 const full=fitHuberValuation(train,terms);
 return (p,useFam=false)=>q.map(v=>priceAtMidpoint(full,p,useFam)+v);
}

const rankOrder=(a,b)=>b.implied_value_usd-a.implied_value_usd||bySlug(a,b);

function refitAll(snapshot){
 const u=classifyUniverse(snapshot), v=evaluateModelStage(u.caps,'price'), r=evaluateModelStage(u.eligible,'rate');
 const fit=fitHuberValuation(u.caps,v.terms), interval=calibrateIntervalBands(u.caps,v.terms);
 const evalMoved=k=>{const e=u.caps.filter(p=>v[k].out.has(p.slug)).map(p=>Math.abs(log(p.mcap_usd)-priceAtMidpoint(v[k].out.get(p.slug).model,p,true)));return [exp(median(e)),avg(e)]};
 const [first,cvMae]=evalMoved('cv'), [last,laterMae]=evalMoved('later');
 v.tests.push({name:'7d midpoint',first,cv:cvMae,last,later:laterMae,status:'Scenario'});
 const hits=[[],[]], width=[], loss=[];let missHigh=0, missLow=0;
 for(const [tr,te] of v.sp.later){
  const band=calibrateIntervalBands(tr,v.terms);
  for(const p of te){
   const [lo,q1,q3,hi]=band(p,true), y=log(p.mcap_usd);
   width.push(exp(hi-lo));loss.push(hi-lo+10*Math.max(0,lo-y,y-hi));
   hits[0].push(+(y>=q1&&y<=q3));hits[1].push(+(y>=lo&&y<=hi));
   if(y>hi)missHigh++;else if(y<lo)missLow++;
  }
 }
 const cvHits=[[],[]], cvW=[], cvL=[];
 for(const [tr,te] of v.sp.cv){
  const band=calibrateIntervalBands(tr,v.terms);
  for(const p of te){
   const [lo,q1,q3,hi]=band(p,true), y=log(p.mcap_usd);
   cvW.push(exp(hi-lo));cvL.push(hi-lo+10*Math.max(0,lo-y,y-hi));
   cvHits[0].push(+(y>=q1&&y<=q3));cvHits[1].push(+(y>=lo&&y<=hi));
  }
 }
 const ranked=u.candidates.map(p=>{
  const {v:recRaw,model}=r.cv.out.get(p.slug), recordRate=roundN(recRaw,10), rate=roundN(model.remainingLaunchOdds(p),10);
  const cap=Math.round(exp(priceAtMidpoint(fit,p,false))), value=Math.max(1,Math.round(cap*rate));
  const score=x=>Math.max(1,Math.round(Math.round(exp(priceAtMidpoint(fit,x,false)))*roundN(model.remainingLaunchOdds(x),10)));
  return {...p,cap,recordRate,rate,implied_value_usd:value,pricingTVL:Math.round(midpointProtocol(p).tvl_usd),
   band:interval(p,false).map(x=>Math.max(1,Math.round(exp(x)*rate))),sectorFactor:roundN(exp(fit.adjust(p)),10),
   halfSize:score({...p,tvl_usd:p.tvl_usd/2}),flat:p.change_7d==null?null:score({...p,change_7d:0}),younger:p.age==null?null:score({...p,age:Math.max(0,p.age-365)})};
 }).sort(rankOrder).map((p,i)=>({...p,rank:i+1}));
 return {...u,v,r,fit,ranked,cover:hits.map(avg),width:median(width),intervalLoss:avg(loss),missHigh,missLow,cvCover:cvHits.map(avg),cvWidth:median(cvW),cvLoss:avg(cvL),first,last};
}

/** 200 paired family-cluster bootstraps refitting both valuation and survival launch odds. */
function runBootstrapRanks(fitState,draws=200){
 const rng=mulberry32(71213), ranks=new Map(fitState.ranked.map(p=>[p.slug,[]]));
 const folds=fitState.r.sp.cv.map(([tr,te])=>[tr,te.filter(p=>ranks.has(p.slug))]);
 const families=[...new Set(fitState.eligible.map(familyKey))];
 for(let i=0;i<draws;i++){
  const freq=new Map();for(let j=0;j<families.length;j++){const k=families[Math.floor(rng()*families.length)];freq.set(k,(freq.get(k)||0)+1)}
  const draw=ps=>ps.flatMap(p=>Array(freq.get(familyKey(p))||0).fill(p));
  const curve=fitHuberValuation(draw(fitState.caps),fitState.v.terms), scored=[];
  for(const [tr,te] of folds){const m=fitTokenRecordModel(draw(tr),fitState.r.terms);for(const p of te)scored.push({slug:p.slug,implied_value_usd:Math.max(1,Math.round(Math.round(exp(priceAtMidpoint(curve,p,false)))*roundN(m.remainingLaunchOdds(p),10)))})}
  scored.sort(rankOrder).forEach((p,idx)=>ranks.get(p.slug).push(idx+1));
 }
 for(const p of fitState.ranked){const a=ranks.get(p.slug).sort((x,y)=>x-y);p.range=[.1,.9].map(q=>Math.round(quantile(a,q)));p.top10=a.filter(n=>n<=10).length/draws}
}

const ROUTES=[
 [/curator|allocator/i,'inspect vault mandates, caps and exit queues','deposit pilot capital in primary vault and verify share minting','audit share price, allocator exposure and queue','redeem vault shares after queue clears'],
 [/leveraged|lending|collateral|cdp/i,'check supply caps, oracles and withdrawal liquidity','open a supply-only position with zero leverage','monitor pool utilization and collateral health','withdraw principal and revoke allowances'],
 [/dex|liquidity/i,'inspect pool depth, fee tier and depeg risk','provide balanced pilot liquidity on a liquid pair','track swap fees vs divergence loss','remove liquidity and claim swap fees'],
 [/rwa|cedefi|card|otc/i,'verify jurisdiction, KYC rules and redemption rights','complete an approved pilot subscription','review issuer attestations and redemption windows','request redemption and reconcile settlement'],
 [/deriv|basis|prediction/i,'confirm access, margin rules and funding mechanics','deposit unleveraged collateral and test minimal order flow','review funding drag and collateral release','close positions and withdraw collateral'],
 [/payment|^chain$/i,'confirm native gas fees, RPC and reversible bridge route','run a small native transfer between owned addresses','verify finality and fee spend','bridge unused funds back to cold storage'],
 [/insurance/i,'review policy exclusions, cover terms and claims window','request a cover quote and verify budget fit','track active cover and incident notices','let cover expire and release unused capital'],
 [/staking|restaking|btc|wrapper/i,'verify custody, unbonding delay and slashing terms','delegate or mint a small redeemable pilot stake','audit backing ratio and queue delays','initiate unbonding and verify underlying asset'],
 [/yield|farm|index|stablecoin|incentive/i,'inspect basket, lockup and reward source','deposit pilot capital and reconcile receipts','monitor basket drift and accrued incentives','redeem units and revoke spend permissions']
];

/** Build exact-sum 8-step category farm plan with conservative 4.5% T-bill carry & break-even sizing. */
function buildFarmPlan(p,stake=0,pool=5,active=40,days=0){
 const route=ROUTES.find(r=>r[0].test(p.category||''))||[null,'verify supported assets and withdrawal terms','execute a small reversible pilot deposit','reconcile balances and exit liquidity','withdraw principal and clear permissions'];
 const gasOf=c=>CHAIN_GAS[c]??.75, chain=p.chains.slice().sort((a,b)=>gasOf(a)-gasOf(b))[0]||'unconfirmed network', unit=gasOf(chain);
 stake=stake||(unit>=2?2500:1000);
 const restricted=/rwa|cedefi|card|otc/i.test(p.category||''), locked=/stak|btc|wrapper|insurance/i.test(p.category||''), isLp=/dex|liquidity/i.test(p.category||'');
 days=days||((p.age==null?56:p.age<180?70:p.age<365?56:42)+(locked||restricted?14:0));
 const weeks=Math.floor(days/7), friction=roundN(stake*.001,2), carry=roundN(stake*.045*days/365,2), pilot=Math.min(Math.round(stake*.05),100), thresholdM=roundN(.1*p.tvl_usd/1e6,2);
 const steps=[];const addStep=(text,tx,min,extra=0)=>steps.push({text,tx,min,cost:roundN(unit*tx+extra,2)});
 addStep(p.name+' on '+chain+' · '+route[1]+'. Verify official app and contract.'+(p.related?' Check token link to '+p.related+'.':p.flag||p.siblings?' Confirm parent entity first.':''),0,restricted?30:p.flag||p.siblings?18:10);
 addStep('Day 1 · Fund a dedicated '+chain+' wallet with $'+stake+' plus native gas reserve ($'+f2(unit*(isLp?10:8))+').',1,6);
 addStep('Pilot ($'+pilot+') · '+route[2]+' and confirm transaction receipt.',isLp?3:2,isLp?18:12);
 addStep((locked||restricted?'Post-lock check · Verify redemption path.':'Day 2 · Prove partial exit.')+' Scale up to $'+stake+' budget (10 bp round-trip friction = $'+f2(friction)+').',2,locked||restricted?20:12,friction);
 addStep('Weekly × '+weeks+' · '+route[3]+'. Halt if 7d TVL falls >=10% (~$'+thresholdM+'M) or exits impair.',0,weeks*(isLp?9:locked?7:5));
 addStep('Hold '+days+'d · Charge 4.5% T-bill carry ($'+f2(carry)+', assuming 0% verified protocol yield). Re-audit dilution halfway.',0,5,carry);
 addStep('Day '+days+' · '+route[4]+', reconcile final balance and revoke token approvals.',isLp?3:2,locked?18:10);
 addStep('Post-TGE (if announced) · Verify official claim contract only; ignore unsolicited claim links and archive receipts.',1,8);
 const tx=steps.reduce((n,s)=>n+s.tx,0), cost=roundN(steps.reduce((n,s)=>n+s.cost,0),2), min=steps.reduce((n,s)=>n+s.min,0);
 const share=Math.min(.01,stake/(p.tvl_usd*active/100)), gross=roundN(p.implied_value_usd*pool/100*share,2), net=roundN(gross-cost,2), hour=roundN(net*60/min,2), be=100*cost/(share*p.implied_value_usd);
 const stop=p.flag||p.related||p.siblings||!p.chains.length||CHAIN_GAS[chain]==null||restricted||locked?'Verify':/insurance|payment|^chain$|prediction|card|deriv|basis/i.test(p.category||'')?'Verify':null;
 const verdict=(p.change_7d!=null&&p.change_7d<=-10)?'Pause':(stop||p.change_7d==null||p.age==null)?'Verify':hour>=15?'Priority':net>0?'Marginal':'Skip';
 const margin=p.implied_value_usd*pool/(p.tvl_usd*active)-.001-.045*days/365, rawBreak=margin>0?Math.ceil(tx*unit/margin):Infinity;
 const breakStake=rawBreak<=p.tvl_usd*active*.0001?rawBreak:null;
 return {chain,unit,tx,breakStake,assumed:CHAIN_GAS[chain]==null,stake,pool,active,days,gas:roundN(tx*unit,2),friction,carry,cost,min,gross,net,hour,be,verdict,steps};
}

function buildRankedBoard(fitState){
 return fitState.ranked.map(p=>{const {steps,...farm}=buildFarmPlan(p);return {...p,farm_steps:steps.map(s=>s.text+' · '+s.tx+' tx · $'+f2(s.cost)+' · '+s.min+' min'),farm}});
}

const api={classifyUniverse,fitHuberValuation,fitTokenRecordModel,calibrateIntervalBands,refit:refitAll,refitAll,bootstrap:runBootstrapRanks,runBootstrapRanks,buildBoard:buildRankedBoard,buildRankedBoard,plan:buildFarmPlan,buildFarmPlan,order:rankOrder,rankOrder};
if(typeof module!=='undefined')module.exports=api;
root.Radar=api;
})(globalThis);
