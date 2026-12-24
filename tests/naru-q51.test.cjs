'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {estimate,ratesFor} = require('../tools/q51/widths.cjs');
const {original,worker} = require('../tools/q51/worker.cjs');
const {variant} = require('../tools/q51/pilot.cjs');
const observations = changes => changes.map((v,i)=>[12*(2001+i),v]);

test('Annual windows count overlap separately and never invent a same-sign sample',()=>{
  const rows=observations([.1,.2,.3,.4,.5,.6,.7]);
  const r=estimate(rows,24);
  assert.deepEqual([r.n,r.observations,r.up,r.disjointUp,r.down,r.disjointDown],[3,7,7,3,0,0]);
  assert.deepEqual(r.pooled,[-1]);
  assert.deepEqual(r.values.slice(2),[.25,.55]);
  assert.equal(estimate(rows.slice(1),24),null);
  assert.equal(estimate(observations(Array(12).fill(0)),15),null);
  assert.equal(estimate(observations(Array(12).fill(.1)),15),null);
  assert.throws(()=>estimate([...rows,rows.at(-1)],24));
  assert.throws(()=>estimate(observations([.1,-1]),24));
  assert.throws(()=>estimate(rows,12));
  assert.throws(()=>ratesFor([-.1,-.01,1e-10,.2]));
});
test('Worker uses separate pilot IDs and rejects old answers. No peer file means no substitute multiple',()=>{
  const run=worker();
  for(const code of ['005930','271560']) {
    const saved=original(code);
    const input=variant(code,'pilot');
    assert.notEqual(input.inputDigest,saved.inputDigest);
    assert.equal(input.experiment.publishable,false);
    assert.throws(()=>run({input,answers:{[saved.questions[0].id]:3}}));
    const base=run({input}).report;
    assert.equal(base.valuation.value,null);
    const answers=Object.fromEntries(input.questions.map(q=>[q.id,3]));
    const result=run({answers}).report;
    assert.ok(result.salesWon>base.salesWon);
    assert.equal(run({answers:{}}).report.salesWon,base.salesWon);
    assert.deepEqual(original(code),saved);
  }
  assert.throws(()=>variant('035420','pilot'));
});
test('Memory uses distinct bit and price changes and leaves extreme movements visible',()=>{
  const input=variant('005930','pilot');
  const [volume,price]=input.questions.slice(2,4);
  assert.deepEqual(price.calibration.rates,[-.4670826,-.1820238,0,.0471206,.4455902,0,0]);
  const r=worker()({input,answers:{[volume.id]:4,[price.id]:4}}).report;
  const step=r.businesses.find(x=>x.name==='메모리');
  assert.ok(Math.abs(step.delta-373457431000000*(1.4798464*1.4455902-1))<1);
  assert.ok(step.delta>step.amount);
});
test('Orion uses one volume and one price. Rounding alone separates equal responses',()=>{
  const old=variant('271560','rolling'), fresh=variant('271560','pilot');
  assert.deepEqual(fresh.questions.map(q=>q.driver_key),['volume','price']);
  for (let i=0;i<7;i++){
    const control=old.questions.slice(0,3).reduce((p,q)=>p*(1+q.calibration.rates[i]),1);
    assert.ok(Math.abs(control-1-fresh.questions[0].calibration.rates[i])<3e-7);
  }
  assert.equal(fresh.questions[1].calibration.down,0);
  assert.deepEqual(fresh.questions[1].calibration.pooled,[-1]);
});
