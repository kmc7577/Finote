import {make} from "../q557/catalog.mjs";
import {buildWorker} from "../q557/worker.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
function open(){
  const s=new DatabaseSync(":memory:");
  s.exec(readFileSync(new URL("../q557/schema.sql",import.meta.url),"utf8"));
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
test("Each allowed survey choice maps to the right company, version and question",async()=>{
  const catalog=make(),app=buildWorker(catalog),origin="http://127.0.0.1";
  const env={LOCAL_ADMIN_KEY:"d".repeat(64),SURVEY_ENABLED:"1",RELEASE:"local"};
  const submit=async data=>app.fetch(new Request(origin+"/api/guest/v1",{method:"POST",headers:{
    Origin:origin,"Content-Type":"application/json"},body:JSON.stringify(data)}),env);
  const read=async()=> (await app.fetch(new Request(origin+"/api/admin/summary",{headers:{
    Authorization:"Bearer "+env.LOCAL_ADMIN_KEY}}),env)).json();
  let n=0;
  for(const [code,c] of Object.entries(catalog)){
    env.DB=open();
    for(const [id,title] of Object.entries(c.options)){
      const token=Date.now().toString(16).padStart(12,"0")+(++n).toString(16).padStart(52,"0");
      const answer={token,action:"save",digest:c.digest,notice:"difficulty-1",age14:true,consent:true,code,id};
      for(const invalid of [{consent:false},{digest:"wrong"},{memo:"private"},{id:"missing"}])
        assert.equal((await submit({...answer,...invalid})).status,400);
      for(let i=0;i<2;i++)assert.equal((await (await submit(answer)).json()).status,"accepted");
      const result=await read();
      assert.equal(result.total,1);
      const [row]=result.companies;
      assert.deepEqual([row.code,row.name,row.version],[code,c.name,c.digest]);
      if(id==="none")assert.equal(row.none,1);
      else assert.deepEqual(row.questions,[{id,title,n:1}]);
      assert.equal((await (await submit({action:"withdraw",token})).json()).status,"removed");
      assert.equal((await read()).total,0);
      assert.equal((await submit(answer)).status,409);
    }
  }
  console.log("companies",Object.keys(catalog).length,"choices",n);
});
