'use strict';
// Node 24, after generating the company workers. Optional argument: previous status matrix.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {blockedReason, methodGuide, valueBridge} = require('../../landing/lib/value-bridge.ts');
const catalog = require('../../landing/lib/active-catalog.json');
const engine = path.resolve(__dirname, '../../landing/public/engine');
const read = (...parts) => fs.readFileSync(path.join(engine, ...parts), 'utf8');
const shared = new vm.Script(read('projection-core.js'));
const ids = ['pbr', 'per', 'per-normal', 'peg', 'ev-ebitda', 'ev-ebit', 'ev-sales', 'psr',
  'dcf', 'fcfe', 'reverse-dcf', 'rim', 'ddm', 'sotp', 'nav', 'pffo'];
const states = ['추천', '사용 가능', '비추천', '자료 부족', '적용 불가'];
const summary = Object.fromEntries(ids.map(id => [id, Object.fromEntries(states.map(s => [s, 0]))]));
const matrix = [];
const samsung = {};
const E = 1e8;
const sum = a => a.reduce((x, y) => x + y, 0);
const finite = Number.isFinite;
const clean = s => {
  assert.ok(typeof s === 'string' && s.trim());
  assert.doesNotMatch(s, /NaN|undefined|null|Infinity|\[object Object\]|Finote|목표주가|매수|매도|상승 여력|가격을 입력/);
};
function near(actual, expected, tolerance = 1e-6) {
  assert.ok(finite(actual) && finite(expected) &&
    Math.abs(actual - expected) <= tolerance + Math.abs(expected) * 1e-12, actual + ' ≠ ' + expected);
}

function worker(input) {
  let output;
  const context = vm.createContext({console, URL, structuredClone,
    self: {postMessage(data) { output = data; }},
    importScripts(name) {
      assert.equal(name, '../projection-core.js');
      shared.runInContext(context);
    }});
  vm.runInContext(read('company', input.code + '.js'), context);
  function send(data) {
    output = null;
    context.self.onmessage({data});
    assert.ok(output && !output.error, output?.error);
    return output;
  }
  const answers = Object.fromEntries(input.questions.filter(q => q.active).map(q => [q.id, 2]));
  const initial = send({input, answers});
  // Use the prepared financial statement, not the new explanation, to derive expected values.
  const base = vm.runInContext('baseline.projection.base', context);
  return {send, initial, base, answers};
}

function multiple(input, id, choice) {
  const p = input.peerProfile;
  const {own, values} = p.methods[id];
  const peers = [...values];
  if (p.peers.includes(choice)) peers.push(values[p.peers.indexOf(choice)]);
  return .4 * own + .6 * sum(peers) / peers.length;
}

function checkBook(input, b, r, view) {
  const x = r.bridge;
  const months = input.questions.find(q => q.active).calibration.horizon;
  const issue = input.rollForward?.proceedsWon ?? 0;
  const start = input.rollForward?.equityWon ?? b.book.parent;
  near(start + issue, b.book.parent);
  const interim = (b.parentNI ?? b.net * b.parentRatio) * E * (months - 12) / 12;
  const [year, month] = b.end.split('-').map(Number);
  const endDate = new Date(Date.UTC(year, month + months, 0)).toISOString().slice(0, 10);
  assert.equal(x.start, b.end);
  assert.equal(x.end, endDate);
  assert.equal(x.interimMonths, months - 12);
  const known = sum((b.confirmedDividends ?? []).filter(d => d.date > b.end && d.date <= endDate)
    .map(d => d.amount)) * E;
  const cash = b.annualParentDividend;
  const ratio = cash / b.dividendBaseParentNI;
  const payout = !finite(cash) ? .35 :
    !finite(b.knownCommonDps) && b.dividendBaseParentNI > 0 && ratio >= 0 && ratio <= 1 ? ratio : null;
  const estimated = payout === null ? cash * E * (months - (b.regularPayoutStartsAfterMonths ?? 0)) / 12 :
    payout * (Math.max(interim, 0) + Math.max(r.parentWon, 0));
  const end = start + issue + interim + r.parentWon - known - estimated;
  const shares = b.book.total ?? b.book.common + (b.book.preferred ?? 0);
  const expected = {startWon:start, issueWon:issue, interimWon:interim, targetWon:r.parentWon,
    knownWon:known, estimatedWon:estimated, endWon:end, endShares:shares};
  assert.equal(x.fixedDividend, payout === null);
  if (payout !== null) near(x.payout, payout);
  for (const [key, value] of Object.entries(expected)) near(x[key], value, .1);
  const bars = view.rows.filter(row => finite(row.value));
  for (const {amount, value, kind} of bars) {
    const match = amount.replaceAll(',', '').match(/^([\d.]+)\s*(조|억)?\s*원$/);
    assert.ok(match, amount);
    const unit = match[2] === '조' ? 1e12 : match[2] === '억' ? E : 1;
    near(Number(match[1]) * unit, Math.abs(value), unit === 1 ? .5 : unit / 200);
    if (kind === 'minus') assert.ok(value <= 0);
    if (kind === 'plus') assert.ok(value >= 0);
  }
  const signed = bars.map(row => row.value);
  const amounts = [start, issue, interim, r.parentWon, -known, -estimated, end];
  // Omitted zero adjustments and explicitly displayed zero adjustments are equivalent.
  const actual = signed.filter(x => x !== 0);
  const required = amounts.filter(x => x !== 0);
  assert.equal(actual.length, required.length);
  required.forEach((n, i) => near(actual[i], n, .1));
  near(r.bps, end / shares);
  near(r.valuation.inputs.bps, r.bps);
  return end / shares;
}

