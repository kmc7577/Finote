const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(3500);
  const state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('finote-preview-03')).samsung);
  const click=(name,v)=>page.locator('#main [data-ss="'+name+'"]'+(v===undefined?'':'[data-value="'+v+'"]')).click();
  const go=v=>click('h-go',v);
  const main=()=>page.innerText('#main');
  await page.goto(process.env.FINOTE_URL+'#simple/ss');
  assert.match(await main(),/어떻게 돈을 버나요/);
  async function checkComposition(){
   const charts=page.locator('.ss-composition');
   assert.equal(await charts.locator('.ss-wheel circle').count(),4);
   assert.equal(await charts.locator('.ss-cost-bar i').count(),3);
   assert.ok(await charts.locator('.ss-wheel').isVisible());
   assert.ok(await charts.locator('.ss-cost-bar').isVisible());
   assert.match(await charts.innerText(),/65\.5%/);
   assert.deepEqual(await charts.locator('.ss-cost-labels b').allTextContents(),['36.0원','17.9원','46.1원']);
  }
  await checkComposition();
  await page.goto(process.env.FINOTE_URL+'#company');
  await page.waitForSelector('.ss-overview');
  await checkComposition();
  await page.goto(process.env.FINOTE_URL+'#simple/ss');
  await go('sales');
  await click('h-pick',0);
  assert.match(await main(),/15\.2604/);
  await click('h-pick',1);
  assert.match(await main(),/9\.4862/);
  await page.locator('summary').first().click();
  await page.fill('[name=sales]','5');await page.locator('.ss-horizon-form button').click();
  await click('h-next','forecast');
  assert.match(await main(),/631\.85조/);
  assert.doesNotMatch(await main(),/재료값은 어떻게|무엇 때문|연구개발비는 어떻게/);
  await page.locator('summary').first().click();
  await page.fill('[name=costRate]','40');await page.locator('.ss-horizon-form button').click();
  assert.match(await main(),/252\.74조/);
  await click('h-value');
  for(const [i,k] of [[2,'r'],[1,'roe'],[1,'result']]){
   assert.doesNotMatch(await main(),/PER|EPS|ROE|요구수익률|장기 성장률/);
   await click('h-pick',i);await click('h-next',k);
  }
  assert.match(await main(),/내 답으로 본 가치/);
  await page.locator('summary:has-text("이익의 몇 배인지")').click();
  await page.fill('[name=per]','12');await page.locator('[data-kind=directPER] button').click();
  assert.match(await main(),/내가 정한 배수/);
  await go('report');
  await page.fill('#ss-memo','다음 분기에는 메모리 가격과 판매량이 함께 오르는지 확인하기.');
  assert.match(await page.innerText('#ss-print-note'),/메모리 가격/);
  const report=await page.innerText('.fr');
  await click('h-save');
  const original=(await state()).saved[0];
  assert.equal(original.result.annual,5);assert.equal(original.result.costRate,40);
  assert.ok(original.result.valuation[0].won>0);
  await page.reload();
  assert.match(await main(),/다음 분기에는 메모리 가격과 판매량이 함께 오르는지 확인하기./);
  assert.equal(await page.innerText('.fr'),report);
  assert.equal(await page.locator('.fr-sheet').count(),2);
  assert.equal(await page.locator('.fr-grid tbody td').count(),9);
  assert.equal(await page.innerText('.fr-grid tbody tr:nth-child(2) td:nth-child(3)'),original.result.valuation[0].won.toLocaleString('ko-KR'));
  for (const width of [320,390,820,1180]){
   await page.setViewportSize({width,height:840});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
  }
  await page.pdf({path:'/tmp/finote-15m-a4.pdf',preferCSSPageSize:true});
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:'/tmp/finote-15m-report.png',fullPage:true});
  await click('h-history');await click('load',0);await click('h-revise');
  await click('h-edit','sales');await click('h-pick',2);await click('h-next','result');await go('report');await click('h-save');
  const records=(await state()).saved;
  assert.deepEqual(records[1],original);
  assert.equal(records[0].result.annual,0);
  assert.equal(records[0].result.costRate,40);
  assert.equal(records[0].draft.answers.per.value,12);
  assert.equal(records[0].result.sales,5944634.94);
  // Restore a saved legacy report and prove the newer UI leaves its snapshot intact.
  await page.evaluate(()=>{const key='finote-preview-03',s=JSON.parse(localStorage.getItem(key));
   const legacy=structuredClone(s.samsung.saved[1]);delete legacy.draft.horizon;delete legacy.sections;
   legacy.version='SS-2026E/16-v1.2.0';legacy.text='기존 리포트 본문';
   s.samsung.saved.push(legacy);localStorage.setItem(key,JSON.stringify(s));
  });
  await page.reload();await click('h-history');await click('load',2);
  assert.match(await main(),/기존 리포트 본문/);
  await page.evaluate(()=>{
   const raw=JSON.parse(localStorage.getItem('finote-preview-03'));
   const backup=webBackup.decode(webBackup.encode(raw));
   if(JSON.stringify(backup.samsung)!==JSON.stringify(raw.samsung))throw Error('백업 불일치');
  });
  const held=await browser.newPage({viewport:{width:390,height:844}});
  await held.goto(process.env.FINOTE_URL+'#simple/ss');
  await held.click('[data-ss=h-go][data-value=sales]');
  await held.click('[data-ss=h-uncertain][data-value=skip]');
  await held.click('[data-ss=h-next][data-value=forecast]');
  await held.click('[data-ss=h-go][data-value=report]');
  await held.click('[data-ss=h-save]');
  await held.reload();
  assert.match(await held.innerText('#main'),/PBR과 RIM을 보류/);
  assert.doesNotMatch(await held.innerText('#main'),/직접 입력 PER/);
  const flow=await browser.newPage({viewport:{width:320,height:820}});
  flow.setDefaultTimeout(3000);
  flow.on('pageerror',e=>errors.push(e.message));
  await flow.goto(process.env.FINOTE_URL+'#simple/ss');
  const tap=(name,value)=>flow.click('[data-ss="'+name+'"]'+(value===undefined?'':'[data-value="'+value+'"]'));
  const saved=()=>flow.evaluate(()=>JSON.parse(localStorage.getItem('finote-preview-03')).samsung);
  await tap('h-go','price');
  for(const [key,n,dest] of [['price',3,'volume'],['volume',-2,'forecast']]){
   assert.equal(await flow.locator('.q-choices button').count(),5);
   assert.match(await flow.innerText('#q-title'),key==='price'?/물건 가격/:/그 가격이면 판매량/);
   await flow.locator('summary').first().click();
   await flow.fill('[name='+key+']',String(n));await flow.click('.ss-horizon-form button');
   await flow.reload();
   await tap('h-next',dest);
  }
  assert.match(await flow.innerText('#main'),/0\.94%/);
  await tap('h-value');await tap('h-uncertain','unsure');await tap('h-next','r');
  await tap('h-uncertain','skip');await tap('h-next','result');
  assert.match(await flow.innerText('#main'),/최소 얼마/);
  await tap('h-edit','r');await tap('h-pick',1);await tap('h-next','roe');
  await tap('h-uncertain','unsure');await tap('h-next','result');
  await tap('h-go','report');
  await flow.fill('#ss-memo','가격이 오르면 판매량이 줄어들 수 있다. 다음 분기 실적에서 반도체 판매량과 제품별 가격 변화를 함께 확인하자.');
  await tap('h-save');await flow.reload();
  await flow.pdf({path:'/tmp/finote-pq-a4.pdf',preferCSSPageSize:true});
  await flow.screenshot({path:'/tmp/finote-pq-320.png',fullPage:true});
  const before=(await saved()).saved[0];
  assert.ok(before.result.valuation[0].won>0);
  assert.equal(before.result.valuation[0].assumptions.g,2);
  assert.equal(before.draft.answers.roe.kind,'unsure');
  assert.ok(Math.abs(before.result.sales-5944634.94*1.0094**1.25)<1e-6);
  await tap('h-revise');await tap('h-edit','price');await tap('h-pick',3);
  await tap('h-next','result');await tap('h-go','report');await tap('h-save');
  const revised=(await saved()).saved;
  assert.deepEqual(revised[1],before);
  assert.deepEqual(revised[0].draft.answers.volume,before.draft.answers.volume);
  assert.notEqual(revised[0].result.sales,before.result.sales);
  assert.equal(await flow.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
  // No required return: keep the forecast and an independently chosen multiple.
  await tap('h-revise');await tap('h-edit','r');await tap('h-uncertain','skip');await tap('h-next','result');
  await flow.locator('summary:has-text("이익의 몇 배인지")').click();
  await flow.fill('[name=per]','9');await flow.click('[data-kind=directPER] button');
  await tap('h-go','report');await tap('h-save');await flow.reload();
  const partial=(await saved()).saved[0];
  assert.equal(partial.result.valuation[0].won,null);
  assert.ok(partial.result.valuation[1].won>0);
  assert.equal(partial.result.sales,revised[0].result.sales);
  assert.match(await flow.innerText('.fr'),/건너뜀/);
  assert.equal(await flow.locator('.fr-grid').count(),0);
  // No verified common profit: the forecast and note remain available.
  await tap('h-revise');
  await flow.locator('summary:has-text("한 주에 돌아오는 돈의 근거")').click();
  await flow.fill('[name=commonRatio]','0');await flow.click('[data-kind=eps] button');
  await tap('h-go','report');await tap('h-save');await flow.reload();
  assert.match(await flow.innerText('.fr'),/평가 보류/);
  assert.equal((await saved()).saved[0].result.sales,partial.result.sales);
  await tap('h-revise');assert.equal(await flow.locator('[name=commonRatio]').count(),1);
  const missing=await browser.newPage();
  missing.on('pageerror',e=>errors.push(e.message));
  await missing.route('**/data/latest-data.js',r=>r.abort());
  await missing.goto(process.env.FINOTE_URL+'#simple/ss');
  await missing.click('[data-ss=h-go][data-value=price]',{timeout:3000});
  for(const dest of ['volume','forecast']){
   await missing.click('[data-ss=h-uncertain][data-value=unsure]');
   await missing.click('[data-ss=h-next][data-value='+dest+']');
  }
  await missing.click('[data-ss=h-go][data-value=report]');
  await missing.click('[data-ss=h-save]');await missing.reload();
  assert.match(await missing.innerText('.fr'),/동일 기준의 최근 네 분기/);
  assert.doesNotMatch(await missing.innerText('.fr'),/NaN|undefined/);
  assert.deepEqual(errors,[]);
  assert.ok(fs.statSync('/tmp/finote-15m-a4.pdf').size>1000);
  console.log('15개월 성장, 원가율 수정, 평가 보류와 PER, 저장/복원/수정, 백업, 반응형 너비, A4 PDF 통과');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
