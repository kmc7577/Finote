// Offline summary from the owner's existing aggregate. No individual responses,
// tokens, accounts, timestamps or user-entered text in the review queue.
const assert = require('node:assert/strict');
const catalog = require('../../landing/lib/active-catalog.json');
const {surveyVersion}=require('../../landing/lib/survey-version.ts');
const evidence = require('../../landing/lib/q615-evidence.json');
const allowed = require('../../landing/lib/understanding.json').options.map(o => o.id);
function count(n) {
  assert(Number.isSafeInteger(n) && n>=0, '집계 수 확인 필요');
  return n;
}
function comprehension(row) {
  const map = new Map(row.options.map(o=>[o.id,count(o.n)]));
  assert.equal(map.size,row.options.length);
  assert.deepEqual([...map.keys()].sort(), [...allowed].sort());
  assert.equal([...map.values()].reduce((x,y)=>x+y,0), count(row.total));
  const unread = map.get('understand:unread');
  return {answered:row.total, unread, read:row.total-unread,
    unsure:map.get('understand:partly')+map.get('understand:unclear')};
}
function summarize(data) {
  const overall = comprehension(data.comprehension);
  const totals = new Map(allowed.map(id=>[id,0]));
  const understanding = {answered:0, unread:0, read:0, unsure:0};
  let difficultyResponses=0, none=0;
  const seen = new Set();
  const questions = [], results = [];
  let seenTotal=0, seenNone=0, seenUnderstanding=0, excluded=count(data.previous);
  for (const row of data.companies) {
    assert(!seen.has(row.code));
    seen.add(row.code);
    const detail = comprehension(row.comprehension);
    for (const {id,n} of row.comprehension.options) totals.set(id,totals.get(id)+n);
    const active = Object.hasOwn(catalog,row.code) && surveyVersion(row.code,catalog[row.code].digest)===row.version;
    seenTotal+=count(row.total);
    seenNone+=count(row.none);
    seenUnderstanding+=detail.answered;
    const ids = new Set();
    let sum=row.none;
    for(const q of row.questions){
      assert(typeof q.id==='string' && !ids.has(q.id) && q.id!=='none');
      if(active) assert(q.id==='peer'||q.id.includes(row.code) && Object.hasOwn(evidence,q.id));
      ids.add(q.id);
      sum+=count(q.n);
    }
    assert.equal(sum,row.total);
    if(!active) {
      excluded+=row.total+detail.answered;
      continue;
    }
    difficultyResponses+=row.total;
    none+=row.none;
    for(const key of Object.keys(understanding)) understanding[key]+=detail[key];
    for (const q of row.questions) if(q.n) questions.push({code:row.code,id:q.id, selected:q.n, responses:row.total});
    if(detail.unsure) results.push({code:row.code, ...detail});
  }
  assert.equal(seenTotal,count(data.total));
  assert.equal(seenNone,count(data.none));
  assert.equal(seenUnderstanding,overall.answered);
  for(const {id,n} of data.comprehension.options) assert.equal(totals.get(id),n);
  return {difficultyResponses, none, understanding, excluded,
    questions:questions.sort((a,b)=>b.selected-a.selected), results:results.sort((a,b)=>b.unsure-a.unsure)};
}
module.exports={summarize};
if(require.main===module){
  const data=JSON.parse(require('node:fs').readFileSync(process.argv[2],'utf8'));
  console.log(JSON.stringify(summarize(data),null,2));
}
