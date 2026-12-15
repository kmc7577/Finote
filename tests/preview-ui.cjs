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
  for(const id of [5,0,1,2,3,4]){
   if(id===5)await page.click(".brand");else await page.click('nav [data-value="'+id+'"]');
   await page.waitForTimeout(70);
   const extra=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   if(extra)errors.push([width,id,extra]);
   if(process.env.CAPTURE && [5,2].includes(id))await page.screenshot({path:'/tmp/preview-'+width+'-'+id+'.png'});
   assert.equal(await page.locator('nav [aria-current]').getAttribute('data-value'),String(id));
  }
 }
 await page.click('.brand');await page.click('.firm');
 await page.click('[data-action="toSimple"]');
 assert.equal(await page.inputValue('#f-name'),'삼성전자');
 assert.equal(await page.inputValue('#f-year'),'2025');
 assert.equal(await page.inputValue('#f-seg-s1-sales'),'3336059.38');
 await page.click('a.brand');
 await page.evaluate(()=>localStorage.removeItem('finote-preview-03-simple'));
 await page.reload();
 await page.click('.fb-open');await page.fill('#fb-note','테스트');await page.click('#fb-save');await page.keyboard.press('Escape');
 await page.click(".brand");
 await page.click('a[href="./simple/#virtual"]');
 await page.click('#step-report');
 await page.click('a[href="../#from-simple"]');
 assert.equal(await page.inputValue('#val-direct'),'1000');
 assert.equal(await page.inputValue('#val-pe'),'15');
 await page.fill('#val-pe','12');
 await page.click('a[href="./simple/#report"]');
 await page.waitForSelector('#report-status');
 await page.click('.fb-open');assert.match(await page.innerText('#fb-history'),/테스트/);
 await page.keyboard.press('Escape');
 await page.click('a.brand');await page.locator('.draft').first().waitFor();
 await page.click('.homebar [data-action="pubsources"]');await page.keyboard.press('Escape');
 await page.click('.homebar [data-action="lessonList"]');await page.keyboard.press('Escape');
 await page.click('.homebar [data-action="backup"]');await page.keyboard.press('Escape');
 assert.deepEqual(errors,[]);console.log('Preview checks passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
