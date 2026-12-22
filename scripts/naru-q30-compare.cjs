const {readFileSync:read}=require('fs'),vm=require('vm'),assert=require('assert/strict');
const path=require('node:path');
if(!process.argv[2])throw Error('Pass the extracted naru-q291 folder');
const load=f=>JSON.parse(read(path.join(process.argv[2],f+'.json'),'utf8'));
const rows=load('companies'),audit=load('checks/audit'),codes=load('beta-ready');
let result,checks=0;
const self={postMessage:d=>{result=d;}};
const cx=vm.createContext({self,console,URL,structuredClone,importScripts:(...files)=>{for(let f of files)vm.runInContext(read(path.join(__dirname,'../landing/public/engine',f),'utf8'),cx);}});
vm.runInContext(read(path.join(__dirname,'../landing/public/engine/projection-worker.js'),'utf8'),cx);
for(const code of codes){
 const input=rows[code],ref=audit[code];
 function check(expected,answers,init){
   self.onmessage({data:{answers,input:init?input:null}});
   assert.ifError(result.error);assert.equal(result.methods.length,16);
   const r=result.report;
   assert.equal(r.valuation.value,expected.value);
   assert.deepEqual([r.salesWon,r.opWon,r.netWon,r.commonWon,r.eps,r.bps],expected.metrics);
   checks++;
 }
 check(ref.base,{},true);
 for(const q of input.questions)check(ref.answers[q.id][3],{[q.id]:3});
}
console.log(codes.length,checks);
