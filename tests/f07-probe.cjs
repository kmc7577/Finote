// Standalone review probe. Keep out of the baseline suite while R1's
// handling of unsupported wording is under review. A mismatch exits 1.
const assert = require('node:assert/strict');
const { newEstimate, readAssumptions, projection } = require('./load-model.cjs');
const company = { id: 'fixture', eps: 1000, rows: [[2024, 90, 9, 8], [2025, 100, 10, 10]] };
const base = { ...newEstimate(company), pe: 12 };
// Controls check that ordinary sentences still work.
for (const [phrase, expected] of [['예상 EPS 8,000원, PER 12배', 96000], ['EPS 10% 감소', 10800]]) {
  assert.equal(projection(company, readAssumptions(phrase, base)).p, expected, phrase);
}
const cases = [
  ['예상 EPS 8천원, PER 12배', 96000],
  ['EPS 10% 축소', 10800],
  ['영업이익 20% 성장', null], // applySentence removes the company prefix first
];
for (const [phrase, expected] of cases) {
  let input;
  try {
    input = readAssumptions(phrase, base);
  } catch (error) {
    if (error.name !== 'Error' || !/입력|해석|단위|지원|표현|지표/.test(error.message)) throw error;
    console.log('거부', phrase, error.message);
    continue;
  }
  const result = projection(company, input);
  if (result.error) {
    console.log('거부', phrase, result.error);
    continue;
  }
  const ok = expected !== null && result.p === expected;
  console.log(ok ? '일치' : '불일치', phrase, '→', result.p, '원 / 기대',
    expected === null ? '입력 거부' : expected + '원 또는 입력 거부');
  if (!ok) process.exitCode = 1;
}
