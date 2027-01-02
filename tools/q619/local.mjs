// Test harness. Read synthetic events from stdin. No network listener or persistence.
import {DatabaseSync} from "node:sqlite";
import {createInterface} from "node:readline";
import {readFileSync} from "node:fs";
import {apply,decode,summary,sweep} from "../q557/service.mjs";
import {client,dashboard} from "../q557/dashboard.mjs";
const sql=new DatabaseSync(":memory:");
sql.exec(readFileSync(new URL("../q557/schema.sql",import.meta.url),"utf8"));
const db={
  prepare(query){return {bind(...args){
    const stmt=sql.prepare(query);
    const params=query.includes("?1")?[Object.fromEntries(args.map((a,i)=>["?"+(i+1),a]))]:args;
    return {first:()=>stmt.get(...params),all:()=>({results:stmt.all(...params)})};
  }}},
  batch(items){
    sql.exec("BEGIN");
    try{const result=items.map(s=>s.all());sql.exec("COMMIT");return result;}
    catch(error){sql.exec("ROLLBACK");throw error;}
  }
};
const catalog=JSON.parse(readFileSync(process.argv[2],"utf8"));
const revision="survey-5";
let now=Date.now();
await sweep(db,now);
for await(const line of createInterface({input:process.stdin})){
  const {path,body}=JSON.parse(line);
  if(path==="/admin/")console.log(JSON.stringify([200,dashboard]));
  else if(path==="/admin/summary.js")console.log(JSON.stringify([200,client]));
  else if(path==="/api/admin/summary")console.log(JSON.stringify([200,{...await summary(db,catalog,now,revision),open:true}]));
  else if(path==="test-minute"){now+=60000;console.log(JSON.stringify([200,{now}]));}
  else if(path==="expire"){now+=30*86400000+1;await sweep(db,now);console.log(JSON.stringify([200,sql.prepare("select count(*) as n from feedback").get()]));}
  else if(path==="/api/guest/v1"&&!body)console.log(JSON.stringify([200,{open:true,notice:revision,now}]));
  else if(path==="/api/guest/v1"){
    const value=await decode(new Request("https://local.invalid/api/guest/v1",{method:"POST",body,headers:{"content-type":"application/json"}}),catalog,revision);
    console.log(JSON.stringify(value?await apply(db,value,now):[400,"invalid"]));
  }else throw Error("Unknown test path");
}
sql.close();
