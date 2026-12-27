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
