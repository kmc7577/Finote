const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const base=process.env.FINOTE_URL||'http://127.0.0.1:3000/';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
 try{
 const page=await browser.newPage({hasTouch:true});
 page.setDefaultTimeout(3700);
 const errors=[];
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)});
 page.on('console',m=>{if(m.type()==='error')console.log(m.text())});
 await page.goto(base);
 for(const [width,height] of [[1180,820],[820,1180],[390,844],[320,820]]){
  await page.setViewportSize({width,height});
  for(const id of [0,1,2,3,4]){
   await page.click('nav [data-value="'+id+'"]');
   await page.waitForTimeout(70);
   const extra=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   if(extra)errors.push([width,id,extra]);
   if(process.env.CAPTURE && [0,2].includes(id))await page.screenshot({path:'/tmp/preview-'+width+'-'+id+'.png'});
   assert.equal(await page.locator('nav [aria-current]').getAttribute('data-value'),String(id));
  }
 }
 await page.click('.brand');
 await page.click('header [data-action="guides"]');
 await page.waitForSelector('[data-ss=h-go][data-value=sales]');
 await page.goto(new URL('#simple-04',base).href);
 await page.waitForSelector('.q-choices');
 const step=async(q,value)=>page.click('[data-q="'+q+'"]'+(value?'[data-value="'+value+'"]':''));
 assert.doesNotMatch(await page.innerText('#main'),/추세 모드|%/);
 // 매출 하나만 묻고 곧바로 폭을 보여 준다. 이어서 비용만 묻는다.
 await step('pick','1');
 assert.match(await page.innerText('#main'),/8.09%/);
 assert.doesNotMatch(await page.innerText("#main"),/판매량은 어떻게|그 가격이면|모두 합치면/);
 await step('edit');await page.fill('#q-edit input','10');await page.click('#q-edit button[type=submit]');
 await step('next');await step('pick','0');await step('next');
 assert.match(await page.innerText('#main'),/영업이익 변화/);
 await page.reload();
 assert.match(await page.innerText('#main'),/직접 입력/);
 for(const width of [820,390,320]){
  await page.setViewportSize({width,height:820});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
 }
 await page.click('footer [data-action="page"][data-value="5"]');
 await page.click('[data-action="practice"]');
 for(const action of ['up','example','down','example','toggle'])await page.click('[data-trial="'+action+'"]');
 assert.match(await page.innerText('#dialog'),/220만 원/);
 await page.click('[data-trial="menu"]');
 await page.click('.fb-open');await page.fill('#fb-note','테스트');await page.click('#fb-save');await page.keyboard.press('Escape');
 await page.click(".brand");
 await page.goto(new URL('./simple/#archive',base).href);
 await page.click('#act-virtual');
 await page.click('#step-report');
 await page.click('a[href="../#from-simple"]');
 assert.equal(await page.inputValue('#val-direct'),'1000');
 assert.equal(await page.inputValue('#val-pe'),'15');
 await page.fill('#val-pe','12');
 await page.click('a[href="./simple/#report"]');
 await page.waitForSelector('#report-status');
 await page.click('.fb-open');assert.match(await page.innerText('#fb-history'),/테스트/);
 await page.keyboard.press('Escape');
 await page.click('a.brand');
 await page.click('footer [data-action="page"][data-value="5"]');
 await page.locator('.draft').first().waitFor();
 await page.click('.homebar [data-action="pubsources"]');await page.keyboard.press('Escape');
 await page.click('.homebar [data-action="lessonList"]');await page.keyboard.press('Escape');
 await page.click('.homebar [data-action="backup"]');await page.keyboard.press('Escape');
 assert.deepEqual(errors,[]);console.log('Preview checks passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
