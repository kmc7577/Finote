'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {variant,group,compare} = require('../tools/q52/pilot.cjs');
const {variant:prior} = require('../tools/q51/pilot.cjs');
const evidence = require('../tools/q52/issuer.json');

test('issuer data stay in a separate research model with new answer keys',()=>{
  for (const code of Object.keys(evidence)) {
    const original = prior(code,'pilot');
    const x = variant(code,'issuer');
    assert.equal(x.experiment.publishable,false);
    assert.equal(x.experiment.previous,original.inputDigest);
    assert.notEqual(x.inputDigest,original.inputDigest);
    assert.deepEqual(prior(code,'pilot'),original);
    assert.deepEqual(x.questions.map(q=>q.previousId),original.questions.map(q=>q.id));
    for (const q of x.questions) {
      assert.match(q.id,/-Q52-/);
      const r = q.calibration.rates;
      assert.ok(r[0]>-1 && r[0]<r[1] && r[1]<0 && 0<r[3] && r[3]<r[4]);
      assert.deepEqual([r[2],r[5],r[6]],[0,0,0]);
    }
  }
});

test('overlap does not create independent support and ties cannot split levels',()=>{
  const h = evidence['005930'];
  assert.equal(h.sources.length,16);
  assert.equal(h.moves.length,8);
  const up = group(h,'quantity',1);
  assert.equal(up.observations,3);
  assert.equal(up.disjoint,1);
  assert.deepEqual(up.pair,[.0221632,.0466077]);
  assert.equal(group({...h,moves:h.moves.slice(0,-1)},'quantity',1).pair,null);
  assert.equal(group({...h,moves:h.moves.map(m=>({...m,quantity:.01}))},'quantity',1).pair,null);
  assert.deepEqual(variant('005930','issuer').questions.slice(2).map(q=>q.calibration),
    prior('005930','pilot').questions.slice(2).map(q=>q.calibration));
});

test('domestic basis changes once and no extrapolation of scarce declines',()=>{
  const h = evidence['271560'];
  assert.deepEqual(h.revised,[2022]);
  const p = prior('271560','pilot');
  const x = variant('271560','issuer');
  const control = variant('271560','scope');
  assert.equal(x.engineSalesWon,p.engineSalesWon);
  x.questions.forEach((q,i)=>{
    assert.equal(q.base_won,530712923363);
    assert.equal(control.questions[i].base_won,q.base_won);
    assert.deepEqual(control.questions[i].calibration.rates,p.questions[i].calibration.rates);
    assert.equal(q.calibration.down.observations,i);
    assert.equal(q.calibration.down.source,'Q5.1-control');
    assert.deepEqual(q.calibration.rates.slice(0,2),p.questions[i].calibration.rates.slice(0,2));
    assert.ok(q.calibration.up.disjoint<3);
  });
  assert.ok(h.moves.every(m=>Math.abs((1+m.quantity)*(1+m.price)-(1+m.net))<1e-12));
});

test('the actual worker isolates scope, applies P times Q and restores the original basis',()=>{
  const report = compare(null);
  assert.equal(report.profiles,false);
  for (const s of report.result.filter(s=>s.mode==='issuer')) {
    const r = s.cases.find(c=>c.name==='all/3');
    assert.equal(r.joint.matches,s.code==='005930'?0:4);
    assert.equal(s.cases.find(c=>c.name==='all/5').joint,undefined);
    const [v,p] = s.questions;
    const delta = v.base*((1+v.calibration.rates[3])*(1+p.calibration.rates[3])-1);
    assert.ok(Math.abs(delta-r.businesses[0].delta)<1);
    if (s.code==='271560') assert.ok(Math.abs(r.performance.salesWon-s.cases[0].performance.salesWon-delta)<1);
    assert.equal(s.cases.filter(c=>c.name.startsWith('method/')).length,16);
  }
});
