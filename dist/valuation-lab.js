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
  dcf:{title:'DCF · 사업이 남길 현금',intro:'사업에 필요한 재투자를 뺀 FCFF를 기업 할인율로 할인하고 지분가치로 바꿔요. '+corporate,fields:[l('flows','1년 뒤부터의 FCFF (억 원)'),n('r','기업 할인율 WACC (%)'),g,...capital],example:{flows:'80, 90, 100',r:10,g:2,...corpExample},src:CFA+'free-cash-flow-valuation'},
  fcfe:{title:'FCFE DCF · 보통주가 받을 수 있는 현금',intro:'이자와 순차입 효과까지 반영해 보통주에게 남는 현금만 할인해요. 순부채를 두 번 빼지 않아요.',fields:[l('flows','1년 뒤부터의 보통주 FCFE (억 원)'),r,g,shares],example:{flows:'70, 80, 90',r:10,g:2,shares:10000000},src:CFA+'free-cash-flow-valuation'},
  'reverse-dcf':{title:'역산 DCF · 입력한 가치에 필요한 성장률',intro:'입력한 주당가치에서 필요한 이후 성장률을 추정해요. 실시간 주가를 가져오지 않아도 계산할 수 있어요. '+corporate,fields:[n('sharePrice','검토하려는 주당가치 (원)'),l('flows','1년 뒤부터의 FCFF (억 원)'),n('r','기업 할인율 WACC (%)'),...capital],example:{sharePrice:10472.201352,timestamp:'',flows:'80, 90, 100',r:10,...corpExample},src:CFA+'free-cash-flow-valuation'},
  rim:{title:'RIM · 순자산과 앞으로 더 벌 이익',intro:'보통주 자본에 기대수익률보다 더 벌 것으로 예상한 이익을 현재 가치로 더해요. 이 계산기는 주식 수·OCI·자본거래가 같다는 명시적 경우만 다뤄요.',fields:[n('bps','기초 보통주 BPS (원)'),l('epsList','1년 뒤부터의 보통주 EPS (원)'),l('dpsList','같은 연도의 보통주 주당배당 (원)'),r,g,b('clean','새 주식·자사주·그 밖의 자본 변동 없이 이익과 배당만으로 순자산이 움직인다고 가정')],example:{bps:10000,epsList:'1500, 1600, 1700',dpsList:'600, 650, 700',r:10,g:2,clean:true},src:CFA+'residual-income-valuation'},
  ddm:{title:'DDM · 받을 배당의 가치',intro:'보통주에 앞으로 받을 것으로 예상한 배당을 현재 가치로 바꿔 더해요. 특별배당이나 우선주의 배당을 반복 배당으로 섞지 않아요.',fields:[l('dividends','1년 뒤부터의 예상 보통주 배당 (원/주)'),r,g],example:{dividends:'500, 550, 600',r:10,g:2},src:CFA+'discounted-dividend-valuation'},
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
  inputPane.append(J.headline('h3','1. 사용할 숫자 정하기'),el('p',method.intro,'valuation-caption'));
  if(method.fields.some(x=>x[0]==='multiple'))inputPane.append(J.intro());
  const contextRows=Array.isArray(ctx.context)?ctx.context:[];
  const evidence=el('ul',null,'lab-evidence');
  for(const x of ctx.refs||[]){const row=el('li',x.text+(x.url?' · ':''));if(x.url)row.append(link('원문',x.url));evidence.append(row);}
  if(evidence.children.length)inputPane.append(evidence);
  const form=el('form',null,'valuation-lab-form'),small=el('p','자료가 없는 입력은 비워 둘 수 있어요. 확인된 항목이 없는 경우에만 0을 넣어요.','valuation-caption'),fields=el('div',null,'lab-fields');
  const inputStatus=el('p',null,'valuation-caption');inputStatus.setAttribute('role','status');
  const actions=el('div',null,'valuation-exchange'),calc=el('button','계산 과정 보기','btn primary'),example=J.button('가상 예시로 채우기','btn soft');
  calc.type='submit';actions.append(calc,example);
  const inputs=new Map();
  for(const [key,label,type] of method.fields){
   const wrap=el('label',label,type==='bool'?'lab-ack':'field');
   const input=el(['list','parts'].includes(type)?'textarea':'input');
   if(type==='bool'){input.type='checkbox';wrap.prepend(input);}
   else{
    if(type==='num'){input.type='number';input.step='any';input.inputMode='decimal';}
    else{input.rows=type==='parts'?3:2;input.placeholder=type==='parts'?'항목 | 금액 | 보유 비율':'예: 80, 90, 100';}
    wrap.append(input);
   }
   input.name=key;fields.append(wrap);inputs.set(key,{input,type});
  }
  let mode=Object.entries(ctx.seed||{}).length?'출처를 표시한 초기 가정':'수치가 부족해 직접 입력이 필요한 상태',lastReport=null;
  const auditable={...(ctx.seed||{})};
  const B=typeof FinoteBookValue==='undefined'?null:FinoteBookValue;
  const benchmark=B&&['per','per-normal'].includes(kind)&&ctx.benchmark?.kind==='PER'?ctx.benchmark:null;
  let usedFactor=benchmark&&auditable.multiple===benchmark.value?1:null;
  const benchmarkMount=el('div',null,'valuation-caption'), choices=[];
  function refreshBenchmark(){
   if(!benchmark)return;
   for(const [f,b,label] of choices){
    const on=f===usedFactor;b.textContent=label+(on?'  ✓ 선택됨':'');b.setAttribute('aria-pressed',String(on));
    b.classList.toggle('primary',on);b.classList.toggle('soft',!on);
   }
  }
  if(benchmark){
   const info=el('p','업종 기준 PER '+B.multiplierText(benchmark.value)+'배 · '+benchmark.label+' · ');
   info.append(link('KOSIS 원문',benchmark.url),document.createTextNode('. 회사별 PER의 단순 평균은 아니에요.'));
   const group=el('div',null,'pbr-options');
   group.setAttribute('role','group');group.setAttribute('aria-label','업종 PER 보정');
   for(const {factor:f,multiple:m} of B.band(benchmark.value)){
    const label=B.adjustLabel(f)+' · '+B.multiplierText(m)+'배',b=J.button(label,'btn soft');
    choices.push([f,b,label]);b.onclick=()=>{
     inputs.get('multiple').input.value=String(m);usedFactor=f;refreshBenchmark();
     if(mode!=='가상 예시')mode='업종 지수 기준 또는 보정 적용';
     inputStatus.textContent='적용 PER '+B.multiplierText(m)+'배 · '+benchmark.label;
    };
    group.append(b);
   }
   benchmarkMount.append(info,group);refreshBenchmark();
  }else if(method.fields.some(x=>x[0]==='multiple')&&kind!=='peg'){
   benchmarkMount.append(el('p','이 방식에 맞는 업종 배수를 확인하지 못했어요. 직접 입력하거나 예시로 계산할 수 있어요.'));
  }
  function fill(x){for(const [k,{input,type}] of inputs){if(type==='bool')input.checked=x[k]===true;else input.value=x[k]??'';}}
  function values(){
   const a={};for(const [k,{input,type}] of inputs)a[k]=type==='num'?M.readNum(input.value):type==='list'?M.readList(input.value):type==='parts'?M.readParts(input.value):input.checked;
   return a;
  }
  const back=J.button('숫자 다시 정하기');
  const seeReport=J.button('리포트 이미지 보기','btn primary');
  const save=J.button('이 리포트 저장','btn primary');
  const backCalc=J.button('계산 과정으로');
  const imageHost=el('div');
  reportPane.append(J.headline('h3','3. 리서치 리포트'),imageHost,backCalc);
  if(ctx.saveVisual)reportPane.append(save);
  back.onclick=()=>J.view(steps,inputPane);backCalc.onclick=()=>J.view(steps,calcPane);
  save.onclick=()=>{if(lastReport&&ctx.saveVisual?.(lastReport)){save.textContent='저장했어요';save.disabled=true;}};
  seeReport.onclick=()=>{if(!lastReport)return;FinoteResearchVisual.render(imageHost,lastReport);save.textContent='이 리포트 저장';save.disabled=false;save.hidden=mode==='가상 예시';J.view(steps,reportPane);};
  function substitute(x,result){
   if(result.error)return [];
   const v=result.value, by=k=>result.steps.find(y=>y[0]===k)?.[1], f=n=>num(n,4);
   if(['per','per-normal','pffo'].includes(kind))return [f(by('주당 기준'))+'원/주 × '+f(x.multiple)+'배 = 약 '+num(v,0)+'원/주.'];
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
    const years=xs.map((z,i)=>(i+1)+'년 뒤 '+f(z)+' '+unit+' ÷ (1 + '+f(x.r)+'%)^'+(i+1)+' = '+f(z/(1+r)**(i+1))+' '+unit);
    const tail=xs.at(-1)*(1+g)/(r-g)/(1+r)**xs.length;
    years.push('이후 기간: '+f(xs.at(-1))+' × (1 + '+f(x.g)+'%) ÷ ('+f(x.r)+'% − '+f(x.g)+'%) ÷ (1 + '+f(x.r)+'%)^'+xs.length+' = 현재가치 '+f(tail)+' '+unit+'.');
    if(kind==='dcf')years.push(f(by('영업기업 가치'))+'억 + 현금 '+f(x.cash)+'억 − 빚 '+f(x.debt)+'억 − 우선주 '+f(x.preferred)+'억 − 비지배주주 '+f(x.nci)+'억 = 보통주 '+f(by('보통주 몫'))+'억 원.');
    if(kind!=='ddm')years.push('보통주 '+f(by(kind==='dcf'?'보통주 몫':'보통주 지분가치'))+'억 원 × 1억 ÷ '+num(x.shares,0)+'주 = 약 '+num(v,0)+'원/주.');
    return years;
   }
   if(kind==='rim'){
    let book=x.bps;return x.epsList.map((n,i)=>{
     const required=x.r/100*book,re=n-required;
     const line=(i+1)+'년 EPS '+f(n)+'원 − 시작 순자산 '+f(book)+'원 × '+f(x.r)+'% = 초과이익 '+f(re)+'원; 배당 '+f(x.dpsList[i])+'원 차감.';
     book+=n-x.dpsList[i];return line;
    });
   }
   if(['sotp','nav'].includes(kind)){
    return [...x.parts.map(p=>p.name+': '+f(p.value)+'억 원 × '+f(p.share)+'% = '+f(p.value*p.share/100)+'억 원.'),
     f(by('귀속 합계'))+'억 − 빚 '+f(x.parentDebt)+'억 − 기타 청구권 '+f(x.parentClaims)+'억 = '+f(by('보통주 몫'))+'억 원.',
     f(by('보통주 몫'))+'억 원 × 1억 ÷ '+num(x.shares,0)+'주 = 약 '+num(v,0)+'원/주.'];
   }
   if(kind==='reverse-dcf')return ['입력 '+f(x.sharePrice)+'원/주 × '+num(x.shares,0)+'주 ÷ 1억 = 보통주 '+f(x.sharePrice*x.shares/1e8)+'억 원. 기업가치로 조정한 뒤 장기 성장률 '+f(v)+'%를 역산했어요.'];
   return [];
  }
  function show(){
   const applied=values(),result=M.calculate(kind,applied),currency=result.unit==='원'?'원':result.unit==='%'?'%':'';
   const quote=result.error?'추정 보류':(result.unit==='원'?'주당 참고값 ':'참고 계산 ')+num(result.value,result.unit==='원'?0:4)+currency;
   const winning=el('div',null,'val-result-box');winning.append(el('b',quote,'val-result-number'),
    el('p',result.error||'실제 주가나 목표가가 아니에요.','valuation-caption'));
   const rowText=method.fields.map(([k,label])=>{const x=inputs.get(k).input,t=x.type==='checkbox'?(x.checked?'가정함':'가정하지 않음'):x.value.trim();
    return label+': '+(t||'자료 없음');});
   const used=benchmark&&usedFactor!==null;
   const benchmarkTrace=used?'KOSIS 업종 기준 '+B.multiplierText(benchmark.value)+'배 × '+B.multiplierText(usedFactor)+' = 적용 '+B.multiplierText(applied.multiple)+'배 · '+benchmark.label:null;
   const benchmarkSource=used?{text:'KOSIS 산업별 투자지표 PER · '+benchmark.label,url:benchmark.url}:null;
   const mid=[...(benchmarkTrace?[benchmarkTrace]:[]),...(result.error?[]:[...substitute(applied,result),...result.steps.map(([label,v,u])=>label+' '+num(v,4)+' '+u)])];
   const inputSummary=el('ul',null,'lab-evidence');for(const line of rowText)inputSummary.append(el('li',line));
   const middle=el('ul',null,'lab-evidence');for(const line of mid)middle.append(el('li',line));
   const detail=el('details',null,'q-proof');detail.append(el('summary','입력한 숫자와 자료'),inputSummary);
   detail.open=method.fields.length<=3;
   for(const x of [...(ctx.refs||[]),...(benchmarkSource?[benchmarkSource]:[])]){const p=el('p',x.text+(x.url?' · ':''),'valuation-caption');if(x.url)p.append(link('출처',x.url));detail.append(p);}
   if(mid.length>5){const more=el('details',null,'q-proof');more.append(el('summary','세부 계산 모두 보기'),middle);const show=el('ol',null,'lab-evidence');for(const line of mid.slice(0,3))show.append(el('li',line));
    calcPane.replaceChildren(J.headline('h3','2. 계산 과정'),el('p',J.formulas[kind],'q-help'),show,winning,more,detail);
   }else calcPane.replaceChildren(J.headline('h3','2. 계산 과정'),el('p',J.formulas[kind],'q-help'),middle,winning,detail);
   for(const line of result.warnings||[])calcPane.append(el('p',line,'valuation-caption'));
   const outActions=el('div',null,'valuation-exchange');outActions.append(back,seeReport);calcPane.append(outActions);
   lastReport=J.makeReport({company:ctx.name||'기업',date:ctx.date||'기간 별도 확인',method:method.title,kind,estimate:quote,
    context:[mode,...contextRows],inputs:rowText,steps:mid,refs:[...(ctx.refs||[]),...(benchmarkSource?[benchmarkSource]:[]),{text:'평가 방법 원문',url:method.src}],
    warning:[...(result.warnings||[]),...(result.error?[result.error]:[]),'표시한 값은 실제 주가·투자 권유가 아니에요.']});
   J.view(steps,calcPane);
  }
  example.onclick=()=>{mode='가상 예시';usedFactor=null;refreshBenchmark();fill(method.example);inputStatus.textContent='회사 실제 수치가 아닌 가상 숫자를 넣었어요. ‘계산 과정 보기’에서 대입해 볼 수 있어요.';};
  form.addEventListener('input',e=>{if(e.target.name==='multiple'){usedFactor=null;refreshBenchmark();}if(mode!=='가상 예시')mode='직접 입력 포함';});
  form.onsubmit=e=>{e.preventDefault();show();};
  form.append(benchmarkMount,fields,small,inputStatus,actions);inputPane.append(form);fill(auditable);
  calcPane.hidden=true;reportPane.hidden=true;
 }
 return {categories,order,render};
})();
if(typeof module!=='undefined')module.exports=FinoteValuationLab;
