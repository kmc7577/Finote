// Exercise the generated Worker on loopback with isolated storage and test-only keys.
import {strict as assert} from "node:assert";
import {readFileSync,writeFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {resolve,join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {randomBytes} from "node:crypto";

const root=resolve(process.argv[2]);
const read=p=>readFileSync(join(root,p),'utf8');
const {default:app}=await import(pathToFileURL(join(root,'entry.mjs')));
const {beta}=await import(pathToFileURL(join(root,'beta.mjs')));
const cfg=JSON.parse(read('wrangler.example.json'));
const catalog=JSON.parse(read('entry.mjs').split('export default beta(')[1].trim().replace(/,(true|false)\);$/,''));
const server=beta(catalog,true);
const sql=new DatabaseSync(':memory:');
sql.exec(read('schema.sql'));
const DB={
 prepare(query){return {bind(...args){
   const work=sql.prepare(query);
   const params=query.includes('?1')?[Object.fromEntries(args.map((v,i)=>['?'+(i+1),v]))]:args;
   return {all:()=>({results:work.all(...params)}),run:()=>work.run(...params),first:()=>work.get(...params)};
 }}},
 batch(items){sql.exec('BEGIN');try{const rows=items.map(item=>item.all());sql.exec('COMMIT');return rows;}
 catch(e){sql.exec('ROLLBACK');throw e;}}
};
let base='https://test.example.org';
const env={...cfg.vars,PUBLIC_ORIGIN:base,DB,ASSETS:{fetch:async()=>new Response('self-hosted')},
 BUDGET:{limit:async()=>({success:true})},ACCESS_TEAM:'example',ACCESS_EMAIL:'owner@example.org',ACCESS_AUD:'test-admin'};
const call=(app,path,options={},diff={})=>app.fetch(new Request(base+path,options),{...env,...diff});
const get=(path,diff)=>call(server,path,{},diff);
const count=()=>sql.prepare("SELECT count(*) n FROM feedback WHERE choice IS NOT NULL").get().n;
const endpoint='/api/guest/v1';
const post=(body,diff={},source=base,worker=server)=>call(worker,endpoint,{method:'POST',body:JSON.stringify(body),headers:{
 Origin:source,'Content-Type':'application/json','Sec-Fetch-Site':'same-origin'}},diff);
const token=()=>Date.now().toString(16).padStart(12,'0')+randomBytes(26).toString('hex');
const code='005930',row=catalog[code];
const save={action:'save',token:token(),code,digest:row.digest,id:Object.keys(row.options)[0],age14:true,consent:true,notice:'difficulty-2'};
const start=Date.now();
const paths=['/','/analyze/','/sources/','/privacy/','/engine/company/005930.js','/admin/','/api/admin/summary',endpoint];
for(const path of paths)assert.equal((await call(app,path)).status,404);
env.RELEASE="reviewed";
assert.equal((await get('/')).status,404);
env.BUILD_REVIEW=env.BUILD_HASH;
env.SURVEY_ENABLED='1';
for(const path of paths.slice(0,5))assert.equal((await call(app,path)).status,200);
assert.equal((await get('/',{BUILD_HASH:"0".repeat(64)})).status,404);
assert.equal((await get('/',{LOCAL_ADMIN_KEY:"X"})).status,404);
if(!JSON.parse(read('manifest.json')).noticeConfigured){
 assert.equal((await (await call(app,endpoint)).json()).open,false);
 assert.equal((await post(save,{},base,app)).status,503);
}
for(const path of ['/admin','/admin/','/admin/summary.js','/api/admin/summary']){
 for(const headers of [{},{'Cf-Access-Jwt-Assertion':'invalid'},{'Cf-Access-Authenticated-User-Email':env.ACCESS_EMAIL}]){
   assert.equal((await call(server,path,{headers})).status,403);
 }
}
const alg={name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"};
const keys=await crypto.subtle.generateKey({...alg,modulusLength:2048,publicExponent:new Uint8Array([1,0,1])},true,["sign","verify"]);
const key=await crypto.subtle.exportKey('jwk',keys.publicKey);
const iss='https://example.cloudflareaccess.com',enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
globalThis.fetch=async(url,opts)=>{assert.equal(url,iss+'/cdn-cgi/access/certs');assert.equal(opts.redirect,'manual');return Response.json({keys:[{...key,kid:'test'}]});};
async function admin(path,extra={}){
 const now=Math.floor(Date.now()/1000);
 const msg=enc({kid:'test',alg:'RS256'})+'.'+enc({sub:'test',email:env.ACCESS_EMAIL,iat:now-20,exp:now+60,iss,aud:[env.ACCESS_AUD],...extra});
 const sig=await crypto.subtle.sign(alg,keys.privateKey,new TextEncoder().encode(msg));
 return call(server,path,{headers:{'Cf-Access-Jwt-Assertion':msg+'.'+Buffer.from(sig).toString('base64url')}});
}
for(const path of ['/admin/','/admin/summary.js','/api/admin/summary']){
 assert.equal((await admin(path)).status,200);
 for(const bad of [{email:'guest@example.org'},{aud:['wrong']},{exp:0}])assert.equal((await admin(path,bad)).status,403);
}
// These names are fixtures. All requests stay inside this process.
const original=base;
base=env.PUBLIC_ORIGIN="https://guest.fixture.workers.dev";
assert.equal((await get("/")).status,404);
env.HOST_ROLE="guest";
assert.equal((await get("/analyze/")).status,200);
assert.equal((await get("/privacy/")).status,200);
assert.equal((await get(endpoint)).status,200);
for(const p of ["/admin","/admin/","/admin/summary.js","/api/admin/summary"]){
  assert.equal((await admin(p)).status,404);
}
const guestHost=base;
const splitSave={...save,token:token()};
assert.equal((await post(splitSave)).status,200);
base=env.PUBLIC_ORIGIN="https://admin.fixture.workers.dev";
env.HOST_ROLE="admin";
const assets=env.ASSETS;
delete env.ASSETS;
for(const p of ["/admin","/admin/","/admin/summary.js","/api/admin/summary"]){
  assert.equal((await get(p)).status,403);
  assert.equal((await admin(p)).status,200);
  assert.equal((await admin(p,{email:"other@example.org"})).status,403);
}
for(const p of ["/","/analyze/","/engine/company/005930.js",endpoint])assert.equal((await get(p)).status,404);
assert.equal((await post(save)).status,404);
assert.equal((await (await admin("/api/admin/summary")).json()).total,1);
const adminHost=base;
env.ASSETS=assets;
base=env.PUBLIC_ORIGIN=guestHost;
env.HOST_ROLE="guest";
assert.equal((await post({action:"withdraw",token:splitSave.token})).status,200);
base=env.PUBLIC_ORIGIN=adminHost;
env.HOST_ROLE="admin";
assert.equal((await (await admin("/api/admin/summary")).json()).total,0);
assert.equal(count(),0);
delete env.HOST_ROLE;
base=env.PUBLIC_ORIGIN=original;
for(const diff of [{age14:false},{consent:false},{memo:'do not collect'},{notice:'difficulty-1'},{digest:'old'},{code:'000001'},{id:'absent'}])
 assert.equal((await post({...save,...diff})).status,400);
assert.equal((await post(save,{},'https://other.example.org')).status,403);
assert.equal((await post(save,{BUDGET:null})).status,503);
assert.equal((await post(save,{BUDGET:{limit:async()=>({success:false})}})).status,429);
assert.equal(count(),0);
for(let i=0;i<4;i++)assert.equal((await post(save)).status,200);
assert.equal(count(),1);
assert.equal((await post({...save,id:'none'})).status,409);
const stats=await (await admin('/api/admin/summary')).json();
assert.equal(stats.total,1);assert.equal(stats.companies[0].code,code);
assert(!JSON.stringify(stats).includes(save.token));
for(const k of ['token','email','ip','memo','answers','price'])assert(!sql.prepare("PRAGMA table_info(feedback)").all().some(x=>x.name===k));
const pause={RELEASE:'withdraw-only',SURVEY_ENABLED:'0',BUILD_REVIEW:''};
assert.equal((await get('/engine/company/005930.js',pause)).status,404);
assert.match(await (await get('/analyze/',pause)).text(),/철회/);
assert.equal((await post({...save,token:token()},pause)).status,503);
assert.equal((await post({action:'withdraw',token:save.token},pause)).status,200);
assert.equal(count(),0);
assert.equal((await post(save)).status,409);
assert.equal((await get('/analyze/')).status,200);
sql.exec("UPDATE heartbeat SET last_ok=0");
assert.equal((await post({...save,token:token()})).status,503);
assert.equal((await admin('/api/admin/summary')).status,503);
await server.scheduled({},env);
assert.equal((await (await get(endpoint)).json()).open,true);
const realNow=Date.now;
const fixed=Math.floor(realNow()/86400000)*86400000+12*3600000;Date.now=()=>fixed;
try {
 // Independent worker instance and dedicated in-memory DB state per test run.
 sql.exec("DELETE FROM quota");await server.scheduled({},env);
 const burst=await Promise.all(Array.from({length:60},()=>post({...save,token:token()})));
 const accepted=burst.filter(x=>x.status===200).length,limited=burst.filter(x=>x.status===429).length;
 assert.deepEqual([accepted,limited,count()],[30,30,30]);
 for(let i=30;i<500;i++){
   Date.now=()=>fixed+Math.floor(i/30)*60000;
   assert.equal((await post({...save,token:token()})).status,200);
 }
 assert.equal(count(),500);
 assert.equal((await post({...save,token:token()})).status,429);
 sql.exec("UPDATE feedback SET received=1,expires=2 WHERE choice IS NOT NULL");
 await server.scheduled({},env);assert.equal(count(),0);
}finally{Date.now=realNow;}
console.log(JSON.stringify({build:env.BUILD_HASH,minutesTested:17,burst:{submitted:60,accepted:30,limited:30},day:{accepted:500,limitedAt:501},expiredRemaining:count(),rollback:true,splitHosts:true,adminSignedFixture:true,unapprovedClosed:true,durationMs:realNow()-start}));
