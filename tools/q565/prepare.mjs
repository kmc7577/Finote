import {mkdirSync,writeFileSync,copyFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import assert from 'node:assert/strict';
const [dir,mode,name,id]=process.argv.slice(2);
assert(dir && ['local','closed','access'].includes(mode));
assert(/^naru-qa-[a-z0-9]{6,14}$/.test(name));
assert(mode==='local'? !id : /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)&&!/^0{8}-/.test(id));
const dest=resolve(dir);
mkdirSync(dest,{recursive:false,mode:0o700});
for(const [part,files] of Object.entries({q557:['worker.mjs','dashboard.mjs','access.mjs','service.mjs','schema.sql'],q565:['stage.mjs','view.mjs']})){
 mkdirSync(join(dest,part));
 for(const file of files)copyFileSync(new URL('../'+part+'/'+file,import.meta.url),join(dest,part,file));
}
const vars={STAGE:mode,RELEASE:mode==='local'?'local':'closed',SURVEY_ENABLED:mode==='local'?'1':'0'};
if(mode==='access'){
 assert(/^https:\/\/[a-z0-9.-]+$/.test(process.env.PUBLIC_ORIGIN)&&process.env.PUBLIC_ORIGIN===new URL(process.env.PUBLIC_ORIGIN).origin);
 assert(/^[a-z0-9-]{1,62}$/.test(process.env.ACCESS_TEAM));
 assert(/^[a-f0-9]{64}$/.test(process.env.ACCESS_AUD));
 Object.assign(vars,{PUBLIC_ORIGIN:process.env.PUBLIC_ORIGIN,ACCESS_AUD:process.env.ACCESS_AUD,ACCESS_TEAM:process.env.ACCESS_TEAM,RELEASE:'reviewed',SURVEY_ENABLED:'1'});
 // ACCESS_EMAIL is a separate Worker secret. With no email every request is denied.
}
const cfg={name,main:'q565/stage.mjs',compatibility_date:'2025-10-01',workers_dev:false,preview_urls:false,
 observability:{enabled:false},vars,triggers:{crons:['7 * * * *']},
 d1_databases:[{binding:'DB',database_name:name+'-db',database_id:id||'00000000-0000-0000-0000-000000000000'}]};
writeFileSync(join(dest,'wrangler.json'),JSON.stringify(cfg,null,2),{mode:0o600,flag:'wx'});
