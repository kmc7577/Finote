// Usage: node scripts/naru-q28-check.cjs /path/to/companies.json /tmp/audit.json
// The input file contains only the assigned issuers. No personal storage or network.
'use strict';
const vm=require('node:vm'), fs=require('node:fs'), path=require('node:path');
function runtime() {
  const sandbox=require('./finote-business-qa.cjs')();
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/naru-q28.js'),'utf8'),sandbox);
  return sandbox;
}
function check() {
  const out={}, near=(a,b)=>a===b || (Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=Math.max(.000001,Math.abs(b)*1e-10));
  for (const row of pubCompanies()) {
    const d=dataset[row.code]; if (!d) continue;
    const c=companies.find(o=>o.code===row.code&&!o.demo)||row;
    if(row.dart.rcept!==d.receipt || c.name!==d.name || out[d.code]) throw Error('identity '+row.code+' '+c.name+' '+d.name);
    const api=NaruQ28.open(c,d), base=api.project(), matrix=api.methods(base);
    if(matrix.length!==16||new Set(matrix.map(v=>v.id)).size!==16)throw Error('matrix');
    const qs=d.questions.filter(x=>x.active), audit=out[d.code]={matrix,answers:{},reason:base.reason||null};
    const values=r=>[r.salesWon,r.opWon,r.netWon,r.commonWon,r.eps,r.bps];
    for(const m of matrix) {
      if(!m.reason||m.ready!==Number.isFinite(m.value))throw Error('reason / ready '+row.code);
      if(base.projection && !near(m.value,api.evaluate(base,m.id).value))throw Error('matrix value');
    }
    const first=values(base);
    function sample(answers) {
      const r=api.project(answers), v=api.evaluate(r), report=api.report(r);
      const seq=values(r);
      if(![report.salesWon,report.opWon,report.netWon,report.commonWon,report.eps,report.bps].every((a,i)=>near(a,seq[i]))||
        v.value!==report.valuation.value||report.method!==d.recommended||JSON.stringify(report.answers)!==JSON.stringify(r.states))
        throw Error('report mismatch');
      return {metrics:seq,pretaxWon:r.pretaxWon,parentWon:r.parentWon,methodState:v.state,value:v.value,inputs:v.inputs,reason:r.reason||null};
    }
    audit.base=sample({});
    audit.report=api.report(base);
    for(const q of qs){
      const snapshots=[];
      for(let i=0;i<7;i++){
        const a={[q.id]:i}, s=sample(a), r=api.project(a);
        if([2,5,6].includes(i)&&(!s.metrics.every((v,j)=>near(v,first[j]))||
          !near(s.value,audit.base.value)||r.states[q.id].index!==i))throw Error('reset');
        if(i===3){
          const before=values(r),previous=api.evaluate(r).value;
          for(const m of matrix){
            const next=api.evaluate(r,m.id);
            if (r.projection && api.report(r,m.id).valuation.value!==next.value) throw Error('report switch');
            if(r.projection && next.state==='사용 가능' && !Number.isFinite(next.value))throw Error('switch failure');
          }
          if(!near(api.evaluate(r).value,previous)||!values(r).every((a,j)=>near(a,before[j])))throw Error('switch');
          s.effect=api.effect(r,q.id);
        }
        snapshots.push(s);
      }
      audit.answers[q.id]=snapshots;
    }
    audit.joint=[1,3].map(i=>sample(Object.fromEntries(qs.map(q=>[q.id,i]))));
    audit.pairs=[];
    for(const g of base.steps){
      const items=qs.filter(q=>q.group===g.name);
      if(items.length<2)continue;
      const ids=[items[0].id,items.at(-1).id],a=Object.fromEntries(ids.map(id=>[id,3]));
      const r=api.project(a);
      if(!near(r.steps.find(s=>s.name===g.name).factor,1.1025)) throw Error('factor');
      const e=api.effect(r,ids[0]),only=api.project({[ids[1]]:3});
      if(!near(e.sales,r.salesWon-only.salesWon))throw Error('interaction');
      if(e.value!==null&&!near(e.value,api.evaluate(r).value-api.evaluate(only).value))throw Error('impact');
      audit.pairs.push({ids,delta:r.salesDeltaWon,firstImpact:e});
    }
    if(!values(api.project()).every((a,j)=>near(a,first[j])))throw Error('state leak');
  }
  if(Object.keys(dataset).length!==Object.keys(out).length)throw Error('missing companies');
  return out;
}
if(require.main===module){
  const cx=runtime();cx.dataset=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
  const results=vm.runInContext('('+check+')()',cx);
  fs.writeFileSync(process.argv[3],JSON.stringify(results));
}
module.exports=runtime;
