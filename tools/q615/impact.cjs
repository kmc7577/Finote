// Run both immutable workers. Only the general tariff increase may change.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const { id, before, calibration } = require("./kepco.json");

const [root, site] = process.argv.slice(2);
const code = "015760";
const read = (dir, filename) => fs.readFileSync(path.join(dir, filename), "utf8");
const readJson = (dir, filename) => JSON.parse(read(dir, filename));

function run(engine, catalog) {
  const digest = catalog[code].digest;
  const input = readJson(engine, 'studies/' + code + '-' + digest + '.json');
  assert.equal(input.inputDigest, digest);
  const price = input.questions.find(q => q.id === id);
  const volume = input.questions.find(q => q.group === price.group && q.axis === "quantity");
  assert.equal(volume.base_won, price.base_won);
  let response;
  const ctx = vm.createContext({
    console, URL, structuredClone, self: { postMessage(out) {response = out;} },
    importScripts(file) {
      assert.equal(file, "../projection-core.js");
      vm.runInContext(read(engine, "projection-core.js"), ctx);
    }
  });
  vm.runInContext(read(engine, "company/" + code + ".js"), ctx);
  const scenarios = [];
  for (const vi of [2, 3]) {
    for (const pi of [2, 0, 1, 3, 4, 5, 6, 2]) {
      response = null;
      const answers = Object.fromEntries(input.questions.map(q => [q.id, 2]));
      answers[volume.id] = vi;
      answers[id] = pi;
      ctx.self.onmessage({data:{input:scenarios.length ? undefined : input, answers, choice:"default"}});
      assert.ok(response && !response.error);
      const r = response.report;
      assert.equal(r.inputDigest,digest);
      assert.equal(r.method, "pbr");
      const p = price.calibration.rates[pi], v = volume.calibration.rates[vi];
      const change = price.base_won * (p + v + p*v);
      const earnings = change * input.engineOpWon / input.engineSalesWon;
      assert.ok(Math.abs(r.answers[id].pct-100*p) < 1e-9);
      assert.ok(Math.abs(r.salesWon - input.engineSalesWon - change) < 1);
      assert.ok(Math.abs(r.opWon - input.engineOpWon - earnings) < 1);
      assert.ok(Math.abs(r.bps * r.valuation.inputs.multiple - r.valuation.value) < 1e-8);
      scenarios.push({vi, pi, status:r.answers[id].status, pct:p*100,
        salesDeltaEok:change/1e8, opDeltaEok:earnings/1e8, value:r.valuation.value});
    }
    assert.deepEqual(scenarios.at(-1),scenarios.at(-8));
  }
  return {digest, rates:price.calibration.rates, scenarios};
}
const prior = run(path.join(root, "q612/engine"),readJson(root,"q612beta/landing/lib/active-catalog.json"));
const now = run(site,require("../../landing/lib/active-catalog.json"));
assert.deepEqual(prior.rates,before);
assert.deepEqual(now.rates,calibration.rates);
assert.notEqual(prior.digest,now.digest);
for (let i=0; i<prior.scenarios.length; i++) {
  const a = prior.scenarios[i], b = now.scenarios[i];
  if ([3,4].includes(a.pi)) {
    assert.ok(b.value < a.value && b.value > now.scenarios[i-a.pi].value);
  } else assert.deepEqual(a,b);
}
console.log(JSON.stringify({prior,now},null,2));