// Present values are recomputed from the valuation inputs without using the worker's steps.
function discounted(r, z) {
  const rate = z.r / 100;
  assert.equal(z.g, 0);
  assert.equal(z.r, r.method === 'dcf' ? 9 : 10);
  let amount = 0, discount = 1, book = z.bps;
  let tail = z.steady ?? z.termBase;
  z.periods.forEach((months, i) => {
    const factor = (1 + rate) ** (months / 12);
    discount *= factor;
    let flow;
    if (r.method === 'rim') {
      flow = z.epsList[i] - book * (factor - 1);
      book += z.epsList[i] - z.dpsList[i];
      tail = flow;
    } else flow = (z.flows ?? z.dividends)[i];
    amount += flow / discount;
  });
  const perpetuity = tail / rate / discount;
  const steps = r.valuation.steps;
  near(steps[r.method === 'rim' ? 1 : 0][1], amount);
  near(steps[['rim', 'ddm'].includes(r.method) ? 2 : 1][1], perpetuity);
  if (r.method === 'rim') return z.bps + amount + perpetuity;
  if (r.method === 'ddm') return amount + perpetuity;
  const adjustment = r.method === 'dcf' ? z.cash - z.debt - z.preferred - z.nci : 0;
  return (amount + perpetuity + adjustment) * E / z.shares;
}

function expectedValue(input, b, r, view, choice) {
  const z = r.valuation.inputs;
  if (['pbr', 'per', 'per-normal'].includes(r.method)) {
    const m = multiple(input, r.method, choice);
    near(z.multiple, m);
    const last = view.rows.at(-1);
    assert.equal(last.kind, 'multiply');
    assert.equal(last.amount, m.toLocaleString('ko-KR', {maximumFractionDigits:4}) + '배');
    if (r.method === 'pbr') return checkBook(input, b, r, view) * m;
    if (r.method === 'per') {
      const eps = b.equivalentEPS ? r.parentWon / b.units :
        b.weightedCommon && finite(r.commonWon) ? r.commonWon / b.weightedCommon :
          b.actualEPS * r.parentWon / (b.parentNI * E);
      near(r.eps, eps);
      near(z.eps, eps);
      return eps * m;
    }
    const margins = b.margins.slice(-input.peerProfile.methods[r.method].years);
    assert.equal(z.earnings.length, margins.length);
    margins.forEach((margin, i) => near(z.earnings[i], r.salesWon * margin * b.parentRatio / E, .0000051));
    const sorted = [...z.earnings].sort((x, y) => x - y);
    const median = (sorted[Math.floor(sorted.length / 2)] + sorted[Math.ceil(sorted.length / 2) - 1]) / 2;
    return median * E / z.shares * m;
  }
  if (r.method === 'nav') {
    const net = sum(z.parts.map(p => p.value * p.share / 100)) - z.parentDebt - z.parentClaims;
    near(net * E / z.shares, r.bps, .001);
    return net * E / z.shares;
  }
  assert.ok(['dcf', 'fcfe', 'rim', 'ddm'].includes(r.method));
  return discounted(r, z);
}

