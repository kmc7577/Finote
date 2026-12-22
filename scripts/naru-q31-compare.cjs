'use strict';
// Run after generating landing/public/engine. Pass the extracted naru-q291 directory.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const catalog = require('../landing/q31/catalog.json');
const engine = path.resolve(__dirname, '../landing/public/engine');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const reference = process.argv[2];
if (!reference) throw Error('Usage: node scripts/naru-q31-compare.cjs <naru-q291>');
const audit = read(path.join(reference, 'checks/audit.json'));
const codes = read(path.join(reference, 'beta-ready.json')).sort();
assert.equal(codes.length, 200);
assert.deepEqual(Object.keys(catalog).sort(), codes);
const products = path.join(engine, 'products');
assert.deepEqual(fs.readdirSync(products).sort(), codes.map(code => code+'-'+catalog[code].digest+'.json'));

let response;
const self = {postMessage: message => { response = JSON.parse(JSON.stringify(message, (_, value) => {
  if (typeof value === "number") assert.ok(Number.isFinite(value));
  return value;
})); }};
const context = vm.createContext({self, console, URL, structuredClone, importScripts});
function importScripts(...files) {
  for (const file of files)
    vm.runInContext(fs.readFileSync(path.join(engine, file), 'utf8'), context, {filename:file});
}
importScripts('projection-worker.js');
function project(data) {
  response = undefined;
  self.onmessage({data});
  assert.ok(response && !response.error, response?.error);
  return response;
}

const ids = 'pbr per per-normal peg ev-ebitda ev-ebit ev-sales psr dcf fcfe reverse-dcf rim ddm sotp nav pffo'.split(' ').sort();
const states = {};
let questions = 0, answers = 0, methods = 0, pairs = 0, joint = 0;
const inputs = codes.map(code => {
  const name = code+'-'+catalog[code].digest+'.json';
  const input = read(path.join(products, name));
  assert.deepEqual(input, read(path.join(__dirname, '../landing/q31', code+'.json')));
  return input;
});
for (const input of inputs) {
  const {code} = input;
  const ref = audit[code];
  const base = project({input, answers:{}});
  assert.deepEqual(base.methods.map(m => m.id).sort(), ids);
  assert.deepEqual(ref.matrix.map(m => m.id).sort(), ids);
  for (const {usable, ...m} of base.methods) {
    assert.deepEqual(m, ref.matrix.find(x => x.id === m.id));
    assert.equal(usable, m.ready && m.unit === '원' && !m.referenceOnly && ['추천','사용 가능'].includes(m.state));
    states[m.state] = (states[m.state] || 0) + 1;
    methods++;
  }
  assert.deepEqual(base.report, ref.report);
  const check = (r, expected) => {
    assert.equal(r.method, input.recommended);
    assert.equal(r.valuation.value, expected.value);
    assert.equal(r.valuation.state, expected.methodState);
    assert.deepEqual(r.valuation.inputs, expected.inputs);
    assert.deepEqual([r.salesWon,r.opWon,r.netWon,r.commonWon,r.eps,r.bps], expected.metrics);
    assert.equal(r.pretaxWon, expected.pretaxWon);
    assert.equal(r.parentWon, expected.parentWon);
  };
  check(base.report, ref.base);
  assert.deepEqual(input.questions.map(q => q.id).sort(), Object.keys(ref.answers).sort());
  for (const {id} of input.questions) {
    questions++;
    assert.equal(ref.answers[id].length, 7);
    for (const [index, expected] of ref.answers[id].entries()) {
      const {report, effects} = project({answers:{[id]:index}});
      check(report, expected);
      assert.deepEqual(report.answers[id], {
        index, status:['선택','선택','유지','선택','선택','모름','건너뛰기'][index],
        pct:[-10,-5,0,5,10,0,0][index]
      }, id);
      if (expected.effect) assert.deepEqual(effects.find(e => e.id === id), expected.effect);
      answers++;
    }
  }
  for (const [i, index] of [1, 3].entries()) {
    const all = Object.fromEntries(input.questions.map(q => [q.id, index]));
    check(project({answers:all}).report, ref.joint[i]);
    joint++;
  }
  for (const {ids:[first, second], delta, firstImpact} of ref.pairs) {
    const {report, effects} = project({answers:{[first]:3, [second]:3}});
    assert.deepEqual(effects.find(e => e.id === first), firstImpact);
    assert.equal(report.businesses.find(b => b.name === input.questions.find(q => q.id === first).group).delta, delta);
    pairs++;
  }
  assert.deepEqual(project({answers:{}}).report, ref.report);
}
assert.equal(pairs, 363);
assert.equal(joint, 400);
assert.equal(questions, 970);
assert.equal(answers, 6790);
assert.equal(methods, 3200);
console.log({companies:codes.length, questions, answers, methods, states, pairs, joint});
