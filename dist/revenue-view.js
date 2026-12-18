'use strict';
function peersCard(c,compact=false){
 const source=typeof PUB!=='undefined'?PUB.dart:null;
 const p=FinotePeerIndex.recommend(c,source,8);
 const link=(u,t)=>`<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>`;
 const cards=a=>`<div class="peer-grid">${a.map(x=>`<div class="peer-unit"><button type="button" data-action="openCompany" data-id="d${esc(x.code)}"><b>${esc(x.name)}</b> <small>${esc(x.code)}</small></button><p>${esc(x.reason)}</p>
  ${compact?'':`<span>${x.period}년 · ${x.fs==='CFS'?'연결':'별도'} 매출 ${krw(x.sales)} · ${link(FinoteLatest.link(x.receipt),'DART 원문')}</span>`}</div>`).join('')}</div>`;
  return `<section class="peer-shelf"><h2>비슷한 회사</h2>${p.length?
   `${cards(p.slice(0,3))}${p.length>3&&!compact?`<details class="q-proof"><summary>후보 더 보기</summary>${cards(p.slice(3))}</details>`:''}
   <p class="caption">공시의 사업이나 같은 시장·업종과 기간을 바탕으로 찾은 참고 후보예요. 이 기업의 평가 배수로 자동 반영하지 않아요. ${link(FinotePeerIndex.source,'업종 출처')}</p>`:
   '<p class="caption">같은 시장에서 비교할 수 있는 기간·업종의 후보를 확인하지 못했어요.</p>'}</section>`;
}
function salesOverview(c,compact=false){
 const R=FinoteRevenueComposition, data=R.match(c);
 const cite=(source,label)=>`<a href="${esc(source)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;
 const bars=(items,max)=>`<ul class="revenue-bars">${items.map(x=>`<li><span>${esc(x.name)}</span><meter min="0" max="${max}" value="${x.amount}" aria-label="${esc(x.name+' '+krw(x.amount))}"></meter><b>${Number.isFinite(x.ratio)?nf(x.ratio,1)+'% · ':''}${krw(x.amount)}</b></li>`).join('')}</ul>`;
 const visualPie=(items,total)=>{
  const filled=items.filter(x=>x.amount>0);let off=0;
  const pie=filled.map((x,i)=>{const n=100*x.amount/total, now=off;off+=n;return `<circle class="revenue-pie-c${i%6}" cx="60" cy="60" r="44" pathLength="100" stroke-dasharray="${n} ${100-n}" stroke-dashoffset="${-now}"/>`;}).join('');
  return `<figure class="revenue-pie" aria-label="매출 구성 원형 그래프">
   <div class="revenue-pie-chart"><svg viewBox="0 0 120 120" aria-hidden="true"><g transform="rotate(-90 60 60)" fill="none" stroke-width="24">${pie}</g></svg>
    <span>매출 합계<b>${krw(total)}</b></span></div>
   <ul class="revenue-pie-key">${filled.map((x,i)=>`<li><i class="revenue-pie-c${i%6}" aria-hidden="true"></i><span>${esc(x.name)}</span><b>${nf(x.ratio,1)}%</b></li>`).join('')}</ul>
  </figure>`;
 };
 const tag={"consolidated-products":"제품별 연결 매출","consolidated-services":"서비스별 연결 영업수익","reported-lines":"공시 사업별 매출","reported-products":"공시 제품·서비스별 매출","reported-geography":"공시 지역별 매출",external:"사업별 외부 고객 매출",gross:"부문별 매출과 내부거래 조정",single:"하나로 보고한 사업 부문"};
 const h=compact?R.title:data?'매출 구조':'전체 매출 흐름';
 if(data){
  const sum=data.totalEok;
  const gross=data.gross?`<details class="q-proof"><summary>부문별 공시 수치와 내부거래</summary><p>내부거래를 포함한 부문 매출이에요. 아래 부문들의 숫자를 그대로 연결 매출의 비중으로 쓰지 않아요.</p><ul class="revenue-amounts">${data.gross.rows.map(([k,v])=>`<li><span>${esc(k)}</span><b>${krw(v*data.unit/1e8)}</b></li>`).join('')}<li><span>내부거래 등 조정</span><b>−${krw(Math.abs(data.gross.adjustment*data.unit/1e8))}</b></li><li><span>연결 매출</span><b>${krw(sum)}</b></li></ul></details>`:'';
  const grossTotal=data.kind==='gross'?data.rows.reduce((z,x)=>z+x.amount,0):null;
  const v=(data.kind==='gross')?visualPie(data.rows.map(x=>({...x,ratio:100*x.amount/grossTotal})),grossTotal)+
   ' <p class="caption">원형은 부문 합계 기준 · 내부거래 등 조정 '+krw(data.adjustment*data.unit/1e8)+' · 연결 매출 '+krw(sum)+'</p>':visualPie(data.rows,sum);
  return `<section class="revenue-overview${compact?' compact':''}"><h2>${h}</h2><p class="caption">${tag[data.kind]} · ${esc(data.period)} (${esc(data.end)}) · ${esc(data.scope)} · 합계 ${krw(sum)}</p>
   ${v}<p class="caption">${cite(data.url,data.label||'공시 원문')}${data.residual?' · 원문에 별도 항목으로 나오지 않은 나머지는 차이로 구분했어요.':''}${data.kind==='gross'?' · 연결 매출의 구성 비율이 아닌 내부거래 조정 전 부문 비중이에요.':''}</p>${gross}</section>`;
 }
 const a=R.trend(c),src=FinoteCompanyEvidence.source(c);
 if(a.length){
  const source=src||(c.sources?.length?{url:c.sources.at(-1)[1],label:c.sources.at(-1)[0]}:null);
  return `<section class="revenue-overview${compact?' compact':''}"><h2>${h}</h2><p class="caption">사업별 매출 비중은 아직 확인되지 않아, ${c.dart?.fs==='OFS'?'별도':'연결'} 연간 전체 매출 ${a.length>1?'추이를':'실적을'} 보여줘요.</p>
   ${bars(a,Math.max(1,...a.map(x=>x.amount)))}${source?`<p class="caption">${cite(source.url,source.label+' 확인')}</p>`:''}</section>`;
 }
 return `<section class="revenue-overview${compact?' compact':''}"><h2>${h}</h2><p class="caption">확인할 수 있는 회사 매출 구성 자료가 아직 없어요. ${src?cite(src.url,src.label):''}</p></section>`;
}

function introExpenseBar(c,d,m){
 const r=FinoteQuestions.baseRow(c,d),h=m?.horizon,H=FinoteForecastHorizon;
 if(!h||H.financial(c)||!FinoteQuestions.hasCost(r))return '';
 if(r[2]<0){
  const m2=Math.max(r[1],Math.abs(r[2])),margin=100*r[2]/r[1];
  return `<section class="expense-preview"><h2>매출 100원 중</h2><p class="caption">영업손실은 음수이므로 누적 비중이 아니에요. 매출 100원당 영업손실 ${nf(-margin,1)}원.</p>
  <div class="signed-expense" aria-label="0을 기준으로 한 영업손실 막대"><i style="width:${48*Math.abs(r[2])/m2}%"></i><span>0</span></div></section>`;
 }
 const split=H.split(c,h);
 const items=split?[['매출원가',split.cost],['판매·관리비',split.sga],['영업이익',r[2]]]:
  [['전체 영업비용',r[1]-r[2]],['영업이익',r[2]]];
 if(!items.every(([,v])=>Number.isFinite(v)&&v>=0)||Math.abs(items.reduce((a, [,b])=>a+b,0)-r[1])>.05)return '';
 return `<section class="expense-preview"><h2>매출 100원 중</h2>
 <p class="caption">${h.kind==='ttm'?'최근 4분기':h.row[0]+'년 연간'} ${H.fsLabel(h.scope)} 실적 · ${esc(h.dateKnown?h.end:'결산일을 확인할 수 없는 저장본')}</p>
 <div class="expense-preview-bar" aria-hidden="true">${items.map(([k,v],i)=>`<i class="expense-c${i===items.length-1?2:i}" style="width:${v/r[1]*100}%"></i>`).join('')}</div>
 <div class="expense-preview-key">${items.map(([k,v],i)=>`<span><i class="expense-c${i===items.length-1?2:i}" aria-hidden="true"></i>${k} <b>${nf(v/r[1]*100,1)}원</b></span>`).join('')}</div>
 <p class="caption">${split?`<a href="${esc(split.url)}" target="_blank" rel="noopener noreferrer">연결 손익계산서</a>`:'매출원가와 판매·관리비를 구분해 확인하지 못해 전체 영업비용으로 표시했어요.'}</p></section>`;
}
