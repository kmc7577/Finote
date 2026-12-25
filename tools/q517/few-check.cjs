'use strict';
// Run from repo root after building the engine. Optional argument is the DART ZIP directory.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const few = require('./few.cjs');
const catalog = require('../../landing/lib/q512-catalog.json');
const {productStory} = require('../../landing/lib/product-story.ts');
const read = path => fs.readFileSync('landing/public/engine/'+path, 'utf8');
const study = code=>JSON.parse(read('studies/'+code+'-'+catalog[code].digest+'.json'));
const close = (a,b,epsilon=1)=>assert(Math.abs(a-b)<epsilon,a+' != '+b);
let count=0;
const archive = {};
for(const [code,[ref]] of Object.entries(few.review)) {
  const d=study(code);
  archive[d.receipt]=ref;
  const initial=d.questions.length;
  few(d);
  assert.equal(d.questions.length,initial+Number(['163280','397810'].includes(code)));
  assert.equal(new Set(d.questions.map(q=>q.group+'|'+q.driver_key)).size,d.questions.length);
  let result;
  const ctx=vm.createContext({URL,console,structuredClone,self:{postMessage:r=>result=r},
    importScripts:()=>vm.runInContext(read('projection-core.js'),ctx)});
  vm.runInContext(read('company/'+code+'.js'),ctx);
  function project(data){
    ctx.self.onmessage({data});
    assert(!result.error,result.error);
    const story=productStory(d,result);
    assert.deepEqual(Array.from(story.groups).flatMap(g=>g.rows.map(row=>row.id)).sort(),d.questions.map(q=>q.id).sort());
    const {salesWon,opWon,valuation}=result.report;
    return {salesWon,opWon,value:valuation.value};
  }
  const base=project({input:d});
  for(const q of d.questions){
    count++;
    assert(q.question.endsWith('?') && q.lead && q.source.includes(ref));
    const cases=q.choices.map((_,i)=>project({answers:{[q.id]:i}}));
    for(const i of [2,5,6]) assert.deepEqual(cases[i],base);
    assert.deepEqual(project({answers:{}}),base);
    for(const i of [0,1,3,4]){
      const row=cases[i];
      const change=q.base_won*d.scale*q.calibration.rates[i];
      close(row.salesWon-base.salesWon,change);
      assert((row.value-base.value)*change>0,q.id);
      if(q.id.includes('-q516-')){
        const amount=code==='163280' ? [-1260,-275,0,275,1260][i]*1e6
          : 2241e6*study('139480').questions.find(x=>x.id==='q21-139480-retail-price').calibration.rates[i];
        close(change,amount);
        close(row.opWon-base.opWon,amount*base.opWon/base.salesWon);
        if(i===3) console.log(q.id,base,row);
      }
    }
  }
  if(['163280','397810'].includes(code)){
    const q=d.questions, paired=project({answers:{[q.at(-1).id]:3,[q.at(-2).id]:1}});
    const delta=code==='163280'?275e6 + 20420e6*q[1].calibration.rates[1]
      :2241e6*((1+q[2].calibration.rates[1])*(1+0.0310378)-1);
    close(paired.salesWon-base.salesWon,delta);
    close(paired.opWon-base.opWon,delta*base.opWon/base.salesWon);
  }
}
if(process.argv[2]){
  require('node:child_process').execFileSync('python3',['-B','-c',String.raw`
import json, re, sys, zipfile
for receipt, ref in json.load(sys.stdin).items():
  with zipfile.ZipFile(sys.argv[1]+'/'+receipt+'.zip') as z:
    xml=z.read(receipt+'.xml').decode()
  clean=lambda s:' '.join(re.sub('<[^>]+>',' ',s).split())
  text=clean(xml)
  tables=['']+list(map(clean,re.findall(r'<TABLE[ >].*?</TABLE>',xml,re.S)))
  for token in re.findall('「(.*?)」',ref):
    assert token in text,(receipt,token)
  if receipt=='20260318000364':
    assert '이산화탄소포집 시스템 내수 5,599' in tables[53]
    assert '설치가 완료되고 고객에게 인도되는 시점' in text
    for value in ['74','275','1,150','1,260','1,314']:
      assert '1 '+value+' 1 '+value+' - -' in tables[57]
  if receipt=='20260323000938':
    assert '이커머스 2,241' in tables[48] and '구매금액 대비' in tables[50]
`,process.argv[2]],{input:JSON.stringify(archive)});
}
console.log(Object.keys(archive).length+' companies, '+count+' questions');
