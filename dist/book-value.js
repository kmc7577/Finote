'use strict';
const FinoteBookValue=(()=>{
 const exact=Object.freeze({
  '035420':{parent:27581956984245,common:156852638-7272861,asOf:'2025-12-31',source:'NAVER 연결감사보고서',
   url:'https://www.navercorp.com/api/article/download/fb35768c-b7e8-42de-b316-47997bf32590#page=12',
   shareUrl:'https://www.navercorp.com/api/article/download/fb35768c-b7e8-42de-b316-47997bf32590#page=94'}
 });
 const samsung=Object.freeze({parent:605443984000000,common:5718607814,preferred:802371203,asOf:'2026-09-30',
  source:'삼성전자 3분기 연결 공시',url:'https://images.samsung.com/kdp/ir/financial-info/2026/2026_con_quarter03_all.pdf#page=7',
  shareUrl:'https://images.samsung.com/kdp/ir/financial-info/2026/2026_con_quarter03_all.pdf#page=51'});
 const hyundai=Object.freeze({parent:115446507000000,common:204757766-1648558,preferred:60632342-1089278,asOf:'2025-12-31',
  source:'현대자동차 2025년 연결 감사보고서',url:'https://www.hyundai.com/content/dam/hyundai/ww/en/images/company/investor-relations/financial-Information/report-en/2025/2025-q4-consolidated-audit-report-en.pdf#page=9',
  shareUrl:'https://www.hyundai.com/worldwide/en/company/ir/stock-information/stock-information'});
 const real=n=>Number.isFinite(n);
 const validShares=n=>Number.isSafeInteger(n)&&n>0;
 const perShare=(equity,shares)=>real(equity)&&validShares(shares)?equity/shares:null;
 function resolve(c){
  if(!c||c.demo||c.custom||c.quick)return null;
  const code=String(c.stockCode??c.code??'');
  if(code==='005930')return {...samsung,type:'equal',bps:perShare(samsung.parent,samsung.common+samsung.preferred)};
  if(code==='005380')return {...hyundai,type:'equal',bps:perShare(hyundai.parent,hyundai.common+hyundai.preferred)};
  if(Object.hasOwn(exact,code)){const record=exact[code];return {...record,type:'verified',bps:perShare(record.parent,record.common)};}
  const facts=typeof FinoteCorporateFacts==='undefined'?null:FinoteCorporateFacts.source(c);
  if(!facts||!real(facts.parentEquity)||!validShares(facts.shares)||!facts.shareBasis)return null;
  const approved=facts.shareBasis==='common-confirmed';
  return {type:approved?'verified':'equal-total',parent:facts.parentEquity,common:approved?facts.shares:validShares(facts.shareCommon)?facts.shareCommon:null,total:facts.shares,
   preferred:validShares(facts.sharePreferred)?facts.sharePreferred:null,
   asOf:facts.periodEnd,source:'OpenDART '+facts.scopeLabel+' 사업보고서',url:facts.url,bps:perShare(facts.parentEquity,facts.shares)};
 }
 function sectorBenchmark(ref,kind,period){
  if(ref?.kind!==kind||!['PER','PBR'].includes(kind)||!real(ref.multiple)||ref.multiple<=0||
    !['KOSPI','KOSDAQ'].includes(ref.market)||typeof ref.sector!=='string'||!ref.sector.trim()||
    !/^\d{4}(0[1-9]|1[0-2])$/.test(ref.period??'')||
    !/^https:\/\/kosis\.kr\/statHtml\/statHtml\.do\?orgId=343&tblId=DT_343_\d{4}_S\d{4}$/.test(ref.url??''))return null;
  const month=period||ref.period.slice(0,4)+'년 '+Number(ref.period.slice(4))+'월';
  return {value:ref.multiple, label:ref.market+' '+ref.sector+' · '+month, month, url:ref.url, kind};
 }
 const band=(base=1)=>[.8,1,1.2].map(factor=>({factor,multiple:base*factor}));
 const adjustLabel=f=>f===1?'그대로':f<1?'20% 낮게':'20% 높게';
 const adjustText=(f,b)=>b?(f===1?'KOSIS 업종 지수 기준':('KOSIS 업종 지수 대비 '+adjustLabel(f))):
  (f===1?'1배 계산 예시(업종 배수 아님)':('1배 계산 예시보다 '+adjustLabel(f)));
 const multiplierText=n=>num(n,6);
 function result(bps,multiple){
  if(!real(bps)||bps<=0||!real(multiple)||multiple<=0||multiple>100)return null;
  const won=bps*multiple;return real(won)?won:null;
 }
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==null&&text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const num=(n,d=0)=>n.toLocaleString('ko-KR',{maximumFractionDigits:d});
 const link=(text,href)=>{const n=el('a',text);n.href=href;n.target='_blank';n.rel='noopener noreferrer';return n;};
 const connect='https://kind.krx.co.kr/external/dst/guidebook/Investment_Indicators_KOR.pdf#page=1';
 function render(host,{basis:actual,forward,reference,period,company='기업',context=[],contextRefs=[],impact,saveVisual,peersHtml='',questionKeys=[],optionalNet=false,paintQuestion,reportContext,goBack,saved,persist}={}){
  host.replaceChildren();
  const J=FinoteValuationJourney;
  let basis=forward??actual,preferActual=false;
  const chooser=el('section',null,'val-input-pane'),calc=el('section',null,'val-calc-pane'),report=el('section',null,'val-report-pane'),guide=el('section',null,'val-input-pane');
  const length=questionKeys.length+3,progress=(i,t)=>el('p',i+'/'+length+' · '+t,'q-step');
  host.append(guide,chooser,calc,report);guide.hidden=true;calc.hidden=true;report.hidden=true;
  const benchmark=sectorBenchmark(reference,'PBR',period),base=benchmark?.value??1;
  let bps=basis?.bps??null,type=basis?.type??null,multiple=base,factor=1,mOrigin=adjustText(1,benchmark),manualBreakdown=null;
  let manualEquity=null,manualShares=null;
  const saveDraft=()=>{if(type!=='example')persist?.({factor,source:benchmark?.label??null,multiple,baseActual:preferActual,
    manualBps:type==='manual'?bps:null,manualEquity,manualShares});};
  const isForward=()=>type==='forecast-verified'||type==='forecast-equal'||type==='forecast-proxy';
  const bookText=()=>bps===null?'확인된 주당 순자산 자료가 없어요. 직접 넣거나 예시로 계산할 수 있어요.':
   type==='forecast-proxy'?'기말 주식 수를 가정한 예상치예요. '+basis.assumption:type==='forecast-verified'?'같은 실적 전망에 이익과 배당을 반영한 2027년 말 예상치예요.':
   type==='forecast-equal'?'2027년 말 예상 자본을 보통주·우선주가 한 주당 같은 몫을 가진다고 놓고 나눈 값이에요. 공식 보통주 값은 아니에요.':
   type==='equal'?'보통주와 우선주의 한 주당 몫이 같다고 놓은 공시 기준 근사치예요.':
   type==='equal-total'?'공시된 전체 유통주식의 한 주당 몫이 같다고 놓은 공시 기준 근사치예요.':
   '같은 기준일의 공시 자기주식 제외 보통주로 계산한 값이에요.';
  const book=el('div',null,'val-mini-basis');book.setAttribute('aria-live','polite');
  const dateBox=el('p',null,'valuation-caption');
  const useActual=J.button('공시 당시 숫자로 보기','link');useActual.onclick=()=>{preferActual=!preferActual;setBasis();saveDraft();};
  chooser.append(progress(questionKeys.length+1,'배수 정하기'),J.headline('h3','이 평가법의 기준 숫자'),book,dateBox,useActual,J.intro('배수'));
  function setBasis(){
   basis=preferActual?actual:forward??actual;bps=basis?.bps??null;type=basis?.type??null;manualBreakdown=null;show();
  }
  const location=el('p',benchmark?'업종 기준 PBR '+multiplierText(base)+'배 · '+benchmark.label+' · ':'맞는 업종 지수 PBR을 확인하지 못했어요. 1배는 업종 값이 아닌 계산 예시예요.','valuation-caption');
  if(benchmark)location.append(link('KOSIS 원문',benchmark.url),document.createTextNode(' · 산업별 지수로, 회사별 PBR의 단순 평균이 아니에요.'));
  chooser.append(location);
  const display=el('div',null,'pbr-applied val-result-box');display.setAttribute('role','status');chooser.append(display);
  const h=el('h3',benchmark?'업종 기준보다 어떻게 볼까요?':'1배 예시보다 어떻게 볼까요?');chooser.append(h);
  const row=el('div',null,'pbr-options');row.setAttribute('role','group');row.setAttribute('aria-label','배수 보정 선택');
  const by=[];
  for(const {factor:f,multiple:m} of band(base)){
   const label=adjustLabel(f)+' · '+multiplierText(m)+'배',b=el('button',label,'btn soft');b.type='button';by.push([f,b,label]);
   b.addEventListener('click',()=>{const remain=FinoteViewportPosition.capture(b);multiple=m;factor=f;mOrigin=adjustText(f,benchmark);custom.value='';show();saveDraft();remain(b);});
   row.append(b);
  }
  chooser.append(row,el('p',benchmark?'보정하지 않으면 출처에 있는 업종 지수 배수를 써요. ±20%는 Finote가 제안하는 시나리오예요.':'±20%는 1배 예시의 보정 폭이에요. 과거 자료나 적정 범위가 아니에요.','valuation-caption'));
  const number=(label,placeholder,step='any')=>{
   const wrap=el('label',label,'field'),input=el('input');input.type='number';input.step=step;input.inputMode='decimal';input.placeholder=placeholder;
   wrap.append(input);return {wrap,input};
  };
  const opt=el('details',null,'q-proof');opt.append(el('summary','내 숫자로 계산하기'));
  const {wrap:bpsField,input:bpsInput}=number('한 주의 순자산 (원)','선택'),{wrap:equityField,input:equityInput}=number('보통주 몫의 순자산 (억 원)','선택');
  const {wrap:shareField,input:shareInput}=number('같은 날의 유통보통주 수 (주)','선택','1');
  const {wrap:multipleField,input:custom}=number('직접 정할 배수','0 초과, 100배 이하');
  const manual=J.button('입력 적용','btn soft'), message=el('p',null,'error');message.setAttribute('role','alert');
  opt.append(el('p','한 주의 순자산을 직접 넣거나, 총액과 같은 날의 주식 수를 함께 넣어요. 배수만 바꿔도 돼요.','valuation-caption'),bpsField,equityField,shareField,multipleField,manual,message);
  manual.addEventListener('click',()=>{
   const has=x=>x.value!=='',direct=has(bpsInput)?bpsInput.valueAsNumber:null,rate=has(custom)?custom.valueAsNumber:multiple;
   if(!real(rate)||rate<=0||rate>100){message.textContent='배수는 0보다 크고 100 이하로 넣어 주세요.';return;}
   const typed=has(bpsInput)||has(equityInput)||has(shareInput);
   const newBps=direct!==null?direct:typed?perShare(equityInput.valueAsNumber*1e8,shareInput.valueAsNumber):bps;
   if(typed&&(!real(newBps)||Math.abs(newBps)>1e12)){message.textContent='한 주의 순자산 또는 순자산과 유통보통주 수를 확인해 주세요.';return;}
   if(typed){bps=newBps;type='manual';manualBreakdown=direct===null?[equityInput.valueAsNumber,shareInput.valueAsNumber]:null;
    manualEquity=manualBreakdown?.[0]??null;manualShares=manualBreakdown?.[1]??null;}
   if(has(custom)){factor=null;mOrigin='사용자가 입력한 배수';}
   multiple=rate;message.textContent='';show();saveDraft();
  });
  if(!actual&&!forward){
   const sample=J.button('가상 예시로 보기','btn soft');sample.onclick=()=>{bps=10000;type='example';show();};chooser.append(sample);
  }
  chooser.append(opt);
  if(peersHtml){
   const p=el('details',null,'q-proof');p.append(el('summary','비슷한 회사 참고'));const u=el('div');u.innerHTML=peersHtml;p.append(u);chooser.append(p);
  }
  if(optionalNet){
   const choice=el('details',null,'q-proof'),box=el('div');
   choice.append(el('summary','선택: 최종 순이익 가정 바꾸기'),box);
   if(paintQuestion?.(box,'net',x=>{forward=x;if(!preferActual&&type!=='manual'&&type!=='example')setBasis();}))chooser.append(choice);
  }
  const primaryNav=el('div',null,'valuation-exchange'),next=J.button('다음','btn primary'),prev=J.button('이전','btn soft');
  primaryNav.append(prev,next);chooser.append(primaryNav);
  prev.onclick=()=>questionKeys.length?visit(questionKeys.length-1):goBack?.();
  function visit(i){
   const unit=el('div'),nav=el('div',null,'valuation-exchange');
   const previous=J.button('이전','btn soft'),more=J.button('다음','btn primary');
   if(!paintQuestion?.(unit,questionKeys[i],(x)=>{forward=x;if(!preferActual&&type!=='manual'&&type!=='example')setBasis();})){J.view(host,chooser);return;}
   previous.onclick=()=>{if(i===0)goBack?.();else visit(i-1);};more.onclick=()=>{if(i+1<questionKeys.length)visit(i+1);else J.view(host,chooser);};
   nav.append(previous,more);guide.replaceChildren(progress(i+1,'실적 가정'),unit,nav);J.view(host,guide);
  }
  const methodSource={text:'KIND · BPS 산식의 공시 해설(계산 기준 참고)',url:connect};
  const referenceMessage='업종 지수와 기업의 주당 순자산 계산 기준은 다를 수 있어, 이 값은 비교 시나리오예요.';
  const who=()=>isForward()?'2027년 말 예상 주당 순자산':type==='verified'?'공시로 계산한 값':(type==='equal'||type==='equal-total')?'1주당 같은 몫 가정':type==='example'?'가상 예시':type==='manual'?'직접 입력한 값':'자료 없음';
  function show(){
   const note=type==='manual'||type==='example'?who():bookText();
   book.replaceChildren(el('small',isForward()?'같은 전망의 주당 순자산':'한 주의 순자산'),
    el('strong',bps===null?'아직 미정':num(bps,2)+'원'),el('small',note));
   dateBox.replaceChildren();useActual.hidden=!(actual&&forward);
   useActual.textContent=preferActual?'2027년 말 전망으로 돌아가기':'공시 당시 숫자로 보기';
   if(basis?.asOf&&type===basis.type){
    dateBox.append(document.createTextNode(basis.asOf+' '+(isForward()?'예상치':'기준')+' · '));
    if(basis.url)dateBox.append(link(basis.source||'출발 공시',basis.url));
    if(basis.shareUrl)dateBox.append(document.createTextNode(' · '),link('기말 주식 수 근거',basis.shareUrl));
   }
   for(const [f,b,label] of by){const selected=factor===f;b.setAttribute('aria-pressed',String(selected));b.textContent=label+(selected?'  ✓ 선택됨':'');b.classList.toggle('primary',selected);b.classList.toggle('soft',!selected);}
   display.replaceChildren(el('span','적용 배수','valuation-caption'),el('strong',multiplierText(multiple)+'×','val-result-number'),el('small',mOrigin+(benchmark&&factor!==null?' · '+benchmark.label:''),'valuation-caption'));
  }
  next.onclick=()=>{
   saveDraft();
   const n=result(bps,multiple), point=basis&&type===basis.type?basis.asOf:null;
   const bpsText=bps===null?'아직 넣은 한 주 순자산이 없어요.':who()+' '+num(bps,2)+'원/주.';
   const explain=(isForward()?basis.formula.join(' · ')+'. 예상 자본을 같은 기준의 주식 수로 나눴어요.':type==='equal'?'공시 지배주주 순자산 '+num(basis.parent/1e12,3)+'조 원 ÷ (유통보통주 '+num(basis.common)+'주 + 유통우선주 '+num(basis.preferred)+'주).':
    type==='equal-total'?'공시 자본 '+num(basis.parent/1e12,3)+'조 원 ÷ 기말 전체 유통주식 '+num(basis.total)+'주.':type==='verified'&&real(basis.parent)&&validShares(basis.common)?'공시 지배주주 순자산 '+num(basis.parent/1e12,3)+'조 원 ÷ 유통보통주 '+num(basis.common)+'주.':
    manualBreakdown&&type==='manual'?'직접 입력 순자산 '+num(manualBreakdown[0],2)+'억 원 ÷ 유통보통주 '+num(manualBreakdown[1])+'주.':null);
   const benchmarkUsed=!!benchmark&&factor!==null;
   const applied=multiplierText(multiple)+'배 · '+mOrigin+(benchmarkUsed?' · '+benchmark.label:'');
   const rateLine=benchmarkUsed?'업종 기준 '+multiplierText(base)+'배 × '+multiplierText(factor)+' = 적용 '+multiplierText(multiple)+'배.':null;
   const equation=n===null?bps===null?'한 주의 순자산이 없어서 추정값을 표시하지 않아요.':'순자산이 0 이하이면 양의 주가를 추정하지 않아요.':
    num(bps,2)+'원/주 × '+multiplierText(multiple)+'배 ≈ '+num(n)+'원/주';
   const caveat=type==='example'?'가상 숫자를 넣어 계산 순서만 확인했어요.':(type==='equal'||type==='equal-total'||isForward())?bookText()+(isForward()&&type!=='forecast-proxy'?' '+basis.assumption:''):who()+'. 날짜가 있는 값은 해당 공시 시점 값이에요.';
   const marketNote=benchmarkUsed?referenceMessage:null;
   const live=type==='example'?{rows:[],refs:[]}:reportContext?.()??{rows:context,refs:contextRefs};
   const refs=[...(live.refs??[]),methodSource];
   if(point&&basis.url){refs.push({text:(isForward()?'전망 출발 공시: ':basis.asOf+' ')+basis.source,url:basis.url});if(basis.shareUrl)refs.push({text:'같은 기준일의 기말 유통 주식 수',url:basis.shareUrl});}
   if(benchmarkUsed)refs.push({text:'KOSIS 산업별 투자지표 PBR · '+benchmark.label+' · 기준 '+multiplierText(base)+'배',url:benchmark.url});
   const changes=isForward()?impact?.({bps,multiple},{value:n,unit:'원'})??[]:
    type==='example'?[]:['공시 당시 또는 직접 입력한 순자산을 사용해 매출 전망은 이 값에 반영되지 않아요.'];
   const model=J.makeReport({company,date:point?point+(isForward()?' 같은 실적 전망 기준 · ':' 실제 장부 기준 · ')+mOrigin:'가정 시나리오 · 실제 장부 기준일 미사용',
    method:'PBR · 한 주의 순자산으로 보기',kind:'pbr',estimate:n===null?'한 주의 가치 추정 보류':'한 주 참고값 약 '+num(n)+'원',
    context:[...changes,...(live.rows??[])],pdfSummary:live.pdfSummary,pdfCharts:live.pdfCharts,pdfMultiple:{value:multiplierText(multiple)+'배',basis:mOrigin+(benchmarkUsed?' · '+benchmark.label:'')},inputs:[bpsText,'적용 PBR '+applied,...(explain?[explain]:[])],steps:[...(rateLine?[rateLine]:[]),equation],refs,
    warning:[caveat,...(marketNote?[marketNote]:[]),'적용 배수는 가정이고 현재 주가나 투자 권유가 아니에요.']});
   const hero=el('div',null,'val-result-box');
   hero.append(el('p',bpsText),el('p','적용 배수 '+applied),...(rateLine?[el('p',rateLine,'valuation-caption')]:[]),el('strong',equation,'val-result-number'));
   for(const line of changes)hero.append(el('p',line,'answer-impact'));
   const back=J.button('이전','btn soft'),image=J.button('다음','btn primary'),fleet=el('div',null,'valuation-exchange');
   back.onclick=()=>J.view(host,chooser);
   image.onclick=()=>{
    const out=el('div'),returnCalc=J.button('이전','btn soft');
    returnCalc.onclick=()=>J.view(host,calc);
    const buttons=el('div',null,'valuation-exchange');buttons.append(returnCalc);
    if(saveVisual&&n!==null&&type!=='example'){const save=J.button('이 리포트 저장','btn primary');save.onclick=()=>{if(saveVisual(model))save.disabled=true;};buttons.append(save);}
    report.replaceChildren(progress(length,'리서치 리포트'),J.headline('h3','PBR 리서치 리포트'),out,buttons);J.renderReportText(out,model);J.view(host,report);
   };
   fleet.append(back,image);
   calc.replaceChildren(progress(length-1,'계산 과정'),J.headline('h3','한 주의 값이 이렇게 나와요'),el('p','한 주의 순자산 × 적용 PBR'),...(explain?[el('p',explain,'valuation-caption')]:[]),hero,
    el('p',caveat+(marketNote?' '+marketNote:''),'valuation-caption'),...(benchmarkUsed?[link('KOSIS 원문 · '+benchmark.label,benchmark.url)]:[]),el('p','실제 주가나 목표가가 아니에요.','valuation-caption'),fleet);
   J.view(host,calc);
  };
  if(saved){
   preferActual=saved.baseActual===true;basis=preferActual?(actual??forward):(forward??actual);bps=basis?.bps??null;type=basis?.type??null;
   if(validShares(saved.manualShares)&&real(saved.manualEquity)){manualEquity=saved.manualEquity;manualShares=saved.manualShares;manualBreakdown=[manualEquity,manualShares];}
   if(real(saved.manualBps)){bps=saved.manualBps;type='manual';}
   if(saved.factor===null&&real(saved.multiple)&&saved.multiple>0&&saved.multiple<=100){factor=null;multiple=saved.multiple;mOrigin='사용자가 입력한 배수';}
   else if([.8,1,1.2].includes(saved.factor)&&saved.source===(benchmark?.label??null)){
    factor=saved.factor;multiple=base*factor;mOrigin=adjustText(factor,benchmark);
   }
  }
  show();if(questionKeys.length)visit(0);else J.view(host,chooser);
 }
 return {resolve,perShare,result,sectorBenchmark,band,adjustLabel,multiplierText,render};
})();
if(typeof module!=='undefined')module.exports=FinoteBookValue;
