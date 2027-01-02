"""Run the Q5.8 patch in isolation against the prior study and an independent forecast."""
import json
from subprocess import check_output
import sys

from finance_check import ROOT, read

sys.path.insert(0, str(ROOT / "tools/q4verify"))
from verify import build, close, TOL

WORKER = r"""
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const {reviewed} = require('./landing/scripts/reviewed.mjs');
const {productStory} = require('./landing/lib/product-story.ts');
const patch = require('./tools/q512/finance.json');
const old = JSON.parse(fs.readFileSync(0, 'utf8'));
const input = reviewed(old, [patch]);
const read = file => fs.readFileSync('landing/out/engine/' + file, 'utf8');
let result;
const ctx = vm.createContext({
  URL, console, structuredClone, self: {postMessage:r => result=r},
  importScripts: () => vm.runInContext(read('projection-core.js'), ctx)
});
vm.runInContext(read('company/' + input.code + '.js'), ctx);
function run(data) {
  ctx.self.onmessage({data});
  assert(!result.error, result.error);
  const story = productStory(input, result);
  assert.deepEqual(Array.from(story.groups).flatMap(g => g.rows.map(q => q.id)).sort(),
                   input.questions.map(q => q.id).sort());
  const {salesWon,opWon,netWon,commonWon,eps,bps,valuation} = result.report;
  return {salesWon,opWon,netWon,commonWon,eps,bps,value:valuation.value};
}
const base=run({input});
const cases=[];
for (const q of input.questions) {
  for (const k of q.choices.keys()) {
    const answers = {[q.id]:k};
    const report = run({answers});
    if([2,5,6].includes(k)) assert.deepEqual(report, base);
    cases.push({answers,report});
    assert.deepEqual(run({answers:{}}), base);
  }
  const price = input.questions.find(x => x.group === q.group && x.axis === 'price');
  if(price && q.axis === 'quantity'){
    const answers = {[q.id]:3, [price.id]:1};
    cases.push({answers,report:run({answers})});
  }
}
const answers = Object.fromEntries(input.questions.map(q => [q.id, q.axis === 'quantity' ? 3 : 1]));
cases.push({answers,report:run({answers})});
console.log(JSON.stringify({input,cases}));
"""


def verify_worker():
    engine = ROOT / "landing/out/engine"
    catalog = read(ROOT / "landing/lib/q55-catalog.json")
    for code in read(ROOT / "tools/q512/finance.json"):
        old = engine / "studies" / (code + "-" + catalog[code]["digest"] + ".json")
        out = json.loads(check_output(["node", "-e", WORKER], cwd=ROOT, input=old.read_bytes()))
        data = out["input"]
        oracle = build(engine, data, {})
        rates = {q["id"]: q["calibration"]["rates"] for q in data["questions"]}
        for case in out["cases"]:
            answers = case["answers"]
            expected = oracle({qid: rates[qid][k] for qid, k in answers.items()})
            for field, value in case["report"].items():
                assert close(value, expected[field], TOL[field]), (code, answers, field, value, expected[field])
        print(code, len(rates), "문항", len(out["cases"]), "건 일치")


if __name__ == "__main__":
    verify_worker()
