'use strict';
// Node 24. Supply a trusted local engine. Print aggregate results only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { gunzipSync } = require('node:zlib');
const { peerOptions, peerExplanation } = require('../../landing/lib/peer-explanation.ts');
const { peerSummary } = require('../../landing/lib/report-types.ts');
const active = require('../../landing/lib/active-catalog.json');
const dir = path.resolve(process.argv[2] || 'landing/out/engine');
const read = file => fs.readFileSync(path.join(dir, file), 'utf8');
const core = new vm.Script(read('projection-core.js'));
const baseline = process.argv[3];
const catalog = baseline ? {...active,...require('../../landing/lib/q618-catalog.json')} : active;
const records = new Map(), examples = new Map();
if (baseline) {
  const load = file => fs.readFileSync(path.join(baseline, file));
  const old = JSON.parse(gunzipSync(load('final-evidence.json.gz')));
  for (const [code, mode, id, ...values] of old.peerEvidence) records.set([code, mode, id].join('/'), values);
  for (const item of JSON.parse(load('explain.json')).choices) examples.set(item.code+'/'+item.choice, item);
  assert.equal(records.size, 926);
  assert.equal(examples.size, 463);
}

const results = { companies: 0, methods: {}, choices: 0, reviewedCopy: 0, checked: 0, neutral: 0, switches: 0,
  aboveMean: 0, belowMean: 0, oppositeToOwn: 0, oppositeToBlend: 0, totalReversed: 0, subWon: 0,
  shortHistory: 0, oneMonth: 0, referenceRows: 0, referenceExamples: 0 };
const near = (a,b) => assert(Number.isFinite(a) && Number.isFinite(b) &&
  Math.abs(a-b) < 1e-7 + Math.abs(b)*1e-12, a+' vs '+b);
const times = x => x.toLocaleString('ko-KR',{maximumFractionDigits:4})+'배';
const metrics = {pbr:'한 주당 순자산', per:'한 주당 이익', 'per-normal':'평소 한 주당 이익'};

function forecastMetric(r) {
  const b = r.bridge;
  if (r.method === 'pbr') return (b.startWon + b.issueWon + b.interimWon + b.targetWon - b.knownWon - b.estimatedWon) / b.endShares;
  if (r.method === 'per') return b.epsShares && r.commonWon != null
    ? r.commonWon / b.epsShares : b.baseEps * r.parentWon / b.baseParentWon;
  assert.equal(r.method, 'per-normal');
  const { earnings, shares } = r.valuation.inputs;
  const sorted = [...earnings].sort((a,b) => a-b), j = (sorted.length-1)/2;
  return (sorted[Math.floor(j)] + sorted[Math.ceil(j)]) * 5e7 / shares;
}

