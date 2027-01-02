import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {buildWorker} from "./worker.mjs";
import {apply,ready,sweep,summary,notice} from "./service.mjs";
import {authorized} from "./access.mjs";
const day=86400000;
function open(){
  const s=new DatabaseSync(":memory:");
  s.exec(readFileSync(new URL("./schema.sql",import.meta.url),"utf8"));
  return {
    prepare(sql){
      return {bind(...args){
        const stmt=s.prepare(sql);
        const params=sql.includes("?1")?[Object.fromEntries(args.map((v,i)=>["?"+(i+1),v]))]:args;
        return {run:()=>stmt.run(...params),all:()=>({results:stmt.all(...params)}),first:()=>stmt.get(...params)};
      }};
    },
    batch(items){
      s.exec("BEGIN");
      try{const result=items.map(item=>item.all());s.exec("COMMIT");return result;}
      catch(e){s.exec("ROLLBACK");throw e;}
    },
    count:()=>s.prepare("SELECT COUNT(*) AS n FROM feedback").get().n
  };
}
const time=Date.UTC(2026,1,1);
const catalog={"000001":{name:"fixture",digest:"1234567890123456",options:{a:"item",none:"none"}}};
const save=(i=1)=>({action:"save",code:"000001",id:"a",digest:catalog["000001"].digest,notice,consent:true,age14:true,
    token:time.toString(16).padStart(12,"0")+i.toString(16).padStart(52,"0")});
const remove=(i=1)=>({action:"withdraw",token:save(i).token});
test("retry after lost response, expiration and withdrawal",async()=>{
  const db=open();await sweep(db,time);
  const result=await apply(db,save(),time);
  assert.equal(result[0],200);
  for(let n=0;n<35;n++)assert.deepEqual(await apply(db,save(),time),result);
  assert.equal((await ready(db,time)).available,1);
  assert.deepEqual(await apply(db,save(),time+2*day),result);
  assert.equal((await apply(db,save(3),time+day))[0],410);
  assert.equal((await apply(db,remove(),time+day))[0],200);
  assert.equal((await apply(db,save(),time+day))[0],410);
  assert.equal(db.count(),0);
});
test("only accepted saves consume quota, versions and expiry do not mix",async()=>{
  const db=open();await sweep(db,time);
  for(let i=1;i<=30;i++)assert.equal((await apply(db,save(i),time))[0],200);
  assert.equal((await apply(db,save(31),time))[0],429);
  assert.equal((await apply(db,save(),time))[0],200);
  assert.equal((await summary(db,{},time)).previous,30);
  assert.equal((await apply(db,remove(),time))[0],200);
  assert.equal((await summary(db,catalog,time)).total,29);
  assert.equal((await apply(db,save(31),time+3*3600000))[0],503);
  await sweep(db,time+day);
  assert.equal(db.count(),29);
  await sweep(db,time+30*day);
  assert.equal(db.count(),0);
});
test("no public assets by default, withdrawals work even with app disabled",async()=>{
  const origin="https://beta.example.org",env={DB:open(),PUBLIC_ORIGIN:origin};
  const w=buildWorker(catalog);
  const call=(p,body)=>w.fetch(new Request(origin+p,body?{method:"POST",headers:{"Content-Type":"application/json",Origin:origin},body:JSON.stringify(body)}:{}),env);
  assert.equal((await call("/")).status,404);
  env.RELEASE="withdraw-only";
  assert.equal((await call("/engine/test.js")).status,404);
  assert.equal((await call("/analyze/")).status,200);
  assert.equal((await call("/api/guest/v1",save())).status,503);
  assert.equal((await call("/api/guest/v1",remove())).status,200);
  assert.equal(await authorized(new Request(origin+"/admin/"),env),false);
  env.RELEASE="reviewed";
  assert.equal((await call("/api/admin/summary")).status,403);
  assert.equal((await call("/api/guest/v1",save())).status,503);
});

