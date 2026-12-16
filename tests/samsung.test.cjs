const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const S=require('../dist/simple/samsung.js');
const c=require('./load-model.cjs').companies.find(c=>c.id==='ss');
const f=S.sample(c);
const close=(n,expected,tol=1e-6)=>assert.ok(Math.abs(n-expected)<tol,n+' ≠ '+expected);
const manual=value=>({kind:'manual',value,source:'내 판단'});
const empty=kind=>({kind,value:null,source:'앱 기본값'});
const draft=(answers={},opts={})=>({...S.initial(),methods:[...S.methods],allocation:true,answers,...opts});
const base={r:10,g:2,roe:12.5,bps:8000};
const A={sales:1000,materials:650,rd:0,ads:0,other:230,staff:0,amort:0,pay:0,depreciation:0,factory:0,
 nonOp:5,tax:.2,parent:1};
// Single-class fixture only. Never apply this share count to the Samsung path.
function replay(p,q,material=1.5625){
 const a=S.operating(A,{p,q,material,rd:0,other:2.4});
 const eps=S.earnings(A,a.op,false).parent*1e8/1e7;
 return {...a,eps,per:S.value('PER',{...base,eps}).won};
}
test('16 기준 사례 · 영업이익과 세 가지 평가법, 아홉 조합',()=>{
 const a=replay(3,0);
 close(a.op,134.32375);close(a.eps,1114.59);
 for(const [m,won,low,high] of [['PER',11703,10254,14118],['PBR',10500,9200,12667],['RIM',10609,9304,12787]]){
  const v=S.evaluate(m,{...base,eps:a.eps});
  assert.deepEqual([v.won,v.low,v.high,v.excluded],[won,low,high,0]);
 }
});
test('16 엇갈림 · 전체 변화가 0이어도 수량과 원가가 달라진다',()=>{
 const {p,q}=S.split(3,-2,0);
 close(q,-2.912621);const a=replay(p,q);
 close(a.sales,1000);close(a.op,123.55160,1e-5);assert.equal(a.per,10798);
});
test('16 A사 시험용 원가 비중과 2027년 가정은 검산에만 사용',()=>{
 const weighted=.082*3+.256*2.4;
 const a=replay(0,0,weighted),b=replay(3,0,weighted);
 close(a.cost,655.5926);close(a.op,108.8874);assert.equal(a.per,9567);
 close(b.op,138.8874);assert.equal(b.per,12087);
 assert.notEqual(b.cost,replay(3,0,0).cost);
});
test('공시의 금액 단위, 원가·판관비 합, 귀속과 과거 기본 EPS를 대조한다',()=>{
 close(f.materials+f.pay+f.factory+f.depreciation,f.cogs);
 close(f.staff+f.rd+f.ads+f.amort+f.other,f.sg);
 close(f.sales-f.cogs-f.sg,c.rows.at(-1)[2]);
 close(f.ordinary+f.preferred,442609.56);
 assert.equal(Math.round(f.ordinary*1e8/5889607000),c.eps);
 close(f.nonOp,48037.73);
 close(f.tax,3078383/37529734);
 close(f.parent,33621363/34451351);
 close(f.roe,200*33621363/(353233775+391687603));
});
test('삼성전자 · 독립 입력과 판매량 연동 재료비, 고정 공장비 유지',()=>{
 const a=S.calculate(f,draft({price:manual(3),volume:manual(-2),material:manual(1.5),total:manual(0)}));
 close(a.sales,f.sales*1.03*.98);
 close(a.cost,f.materials*1.015*.98+f.pay*1.033+f.depreciation+f.factory*1.027);
 close(a.selling,f.ads+f.rd+f.staff*1.033+f.amort+f.other*1.027);
 close(a.op,a.sales-a.cost-a.selling);
 const b=S.calculate(f,draft({price:manual(3),volume:manual(2)}));
 close(b.sales,f.sales*1.03*1.02);
 close(b.cost-S.calculate(f,draft()).cost,f.materials*.02);
});
test('삼성전자 · 같은 방향 곱 분배와 엇갈린 전체 매출',()=>{
 const price=S.suggest(f,'price',2),volume=S.suggest(f,'volume',1);
 const a=S.calculate(f,draft({price,volume}));
 close(a.parts.p,a.parts.q);close(a.sales,f.sales*(1+price.value/100));
 const d=draft({price,volume:S.suggest(f,'volume',-1),total:manual(0)});
 const b=S.calculate(f,d);assert.ok(S.needsTotal(d));close(b.sales,f.sales);
 close(b.parts.p,price.value);assert.ok(b.parts.q<0);assert.ok(b.cost<a.cost);
});
test('유보와 건너뜀은 동일한 계산, 다른 저장 상태이며 수익률은 공란',()=>{
 const answers=k=>Object.fromEntries(S.fields.map(x=>[x,empty(k)]));
 const a=draft(answers('skip')),b=draft(answers('unsure'));
 const x=S.calculate(f,a);
 assert.deepEqual(x,S.calculate(f,b));assert.notDeepEqual(a,b);
 assert.equal(x.used.other,2.7);assert.equal(x.used.g,2);assert.equal(x.used.r,null);
 assert.equal(x.sales,f.sales);assert.equal(x.used.material,0);
 assert.notEqual(x.selling,S.calculate(f,draft({other:manual(0)})).selling);
});
test('보통주 이익에만 보통주 유통 수를 사용하고 자본이 없으면 PBR·RIM만 보류',()=>{
 const d=draft({r:manual(10),per:manual(12),pbr:manual(1)});
 const x=S.calculate(f,d);
 close(x.common,x.parent*38901477/44260956);
 close(x.eps,x.common*1e8/5827808935);
 assert.notEqual(x.eps,x.parent*1e8/5827808935);
 assert.equal(x.values.directPER.won,Math.round(x.normal.eps*12));
 for(const k of ['PBR','RIM','directPBR'])assert.match(x.values[k].reason,/순자산/);
 for(const patch of [{ordinaryShares:0},{preferred:0},{parentProfit:null},{ordinary:null}]){
  const y=S.calculate({...f,...patch},d);
  assert.equal(y.eps,null);assert.equal(y.values.PER.won,null);assert.equal(y.op,x.op);
 }
 const no=S.calculate(f,{...d,allocation:null});
 assert.equal(no.common,null);assert.equal(no.eps,null);assert.equal(no.op,x.op);
});
test('요구수익률은 이론 평가에만 필요하고 직접 배수는 독립적이다',()=>{
 const a={...base,r:null,eps:500,per:11,pbr:1.2};
 for(const k of ['PER','PBR','RIM'])assert.match(S.value(k,a).reason,/수익률/);
 assert.equal(S.value('directPER',a).won,5500);
 assert.equal(S.value('directPBR',a).won,9600);
 const d=draft({per:manual(9)}),x=S.calculate(f,d),y=S.calculate(f,draft({...d.answers,r:manual(10)}));
 assert.equal(x.values.directPER.won,y.values.directPER.won);assert.equal(x.op,y.op);
});
test('19 평가 중단, 경계와 민감도 조합 제외',()=>{
 const a={...base,eps:400};
 for(const k of ['PER','PBR','RIM']){
  assert.equal(S.value(k,{...a,r:3.99}).won,null);
  assert.equal(S.evaluate(k,{...a,r:4}).excluded,3);
  assert.equal(S.value(k,{...a,roe:2}).won,null);
 }
 assert.equal(S.value('PER',{...a,eps:0}).won,null);
 assert.equal(S.value('directPER',{...a,eps:-1,per:8}).won,null);
 assert.equal(S.value('PBR',{...a,bps:-1}).won,null);
 assert.equal(S.value('RIM',{...a,eps:null}).won,null);
});
test('백업 복원은 저장 당시 결과와 버전을 그대로 유지하고 손상된 답은 거절',()=>{
 const ctx=vm.createContext({});
 for(const name of ['shared/engine','finance','estimate','questions','simple/samsung','backup']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist/'+name+'.js'),'utf8'),ctx);
 }
 const B=vm.runInContext('webBackup',ctx),d=draft({r:empty('skip')});
 const x={custom:[],notes:{},samsung:{draft:d,open:0,saved:[{time:10,version:'older',draft:d,result:{op:999},text:'old'}]}};
 const json=B.encode(x);assert.equal(JSON.parse(json).version,4);
 assert.equal(JSON.stringify(B.decode(json).samsung),JSON.stringify(x.samsung));
 assert.throws(()=>B.decode(json.replace('"skip"','"invalid"')));
});
test('직접 배수의 장기 성장 가정은 해가 유일하고 유효할 때만 표시',()=>{
 const a={...base,eps:1000,per:10.5,pbr:1.3125};
 for(const m of ['directPER','directPBR']){
  close(S.evaluate(m,a).implied,2);
  assert.equal(S.evaluate(m,{...a,r:null}).implied,undefined);
  assert.equal(S.evaluate(m,{...a,roe:10,per:10,pbr:1}).implied,undefined);
  assert.equal(S.evaluate(m,{...a,per:500,pbr:100}).implied,undefined);
 }
});
test('판매량과 단가 교차 효과 및 비용 변화가 영업이익 차이와 일치',()=>{
 for(const [price,volume] of [[0,0],[3,-2],[-3,4],[-10,-10],[20,30]]){
  const x=S.calculate(f,draft({price:manual(price),volume:manual(volume),other:manual(3),material:manual(-1),rd:manual(5)}));
  close(x.op-f.op,x.effects.reduce((sum,[,v])=>sum+v,0));
 }
});
