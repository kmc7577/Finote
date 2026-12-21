
'use strict';
const $=(s,p=document)=>p.querySelector(s);
const $$=(s,p=document)=>Array.from(p.querySelectorAll(s));
const esc=v=>String(v??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const paths={
 search:`<circle cx="10.7" cy="10.7" r="7.3"/><path d="m16 16 5 5"/>`,add:`<path d="M5 12h14M12 5v14"/>`,down:`<path d="m6 9 6 6 6-6"/>`,
 calendar:`<rect x="3.5" y="5" width="17" height="16" rx="3"/><path d="M7.8 3v4m8.4-4v4M4 10.5h16"/>`,
 pen:`<path d="M12 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"/><path d="m10 11 8.7-8.7a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2L13 14l-4 1z"/>`,
 info:`<circle cx="12" cy="12" r="9"/><path d="M12 16v-5m0-3h.01"/>`,book:`<path d="M12 6c-3-2-6-2-10-1v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v14"/>`,
 light:`<path d="M9 17c0-3-4-4.2-4-8a7 7 0 1 1 14 0c0 3.8-4 5-4 8zM9.5 21h5M12 17v-6m-2-1 2 1 2-1"/>`,
 check:`<path d="m4 13 5 5L20 6"/>`,close:`<path d="M6 6l12 12M6 18 18 6"/>`,
 db:`<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>`,
 copy:`<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M4 16H3V5a2 2 0 0 1 2-2h11v1"/>`,
 calc:`<rect x="4" y="2" width="16" height="20" rx="3"/><path d="M8 7h8M8 12h.1m4 0h.1m4 0h.1M8 17h.1m4 0h.1m4 0h.1"/>`,
 restore:`<path d="M3 4v6h6M3 10a9 9 0 1 1 2 8"/>`,doc:`<path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6ZM13 3v7h7M8 14h8m-8 3h5"/>`,
 list:`<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18m-18 5h18M9 10v10"/>`
};
const icon=(n,size=18)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[n]}</svg>`;
$$('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
const main=$('#main'),dlg=$('#dialog'),tabs=['기업분석','기업 비교','밸류에이션','분석 노트','내 리포트','최근 기록','간단 분석','이전 간단 분석','기업 찾기'],hashes=['company','compare','valuation','notes','report','home','simple','simple-04','explore'],key='finote-preview-03';
let storageBlocked=false;
function readState(){
 try{
  const raw=localStorage.getItem(key);
  if(raw!==null){
   const value=JSON.parse(raw);
   if(webBackup.validate(value))return value;
   storageBlocked=true;
  }
 }catch{storageBlocked=true}
 return {custom:[],notes:{},current:'ss'};
}
let fastCo=null,state=readState(),page=routePage(),year=null,span=5,bar=1,other='sk',cmpYear=null,cmpMode='margin',toastT,scenarios={},noteTarget='';
function list(includeArchived=false){return [...companies.filter(c=>includeArchived||!c.demo),...state.custom.map(c=>({id:c.id,name:c.name,code:c.code,industry:c.industry,eps:c.eps,rows:c.rows,custom:true})),...pubCompanies()]}
// Dropdowns list built-in, custom and recently opened DART companies, not all of them.
function shortlist(...keep){const ids=new Set([...(state.recent||[]),...keep]);return list().filter(c=>!c.dart||ids.has(c.id))}
const get=id=>list(true).find(c=>c.id===id);
// Preserve historical IDs used by backups. New public navigation uses the
// richer same-security entry; archived draft links can explicitly keep their ID.
const canonicalIssuer=id=>({d005930:'ss',d000660:'sk',d035420:'nv'}[id]||id);

function active(){if(page===2&&fastCo)return fastCo;const c=get(state.current);return c&&(!c.demo||[3,4].includes(page))?c:companies[0]}
function toast(msg){let t=$('#toast');t.textContent=msg;t.classList.add("on");clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove("on"),2700)}
function quietSave(){if(storageBlocked)return false;try{localStorage.setItem(key,JSON.stringify(state));return true}catch{return false}}
function save(msg){if(storageBlocked){toast("저장된 데이터 확인이 필요해요. 원본을 보호하기 위해 저장을 중지했어요.");return false}try{localStorage.setItem(key,JSON.stringify(state));if(msg)toast(msg);return true}catch{toast('저장 공간이 부족하거나 제한되어 있어요. 백업을 내려받아 주세요.');return false}}
const nf=(n,d=0)=>Number(n).toLocaleString('ko-KR',{minimumFractionDigits:d,maximumFractionDigits:d});
const sign=n=>n>0?'+':n<0?'−':'';
const signed=(n,d=1,s='%')=>sign(n)+nf(Math.abs(n),d)+s;
function cash(n,prec=2,plus=false){
 const a=Math.abs(n),tr=a>=10000;
 const num=tr?nf(a/10000,prec):nf(a,a>0&&a<1?Math.min(4,1-Math.floor(Math.log10(a))):a>0&&a<100&&!Number.isInteger(a)?2:0);
 return (plus?sign(n):n<0?'−':'')+num+(tr?'조':'억');
}
const krw=n=>cash(n)+' 원';
function pct(n){return nf(n,1)+'%'}
// P01 · status words replace % when the base year is a loss, zero or missing (see judge in finance.js).
function change(a,b,isMargin=false){
 if(isMargin){let v=b-a;if(Math.abs(v)<1e-8)v=0;return `<span class="delta ${v>0?'pos':v<0?'neg':''}">${signed(v,1,'%p')}</span><span>전년 대비</span>`}
 const j=judge(a,b),cls=j.delta>0?'pos':j.delta<0?'neg':'';
 if(j.pct!=null&&!j.label)return `<span class="delta ${cls}">${signed(j.pct)}</span><span>전년 대비</span>`;
 return `<span class="delta ${cls}">${j.label}</span><span>${j.delta==null?'':cash(j.delta,2,true)+'원'}</span>`;
}
function stateText(a,b){const j=judge(a,b);return j.pct!=null&&!j.label?signed(j.pct):j.label+(j.delta==null?'':`, ${cash(j.delta,2,true)}원`)}
function logo(c,size=58){
 const art=esc(FinoteCompanyEvidence.badge(c));
 return `<span aria-hidden="true" class="logo finote-badge" style="--sz:${size}px"><b>${art}</b></span>`;
}
function companyEvidence(c,className='q-business'){
 const E=FinoteCompanyEvidence,p=E.lookup(c),fallback=E.source(c),pieces=!p&&FinoteRevenueComposition.match(c);
 const link=(label,url)=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;
 const text=p?`<b>하는 일</b> · ${p.items.map(esc).join(' · ')} <span class="q-source-date">공시 기준: ${esc(p.period)}</span>`:
  pieces&&pieces.kind!=='reported-geography'?`<b>공시에 나온 매출 항목</b> · ${pieces.rows.filter(z=>z.amount>0).sort((a,b)=>b.amount-a.amount).slice(0,4).map(z=>esc(z.name)).join(' · ')} <span class=q-source-date>공시 기준: ${esc(pieces.period)}</span>`:
  esc(E.noProducts)+(fallback?' '+link(fallback.label+'에서 확인',fallback.url):'');
 return `<p class="${className}">${text}</p>`;
}
function metadata(c){if(c.quick)return '<span>간편 계산</span><span>미등록</span>';return [c.code,c.custom?'직접 입력':c.demo?'연습용':c.dart?c.market:'KOSPI',c.industry,c.dart?'DART 공시':''].filter(Boolean).map(x=>`<span>${esc(x)}</span>`).join('')}
const button=(a,t,ic='',style='',attrs='')=>`<button type="button" class="btn ${style}" data-action="${a}" ${attrs}>${ic?icon(ic):''}${esc(t)}</button>`;
function dropdown(id,opts,v,ic,label){
 return `<label class="dropdown">${ic?icon(ic):''}<select id="${id}" aria-label="${esc(label)}">${opts.map(([k,t])=>`<option value="${esc(k)}" ${k==v?'selected':''}>${esc(t)}</option>`).join('')}</select>${icon('down',16)}</label>`;
}
function companyTitle(c,actions='',small=false){
 return `<div class="title-row ${small?'compact':''}"><button class="identity" data-action="search">${logo(c,small?45:58)}<span class="ident"><span class="name">${esc(c.name)}${icon('down',21)}</span><span class="meta">${metadata(c)}</span></span><span class="sr"> · 기업 변경</span></button><div class="tools">${actions}</div></div>`;
}
function noteBtn(c){return button('write',state.notes[c.id]?'노트 편집':'노트 작성','pen','',`data-id="${c.id}"`)}
function spark(vals,col,k){
 const lo=Math.min(...vals),hi=Math.max(...vals),diff=hi-lo||1;
 const pts=vals.map((v,i)=>[3+92*i/(vals.length-1),hi===lo?24:41-34*(v-lo)/diff]);
 const path=pts.map(([x,y],i)=>`${i?'L':'M'}${x},${y}`).join(' ');
 return `<svg class="spark" width="100" height="54" viewBox="0 0 100 54" aria-hidden="true"><defs><linearGradient id="s${k}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${col}" stop-opacity=".21"/><stop offset="1" stop-color="${col}" stop-opacity=".01"/></linearGradient></defs><path d="${path} L95 53 H3Z" fill="url(#s${k})"/><path d="${path}" stroke="${col}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/><circle cx="95" cy="${pts.at(-1)[1]}" r="3.3" fill="${col}"/></svg>`;
}
function metrics(rows){
 return `<div class="metrics">${[['매출액',r=>r[1],'#643ef5'],['영업이익',r=>r[2],'#5541b4'],['영업이익률',margin,'#8866e7'],['당기순이익',r=>r[3],'#5732be']].map(([name,f,col],i)=>{
 const vs=rows.map(f),b=vs.at(-1),a=vs.at(-2),s=i===2?pct(b):cash(b);
 return `<article class="card metric"><div class="label">${name}</div><div class="metricline"><strong class="${s.length>8?'long':''}">${s.slice(0,-1)}<small>${s.slice(-1)}${i===2?'':'원'}</small></strong>${spark(vs,col,i)}</div><div class="chg">${change(a,b,i===2)}</div></article>`
 }).join('')}</div>`;
}
function analysis(c){
 const allowed=c.rows.slice(1).map(r=>r[0]);if(!allowed.includes(year))year=allowed.at(-1);
 const rows=c.rows.filter(r=>r[0]<=year),b=rows.at(-1),a=rows.at(-2),e=effects(a,b);
 return companyTitle(c,dropdown('yearSelect',allowed.reverse().map(y=>[y,y+'년 연간']),year,'calendar','기준 연도')+noteBtn(c))+Naru.entry(c)+
 `<section class="card ss-overview">${c.id==='ss'&&year===c.rows.at(-1)[0]?samsungFlow.composition():salesOverview(c)}</section>`+
 latestCard(c)+metrics(rows)+`<div class="overview">
 <section class="card trend"><div class="row"><h2>실적 추이</h2>${rows.length>3?`<div class="seg">${[3,5].map(n=>`<button data-action="span" data-value="${n}" aria-pressed="${span===n}">${Math.min(n,rows.length)}년</button>`).join('')}</div>`:''}</div>
 <div class="legend"><span><i class="square"></i>${dropdown('barSelect',[[1,'매출액'],[2,'영업이익'],[3,'당기순이익']],bar,'','막대 지표')}</span><span><i class="linekey"></i>영업이익률</span><small id="units"></small></div>
 <div id="chart" class="chart"></div></section>
 ${breakdown(e,a,b)}</div>
 ${insight(c,a,b,e)}
 ${financials(c,rows)}
 ${industryCard(c)}
 ${state.notes[c.id]?`<h2 class="subheading">내 분석 노트</h2>${noteCard(c)}`:''}`;
}
// Newest filing (latest.js) next to the same months a year earlier, the base-year estimate,
// and any 잠정실적 filed after it. Shown only for companies the collector covers.
function latestCard(c){
 const detail=typeof FinoteLatest!=='undefined'?FinoteLatest.info(c):null;
 const saved=typeof FinoteLatest!=='undefined'?FinoteLatest.summary(c):null;
 const quarter=detail?.latest;
 const annual=c.rows?.at(-1);
 const metricNames={sales:'매출액',op:'영업이익',net:'당기순이익'};
 const cfs=fs=>fs==='CFS'?'연결':fs==='OFS'?'별도':'기준 미확인';
 const deep=(href,label)=>'<a class="link" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">'+icon('doc',16)+esc(label)+'</a>';
 const rows=saved?saved.rows:(annual?[{key:'sales',now:annual[1]},{key:'op',now:annual[2]},{key:'net',now:annual[3]}]:[]);
 const origin=saved||c.dart?'저장된 DART 자료':c.demo?'연습용 가상 수치':c.custom?'직접 입력한 자료':'저장된 회사 발표 자료';
 const st=saved?saved.period:annual?annual[0]+' 회계연도':'실적 기간 미확인';
 const receipt=saved?.rcept||c.dart?.rcept;
 const source=saved?saved.link:receipt?FinoteLatest.link(receipt):c.sources?.at(-1)?.[1];
 const dataDate=saved?saved.built:c.dart?.extracted;
 const meta=[quarter?.end?'실적 기준일 '+quarter.end:st,saved?.filed?'공시일 '+saved.filed:'',dataDate?'자료 수집본 '+dataDate:'',saved||c.dart?cfs(saved?.fs??c.dart?.fs):''].filter(Boolean).join(' · ');
 const stats=rows.map(r=>'<div><span>'+metricNames[r.key]+'</span><b>'+(Number.isFinite(r.now)?krw(r.now):'공시 값 없음')+'</b>'+(r.change==null?'':'<small>전년 동기 '+signed(r.change)+'</small>')+'</div>').join('');
 const note=saved?'저장 당시 확인한 정기보고서 실적이에요. 실시간으로 갱신되지 않아요.':c.dart?'이 기업의 분기 보고서가 이 저장본에 없어요. 확인된 연간 실적을 표시해요.':'실적의 발표 시점과 범위는 원문에서 확인할 수 있어요.';
 const preliminary=(saved?.prelim||[]).slice(0,1).map(p=>'<p class="caption">저장된 잠정 공시: '+deep(p.link,p.title)+' ('+esc(p.filed)+')</p>').join('');
 return '<section class="card latest saved-company" aria-labelledby="latest-title"><div class="row"><div><span class="src dart">'+origin+'</span><h2 id="latest-title">공시 실적 · '+esc(st)+'</h2></div>'+(source?deep(source,receipt?'공시 원문':'발표 원문'):'')+'</div><p class="caption">'+esc(meta)+'</p>'+companyEvidence(c)+'<div class="latestgrid">'+stats+'</div><p class="caption">'+note+'</p>'+preliminary+'<button class="btn primary" data-action="guides">이 기업 간단분석</button></section>';
}
function breakdown({x,y,d,opposed,sx,sy},a,b){
 const row=(label,cl,v,ratio)=>`<div class="contrib"><span><i class="dot ${cl}"></i>${label}</span><strong>${cash(v,2,true)}원</strong>${!opposed&&d?`<small>${pct(ratio*100)}</small>`:''}</div>`;
 const slice=(off,r,color)=>`<circle cx="90" cy="90" r="75" stroke="${color}" stroke-width="22" fill="none" pathLength="100" stroke-dasharray="${r===1?100:Math.max(.05,r*100-0.65)} 100" stroke-dashoffset="${-off*100}" transform="rotate(-90 90 90)"/>`;
 return `<section class="card factors"><div class="row"><h2>영업이익 변동 요인</h2><button data-action="formula" aria-label="변동 요인 계산 방법" class="iconbtn">${icon('info',20)}</button></div>
 ${opposed?`<div class="opposed"><small>전년 대비 영업이익</small><b>${cash(d,2,true)}원</b>${[x,y].map((v,i)=>`<div class="rail"><div style="width:${Math.abs(v)*48/Math.max(Math.abs(x),Math.abs(y))}%;${v>0?'left':'right'}:50%;background:var(--${i?'green':'blue'})"></div></div>`).join('')}<small>감소 &nbsp; / &nbsp; 증가</small></div>`:
 `<div class="donut ${cash(d,2,true).length>7?'long':''}"><svg viewBox="0 0 180 180" aria-hidden="true">${d?(sx?slice(0,sx,'var(--blue)'):'')+(sy?slice(sx,sy,'var(--green)'):''):slice(0,1,'#e9eef7')}</svg><div><span>영업이익 ${d>0?'증가액':d<0?'감소액':'변동액'}</span><b>${cash(d,2,true)}<small>원</small></b></div></div>`}
 <div class="parts">${row("매출 변화 효과","",x,sx)}${row("이익률 변화 효과","teal",y,sy)}</div>${factNote(a,b)}</section>`;
}
function factNote(a,b){
 const cross=(b[1]-a[1])*(b[2]/b[1]-a[2]/a[1]),out=[];
 if(a[2]<0)out.push('전년이 영업적자라 매출이 늘면 매출 효과가 손실을 키우는 방향(−)으로, 줄면 (+)로 계산돼요.');
 if(Math.abs(cross)>=.005)out.push(`이익률 효과에 교차효과 ${cash(cross,2,true)}원이 포함돼 있어요.`);
 return out.length?`<p class="caption factnote">${out.join(' ')}</p>`:'';
}
function takeaway(e){
 const {x,y,d,opposed,sx,sy}=e;
 const main=Math.abs(x)>Math.abs(y);
 if(!d&&!opposed)return '전년과 영업이익이 같아요.';
 if(opposed)return `${x>0?'매출 변화':'이익률 변화'}로 ${krw(Math.max(x,y))} 늘고, ${x>0?'이익률 변화':'매출 변화'}로 ${krw(-Math.min(x,y))} 줄었어요.`;
 return `영업이익 ${d>0?'증가':'감소'}분의 ${pct((main?sx:sy)*100)}는 ${main?'매출':'이익률'} 변화에서 나왔어요.`;
}
function question(c,a,b){
 return b[0]===c.rows.at(-1)[0]&&c.question?c.question:margin(b)>margin(a)?'이익률이 오른 이유는 판매가격 상승일까, 원가 절감일까?':margin(b)<margin(a)?'원가율과 판관비율 중 어느 쪽이 이익률을 떨어뜨렸을까?':'매출과 비용이 같은 비율로 움직인 이유는 무엇일까?';
}
function insight(c,a,b,e){
 const origin=b[0]===c.rows.at(-1)[0]&&c.context;
 const context=origin||`${a[0]}년부터 ${b[0]}년까지 매출액은 ${signed(growth(b[1],a[1]))}, 영업이익률은 ${signed(margin(b)-margin(a),1,'%p')} 변했어요.`;
 return `<section class="card focus"><div class="row"><h2><span class="bulb">${icon('light',21)}</span>분석 포인트</h2>${origin?`<a target="_blank" rel="noopener noreferrer" class="link" href="${c.sources.at(-1)[1]}">${icon('doc',16)}실적 발표 자료</a>`:''}</div>
 <div class="focusgrid"><div><h3>${takeaway(e)}</h3><p>${context}</p></div><div><h3>${question(c,a,b)}</h3><p>${origin?c.check:'사업보고서의 매출원가, 판매관리비와 사업 부문별 실적을 확인해 보세요.'}</p></div></div></section>`;
}
function sources(c){
 if(c.demo)return '<div class="source"><span>설명용 가상 수치</span></div>';
 if(c.dart)return `<div class="source"><b>출처</b><span>${c.dart.year} 사업보고서 (접수번호 ${esc(c.dart.rcept)})</span><span>OpenDART · ${c.dart.fs==='CFS'?'연결':'별도'} · 추출 ${esc(c.dart.extracted)}</span></div>`;
 return c.custom?`<div class="source"><span>직접 입력한 자료</span>${button('edit','실적 수정','pen','tiny')}</div>`:`<div class="source"><b>출처</b>${c.sources.slice(0,-1).map(([l])=>`<span>${esc(l)}</span>`).join('')}</div>`;
}
function sizeText(amount,base){
 const n=FinoteCommonSize.percent(amount,base);
 return n===null?'비율 미확인':nf(n,1)+'%';
}
function sizeCell(amount,base,moneyFn=krw){
 if(!Number.isFinite(amount))return '<span>자료 없음</span>';
 return `<b>${esc(moneyFn(amount))}</b><small>${sizeText(amount,base)}</small>`;
}
function auditedActuals(c){
 const A=FinoteCorporateFacts,q=A.source(c),coverage=A.coverage(c);
 if(!q||!coverage)return '';
 const C=A.toEok, note='공시에서 기준을 확인한 계정만 표시했어요. 금액은 2025년 연간 또는 해당 결산일 기준이에요.';
 const bal=[['총자산',q.assets],['총부채',q.liabilities],['총자본',q.equity],['지배주주 자본',q.parentEquity],['현금 및 현금성자산',q.cash]];
 const flow=[['매출원가',q.cost],['판매·관리비',q.sga],['지배주주 순이익',q.parentNI],['영업활동 순현금흐름',q.cfo]];
 const rows=(items,base)=>items.filter(([,v])=>Number.isFinite(v)).map(([t,v])=>
  `<tr><th scope="row">${esc(t)}</th><td>${Number.isFinite(base)&&base>0?sizeCell(C(v),C(base)):esc(krw(C(v)))}</td></tr>`).join('');
 const table=(t,html)=>html?`<table class="common-size"><caption>${esc(t)}</caption><thead><tr><th scope="col">공시 계정</th><th scope="col">금액 또는 비율</th></tr></thead><tbody>${html}</tbody></table>`:'';
 const annual=c.rows?.find(r=>r[0]===2025)?.[1];
 return `<details class="card q-proof common-detail"><summary>재무상태와 현금흐름 · 공시 숫자</summary>
 <p class="caption">${esc(q.periodEnd)} · ${esc(q.scopeLabel)} · <a href="${esc(q.url)}" target="_blank" rel="noopener noreferrer">OpenDART 사업보고서 원문</a>. ${note}</p>
 ${table(q.assets>0?'자산 100원 기준':'기말 재무상태 (금액)',rows(bal,q.assets))}
 ${table(annual>0?'같은 연간 매출 100원 기준':'연간 손익과 현금흐름 (금액)',rows(flow,Number.isFinite(annual)?annual*1e8:null))}</details>`;
}
function sizeSnapshot(c){
 const C=FinoteCommonSize,f=C.company(c);
 if(!f||!C.consistent(f))return auditedActuals(c);
 const table=(head,base,items)=>{
  const a=x=>C.moneyToEok(x,f.scale);
  return `<table class="common-size"><caption>${head}</caption><thead><tr><th scope="col">항목</th><th scope="col">금액 · 기준 대비</th></tr></thead><tbody>${items.map(([k,v])=>`<tr><th scope="row">${k}</th><td>${sizeCell(a(v),a(base))}</td></tr>`).join('')}</tbody></table>`;
 };
 const link=(t,u)=>`<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>`;
 const a=[['자산총계',f.assets],['유동자산',f.current],['비유동자산',f.long],['부채총계',f.debt],['자본총계',f.equity]];
 const cashFlow=[['영업으로 들어온 순현금',f.cash[0]],['투자에 쓴 순현금',f.cash[1]],['재무활동 순현금',f.cash[2]]];
 return `<details class="card q-proof common-detail"><summary>재무상태와 현금흐름 · 금액과 비율</summary>
  <p class="caption">${esc(f.date)} ${esc(f.scope)} · ${link('재무상태표 원문',f.balanceUrl)}</p>
  ${table('자산 100원 기준',f.assets,a)}
  <p class="caption">${esc(f.period)} ${esc(f.scope)} 매출 대비 · ${link('현금흐름표 원문',f.cashUrl)}. 현금 유출은 음수예요.</p>
  ${table('같은 기간 매출 100원 기준',f.revenue,cashFlow)}
  <p class="caption">${link('공통형 재무제표 방법: CFA Institute',C.method)} · ${link('현금흐름 분석',C.cfMethod)}</p>
 </details>`;
}
function financials(c,rows){
 const labels=[['매출(영업수익)',1],['영업이익',2],['당기순이익',3]];
 return `<section class="card financial"><div class="row"><h2>손익 · 금액과 매출 대비 비율</h2><small>${c.demo?'이전 가상 기록':c.custom?'직접 입력':c.dart?.fs==='OFS'?'별도 기준':'연결 기준'}</small></div>
 <p class="caption">각 연도의 매출(영업수익)을 100으로 놓고 계산해요. ${c.id==='nv'?'순이익에는 공시의 중단영업 등 일회 요인이 포함될 수 있어요. ':''}<a href="${FinoteCommonSize.method}" target="_blank" rel="noopener noreferrer">방법: CFA Institute</a></p>
 <div class="scrolltable"><table class="common-size"><thead><tr><th scope="col">항목</th>${rows.map(r=>`<th scope="col">${r[0]}년</th>`).join('')}</tr></thead><tbody>
 ${labels.map(([k,index])=>`<tr><th scope="row">${k}</th>${rows.map(r=>`<td>${sizeCell(r[index],r[1])}</td>`).join('')}</tr>`).join('')}
 </tbody></table></div>${c.caveat?`<p class="caption">${esc(c.caveat)}</p>`:''}${sources(c)}</section>${sizeSnapshot(c)}`;
}

