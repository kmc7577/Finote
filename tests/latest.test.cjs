const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const C=require('../scripts/collect-latest.cjs');
const Q=require('../dist/questions.js');
const close=(v,x,tol=1e-6)=>assert.ok(Math.abs(v-x)<tol,v+' != '+x);
// Objects made inside the vm have other prototypes, so compare their JSON.
const same=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b));

// Same classic scripts and order as index.html, with an optional replacement for the collected data.
function load(data){
 const ctx=vm.createContext({});
 for(const f of ['shared/engine.js','finance.js']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist',f),'utf8'),ctx,{filename:f});
 }
 if(data)vm.runInContext('var FinoteLatestData='+JSON.stringify(data),ctx);
 else vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/data/latest-data.js'),'utf8'),ctx);
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/latest.js'),'utf8'),ctx,{filename:'latest.js'});
 return vm.runInContext('({companies,FinoteLatest})',ctx);
}
const row=(id,acc,nm,sj,thstrm,add,fq,fadd)=>({rcept_no:'20261116001482',sj_div:sj,account_id:id,account_nm:nm,
 thstrm_amount:thstrm,thstrm_add_amount:add,frmtrm_q_amount:fq,frmtrm_add_amount:fadd,frmtrm_amount:acc});
function fixture(quarter){
 const q=quarter===1;
 return [
  row('ifrs-full_Revenue',null,'영업수익','IS','300,000,000',q?null:'900,000,000','250,000,000',q?null:'700,000,000'),
  row('dart_OperatingIncomeLoss',null,'영업이익','IS','30,000,000',q?null:'80,000,000','-5,000,000',q?null:'10,000,000'),
  row('ifrs-full_ProfitLoss',null,'분기순이익','IS','20,000,000',q?null:'60,000,000','-4,000,000',q?null:'8,000,000'),
  row('ifrs-full_ProfitLossAttributableToOwnersOfParent',null,'지배기업 소유주지분','IS','19,000,000',q?null:'58,000,000','-4,000,000',q?null:'7,000,000'),
  {rcept_no:'20261116001482',sj_div:'BS',account_id:'ifrs-full_EquityAttributableToOwnersOfParent',thstrm_amount:'1,000,000,000'},
 ];
}

test('수집기 · 원 단위 금액을 억 원으로, 빈 값과 음수를 구분한다',()=>{
 assert.equal(C.eok('195,253,209,000,000'),1952532.09);
 assert.equal(C.eok('-5,000,000,000'),-50);
 assert.equal(C.eok('-'),null);assert.equal(C.eok(''),null);assert.equal(C.eok(null),null);assert.equal(C.eok('12a'),null);
});
test('수집기 · 3분기보고서는 누적과 3개월, 작년 같은 기간을 따로 읽는다',()=>{
 const x=C.extract(fixture(3),2026,'11014');
 assert.deepEqual([x.year,x.quarter,x.report,x.filed,x.end],[2026,3,'3분기보고서','2026-11-16','2026-09-30']);
 assert.deepEqual(x.cum,{sales:9,op:.8,net:.6,parent:.58});
 assert.deepEqual(x.last,{sales:3,op:.3,net:.2,parent:.19});
 assert.deepEqual(x.prevCum,{sales:7,op:.1,net:.08,parent:.07});
 assert.equal(x.prevLast.op,-.05);
 assert.equal(x.equity.equityParent,10);assert.equal(x.equity.equity,null);
});
test('수집기 · 1분기보고서의 빈 누적 칸은 3개월 값으로 채우고 필수 값이 없으면 멈춘다',()=>{
 const x=C.extract(fixture(1),2026,'11013');
 assert.deepEqual(x.cum,x.last);assert.deepEqual(x.prevCum,x.prevLast);
 assert.throws(()=>C.extract(fixture(3).slice(1),2026,'11014'),/빈 값/);
});
test('수집기 · 아직 끝나지 않은 기간은 묻지 않고 최신 보고서부터 찾는다',()=>{
 const list=C.candidates(new Date(Date.UTC(2026,11,16)));
 assert.deepEqual(list.slice(0,5),[[2026,'11011'],[2026,'11014'],[2026,'11012'],[2026,'11013'],[2025,'11011']]);
});

