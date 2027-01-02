import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import app from './stage.mjs';
const paths=['/','/survey.js','/admin','/admin/','/admin/summary.js','/api/admin/summary','/api/guest/v1'];
const origin='https://qa.example.org';
const vars={DB:{},PUBLIC_ORIGIN:origin,RELEASE:'reviewed',STAGE:'access',ACCESS_EMAIL:'admin@example.org',ACCESS_TEAM:'fixture',ACCESS_AUD:'1'.repeat(64)};
test('Remote paths closed on missing configuration and absent or invalid credentials',async()=>{
 for(const config of [{},{...vars,STAGE:'closed'},vars,{...vars,STAGE:'local'}]){
  for(const path of paths){
   for(const headers of [{},{'Cf-Access-Jwt-Assertion':'not.a.signature'},{Authorization:'Bearer '+'f'.repeat(64)}]){
    const result=await app.fetch(new Request(origin+path,{headers}),config);
    assert.equal(result.status,403);
    assert.equal(await result.text(),'');
   }
  }
 }
});
test('Private pack has no public domains, preview URLs, real issuer data or working test admin secret',()=>{
 const temp=mkdtempSync(join(tmpdir(),'stage-test-'));
 try{
  for(const mode of ['closed','access']){
   const root=join(temp,mode);
   execFileSync(process.execPath,['tools/q565/prepare.mjs',root,mode,'naru-qa-test565','12345678-1111-4000-8000-000000000000'],{env:{...process.env,...vars}});
   const cfg=JSON.parse(readFileSync(join(root,'wrangler.json')));
   assert.equal(cfg.workers_dev,false);assert.equal(cfg.preview_urls,false);
   assert.equal(cfg.observability.enabled,false);
   assert.deepEqual(cfg.triggers.crons,['7 * * * *']);
   for(const key of ['routes','route','assets']) assert(!(key in cfg));
   for(const key of ['LOCAL_ADMIN_KEY','ACCESS_EMAIL'])assert(!(key in cfg.vars));
   assert.equal(cfg.vars.SURVEY_ENABLED,mode==='access'?'1':'0');
   assert.deepEqual(readdirSync(root).sort(),['q557','q565','wrangler.json']);
   assert.deepEqual(readdirSync(join(root,'q565')).sort(),['stage.mjs','view.mjs']);
  }
 }finally{rmSync(temp,{recursive:true,force:true});}
});
test('A valid but unrelated Access user, host or audience never opens the survey',async t=>{
 const alg={name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'};
 const keys=await crypto.subtle.generateKey({...alg,publicExponent:new Uint8Array([1,0,1]),modulusLength:2048},true,['sign','verify']);
 const pk=await crypto.subtle.exportKey('jwk',keys.publicKey);
 const now=Math.floor(Date.now()/1000);
 const good={email:vars.ACCESS_EMAIL,aud:[vars.ACCESS_AUD],sub:'test',exp:now+100,iat:now-1,iss:'https://fixture.cloudflareaccess.com'};
 t.mock.method(globalThis,'fetch',async(url)=>{
   assert.equal(url,good.iss+'/cdn-cgi/access/certs');return Response.json({keys:[{...pk,kid:'qa'}]});
 });
 const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
 async function call(host,path,x){
   const txt=enc({kid:'qa',alg:'RS256'})+'.'+enc({...good,...x});
   const sig=await crypto.subtle.sign(alg,keys.privateKey,new TextEncoder().encode(txt));
   const req=new Request(host+path,{headers:{'Cf-Access-Jwt-Assertion':txt+'.'+Buffer.from(sig).toString('base64url')}});
   return app.fetch(req,vars);
 }
 for(const path of paths){
   for(const bad of [{aud:['another']},{email:'someone@example.org'},{exp:now-1}]){
    assert.equal((await call(origin,path,bad)).status,403);
   }
   assert.equal((await call('https://other.example.org',path,{})).status,403);
   if(!path.startsWith('/api/'))assert.equal((await call(origin,path,{})).status,200);
 }
});
