'use strict';
// Q5.1 research only. Observations are ratios of two twelve-month means minus one.
// Dates use 12 * year + month. Keep all annual endpoints, count disjoint supports separately.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');

function quantile(values, p) {
  const sorted = [...values].sort((a,b) => a-b);
  const i = (sorted.length - 1) * p;
  const left = sorted[Math.floor(i)];
  return left + (sorted[Math.ceil(i)] - left) * (i - Math.floor(i));
}
function disjoint(rows, months) {
  let limit = Infinity, n = 0;
  for (let i = rows.length-1; i >= 0; --i) {
    if (rows[i][0] > limit) continue;
    limit = rows[i][0] - months - 12;
    n++;
  }
  return n;
}
function estimate(rows, months) {
  assert([15,24].includes(months));
  rows.forEach(([end,x],i) => {
    assert(Number.isSafeInteger(end) && end > 0 && end % 12 === 0);
    assert(i === 0 || rows[i-1][0] < end, '연도 중복 또는 역순');
    assert(Number.isFinite(x) && x > -1, '지수 비율 오류');
  });
  const n = disjoint(rows,months);
  if (n < 3) return null;
  const logMoves = rows.filter(([,x]) => x !== 0).map(([,x]) => Math.abs(Math.log1p(x)));
  if (logMoves.length < 2) return null;
  const sides = [-1,1].map(sign => {
    const matching = rows.filter(([,x]) => sign*x > 0);
    const count = disjoint(matching,months);
    const magnitudes = matching.map(([,v]) => Math.abs(v));
    const direct = count >= 3 && quantile(magnitudes,.25) < quantile(magnitudes,.75);
    // Only for comparing scenarios. Never count synthetic cases as observations.
    const pair = [.25,.75].map(p => direct ? sign*quantile(magnitudes,p)
      : Math.expm1(sign*quantile(logMoves,p)));
    return {total:matching.length, disjoint:count, pooled:!direct, pair};
  });
  const [down,up] = sides;
  const values = [...down.pair.reverse(),...up.pair];
  if (!ordered(values)) return null;
  return {values,n,observations:rows.length,down:down.total,up:up.total,
    disjointDown:down.disjoint,disjointUp:up.disjoint,
    pooled:[-1,1].filter((_,i) => sides[i].pooled)};
}
function ordered([a,b,c,d]) {
  return [a,b,c,d].every(Number.isFinite) && -1<a && a<b && b<0 && 0<c && c<d;
}
function ratesFor(values, parts=1) {
  assert(values.length===4 && [1,3].includes(parts));
  const [a,b,c,d] = values.map(x => Math.round(Math.expm1(Math.log1p(x)/parts)*1e7)/1e7);
  assert(ordered([a,b,c,d]), '반올림 후 눈금 오류');
  return [a,b,0,c,d,0,0];
}
function summarize(evidence) {
  const { original } = require('./worker.cjs');
  const output = {};
  for (const code of ['005930','271560']) {
    for (const {calibration:c} of original(code).questions) {
      const key = [c.series,c.horizon,12].join('-');
      if (output[key]) continue;
      const series = evidence[key];
      assert(series?.source === c.source && series.horizon === c.horizon && series.month === 12,key);
      const rows = series.observations;
      const last = rows.at(-1)[0];
      assert.equal(last,2025*12+12,'자료 종료 시점 불일치');
      const versions = [0,1,2].map(i => estimate(rows.filter(([t]) => t<=last-12*i), c.horizon));
      assert(versions.every(Boolean),key);
      output[key] = {source:c.source, label:series.label, months:c.horizon,
        observationsDigest:createHash('sha256').update(JSON.stringify(rows)).digest('hex'),
        first:rows[0][0]/12-1, last:last/12-1, ...versions[0],
        previous:versions.slice(1).map(x=>x.values)};
    }
  }
  return output;
}
if (require.main === module) {
  const stats = summarize(JSON.parse(fs.readFileSync(process.argv[2],'utf8')));
  console.log(JSON.stringify(stats,null,2));
}
module.exports = {estimate,ratesFor,summarize};
