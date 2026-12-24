'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const {variant} = require('./pilot.cjs');
const {worker} = require('./worker.cjs');

function compare(profiles, experiment = {}) {
  const create = experiment.variant ?? variant;
  const run = worker();
  const result = [];
  for (const code of ['005930','271560']) {
    const stages = [];
    const modes = experiment.modes?.(code) ?? ['old','rolling','pilot'];
    for (const mode of modes) {
      const input = create(code,mode,profiles);
      const {questions} = input;
      const cases = [];
      const full = index => Object.fromEntries(questions.map(q=>[q.id,index]));
      function scenario(name, answers, choice='default', method) {
        const {report:r, methods, effects, blocked} = run({input, answers, choice, method});
        assert.equal(r.inputDigest,input.inputDigest);
        assert.equal(r.method,method??input.recommended);
        assert.equal(methods.length,16);
        assert.equal(new Set(methods.map(m=>m.id)).size,16);
        for (const m of methods) {
          if (m.usable) assert(Number.isFinite(m.value));
          else assert(m.reason);
        }
        const {salesWon,opWon,pretaxWon,netWon,parentWon,commonWon,eps,bps} = r;
        const performance = {salesWon,opWon,pretaxWon,netWon,parentWon,commonWon,eps,bps};
        for (const q of questions) {
          const i = answers[q.id] ?? null;
          const a = r.answers[q.id];
          assert.equal(a.index,i);
          assert.equal(a.status,i===null?'미응답':({2:'유지',5:'모름',6:'건너뛰기'}[i]||'선택'));
          assert.equal(a.pct,i===null ? 0 : 100*q.calibration.rates[i]);
        }
        const value = r.valuation.value;
        assert.equal(value,methods.find(m=>m.id===r.method).usable ?
          methods.find(m=>m.id===r.method).value : null);
        if (profiles && !method) assert(Number.isFinite(value));
        const row = {name, answers, choice, method:r.method, performance, value, blocked,
          response:r.answers, businesses:r.businesses, effects,
          methods:methods.map(({id,value,usable,state,reason})=>({id,value,usable,state,reason}))};
        cases.push(row);
        return row;
      }
      const base = scenario('base',{});
      for (const q of questions) {
        for (let i=0;i<7;i++) {
          const row = scenario(q.id+'/'+i,{[q.id]:i});
          if ([2,5,6].includes(i)) {
            assert.deepEqual(row.performance,base.performance);
            assert.equal(row.value,base.value);
          }
        }
      }
      for (let i=0;i<7;i++) scenario('all/'+i,full(i));
      const mixed = Object.fromEntries(questions.map(q=>[q.id,q.axis==='quantity'?3:1]));
      const main = scenario('mixed',mixed);
      if (questions.length===4 && code==='271560')
        scenario('divergent',Object.fromEntries(questions.map((q,j)=>[q.id,[4,0,2,3][j]])));
      if (profiles) {
        for(const peer of input.peerProfile.peers) {
          const pick = scenario('peer/'+peer,full(3),peer);
          assert.deepEqual(pick.performance,cases.find(x=>x.name==='all/3').performance);
        }
      }
      for (const {id} of main.methods) {
        const change = scenario('method/'+id,mixed,'default',id);
        assert.deepEqual(change.performance,main.performance);
        const m=main.methods.find(x=>x.id===id);
        assert.equal(change.value,m.usable?m.value:null);
      }
      const restored = run({answers:mixed}).report;
      assert.equal(restored.valuation.value,main.value);
      assert.equal(run({answers:{}}).report.valuation.value,base.value);
      if (questions[0].oldIds) assert.throws(()=>run({answers:{[questions[0].oldIds[0]]:3}}));
      stages.push({code,mode,engine:input.modelVersion,digest:input.inputDigest,
        questions:questions.map(q=>({id:q.id,oldIds:q.oldIds??[q.id],axis:q.axis,group:q.group,
          question:q.question,lead:q.lead,scope:q.scope,base:q.base_won,calibration:q.calibration})),cases});
    }
    assert.equal(new Set(stages.map(x=>x.digest)).size,modes.length);
    for(const s of stages.slice(1)) {
      assert.deepEqual(s.cases[0].performance,stages[0].cases[0].performance);
      assert.equal(s.cases[0].value,stages[0].cases[0].value);
    }
    result.push(...stages);
  }
  return {study:experiment.study??'Q5.1',publishable:false,profiles:!!profiles,result};
}
if (require.main===module) {
  const profiles = process.env.NARU_PEERS_FILE;
  const report = compare(profiles ? JSON.parse(fs.readFileSync(profiles,'utf8')) : null);
  console.log(JSON.stringify(report));
}
module.exports = {compare};