// The collected file changes with every new filing (GitHub Actions runs these tests on it), so the
// rule is checked on whatever it holds and the 2026-11-16 figures only while that report is the newest.
test('수집 파일의 세 회사 · 추정 = 누적 + 마지막 분기 × 남은 분기 수, 연간 행은 그대로',()=>{
 const {companies,FinoteLatest:L}=load();
 for(const id of ['ss','sk','nv']){
  const c=companies.find(x=>x.id===id),i=L.info(c).latest,last=c.rows.at(-1)[0];
  if(i.quarter===4||i.year!==last+1){assert.equal(c.estimate,undefined);continue}
  const rest=4-i.quarter;
  assert.equal(c.estimate.year,i.year);assert.equal(c.estimate.rest,rest);
  for(const [k,n] of [['sales',1],['op',2],['net',3]])close(c.estimate.row[n],i.cum[k]+i.last[k]*rest);
  assert.match(c.estimate.rule,new RegExp(`남은 ${rest}개 분기를 ${i.quarter}분기와 같다고`));
  assert.deepEqual(L.base(c),c.estimate.row);
 }
});
test('2026년 3분기보고서 기준 삼성전자 값 (그 보고서가 최신일 때)',()=>{
 const {companies,FinoteLatest:L}=load();
 const ss=companies.find(x=>x.id==='ss');
 if(L.info(ss).latest.rcept!=='20261116001482')return;
 assert.equal(ss.rows.at(-1)[0],2025);
 assert.match(ss.estimate.rule,/1~3분기 실적에 남은 1개 분기를 3분기와 같다고/);
 close(ss.estimate.row[1],6958793.32);close(ss.estimate.row[2],3616061.73);
 const demo=companies.find(x=>x.id==='demo');
 assert.equal(demo.estimate,undefined);assert.equal(L.summary(demo),null);
 const s=L.summary(ss);
 assert.equal(s.period,'2026년 1~3분기');assert.equal(s.filed,'2026-11-16');
 close(s.rows[0].change,100*(5006261.23/2397685.67-1));
});
test('1분기만 공시되면 나머지 세 분기를 1분기로 채우고, 사업보고서가 나오면 연간 행을 더하고 추정은 없다',()=>{
 const q1={year:2026,quarter:1,report:'1분기보고서',rcept:'20260515000001',filed:'2026-05-15',end:'2026-03-31',
  cum:{sales:100,op:10,net:8,parent:8},last:{sales:100,op:10,net:8,parent:8},prevCum:{sales:90,op:5,net:4},prevLast:{},equity:{}};
 let {companies}=load({built:'x',companies:{nv:{latest:q1,annual:null,prelim:[]}}});
 const nv=companies.find(x=>x.id==='nv');
 same(nv.estimate.row,[2026,400,40,32]);assert.equal(nv.estimate.rest,3);
 const annual={year:2026,quarter:4,report:'사업보고서',rcept:'20270310000001',filed:'2027-03-10',end:'2026-12-31',
  cum:{sales:410,op:41,net:30,parent:29},last:null,prevCum:{},prevLast:null,equity:{}};
 ({companies}=load({built:'x',companies:{nv:{latest:annual,annual,prelim:[]}}}));
 const after=companies.find(x=>x.id==='nv');
 same(after.rows.at(-1),[2026,410,41,30]);assert.equal(after.estimate,undefined);
 assert.equal(after.rows.length,6);assert.match(after.sources.at(-1)[1],/rcpNo=20270310000001/);
 // 한 해를 건너뛴 사업보고서나 같은 해는 행을 바꾸지 않는다.
 ({companies}=load({built:'x',companies:{nv:{latest:{...annual,year:2028},annual:{...annual,year:2028},prelim:[]}}}));
 assert.equal(companies.find(x=>x.id==='nv').rows.at(-1)[0],2025);
});
test('간단 분석 · 추정 기준에서 묻고, 제안 폭은 확정 연간 실적에서만 가져온다',()=>{
 const {companies}=load();
 const sk=companies.find(x=>x.id==='sk'),plain={...sk,estimate:undefined};
 const d={...Q.empty(sk),at:'result',answers:{sales:'1',cost:'0'}};
 const m=Q.model(sk,d),m0=Q.model(plain,{...d,base:Q.empty(plain).base});
 assert.equal(m.sales.rate,m0.sales.rate);
 assert.deepEqual(m.sales.points.map(p=>p.year),m0.sales.points.map(p=>p.year));
 const r=Q.forecast(sk,m);
 close(r.sales,sk.estimate.row[1]*(1+m.sales.rate/100));
 close(r.op,sk.estimate.row[2]+sk.estimate.row[2]*m.sales.rate/100);
 // 2025년 기준으로 답하던 초안은 기준이 바뀌면 새로 시작한다.
 const old={...Q.empty(plain),answers:{sales:'2'}};
 assert.deepEqual(Q.draft(sk,old).answers,{});
 assert.deepEqual(Q.draft(sk,{...old,base:Q.empty(sk).base}).answers,{sales:'2'});
});
test('잠정실적 공시는 정기보고서 뒤에 나온 것만 알려 준다',()=>{
 const {companies,FinoteLatest:L}=load({built:'x',companies:{ss:{latest:{year:2026,quarter:3,report:'3분기보고서',rcept:'20261116001482',filed:'2026-11-16',end:'2026-09-30',
  cum:{sales:1,op:1,net:1},last:{sales:1,op:1,net:1},prevCum:{},prevLast:{},equity:{}},annual:null,
  prelim:[{filed:'2027-01-08',title:'연결재무제표기준영업(잠정)실적(공정공시)',rcept:'20270108800001'}]}}});
 const s=L.summary(companies.find(x=>x.id==='ss'));
 assert.equal(s.prelim.length,1);assert.match(s.prelim[0].link,/rcpNo=20270108800001/);
});
