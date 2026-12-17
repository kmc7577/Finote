'use strict';
const FinoteValuationLab=(()=>{
 const M=FinoteValuationMath;
 const n=(key,label)=>[key,label,'num'];
 const l=(key,label)=>[key,label,'list'];
 const t=(key,label)=>[key,label,'parts'];
 const b=(key,label)=>[key,label,'bool'];
 const shares=n('shares','기말 유통 보통주 (주)');
 const multiple=n('multiple','적용 배수 (배)');
 const r=n('r','할인율 또는 요구수익률 (%)'),g=n('g','마지막 해 이후 연 성장률 (%)');
 const capital=[
  n('cash','기업가치에 포함되지 않은 현금·비영업자산 (억 원)'),
  n('debt','이자부 빚 (억 원)'),
  n('preferred','별도로 차감할 우선주 몫 (억 원)'),
  n('nci','별도로 차감할 비지배주주 몫 (억 원)'),shares
 ];
 const corpExample={cash:50,debt:200,preferred:20,nci:30,shares:10000000};
 const corporate='이미 본 가치에 들어 있는 현금·부채·다른 지분을 한 번 더 넣지 않아요. 해당 항목이 없으면 확인한 뒤 0으로 적어요.';
 const CFA="https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/";
 const categories={
  per:{title:'PER · 이익으로 비교',intro:'예상한 보통주 한 주의 이익에 같은 기준의 배수를 곱해요.',fields:[n('eps','예상 보통주 EPS (원)'),multiple],example:{eps:1000,multiple:12},src:CFA+'market-based-valuation-price-enterprise-value-multiples'},
  'per-normal':{title:'정상화 PER · 평소 이익으로 비교',intro:'비교 가능한 연간 보통주 이익 가운데 값을 주식 수로 나눠 사용해요. 업황을 대표하는 여러 해가 필요해요.',fields:[l('earnings','연도 순서 보통주 이익 (억 원)'),shares,multiple],example:{earnings:'60, 120, 100, 160, 105',shares:10000000,multiple:12},src:CFA+'market-based-valuation-price-enterprise-value-multiples'},
  peg:{title:'PEG · 성장 대비 배수',intro:'PER을 EPS 성장률(%)로 나눠 비교해요. 결과는 원화 주당가치가 아니에요.',fields:[multiple,n('growth','같은 기간 예상 EPS 성장률 (%)')],example:{multiple:12,growth:8},src:CFA+'market-based-valuation-price-enterprise-value-multiples'},
  'ev-ebitda':{title:'EV/EBITDA · 감가상각 전 이익으로 비교',intro:'감가상각 전 이익과 같은 기준의 회사 배수를 쓰고, 기업가치를 보통주 몫으로 바꿔요. '+corporate,fields:[n('base','예상 EBITDA (억 원)'),multiple,...capital],example:{base:190,multiple:8,...corpExample},src:CFA+'market-based-valuation-price-enterprise-value-multiples'},
  'ev-ebit':{title:'EV/EBIT · 영업이익으로 비교',intro:'감가상각비를 차감한 영업이익과 맞는 EV/EBIT 배수를 사용해요. '+corporate,fields:[n('base','예상 EBIT (억 원)'),multiple,...capital],example:{base:140,multiple:10,...corpExample},src:CFA+'market-based-valuation-price-enterprise-value-multiples'},
  'ev-sales':{title:'EV/Sales · 기업 매출로 비교',intro:'매출로 기업 전체의 가치를 구한 뒤 지분으로 바꿔요. 매출을 인식하는 기준과 마진 구조가 비슷한 회사끼리만 비교하세요. '+corporate,fields:[n('base','예상 매출 (억 원)'),multiple,...capital],example:{base:1000,multiple:1.5,...corpExample},src:CFA+'market-based-valuation-price-enterprise-value-multiples'},
  psr:{title:'PSR · 보통주 지분과 매출 비교',intro:'같은 범위의 매출에 보통주 지분가치 기준 배수를 곱해요. 기업가치(EV) 배수를 여기에 쓰지 않아요.',fields:[n('base','예상 매출 (억 원)'),multiple,shares],example:{base:1000,multiple:1.4,shares:10000000},src:CFA+'market-based-valuation-price-enterprise-value-multiples'},
  dcf:{title:'DCF · 사업이 남길 현금',intro:'사업에 필요한 재투자를 뺀 FCFF를 기업 할인율로 할인하고 지분가치로 바꿔요. '+corporate,fields:[l('flows','기간별 FCFF (억 원)'),n('r','기업 할인율 WACC (%)'),g,...capital],example:{flows:'80, 90, 100',r:10,g:2,...corpExample},src:CFA+'free-cash-flow-valuation'},
  fcfe:{title:'FCFE DCF · 보통주가 받을 수 있는 현금',intro:'이자와 순차입 효과까지 반영해 보통주에게 남는 현금만 할인해요. 순부채를 두 번 빼지 않아요.',fields:[l('flows','기간별 보통주 FCFE (억 원)'),r,g,shares],example:{flows:'70, 80, 90',r:10,g:2,shares:10000000},src:CFA+'free-cash-flow-valuation'},
  'reverse-dcf':{title:'역산 DCF · 입력한 가치에 필요한 성장률',intro:'입력한 주당가치에서 필요한 이후 성장률을 추정해요. 실시간 주가를 가져오지 않아도 계산할 수 있어요. '+corporate,fields:[n('sharePrice','검토하려는 주당가치 (원)'),l('flows','기간별 FCFF (억 원)'),n('r','기업 할인율 WACC (%)'),...capital],example:{sharePrice:10472.201352,timestamp:'',flows:'80, 90, 100',r:10,...corpExample},src:CFA+'free-cash-flow-valuation'},
  rim:{title:'RIM · 순자산과 앞으로 더 벌 이익',intro:'보통주 자본에 기대수익률보다 더 벌 것으로 예상한 이익을 현재 가치로 더해요. 이 계산기는 주식 수·OCI·자본거래가 같다는 명시적 경우만 다뤄요.',fields:[n('bps','기초 보통주 BPS (원)'),l('epsList','기간별 EPS (원)'),l('dpsList','같은 기간 주당배당 (원)'),r,g,b('clean','새 주식·자사주·그 밖의 자본 변동 없이 이익과 배당만으로 순자산이 움직인다고 가정')],example:{bps:10000,epsList:'1500, 1600, 1700',dpsList:'600, 650, 700',r:10,g:2,clean:true},src:CFA+'residual-income-valuation'},
  ddm:{title:'DDM · 받을 배당의 가치',intro:'보통주에 앞으로 받을 것으로 예상한 배당을 현재 가치로 바꿔 더해요. 특별배당이나 우선주의 배당을 반복 배당으로 섞지 않아요.',fields:[l('dividends','기간별 예상 보통주 배당 (원/주)'),n('termBase','일회성 배당을 뺀 뒤 평소 주당배당 (원)'),r,g],example:{dividends:'500, 550, 600',termBase:600,r:10,g:2},src:CFA+'discounted-dividend-valuation'},
  sotp:{title:'SOTP · 사업별 가치를 더하기',intro:'사업별 지분가치에 회사가 보유한 지분율을 한 번 반영하고, 본사에 남은 빚과 다른 권리를 빼요.',fields:[t('parts','사업명 | 해당 사업 전체 지분가치(억 원) | 보유 비율(%)'),n('parentDebt','아직 차감하지 않은 본사 빚 (억 원)'),n('parentClaims','본사에서 차감할 다른 지분 몫 (억 원)'),shares],example:{parts:'사업 1 | 1000 | 100\n사업 2 | 700 | 60',parentDebt:200,parentClaims:20,shares:10000000},src:'https://securities.miraeasset.com/newir/view/pc/en/investor/researchReportsView.jsp?messageId=2340102'},
  nav:{title:'NAV · 가진 자산의 순가치',intro:'자산마다 기준일과 평가 기준을 맞추고, 보유 몫의 합계에서 아직 빠지지 않은 빚과 다른 청구권을 빼요.',fields:[t('parts','자산명 | 전체 평가액(억 원) | 보유 비율(%)'),n('parentDebt','아직 차감하지 않은 빚 (억 원)'),n('parentClaims','차감할 다른 지분 몫 혹은 부채 (억 원)'),shares],example:{parts:'부동산 1 | 1400 | 100\n부동산 2 | 400 | 50',parentDebt:500,parentClaims:100,shares:10000000},src:'https://www.ifrs.org/issued-standards/list-of-standards/ias-40-investment-property/'},
  pffo:{title:'P/FFO · 리츠 운영 이익으로 비교',intro:'리츠의 주당 운영 이익(FFO)에 정의가 같은 비교 배수를 곱해요. 공시 당기순이익이나 자유현금흐름으로 대체하지 않아요.',fields:[n('ffo','예상 보통주 1주당 FFO (원)'),multiple],example:{ffo:900,multiple:12},src:'https://www.reit.com/sites/default/files/2018-FFO-white-paper-%2811-27-18%29.pdf'}
 };
 const el=(tag,text,className)=>{const v=document.createElement(tag);if(text!=null)v.textContent=String(text);if(className)v.className=className;return v;};
 const link=(text,href)=>{const v=el('a',text);v.href=href;v.target='_blank';v.rel='noopener noreferrer';return v;};
 const num=(n,d=2)=>Number(n).toLocaleString('ko-KR',{maximumFractionDigits:d});
 const order=Object.keys(categories);
 function render(host,kind,ctx={}){
  const method=categories[kind];if(!method)return;
  const J=FinoteValuationJourney;
  host.replaceChildren();
  const steps=el('div',null,'valuation-journey'),inputPane=el('section',null,'val-input-pane'),
   calcPane=el('section',null,'val-calc-pane'),reportPane=el('section',null,'val-report-pane');
  steps.append(inputPane,calcPane,reportPane);host.append(steps);
  const initial=ctx.initial??{values:ctx.seed??{},reasons:[]}, methodKeys=method.fields.map(([k])=>k);
  let meta=initial,auditable={...initial.values},reasons=initial.reasons,mode='같은 실적 전망을 출발점으로 사용',lastReport=null;
  const B=FinoteBookValue, benchmark=['per','per-normal','peg'].includes(kind)&&ctx.benchmark?.kind==='PER'?ctx.benchmark:null;
  const inputs=new Map(), touched=new Set();
  let referenceFfo=ctx.saved?.referenceFfo;
  let ffoEvidence=null,segmentFactors=null;
  function applyFactors(factors){
   const basis=meta.componentBasis;
   if(!basis||!Array.isArray(factors)||factors.length!==basis.length||
     !factors.every(n=>Number.isFinite(n)&&n>=0&&n<=1000))return false;
   const rows=FinoteReview.partsAt(basis,factors);
   segmentFactors=factors;
   inputs.get('parts').input.value=rows.map(r=>r.name+' | '+r.value+' | 100').join('\n');
   touched.add('parts');
   return true;
  }
  if(kind==='pffo'&&ctx.saved?.ffoBasis===true){
   const q={net:ctx.saved.ffoNet,dep:ctx.saved.ffoDep,gain:ctx.saved.ffoGain,adjust:ctx.saved.ffoAdj,shares:ctx.saved.ffoShares,sameBasis:true};
   const v=M.ffoComponents(q);
   if(!v.error&&Number.isFinite(referenceFfo)&&Math.abs(referenceFfo-v.value)<1e-7)ffoEvidence=q;
  }
  let practiceReturn=null;
  let usedFactor=benchmark&&auditable.multiple===benchmark.value?1:null;
  const guides=[...(ctx.questionKeys??[])].map(key=>({guide:key}));
  const pending=method.fields.filter(([k,,t])=>k==='multiple'||k==='ffo'||k==='debt'&&initial.debtMax!=null||t==='bool'||!(k in auditable)||['r','g','parts'].includes(k)).map(([key])=>({field:key}));
  const items=[...guides,...pending];
  if(!items.length)items.push({review:true});
  const number=()=>items.length+2;let position=0;
  function count(i,label){return el('p',i+'/'+number()+' · '+label,'q-step');}
  const questionText={
   eps:'한 주에 나눠질 앞으로의 이익을 얼마로 볼까요?',earnings:'평소에 한 해에 보통주 주주 몫으로 얼마를 벌 수 있을까요?',
   shares:'자기주식을 빼고 보통주가 몇 주 남는다고 볼까요?',multiple:benchmark?'같은 업종 기준보다 몇 배로 다르게 볼까요?':'기준 숫자 1원에 몇 배의 가치를 붙일까요?',
   growth:'한 주의 이익은 해마다 몇 %쯤 늘어날까요?',cash:'장사에 꼭 필요하지 않은 별도 현금·자산은 얼마인가요?',
   debt:'이자를 내는 빚은 얼마인가요?',preferred:'보통주 외에 우선주에 따로 돌려줘야 할 가치를 얼마로 볼까요?',
   nci:'자회사의 다른 주주에게 돌아갈 몫은 얼마인가요?',flows:kind==='fcfe'?'투자와 돈을 빌리거나 갚는 것까지 반영하면, 보통주에게 해마다 얼마가 남나요?':'장사를 이어가는 데 필요한 투자를 빼면, 회사에 해마다 현금이 얼마 남나요?',
   r:'미래에 돈을 받는 대신, 해마다 몇 % 수익을 기대하나요?',g:'적어 둔 기간이 지난 뒤에도, 해마다 몇 %씩 늘어난다고 볼까요?',
   sharePrice:'어떤 주당 가치를 기준 삼아 앞으로 필요한 성장을 살펴볼까요?',bps:'계산 출발일에 보통주 한 주의 순자산은 얼마였나요?',
   epsList:'앞으로 1년 단위로, 보통주 한 주에 이익이 얼마나 생길까요?',dpsList:'그 해마다 보통주 한 주에 얼마를 배당할까요?',
   dividends:'앞으로 보통주 한 주에 해마다 얼마를 배당할까요?',termBase:'특별배당을 빼면, 그 뒤에는 한 주에 얼마를 계속 받을까요?',clean:'이익과 배당 외에는 자본이 바뀌지 않는다고 놓을까요?',
   parts:kind==='sotp'?'각 사업의 전체 가치와 회사가 가진 비중은 어떻게 볼까요?':'각 자산의 평가액과 회사가 가진 비중을 어떻게 볼까요?',
   parentDebt:'합계에서 아직 빼지 않은 빚은 얼마인가요?',parentClaims:'빚 말고 다른 지분에 따로 떼어 줄 몫은 얼마인가요?',
   ffo:'리츠의 한 주가 부동산 운영으로 남길 FFO를 얼마로 볼까요?',
   base:kind==='ev-ebitda'?'장사로 남긴 이익에 장비가 닳는 비용을 되돌려 더하면 얼마일까요?':kind==='ev-ebit'?'매출에서 사업비용을 빼면 얼마가 남을까요?':'사업으로 받는 앞으로의 매출을 얼마로 볼까요?'
  };
  const useful={eps:'eps',per:'eps',peg:'growth','per-normal':'earnings','ev-ebitda':'base','ev-ebit':'base','ev-sales':'base',psr:'base',dcf:'flows',fcfe:'flows','reverse-dcf':'flows',rim:'bps',ddm:'dividends',pffo:'ffo'};
  const basisKey=useful[kind];
  for(const [key,label,type] of method.fields){
   const wrap=el('label',label,type==='bool'?'lab-ack':'field');
   const input=el(['list','parts'].includes(type)?'textarea':'input');
   if(type==='bool'){input.type='checkbox';wrap.prepend(input);}
   else {
    if(type==='num'){input.type='number';input.step='any';input.inputMode='decimal';}
    else {input.rows=type==='parts'?4:2;input.placeholder=type==='parts'?'이름 | 평가액 | 보유 비율':'1년 차, 2년 차, 3년 차';}
    wrap.append(input);
   }
   input.name=key;inputs.set(key,{input,type,wrap});input.addEventListener('change',saveDraft);
   input.addEventListener('input',()=>{touched.add(key);if(key==='parts')segmentFactors=null;if(key==='ffo'){delete meta.ffoOrigin;referenceFfo=null;}if(mode!=='가상 예시')mode='직접 정한 숫자 포함';if(key==='multiple'){usedFactor=null;drawBenchmark();}if(key==='ffo'){referenceFfo=null;ffoEvidence=null;delete meta.ffoOrigin;}drawBasis();});
  }
  function fill(x,onlyUntouched=false){
   for(const [k,{input,type}] of inputs){if(onlyUntouched&&touched.has(k))continue;
    if(type==='bool')input.checked=x[k]===true;else input.value=x[k]??'';}
  }
  function values(){
   const out={};
   for(const [k,{input,type}] of inputs)out[k]=type==='num'?M.readNum(input.value):type==='list'?M.readList(input.value):type==='parts'?M.readParts(input.value):input.checked;
   if(mode!=='가상 예시'&&meta.periods?.length&&['flows','epsList','dividends'].some(k=>Object.hasOwn(auditable,k)))out.periods=meta.periods;
   return out;
  }
  const basis=el('div',null,'val-mini-basis');basis.setAttribute('aria-live','polite');
  function drawBasis(){
   basis.replaceChildren();
   const key=basisKey??methodKeys[0],match=inputs.get(key),v=match?.input.value;
   if(!v||['parts','bool'].includes(match?.type))return;
   const unit=['flows','base','earnings'].includes(key)?'억 원':key==='growth'?'%':key==='multiple'?'배':'원';
   const note=mode==='가상 예시'?'회사 자료가 아닌 가상 시나리오':touched.has(key)?'직접 정한 숫자':reasons.find(r=>r.key===key)?.label||'적용 기준';
   basis.append(el('small','이 평가법이 쓰는 숫자'),el('strong',match.type==='num'?num(v,4)+' '+unit:v+' '+unit),el('small',note));
  }
  const benchmarkMount=el('div',null,'valuation-benchmark');
  function drawBenchmark(){
   benchmarkMount.replaceChildren();if(!benchmark)return;
   const info=el('p','KOSIS '+benchmark.label+' · 업종 기준 '+B.multiplierText(benchmark.value)+'배 · ','valuation-caption');
   info.append(link('출처',benchmark.url));benchmarkMount.append(info);
   const group=el('div',null,'pbr-options');group.setAttribute('role','group');group.setAttribute('aria-label','업종 PER 보정');
   for(const {factor:f,multiple:m} of B.band(benchmark.value)){
    const on=f===usedFactor,b=J.button(B.adjustLabel(f)+' · '+B.multiplierText(m)+'배'+(on?' ✓':''),'btn '+(on?'primary':'soft'));
    b.setAttribute('aria-pressed',String(on));b.dataset.factor=String(f);
    b.onclick=()=>{const remain=FinoteViewportPosition.capture(b);inputs.get('multiple').input.value=String(m);usedFactor=f;touched.add('multiple');if(mode!=='가상 예시')mode='업종 기준 보정 시나리오';saveDraft();drawBenchmark();remain(benchmarkMount.querySelector('[data-factor="'+f+'"]'));};
    group.append(b);
   }
   const v=M.readNum(inputs.get('multiple')?.input.value);if(Number.isFinite(v))benchmarkMount.append(el('p','적용 '+B.multiplierText(v)+'×','applied-multiple'));
   benchmarkMount.append(group,el('small','±20%는 선택할 수 있는 가정이에요. 회사별 PER의 단순 평균은 아니에요.','valuation-caption'));
  }
  function autoChanged(v){
   meta=v;auditable={...v.values};reasons=v.reasons;
   inputPane.querySelector('.auto-assumptions')?.replaceChildren(...(meta.notes??[]).map(line=>el('p',line,'valuation-caption')));
   if(mode!=='가상 예시')fill(auditable,true);
   const origin=inputPane.querySelector('.method-sources');
   if(origin)origin.replaceChildren(...reasons.map(r=>el('p',r.label,'valuation-caption')));
   drawBasis();drawBenchmark();
  }
  function saveDraft(){
   if(mode==='가상 예시')return;
   const draft={factor:usedFactor,source:benchmark?.label??null};
   for(const k of touched){
    const x=inputs.get(k);if(x)draft[k]=x.type==='bool'?x.input.checked:x.input.value;
   }
   if(kind==='pffo'&&referenceFfo>0){
    draft.referenceFfo=referenceFfo;delete draft.ffo;
    if(ffoEvidence)Object.assign(draft,{ffoBasis:true,ffoNet:ffoEvidence.net,ffoDep:ffoEvidence.dep,ffoGain:ffoEvidence.gain,ffoAdj:ffoEvidence.adjust,ffoShares:ffoEvidence.shares});
   }
   if(segmentFactors){
    // Reapply confirmed factors to the next forecast. Never freeze derived segment amounts.
    draft.segmentRates=JSON.stringify(meta.componentBasis.map((r,i)=>[r.name,segmentFactors[i]]));
    delete draft.parts;
   }
   ctx.persist?.(draft);
  }
  fill(auditable);
  if(ctx.saved){
   for(const [k,{input,type}] of inputs){
    const v=ctx.saved[k];
    if(v===undefined)continue;touched.add(k);
    if(type==='bool')input.checked=v===true;else input.value=String(v);
   }
   if(kind==='sotp'&&ctx.saved.segmentRates&&meta.componentBasis){
    let rates;
    try{rates=JSON.parse(ctx.saved.segmentRates);}catch{rates=null;}
    if(Array.isArray(rates)&&rates.every((pair,i)=>Array.isArray(pair)&&pair[0]===meta.componentBasis[i]?.name))
     applyFactors(rates.map(pair=>pair[1]));
   }
   if(ctx.saved.source===benchmark?.label&&benchmark&&[.8,1,1.2].includes(ctx.saved.factor)){
    usedFactor=ctx.saved.factor;inputs.get('multiple').input.value=benchmark.value*usedFactor;
   }else if(touched.has('multiple'))usedFactor=null;
   if(touched.size)mode='저장됐거나 직접 정한 숫자 포함';
  }
  drawBasis();drawBenchmark();
  const seeReport=J.button('다음','btn primary'), save=J.button('이 리포트 저장','btn primary'), backCalc=J.button('이전','btn soft');
  const imageHost=el('div'),reportNav=el('div',null,'valuation-exchange');
  reportNav.append(backCalc);if(ctx.saveVisual)reportNav.append(save);
  reportPane.append(ctx.autoStart?el('p','리서치 리포트','q-step'):count(number(),'리서치 리포트'),J.headline('h3','리서치 리포트'),imageHost,reportNav);
  backCalc.onclick=()=>J.view(steps,calcPane);
  save.onclick=()=>{if(lastReport&&ctx.saveVisual?.(lastReport)){save.textContent='저장했어요';save.disabled=true;}};
  seeReport.onclick=()=>{if(!lastReport)return;J.renderReportText(imageHost,lastReport);save.textContent='이 리포트 저장';save.disabled=false;if(mode==='가상 예시')save.remove();else if(ctx.saveVisual)reportNav.append(save);J.view(steps,reportPane);};
  function visit(i){
   position=i;
   const item=items[i], title=J.headline('h3',item.field?questionText[item.field]:'이 평가법의 출발 숫자');
   inputPane.replaceChildren(count(i+1,'가정 정하기'));
   const question=el('div',null,'val-step-question'),done=J.button('다음','btn primary'),prev=J.button('이전','btn soft');
   if(item.guide&&ctx.paintQuestion?.(question,item.guide,autoChanged))inputPane.append(question);
   else{
    inputPane.append(title);
    if(item.field==='multiple'){
     inputPane.append(J.intro());
     if(benchmark){drawBenchmark();inputPane.append(benchmarkMount);}
     else inputPane.append(el('p',reasons.find(r=>r.key==='multiple')?.label||'같은 정의의 비교 배수를 입력해 주세요.','valuation-caption'));
    }
    if(item.field==='debt'&&meta.debtMax!=null){
     inputPane.append(el('p',meta.debtMin>0?'공시에서 확인한 차입금은 '+num(meta.debtMin)+'억 원이에요. 그 밖의 미분류 부채는 절반을 넣은 비교 가정이에요.':'총차입금이 확인되지 않아 가능한 시나리오의 중간값을 적용했어요. 직접 확인한 차입금으로 바꿀 수 있어요.','valuation-caption'));
     const group=el('div',null,'forecast-question');
     for(const fraction of [0,.5,1]){
      const lo=meta.debtMin??0;const pick=J.button([lo>0?'공시 확인액만':'0 가정','중간값','상한'][fraction*2],'btn soft');
      pick.onclick=()=>{
       inputs.get('debt').input.value=String(lo+(meta.debtMax-lo)*fraction);touched.add('debt');saveDraft();
      };group.append(pick);
     }
     inputPane.append(group);
    }
    if(item.field==='parts'&&kind==='nav'&&auditable.parts?.startsWith('예상 장부자산 |')){
     const base=M.readParts(auditable.parts)[0],choices=el('div',null,'forecast-question');
     inputPane.append(el('p','총부채와 비지배지분을 유지하면 자산 가격 변화가 한 주당 얼마에 해당하는지 볼 수 있어요. ±10%는 비교용 가정이에요.','valuation-caption'));
     for(const factor of [.9,1,1.1]){
      const btn=J.button(factor===1?'장부가 유지':factor<1?'10% 하락':'10% 상승','btn soft');
      btn.onclick=()=>{
       const item=inputs.get('parts').input;
       item.value=factor===1?auditable.parts:'자산 재평가 '+(factor<1?'−10%':'+10%')+' | '+(base.value*factor).toFixed(6)+' | 100';
       if(factor===1)touched.delete('parts');else touched.add('parts');
       mode=factor===1?'장부가 유지':'자산 재평가 가정';saveDraft();
      };
      choices.append(btn);
     }
     inputPane.append(choices);
    }
    if(item.field==='parts'&&meta.componentBasis){
     const list=el('details',null,'q-proof'),options=[];
     list.open=true;list.append(el('summary','사업별로 비교 배수 정하기'),el('p','각 사업의 예상 매출에 수정한 배수를 곱해 지배주주 몫을 다시 계산해요.','valuation-caption'));
     for(const row of meta.componentBasis){
      const label=el('label',row.name+' · 예상 매출 '+num(row.sales,1)+'억 원 × 배수','field'),input=el('input');
      input.type='number';input.min=0;input.step='any';input.placeholder='비교 배수';input.value=segmentFactors?.[options.length]??'';label.append(input);list.append(label);options.push(input);
     }
     const set=J.button('사업별 배수 적용','btn soft'),status=el('p','','valuation-caption');
     set.onclick=()=>{
      if(options.some(i=>!(i.valueAsNumber>=0&&i.valueAsNumber<=1000))){status.textContent='각 배수를 0~1,000 사이로 넣어 주세요.';return;}
      applyFactors(options.map(i=>i.valueAsNumber));
      touched.add('parts');mode='사업별 배수 직접 변경';saveDraft();status.textContent=new Set(segmentFactors).size===1?'모든 사업에 같은 배수를 적용하면 전체 매출로 한 번 계산한 값과 같아요.':'아래 사업별 지분가치에 반영했어요.';
     };
     list.append(el('p','근거가 있는 사업별 배수를 적용하거나 아래에 사업별 평가액을 직접 입력하세요. 하나의 배수만 있다면 PSR로 비교하세요.','valuation-caption'),set,status);inputPane.append(list);
    }
    if(item.field==='ffo'&&ctx.ffoScale>0){
     const label=el('label','최근 12개월 주당 FFO (원)','field'),past=el('input'),apply=J.button('매출 전망에 맞춰 계산','btn soft');
     past.type='number';past.step='any';past.value=referenceFfo??'';label.append(past);
     const info=el('p','주식 수와 FFO 이익률 유지 가정으로 매출 배율 '+num(ctx.ffoScale,4)+'배를 적용해요.','valuation-caption');
     apply.onclick=()=>{
      if(!(past.valueAsNumber>0)){info.textContent='양의 연간 주당 FFO를 입력해 주세요.';return;}
      const val=past.valueAsNumber;referenceFfo=val;ffoEvidence=null;
      const input=inputs.get('ffo').input;input.value=String(val*ctx.ffoScale);
      touched.add('ffo');mode='직접 정한 숫자 포함';meta.ffoOrigin='연간 주당 FFO '+val+'원 × 매출 배율 '+num(ctx.ffoScale,4);
      saveDraft();drawBasis();
     };
     inputPane.append(label,info,apply);
     const reconstruct=el('details',null,'q-proof');
     reconstruct.append(el('summary','공시 숫자로 최근 12개월 FFO 계산'));
     reconstruct.append(el('p','모두 최근 같은 12개월, 보통주에 돌아가는 몫으로 맞춰요. 회사 전체 순이익이나 모든 감가상각비를 그대로 넣지 않아요. 모르면 빈칸으로 두세요.','valuation-caption'));
     const fs=new Map();
     for(const [key,heading] of [['net','보통주 순이익 (억 원)'],['dep','임대 부동산 감가상각·상각액 (억 원)'],
      ['gain','부동산 처분 손익 (억 원, 손실은 −)'],['adjust','확인한 기타 FFO 조정액 (억 원, 없으면 0)'],
      ['shares','같은 기간 평균 유통 보통주 (주)']]){
      const n=el('input'),l=el('label',heading,'field');n.type='number';n.step='any';n.inputMode='decimal';n.value=ffoEvidence?.[key]??'';n.name='ffo-'+key;l.append(n);reconstruct.append(l);fs.set(key,n);
     }
     const ack=el('input'),ackLabel=el('label','같은 12개월·보통주 기준으로 맞췄고, 다른 조정이 필요한지도 확인했어요.','lab-ack');
     ack.type='checkbox';ack.name='ffo-same-basis';ack.checked=!!ffoEvidence;ackLabel.prepend(ack);reconstruct.append(ackLabel);
     const compute=J.button('공시 숫자로 계산하고 적용','btn soft'),hint=el('p',null,'valuation-caption');hint.setAttribute('role','status');
     compute.onclick=()=>{
      const q={...Object.fromEntries([...fs].map(([k,input])=>[k,input.valueAsNumber])),sameBasis:ack.checked};
      const v=M.ffoComponents(q);
      if(v.error){hint.textContent=v.error;return;}
      ffoEvidence=q;referenceFfo=v.value;past.value=String(v.value);
      const value=inputs.get('ffo').input;
      value.value=String(v.value*ctx.ffoScale);touched.add('ffo');mode='직접 정한 숫자 포함';
      meta.ffoOrigin='같은 12개월의 직접 입력 공시값으로 계산한 '+v.value+'원 × 매출 배율 '+ctx.ffoScale;
      hint.textContent='최근 FFO '+num(v.value,2)+'원/주 → 매출 전망에 연동한 FFO '+num(value.value,2)+'원/주.';
      saveDraft();drawBasis();
     };
     reconstruct.append(compute,hint);inputPane.append(reconstruct);
    }
    if(item.field){
     const thing=inputs.get(item.field);
     if(item.field==='multiple'&&benchmark){
      const detail=el('details',null,'q-proof');detail.append(el('summary','직접 정하기'),thing.wrap);inputPane.append(detail);
     }else inputPane.append(thing.wrap);
     if(Object.hasOwn(auditable,item.field)&&item.field!=='clean'){
      const reset=J.button('이 항목 기본값 복원','link');
      reset.onclick=()=>{thing.input.value=auditable[item.field]??'';touched.delete(item.field);if(item.field==='multiple')usedFactor=benchmark?1:null;saveDraft();drawBasis();drawBenchmark();};
      inputPane.append(reset);
     }
     if(['flows','epsList','dpsList','dividends'].includes(item.field)){
     const periods=meta.periods?.length&&mode!=='가상 예시'?meta.periods:null;
     if(periods){
      const order=periods.map((m,i)=>(i+1)+'번째 '+m+'개월').join(' · ');
      inputPane.append(el('p','공시 기준일 다음부터 '+order+' 순서예요. 각 숫자는 그 기간 전체의 합계예요.'+(periods[0]<12?' 첫 기간에 1년치 숫자를 그대로 넣지 않아요.':''),'valuation-caption'));
     }
    }
    if(item.field==='termBase')inputPane.append(el('p','특별히 크게 준 배당을 다음 해마다 반복하는 것으로 계산하지 않아요. 적어 둔 마지막 배당이 평소 수준이면 빈칸으로 둘 수 있어요.','valuation-caption'));
     if(item.field==='r'||item.field==='g')inputPane.append(el('p',item.field==='r'?'이 숫자가 클수록 먼 미래에 받는 돈을 오늘 기준으로 더 작게 봐요.':'오랫동안 이어지는 성장률은 앞 단계에서 정한 요구수익률보다 작게 놓아요.','valuation-caption'));
     if(['shares','base','eps','bps','ffo','flows','dividends','parts'].includes(item.field))inputPane.append(el('p','이미 이 값이 계산돼 있으면 그대로 쓰고, 다르게 볼 근거가 있으면 바꿔 주세요.','valuation-caption'));
    }
   }
   drawBasis();if(!item.guide)inputPane.append(basis);
   if((i===0||item.review)&&!ctx.compact){
    const explanation=el('details',null,'q-proof');explanation.append(el('summary','방법과 출처'),el('p',method.intro,'valuation-caption'),link('평가법 원문',method.src));
    const origin=el('div',null,'method-sources');for(const r of reasons)origin.append(el('p',r.label,'valuation-caption'));explanation.append(origin);
    if(mode!=='가상 예시')for(const x of ctx.reportContext?.().refs??[]){if(!x?.url)continue;const li=el('p',null,'valuation-caption');li.append(link(x.text,x.url));explanation.append(li);}
    if(mode!=='가상 예시'){
     const notes=el('div',null,'auto-assumptions');
     const drawNotes=()=>notes.replaceChildren(...(meta.notes??[]).map(line=>el('p',line,'valuation-caption')));
     drawNotes();inputPane.append(notes);
    }
    inputPane.append(explanation);
   }
   if(i===0||item.review){
    if(Object.keys(auditable).some(k=>k!=='multiple')){
     const adjust=el('details',null,'q-proof');adjust.append(el('summary','자동으로 채운 값 수정'));
     for(const k of Object.keys(auditable)){if(!pending.some(x=>x.field===k)&&inputs.has(k))adjust.append(inputs.get(k).wrap);}
     if(adjust.children.length>1){
      if(meta.periods?.[0]<12&&['flows','epsList','dividends'].some(k=>Object.hasOwn(auditable,k)))
       adjust.append(el('p','직접 바꿀 때 첫 '+meta.periods[0]+'개월 합계부터 넣어요. 이후 칸은 각 12개월 합계예요.','valuation-caption'));
      const overridden=[...touched].filter(k=>k!=='multiple'&&Object.hasOwn(auditable,k));
      if(overridden.length){const reset=J.button('같은 실적 전망 숫자로 되돌리기','btn soft');reset.onclick=()=>{
       for(const k of overridden){touched.delete(k);const z=inputs.get(k);if(z.type==='bool')z.input.checked=auditable[k]===true;else z.input.value=auditable[k]??'';}
       mode=touched.size?'직접 정한 숫자 포함':'같은 실적 전망을 출발점으로 사용';saveDraft();drawBasis();reset.remove();
      };adjust.append(reset);}
      inputPane.append(adjust);
     }
    }
   }
   if(i===0&&ctx.optionalNet){
    const choice=el('details',null,'q-proof'),box=el('div');
    choice.append(el('summary','선택: 최종 순이익 가정 바꾸기'),box);
    if(ctx.paintQuestion?.(box,'net',autoChanged))inputPane.append(choice);
   }
   const buttons=el('div',null,'valuation-exchange');buttons.append(prev,done);inputPane.append(buttons);
   prev.onclick=()=>{if(i>0)visit(i-1);else ctx.goBack?.();};done.onclick=()=>{saveDraft();if(i+1<items.length)visit(i+1);else show();};
   if(item.field){
    const control=inputs.get(item.field)?.input;if(control?.tagName==='INPUT')control.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();done.click();}};
   }
   if(item.field&&!Object.hasOwn(auditable,item.field)&&item.field!=='clean'){
    const example=J.button('가상 예시로 연습','link');example.onclick=()=>{
     const prior=mode,factor=usedFactor,marks=[...touched];
     const entries=[...inputs.values()].map(({input})=>[input,input.value,input.checked]);
     practiceReturn=()=>{mode=prior;usedFactor=factor;touched.clear();for(const k of marks)touched.add(k);
      for(const [field,value,checked] of entries){field.value=value;field.checked=checked;}
      practiceReturn=null;
     };
     mode='가상 예시';usedFactor=null;fill(method.example);drawBenchmark();show();
    };inputPane.append(example);
   }
   J.view(steps,inputPane);
  }
  function substitute(x,result){
   if(result.error)return [];
   const v=result.value, by=k=>result.steps.find(y=>y[0]===k)?.[1], f=n=>num(n,4), exact=n=>Number.isFinite(n)?num(n,4):'—';
   if(['per','per-normal','pffo'].includes(kind))return [exact(by('주당 기준'))+'원/주 × '+exact(x.multiple)+'배 = 약 '+num(v,0)+'원/주.'];
   if(kind==='peg')return [f(x.multiple)+'배 ÷ '+f(x.growth)+'(성장률 %) = '+f(v)+'. 가격을 계산한 것이 아니에요.'];
   if(kind.startsWith('ev-')||kind==='psr'){
    const name=kind==='psr'?'보통주 지분가치':'영업기업 가치';
    const e=kind==='psr'?by(name):by('보통주 지분가치');
    const adjust=kind==='psr'?[]:[f(by(name))+'억 + 현금 '+f(x.cash)+'억 − 빚 '+f(x.debt)+'억 − 우선주 '+f(x.preferred)+'억 − 비지배주주 '+f(x.nci)+'억 = 보통주 '+f(e)+'억 원.'];
    return [f(x.base)+'억 원 × '+f(x.multiple)+'배 = '+name+' '+f(by(name))+'억 원.',...adjust,
     f(e)+'억 원 × 1억 ÷ 유통보통주 '+num(x.shares,0)+'주 = 약 '+num(v,0)+'원/주.'];
   }
   if(['dcf','fcfe','ddm'].includes(kind)){
    const xs=kind==='ddm'?x.dividends:x.flows, r=x.r/100, g=x.g/100, unit=kind==='ddm'?'원/주':'억 원';
    const times=M.timeline(xs.length,x.periods);
    const years=xs.map((z,i)=>f(times[i])+'년 뒤 '+f(z)+' '+unit+' ÷ (1 + '+f(x.r)+'%)^'+f(times[i])+' = '+f(z/(1+r)**times[i])+' '+unit);
    const last=kind==='ddm'?(x.termBase??xs.at(-1)):xs.at(-1),tail=last*(1+g)/(r-g)/(1+r)**times.at(-1);
    years.push('이후 기간: '+f(last)+' × (1 + '+f(x.g)+'%) ÷ ('+f(x.r)+'% − '+f(x.g)+'%) ÷ (1 + '+f(x.r)+'%)^'+f(times.at(-1))+' = 현재가치 '+f(tail)+' '+unit+'.');
    if(kind==='dcf')years.push(f(by('영업기업 가치'))+'억 + 현금 '+f(x.cash)+'억 − 빚 '+f(x.debt)+'억 − 우선주 '+f(x.preferred)+'억 − 비지배주주 '+f(x.nci)+'억 = 보통주 '+f(by('보통주 몫'))+'억 원.');
    if(kind!=='ddm')years.push('보통주 '+f(by(kind==='dcf'?'보통주 몫':'보통주 지분가치'))+'억 원 × 1억 ÷ '+num(x.shares,0)+'주 = 약 '+num(v,0)+'원/주.');
    return years;
   }
   if(kind==='rim'){
    const t=result.trail;
    const rows=t.rows.flatMap((a,i)=>[
     (i+1)+'기 ('+a.months+'개월) 이익 '+f(a.eps)+'원 − 기초 순자산 '+f(a.opening)+'원 × '+f(a.rate*100)+'% = 초과이익 '+f(a.residual)+'원.',
     '그 기간 초과이익 '+f(a.residual)+'원 ÷ (1 + '+f(x.r)+'%)^'+f(a.time)+' = 현재가치 '+f(a.pv)+'원. 기말 순자산 '+f(a.closing)+'원 = 기초 순자산 + 이익 − 배당 '+f(a.dps)+'원.'
    ]);
    rows.push('전망 이후 초과이익: 마지막 '+f(t.last)+'원 × (1 + '+f(x.g)+'%) ÷ ('+f(x.r)+'% − '+f(x.g)+'%) = '+f(t.tailAt)+'원. 이를 '+f(t.horizon)+'년 할인한 현재가치는 '+f(t.tail)+'원.',
     '기초 '+f(x.bps)+'원 + 전망 기간 초과이익 현재가치 '+f(t.present)+'원 + 이후 초과이익 현재가치 '+f(t.tail)+'원 = 약 '+num(v,0)+'원/주.');
    return rows;
   }
   if(['sotp','nav'].includes(kind)){
    return [...x.parts.map(p=>p.name+': '+f(p.value)+'억 원 × '+f(p.share)+'% = '+f(p.value*p.share/100)+'억 원.'),
     f(by('귀속 합계'))+'억 − 빚 '+f(x.parentDebt)+'억 − 기타 청구권 '+f(x.parentClaims)+'억 = '+f(by('보통주 몫'))+'억 원.',
     f(by('보통주 몫'))+'억 원 × 1억 ÷ '+num(x.shares,0)+'주 = 약 '+num(v,0)+'원/주.'];
   }
   if(kind==='reverse-dcf'){
    const t=result.trail;
    return [
     '입력 '+f(x.sharePrice)+'원/주 × 유통보통주 '+num(x.shares,0)+'주 ÷ 1억 = 보통주 '+f(t.equity)+'억 원.',
     '보통주 '+f(t.equity)+'억 − 비영업 현금 '+f(x.cash)+'억 + 빚 '+f(x.debt)+'억 + 우선주 '+f(x.preferred)+'억 + 비지배주주 '+f(x.nci)+'억 = 기업가치 '+f(t.enterprise)+'억 원.',
     '명시적 기간 현금의 현재가치 '+f(t.pv)+'억 원을 기업가치에서 빼면 이후 기간의 현재가치 '+f(t.remaining)+'억 원.',
     ...t.flows.map(a=>f(a.time)+'년 뒤 '+f(a.flow)+'억 원 ÷ (1 + '+f(x.r)+'%)^'+f(a.time)+' = '+f(a.pv)+'억 원.'),
     '이후 기간 현재가치 '+f(t.remaining)+'억 원 × (1 + '+f(x.r)+'%)^'+f(t.horizon)+' = 전망 마지막 날 기준 '+f(t.tail)+'억 원.',
     '(마지막 날 기준 가치 '+f(t.tail)+'억 × '+f(x.r)+'% − 마지막 기간 현금 '+f(t.lastFlow)+'억) ÷ (마지막 날 가치 + 마지막 기간 현금) = 필요한 연 성장률 '+f(v)+'%. 가격을 계산한 게 아니에요.'
    ];
   }
   return [];
  }
  function show(){
   const applied=values(),result=M.calculate(kind,applied),currency=result.unit==='원'?'원':result.unit==='%'?'%':'';
   if(result.error&&kind==='sotp'&&meta.componentBasis&&!applied.parts)result.error='사업별로 확인한 배수를 적용하거나 각 사업의 지분가치를 입력해 주세요.';
   const quote=result.error?'추정 보류':(result.unit==='원'?'주당 참고값 ':'참고 계산 ')+num(result.value,result.unit==='원'?0:4)+currency;
   const winning=el('div',null,'val-result-box');winning.append(el('b',quote,'val-result-number'),
    el('p',result.error||'실제 주가나 목표가가 아니에요.','valuation-caption'));
   const rowText=method.fields.map(([k,label])=>{const x=inputs.get(k).input,t=x.type==='checkbox'?(x.checked?'가정함':'가정하지 않음'):x.value.trim();
    const origin=mode==='가상 예시'?'가상 연습':k==='multiple'&&benchmark&&usedFactor!==null?'KOSIS 업종지수 기준에 선택한 보정 적용':
     k==='ffo'&&meta.ffoOrigin?meta.ffoOrigin:touched.has(k)?'직접 정한 값':reasons.find(r=>r.key===k)?.label;
    const display=x.type==='number'&&Number.isFinite(applied[k])?num(applied[k],k==='eps'?2:k==='multiple'?6:4):t;
    return label+': '+(display||'자료 없음')+(t&&origin?' · '+origin:'');});
   if(kind==='pffo'&&ffoEvidence&&referenceFfo>0&&mode!=='가상 예시'){
    const x=ffoEvidence;
    rowText.push('최근 12개월 직접 입력 · 보통주 순이익 '+x.net+'억 + 임대 부동산 감가상각 '+x.dep+'억 − 처분손익 ('+x.gain+'억) + 기타 조정 ('+x.adjust+'억), 평균 보통주 '+num(x.shares,0)+'주 → 기준 FFO '+num(referenceFfo,4)+'원/주');
   }
   if(mode!=='가상 예시'){
    const warnings=(meta.notes||[]).filter(note=>reviewNote(kind,note)&&!(touched.has('debt')&&note.startsWith('이자부채 미확인'))&&!(touched.has('parts')&&note.startsWith('장부가 기준')));
    if(meta.debtMax!=null&&!result.error){
     const edges=[meta.debtMax,meta.debtMin??0].map(debt=>M.calculate(kind,{...applied,debt})).map(r=>r.error?'산출 불가':num(r.value,r.unit==='원'?0:3)+r.unit);
     warnings.push('차입금을 가정 범위 상단과 '+(meta.debtMin>0?'공시 확인 하한':'0')+'으로 각각 바꾸면 '+edges.join(' / ')+'이에요. 다른 조건은 동일해요.');
    }
    if(kind==='sotp'&&meta.componentBasis&&applied.parts){
     if(segmentFactors&&new Set(segmentFactors).size===1)
      warnings.unshift('모든 사업에 같은 배수를 적용했어요. 같은 배수의 전체 매출 평가와 동일하므로 독립적인 비교값으로 사용하지 마세요.');
     for(const row of meta.componentBasis){
      const val=applied.parts.find(v=>v.name===row.name);
      if(val&&row.sales>0&&val.share===100)rowText.push(row.name+' 예상 매출 '+num(row.sales,2)+'억 원 · 적용 지분가치 기준 매출 배수 '+num(val.value/row.sales,4)+'배');
     }
    }
    if(touched.size)warnings.unshift('직접 바꾼 항목은 기본 가정보다 우선해요. 입력한 숫자와 자료에서 적용값을 확인하세요.');
    result.warnings=[...warnings,...(result.warnings??[])];
   }
   const live=mode==='가상 예시'?{date:'가상 연습 · 특정 기업 공시와 무관',rows:[],refs:[]}:ctx.reportContext?.()??{date:ctx.date,rows:ctx.context??[],refs:ctx.refs??[]};
   const changes=mode==='가상 예시'||result.error?[]:ctx.impact?.(applied,result,touched,segmentFactors)??[];
   for(const line of changes)winning.append(el('p',line,'answer-impact'));
   const used=benchmark&&usedFactor!==null;
   const benchmarkTrace=used?'KOSIS 업종 기준 '+B.multiplierText(benchmark.value)+'배 × '+B.multiplierText(usedFactor)+' = 적용 '+B.multiplierText(applied.multiple)+'배 · '+benchmark.label:null;
   const benchmarkSource=used?{text:'KOSIS 산업별 투자지표 PER · '+benchmark.label,url:benchmark.url}:null;
   const mid=[...(mode==='가상 예시'||touched.has('flows')?[]:reasons.filter(v=>v.key==='path').map(v=>v.label)),...(benchmarkTrace?[benchmarkTrace]:[]),...(result.error?[]:[...substitute(applied,result),...result.steps.map(([label,v,u])=>label+' '+num(v,4)+' '+u)])];
   const inputSummary=el('ul',null,'lab-evidence');for(const line of rowText)inputSummary.append(el('li',line));
   const simplePer=kind==='per'&&!result.error&&Number.isFinite(applied.eps)&&Number.isFinite(applied.multiple);
   const displayMid=simplePer?[
    '예상 이익 '+num(applied.eps,2)+'원/주 × '+num(applied.multiple,6)+'배 ≈ '+num(result.value,0)+'원/주.',
    (used?'배수 출처: KOSIS '+benchmark.label:'직접 정한 배수를 적용했어요.')+' 화면 숫자는 읽기 쉽게 반올림했어요.'
   ]:mid;
   const calcTitle=ctx.autoStart?el('p','계산 과정','q-step'):count(number()-1,'계산 과정');
   const screenFormula=simplePer?'앞에서 구한 한 주의 예상 이익에 업종 기준 배수 또는 내가 정한 배수를 곱해요.':J.formulas[kind];
   const middle=el('ul',null,'lab-evidence');for(const line of displayMid)middle.append(el('li',line));
   const detail=el('details',null,'q-proof');detail.append(el('summary','입력한 숫자와 자료'),inputSummary);
   detail.open=false;
   for(const x of [...(live.refs||[]),...(benchmarkSource?[benchmarkSource]:[])]){const p=el('p',x.text+(x.url?' · ':''),'valuation-caption');if(x.url)p.append(link('출처',x.url));detail.append(p);}
   if(displayMid.length>5){const more=el('details',null,'q-proof');more.append(el('summary','세부 계산 모두 보기'),middle);const show=el('ol',null,'lab-evidence');for(const line of displayMid.slice(0,3))show.append(el('li',line));
    calcPane.replaceChildren(calcTitle,J.headline('h3','계산 과정'),el('p',screenFormula,'q-help'),show,winning,more,detail);
   }else calcPane.replaceChildren(calcTitle,J.headline('h3','계산 과정'),el('p',screenFormula,'q-help'),middle,winning,detail);
   for(const line of ctx.compact?[]:result.warnings||[])calcPane.append(el('p',line,'valuation-caption'));
   const outActions=el('div',null,'valuation-exchange'),back=J.button('이전','btn soft');back.onclick=()=>{if(ctx.autoStart&&!editing&&!practiceReturn)return ctx.goBack?.();practiceReturn?.();visit(position);};
   outActions.append(back,seeReport);
   if(ctx.autoStart&&mode!=='가상 예시'){
    const edit=J.button('선택: 가정 직접 바꾸기','link');edit.onclick=()=>{editing=true;visit(0);};outActions.append(edit);
   }calcPane.append(outActions);
   lastReport=J.makeReport({company:ctx.name||'기업',date:live.date||'기간 별도 확인',method:method.title,kind,estimate:quote,
    context:[...changes,mode,...(live.rows??[])],pdfSummary:live.pdfSummary,pdfCharts:live.pdfCharts,pdfMultiple:Number.isFinite(applied.multiple)?{value:num(applied.multiple,6)+'배',basis:used?benchmark.label:!touched.has('multiple')&&mode!=='가상 예시'&&auditable.multiple?'비교 가정':'직접 정한 배수 가정'}:null,inputs:rowText,steps:displayMid,refs:[...(live.refs||[]),...(benchmarkSource?[benchmarkSource]:[]),{text:'평가 방법 원문',url:method.src}],
    warning:[...(result.warnings||[]),...(result.error?[result.error]:[]),'표시한 값은 실제 주가·투자 권유가 아니에요.']});
   J.view(steps,calcPane);
  }
  let editing=false;
  if(ctx.autoStart&&!M.calculate(kind,values()).error)show();else{editing=!!ctx.autoStart;visit(0);}
 }
 return {categories,order,render};
})();
if(typeof module!=='undefined')module.exports=FinoteValuationLab;
