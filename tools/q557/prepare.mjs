// Isolated, disposable local test bundle. Never bind remote resources here.
import {writeFileSync,copyFileSync,mkdirSync,constants,readdirSync,statSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {make} from './catalog.mjs';
import assert from 'node:assert/strict';
assert.equal(process.env.NEXT_PUBLIC_NARU_GUEST,"1");
for(const k of Object.keys(process.env))if(/^NEXT_PUBLIC_.*(MEASURE|INVITE|SURVEY|LOGO)/.test(k)&&process.env[k])throw Error("Disable other public integrations before building");
assert(process.argv[2]);
const out=resolve(process.argv[2]);
mkdirSync(out,{recursive:false,mode:0o700});
const catalog=make();
const permitted=new Set(["engine/engine.css","engine/projection-core.js","engine/report-fonts.json"]);
for(const [code,c] of Object.entries(catalog)){
  permitted.add("engine/studies/"+code+"-"+c.digest+".json");
  permitted.add("engine/company/"+code+".js");
  permitted.add("engine/insights/"+code+".json");
  permitted.add("engine/overview/"+code+".json");
}
let files=0,studies=0,workers=0,largest=0;
const target=join(out,"site");
function copy(folder){
  mkdirSync(join(target,folder),{recursive:true});
  for(const e of readdirSync(join("landing/out",folder),{withFileTypes:true})){
    const p=folder+e.name;
    if(e.name.startsWith(".")||e.name.endsWith(".map"))continue;
    if(e.isSymbolicLink())throw Error("Review unexpected asset "+p);
    if(e.isDirectory()){
      if(!folder&&!["_next","analyze","privacy","engine","fonts","images","icons"].includes(e.name))continue;
      copy(p+"/");continue;
    }
    if(!folder&&!/^(?:index\.html|favicon\.ico|[\w.-]+\.(?:png|svg|webp|woff2|ico|txt|webmanifest))$/.test(e.name))continue;
    if(p.startsWith("engine/")&&!permitted.has(p))continue;
    if(p.startsWith("engine/studies/"))studies++;
    if(p.startsWith("engine/company/"))workers++;
    const src=join("landing/out",p);
    largest=Math.max(largest,statSync(src).size);
    copyFileSync(src,join(target,p),constants.COPYFILE_EXCL);files++;
  }
}
copy("");
assert(studies===200&&workers===200&&largest<=25*1024*1024&&files<=20000);
console.log({files,studies,workers,largest});
const write=(p,s)=>writeFileSync(join(out,p),s,{flag:"wx",mode:0o600});
for(const p of ["access.mjs","dashboard.mjs","service.mjs","worker.mjs","schema.sql"])
  copyFileSync(resolve('tools/q557',p),join(out,p),constants.COPYFILE_EXCL);
write("entry.mjs",'import {buildWorker} from "./worker.mjs";\nexport default buildWorker('+JSON.stringify(catalog)+');\n');
write("wrangler.json",JSON.stringify({
  name:"naru-guest-local-check",main:"entry.mjs",compatibility_date:"2025-10-01",
  workers_dev:false,preview_urls:false,observability:{enabled:false},
  assets:{directory:"./site",binding:"ASSETS",run_worker_first:true,html_handling:"force-trailing-slash"},
  triggers:{crons:["7 * * * *"]},vars:{SURVEY_ENABLED:"1",RELEASE:"local"},
  d1_databases:[{binding:"DB",database_name:"test-only",database_id:"00000000-0000-0000-0000-000000000000"}]
},null,2));