test("Access identity, application, issuer and signature required together",async t=>{
  const alg={name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"};
  const keys=await crypto.subtle.generateKey({...alg,publicExponent:new Uint8Array([1,0,1]),modulusLength:2048},true,["sign","verify"]);
  const key=await crypto.subtle.exportKey("jwk",keys.publicKey);
  const env={ACCESS_AUD:"example",ACCESS_TEAM:"test",ACCESS_EMAIL:"admin@example.org",PUBLIC_ORIGIN:"https://beta.example.org"};
  const get=async()=>Response.json({keys:[{...key,kid:"fixture"}]});
  const now=Math.floor(Date.now()/1000);
  const account={email:env.ACCESS_EMAIL,sub:"test",iss:"https://test.cloudflareaccess.com",iat:now-30,exp:now+120,aud:[env.ACCESS_AUD]};
  const json=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
  async function signed(claims,valid=true){
    const data=json({alg:"RS256",kid:"fixture"})+"."+json({...account,...claims});
    const sig=await crypto.subtle.sign(alg,keys.privateKey,new TextEncoder().encode(data));
    const token=data+"."+(valid?Buffer.from(sig).toString("base64url"):"invalid");
    return token;
  }
  async function verify(claims,valid=true){
    const token=await signed(claims,valid);
    return authorized(new Request(env.PUBLIC_ORIGIN+"/admin/",{headers:{"Cf-Access-Jwt-Assertion":token}}),env,get);
  }
  assert(await verify({}));
  // Compatibility check with the deployed 2025-10-01 Worker and no redirect following.
  const owner=new Request(env.PUBLIC_ORIGIN+"/admin/",{headers:{"Cf-Access-Jwt-Assertion":await signed({})}});
  let calls=0;
  const redirect=await authorized(owner,env,async (url,options)=>{
    calls++;
    assert.equal(url,account.iss+"/cdn-cgi/access/certs");
    assert.equal(options.redirect,"manual");
    return new Response(null,{status:302,headers:{Location:"https://other.example.org/keys"}});
  });
  assert.equal(redirect,false);
  assert.equal(calls,1);
  assert(await authorized(owner,env,async (url,options)=>{
    if(options.redirect!=="manual")throw new TypeError("unsupported redirect");
    return get();
  }));
  assert.equal(await authorized(owner,env,async()=>({status:200,redirected:true,json:async()=>({keys:[{...key,kid:"fixture"}]})})),false);
  for(const bad of [{email:"other@example.org"},{exp:now-1},{iss:"https://other.example.org"},{aud:["other"]}])
    assert.equal(await verify(bad),false);
  assert.equal(await verify({},false),false);

  // Rehearse the HTTPS routes with a local signing fixture and no network.
  const w=buildWorker(catalog);
  const config={...env,DB:open(),SURVEY_ENABLED:"1"};
  const call=(path,init)=>w.fetch(new Request(env.PUBLIC_ORIGIN+path,init),config);
  const guest="/api/guest/v1";
  assert.equal((await call(guest)).status,404);
  config.RELEASE="reviewed";
  await sweep(config.DB,Date.now()-day);
  assert.equal((await (await call(guest)).json()).open,false);
  await w.scheduled({},config);
  assert.equal((await (await call(guest)).json()).open,true);
  const token=Date.now().toString(16).padStart(12,"0")+save().token.slice(12);
  const post=body=>call(guest,{method:"POST",headers:{"Content-Type":"application/json",Origin:env.PUBLIC_ORIGIN},body:JSON.stringify(body)});
  assert.equal((await post({...save(),token,consent:false})).status,400);
  assert.equal((await post({...save(),token})).status,200);
  const access=async claims=>({headers:{"Cf-Access-Jwt-Assertion":await signed(claims)}});
  const admin=await access({}),other=await access({email:"visitor@example.org"});
  t.mock.method(globalThis,"fetch",url=>{
    assert.equal(url,account.iss+"/cdn-cgi/access/certs");
    return get();
  });
  const stats="/api/admin/summary";
  for(const path of ["/admin/","/admin/summary.js",stats]){
    assert.equal((await call(path)).status,403);
    assert.equal((await call(path,other)).status,403);
    const res=await call(path,admin);
    assert.equal(res.status,200);
    assert.match(res.headers.get("Cache-Control"),/no-store/);
  }
  const data=await (await call(stats,admin)).json();
  assert.equal(data.total,1);
  assert.equal(data.companies[0].questions[0].n,1);
  assert.ok(!JSON.stringify(data).includes(token));
  assert.equal((await post({action:"withdraw",token})).status,200);
  assert.equal((await (await call(stats,admin)).json()).total,0);
});

test("direct surveys have no age/consent flags and retain the original receipts",async()=>{
  const db=open();await sweep(db,time);
  const {decode}=await import("./service.mjs");
  const parse=(payload,version="difficulty-3")=>decode(new Request("https://example.org/",{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)
  }),catalog,version);
  const legacy={...save(1),notice:"difficulty-2"};
  const direct={...save(2),notice:"difficulty-3"};
  delete direct.age14;delete direct.consent;
  assert.deepEqual(await parse(direct),direct);
  assert.equal(await parse(direct,"difficulty-2"),undefined);
  assert.equal(await parse({...direct,age14:true,consent:true}),undefined);
  assert.equal(await parse({...direct,notice:"difficulty-2"}),undefined);
  assert.equal(await parse({...direct,extra:"note"}),undefined);
  assert.deepEqual(await parse(legacy),legacy);
  for(const payload of [legacy,direct,direct,{...direct,token:legacy.token}]){
    assert.equal((await apply(db,payload,time))[0],200);
  }
  const count=async()=> (await summary(db,catalog,time,"difficulty-3")).total;
  assert.equal(await count(),2);
  await apply(db,remove(2),time);
  assert.equal(await count(),1);
  await sweep(db,time+30*day+1);
  assert.equal(db.count(),0);
});