let checked = 0, changed = 0, changedBlocked = 0;
function inspect(input, base, output, id) {
  const {report:r, methods, choice, blocked} = output;
  const entry = methods.find(m => m.id === id);
  const view = valueBridge(input, r);
  assert.equal(r.method, id);
  assert.ok(states.includes(entry.state) && entry.reason?.trim());
  const allowed = entry.ready && entry.unit === '원' && !entry.referenceOnly &&
    ['추천', '사용 가능'].includes(entry.state);
  assert.equal(entry.usable, allowed);
  assert.equal(!!blocked, !allowed);
  assert.equal(view.available, allowed);
  [view.title, view.intro, ...view.notes].forEach(clean);
  if (!allowed) {
    clean(blockedReason(id, entry.reason));
    assert.equal(r.valuation.value, null);
    assert.equal(r.valuation.reason, blocked);
    assert.doesNotMatch(view.result, /[\d,]+\s*원/);
    assert.equal(view.rows.length, 0);
    return;
  }
  assert.ok(!['peg', 'reverse-dcf'].includes(id));
  assert.ok(view.rows.length >= 2);
  for (const row of view.rows) {
    clean(row.label);
    clean(row.amount);
    if (row.value !== undefined) assert.ok(finite(row.value));
  }
  assert.equal(r.valuation.value, entry.value);
  const expected = expectedValue(input, base, r, view, choice);
  near(r.valuation.value, expected);
  assert.equal(view.result, Math.round(expected).toLocaleString('ko-KR') + '원');
}

function checkGuards(input, report) {
  // A stale numeric value in a prior report must never turn a ratio or a blocked method into won.
  for (const [method, unit, state] of [
    ['peg', '비율', '사용 가능'], ['reverse-dcf', '%', '사용 가능'],
    ['pbr', '원', '비추천'], ['pbr', '원', '자료 부족'], ['pbr', '원', '적용 불가']
  ]) {
    const valuation = {...report.valuation, method, unit, state, value:12345};
    const view = valueBridge(input, {...report, method, valuation});
    assert.equal(view.available, false, method + ' / ' + state);
    assert.doesNotMatch(view.result, /[\d,]+\s*원/);
  }
}

assert.equal(Object.keys(catalog).length, 200);
ids.forEach(id => clean(methodGuide(id)));
assert.equal(new Set(ids.map(methodGuide)).size, ids.length);
for (const [code, {digest}] of Object.entries(catalog)) {
  const input = JSON.parse(read('studies', code + '-' + digest + '.json'));
  assert.equal(input.inputDigest, digest);
  const {send, initial, base, answers} = worker(input);
  assert.deepEqual(Array.from(initial.methods, m => m.id).sort(), [...ids].sort());
  const first = Object.keys(answers)[0];
  for (const m of initial.methods) {
    const method = m.id;
    try {
      matrix.push([code, method, m.state, m.usable, m.unit ?? null, m.usable ? m.value : null]);
      summary[method][m.state]++;
      const output = send({method, answers});
      assert.equal(output.report.valuation.value, m.usable ? m.value : null);
      inspect(input, base, output, method);
      // Older saved reports lack the new bridge. Rendering must preserve the recorded value.
      const old = valueBridge(input, {...output.report, bridge:undefined});
      assert.equal(old.available, m.usable);
      if (m.usable) assert.equal(old.result, Math.round(m.value).toLocaleString('ko-KR') + '원');
      [old.title, old.intro, ...old.notes, ...old.rows.flatMap(row => [row.label, row.amount])].forEach(clean);
      if (!m.usable) continue;
      checked++;
      const altered = {...answers, [first]:3};
      const updated = send({method, answers:altered});
      inspect(input, base, updated, method);
      if (updated.blocked) changedBlocked++;
      else changed++;
      if (code === '005930' && method === 'pbr') {
        checkGuards(input, output.report);
        const selected = send({method, answers:altered, choice:input.peerProfile.peers[0]});
        inspect(input, base, selected, method);
        near(updated.report.bps, selected.report.bps);
        assert.notEqual(updated.report.valuation.value, selected.report.valuation.value);
        const restored = send({method, answers, choice:'cancel'});
        assert.equal(restored.report.valuation.value, m.value);
        inspect(input, base, restored, method);
        for (const [name, {report}] of Object.entries({initial:output, updated, selected, restored})) {
          samsung[name] = {bps:report.bps, multiple:report.valuation.inputs.multiple, value:report.valuation.value};
        }
      }
      if (code === '005930' && method === 'ddm') {
        assert.notEqual(output.report.parentWon, updated.report.parentWon);
        assert.equal(output.report.valuation.value, updated.report.valuation.value);
      }
    } catch (error) {
      throw new Error(code + ' / ' + method + ' / ' + error.message, {cause:error});
    }
  }
}
assert.equal(new Set(matrix.map(([code, id]) => code + '#' + id)).size, 3200);
const previous = process.argv[2];
if (previous) assert.deepEqual(matrix, JSON.parse(fs.readFileSync(previous, 'utf8')));
const totals = Object.fromEntries(states.map(s => [s, sum(ids.map(id => summary[id][s]))]));
console.log(JSON.stringify({companies:Object.keys(catalog).length, pairs:matrix.length, checked, changed, changedBlocked, totals,
  blocked:matrix.length - checked, previousCompared:!!previous, summary, samsung}, null, 2));
