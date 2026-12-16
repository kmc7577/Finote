const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.FINOTE_URL||'http://127.0.0.1:8136/';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
 const errors=[];
 try{
  async function legacyPage(options){
   const page=await browser.newPage(options);
   await page.addInitScript(()=>{
    const key='finote-preview-03';
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({custom:[],notes:{},current:'ss',
     samsung:{draft:{at:'start',answers:{},methods:['PER'],allocation:null,basis:'normal',memo:''},saved:[],open:null}}));
   });
   return page;
  }
  const p=await legacyPage({hasTouch:true,viewport:{width:820,height:1180}});
  p.setDefaultTimeout(3000);
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  const text=()=>p.innerText('#main');
  const click=(a,v)=>p.click('#main [data-ss="'+a+'"]'+(v===undefined?'':'[data-value="'+v+'"]'));
  const go=v=>click('go',v);
  const store=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('finote-preview-03')).samsung);
  async function manual(n){
   if(!await p.isVisible('#ss-number'))await p.click('.q-proof summary');
   await p.fill('#ss-number input',String(n));await p.click('#ss-number button');
  }
  async function check(){
   for(const width of [1180,820,390,320]){
    await p.setViewportSize({width,height:840});
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,'overflow '+width+' '+(await text()).slice(0,55));
   }
   await p.setViewportSize({width:820,height:1180});
  }
  async function answer(type,v){if(type==='manual')await manual(v);else await click(type,v);await click('next')}
  await p.goto(base);await p.click('header [data-action=search]');await p.fill('#query','005930');
  await p.click('[data-action=pick][data-id=ss]');await p.click('header [data-action=guides]');
  assert.match(await text(),/삼성전자는 어떻게/);await check();await go('sales');
  assert.match(await text(),/내년 삼성전자 매출은 어떻게/);
  await manual('3,5');assert.match(await text(),/숫자를 확인/);
  // 가격과 판매량을 따로 묻지 않는다. 매출 3% 증가의 원인만 묻고 전체 매출은 묻지 않는다.
  await answer('manual',3);
  assert.match(await text(),/매출이 늘어나는 건 주로 무엇 때문/);assert.doesNotMatch(await text(),/전체 매출|그 가격이면/);
  await check();await answer('pick',2);
  assert.match(await text(),/재료값/);
  await answer('unsure');await answer('skip');await answer('manual',2.5);
  assert.match(await text(),/실적 전망/);assert.match(await text(),/판단 유보/);assert.match(await text(),/건너뜀/);
  await check();await click('allocate','true');await go('methods');
  await p.click('.q-proof summary');
  for(const m of ['PBR','RIM','directPER'])await click('method',m);
  await click('basis','next');await go('g');await answer('unsure');await answer('skip');await answer('unsure');await answer('manual',12);
  assert.match(await text(),/바라는 수익률을 선택/);assert.match(await text(),/직접 정한 PER\n[0-9,]+원/);
  await check();
  await go('report');await p.fill('#ss-memo','첫 번째 전망');await click('save');
  const original=(await store()).saved[0];
  assert.equal(original.result.values.PER.won,null);
  assert.equal(original.result.values.directPER.won,Math.round(original.result.eps*12));
  assert.ok(Math.abs(original.result.parts.q-3)<1e-9&&Math.abs(original.result.parts.p)<1e-9);
  assert.ok(Math.abs(original.result.sales-6958793.32*1.03)<1e-6);
  await p.reload();assert.match(await text(),/첫 번째 전망/);
  await go('history');await click('load',0);assert.ok((await text()).includes('첫 번째 전망'));
  await check();await click('revise');await click('edit','edit-r');await answer('pick',1);
  assert.match(await text(),/보통주에 귀속되는 순자산/);
  await go('report');await click('save');
  const second=(await store()).saved[0];
  assert.ok(second.result.values.PER.won>0);
  assert.equal(second.result.values.directPER.won,original.result.values.directPER.won);
  assert.equal(second.result.op,original.result.op);
  await p.reload();await click('revise');await click('edit','edit-sales');await answer('manual',6);
  await go('report');await click('save');
  const after=await store();
  assert.deepEqual(after.saved[2],original);
  // 매출 +6%의 원인이 판매량이라 재료비도 함께 늘고, 원래 저장본은 그대로다.
  assert.ok(after.saved[0].result.cost>original.result.cost);
  assert.ok(Math.abs(after.saved[0].result.sales-6958793.32*1.06)<1e-6);
  assert.notEqual(after.saved[0].result.op,original.result.op);
  for(const [k,a] of Object.entries(second.draft.answers)){
   if(k!=='sales')assert.deepEqual(after.saved[0].draft.answers[k],a);
  }
  const [file]=await Promise.all([p.waitForEvent('download'),click('export')]);
  assert.equal(require('fs').readFileSync(await file.path(),'utf8'),after.saved[0].text);
  await p.click('nav [data-value="4"]');
  await click('load',2);assert.ok((await text()).includes(original.text.slice(0,45)));
  console.log('Samsung report restored',original.result.op,second.result.values.PER.won,after.saved[0].result.values.PER.won);
  const page=await legacyPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'#simple');await page.click('[data-ss=go][data-value=sales]');
  for(let i=0;i<4;i++){await page.click('[data-ss=skip]');await page.click('[data-ss=next]')}
  await page.click('[data-ss=go][data-value=methods]');await page.click('[data-ss=go][data-value=g]');
  for(let i=0;i<3;i++){await page.click('[data-ss=unsure]');await page.click('[data-ss=next]')}
  await page.click('[data-ss=go][data-value=report]');await page.click('[data-ss=save]');await page.reload();
  assert.match(await page.innerText('main'),/실적 전망과 가정만/);
  const q=await legacyPage({viewport:{width:390,height:844}});
  q.setDefaultTimeout(3000);
  q.on('pageerror',e=>errors.push(e.message));
  await q.goto(base+'#simple');
  const tap=(a,v)=>q.click('#main [data-ss="'+a+'"]'+(v===undefined?'':'[data-value="'+v+'"]'));
  await tap('go','sales');
  const choices=q.locator('.q-choices .q-choice');
  const labels=['많이 줄어들 것 같아요','조금 줄어들 것 같아요','비슷할 것 같아요','조금 늘어날 것 같아요','많이 늘어날 것 같아요'];
  assert.deepEqual(await choices.allTextContents(),labels);
  for(const i of [0,1]){
   await tap('pick',i);
   assert.ok(await q.isDisabled('[data-ss=next]'));
   assert.ok(await q.isVisible('[data-ss=accept]'));
   assert.equal(await choices.nth(i).getAttribute('aria-pressed'),'true');
  }
  await tap('accept');
  assert.equal(await q.locator('.q-choice[aria-pressed=true]').innerText(),labels[1]);
  assert.match(await q.innerText('#main'),/내년 매출 [0-9.]+조/);
  await tap('next');
  assert.match(await q.innerText('#main'),/매출이 줄어드는 건 주로 무엇 때문/);
  assert.deepEqual(await choices.allTextContents(),['주로 가격이 내리기 때문이에요','가격과 판매량이 비슷하게 영향을 줘요','주로 덜 팔리기 때문이에요']);
  assert.equal(await q.locator('#ss-number').count(),0);
  await tap('go','sales');await tap('pick',3);await tap('next');
  assert.match(await q.innerText('#main'),/매출이 늘어나는 건 주로 무엇 때문/);
  assert.deepEqual(await choices.allTextContents(),['주로 가격이 오르기 때문이에요','가격과 판매량이 비슷하게 영향을 줘요','주로 더 많이 팔리기 때문이에요']);
  assert.doesNotMatch(await q.innerText('#main'),/전체 매출/);
  await tap('pick',2);await tap('next');
  for(let i=0;i<3;i++){await tap('skip');await tap('next')}
  await tap('allocate','false');await tap('go','methods');await tap('go','g');
  for(const a of ['unsure','pick','skip']){await tap(a,a==='pick'?1:undefined);await tap('next')}
  assert.match(await q.innerText('main'),/보통주 귀속 이익과 주식 수/);
  await tap('go','report');await tap('save');
  const current=await q.evaluate(()=>JSON.parse(localStorage.getItem('finote-preview-03')).samsung.saved[0].result);
  // 매출 +조금, 원인은 판매량: 가격은 그대로이고 판매량만 같은 폭으로 늘어난다.
  assert.ok(Math.abs(current.parts.p)<1e-9&&current.parts.q>0);
  assert.ok(Math.abs(current.sales-6958793.32*(1+current.used.sales/100))<1e-6);
  assert.ok(Math.abs(current.parts.q-current.used.sales)<1e-9);
  assert.equal(current.eps,null);
  assert.equal(current.values.PER.won,null);
  console.log('Sales answer, volume driver, no allocation',current.parts,current.cost);
  // 가격과 판매량이 서로 반대로 움직이는 경우는 첫 질문에서 따로 정한다.
  const r=await legacyPage({viewport:{width:390,height:844}});
  r.setDefaultTimeout(3000);
  r.on('pageerror',e=>errors.push(e.message));
  await r.goto(base+'#simple');
  const hit=(a,v)=>r.click('#main [data-ss="'+a+'"]'+(v===undefined?'':'[data-value="'+v+'"]'));
  const draft=()=>r.evaluate(()=>JSON.parse(localStorage.getItem('finote-preview-03')).samsung.draft);
  await hit('go','sales');
  await r.click('summary:has-text("가격과 판매량을 따로")');
  await r.fill('#ss-pair [name=price]','-100');await r.fill('#ss-pair [name=volume]','-2');await r.click('#ss-pair button');
  assert.match(await r.innerText('#ss-pair-error'),/숫자를 확인/);
  await r.fill('#ss-pair [name=price]','3');await r.click('#ss-pair button');
  let typed=await draft();
  assert.equal(typed.answers.driver.kind,'manual');assert.equal(typed.answers.driver.value,-2);
  assert.ok(Math.abs(typed.answers.sales.value-100*(1.03*0.98-1))<1e-6);
  assert.match(await r.innerText('#main'),/내년 매출 [0-9.]+조/);
  await hit('next');
  assert.match(await r.innerText('#main'),/재료값/);assert.doesNotMatch(await r.innerText('#main'),/무엇 때문/);
  for(let i=0;i<3;i++){await hit('skip');await hit('next')}
  await hit('allocate','true');
  assert.match(await r.innerText('#main'),/가격 \+3\.00% · 판매량 −2\.00%/);
  // 매출을 보기에서 다시 고르면 따로 정한 판매량은 지우고 원인을 다시 묻는다.
  await hit('edit','edit-sales');await hit('pick',3);
  assert.equal((await draft()).answers.driver,undefined);
  await hit('next');
  assert.match(await r.innerText('#main'),/무엇 때문/);
  await hit('pick',0);await hit('next');
  assert.match(await r.innerText('#main'),/실적 전망/);
  assert.deepEqual(errors,[]);
  console.log('All held report saved and reopened');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
