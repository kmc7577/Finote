import "./retention.test.mjs";
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {make} from './catalog.mjs';
test('200 studies are aligned with the engine, reports and PDFs',()=>{
 const dir=mkdtempSync(join(tmpdir(),"naru-q557-"));
 try{
   const catalog=make();
   execFileSync(process.execPath,['scripts/naru-q49-check.cjs',dir,'auto','--source-only'],{stdio:['ignore','ignore','inherit']});
   const stats=JSON.parse(readFileSync(join(dir,'stats.json'),'utf8'));
   const count=Object.values(catalog).reduce((sum,r)=>sum+Object.keys(r.options).filter(id=>!['none','peer'].includes(id)).length,0);
   assert.equal(stats.companies,200);
   assert.equal(stats.questions,count);
   assert.equal(stats.responses,count*7);
   assert.equal(stats.methods,3200);
   assert.equal(stats.workerMatches,200);
   console.log(JSON.stringify({companies:stats.companies,questions:count,methods:stats.methods,responses:stats.responses,
      joint:stats.joint,priced:stats.priced,comparison:stats.compared,states:stats.states}));
 }finally{rmSync(dir,{recursive:true,force:true});}
});