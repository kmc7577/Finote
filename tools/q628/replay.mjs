// Compare a pristine Q6.26 engine to a memory-only Q6.28 copy. When given a
// new engine, also require that the final combined build used the same rates.
import {readFileSync, writeFileSync} from "node:fs";
import {join} from "node:path";
import {gunzipSync} from "node:zlib";
import vm from "node:vm";
import assert from "node:assert/strict";
import {applyQ628Rates} from "../../landing/scripts/q628.mjs";
import {basis,evidence,noDirectionNote,rateSource} from "../../landing/lib/product-story.ts";
import notices from "../../landing/lib/q628-rates.json" with {type:"json"};
import changes from "./patch.json" with {type:"json"};
import active from "../../landing/lib/active-catalog.json" with {type:"json"};

const [root,folder,finalEngine] = process.argv.slice(2);
const beforeEngine = join(root,"q574/site/q626/engine");
const read = file => JSON.parse(readFileSync(file));
const oldCatalog = read(join(folder,"q626-index.json"));
const ref = JSON.parse(gunzipSync(readFileSync(join(root,"q626/independent/final-evidence.json.gz")))).evidence;
const saved = new Map(ref.map(([code,id,method,base,answers])=>[id,{code,method,base,answers}]));
assert.equal(saved.size,838);
const rows = [], changed = [], seen = new Set(), beforeMissing = [], afterMissing = [];
let checked = 0;
function near(a,b,eps=1e-6) {
  assert.ok(Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b)<=eps, a+" vs "+b);
}
function input(engine,code,digest) {
  const data = read(join(engine,"studies",code+"-"+digest+".json"));
  assert.equal(data.inputDigest,digest);
  assert.equal(data.code,code);
  return data;
}
function worker(engine,data) {
  let output,first=true;
  const ctx = vm.createContext({
    URL,structuredClone,console,self:{postMessage(o){output=o;}},
    importScripts(s){
      assert.equal(s,"../projection-core.js");
      vm.runInContext(readFileSync(join(engine,"projection-core.js"),"utf8"),ctx);
    }
  });
  vm.runInContext(readFileSync(join(engine,"company",data.code+".js"),"utf8"),ctx);
  return answers=>{
    output=null;
    ctx.self.onmessage({data:{input:first?data:undefined,answers,choice:"default"}});
    first=false;
    assert.ok(output && !output.error && !output.blocked);
    assert.equal(output.report.inputDigest,data.inputDigest);
    return output.report;
  };
}
function series(data,engine,id) {
  const active=data.questions.filter(q=>q.active),q=active.find(q=>q.id===id);
  const price=active.find(p=>p.axis==="price" && p.group===q.group);
  assert.equal(price.base_won,q.base_won);
  const held=Object.fromEntries(active.map(q=>[q.id,2])), run=worker(engine,data);
  const per=data.peerProfile.methods.per;
  const multiple=.4*per.own+.6*per.values.reduce((a,b)=>a+b,0)/per.values.length;
  const out=[];
  for (const p of [2,1,3]) {
    const start=out.length;
    for (const i of [2,0,1,3,4,5,6,2]) {
      const report=run({...held,[price.id]:p,[id]:i});
      const rate=q.calibration.rates[i],pr=price.calibration.rates[p];
      const delta=data.scale*q.base_won*(rate+pr+rate*pr);
      const gain=delta*data.engineOpWon/data.engineSalesWon;
      near(report.salesWon-data.engineSalesWon,delta,.1);
      near(report.opWon-data.engineOpWon,gain,.1);
      assert.equal(report.answers[id].status,["선택","선택","유지","선택","선택","모름","건너뛰기"][i]);
      near(report.answers[id].pct,100*rate);
      assert.equal(report.method,"per");
      const b=report.bridge;
      const eps=b.epsShares && report.commonWon!=null
        ? report.commonWon/b.epsShares : b.baseEps*report.parentWon/b.baseParentWon;
      near(report.eps,eps);
      const value=eps*multiple;
      near(report.valuation.value,value);
      out.push({i,p,rate,salesDeltaEok:delta/1e8,opDeltaEok:gain/1e8,value});
      assert.equal(Math.sign(value-out[start].value),Math.sign(rate));
      checked++;
    }
    assert.deepEqual(out[start],out.at(-1));
  }
  return out;
}
// Independently interpolate absolute declines from the extracted IR rows.
// Do not use the Python estimator or any mobile subscriber totals.
function auditHandsets() {
  const records = readFileSync(join(folder,"handsets.csv"),"utf8").trim().split(/\r?\n/).slice(1);
  for (const row of Object.values(changes)) {
    const levels = new Map();
    for (const line of records) {
      const [code,,year,total,five,other] = line.split(",");
      if (code!==row.code) continue;
      const n=total ? Number(total) : Number(five)+Number(other);
      if (levels.has(+year)) assert.equal(levels.get(+year),n);
      levels.set(+year,n);
    }
    assert.equal(levels.size,8);
    const down=[];
    for(let y=2020;y<=2025;y++) {
      const decrease=(levels.get(y-2)-levels.get(y))/levels.get(y-2);
      assert.ok(Number.isFinite(decrease));
      if (decrease>0) down.push(decrease);
    }
    assert.equal(down.length,row.calibration.review520.down.n);
    down.sort((a,b)=>a-b);
    for(const [i,prob] of [[0,.75],[1,.25]]) {
      const at=(down.length-1)*prob, left=Math.floor(at);
      const value=down[left]+(down[Math.ceil(at)]-down[left])*(at-left);
      near(value,-row.calibration.rates[i],1e-14);
    }
  }
}
auditHandsets();
for (const [code,{digest,questions}] of Object.entries(oldCatalog)) {
  const data=input(beforeEngine,code,digest);
  const snapshot=JSON.stringify(data);
  const after=applyQ628Rates(data);
  assert.equal(snapshot,JSON.stringify(data));
  assert.deepEqual(applyQ628Rates(after),after);
  const built=finalEngine ? input(finalEngine,code,active[code].digest) : after;
  const qs=data.questions.filter(q=>q.active);
  assert.equal(qs.length,questions);
  for (const q of qs) {
    const {id}=q;
    assert.ok(!seen.has(id)); seen.add(id);
    const [next]=after.questions.filter(x=>x.active && x.id===id);
    const [final]=built.questions.filter(x=>x.active && x.id===id);
    assert.deepEqual(final.calibration,next.calibration,id);
    if (!changes[id]) assert.deepEqual(next,q);
    for (const [sign,indices] of [["down",[1,0]],["up",[3,4]]]) {
      const was=indices.map(i=>!!noDirectionNote(q,i));
      const now=indices.map(i=>!!noDirectionNote(final,i));
      assert.equal(was[0],was[1]);assert.equal(now[0],now[1]);
      if (now[0]) afterMissing.push(id);
      if (!was[0]) { assert.ok(!now[0]); continue; }
      beforeMissing.push(id);
      const ref=saved.get(id);
      assert.equal(ref.code,code);
      assert.ok(ref.base>0);
      const impacts=indices.map(i=>{
        near(ref.answers[i][0],100*q.calibration.rates[i]);
        return ref.answers[i][3]/ref.base*100;
      });
      const high=impacts.some(x=>Math.abs(x)>=5);
      const attention=notices[id];
      const row={code,id,sign,method:ref.method,high,baseWon:ref.base,impacts,missing:now[0]};
      if (now[0]) {
        assert.equal(!!attention,high,id);
        if (high) {
          assert.equal(attention.direction,sign); assert.equal(attention.code,code);
          if(finalEngine) assert.equal(attention.digest,built.inputDigest);
          for(const value of [attention.check,attention.risk])
            assert.ok(value.length<=65 && value.endsWith("요."));
        }
      } else {
        assert.ok(changes[id] && !attention);
        assert.equal(sign,"down");
        for (const i of indices) {
          assert.equal(rateSource(final,i),"회사·제품 자료");
          assert.ok(basis(final,i).includes("휴대폰 가입"));
          assert.match(evidence(final,i),/Q6\.28/);
          assert.doesNotMatch(evidence(final,i),/세계은행|IT\.CEL|시장 통계/);
        }
        const before=series(data,beforeEngine,id), revised=series(built,finalEngine??beforeEngine,id);
        before.forEach((old,j)=>{
          const i=old.i;
          if(!indices.includes(i)) assert.deepEqual(old,revised[j]);
          if(old.p===2) near(old.value,ref.answers[i][4]);
        });
        row.newImpacts=indices.map(i=>100*(revised.find(x=>x.p===2&&x.i===i).value/ref.base-1));
        changed.push({id,code,before,revised});
      }
      rows.push(row);
    }
  }
}
assert.equal(seen.size,838);
assert.equal(Object.keys(notices).length,14);
assert.equal(changed.length,2);
assert.equal(beforeMissing.length,123);
assert.equal(afterMissing.length,121);
function summary(list) {
  const high=list.filter(r=>r.high);
  const companies=a=>new Set(a.map(r=>r.code)).size;
  return {companies:companies(list),directions:list.length,answers:2*list.length,
    highCompanies:companies(high),high:high.length,
    highAnswers:high.flatMap(r=>r.impacts).filter(x=>Math.abs(x)>=5).length};
}
const result={before:summary(rows),after:summary(rows.filter(r=>r.missing)),checked};
for(const name of ['before','after'])console.log(name,result[name]);
console.log("checked",checked,"built",!!finalEngine,rows.filter(r=>!r.missing));
writeFileSync(join(folder,finalEngine?"built.json":"replay.json"),JSON.stringify({result,rows,changed},null,1)+"\n");
