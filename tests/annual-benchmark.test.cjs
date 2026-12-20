const {test}=require('node:test');
const assert=require('node:assert/strict');
const {industry}=require('../dist/market-multiples.js');
const Q=require('../dist/questions.js');
for(const [kind,label] of [['PER','주가이익비율'],['PBR','주가순자산비율']]){
 test(kind+' uses twelve distinct calendar months and no stale or incomplete windows',()=>{
  const rows=Array.from({length:12},(_,i)=>['2025'+String(i+1).padStart(2,'0'),'제약',label,null,i<6?10:20,'배']);
  const read=rows=>industry({status:'ok',tables:{kospiSector:{id:'DT_343_0001_S0001',rows}}},'KOSPI','제약',kind);
  const ref=read([['202412','제약',label,null,0,'배'],...rows]);
  assert.ok(Math.abs(ref.multiple-40/3)<1e-9);
  assert.equal(ref.start,'202501');
  assert.equal(ref.period,'202512');
  assert.equal(read([...rows,rows[0]]),null);
  assert.equal(read([...rows,['202601','화학',label,null,1,'배']]),null);
  assert.equal(read(rows.slice(1)),null);
  for(const v of [0,-2,Infinity,NaN,null])assert.equal(read(rows.map((r,i)=>i?r:r.with(4,v))),null);
 });
}
test('a closed segment does not erase profits from remaining sales',()=>{
 const base={base:[2025,100,20,10],sales:{rate:-100},cost:{rate:0}};
 assert.equal(Q.forecast({},base).op,0);
 const result=Q.forecast({},{...base,segment:{base:20}});
 assert.equal(result.sales,80);assert.equal(result.op,16);
});