test("V4 keeps a first choice, including none, until expiry without changing legacy rights",async()=>{
  const db=open();await sweep(db,time);
  const {decode}=await import("./service.mjs");
  const parse=payload=>decode(new Request("https://example.org/",{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)
  }),catalog,"difficulty-4");
  const v4={...save(1),notice:"difficulty-4",id:"none"};
  delete v4.age14;delete v4.consent;
  const count=async()=> (await summary(db,catalog,time,"difficulty-4")).total;
  assert.deepEqual(await parse(v4),v4);
  assert.equal(await parse({...v4,comment:"extra"}),undefined);
  assert.equal((await apply(db,v4,time))[0],200);
  assert.equal((await apply(db,v4,time+500))[0],200);
  assert.equal((await apply(db,{...v4,id:"a"},time))[0],409);
  assert.equal((await apply(db,remove(1),time))[0],409);
  assert.equal((await apply(db,remove(1),time+2*day))[0],409);
  assert.equal((await summary(db,catalog,time,"difficulty-4")).none,1);
  for(const [i,old] of [[2,{...save(2),notice:"difficulty-2"}],[3,{...v4,notice:"difficulty-3",token:save(3).token}]]){
    assert.equal((await apply(db,await parse(old),time))[0],200);
    assert.equal(await count(),2);
    assert.equal((await apply(db,remove(i),time))[0],200);
    assert.equal(await count(),1);
  }
  await sweep(db,time+30*day+1);
  assert.equal(db.count(),0);
});

test("survey-5 counts responses to each item separately, including legacy difficulty",async()=>{
  const {decode}=await import("./service.mjs");
  const db=open();await sweep(db,time);
  const companies={...catalog,"000002":{...catalog["000001"],name:"other"}};
  const read=body=>decode(new Request("https://example.org/",{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)
  }),companies,"survey-5");
  const vote=(i,id,code="000001",revision="survey-5")=>{
    const {action,token,digest}=save(i);
    return {action,code,id,token,digest,notice:revision};
  };
  const choices=["clear","partly","unclear","unread"].map((id,i)=>vote(i+3,"understand:"+id));
  for(const body of [vote(1,"none","000001","difficulty-4"),vote(2,"a"),...choices,vote(7,"understand:clear","000002"),choices[0]]){
    assert.deepEqual(await read(body),body);
    assert.equal((await apply(db,body,time))[0],200);
  }
  for(const invalid of [vote(8,"understand:other"),{...choices[0],note:"extra"},{...choices[0],notice:"difficulty-4"}])
    assert.equal(await read(invalid),undefined);
  assert.equal((await apply(db,remove(3),time))[0],409);
  assert.equal((await apply(db,vote(3,"a"),time))[0],409);
  const data=await summary(db,companies,time,"survey-5");
  assert.deepEqual([data.total,data.none,data.previous,data.comprehension.total],[2,1,0,5]);
  assert.deepEqual(data.comprehension.options.map(o=>o.n),[2,1,1,1]);
  assert.deepEqual(data.companies.map(c=>[c.total,c.comprehension.total]),[[2,4],[0,1]]);
  assert.equal((await summary(db,companies,time,"difficulty-4")).total,1);
  await sweep(db,time+30*day);
  assert.equal((await summary(db,companies,time+30*day,"survey-5")).companies.length,0);
});
