'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');

test('Only approved public filings start a beta analysis, including built-in aliases',()=>{
 const cx=require('../scripts/finote-business-qa.cjs')();
 for(const f of ['data/naru-beta','naru'])vm.runInContext(source('dist/'+f+'.js'),cx);
 const firms=vm.runInContext('pubCompanies().map(r=>companies.find(c=>c.code===r.code&&!c.demo)||r)',cx);
 const n=vm.runInContext('Naru',cx);
 const codes=vm.runInContext('Object.keys(NaruCatalog)',cx);
 assert.equal(firms.length,2446);
 const opened=firms.filter(c=>n.ready(c)).map(c=>c.code);
 assert.deepEqual(Array.from(opened).sort(),Array.from(codes).sort());
 for(const id of ['005930','005380','035420','271560','000020','004370'])assert(opened.includes(id));
 for(const id of ['323410','330590','004170','007070','044450'])assert(!opened.includes(id));
 assert.equal(n.count({custom:true,code:'005930'}),0);
});

test('Orion shows the projection only after answering, with a single volume × price change',()=>{
 const cx=require('../scripts/finote-business-qa.cjs')();
 const {B,V,c,state}=vm.runInContext('({B:FinoteBusiness,V:FinoteBusinessView,c:pubCompanies().find(r=>r.code==="271560"),state})',cx);
 const ctx=B.prepare(c),answers={'0-C-01':2,'0-C-02':-1};
 state.business[c.id]={revision:4,at:1,answers};
 assert.doesNotMatch(V.view(c),/naru-result|biz-metrics|예상 한 주 가치/);
 assert.match(V.view(c),/지난 실적 보기/);
 state.business[c.id].at=5;
 const current=V.view(c);
 assert.match(current,/208,157원 → 반영 후 217,724원/);
 const x=B.compute(ctx,answers);
 assert(Math.abs(x.sales-33324.4254*1.045)<1e-6);
 assert(Math.abs(x.op-5582.5803*1.045)<1e-6);
 assert.match(JSON.stringify(V.report(ctx,answers)),/208,157원 → 반영 후 217,724원/);
});

test('Feedback receiver accepts only the schema and acknowledges retries exactly once',()=>{
 const rows=[];
 const sheet={getLastRow:()=>rows.length+1,getRange:()=>({
  createTextFinder:id=>({matchEntireCell:()=>({findNext:()=>rows.some(r=>r[0]===id)})}),
  setNumberFormat:()=>({setValues:items=>rows.push(...items)})})};
 const cx=vm.createContext({
  LockService:{getScriptLock:()=>({waitLock(){},hasLock:()=>true,releaseLock(){}})},
  PropertiesService:{getScriptProperties:()=>({getProperty:()=>1})},
  SpreadsheetApp:{openById:()=>({getSheetByName:()=>sheet}),flush(){}},
  ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})}
 });
 vm.runInContext(source('integrations/naru-feedback.gs'),cx);
 const post=v=>cx.doPost({postData:{contents:JSON.stringify(v)}});
 const ok={token:'abc12345-1234-4567-8123-123456789123',code:'005930',question:'0-C-01',reason:'evidence'};
 for(const extra of [{answers:{}},{question:'=1+1'},{code:'KOSPI'},{question:'none'},{reason:'free text'}])assert.equal(post({...ok,...extra}).ok,false);
 assert.equal(rows.length,0);
 assert.equal(post(ok).token,ok.token);assert.equal(post(ok).ok,true);
 assert.equal(rows.length,1);assert.equal(rows[0][2],'005930');
});
