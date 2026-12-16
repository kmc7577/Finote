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
  await page.locator('summary').click();
  await page.fill('[name=sales]','5');await page.locator('#ss-horizon-form button').click();
  await go('forecast');
  assert.match(await main(),/631\.85조/);
  assert.doesNotMatch(await main(),/재료값은 어떻게|무엇 때문|연구개발비는 어떻게/);
  await page.locator('summary').click();
  await page.fill('[name=costRate]','40');await page.locator('#ss-horizon-form button').click();
  assert.match(await main(),/252\.74조/);
  await go('result');
  assert.match(await main(),/보통주 귀속 순자산/);
  await page.locator('summary:has-text("PER 평가하기")').click();
  await page.fill('[name=per]','12');await page.locator('[data-kind=directPER] button').click();
  assert.match(await main(),/직접 PER/);
  await go('report');
  await page.fill('#ss-memo','브라우저 검산');
  await click('h-save');
  const original=(await state()).saved[0];
  assert.equal(original.result.annual,5);assert.equal(original.result.costRate,40);
  assert.ok(original.result.valuation[0].won>0);
  await page.reload();
  assert.match(await main(),/브라우저 검산/);
  for (const width of [320,390,820,1180]){
   await page.setViewportSize({width,height:840});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
  }
  await page.pdf({path:'/tmp/finote-15m-a4.pdf',preferCSSPageSize:true});
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:'/tmp/finote-15m-report.png',fullPage:true});
  await click('h-history');await click('load',0);await click('h-revise');
  await go('sales');await click('h-pick',2);await go('result');await go('report');await click('h-save');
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
  for(const step of ['forecast','result','report'])await held.click('[data-ss=h-go][data-value='+step+']');
  await held.click('[data-ss=h-save]');
  await held.reload();
  assert.match(await held.innerText('#main'),/PBR과 RIM을 보류/);
  assert.doesNotMatch(await held.innerText('#main'),/직접 입력 PER/);
  assert.deepEqual(errors,[]);
  assert.ok(fs.statSync('/tmp/finote-15m-a4.pdf').size>1000);
  console.log('15개월 성장, 원가율 수정, 평가 보류와 PER, 저장/복원/수정, 백업, 반응형 너비, A4 PDF 통과');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
