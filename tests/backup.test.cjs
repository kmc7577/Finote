const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const context = vm.createContext({});
for (const path of ['shared/engine.js', 'finance.js', 'estimate.js', 'questions.js', 'backup.js']) {
  vm.runInContext(readFileSync(join(__dirname, '..', 'dist', path), 'utf8'), context, {
    filename: path,
  });
}
const { encode, decode } = vm.runInContext('webBackup', context);
const legacy = {
  version: 1,
  custom: [],
  current: 'ss',
  notes: { ss: { idea: 'test', risk: '', todo: '', assumption: '', date: '2026-12-15' } },
};
const extended = {
  ...legacy,
  reports: { ss: { hypothesis: 'preserve', todo: ['check'] } },
  scenarios: { ss: { mode: 'direct', direct: 8000, pe: 12 } },
  savedAt: 1234,
};
test('accept original V2 and preserve notes', () => {
  const decoded = decode(JSON.stringify(legacy));
  assert.equal(decoded.notes.ss.idea, 'test');
  assert.equal(Object.keys(decoded.reports).length, 0);
});
test('PR4 v1 includes reports, v2 round trip keeps values and blocks legacy import', () => {
  const next = encode(decode(JSON.stringify(extended)));
  assert.equal(JSON.parse(next).version, 2);
  assert.equal(decode(next).reports.ss.hypothesis, 'preserve');
  assert.equal(decode(next).scenarios.ss.pe, 12);
  assert.equal(decode(next).savedAt, 1234);
});
test('reject wrong format, malformed sections and references to absent companies', () => {
  for (const patch of [
    { version: 3 },
    { version: '1' },
    { reports: { ss: 'text' } },
    { scenarios: [] },
    { scenarios: { ss: { mode: 'direct', direct: '8000' } } },
    { reports: { ss: { todo: 42 } } },
    { reports: { uMissing: { hypothesis: 'abc' } } },
    { benchmarks: { ss: { values: [] } } },
  ]) {
    assert.throws(() => decode(JSON.stringify({ ...extended, ...patch })));
  }
  assert.throws(() => decode('{"format":"finote-mobile","version":1}'));
});

test('통합 웹 백업은 업종 선택과 최근 목록을 보존한다',()=>{
 const data={...extended,ind:{ss:'C26'},recent:['ss']};
 assert.equal(decode(encode(data)).ind.ss,'C26');
 assert.equal(decode(encode(data)).recent[0],'ss');
 assert.throws(()=>decode(encode({...data,ind:{ss:54}})));
});

test('11 · 간단 분석 답변이 있을 때만 백업 형식 3을 사용한다',()=>{
 const answer={base:'[]',at:'price',answers:{price:'1'},edits:{sales:{type:'manual',value:1.5}}};
 const saved=encode({...extended,questions:{ss:answer}});
 assert.equal(JSON.parse(saved).version,3);
 assert.equal(decode(saved).questions.ss.edits.sales.value,1.5);
 for(const patch of [{at:'oops'},{answers:{price:'bad'}},{edits:{sales:{type:'manual',value:'3'}}}]){
  assert.throws(()=>decode(encode({...extended,questions:{ss:{...answer,...patch}}})));
 }
 assert.throws(()=>decode(encode({...extended,questions:{uMissing:answer}})));
});

test('질문 흐름 · 매출 한 질문의 답과 이전 가격·판매량 답이 모두 백업·복원된다',()=>{
 const now={base:'[]',at:'sales',answers:{sales:'1',cost:'0'},edits:{sales:{type:'manual',value:4}}};
 for(const answer of [now,{base:'[]',at:'total',answers:{price:'1',volume:'-1',total:'0'},edits:{}}]){
  const json=encode({...extended,questions:{ss:answer}});
  assert.equal(JSON.stringify(decode(json).questions.ss),JSON.stringify(answer));
 }
 for(const patch of [{at:'oops'},{answers:{sales:'3'}},{answers:{sale:'1'}},{answers:{total:'big'}}]){
  assert.throws(()=>decode(encode({...extended,questions:{ss:{...now,...patch}}})));
 }
});
