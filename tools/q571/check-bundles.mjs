// Offline exercise of the actual generated preview and guest bundles. Node 24.
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
import assert from "node:assert/strict";
import {make} from "../q557/catalog.mjs";

const [ownerDir,guestDir,services]=process.argv.slice(2);
const load=async(...parts)=>(await import(pathToFileURL(resolve(...parts)))).default;
const preview=await load(ownerDir,"_worker.js"),site=await load(guestDir,"_worker.js");
const backend=await load(services,"feedback","entry.mjs"),admin=await load(services,"admin","entry.mjs");
const build=JSON.parse(readFileSync(guestDir+".json")).build;
const qa="https://beta.naru-ur-analyst.pages.dev",guest="https://naru-ur-analyst.pages.dev";
const control="https://admin.test.workers.dev";
const fixture={ACCESS_EMAIL:"owner@example.invalid",ACCESS_AUD:"naru",ACCESS_TEAM:"test"};
const alg={name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"};
const pair=await crypto.subtle.generateKey({...alg,publicExponent:new Uint8Array([1,0,1]),modulusLength:2048},true,["sign","verify"]);
const key=await crypto.subtle.exportKey("jwk",pair.publicKey);
globalThis.fetch=async url=>{
  assert.equal(url,"https://test.cloudflareaccess.com/cdn-cgi/access/certs");
  return Response.json({keys:[{...key,kid:"test"}]});
};
const now=Math.floor(Date.now()/1000);
const enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
async function signed(url,claims={}){
  const data=enc({alg:"RS256",kid:"test"})+"."+enc({email:fixture.ACCESS_EMAIL,
    sub:"owner",iss:"https://test.cloudflareaccess.com",aud:["naru"],exp:now+120,iat:now-1,...claims});
  const sig=await crypto.subtle.sign(alg,pair.privateKey,new TextEncoder().encode(data));
  return new Request(url,{headers:{"Cf-Access-Jwt-Assertion":data+"."+Buffer.from(sig).toString("base64url")}});
}
function memory(){
  const db=new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../q557/schema.sql",import.meta.url),"utf8"));
  return {
    prepare(sql){return {bind(...args){
      const stmt=db.prepare(sql),params=sql.includes("?1")?[Object.fromEntries(args.map((v,i)=>["?"+(i+1),v]))]:args;
      return {run:()=>stmt.run(...params),all:()=>({results:stmt.all(...params)}),first:()=>stmt.get(...params)};
    }};},
    batch(items){
      db.exec("BEGIN");
      try{const result=items.map(item=>item.all());db.exec("COMMIT");return result;}
      catch(e){db.exec("ROLLBACK");throw e;}
    }
  };
}
const ASSETS={fetch:async()=>new Response("asset")};
const env={...fixture,STAGE:"private200",PUBLIC_ORIGIN:qa,RELEASE:"reviewed",ASSETS,DB:memory(),SURVEY_ENABLED:"1"};
for(const path of ["/analyze/","/admin/","/api/admin/summary","/engine/company/005930.js"]){
  const res=await preview.fetch(await signed(qa+path),env);
  assert.equal(res.status,200,path);
  assert.equal(res.headers.get("Cache-Control"),"private, no-store");
  for(const claims of [{email:"other@example.invalid"},{sub:"",email:null,type:"app",common_name:"test"},{exp:now-1}]){
    assert.equal((await preview.fetch(await signed(qa+path,claims),env)).status,403);
  }
}
const base={...fixture,DB:memory(),BUILD_REVIEW:build,BUILD_HASH:build,RELEASE:"reviewed",SURVEY_ENABLED:"1",BUDGET:{limit:async()=>({success:true})}};
const service={...base,STAGE:"pages-feedback",PUBLIC_ORIGIN:guest};
const manager={...base,STAGE:"guest200",PUBLIC_ORIGIN:control,HOST_ROLE:"admin"};
const visitor={ASSETS,STAGE:"public-pages",PUBLIC_ORIGIN:guest,BUILD_REVIEW:build,RELEASE:"reviewed",SURVEY_ENABLED:"1",SURVEYS:{fetch:r=>backend.fetch(r,service)}};
const submit=async body=>site.fetch(new Request(guest+"/api/guest/v1",body?{method:"POST",headers:{"Content-Type":"application/json",Origin:guest},body:JSON.stringify(body)}:{}),visitor);
const stats=async()=> (await (await admin.fetch(await signed(control+"/api/admin/summary"),manager)).json()).total;
const item=make()["005930"];
const test={action:"save",code:"005930",digest:item.digest,id:"none",age14:true,consent:true,notice:"difficulty-2",token:Date.now().toString(16).padStart(12,"0")+"1".repeat(52)};
assert.equal((await site.fetch(new Request(guest+"/analyze/"),visitor)).status,200);
assert.equal((await site.fetch(new Request(guest+"/admin/"),visitor)).status,404);
assert.equal((await admin.fetch(new Request(control+"/api/admin/summary"),manager)).status,403);
assert.equal(await stats(),0);
assert.equal((await (await submit()).json()).open,false);
assert.equal((await submit(test)).status,503);
assert.equal(await stats(),0);
console.log("Compiled owner fixture accepted, unauthorized identities denied. Guest survey blocked pending notice.");
// Synthetic notice-ready simulation only, never change the generated candidates.
const {createPages}=await import("./pages.mjs");
const {service:factory}=await import("./service.mjs");
const simulator=createPages({},false,build,true),handler=factory(make(),build,true);
const send=data=>simulator.fetch(new Request(guest+"/api/guest/v1",{method:"POST",headers:{"Content-Type":"application/json",Origin:guest},body:JSON.stringify(data)}),{...visitor,SURVEYS:{fetch:r=>handler.fetch(r,service)}});
for(let i=0;i<2;i++)assert.equal((await send(test)).status,200);
assert.equal(await stats(),1);
assert.equal((await (await preview.fetch(await signed(qa+"/api/admin/summary"),env)).json()).total,0);
visitor.RELEASE="withdraw-only";
assert.equal((await send({action:"withdraw",token:test.token})).status,200);
assert.equal(await stats(),0);
console.log("Offline fixture only: guest retry counted once, separate preview unchanged, withdrawal count zero.");
