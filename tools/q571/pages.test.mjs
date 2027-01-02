import test from 'node:test';
import assert from 'node:assert/strict';
import {createPages} from './pages.mjs';
import {service} from './service.mjs';

const origin="https://naru-ur-analyst.pages.dev",preview="https://beta.naru-ur-analyst.pages.dev";
const build="7".repeat(64), assets={fetch:async()=>new Response('site')};
const cfg={ASSETS:assets,STAGE:"public-pages",PUBLIC_ORIGIN:origin,BUILD_REVIEW:build,RELEASE:"reviewed"};
const guest="/api/guest/v1";
const req=(path,server=origin,opts={})=>new Request(server+path,opts);
test("Private preview rejects unsigned requests on alias, version and production",async()=>{
 const app=createPages({},true,build,false);
 let hits=0;
 const env={PUBLIC_ORIGIN:preview,STAGE:"private200",DB:{},RELEASE:"reviewed",ASSETS:{fetch(){hits++}}};
 for(const url of [preview,origin,"https://old.naru-ur-analyst.pages.dev"]){
   for(const path of ["/","/admin","/admin/","/api/admin/summary","/analyze/","/engine/company/005930.js",guest]){
     const res=await app.fetch(req(path,url,{headers:{"Cf-Access-Authenticated-User-Email":"user@example.org"}}),env);
     assert.ok([403,404].includes(res.status));
   }
 }
 assert.equal(hits,0);
});
test("An unapproved build and any preview DB cannot open production",async()=>{
 const app=createPages({},false,build,false);
 for(const diff of [{BUILD_REVIEW:""},{STAGE:"private200"},{DB:{}},{RELEASE:"closed"},{PUBLIC_ORIGIN:preview}]){
   assert.equal((await app.fetch(req("/"),{...cfg,...diff})).status,404);
 }
 for(const path of ["/admin","/admin/","/api/admin/summary"]){
   assert.equal((await app.fetch(req(path),cfg)).status,404);
 }
 assert.equal(await (await app.fetch(req("/"),cfg)).text(),"site");
 assert.equal((await app.fetch(req(guest),cfg)).status,503);
});
test("Only same-origin feedback reaches service, never credentials or IP headers",async()=>{
 const app=createPages({},false,build,false);
 let count=0;
 const env={...cfg,SURVEY_ENABLED:"1",SURVEYS:{async fetch(r){
   count++;
   for(const h of ["Cookie","CF-Connecting-IP","Authorization","Referer"])assert.equal(r.headers.has(h),false);
   assert.equal(r.headers.get('X-Naru-Withdraw-Only'),'1');
   return Response.json({open:false});
 }}};
 for(const host of ["null",preview,origin]){
   const r=await app.fetch(req(guest,origin,{method:'POST',headers:{Origin:host,Cookie:'test',Authorization:'test','CF-Connecting-IP':'test',Referer:origin}}),env);
   assert.equal(r.status,host===origin?200:403);
 }
 assert.equal(count,1);
});
test("Withdrawing remains possible when the site is paused or consent is not ready",async()=>{
 const backend=service({},build,true);
 const env={...cfg,RELEASE:"withdraw-only",SURVEY_ENABLED:"1"};
 let deletes=0;
 const target={...env,STAGE:"pages-feedback",ASSETS:undefined,DB:{prepare(q){
    return {bind(){return {sql:q}}};
 },async batch([del,check]){
    assert.match(del.sql,/DELETE FROM feedback WHERE digest=.+ notice IS NOT 'difficulty-4'/);
    assert.match(check.sql,/SELECT 1 FROM feedback/);
    deletes++;
    return [{results:[]},{results:[]}];
 }},BUDGET:{limit:async()=>({success:true})}};
 env.SURVEYS={fetch:r=>backend.fetch(r,target)};
 const app=createPages({},false,build,false);
 assert.equal((await app.fetch(req("/engine/company/005930.js"),env)).status,404);
 assert.match(await (await app.fetch(req("/"),env)).text(),/철회/);
 assert.equal((await (await app.fetch(req(guest),env)).json()).open,false);
 const ack=await app.fetch(req(guest,origin,{method:"POST",body:JSON.stringify({action:"withdraw",token:"0".repeat(64)}),headers:{Origin:origin,"Content-Type":"application/json"}}),env);
 assert.equal(ack.status,200);assert.equal(deletes,1);
 assert.equal((await backend.fetch(req("/api/admin/summary"),target)).status,404);
 assert.equal((await backend.fetch(req(guest),{...target,BUDGET:null})).status,503);
});
