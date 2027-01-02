// node --test tests/naru-valuation-details.test.cjs
// For the full catalog, build the engine first or point NARU_Q532_ENGINE
// at its directory. All sessions and answers stay in memory.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const {valueBridge, valuationDate, shareBasis} = require("../landing/lib/value-bridge.ts");

test("Q5.93 · 할인 기준일과 전망 결산일을 구분한다", () => {
  const input={engineEnd:"2026-09-30",target_period:"2027년 연간"};
  for (const id of ["dcf","fcfe","rim","ddm"])
    assert.equal(valuationDate(input,id),"2026.09.30 기준");
  for (const id of ["pbr","per","per-normal","nav"])
    assert.equal(valuationDate(input,id),"2027.12.31 기준");
  assert.equal(valuationDate({...input,target_period:"2027년 6월 결산"},"nav"),"2027.06.30 기준");
  assert.equal(valuationDate({target_period:"다음 결산"},"pbr"),"다음 결산 기준");
});

test("Q5.93 · 과거 기록의 누락된 주식 수나 부채 가정을 추정하지 않는다", () => {
  const r={method:"dcf",valuation:{value:1000,inputs:{debt:1},steps:[]}};
  const bridge=valueBridge({engineEnd:"2025-12-31"},r);
  assert.equal(bridge.result,"1,000원");
  assert.deepEqual(shareBasis(r),{earnings:"",book:""});
  assert.doesNotMatch(JSON.stringify(bridge),/상한|NaN|undefined/);
});

const engine=process.env.NARU_Q532_ENGINE || path.resolve(__dirname,"../landing/public/engine");
const noBuild=!process.env.NARU_Q532_ENGINE && !fs.existsSync(path.join(engine,"projection-core.js"));
test("Q5.93 · 200개사 16개 기법의 결과와 계산 설명을 대조한다",
  {skip:noBuild && "로컬 워커 빌드가 필요해요."},t=>{
  const catalog=require("../landing/lib/active-catalog.json");
  const read=(...files)=>fs.readFileSync(path.join(engine,...files),"utf8");
  const core=new vm.Script(read("projection-core.js"));
  const unique=new Set(), debt=[], differences=[];
  const count={available:0,dcf:0,fcfe:0,rim:0,states:{}};
  for (const [code,{digest}] of Object.entries(catalog)) {
    const input=JSON.parse(read("studies",code+"-"+digest+".json"));
    assert.equal(input.inputDigest,digest);
    let result;
    const cx=vm.createContext({console,URL,structuredClone,self:{postMessage:r=>{result=r;}},
      importScripts(file){assert.equal(file,"../projection-core.js");core.runInContext(cx);}});
    vm.runInContext(read("company",code+".js"),cx);
    function run(data) {
      result=null;
      cx.self.onmessage({data:{explain:true,...data}});
      assert.ok(result && !result.error,code+" "+(result?.error||"결과 없음"));
      return result;
    }
    const {methods}=run({input});
    assert.equal(methods.length,16,code);
    for (const m of methods) {
      const key=code+"/"+m.id;
      assert.ok(!unique.has(key),key);
      unique.add(key);
      assert.ok(m.state,key);
      count.states[m.state]=(count.states[m.state]??0)+1;
      if (!m.usable) continue;
      count.available++;
      const {report:r,blocked}=run({method:m.id});
      const v=r.valuation, bridge=valueBridge(input,r);
      assert.ok(!blocked && Number.isFinite(v.value) && bridge.available && bridge.rows.length,key);
      assert.equal(v.unit,"원",key);
      assert.equal(v.value,m.value,key);
      assert.equal(valuationDate(input,m.id),
        (["dcf","fcfe","ddm","rim"].includes(m.id)?r.bridge.start:r.bridge.end).replaceAll("-",".")+" 기준",key);
      if (m.id==="dcf" || m.id==="fcfe") {
        count[m.id]++;
        const {periods,flows,r:rate}=v.inputs;
        assert.equal(v.cashTimeline.length,periods.length,key);
        let months=0, sum=0;
        v.cashTimeline.forEach(({cash,present},i)=>{
          assert.equal(cash,flows[i],key);
          months+=periods[i];
          const expected=flows[i]/Math.pow(1+rate/100,months/12);
          assert.ok(Math.abs(expected-present)<1e-6,key);
          sum+=expected;
        });
        const total=v.steps.find(([s])=>s==="예상 기간의 현재가치")[1];
        assert.ok(Math.abs(sum-total)<1e-6,key);
        if (v.debtRange) {
          debt.push(code);
          const {min,max,spread,valueAtMin}=v.debtRange;
          assert.equal(m.id,"dcf");
          assert.equal(max,v.inputs.debt,key);
          assert.ok(spread<=.05 && min<=max,key);
          assert.ok(Math.abs(valueAtMin-v.value-(max-min)*1e8/v.inputs.shares)<.001,key);
          assert.match(JSON.stringify(bridge),/상한 가정/);
        } else assert.doesNotMatch(JSON.stringify(bridge),/상한 가정/);
      }
      if (m.id==="rim") {
        count.rim++;
        if (Math.abs(r.eps-v.inputs.epsList.at(-1))>.5) {
          differences.push(code);
          assert.ok(shareBasis(r).earnings && bridge.notes.some(s=>s.includes("실적표")),key);
        }
      }
    }
    if (code==="005930") {
      const answers=Object.fromEntries(input.questions.filter(q=>q.active).map(q=>[q.id,3]));
      const detail=method=>valueBridge(input,run({answers,choice:"skip",method}).report);
      const dcf=detail("dcf");
      assert.equal(dcf.result,"459,098원");
      for (const amount of ["47.32조 원","190.8조 원","238.12조 원"])
        assert.ok(dcf.rows.some(row=>row.amount===amount),amount);
      assert.match(JSON.stringify(detail("rim")),/41,044.67원 · 1,502.84원/);
      assert.match(JSON.stringify(detail("ddm")),/보통주 한 주 배당.*1,446원/);
    }
  }
  assert.equal(unique.size,3200);
  assert.deepEqual(debt.sort(),["006910","031980","050960"]);
  assert.equal(differences.length,9);
  t.diagnostic(JSON.stringify({combinations:unique.size,...count,debt,differences}));
});