for (const [code, {digest}] of Object.entries(catalog)) {
  const input = JSON.parse(read('studies/'+code+'-'+digest+'.json'));
  assert.equal(input.inputDigest, digest);
  assert.equal(input.code, code);
  const p = input.peerProfile, method = input.recommended;
  const row = p?.methods[method];
  if (!row) continue;
  const copy = peerOptions(input);
  assert(copy.question.includes('돈 버는 방식') && p.names.every(name => copy.why.includes(name)),code);
  assert(!/undefined|NaN|Infinity/.test(copy.why + copy.question));
  if (copy.why !== p.why) results.reviewedCopy++;
  if (code === '471820') assert(!copy.why.includes('프롬바이오') && copy.exclusion.includes('프롬바이오'));
  const old = peerOptions({...input, peerProfile: {...p, digest:'earlier', why:'이전 설명', question:'이전 문항'}});
  assert.equal(old.why,'이전 설명');
  assert.equal(old.question,'이전 문항');
  const n = p.peers.length;
  assert(n === 2 || n === 3);
  assert.equal(new Set([code,...p.peers]).size,n+1);
  assert.equal(row.values.length,n);
  assert.equal(row.dates.length,row.common);
  assert(row.common > 0 && row.common <= 60);
  assert.equal(new Set(row.dates.map(d => d.slice(0,6))).size,row.common);
  assert.deepEqual([...row.dates].sort(),row.dates);
  assert([row.own,...row.values].every(x => Number.isFinite(x) && x>0));
  if (row.common < 6) results.shortHistory++;
  if (row.common === 1) results.oneMonth++;
  const mean = row.values.reduce((a,b) => a+b,0)/n;
  const base = .4 * row.own + .6 * mean;
  let reply, first = true;
  const context = vm.createContext({URL, structuredClone, self:{postMessage:r => {reply=r;}},
    importScripts:file => {assert.equal(file,'../projection-core.js');core.runInContext(context);}});
  vm.runInContext(read('company/'+code+'.js'),context);
  function run(answers, choice) {
    reply = undefined;
    context.self.onmessage({data:{input:first?input:undefined, answers, choice}});
    first = false;
    assert(reply && !reply.error,reply?.error || code);
    assert.equal(reply.choice,choice);
    assert.equal(reply.report.method,method);
    return reply.report;
  }
  results.companies++;
  results.methods[method] = (results.methods[method] ?? 0) + 1;
  results.choices += n;
  let initial;
  for (const mode of ['유지','혼합']) {
    const answers = Object.fromEntries(input.questions.filter(q => q.active).map((q,i) => [q.id,mode==='유지'?2:i%2?1:3]));
    const r0 = run(answers,'default');
    const metric = forecastMetric(r0), predicted = metric*base;
    assert(metric>0);
    near(r0.valuation.value,predicted);
    initial ??= predicted;
    for (const [i,choice] of p.peers.entries()) {
      const r = run(answers,choice), c = r.comparison;
      for (const k of ['salesWon','opWon','netWon','eps','bps','commonWon','parentWon']) assert.equal(r[k],r0[k]);
      near(forecastMetric(r),metric);
      assert.equal(c.choice,choice);
      assert.equal(c.count,row.common);
      assert.equal(c.start,row.dates[0]);
      assert.equal(c.end,row.dates.at(-1));
      near(c.own,row.own);
      near(c.weight,.4);
      near(c.peers.reduce((sum,x)=>sum+x.weight,0),.6);
      for (const [j,x] of c.peers.entries()) {
        assert.equal(x.id,p.peers[j]);
        near(x.multiple,row.values[j]);
        near(x.weight, .6*(j===i?2:1)/(n+1));
      }
      // Difference form, independent of the engine's weighted sum.
      const selected = row.values[i];
      const shift = .6 * (selected-mean) / (n+1);
      const price = metric*(base+shift), delta = metric*shift;
      near(c.base,base);
      near(c.value,base+shift);
      near(c.previous,predicted);
      near(c.change,delta);
      near(r.valuation.value,price);
      const { reason, why } = peerExplanation(input,c,method);
      assert(why.includes(copy.why));
      const amount = Math.abs(delta)<1 ? '1원 미만' : Math.abs(delta).toLocaleString('ko-KR',{maximumFractionDigits:0})+'원';
      for (const text of [metrics[method],p.names[i],times(selected),times(mean),amount,delta>0?'높아요':'낮아요',
        delta>0?'큰 배수':'작은 배수',delta>0?'올랐어요':'내렸어요']) assert(reason.includes(text),code+' '+text+' '+reason);
      results.checked++;
      if (mode === '혼합') {
        if (delta>0) results.aboveMean++; else results.belowMean++;
        if (Math.abs(delta)<1) results.subWon++;
        if ((selected-row.own)*delta<0) results.oppositeToOwn++;
        if ((selected-base)*delta<0) results.oppositeToBlend++;
        if ((price-initial)*(predicted-initial)<0) results.totalReversed++;
        if (baseline) {
          const old = examples.get(code+'/'+choice);
          near(old.previous,predicted);near(old.impact,delta);near(old.now,price);
          results.referenceExamples++;
        }
      }
      if (baseline) {
        const old = records.get([code,mode,choice].join('/'));
        [initial,predicted,price,base,base+shift,delta].forEach((x,k)=>near(x,old[k]));
        results.referenceRows++;
      }
    }
    // Switch back to the first peer, then verify all four distinct neutral actions.
    const back = run(answers,p.peers[0]);
    near(back.valuation.value,metric*(base+.6*(row.values[0]-mean)/(n+1)));
    results.switches++;
    const labels = new Set();
    for (const choice of ['similar','skip','unknown','cancel']) {
      const r = run(answers,choice), c = r.comparison;
      labels.add(peerSummary(input,c).picked);
      near(r.valuation.value,predicted);
      near(c.change,0);
      for (const x of c.peers) near(x.weight,.6/n);
      assert(peerExplanation(input,c,method).reason.includes('같은 비중'));
      results.neutral++;
    }
    assert.equal(labels.size,4);
  }
}
assert.equal(results.companies,180);
assert.equal(results.choices,463);
assert.equal(results.checked,926);
assert.equal(results.neutral,1440);
console.log(JSON.stringify(results,null,2));
