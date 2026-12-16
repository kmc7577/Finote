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
test('2026년 추정 · 3분기 보고서 금액, 원가·판관비 합, 귀속과 공시 EPS를 대조한다',()=>{
 // 1~3분기 누적 + 3분기 3개월(4분기 = 3분기), 백만원 → 억 원
 close(f.sales,6958793.32);close(f.op,3616061.73);
 close(f.cogs,2241377.44);close(f.sg,1101354.15);
 close(f.sales-f.cogs-f.sg,f.op);
 close(f.materials+f.pay+f.factory+f.depreciation,f.cogs);
 close(f.staff+f.rd+f.ads+f.amort+f.other,f.sg);
 close(f.rd,562114.76);close(f.materials,1097809.97);
 // 성과급으로 커진 급여에 연구개발 인건비가 함께 잡혀 공장 잔여 경비가 음수가 된다(문서의 한계).
 close(f.factory,-38255);
 close(f.ordinary+f.preferred,f.parentProfit);close(f.parentProfit,2687869.26);
 assert.equal(f.ordinaryShares,5718607814);
 // 공시 3분기 누적 기본주당이익 29,381원 = 보통주 귀속 이익 ÷ 가중평균 보통주
 assert.equal(Math.round(169961497e6/5784809795),29381);
 // 과거 이력은 그대로: 2025년 공시 EPS
 assert.equal(Math.round(38901477e6/5889607000),c.eps);
 close(f.nonOp,48037.73);
 close(f.tax,0.23);
 close(f.parent,33621363/34451351);
 close(f.roe,200*33621363/(353233775+391687603));
 assert.equal(S.inflation,2.4);close(S.wage,3);
});
test('2026년 추정 기준은 다트에서 받은 같은 보고서 값과 일치하고 나중에 연간 행이 늘어도 바뀌지 않는다',()=>{
 const L=require('../dist/data/latest-data.js').companies.ss;
 if(L.latest.rcept===S.basis.rcept){
  close(f.sales,L.latest.cum.sales+L.latest.last.sales,1e-6);
  close(f.op,L.latest.cum.op+L.latest.last.op,1e-6);
 }
 const later={...c,rows:[...c.rows,[2026,7000000,3600000,2700000]]};
 assert.deepEqual(S.sample(later),f);
 assert.throws(()=>S.sample({...c,rows:c.rows.slice(1)}),/2021~2025/);
});
test('삼성전자 · 독립 입력과 판매량 연동 재료비, 고정 공장비 유지',()=>{
 const a=S.calculate(f,draft({price:manual(3),volume:manual(-2),material:manual(1.5),total:manual(0)}));
 close(a.sales,f.sales*1.03*.98);
 close(a.cost,f.materials*1.015*.98+f.pay*1.03+f.depreciation+f.factory*1.024);
 close(a.selling,f.ads+f.rd+f.staff*1.03+f.amort+f.other*1.024);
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
 assert.equal(x.used.other,2.4);assert.equal(x.used.g,2);assert.equal(x.used.r,null);
 assert.equal(x.sales,f.sales);assert.equal(x.used.material,0);
 assert.notEqual(x.selling,S.calculate(f,draft({other:manual(0)})).selling);
});
test('보통주 이익에만 보통주 유통 수를 사용하고 자본이 없으면 PBR·RIM만 보류',()=>{
 const d=draft({r:manual(10),per:manual(12),pbr:manual(1)});
 const x=S.calculate(f,d);
 close(x.common,x.parent*(169961497+65986917)/(193578792+75208134));
 close(x.eps,x.common*1e8/5718607814);
 assert.notEqual(x.eps,x.parent*1e8/5718607814);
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

// 질문 흐름 정리 · 가격과 판매량 대신 매출 하나와 그 원인
const share=value=>({kind:'same',value,source:'내가 고른 보기'});
test('매출 변화를 가격과 판매량으로 나누면 두 변화율의 곱이 매출 변화와 같다',()=>{
 for(const G of [3,-2,8.09,-14.33,0,-100,200])for(const share of [0,25,50,100]){
  const {p,q}=S.drive(G,share);
  close((1+p/100)*(1+q/100),1+G/100,1e-9);
  assert.ok(Number.isFinite(p)&&Number.isFinite(q));
 }
 const price=S.drive(3,0),volume=S.drive(3,100),half=S.drive(3,50);
 close(price.p,3);close(price.q,0);close(volume.p,0);close(volume.q,3);close(half.p,half.q);
 close(half.p,100*(Math.sqrt(1.03)-1));
});
test('새 질문 순서 · 매출 하나, 변화가 있을 때만 원인, 전체 매출은 묻지 않는다',()=>{
 const m=v=>manual(v);
 assert.deepEqual(S.sequence(draft()),['sales','material','rd','other']);
 assert.deepEqual(S.sequence(draft({sales:m(0)})),['sales','material','rd','other']);
 assert.deepEqual(S.sequence(draft({sales:empty('unsure')})),['sales','material','rd','other']);
 for(const v of [3,-2,8.09,-14.33])assert.deepEqual(S.sequence(draft({sales:m(v)})),['sales','driver','material','rd','other']);
 // 엇갈린 이전 제안 두 개가 있어도 새 답이 하나라도 있으면 전체 매출 질문은 나오지 않는다.
 const up=S.suggest(f,'sales',1),down=S.suggest(f,'sales',-1);
 assert.ok(up&&down);
 assert.ok(!S.sequence(draft({sales:up})).includes('total'));
 assert.ok(!S.needsTotal(draft({sales:up,price:up,volume:down})));
 assert.equal(S.sequence(draft({sales:up})).includes('price'),false);
});
test('같은 매출 3% 증가도 가격 때문이면 판매량 때문일 때보다 영업이익이 크다',()=>{
 const run=v=>S.calculate(f,draft({sales:manual(3),driver:share(v)}));
 const price=run(0),half=run(50),volume=run(100);
 for(const x of [price,half,volume])close(x.sales,f.sales*1.03);
 // 가격만 오르면 재료비는 판매량 그대로, 인건비와 공장 경비는 앱 기본값.
 close(price.cost,f.materials+f.pay*1.03+f.depreciation+f.factory*1.024);
 // 독립 계산(공시 원자료로 다시 계산): 가격 3,793,631.13 · 반반 3,777,285.67 · 판매량 3,760,696.84억
 close(price.op,3793631.13,0.01);close(volume.op,3760696.84,0.01);close(half.op,3777285.67,0.01);
 close(price.op-volume.op,f.materials*0.03);
 close((price.op-volume.op)/f.op*100,0.9108,1e-3);
 for(const x of [price,half,volume])close(x.op-f.op,x.effects.reduce((sum,[,v])=>sum+v,0));
});
test('원인을 모르거나 건너뛰면 반반, 매출을 모르면 변화 없음으로 계산한다',()=>{
 const base=S.calculate(f,draft({sales:manual(3),driver:share(50)}));
 for(const kind of ['unsure','skip']){
  const x=S.calculate(f,draft({sales:manual(3),driver:empty(kind)}));
  close(x.op,base.op);close(x.parts.p,x.parts.q);
 }
 const none=S.calculate(f,draft({sales:empty('unsure')}));
 assert.equal(none.sales,f.sales);close(none.parts.p,0);close(none.parts.q,0);
 assert.equal(S.inputOK('driver',101),false);assert.equal(S.inputOK('driver',-1),false);assert.equal(S.inputOK('driver',0),true);
});
test('v1.0.1 답은 이전 규칙 그대로 계산하고 복원되며 계산할 수 없는 조합은 거절한다',()=>{
 const old=draft({price:manual(3),volume:manual(-2),total:manual(0)});
 assert.ok(S.isLegacy(old));assert.deepEqual(S.sequence(old).slice(0,3),['price','volume','material']);
 close(S.calculate(f,old).sales,f.sales*1.03*.98);
 assert.ok(S.valid(old));
 // 새 답이 하나라도 있으면 이전 키는 계산에 쓰이지 않는다.
 const mixed=draft({sales:manual(1),price:manual(50),volume:manual(50)});
 assert.ok(!S.isLegacy(mixed));close(S.calculate(f,mixed).sales,f.sales*1.01);
 // 손으로 고친 저장값: 가격 −100%, 판매량 +, 전체 매출 입력. 판매량을 역산할 수 없어 매번 화면이 비던 조합이다.
 const price=S.suggest(f,'price',-2),volume=S.suggest(f,'volume',1);
 const bad=draft({price:{...price,value:-100},volume,total:manual(5)});
 assert.ok(S.needsTotal(bad));assert.equal(S.valid(bad),false);
 assert.throws(()=>S.calculate(f,bad),/판매량을 역산/);
 assert.equal(S.valid({...bad,answers:{...bad.answers,total:empty('skip')}}),true);
 assert.equal(S.valid(draft({price:{...price,value:-99.9},volume,total:manual(5)})),true);
});
test('가격만 원래대로 두는 비교는 답과 상관없이 같은 판매량 변화를 유지한다',()=>{
 const d=draft({sales:manual(3),driver:share(50)}),x=S.calculate(f,d);
 const diff=S.calculate(f,d,{p:0,q:x.parts.q,rule:'가격 유지'});
 close(diff.sales,f.sales*(1+x.parts.q/100));
 close(diff.cost,x.cost);
 assert.ok(diff.op<x.op);
});

test('가격과 판매량을 따로 정하면 이전 규칙의 독립 입력과 같은 결과가 나온다',()=>{
 // 가격 +3%, 판매량 −2%: 매출은 +0.94%이고 판매량 −2%를 직접 정한 값으로 둔다.
 const G=100*(1.03*0.98-1);
 const typed=draft({sales:manual(G),driver:manual(-2),material:manual(1.5)});
 const old=draft({price:manual(3),volume:manual(-2),material:manual(1.5)});
 const x=S.calculate(f,typed),y=S.calculate(f,old);
 close(x.parts.p,3,1e-9);close(x.parts.q,-2);
 for(const k of ['sales','cost','selling','op','eps'])close(x[k],y[k],1e-6);
 assert.deepEqual(S.sequence(typed),['sales','material','rd','other']);
 // 매출이 그대로여도 가격과 판매량이 서로 반대로 움직이는 경우를 표현할 수 있다.
 const flat=S.calculate(f,draft({sales:manual(0),driver:manual(-100*(1-1/1.03))}));
 close(flat.sales,f.sales,1e-6);close(flat.parts.p,3,1e-9);assert.ok(flat.parts.q<0);
 assert.equal(S.inputOK('driver',-100,'manual'),false);assert.equal(S.inputOK('driver',-99.9,'manual'),true);
 assert.equal(S.inputOK('driver',150,'manual'),true);assert.equal(S.inputOK('driver',150,'same'),false);
 assert.equal(S.valid(typed),true);
 assert.equal(S.valid(draft({sales:manual(1),driver:manual(-100)})),false);
});
test('문서의 재현 사례 · 가격 +3%, 판매량 −2%, 나머지 비용 +2.5%, 수익률 10%',()=>{
 const G=100*(1.03*0.98-1);
 const d={...draft({sales:manual(G),driver:manual(-2),material:empty('unsure'),rd:empty('skip'),other:manual(2.5),
  g:empty('unsure'),r:manual(10),roe:empty('unsure'),per:manual(12)}),methods:['PER','directPER'],basis:'next'};
 const x=S.calculate(f,d);
 close(x.op,3671908.31,0.01);close(x.eps,42909.66,0.01);
 assert.equal(x.values.PER.won,417531);assert.equal(x.values.directPER.won,514916);
 const y=S.calculate(f,{...d,answers:{...d.answers,sales:manual(100*(1.06*0.98-1))}});
 assert.equal(y.values.PER.won,440495);
});
