// Use archived workers with synthetic responses only. Optionally replay the
// generated build to check its active study and rates against the source file.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const rates = require("../../landing/lib/q621-rates.json");
const [root, build, catalogPath] = process.argv.slice(2);
const base = path.join(root,"q618/fix/landing");
const beforeDir = path.join(base,"out/engine");
const beforeCatalog = JSON.parse(fs.readFileSync(path.join(base,"lib/active-catalog.json")));
const newCatalog = build && JSON.parse(fs.readFileSync(catalogPath ?? path.join(__dirname,"../../landing/lib/active-catalog.json")));
const read = (dir,name) => fs.readFileSync(path.join(dir,name),"utf8");
const study = (dir, code, digest) => JSON.parse(read(dir,`studies/${code}-${digest}.json`));
function near(a,b,eps=1e-6) {
  assert.ok(Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b)<eps, `${a} differs from ${b}`);
}

function worker(dir,input) {
  let answer, first=true;
  const context=vm.createContext({URL,console,structuredClone,
    self:{postMessage(value){answer=value;}},
    importScripts(name){
      assert.equal(name,"../projection-core.js");
      vm.runInContext(read(dir,"projection-core.js"),context);
    }
  });
  vm.runInContext(read(dir,`company/${input.code}.js`),context);
  return answers => {
    answer=undefined;
    context.self.onmessage({data:{answers,choice:"default",input:first?input:undefined}});
    first=false;
    assert.ok(answer && !answer.error && !answer.blocked);
    const r=answer.report;
    assert.equal(r.inputDigest,input.inputDigest);
    assert.equal(r.method,input.recommended);
    const peer=input.peerProfile.methods[r.method];
    const multiple=.4*peer.own+.6*peer.values.reduce((a,b)=>a+b,0)/peer.values.length;
    const b=r.bridge, v=r.valuation.inputs;
    near(v.multiple,multiple);
    let metric;
    if (r.method==="pbr") {
      metric=(b.startWon+b.issueWon+b.interimWon+b.targetWon-b.estimatedWon-b.knownWon)/b.endShares;
      near(metric,r.bps);
    } else if (r.method==="per") {
      metric=b.epsShares && r.commonWon!=null ? r.commonWon/b.epsShares : b.baseEps*r.parentWon/b.baseParentWon;
      near(metric,r.eps);
    } else {
      assert.equal(r.method,"per-normal");
      const earnings=[...v.earnings].sort((a,b)=>a-b);
      const i=(earnings.length-1)/2;
      metric=5e7*(earnings[Math.floor(i)]+earnings[Math.ceil(i)])/v.shares;
    }
    near(r.valuation.value,metric*multiple);
    return r;
  };
}

function scenarios(dir,input,id){
  const active=input.questions.filter(q=>q.active);
  const held=Object.fromEntries(active.map(q=>[q.id,2]));
  const q=active.find(q=>q.id===id);
  const price=active.find(p=>p.group===q.group && p.axis==="price");
  if(price) assert.equal(price.base_won,q.base_won);
  const terms=input.cost.groups?.[q.group] ?? input.cost;
  const margin=Number.isFinite(terms.variableWon) ? 1-terms.variableWon/terms.variableBaseWon : input.engineOpWon/input.engineSalesWon;
  const get=worker(dir,input), rows=[];
  for(const p of (price?[2,3]:[2])){
    const answers=price?{...held,[price.id]:p}:held;
    const pr=price?price.calibration.rates[p]:0;
    const start=rows.length;
    for(const index of [2,0,1,3,4,5,6,2]){
      const r=get({...answers,[id]:index});
      const rate=q.calibration.rates[index];
      near(r.answers[id].pct,100*rate);
      const ds=input.scale*q.base_won*(pr+rate+pr*rate);
      const op=ds*margin;
      near(r.salesWon-input.engineSalesWon,ds,.1);
      near(r.opWon-input.engineOpWon,op,.1);
      rows.push({index,priceIndex:p,pct:rate*100,status:r.answers[id].status,
                 salesDeltaEok:ds/1e8,opDeltaEok:op/1e8,valueWon:r.valuation.value});
      if ([0,1,3,4].includes(index)) assert.ok(rate*(r.valuation.value-rows[start].valueWon)>0,id);
    }
    assert.deepEqual(rows.at(-1),rows[start]);
  }
  return rows;
}

const checks=[];
for(const [id,row] of Object.entries(rates)){
  const {code}=row;
  const prior=study(beforeDir,code,beforeCatalog[code].digest);
  const updated=build ? study(build,code,newCatalog[code].digest) : structuredClone(prior);
  if(build) assert.notEqual(prior.inputDigest,updated.inputDigest);
  for(const change of Object.values(rates).filter(r=>r.code===code)){
    const oldQ=prior.questions.find(q=>q.id===change.id);
    const newQ=updated.questions.find(q=>q.id===change.id);
    assert.deepEqual(oldQ.calibration.rates,change.before);
    if(!build) newQ.calibration=structuredClone(change.calibration);
    assert.deepEqual(newQ.calibration,change.calibration);
    assert.deepEqual(newQ.calibration.rates.slice(2),change.before.slice(2));
  }
  const before=scenarios(beforeDir,prior,id), after=scenarios(build || beforeDir,updated,id);
  for(const [i,r] of after.entries()){
    if(r.index===0 || r.index===1){
      assert.ok(before[i].valueWon < r.valueWon);
    } else {
      assert.deepEqual(before[i],r);
    }
  }
  checks.push({id,code,method:prior.recommended,before,after});
}
console.log(JSON.stringify({mode:build?"built":"in-memory",
  count:checks.reduce((n,c)=>n+c.before.length+c.after.length,0),checks},null,1));
