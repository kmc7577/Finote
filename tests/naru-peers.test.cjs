const test=require('node:test');
const assert=require('node:assert/strict');
const P=require('../dist/naru-peers.js');
const dates=Array.from({length:60},(_,i)=>String(2021+Math.floor(i/12))+String(1+i%12).padStart(2,'0')+'28');
const group=(n=36,common=n)=>({code:'000001',peers:['000002','000003'],methods:{per:{
 grade:n>=36?'A':n>=24?'B':n>=12?'C':n>=6?'D':'E',weight:common>=36?.5:common>=6?.3:0,own:common>=6?10:null,values:[20,50],common,dates:dates.slice(-n)}}});
test('neutral answers and cancel reset value but preserve response',()=>{
 for(const choice of ['similar','unknown','skip','cancel','default']){
  const x=P.blend(group(),'per',choice);
  assert.equal(x.choice,choice);assert.equal(x.value,22.5);
 }
 assert.equal(P.blend(group(),'per','000002').value,20);
 assert(Math.abs(P.blend(group(),'per','000003').value-25)<1e-12);
});
test('thresholds and no invented own observation',()=>{
 for(const n of [36,35,24,23,12,11,6,1]){
  const h=group(n),v=P.blend(h,'per');
  assert.equal(v.value,n===36?22.5:n===1?35:27.5);
  assert.equal(P.blend(h,'pbr'),null);
 }
 assert.equal(P.blend(group(36,0),'peg').value,35);
});
test('three independent peers, order and fixed forecast',()=>{
 const h=group();h.peers.push('0126Z0');h.methods.per.values.push(5);
 const r=Object.freeze({salesWon:30,projection:{model:{eps:1}}});
 const a=P.apply(r,h,'000002');
 assert.equal(a.projection.model,r.projection.model);assert.equal(r.projection.peerSet,undefined);
 h.peers.reverse();h.methods.per.values.reverse();
 assert.equal(P.blend(h,'per','000002').value,a.projection.peerSet.per.value);
 assert.equal(a.projection.peerSet.per.value,16.875);
});
test('reject missing, duplicate, unrelated and invalid inputs',()=>{
 for(const change of [{values:[0,5]},{values:[1,null]},{weight:.7},{grade:'E'},{dates:['20240131','20240131']}]){
  const h=group();Object.assign(h.methods.per,change);assert.throws(()=>P.blend(h,'per'));
 }
 assert.throws(()=>P.blend(group(),'per','000001'));
 assert.throws(()=>P.blend({...group(),peers:['000001','000002']},'per'));
 assert.throws(()=>P.open({}, {code:'900000'}, {},group()));
});
