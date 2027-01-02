// Node 24. Use a trusted local product build and synthetic inputs only.
const assert = require("node:assert/strict");
const test = require("node:test");
const { catalog, load } = require("../q626/workers.cjs");
const { reportStory } = require("../../landing/lib/report-story.ts");
const { reportThesis } = require("../../landing/lib/report-thesis.ts");
const { reviewedCheck } = require("../../landing/lib/q631-checks.ts");
const reviews = require("../../landing/lib/q628-rates.json");
const engine = process.env.NARU_Q532_ENGINE;

test("방향별 확인 사항은 해당 문항·자료 버전·방향에만 표시해요", () => {
  assert.equal(Object.keys(reviews).length, 14);
  for (const [id, row] of Object.entries(reviews)) {
    const input = { code:row.code, inputDigest:catalog[row.code].digest };
    assert.equal(input.inputDigest, row.digest);
    for (const index of [0, 1, 2, 3, 4, 5, 6, null]) {
      const report = { answers:{ [id]:{ index, pct:index == null || index > 4 ? 0 : index - 2 } } };
      const question = { id, product:"가상 제품", driver:"판매량" };
      const item = reviewedCheck(input, report, question);
      const match = (row.direction === "down" ? [0,1] : [3,4]).includes(index);
      assert.equal(!!item, match, id);
      if (match) {
        assert.equal(item.risk, row.risk);
        assert.equal(item.next, row.check);
      }
      assert.equal(reviewedCheck({...input, inputDigest:"prior"},report,question), undefined);
      assert.equal(reviewedCheck({...input, code:"000000"},report,question), undefined);
    }
  }
});

test("현재 워커의 사업별 변화, 미결 응답, 위험과 확인 사항을 대조해요", {skip:!engine}, t => {
  const get = load(engine);
  let companies = 0, checks = 0, groups = 0;
  for (const code of Object.keys(catalog)) {
    const { input, ids, run } = get(code);
    const choice = input.peerProfile?.peers[0] ?? "skip";
    const inspect = picks => {
      const answers = Object.fromEntries(ids.map((id,i)=>[id,picks[i%picks.length]]));
      const output = run(answers, choice, undefined, true);
      const snapshot = JSON.stringify(output);
      const thesis = reportThesis(input, output, reportStory(input, output));
      assert.equal(JSON.stringify(output), snapshot);
      assert.doesNotMatch(JSON.stringify(thesis),/NaN|undefined|Infinity/);
      return {output, thesis};
    };
    const { output, thesis } = inspect([3,1]);
    const { report, base } = output;
    const businesses = report.businesses;
    assert.ok(thesis.next && thesis.risk && thesis.forecast, code);
    assert.equal(thesis.outlook.rows.length, businesses.length);
    for (const [data, metric] of [["delta","salesWon"],["opDelta","opWon"]]) {
      const sum = businesses.reduce((v,g)=>v+g[data],0);
      assert.ok(Math.abs(base[metric] + sum - report[metric]) < 10, code);
    }
    businesses.forEach((group,i) => {
      const row = thesis.outlook.rows[i];
      for(const q of input.questions.filter(q=>q.active && q.group===group.name)){
        assert.ok(row.answers.includes(q.choices[report.answers[q.id].index]));
      }
      assert.ok(row.sales && row.profit);
      groups++;
    });
    const idsToCheck = ids.filter(id => reviews[id]);
    if (idsToCheck.length) {
      const down = inspect(ids.map(id=>reviews[id]?1:2)).thesis;
      const lines = [down,...down.extra];
      for(const id of idsToCheck){
        const row = reviews[id];
        assert.equal(lines.filter(x=>x.next===row.check && x.risk===row.risk).length,1,id);
        checks++;
      }
    }
    if (code === "005930" || code === "271560") {
      assert.match(thesis.forecast, /판매량은 (조금 )?늘고, 평균 판매가격은 (조금 )?내릴 걸로 봤어요/);
      const pending = inspect([5,6]).thesis;
      assert.equal(pending.risk,"");
      assert.equal(pending.forecast,"");
      assert.equal(pending.extra.length,0);
      assert.match(pending.outlook.rows[0].answers,/모름.*건너뛰기/);
      const held = inspect([6,2]).thesis;
      assert.equal(held.focusId,ids[1]);
      assert.ok(held.risk);
      assert.equal(held.extra.length,0);
    }
    companies++;
  }
  assert.equal(companies,200);
  assert.equal(checks,Object.keys(reviews).length);
  t.diagnostic(JSON.stringify({companies,groups,checks}));
});