function axis(arr){
 let low=Math.min(...arr,0),high=Math.max(...arr,0);
 if(high===low)high=1;
 let ten=Math.pow(10,Math.floor(Math.log10((high-low)/4)));
 for(const n of [1,1.25,1.5,2,2.5,3,4,5,6,7,8,10,12.5,15,20]){
  const step=n*ten,start=Math.floor(low/step)*step;
  if(start+4*step>=high-1e-10)return [start,step];
 }
 return [low,(high-low)/4];
}
function chart(){
 const el=$('#chart');if(!el||el.clientWidth<60)return;
 const rows=active().rows.filter(r=>r[0]<=year).slice(-span);
 const w=el.clientWidth,h=el.clientHeight,small=w<450,pad=small?43:51,top=15,bottom=h-36;
 const vals=rows.map(r=>r[bar]),max=Math.max(...vals.map(Math.abs)),unit=max>=10000?10000:max>0&&max<1?.0001:1;
 $('#units').textContent=(unit===10000?'조 원':unit===1?'억 원':'만 원')+' / %';
 const [lo,step]=axis(vals.map(v=>v/unit)),[ml,ms]=axis(rows.map(margin)),width=(w-pad*2)/rows.length,bw=Math.min(64,width*.53);
 const tx=i=>pad+(i+.5)*width,ty=i=>bottom-i*(bottom-top)/4;
 const yn=v=>ty((v/unit-lo)/step),ym=v=>ty((v-ml)/ms);
 const fmt=n=>Math.abs(n)<1e-9?'0':Math.abs(n)>=10000?(n/10000).toLocaleString('ko-KR',{maximumFractionDigits:1})+'만':Number(n.toPrecision(4)).toLocaleString('ko-KR',{maximumSignificantDigits:4});
 let svg=`<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><defs><linearGradient id="blueBar" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#4e83ff"/><stop offset="1" stop-color="#90b6ff"/></linearGradient></defs>`;
 for(let j=0;j<=4;j++){
 const y=ty(j);
 svg+=`<path d="M${pad} ${y}H${w-pad}" stroke="#e6ebf4" ${j?'stroke-dasharray="4 4"':''}/><text x="${pad-9}" y="${y+4}" text-anchor="end">${fmt(lo+j*step)}</text><text x="${w-pad+9}" y="${y+4}">${fmt(ml+j*ms)}%</text>`;
 }
 svg+=rows.map((r,i)=>{
 const x=tx(i),v=yn(r[bar]),z=yn(0),height=Math.abs(z-v);
 return `<rect x="${x-bw/2}" y="${Math.min(v,z)}" width="${bw}" height="${height}" rx="${Math.min(5,height/2)}" fill="url(#blueBar)"/><text text-anchor="middle" x="${x}" y="${h-7}">${r[0]}</text>`
 }).join('');
 svg+=`<polyline points="${rows.map((r,i)=>`${tx(i)},${ym(margin(r))}`).join(' ')}" fill="none" stroke="var(--green)" stroke-linejoin="round" stroke-linecap="round" stroke-width="3.1"/>`;
 svg+=rows.map((r,i)=>`<circle cx="${tx(i)}" cy="${ym(margin(r))}" r="5" stroke="var(--green)" fill="white" stroke-width="3"/>`).join('')+'</svg>';
 const barname=['','매출액','영업이익','당기순이익'][bar];
 el.innerHTML=svg+rows.map((r,i)=>`<button class="hit" style="left:${tx(i)-width/2}px;width:${width}px" aria-label="${r[0]}년 ${barname} ${krw(r[bar])}, 영업이익률 ${pct(margin(r))}"></button>`).join('')+`<div class="tooltip" hidden></div>`;
 const tip=$('.tooltip',el);
 $$('.hit',el).forEach((btn,i)=>{
  const show=()=>{
  const r=rows[i];tip.innerHTML=`<strong>${r[0]}년</strong><span>${barname} &nbsp; ${nf(r[bar])}억 원</span><span>영업이익률 &nbsp; ${pct(margin(r))}</span>`;
  tip.hidden=false;tip.style.left=Math.max(0,Math.min(w-tip.offsetWidth,tx(i)-tip.offsetWidth/2))+'px'
  };
  btn.onpointerenter=btn.onclick=btn.onfocus=show;
  btn.onblur=()=>tip.hidden=true;
 });
 el.onpointerleave=()=>tip.hidden=true;
}
const observer=new ResizeObserver(()=>chart());
function chooser(id,c,exclude){
 return `<div class="picker">${logo(c,39)}${dropdown(id,shortlist(c.id).filter(x=>x.id!==exclude).map(x=>[x.id,x.name]),c.id,'',id==='cmpA'?'기준 기업':'비교 기업')}</div>`;
}
function compare(a){
 let b=get(other);if(!b||a.id===b.id){b=list().find(c=>c.id!==a.id);other=b.id}
 const yrs=a.rows.filter(r=>b.rows.some(s=>s[0]===r[0])).map(r=>r[0]).reverse();
 if(!yrs.includes(cmpYear))cmpYear=yrs[0];
 const pick=`<div class="comparepick">${chooser('cmpA',a,null)}<span>VS</span>${chooser('cmpB',b,a.id)}</div>`;
 let html=`<div class="title-row"><h1>기업 비교</h1>${yrs.length?dropdown('cmpYear',yrs.map(y=>[y,y+'년 연간']),cmpYear,'calendar','비교 연도'):''}</div>${pick}`;
 if(!yrs.length)return html+`<section class="card"><p>같은 연도의 실적이 없어요. 비교할 다른 기업을 골라 주세요.</p></section>`;
 const pair=[a,b], [x,y]=pair.map(c=>c.rows.find(r=>r[0]===cmpYear));
 const growthFor=(c,r)=>{const p=c.rows.find(v=>v[0]===r[0]-1);return p?signed(growth(r[1],p[1])):'–'};
 const opFor=(c,r)=>{const p=c.rows.find(v=>v[0]===r[0]-1);return p?stateText(p[2],r[2]):'–'};
 const data=[['매출액',krw(x[1]),krw(y[1])],['매출 증가율',growthFor(a,x),growthFor(b,y)],['영업이익',krw(x[2]),krw(y[2])],['영업이익 증감',opFor(a,x),opFor(b,y)],['영업이익률',pct(margin(x)),pct(margin(y))],['당기순이익',krw(x[3]),krw(y[3])],['순이익률',pct(netMargin(x)),pct(netMargin(y))]];
 const f=cmpMode==='margin'?margin:netMargin,values=pair.flatMap(c=>c.rows.filter(r=>yrs.includes(r[0])&&r[0]<=cmpYear).map(f)),max=Math.max(.001,...values.map(Math.abs)),diff=f(x)-f(y);
 return html+`<div class="duo"><section class="card"><h2>주요 지표</h2><div class="scrolltable"><table class="ct"><thead><tr><th>${esc(a.name)}</th><th>항목</th><th>${esc(b.name)}</th></tr></thead><tbody>${data.map(([label,l,r])=>`<tr><td>${l}</td><th>${label}</th><td>${r}</td></tr>`).join('')}</tbody></table></div>
 </section><section class="card"><div class="row"><h2>수익성 비교</h2>${dropdown('cmpMode',[['margin','영업이익률'],['net','순이익률']],cmpMode,'','비교 지표')}</div>
 <div class="keys">${pair.map((c,i)=>`<span><i class="dot ${i?'teal':''}"></i>${esc(c.name)}</span>`).join('')}</div>
 <div class="compbars">${yrs.filter(y=>y<=cmpYear).reverse().map(y=>`<div><span>${y}</span><div>${pair.map((c,i)=>{const v=f(c.rows.find(r=>r[0]===y));return `<div class="hbar"><div class="rail"><div style="${v<0?'right':'left'}:50%;width:${Math.abs(v)*50/max}%;background:var(--${i?'green':'blue'})"></div></div>${pct(v)}</div>`}).join('')}</div></div>`).join('')}</div>
 <p class="caption">${cmpYear}년 ${cmpMode==='margin'?'영업이익률':'순이익률'} 차이는 ${nf(Math.abs(diff),2)}%p예요. ${diff?esc(diff>0?a.name:b.name)+' 쪽이 더 높아요.':''}</p></section></div>
 <section class="card comparefooter"><h2>비교할 때 확인할 점</h2><p>${[a.id,b.id].sort().join('')==='skss'?'삼성전자 연결 실적에는 스마트폰과 가전도 포함돼요. 반도체 수익성을 더 정확히 비교하려면 삼성전자 DS 부문 실적을 따로 확인해 보세요.':'두 기업의 결산월과 연결 범위, 매출 구성, 일회성 손익을 확인해 보세요.'}</p>
 ${pair.map(c=>`<h3>${esc(c.name)}</h3>${c.caveat?`<p class="caption">${c.caveat}</p>`:''}${c.custom?'직접 입력한 자료':sources(c)}`).join('')}</section>`;
}
function report(c,n){
 const [a,b]=c.rows.filter(r=>!n.year||r[0]<=n.year).length>=2?c.rows.filter(r=>!n.year||r[0]<=n.year).slice(-2):c.rows.slice(-2);
 return [`${c.name} ${c.code} · ${b[0]}년 분석 노트`,`매출액 ${krw(b[1])} (${signed(growth(b[1],a[1]))})`,`영업이익 ${krw(b[2])} · 영업이익률 ${pct(margin(b))} (${signed(margin(b)-margin(a),1,'%p')})`,`당기순이익 ${krw(b[3])}`,takeaway(effects(a,b)),...noteFields.filter(([k])=>n[k]).map(([k,l])=>`\n${l}\n${n[k]}`),c.sources?'\n자료\n'+c.sources.map(([l,u])=>l+' '+u).join('\n'):c.demo?'\n설명용 가상 수치':'\n직접 입력한 실적'].join('\n')
}
const noteFields=[['idea','핵심 가설','이 기업이 돈을 버는 방식과 이익이 달라진 이유'],['risk','반대 근거와 위험','어떤 변화가 생기면 내 가설이 틀릴까?'],['todo','다음에 확인할 점','다음 공시에서 확인할 숫자나 질문'],['assumption','밸류에이션 가정','EPS와 PER을 이렇게 가정한 근거']];
function noteCard(c){
 const n=state.notes[c.id];
 return `<article class="card note"><div class="row"><button class="notetitle" data-action="openCompany" data-id="${c.id}">${logo(c,38)}${esc(c.name)}</button><small>${n.year?esc(n.year)+'년 기준 · ':''}${esc(n.date)}</small></div>
 ${noteFields.filter(([k])=>n[k]).map(([k,l])=>`<h3>${l}</h3><p>${esc(n[k])}</p>`).join('')}
 <div class="row noteactions">${button('copy','분석 복사','copy','tiny',`data-id="${c.id}"`)}${noteBtn(c)}</div></article>`
}
function notes(c){
 const data=list(true).filter(x=>state.notes[x.id]);
 return `<div class="title-row"><h1>분석 노트</h1>${button('write','노트 작성','pen','primary',`data-id="${c.id}"`)}</div>
 ${data.length?`<div class="notelist">${data.map(noteCard).join('')}</div>`:`<section class="card empty">${icon('book',42)}<h2>첫 번째 기업분석을 기록해 보세요</h2><p>${question(c,...c.rows.slice(-2))}</p>${button('write',c.name+' 노트 쓰기','pen','',`data-id="${c.id}"`)}</section>`}`;
}


