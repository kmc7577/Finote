'use strict';
// Finote's own integration test. Run only in a copied QA HTML, never in dist/index.html.
(async()=>{
 if(!location.pathname.endsWith('/__qa_finote_clicks.html'))return;
 const test={kind:'Finote actual document buttons',status:'running',companies:0,choices:0,resultPages:0,pies:0,actualFallback:0,
   methodCards:0,runtimeErrors:[],failures:[],templates:{}};
 const out=document.createElement('pre');out.id='finote-click-results';out.setAttribute('role','status');
 document.body.insertBefore(out,document.body.firstChild);
 out.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;max-height:30vh;overflow:auto;background:#eff5fa;color:#123';
 const flush=()=>{out.textContent=JSON.stringify(test,null,2);};
 const assert=(ok,m,c)=>{if(!ok&&test.failures.length<80)test.failures.push(c.code+' '+m);};
 window.addEventListener('error',e=>{if(test.runtimeErrors.length<50)test.runtimeErrors.push(String(e.message).slice(0,180));});
 window.addEventListener('unhandledrejection',e=>{if(test.runtimeErrors.length<50)test.runtimeErrors.push(String(e.reason).slice(0,180));});
 const yieldLoop=()=>new Promise(r=>setTimeout(r,0));
 const u=new URLSearchParams(location.search),startAt=Math.max(0,+u.get('first')||0),count=Math.max(1,+u.get('count')||2446);
 const dataset=pubCompanies().slice(startAt,startAt+count);test.first=startAt;test.target=dataset.length;
 flush();await yieldLoop();
 for(let i=0;i<dataset.length;i++){
  const id=dataset[i].id;
  try{
   state={custom:[],notes:{},current:id};navigate(6,id);
   const c=active(),title=()=>main.querySelector('#q-title')?.textContent??'';
   test.companies++;
   const start=main.querySelector('[data-q=start],[data-ss=h-go][data-value=sales]');
   const before=main.querySelector('[data-q=pick],[data-ss=h-pick]');
   assert(!!start&&!before,'intro or question appears before start',c);
   if(!start)continue;
   if(main.querySelector('.ss-wheel,.revenue-pie'))test.pies++;else if(main.querySelector('.revenue-overview meter'))test.actualFallback++;
   const oldTitle=title();start.click();
   const hold=FinoteQuestions.empty(c).focus==='hold';
   assert((hold?title().includes('어떤 실적'):title().startsWith('2027년 말 기준'))&&title()!==oldTitle,'wrong first question after button',c);
   assert(!main.querySelector('.ss-wheel,.ss-cost-bar,.revenue-overview,.expense-preview-bar'),'chart in question page',c);
   const buttons=[...main.querySelectorAll('[data-q=pick],[data-ss=h-pick],[data-ss=h-uncertain]')].map(x=>[x.dataset.q?'q':'ss',x.dataset.q||x.dataset.ss,x.dataset.value]);
   const snippets=title().replace(c.name,'[기업]');
   test.templates[snippets]=(test.templates[snippets]||0)+1;
   assert(hold?buttons.length===2:buttons.length>=6,'questions skipped choices',c);
   for(const [type,key,v] of buttons){
    const btn=main.querySelector('[data-'+type+'="'+key+'"][data-value="'+v+'"]');
    if(!btn){assert(false,'choice was not clickable '+key+'/'+v,c);continue;}
    btn.click();test.choices++;
    const marked=main.querySelector('[data-'+type+'="'+key+'"][data-value="'+v+'"][aria-pressed="true"]');
    assert(marked,'no selected state '+key+'/'+v,c);
    assert(main.querySelector('.q-applied,.q-evidence')||/미정|확인되지/.test(main.textContent),'no reason display '+key+'/'+v,c);
   }
   const neutral=main.querySelector('[data-q=pick][data-value="0"],[data-ss=h-pick][data-value="2"]');
   if(neutral)neutral.click();
   const next=main.querySelector('[data-q=next],[data-ss=h-go][data-value=forecast]');
   assert(next&&!next.disabled,'result CTA blocked with neutral choice',c);
   if(next&&!next.disabled)next.click();
   if(c.id==='ss')main.querySelector('[data-ss=h-go][data-value=result]')?.click();
   else main.querySelector('[data-q=methods]')?.click();
   assert(main.querySelectorAll('.auto-values>button').length===16,'missing comparison rows',c);
   const cards=main.querySelectorAll('.method-pick[data-action=valuation-card]').length;
   assert(cards===11,'valuation cards inaccessible '+cards,c);
   if(cards===11){test.resultPages++;test.methodCards+=cards;}
  }catch(e){
   if(test.runtimeErrors.length<50)test.runtimeErrors.push(id+' '+String(e.message).slice(0,180));
  }
  if(i%8===0){flush();await yieldLoop();}
 }
 test.status='finished';flush();
})();
