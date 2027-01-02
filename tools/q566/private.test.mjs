import test from "node:test";
import assert from "node:assert/strict";
import {privateSite} from "./private.mjs";
test("Unverified requests never reach static assets, D1 or admin",async()=>{
  const app=privateSite({});
  const origin="https://example.invalid";
  let hits=0;
  const env={PUBLIC_ORIGIN:origin,STAGE:"private200",RELEASE:"reviewed",
    ACCESS_AUD:"private",ACCESS_TEAM:"test",ACCESS_EMAIL:"test@example.invalid",
    DB:{prepare(){hits++}},ASSETS:{fetch(){hits++}}};
  for(const path of ["/","/analyze/","/admin/","/admin/summary.js","/api/admin/summary",
    "/api/guest/v1","/engine/company/005930.js","/_next/static/test.js","/privacy/"]){
    for(const method of ["GET","HEAD","POST"]){
      const response=await app.fetch(new Request(origin+path,{method,headers:{"Cf-Access-Jwt-Assertion":"invalid"}}),env);
      assert.equal(response.status,403);
      assert.equal(await response.text(),"");
    }
  }
  assert.equal(hits,0);
});

test("Final owner path accepts a signed email identity without the QA service",async t=>{
  const alg={name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"};
  const keys=await crypto.subtle.generateKey({...alg,publicExponent:new Uint8Array([1,0,1]),modulusLength:2048},true,["sign","verify"]);
  const key=await crypto.subtle.exportKey("jwk",keys.publicKey);
  const origin="https://private.example.org", app=privateSite({});
  const issuer="https://test.cloudflareaccess.com", now=Math.floor(Date.now()/1000);
  const env={ACCESS_AUD:"survey",ACCESS_TEAM:"test",ACCESS_EMAIL:"admin@example.org",
    STAGE:"private200",PUBLIC_ORIGIN:origin,RELEASE:"reviewed",SURVEY_ENABLED:"1",
    ASSETS:{fetch:async()=>new Response("private asset")},
    DB:{prepare:()=>({bind:()=>({})}),batch:async()=>[{results:[{healthy:1,available:1}]},{results:[]}]}};
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    assert.equal(url,issuer+"/cdn-cgi/access/certs");
    assert.equal(options.redirect,"manual");
    return Response.json({keys:[{...key,kid:"fixture"}]});
  });
  const enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
  async function read(path,claims={}){
    const value=enc({alg:"RS256",kid:"fixture"})+"."+enc({email:env.ACCESS_EMAIL,
      sub:"owner",iss:issuer,aud:[env.ACCESS_AUD],exp:now+90,iat:now-1,...claims});
    const sig=await crypto.subtle.sign(alg,keys.privateKey,new TextEncoder().encode(value));
    return app.fetch(new Request(origin+path,{headers:{
      "Cf-Access-Jwt-Assertion":value+"."+Buffer.from(sig).toString("base64url")}}),env);
  }
  for(const path of ["/analyze/","/admin/","/api/admin/summary","/engine/company/005930.js"]){
    const res=await read(path);
    assert.equal(res.status,200);
    assert.equal(res.headers.get("Cache-Control"),"private, no-store");
    assert.equal((await read(path,{email:"other@example.org"})).status,403);
    assert.equal((await read(path,{type:"app",common_name:"expired-test",sub:"",email:null})).status,403);
  }
  env.RELEASE="withdraw-only";
  assert.match(await (await read("/analyze/")).text(),/나루 베타를 쉬고 있어요/);
  assert.equal((await read("/engine/company/005930.js")).status,404);
  assert.match(await (await read("/withdraw.js")).text(),/credentials:"same-origin"/);
});