let legacyAnalysis=false;
function render(){
 observer.disconnect();const c=active();
 const business=page===6&&!legacyAnalysis&&!c.demo&&!c.custom&&!c.quick;
 const locked=business&&!Naru.ready(c);
 const nav=[8,5].includes(page)?[[8,'홈'],[0,'기업 찾기']]:[[8,'홈'],[0,'기업 정보'],[6,'간단분석']];
 $('nav').innerHTML=nav.map(([i,title])=>'<button data-action="'+(i===0&&[8,5].includes(page)?'browse':'page')+'" data-value="'+i+'"'+(page===i?' aria-current="page"':'')+'>'+title+'</button>').join('')+
  '<button data-action="lessonList">배우기</button>';
 document.title=page===8?'나루 · 내 생각으로 그려보는 한 주의 가치':c.name+' · '+tabs[page]+' | 나루';
 main.dataset.page=page;
 main.innerHTML=business?(locked?companyTitle(c)+Naru.entry(c)+button('page','기업 정보 보기','book','soft','data-value="0"'):FinoteBusinessView.view(c)):
  [analysis,compare,valuation,notes,reportPage,previewHome,c.id==='ss'?samsungFlow.view:questionView.view,questionView.view,Naru.home][page](c);
 if([2,4].includes(page))main.insertAdjacentHTML('afterbegin',modeLinks(c));
 if(page===5)document.title='나루 · 저장한 분석';
 if(!$('h1',main))main.insertAdjacentHTML('afterbegin',`<h1 class="sr">${esc(c.name)} ${tabs[page]}</h1>`);
 if(business&&!locked)FinoteBusinessView.paint(c);
 paintInlineResearch();
 scrollRegions();
 if(page===0){chart();observer.observe($('#chart'))}
 if(page===2)updateModel()
}
// 가로로 넘치는 표는 키보드로도 스크롤할 수 있게 포커스를 받는 영역으로 만든다.
function scrollRegions(){
 $$('.scrolltable').forEach(t=>{
  if(t.scrollWidth>t.clientWidth+1){
   const h=t.closest('section,.card,dialog')?.querySelector('h2,h3');
   t.tabIndex=0;t.setAttribute('role','region');t.setAttribute('aria-label',`${h?h.textContent.trim():'표'} (가로 스크롤)`);
  }else{t.removeAttribute('tabindex');t.removeAttribute('role');t.removeAttribute('aria-label')}
 });
}
let scrollTick=0;
addEventListener('resize',()=>{cancelAnimationFrame(scrollTick);scrollTick=requestAnimationFrame(scrollRegions)});
function navigate(p,id,keepArchive=false){
 if(p===6)legacyAnalysis=keepArchive;
 if((p===0||p===6)&&!keepArchive)id=canonicalIssuer(id||state.current);
 if(id&&/^d\d{6}$/.test(id)&&!get(id)){
  page=5;dlg.close();render();
  const box=document.createElement('section');box.className='card';box.setAttribute('role','status');
  const title=document.createElement('h1');title.textContent='저장 자료에서 이 기업을 찾지 못했어요';
  const p=document.createElement('p');p.textContent='종목코드 '+id.slice(1)+'의 저장 실적 분석이 아직 없어요. 다른 기업의 수치로 대체하지 않아요.';
  const actions=document.createElement('div');actions.className='q-footer';
  const search=document.createElement('button');search.type='button';search.className='btn soft';search.dataset.action='search';search.textContent='저장한 기업 검색';
  const dart=document.createElement('a');dart.className='btn soft';dart.href='./dart/';dart.textContent='OpenDART 기업 찾기';
  actions.append(search,dart);box.append(title,p,actions);main.replaceChildren(box);window.scrollTo(0,0);return;
 }
 if(p===0)rememberCompany(id||state.current);
 if(p!==2||id)fastCo=null;
 if(id&&get(id)?.dart)state.recent=[id,...(state.recent||[]).filter(x=>x!==id)].slice(0,12);
 if(id&&get(id)&&state.current!==id){state.current=id;year=null;cmpYear=null;save()}
 page=p;dlg.close();render();window.scrollTo(0,0);
 if(hashes[page]||location.hash){try{history.replaceState(null,'',location.pathname+location.search+(hashes[page]?'#'+hashes[page]+([0,6].includes(page)&&/^(ss|sk|nv|d\d{6})$/.test(state.current)&&(!keepArchive||canonicalIssuer(state.current)===state.current)?'/'+state.current:''):''))}catch{}}
}
function popup(title,body,wide=false){
 dlg.className=wide?'wide':'';
 dlg.innerHTML=`<div class="modalhead row"><h2 id="dialog-title">${esc(title)}</h2><button class="iconbtn" aria-label="닫기" data-action="close">${icon('close',22)}</button></div><div class="modalbody">${body}</div>`;
 if(!dlg.open)dlg.showModal();dlg.scrollTop=0;scrollRegions();
}
function search(browse=false){
 const pool=list().filter(c=>canonicalIssuer(c.id)===c.id);
 popup('기업 찾기',`<label class="query">${icon('search',20)}<input type="search" placeholder="기업명 또는 종목코드" aria-label="기업 검색어" id="query" autocomplete="off"></label>
 <div class="row searchtitle"><label><input type="checkbox" id="available"> 간단분석 가능 기업만</label><span id="match-count" role="status"></span></div>
 <div id="hits"></div><div class="footbtn">${button('add','기업 직접 입력','add','soft')}</div>`);
 const q=$('#query'),filter=$('#available'),clean=s=>s.toLowerCase().replaceAll(/\s+/g,'');
 const aliases={'005380':'현대차','035420':'네이버'};
 const featured=browse?[]:['ss','d271560','d005380','nv','d004370','sk'];
 let matches,limit;
 function show(){
  $('#match-count').textContent=nf(matches.length)+'개';
  $('#hits').innerHTML=matches.slice(0,limit).map(c=>`<button class="found" data-action="pick" data-id="${esc(c.id)}"><span><b>${esc(c.name)}</b><small>${esc([c.code,c.industry].filter(Boolean).join(' · '))}</small></span><span class="naru-badge ${countLabel(c)?'available':''}">${countLabel(c)||'준비 중'}</span></button>`).join('')||'<p>검색 결과가 없어요. 검색어나 필터를 바꿔 보세요.</p>';
  if(matches.length>limit){
   const more=document.createElement('button');more.className='btn soft';more.textContent='더 보기';
   more.onclick=()=>{const prev=limit;limit+=40;show();$('#hits').children[prev].focus()};$('#hits').append(more);
  }
 }
 function countLabel(c){return Naru.count(c)?'질문 '+Naru.count(c)+'개':''}
 q.oninput=filter.onchange=()=>{
  const k=clean(q.value);
  const rank=c=>k?(clean(c.name)===k||c.code===k?0:clean(c.name).startsWith(k)?1:2):featured.includes(c.id)?featured.indexOf(c.id):10;
  matches=pool.filter(c=>(!filter.checked||Naru.count(c))&&clean([c.name,c.code,aliases[c.code],c.alias,c.industry].join(' ')).includes(k)).sort((a,b)=>rank(a)-rank(b)||a.name.localeCompare(b.name,'ko'));
  limit=40;show();
 };
 q.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('#hits .found')?.click()}};q.oninput();q.focus();
}
function field(label,k,val='',placeholder='',extra=''){
 return `<label class="field">${label}<input name="${k}" value="${esc(val)}" placeholder="${esc(placeholder)}" ${extra} autocomplete="off"></label>`;
}
function inputLine(r){
 return `<div class="inputline">${['연도','매출액','영업이익','당기순이익'].map((l,i)=>`<input name="row${i}" aria-label="${l}" inputmode="${i===0?'numeric':i===1?'decimal':'text'}" value="${esc(r[i])}" placeholder="${i?'입력':'연도'}" required>`).join('')}<button type="button" class="iconbtn" data-action="removeRow" aria-label="연도 삭제">${icon('close',16)}</button></div>`
}
// △ is the minus sign in Korean financial statements.
const parseNum=s=>{const t=String(s).trim().replace(/^[△▵]/,'-');return t.endsWith('%')?NaN:FinoteSimple.parseNum(t)??NaN};
function editCompany(c){
 const data=c?.rows||[[2024],[2025]];
 popup(c?'실적 수정':'기업 추가',`<form id="corpform">
 <div class="fields">${field('기업명','name',c?.name,'예) 한국제약','required maxlength="35"')}${field('종목코드 (선택)','code',c?.code,'6자리','maxlength="12"')}${field('업종 (선택)','sector',c?.industry,'예) 바이오','maxlength="30"')}</div>
 <div class="row insert"><b>연간 실적 · 억 원</b><a class="link" href="https://dart.fss.or.kr/" target="_blank" rel="noopener noreferrer">DART 공시</a></div>
 <p class="caption">연속된 2~5개 연도를 입력하세요. 엑셀에서 아래 순서대로 복사해 첫 칸에 붙여넣을 수 있어요.</p>
 <div class="inputline colhead"><span>연도</span><span>매출액</span><span>영업이익</span><span>당기순이익</span></div>
 <div id="rows">${data.map(inputLine).join('')}</div>
 ${button('addRow','연도 추가','add','soft tiny')}
 ${field('마지막 연도 기본 EPS (선택) · 원','eps',c?.eps,'밸류에이션 계산에 사용해요')}
 <p class="error" role="alert"></p><div class="submitrow">${c?button('deleteCompany','기업 삭제','','danger'):''}<button class="btn primary">저장하고 분석</button></div></form>`,true);
 const form=$('#corpform'),err=$('.error',form);err.id='corperr';
 // 오류 문구를 해당 입력칸에 연결하고 그 칸으로 포커스를 옮긴다(스크린리더와 키보드 사용자용).
 const clearInvalid=el=>{el.removeAttribute('aria-invalid');el.removeAttribute('aria-describedby')};
 const fail=(msg,el)=>{
  $$('[aria-invalid]',form).forEach(clearInvalid);err.textContent=msg;
  if(el){el.setAttribute('aria-invalid','true');el.setAttribute('aria-describedby','corperr');el.focus()}
 };
 form.addEventListener('input',e=>{if(e.target.hasAttribute?.('aria-invalid'))clearInvalid(e.target)});
 form.addEventListener('paste',e=>{
 if(!e.target.closest('#rows'))return;
 const plain=e.clipboardData.getData('text/plain').trim();if(!plain.includes('\t'))return;
 e.preventDefault();const lines=plain.split(/\r?\n/).map(l=>l.split('\t'));
 if(lines.length<2||lines.length>5||lines.some(l=>l.length!==4)){fail('연도부터 순이익까지 4열, 2~5행으로 복사해 주세요.',e.target);return}
 $('#rows').innerHTML=lines.map(inputLine).join('');fail('');
 });
 form.onsubmit=e=>{
 e.preventDefault();const d=new FormData(form),name=d.get('name').trim(),code=d.get('code').trim(),eps=d.get('eps').trim()?parseNum(d.get('eps')):null;
 const rows=$$('#rows .inputline').map(line=>$$('input',line).map(el=>parseNum(el.value))).sort((a,b)=>a[0]-b[0]);
 if(!name){fail('기업명을 입력해 주세요.',$('[name="name"]',form));return}
 if(list().some(item=>item.id!==c?.id&&item.name.toLowerCase()===name.toLowerCase())){fail('같은 이름의 기업이 있어요. 이름을 구분해 주세요.',$('[name="name"]',form));return}
 if(!validateRows(rows)){const ins=$$('#rows input');fail('연도는 1900~2100년 사이의 연속된 2~5년, 매출은 양수, 각 금액은 숫자로 입력해 주세요.',ins.find(el=>Number.isNaN(parseNum(el.value)))||ins[0]);return}
 if(eps!==null&&(!Number.isFinite(eps)||Math.abs(eps)>1e9)){fail('기본 EPS를 원 단위 숫자로 확인해 주세요.',$('[name="eps"]',form));return}
 const id=c?.id||'u'+crypto.randomUUID();
 const newc={name,code,industry:d.get('sector').trim(),rows,eps,id};
 if(c)state.custom=state.custom.map(x=>x.id===c.id?newc:x);else state.custom.push(newc);
 delete scenarios[id];fastCo=null;state.current=id;year=null;save('기업 실적을 저장했어요.');navigate([2,6].includes(page)?page:0)
 };
}
function ask(title,message,done){
 popup(title,`<p>${esc(message)}</p><div class="submitrow">${button('close','취소')}${button('confirm','확인','','primary')}</div>`);
 $('[data-action="confirm"]').onclick=()=>{dlg.close();done()};
}
function editNote(c,addText=''){
 noteTarget=c.id;const n=state.notes[c.id]||{};
 const a=page===0&&c.id===active().id?c.rows.filter(r=>r[0]<=year):c.rows;
 popup('분석 노트 작성',`<form id="noteform">
 ${addText?`<div class="notetitle">${logo(c,36)}${esc(c.name)}</div>`:dropdown('notefor',list().map(x=>[x.id,x.name]),c.id,'','노트 기업')}
 <div class="prompt"><b>확인할 질문 · ${a.at(-1)[0]}년</b><p>${question(c,...a.slice(-2))}</p><button type="button" class="link" data-action="usequestion">${icon('add',16)}질문 담기</button></div>
 ${noteFields.map(([k,l,pl])=>`<label class="field">${l}<textarea name="${k}" rows="${k==='idea'?3:2}" maxlength="5000" placeholder="${pl}">${esc([n[k],k==='assumption'?addText:''].filter(Boolean).join('\n'))}</textarea></label>`).join('')}
 <p class="error" role="alert"></p><div class="submitrow">${n.date?button('deleteNote','노트 삭제','','danger'):''}<button class="btn primary">노트 저장</button></div></form>`);
 const form=$('#noteform');
 if($('#notefor'))$('#notefor').onchange=e=>{
 const changed=noteFields.some(([k])=>form.elements[k].value!==(n[k]||''));
 if(changed){$('.error',form).textContent='작성 중인 내용을 저장하거나 지운 뒤 기업을 바꿔 주세요.';e.target.value=c.id;return}
 editNote(get(e.target.value))
 };
 form.onsubmit=e=>{
 e.preventDefault();const d=Object.fromEntries(new FormData(form));for(const k in d)d[k]=d[k].trim();
 if(!Object.values(d).some(Boolean)){$('.error',form).textContent='기록할 내용을 한 가지 이상 적어 주세요.';return}
 state.notes[c.id]={...d,year:a.at(-1)[0],date:new Date().toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'})};save('분석 노트를 저장했어요.');dlg.close();render()
 }
}
function legacyStore(){
 try {
  const raw=localStorage.getItem('finote-db-v1');
  const old=raw===null?null:JSON.parse(raw);
  return old&&webBackup.validate(old)?old:null;
 }catch{return null;}
}
function mergeLegacy(){
 const old=legacyStore();
 if(!old||storageBlocked)return toast('이전 자료 또는 현재 저장소를 확인할 수 없어요. 아무 기록도 바꾸지 않았어요.');
 const result=webBackup.mergeMissing(state,old);
 if(!result||!result.added)return toast('추가로 가져올 기록이 없어요. 겹치는 기록은 바꾸지 않았어요.');
 ask('이전 기록 가져오기',`현재 기록을 그대로 두고 없는 기록 ${result.added}개만 복구할까요? 다른 앱 주소에 있는 기록은 그 주소에서 백업해야 해요.`,()=>{
  const previous=state;state=result.data;
  if(!save('이전 기록을 추가했어요.')){state=previous;return;}
  scenarios={};keptKey=null;pending=null;
  dlg.close();render();
 });
}
function backup(){
 popup('백업 및 복원',`<p>추가한 기업, 간단 분석 답변, 분석 노트, 밸류에이션 가정과 내 리포트는 현재 브라우저에 보관돼요. 기기를 바꿀 때 백업을 옮겨 복원할 수 있어요.</p><div class="footbtn">${button('download','백업 파일 저장','db','primary')}${button('copybackup','백업 내용 복사','copy')}<label for="upload" class="btn">${icon('restore')}백업 파일 복원</label><input type="file" id="upload" accept=".json,application/json" hidden>${!storageBlocked&&legacyStore()?button('mergelegacy','이전 브라우저 기록 가져오기','restore','soft'):''}<a class="btn" href="./dart/#dart-archive">OpenDART 분석 백업</a></div>
 <details class="restorebox"><summary>복사해 둔 백업 내용으로 복원</summary><textarea id="pasted" rows="4" placeholder="복사해 둔 백업 내용을 붙여넣으세요." aria-label="백업 내용"></textarea>${button('pasterestore','붙여넣은 내용으로 복원','restore','soft tiny')}</details>
 <p class="caption">이전 리포트의 백업은 <a href="./simple/#archive">이전 간단 분석</a> 또는 <a href="./trend/#archive">이전 추세 분석</a>에서 열 수 있어요. 파일 저장이 막힌 화면에서는 백업 내용을 복사해 메모 앱 등에 보관하세요. 복원하면 현재 기록이 교체돼요. 같은 기업에서 저장한 모든 분석이 백업에 포함돼요. 이전 형식 1~4도 복원할 수 있어요.</p><p class="error" role="alert"></p>`);
 $('#upload').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{restoreText(await f.text())}catch{$('.error',dlg).textContent='파일을 읽지 못했어요.'}finally{e.target.value=''}}
}
function restoreText(text){
 let next;
 try{next=webBackup.decode(text)}
 catch{$('.error',dlg).textContent='지원하는 웹 백업 파일인지 확인해 주세요. 기존 기록은 그대로예요.';return}
 const count=k=>Object.keys(next[k]).length;
 ask('백업 복원',`현재 기록 전체를 교체합니다. 먼저 기존 기록을 백업하세요. 추가 기업 ${next.custom.length}개 · 간단 분석 ${count('questions')+(next.samsung?1:0)}개 · 기업별 저장 분석 ${Object.values(next.questionHistory||{}).reduce((n,v)=>n+v.length,0)}개 · 삼성전자 간단 리포트 ${next.samsung?.saved.length||0}개 · 노트 ${count('notes')}개 · 가정 ${count('scenarios')}개 · 리포트 ${count('reports')}개를 복원할까요?`,()=>{
  try{localStorage.setItem(key,JSON.stringify(next))}
  catch{toast('저장하지 못해 복원을 중단했어요. 기존 기록은 그대로예요.');return}
  state=next;storageBlocked=false;scenarios={};keptKey=null;pending=null;fastCo=null;
  saveOk=true;reportSaved=true;year=null;cmpYear=null;other='sk';
  navigate(0);toast('백업을 복원했어요.');
 })
}
function formula(){
 popup('영업이익 변동 계산법',`<p>영업이익은 매출액에 영업이익률을 곱한 값이에요. 전년에서 올해까지 두 요소를 차례로 바꿔 각각의 효과를 계산해요.</p><div class="math"><b>매출 변화 효과</b><p>(올해 매출 − 전년 매출) × 전년 영업이익률</p><b>이익률 변화 효과</b><p>올해 매출 × (올해 이익률 − 전년 이익률)</p></div><p>매출과 이익률이 함께 변해서 생기는 교차효과(매출 증감 × 이익률 변화)는 이익률 효과에 포함돼요. 순서를 바꿔 계산하면 두 효과의 크기가 달라질 수 있어요.</p><p>두 금액의 합은 영업이익 변동액이에요. 두 효과의 방향이 다르면 금액만 비교해요. 반올림 때문에 표시된 값의 합이 조금 다를 수 있어요.</p><p>계산 순서에 따라 기여도는 달라져요. 가격, 물량, 원가가 실제로 왜 변했는지는 공시에서 확인하세요.</p>`)
}
document.addEventListener('click',async e=>{
 const el=e.target.closest('[data-action]');if(!el)return;
 const {action,id,value}=el.dataset,c=get(id)||active();
 switch(action){
 case 'business':FinoteBusinessView.action(c,el);break;
 case 'home':navigate(8);break;
 case 'browse':search(true);break;
 case 'about':Naru.about();break;
 case 'guides':navigate(6,id,el.dataset.archive==='yes');break;
 case 'guidedvalue':openGuidedValue(c);break;
 case 'guidedpbr':openBookValue(c);break;
 case 'guidepick':openValuationPicker(c);break;
 case 'valuation-card':openValuationMethod(c,value);break;
 case 'open-visual-report':openVisualReport(value);break;
 case 'valuation-lab':openValuationLab(c,value);break;
 case 'ss':samsungFlow.action(el.dataset);break;
 case 'legacy04':navigate(7,'ss');break;
 case 'qa':if(page===6||page===7)questionView.action(c,el.dataset);break;
 case 'qarchive':{const firm=get(id);if(firm){navigate(id==='ss'?7:6,id,true);questionView.action(firm,{q:'archive'});}break;}
 case 'practice':startPractice();break;
 case 'reportFor':navigate(4,id);break;
 case 'page':navigate(+value);break;
 case 'search':search();break;
 case 'close':dlg.close();break;
 case 'pick':navigate([2,4].includes(page)||page===6&&Naru.ready(c)?page:0,id);break;
 case 'openCompany':if(dlg.open)dlg.close();navigate(0,id);break;
 case 'span':span=+value;render();break;
 case 'formula':formula();break;
 case 'add':page===2?quickCompany():editCompany();break;
 case 'register':editCompany();break;
 case 'edit':if(c.custom)editCompany(c);break;
 case 'addRow':{
 const lines=$$('#rows .inputline');if(lines.length>=5){$('.error',dlg).textContent='최대 5년까지 입력할 수 있어요.';return}
 $('#rows').insertAdjacentHTML('beforeend',inputLine([Number($('input',lines.at(-1)).value)+1]));$('.error',dlg).textContent='';break
 }
 case 'removeRow':if($$('#rows .inputline').length>2){el.closest('.inputline').remove();$('.error',dlg).textContent=''}else $('.error',dlg).textContent='최소 2개 연도가 필요해요.';break;
 case 'deleteCompany':if(c.custom)ask('기업 삭제',`${c.name} 실적과 해당 분석 노트, 간단 분석 답변, 리포트를 삭제할까요?`,()=>{state.custom=state.custom.filter(x=>x.id!==c.id);delete state.ind?.[c.id];delete state.questions?.[c.id];delete state.questionHistory?.[c.id];delete state.notes[c.id];delete state.scenarios?.[c.id];delete state.reports?.[c.id];delete scenarios[c.id];delete state.benchmarks?.[c.id];state.current='ss';year=null;save('기업을 삭제했어요.');navigate(0)});break;
 case 'write':editNote(c);break;
 case 'deleteNote':ask('노트 삭제',`${get(noteTarget).name} 분석 노트를 삭제할까요?`,()=>{delete state.notes[noteTarget];save('노트를 삭제했어요.');render()});break;
 case 'usequestion':{let t=$('textarea[name=todo]');const q=$('.prompt p').textContent;if(!t.value.includes(q))t.value=[t.value,q].filter(Boolean).join('\n');t.focus();break}
 case 'savevalue':case 'resetmodel':case 'mode':case 'usebench':case 'peers':case 'sourceinfo':case 'phrase':case 'how':case 'theory':case 'applysentence':case 'cancelsentence':studioAction(action,c,value);break;
 case 'rfocus':case 'rimport':case 'rtododel':case 'rack':case 'rcopy':case 'rwhy':case 'rlater':reportAction(action,c,value);break;
 case 'lessonList':lessonList();break;
 case 'readLesson':readLesson(+value);break;
 case 'intro':openIntro(+value||0);break;
 case 'pubinfo':pubInfo(value);break;
 case 'pubsources':sourcesPopup();break;
 case 'introgo':introGo(value);break;
 case 'copybackup':copyText(webBackup.encode(state),'백업 내용을 복사했어요. 메모 앱 등에 붙여넣어 보관하세요.','백업 내용');break;
 case 'pasterestore':restoreText($('#pasted').value);break;
 case 'copy':{const t=report(c,state.notes[c.id]);try{await navigator.clipboard.writeText(t);toast('실적과 노트를 함께 복사했어요.')}catch{popup('분석 복사',`<textarea rows="15" readonly>${esc(t)}</textarea>`);$('textarea',dlg).select()}break}
 case 'backup':backup();break;
 case 'mergelegacy':mergeLegacy();break;
 case 'download':{let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([webBackup.encode(state)],{type:'application/json'}));a.download='Finote-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);break}
 }
});
main.addEventListener('change',e=>{
 const t=e.target,v=t.value;
 switch(t.id){
 case 'sector':assumption(active()).sector=v;break;
 case 'industrySelect':{const c=active();state.ind={...state.ind};if(v&&v!==c.ecos)state.ind[c.id]=v;else delete state.ind[c.id];save();break}
 case 'yearSelect':year=+v;break;
 case 'barSelect':bar=+v;break;
 case 'cmpA':if(other===v)other=active().id;navigate(1,v);return;
 case 'cmpB':other=v;cmpYear=null;break;
 case 'cmpYear':cmpYear=+v;break;
 case 'cmpMode':cmpMode=v;break;
 default:return;
 }render()
});
main.addEventListener('input',e=>{
 if(e.target.closest('#ss-number')){
  const next=$('[data-ss="next"]',main);
  if(next)next.disabled=true;
  return;
 }
 if(e.target.id==='ss-memo'){if(state.samsung){state.samsung.draft.memo=e.target.value;quietSave()}return}
 if(e.target.id==='sentence'){pending=null;$('#sentencecheck').innerHTML='';$('#quickmsg').textContent='';return}
 if(e.target.dataset.report){reportInput(e.target);return}
 const t=e.target,k=t.dataset.range||t.dataset.model;if(!k)return;
 const s=assumption(active());s[k]=t.value===''?'':+t.value;
 if(k==='pe')s.example=false;
 if(t.dataset.range)$('#val-'+k).value=t.value;
 else {
  const r=$(`[data-range="${k}"]`);
  if(r){if(+s[k]>+r.max&&+s[k]<=+t.max)r.max=+s[k];r.value=t.value}
 }
 $('#quickmsg').textContent='';$('#sentence').value='';$('#sentencecheck').innerHTML='';pending=null;
 updateModel()
});
main.addEventListener('submit',e=>{if(e.target.id==='ss-horizon-form'){e.preventDefault();samsungFlow.submit(e.target);return}if(e.target.id==='ss-number'){e.preventDefault();samsungFlow.manual(e.target);return}if(e.target.id==='ss-pair'){e.preventDefault();samsungFlow.pair(e.target);return}if(e.target.id==='quickVal'){e.preventDefault();applySentence($('#sentence').value)}if(e.target.id==='rtodo'){e.preventDefault();reportAction('rtodoadd',active())}});
window.addEventListener('hashchange',()=>navigate(routePage(),routeIssuer()));
document.addEventListener('keydown',e=>{
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!dlg.open){e.preventDefault();search()}
 if(e.key==='Escape'&&$('.tooltip'))$('.tooltip').hidden=true;
});
dlg.addEventListener('click',e=>{if(e.target===dlg&&!$('form',dlg))dlg.close()});
if(location.hash==='#from-simple')transferSimple();
if(routeIssuer())navigate(page,routeIssuer());else if([0,6].includes(page)&&canonicalIssuer(state.current)!==state.current)navigate(page,canonicalIssuer(state.current));else render();
if(location.hash==='#practice')startPractice();
if(location.hash==='#guides')guidePopup();
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});

if(storageBlocked)toast('기존 기록을 읽을 수 없어 자동 저장을 중지했어요. 백업을 확인해 주세요.');
