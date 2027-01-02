'use strict';
// In-memory, one-direction-at-a-time research only. No changed study may be persisted.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const engine=path.resolve(__dirname,'../../landing/public/engine');
const catalog=require('../../landing/lib/active-catalog.json');
const read=(...p)=>fs.readFileSync(path.join(engine,...p),'utf8');
const core=new vm.Script(read('projection-core.js'));
const candidates=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const id=r=>[r.code,r.id,r.direction].join('/');
assert.equal(new Set(candidates.map(id)).size,38);
assert.equal(candidates.length,38);
const rows=[];
function pick(out){
  const {report:r,blocked}=out;
  return {salesWon:r.salesWon,opWon:r.opWon,pretaxWon:r.pretaxWon,netWon:r.netWon,parentWon:r.parentWon,
    commonWon:r.commonWon,eps:r.eps,bps:r.bps,value:r.valuation.value,blocked:blocked||null,method:r.method};
}
for(const code of new Set(candidates.map(r=>r.code))){
  const input=JSON.parse(read('studies',code+'-'+catalog[code].digest+'.json'));
  let output;
  const context=vm.createContext({console,structuredClone,URL,self:{postMessage(r){output=r;}},
    importScripts(name){assert.equal(name,'../projection-core.js');core.runInContext(context);}});
  vm.runInContext(read('company',code+'.js'),context);
  function project(data){
    output=null;
    context.self.onmessage({data});
    assert.ok(output && !output.error,output?.error);
    return output;
  }
  const base=pick(project({input,answers:{}}));
  for(const item of candidates.filter(r=>r.code===code)){
    const q=input.questions.find(q=>q.active&&q.id===item.id);
    assert.ok(q&&!q.segments);
    if(item.status==='hold'){
      assert.equal(item.smallPct,null);assert.equal(item.largePct,null);
      continue;
    }
    assert.equal(item.status,'candidate');
    const idx=item.direction==='up'?[3,4]:[1,0];
    const changed=structuredClone(input);
    const fields=changed.questions.find(t=>t.id===item.id).calibration;
    const pair=[item.smallPct,item.largePct];
    assert.ok(pair.every(Number.isFinite)&&item.source&&item.reason);
    fields.source=item.source;
    fields.why=item.reason;
    fields.method='Q5.47 후보 방향 단독 검산';
    for(const [j,k] of idx.entries()) fields.rates[k]=pair[j]/100;
    for(const [j,k] of idx.entries()){
      const answers={[q.id]:k};
      const old=pick(project({input,answers}));
      const next=project({input:changed,answers});
      const now=pick(next);
      assert.ok(Math.abs(next.report.answers[q.id].pct-pair[j])<1e-8);
      const restored=pick(project({answers:{[q.id]:2}}));
      assert.deepEqual(restored,base);
      rows.push({code,id:q.id,name:input.name,direction:item.direction,index:k,oldPct:q.calibration.rates[k]*100,
        pct:pair[j],base,old,now});
    }
  }
}
fs.writeFileSync(process.argv[3],JSON.stringify(rows),{flag:'wx'});
console.log('candidate choices',rows.length);
