'use strict';
// Public data sources from the planning doc, collected by scripts/collect-public-data.cjs
// into data/public-data.js: OpenDART (listed companies), 한국은행 ECOS (기업경영분석 업종 지표,
// KOSPI PER) and KOSIS (한국거래소 PER·PBR). The page never calls these services itself.
const PUB=(()=>{
 const fresh=typeof FINOTE_DATA==='object'&&FINOTE_DATA?FINOTE_DATA:{};
 const archive=typeof FinoteDartArchive==='object'?FinoteDartArchive:null;
 if(!archive?.dart?.companies?.length||fresh.dart?.status==='ok'&&fresh.dart?.companies?.length)return fresh;
 return {...fresh,dart:{...archive.dart,archive:true},peers:archive.peers};
})();
const pubStatus={ok:'받음',partial:'일부 받음','needs-key':'인증키 필요',error:'받지 못함'};
const labelName=label=>{const w=String(label||'').trim().split(/\s+/);while(w.length>1&&/^[A-Z]?[0-9][0-9,\-]*,?$|^[A-Z][0-9,\-]*,?$/.test(w[0]))w.shift();return w.join(' ')};
const industryName=code=>PUB.ecos?.industries?.[code]?.name||labelName(PUB.ecos?.industryList?.find(x=>x[0]===code)?.[1])||'';
let pubCache=null;
// DART companies in the same shape as the built-in ones. Ids are 'd' + 종목코드.
function pubCompanies(){
 if(pubCache)return pubCache;
 const d=PUB.dart;
 pubCache=d?.status==='ok'&&Array.isArray(d.companies)?d.companies.map(([code,name,market,ksic,ecos,eps,fs,rcept,rows])=>({id:'d'+code,name,code,market,ksic,ecos,ecosBy:ecos?'dart':'',eps:Number.isFinite(eps)?eps:null,rows,industry:industryName(ecos)||'업종 미분류',dart:{fs,rcept,year:d.year,extracted:d.extracted}})).filter(c=>validateRows(c.rows)):[];
 // Newest quarterly filing and the base-year estimate, as for the built-in companies (scripts/collect-latest.cjs).
 if(typeof FinoteLatest==='object'&&FinoteLatest)FinoteLatest.attach(pubCache);
 return pubCache;
}
// Industry chosen by the user first, then DART's 업종코드 mapping or Finote's choice for built-ins.
function industryOf(c){
 const own=typeof state==='object'&&state.ind?.[c.id];
 if(own&&PUB.ecos?.industries?.[own])return {code:own,by:'me'};
 return c.ecos?{code:c.ecos,by:c.ecosBy||'finote'}:{code:'',by:''};
}
const byText={me:'내가 고른 업종',dart:'DART 업종코드로 대응',finote:'Finote가 고른 업종 (DART 업종코드 확인 전)'};
const p1=v=>v==null||!Number.isFinite(v)?'–':(v<0?'−':'')+nf(Math.abs(v),1)+'%';
// 회사마다 계산한 비율을 줄 세운 분위수(501Y086): [1분위, 가운데 값, 3분위]. 표에 없는 업종(세분류 일부)은
// 상위 업종 값으로 바꾸지 않고 null로 둔다. docs/public-data.md ‘쓸 때 주의’.
function quantileOf(code,y,k){
 const q=PUB.ecos?.quantiles?.[code]?.[y]?.[k];
 return Array.isArray(q)&&q.length===3&&q.every(Number.isFinite)&&q[0]<=q[1]&&q[1]<=q[2]?q:null;
}
// 회사 값이 분위수의 어디에 있는지. 경계값은 위쪽 구간에 넣는다(3분위와 같으면 위쪽 25%).
function quartileText(v,q){
 if(!Number.isFinite(v)||!q)return '';
 return v>=q[2]?'위쪽 25%에 들어요':v>=q[1]?'가운데 값보다 높고 위쪽 25%보다는 낮아요':v>=q[0]?'가운데 값보다 낮고 아래쪽 25%보다는 높아요':'아래쪽 25%에 들어요';
}
function industryCard(c){
 if(c.demo||c.quick||!PUB.ecos?.industries)return '';
 const {code,by}=industryOf(c),ind=PUB.ecos.industries[code],peer=PUB.peers?.[code];
 const opts=[['','업종 선택'],...Object.entries(PUB.ecos.industries).map(([k,v])=>[k,v.name])];
 const head=`<div class="row"><h2>업종과 비교</h2><span class="pubhead">${dropdown('industrySelect',opts,code,'','비교 업종')}<button aria-label="업종 통계 설명" class="infolink" data-action="pubinfo" data-value="industry">${icon('info',16)}</button></span></div>`;
 if(!ind)return `<section class="card pubcard">${head}<p class="caption">${code?`${esc(industryName(code)||code)} 업종 자료를 아직 받지 않았어요. 한국은행 인증키를 넣고 수집하면 모든 업종이 채워져요.`:'비교할 업종을 고르면 한국은행 기업경영분석의 업종 지표를 나란히 보여줘요.'}</p></section>`;
 const rows=c.rows,years=rows.map(r=>r[0]).filter(y=>ind.years[y]).slice(-5),hasQ=years.some(y=>quantileOf(code,y,'opm'));
 if(!years.length)return `<section class="card pubcard">${head}<p class="caption">회사 실적 연도와 겹치는 업종 자료가 없어요. 업종 자료 ${PUB.ecos.years.join('~')}년</p></section>`;
 const row=y=>rows.find(r=>r[0]===y),prev=y=>rows.find(r=>r[0]===y-1);
 const co={sales:y=>prev(y)?growth(row(y)[1],prev(y)[1]):null,opm:y=>margin(row(y)),npm:y=>netMargin(row(y))};
 const line=(label,tag,f,cls='')=>`<tr class="${cls}"><th>${label}<span class="src ${tag[0]}">${tag[1]}</span></th>${years.map(y=>`<td>${p1(f(y))}</td>`).join('')}</tr>`;
 const calc=['calc','Finote 계산'],bok=['bok','한국은행'],dart=['dart','DART 표본'];
 const body=[
  line('매출 증가율',calc,co.sales),line('매출액증가율 · 업종',bok,y=>ind.years[y].sales,'ind'),
  line('영업이익률',calc,co.opm),line('영업이익률 · 업종',bok,y=>ind.years[y].opm,'ind'),
  hasQ?line('영업이익률 · 업종 회사 가운데 값',bok,y=>quantileOf(code,y,'opm')?.[1],'ind'):'',
  hasQ?`<tr class="ind"><th>영업이익률 · 업종 회사 중간 50%<span class="src bok">한국은행</span></th>${years.map(y=>{const q=quantileOf(code,y,'opm');return `<td>${q?p1(q[0])+'~'+p1(q[2]):'–'}</td>`}).join('')}</tr>`:'',
  peer?line('영업이익률 · 상장사 중앙값',dart,y=>peer[y]?.median,'ind'):'',
  line('순이익률',calc,co.npm),line('순이익률 · 업종',bok,y=>ind.years[y].npm,'ind'),
  line('자기자본순이익률(ROE) · 업종',bok,y=>ind.years[y].roe,'ind')].join('');
 const last=years.at(-1),before=years.at(-2),gap=y=>margin(row(y))-ind.years[y].opm;
 const now=gap(last),was=before!=null?gap(before):null,ql=quantileOf(code,last,'opm');
 const say=`${last}년 영업이익률은 ${esc(c.name)} ${p1(margin(row(last)))}, 업종 ${p1(ind.years[last].opm)}로 업종보다 ${nf(Math.abs(now),1)}%p ${now>=0?'높아요':'낮아요'}.`+(was==null?'':` ${before}년 차이는 ${signed(was,1,'%p')}였어요.`);
 const ask=was==null?'':now>=0&&was<0?`${before}년엔 업종보다 낮던 이익률이 업종을 넘어섰어요. 개선이 일시적인지 사업보고서에서 확인해 볼까요?`:now<0&&was>=0?`${before}년엔 업종보다 높던 이익률이 업종 아래로 내려왔어요. 원가율과 판관비율 중 어느 쪽에서 차이가 생겼을까요?`:now>=0?(now>was?'업종보다 높은 이익률 격차가 커졌어요. 업종 이익률이 다시 낮아져도 이 격차를 지킬 근거가 있나요?':'업종보다 높지만 격차가 줄었어요. 경쟁사가 따라온 걸까요, 회사 원가가 오른 걸까요?'):(now<was?'업종보다 낮은 이익률 격차가 커졌어요. 원가율과 판관비율 중 어느 쪽에서 차이가 생겼을까요?':'업종보다 낮지만 격차가 줄었어요. 개선이 일시적인지 사업보고서에서 확인해 볼까요?');
 const peerNote=peer?.[last]?` · 상장사 표본 ${peer[last].n}개사${peer[last].excluded?`, 제외 ${peer[last].excluded}개`:''}`:'';
 return `<section class="card pubcard">${head}
 <p class="pubsay">${say}</p>
 ${ql?`<p class="pubsay">${last}년 업종 회사들의 영업이익률은 가운데 값이 ${p1(ql[1])}, 중간 50%가 ${p1(ql[0])}~${p1(ql[2])}예요. ${esc(c.name)} ${p1(margin(row(last)))}는 ${quartileText(margin(row(last)),ql)}.</p>`:''}
 <div class="scrolltable"><table><thead><tr><th>항목</th>${years.map(y=>`<th>${y}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>
 ${ask?`<div class="prompt"><b>확인할 질문</b><p>${ask}</p></div>`:''}
 <p class="caption">업종 · 한국은행 기업경영분석 ${esc(ind.label)} · 기업규모 종합 · ${byText[by]||''}${peerNote}${hasQ?'':' · 회사별 분위수는 이 업종에 없어요'} · 추출 ${esc(PUB.ecos.extracted)}</p></section>`;
}
// Market reference for the PER field. Shown apart from 내 가정.
function marketLine(){
 const m=PUB.ecos?.market?.kospiPer?.monthly;
 if(!m?.length)return '';
 const last=m.at(-1),yr=m.slice(-12).map(r=>r[1]),ym=t=>`${t.slice(0,4)}년 ${+t.slice(4)}월`;
 return `<div class="mref"><span class="src mkt">시장 참고</span><span>KOSPI PER ${ym(last[0])} <b>${nf(last[1],2)}배</b> · 최근 12개월 ${nf(Math.min(...yr),2)}~${nf(Math.max(...yr),2)}배</span><button aria-label="시장 PER 설명" class="infolink" data-action="pubinfo" data-value="market">${icon('info',16)}</button></div>`;
}
function pubInfo(kind){
 if(kind==='sector'){sectorPopup(typeof active==='function'?active():null);return}
 if(kind==='market'){
  const a=PUB.ecos?.market?.kospiPer?.annual||[];
  popup('시장 PER 참고값',`<p>한국은행 ECOS 주식시장 통계(901Y014)의 KOSPI 주가이익비율이에요. 시장 전체 수준을 보는 값이라 개별 기업에 그대로 적용하는 배수가 아니에요. 최근 12개월 값이 모두 양수일 때만 각 배수의 역수를 평균한 뒤 다시 뒤집어요. 과거 업종 실적 기준을 예상 실적에 쓰는 비교 가정이에요.</p>
  <div class="scrolltable"><table><thead><tr><th>연도</th>${a.map(r=>`<th>${r[0]}</th>`).join('')}</tr></thead><tbody><tr><th>연말 PER</th>${a.map(r=>`<td>${nf(r[1],2)}배</td>`).join('')}</tr></tbody></table></div>
  <p class="caption">월별 값이 크게 바뀌면 계산 기준이 바뀌었는지 ECOS 통계표 주석을 확인해 주세요. 추출 ${esc(PUB.ecos?.extracted||'')}</p>${kosisBlock()}`,true);
  return;
 }
 popup('업종 통계 기준',`<p>한국은행 기업경영분석은 업종별 법인의 재무제표를 모아 계산한 비율이에요. 상장사뿐 아니라 비상장 법인도 포함돼요.</p>
 <p>회사 실적은 연결 기준인 경우가 많아 업종 통계와 기준이 달라요. 숫자를 그대로 맞대기보다 방향과 격차가 어떻게 변했는지 보는 참고값으로 쓰세요.</p>
 <p>‘업종 회사 가운데 값’과 ‘중간 50%’는 회사마다 계산한 영업이익률을 낮은 순서로 줄 세운 값이에요(분위수). 업종 비율은 회사들의 합계로 계산해 큰 회사의 영향이 크기 때문에 두 값이 크게 다를 수 있어요. 분위수가 없는 세분류 업종은 상위 업종 값으로 바꾸지 않고 비워 둬요.</p>
 <p>‘상장사 중앙값’은 DART 사업보고서에서 같은 업종 상장사의 영업이익률을 Finote가 직접 계산한 값이에요. 매출이 0 이하인 회사는 제외하고 제외 수를 함께 적어요.</p>
 <p class="caption">${esc(PUB.ecos?.tables?.industry||'')}${PUB.ecos?.tables?.quantiles?' · '+esc(PUB.ecos.tables.quantiles):''}${PUB.ecos?.status==='partial'?' · '+esc(PUB.ecos.note):''}</p>`,true);
}
function kosisBlock(){
 const k=PUB.kosis;
 if(k?.status!=='ok'&&k?.status!=='partial')return '<p class="caption">코스피·코스닥 PBR과 산업별 배수(KOSIS · 한국거래소)는 인증키를 넣고 수집하면 함께 보여요.</p>';
 return Object.values(k.tables).filter(t=>!/산업별/.test(t.name)).map(t=>{
  const p=t.rows.reduce((m,r)=>r[0]>m?r[0]:m,''),cur=t.rows.filter(r=>r[0]===p),one=new Set(t.rows.map(r=>r[3])).size===1;
  return `<p class="caption"><b>${esc(t.name)}</b> ${esc(prdText(p))} · ${cur.map(r=>`${esc([r[1],r[2],one?'':r[3]].filter(Boolean).join(' '))} ${nf(r[4],2)}${esc(r[5])}`).join(' · ')}</p>`;
 }).join('')+'<p class="caption">KOSIS · 한국거래소 주식시장 통계. 추출 '+esc(k.extracted||'')+'</p>';
}
// KOSIS 기간 코드: 202610 → 2026년 10월, 2025 → 2025년.
function prdText(p){p=String(p||'');return /^\d{6}$/.test(p)?`${p.slice(0,4)}년 ${+p.slice(4)}월`:/^\d{4}$/.test(p)?`${p}년`:p;}
// 한국거래소 산업별 투자지표(KOSIS)와 회사 업종의 대응. 한국표준산업분류(KSIC) 앞자리로 고르며, 긴 코드가 우선한다.
// Finote가 정한 대응이라 거래소의 종목별 업종 배정과 다를 수 있다.
const KRX_SECTOR=[['10','음식료·담배'],['11','음식료·담배'],['12','음식료·담배'],['13','섬유·의류'],['14','섬유·의류'],['15','섬유·의류'],
 ['16','종이·목재'],['17','종이·목재'],['18','출판·매체복제'],['581','출판·매체복제'],['19','화학'],['20','화학'],['22','화학'],['21','제약'],
 ['23','비금속'],['24','금속'],['25','금속'],['26','전기·전자'],['28','전기·전자'],['27','의료·정밀기기'],['29','기계·장비'],
 ['30','운송장비·부품'],['31','운송장비·부품'],['32','기타제조'],['33','기타제조'],['35','전기·가스'],['36','전기·가스'],['41','건설'],['42','건설'],
 ['45','유통'],['46','유통'],['47','유통'],['49','운송·창고'],['50','운송·창고'],['51','운송·창고'],['52','운송·창고'],['61','통신'],
 ['582','IT 서비스'],['62','IT 서비스'],['63','IT 서비스'],['59','오락·문화'],['60','오락·문화'],['90','오락·문화'],['91','오락·문화'],['68','부동산'],
 ['66121','증권'],['651','보험'],['652','보험'],
 // Service proxies only. Do not assign holding companies (715, 649) or banks to these peers.
 ...['55','56','70','713','714','716','72','73','74','75','76','85'].map(code=>[code,'일반서비스'])];
function ksicOf(c){
 const {code,by}=industryOf(c);
 const pick=by==='me'?code:(c.ksic||code||'');
 return String(pick).replace(/^[A-Z]/,'').replace(/\D.*$/,'');
}
function krxSector(c){
 if(!c||c.demo||c.quick)return null;
 const k=ksicOf(c);
 if(!k)return null;
 const hit=KRX_SECTOR.filter(([p])=>k.startsWith(p)).sort((a,b)=>b[0].length-a[0].length)[0];
 if(!hit)return null;
 const market=(c.market||({ss:'KOSPI',sk:'KOSPI',nv:'KOSPI'}[c.id])||'').toUpperCase();
 if(!['KOSPI','KOSDAQ','코스피','코스닥'].includes(market))return null;
 const kosdaq=/KOSDAQ|코스닥/.test(market),t=PUB.kosis?.tables?.[kosdaq?'kosdaqSector':'kospiSector'];
 if(!t?.rows?.length)return null;
 const rows=t.rows.filter(r=>r[1]===hit[1]);
 if(!rows.length)return null;
 const months=[...new Set(rows.map(r=>r[0]))].sort(),val=(m,kind)=>rows.find(r=>r[0]===m&&r[2]===kind)?.[4];
 return {name:hit[1],ksic:k,market:kosdaq?'코스닥':'코스피',id:t.id,months,val};
}
// Static KOSIS snapshot. Cache only immutable results for this market and sector.
const industryReferences=new Map();
function industryMultipleFor(c,method){
 const sector=krxSector(c);
 if(!sector||typeof FinoteMultiples==='undefined')return null;
 const key=[sector.market,sector.name,method].join('/');
 if(!industryReferences.has(key)){
  const ref=FinoteMultiples.industry(PUB.kosis,sector.market==='코스닥'?'KOSDAQ':'KOSPI',sector.name,method);
  industryReferences.set(key,ref?Object.freeze(ref):null);
 }
 return industryReferences.get(key);
}
// 거래소가 0이나 빈 값으로 내는 업종 PER은 적자 등으로 산출되지 않은 값이라 0배로 보이지 않게 한다.
const krxPer=v=>Number.isFinite(v)&&v>0?`${nf(v,2)}배`:'산출 안 됨';
function sectorLine(c){
 const x=krxSector(c);
 if(!x)return '';
 const a=industryMultipleFor(c,'PER'),b=industryMultipleFor(c,'PBR');
 const period=a?.periodLabel||b?.periodLabel||'최근 12개월 양수 자료 부족';
 return `<div class="mref sub"><span class="src mkt">업종 시장</span><span>${x.market} ${esc(x.name)} · ${period} · PER ${krxPer(a?.multiple)} · PBR ${krxPer(b?.multiple)}</span><button aria-label="업종 시장 배수 설명" class="infolink" data-action="pubinfo" data-value="sector">${icon('info',16)}</button></div>`;
}
function sectorPopup(c){
 const x=krxSector(c);
 if(!x){popup('업종 시장 배수','<p>이 기업의 업종에 대응하는 한국거래소 산업별 투자지표가 없어요.</p>',true);return}
 const cell=v=>Number.isFinite(v)?nf(v,2):'–';
 popup(`${x.market} ${x.name} 시장 배수`,`<p>한국거래소가 ${x.market} 상장 종목을 산업별로 묶어 계산한 배수예요. 시장 가격이 반영된 값이라 업종 재무 비율(한국은행)과 다르고, 회사에 그대로 적용하는 배수가 아니에요. 최근 12개월 값이 모두 양수일 때만 각 배수의 역수를 평균한 뒤 다시 뒤집어요. 과거 업종 실적 기준을 예상 실적에 쓰는 비교 가정이에요.</p>
 <div class="scrolltable"><table><thead><tr><th>월</th><th>PER</th><th>PBR</th><th>배당률</th></tr></thead><tbody>${x.months.slice().reverse().map(m=>`<tr><th>${prdText(m)}</th><td>${krxPer(x.val(m,'주가이익비율'))}</td><td>${cell(x.val(m,'주가순자산비율'))}배</td><td>${cell(x.val(m,'배당수익률'))}%</td></tr>`).join('')}</tbody></table></div>
 <p class="caption">PER ‘산출 안 됨’은 거래소 값이 0이거나 비어 있는 달이에요(업종 순이익 적자 등). 업종 대응: ${esc(c.name)}의 산업분류 ${esc(x.ksic)} → ${esc(x.name)} (Finote가 정한 대응이라 거래소의 종목별 업종과 다를 수 있어요). <a href="https://kosis.kr/statHtml/statHtml.do?orgId=343&amp;tblId=${encodeURIComponent(x.id)}" target="_blank" rel="noopener noreferrer">KOSIS ${esc(x.id)} 원표</a> · 작성기관 한국거래소 · 추출 ${esc(PUB.kosis?.extracted||'')}</p>`,true);
}
function sourcesPopup(){
 const item=(s,what)=>{
  if(!s)return '';
  const st=s.status||'needs-key';
  return `<div class="pubsrc"><div class="row"><b>${esc(s.name)}</b><span class="badge ${st}">${pubStatus[st]||st}</span></div><p>${what}</p>
  <p class="caption">${st==='needs-key'?`인증키를 앱에 입력하지 않아요. 자료 수집을 실행하는 곳의 환경 변수 ${esc(s.env)}에 넣은 뒤 수집해요. ${esc(s.note||'')}`:`추출 ${esc(s.extracted||'')}${s.note?' · '+esc(s.note):''}${s.excluded?` · 제외: 자료 없음 ${s.excluded.noData}, 필수 계정 없음 ${s.excluded.missingAccount}, 외화 ${s.excluded.foreignCurrency}, 연도 부족 ${s.excluded.shortHistory}`:''}${s.errors?.length?' · 오류 '+esc(s.errors.join(' / ')):''}`}</p></div>`;
 };
 const n=pubCompanies().length;
 popup('공공 자료 연결',`<p class="caption">출처마다 기준일이 다른 저장 자료예요. 자료마다 받은 날을 표시해요. DART 실시간 조회는 별도 서버가 연결된 경우에 사용할 수 있어요.</p>
 ${item(PUB.dart||{name:'OpenDART',status:'needs-key',env:'DART_API_KEY'},n?`상장사 ${nf(n)}개의 ${esc(PUB.dart.year)}년 사업보고서 스냅샷(매출액·영업이익·당기순이익, 기본 EPS)과 접수번호·연결/별도 구분. 최신 공시와는 별도예요. 자료: <a href="https://opendart.fss.or.kr/disclosureinfo/fnltt/singl/main.do" target="_blank" rel="noopener noreferrer">금융감독원 OpenDART</a>.`:'상장사 사업보고서 실적(매출액·영업이익·당기순이익, 기본 EPS)과 접수번호·연결/별도 구분.')}
 ${item(PUB.ecos||{name:'한국은행 ECOS',status:'needs-key',env:'ECOS_API_KEY'},'기업경영분석 업종 지표(매출액증가율·영업이익률·ROE 등 16개)와 회사별 분위수·제조원가 구성, KOSPI PER, 국고채·회사채 금리, 원/달러 환율, 소비자물가지수, 경제성장률.')}
 ${item(PUB.kosis||{name:'KOSIS · 한국거래소',status:'needs-key',env:'KOSIS_API_KEY'},'코스피·코스닥 PER·PBR과 산업별 투자지표.')}
 <p class="caption">원문: <a href="https://ecos.bok.or.kr/" target="_blank" rel="noopener noreferrer">한국은행 ECOS</a> · <a href="https://kosis.kr/statHtml/statHtml.do?orgId=343&amp;tblId=DT_343_2010_S0052" target="_blank" rel="noopener noreferrer">KOSIS 코스피 산업별 투자지표</a> · <a href="https://kosis.kr/statHtml/statHtml.do?orgId=343&amp;tblId=DT_343_2010_S0188" target="_blank" rel="noopener noreferrer">KOSIS 코스닥 산업별 투자지표</a> (작성기관: 한국거래소). 공시·통계와 Finote의 계산은 구분해 표시해요.</p>`,true);
}
// ROE reference for the theoretical PER popup (업종 집계값, not the company's own ROE).
function industryRoe(c){
 const {code}=industryOf(c),ind=PUB.ecos?.industries?.[code];
 if(!ind)return '';
 const ys=Object.keys(ind.years).filter(y=>ind.years[y].roe!=null).sort(),y=ys.at(-1);
 return y?`<p class="caption"><span class="src bok">한국은행</span> ${esc(ind.name)} 업종 ROE ${y}년 ${p1(ind.years[y].roe)} · 최근 ${ys.length}년 ${ys.map(k=>p1(ind.years[k].roe)).join(', ')}. 회사 ROE가 아니라 업종 집계값이에요.</p>`:'';
}
// ── 한국은행 ECOS 거시 자료: 금리·물가·환율·성장률 (docs/ecos-use.md) ──
// 질문과 할인율 옆에 참고로만 보여 주고, 어떤 계산에도 자동으로 넣지 않는다. 자료가 없으면 빈 문자열.
function macroRef(year){
 const s=PUB.ecos?.macro?.series;
 if(!s)return null;
 const ok=Number.isFinite,lr=s.latestRates?.series||{};
 const rate=k=>ok(lr[k]?.value)&&lr[k].date?{value:lr[k].value,date:String(lr[k].date)}:null;
 const cpi=(s.cpi?.yoyMonthly||[]).filter(r=>ok(r[1])).at(-1);
 const a=s.usdKrw?.avg30,ym=(s.usdKrw?.monthly||[]).filter(r=>String(r[0]).startsWith(String(year))&&ok(r[1]));
 return {
  gov10:rate('gov10'),corpAA:rate('corpAA'),
  cpi:cpi?{month:String(cpi[0]),value:cpi[1]}:null,
  usd:a&&ok(a.value)?{value:a.value,from:String(a.from||''),to:String(a.to||''),days:a.days}:null,
  // 해당 연도 월평균 환율들의 단순평균. 일별 평균과 조금 다를 수 있다.
  usdYear:year&&ym.length?{year:+year,from:+String(ym[0][0]).slice(4),to:+String(ym.at(-1)[0]).slice(4),value:ym.reduce((t,r)=>t+r[1],0)/ym.length}:null,
  gdp:(s.gdpGrowth?.annual||[]).filter(r=>ok(r[1])).slice(-3).map(r=>[String(r[0]),r[1]])
 };
}
// 바라는 수익률(r) 옆. 국고채보다 낮은 r을 막지는 않는다.
function rateNote(){
 const m=macroRef();
 if(!m?.gov10)return '';
 return `참고로 10년 만기 국고채 금리는 연 ${nf(m.gov10.value,2)}%${m.corpAA?`, 신용등급 AA− 회사채(3년)는 연 ${nf(m.corpAA.value,2)}%`:''}예요(한국은행, ${esc(m.gov10.date)}). 주식은 이보다 위험해서 바라는 수익률을 보통 더 높게 잡아요.`;
}
function rateRef(){
 const m=macroRef();
 if(!m?.gov10)return '';
 return `<p class="caption"><span class="src bok">한국은행</span> 무위험이자율 참고: 국고채 10년 ${nf(m.gov10.value,3)}%${m.corpAA?` · 회사채 3년 AA− ${nf(m.corpAA.value,3)}%`:''} (${esc(m.gov10.date)}). 주식의 r은 보통 이보다 높아요.</p>`;
}
// 발표값이 아니라 지수에서 계산한 전년 같은 달 대비 상승률이라 소수 첫째 자리까지만 보인다.
function cpiNote(){
 const m=macroRef();
 if(!m?.cpi)return '';
 return `최근 실제 물가는 ${prdText(m.cpi.month)}에 1년 전보다 ${nf(m.cpi.value,1)}% 올랐어요(한국은행 소비자물가지수로 계산).`;
}
function gdpNote(){
 const m=macroRef();
 if(!m?.gdp.length)return '';
 return `한국 경제성장률(물가를 뺀 실질)은 ${m.gdp[0][0]}~${m.gdp.at(-1)[0]}년 ${m.gdp.map(r=>(r[1]<0?'−':'')+nf(Math.abs(r[1]),1)+'%').join(', ')}였어요(한국은행).`;
}
// 해외 매출이 큰 회사의 매출 질문 옆. year는 기준 연도(예: 2026년 추정이면 2026).
// 답하기 전 질문에는 변화율(%)을 보이지 않는다(docs/11-simple-questions.md). 원 단위 두 값과 방향만 말한다.
function fxNote(year){
 const m=macroRef(year);
 if(!m?.usd)return '';
 const y=m.usdYear,gap=y?100*(m.usd.value/y.value-1):null;
 const cmp=!y?'이에요':Math.abs(gap)<0.05?`으로, ${y.year}년 ${y.from}~${y.to}월 월평균 ${nf(y.value,0)}원과 비슷해요`:
  `으로, ${y.year}년 ${y.from}~${y.to}월 월평균 ${nf(y.value,0)}원보다 ${gap<0?'낮아요':'높아요'}`;
 return `해외 매출이 많아 환율도 매출에 영향을 줘요. 원/달러 환율은 최근 한 달(${esc(m.usd.from)}~${esc(m.usd.to)}) 평균 ${nf(m.usd.value,0)}원${cmp}. 환율이 낮으면 같은 달러 매출도 원화로는 줄어요(한국은행).`;
}
// 일반 흐름 비용 질문 옆 업종 참고. 질문의 ‘100원당’ 표현에 맞춰 %가 아니라 100원당 원으로 보인다.
// 제조원가 구성(당기총제조비용 대비 %)은 제조업(C 계열)에서만 보인다.
function costNote(c){
 if(!c||c.demo||c.quick)return '';
 const {code}=industryOf(c),ind=PUB.ecos?.industries?.[code];
 if(!ind)return '';
 const y=Object.keys(ind.years).filter(k=>Number.isFinite(ind.years[k].opm)).sort().at(-1);
 if(!y)return '';
 const v=ind.years[y],won=x=>nf(x,1)+'원',parts=[`매출 100원당 비용 ${won(100-v.opm)}`];
 if(Number.isFinite(v.labor))parts.push(`그중 인건비 ${won(v.labor)}`);
 if(Number.isFinite(v.rnd))parts.push(`연구개발비 ${won(v.rnd)}`);
 const k=/^C/.test(code)?PUB.ecos.costs?.[code]?.[y]:null;
 const mix=k&&['material','labor','overhead'].every(x=>Number.isFinite(k[x]))?
  ` 만드는 데 100원이 들면 재료비 ${won(k.material)}, 노무비 ${won(k.labor)}, 경비 ${won(k.overhead)}${Number.isFinite(k.depreciation)?`(그중 감가상각비 ${won(k.depreciation)})`:''}이에요.`:'';
 return `<p class="q-basis">업종 참고 · ${esc(ind.name)} ${y}년(한국은행): ${parts.join(' · ')}.${mix} 사업 구성이 회사마다 달라 참고로만 봐요.</p>`;
}

function forecastReferences(c){
 if(c.demo||c.custom||c.quick)return '';
 const m=['PER','PBR'].map(k=>industryMultipleFor(c,k)),{code,by}=industryOf(c),record=PUB.ecos?.industries?.[code];
 const year=Object.keys(record?.years||{}).sort().at(-1),f=year?record.years[year]:null;
 const sector=krxSector(c), market=m.find(Boolean);
 const small=x=>Number.isFinite(x)?nf(x,Math.abs(x)<.1&&x!==0?2:1)+'%':'미제공';
 const link=(url,t)=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>`;
 const kosis=market?`<p><b>KOSIS 업종 지수</b> · ${esc(market.market)} ${esc(market.sector)} · ${m.map((r,i)=>r?(i?'PBR ':'PER ')+nf(r.multiple,4)+'배 ('+r.periodLabel+')':(i?'PBR':'PER')+' 미제공').join(' · ')} · ${link(market.url,'원표')}</p>`:
  `<p><b>KOSIS</b> · ${sector?'같은 업종에서 현재 쓸 수 있는 양수 배수를 찾지 못했어요.':'해당 상장시장과 업종이 맞는 지수를 확인하지 못했어요.'}</p>`;
 const ecos=f?`<p><b>한국은행 ECOS</b> · ${year}년 ${esc(record.name||industryName(code))} · 업종 매출 변화 ${small(f.sales)} · 영업이익률 ${small(f.opm)} · ${link('https://ecos.bok.or.kr/','원표')}</p>`:'<p><b>한국은행 ECOS</b> · 비교할 수 있는 같은 업종 자료를 확인하지 못했어요.</p>';
 return `<aside class="forecast-refs" aria-label="공공 통계 참고"><h2>업종과 비교할 때 보는 자료</h2>${kosis}${ecos}<p>회사 실적·원가율을 대신하는 값이 아니에요. 자동 적용하지 않은 비교 자료예요.</p></aside>`;
}
