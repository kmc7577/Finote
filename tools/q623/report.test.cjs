// Synthetic choices only. The integration check reads the local worker used by the PDF.
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { reportStory } = require("../../landing/lib/report-story.ts");
const { reportThesis, answerScenario } = require("../../landing/lib/report-thesis.ts");
const { noDirectionNote } = require("../../landing/lib/product-story.ts");
const catalog = require("../../landing/lib/active-catalog.json");

test("반올림 전에 기준을 가로지르는 보기만 고르고 모름·건너뛰기는 빼요", () => {
  const input = {questions: ["a", "b", "c", "d"].map(id => ({id, active:true}))};
  const out = {
    base: {valuation:{value:100}},
    report: {valuation:{value:100.2}, answers:{a:{index:3}, b:{index:0}, c:{index:5}, d:{index:6}}},
  };
  const a = {id:"a", values:[97, 98, 100, 100.2, 103]};
  const b = {id:"b", values:[100.2, 99.9, 99.8, 99.5, 99]};
  const rows = [a, b, {id:"c", values:a.values}, {id:"d", values:b.values}];
  const x = answerScenario(input, out, rows, "a");
  assert.equal(x.q.id, "b");
  assert.equal(x.after, 99.9);
  assert.equal(x.steps, 1);
  assert.equal(x.crosses, true);
  // A missing alternative or a different run's numbers cannot support a diagram.
  assert.equal(answerScenario(input, out, [{...a, values:[97, null, 100, 100.2, 103]}], "a"), undefined);
  assert.equal(answerScenario(input, out, [{...a, values:[97, 98, 100, 101, 103]}], "a"), undefined);
  assert.equal(answerScenario(input, out, rows.slice(2), "c"), undefined);
  assert.equal(answerScenario(input, {...out, blocked:"자료 부족"}, rows, "a"), undefined);
});

const engine = process.env.NARU_Q532_ENGINE;
test("회사별 표지와 가정한 답의 예상 한 주 가치를 워커에 한 번 더 대입해 대조해요",
  {skip:!engine}, t => {
    const read = (...parts) => fs.readFileSync(path.join(engine,...parts),"utf8");
    const shared = new vm.Script(read("projection-core.js"));
    const stats = {companies:0, scenarios:0, crossings:0, noSample:0, deferred:0};
    for (const [code, {digest, questions}] of Object.entries(catalog)) {
      const input = JSON.parse(read("studies",code+"-"+digest+".json"));
      assert.equal(input.inputDigest,digest);
      const qs = input.questions.filter(q => q.active);
      assert.equal(qs.length, questions);
      let message;
      const cx = vm.createContext({console, URL, structuredClone, self:{postMessage:m=>{message=m}},
        importScripts(f){assert.equal(f,"../projection-core.js"); shared.runInContext(cx)}});
      vm.runInContext(read("company",code+".js"),cx);
      function run(data) {
        message = null;
        cx.self.onmessage({data});
        assert.ok(message && !message.error, message?.error);
        return message;
      }
      run({input});
      const choice = input.peerProfile?.peers[0] ?? "skip";
      function inspect(indices) {
        const answers = Object.fromEntries(qs.map((q,i)=>[q.id,indices[i%indices.length]]));
        const out = run({answers,choice,explain:true});
        const story = reportStory(input,out);
        const text = reportThesis(input,out,story);
        const rows = run({answers,choice,sensitivity:true}).sensitivity;
        const x = answerScenario(input,out,rows,story.focusId);
        assert.doesNotMatch(JSON.stringify(text),/undefined|NaN|Infinity/);
        return {out, story, text, rows, x, answers};
      }
      const {out,story,text,x,answers,rows} = inspect([3,1]);
      stats.companies++;
      const q = qs.find(q=>q.id===story.focusId);
      const pair = qs.filter(item=>item.group===q.group);
      for (const item of pair) assert.ok(text.claim.includes(item.choices[answers[item.id]]), code);
      assert.equal(!!text.evidenceGap,pair.some(item=>noDirectionNote(item,answers[item.id])!==""));
      if (text.evidenceGap) stats.noSample++;
      const start = out.base.valuation.value, value = out.report.valuation.value;
      if (x) {
        const revised = run({choice,answers:{...answers,[x.q.id]:x.index},method:out.report.method});
        assert.equal(revised.report.valuation.value,x.after,code);
        assert.equal(x.values[x.pick],value);
        assert.deepEqual(revised.report.comparison?.peers,out.report.comparison?.peers);
        const reversals = rows.filter(r=>r.values.every(Number.isFinite)).flatMap(r=>r.values.flatMap((v,i)=>
          (start>value && v>start)||(start<value && v<start)?[Math.abs(i-answers[r.id])]:[]));
        assert.equal(x.crosses, reversals.length>0);
        if (x.crosses) {
          stats.crossings++;
          assert.equal(x.steps,Math.min(...reversals));
        }
        stats.scenarios++;
      }
      if (code==="005930") {
        assert.match(text.result,/SK하이닉스/);
        assert.match(text.next,/반도체 실적 발표/);
        assert.equal(x.q.id, qs[3].id);
        assert.equal(x.index,0);
        assert.ok(x.after<start && start<value);
        const memory = out.report.businesses.find(b=>b.name==="메모리");
        const quantity = qs[2].calibration.rates[3], price = qs[3].calibration.rates[1];
        assert.ok(Math.abs(memory.delta-memory.amount*((1+quantity)*(1+price)-1))<1);
        const c = out.report.comparison;
        const [first,second] = c.peers.map(p=>p.multiple);
        const initial = c.own*0.4+(first+second)*0.3;
        const final = c.own*0.4+first*0.4+second*0.2;
        assert.ok(Math.abs(initial*out.base.bps-start)<0.001);
        assert.ok(Math.abs(initial*out.report.bps-c.previous)<0.001);
        assert.ok(Math.abs(final*out.report.bps-value)<0.001);
        const repriced = run({answers:{...answers,[qs[3].id]:0},choice});
        assert.ok(Math.abs(final*repriced.report.bps-x.after)<0.001);
      }
      if (code==="271560") {
        assert.match(text.evidenceGap,/평균 판매가격/);
        assert.match(text.next,/오리온 사업보고서/);
        assert.ok(inspect([2,1]).text.note);
        assert.equal(inspect([2,3]).text.note, "");
      }
      const pending = inspect([5,6]);
      assert.equal(pending.x, undefined);
      assert.equal(pending.text.claim,"");
      assert.equal(pending.text.evidenceGap,"");
      stats.deferred++;
    }
    assert.equal(stats.companies,200);
    t.diagnostic(JSON.stringify(stats));
  });
