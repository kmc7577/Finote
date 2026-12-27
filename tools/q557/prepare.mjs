// Isolated, disposable local test bundle. Never bind remote resources here.
import {writeFileSync,copyFileSync,mkdirSync,constants} from 'node:fs';
import {resolve,join} from 'node:path';
import {make} from './catalog.mjs';
import assert from 'node:assert/strict';
assert.equal(process.env.NEXT_PUBLIC_NARU_GUEST,"1");
for(const k of Object.keys(process.env))if(/^NEXT_PUBLIC_.*(MEASURE|INVITE|SURVEY|LOGO)/.test(k)&&process.env[k])throw Error("Disable other public integrations before building");
assert(process.argv[2]);
const out=resolve(process.argv[2]);
mkdirSync(out,{recursive:false,mode:0o700});
const write=(p,s)=>writeFileSync(join(out,p),s,{flag:"wx",mode:0o600});
for(const p of ["access.mjs","dashboard.mjs","service.mjs","worker.mjs","schema.sql"])
  copyFileSync(resolve('tools/q557',p),join(out,p),constants.COPYFILE_EXCL);
write("entry.mjs",'import {buildWorker} from "./worker.mjs";\nexport default buildWorker('+JSON.stringify(make())+');\n');
write("wrangler.json",JSON.stringify({
  name:"naru-guest-local-check",main:"entry.mjs",compatibility_date:"2025-10-01",
  workers_dev:false,preview_urls:false,observability:{enabled:false},
  assets:{directory:resolve("landing/out"),binding:"ASSETS",run_worker_first:true,html_handling:"force-trailing-slash"},
  triggers:{crons:["7 * * * *"]},vars:{SURVEY_ENABLED:"1",RELEASE:"local"},
  d1_databases:[{binding:"DB",database_name:"test-only",database_id:"00000000-0000-0000-0000-000000000000"}]
},null,2));
