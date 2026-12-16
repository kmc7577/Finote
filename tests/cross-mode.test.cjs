const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {join,dirname}=require('node:path');
const {readFileSync}=require('node:fs');
const S=require('../dist/simple/model.js');
const T=require('../dist/trend/model.js');
const P=require('../dist/practice.js');
const W=require('./load-model.cjs');
const read=name=>readFileSync(join(__dirname,'../dist',name),'utf8');

test('S1과 S2 기본값을 구별하고 같은 가정에서는 두 값을 대조한다',()=>{
 const s1=S.newState('virtual','2026-12-16'),s2=T.newState('a','2026-12-16');
 assert.equal(S.analyze(s1).cur.perWon,15000);
 assert.equal(T.analyze(s2).cur.perWon,17121);
 for(const [price,volume] of [[0,0],[2,-5],[2.25,-5],[-50,-50],[2,10]]){
  const ctx=T.context(s2);
  for(const it of ctx.items){
   const pct=it.segId==='food'?(it.kind==='price'?price:volume):0;
   (s1.answers[it.segId]??={})[it.kind]={dir:pct===0?'same':pct<0?'down':'up',pct,src:'mine'};
   s2.changes[it.key]=T.makeChange(ctx,it.key,'mine',pct,null,'검산');
  }
  const a=S.analyze(s1).cur,b=T.analyze(s2).cur;
  const op=600*(.4+price/100)*(1+volume/100)+160-270;
  for(const r of [a,b]){
   assert.ok(Math.abs(r.op-op)<1e-8);
   assert.equal(r.perWon,op>5?Math.round((op-5)*120):null);
   assert.equal(r.evWon,(op+70)*8>100?Math.round(((op+70)*8-100)*10):null);
  }
 }
});
test('실제 3사에 같은 EPS·PER을 넣어 웹 계산과 S2를 대조한다',()=>{
 for(const id of ['ss','sk','nv']){
  const c=W.companies.find(x=>x.id===id),s=T.newState(id,'2026-12-16');
  s.multiples.per=10;
  const a=T.analyze(s);
  const p=W.projection(c,{...W.newEstimate(c),mode:'direct',direct:a.cur.eps,pe:10});
  assert.equal(p.p,a.cur.perWon);
  assert.equal(a.cur.evWon,null);
 }
});
test('08·09 가상 상점 · 판매량과 가격 효과를 합치고 한 답만 되돌린다',()=>{
 const a=P.shop([10400,9500]);
 assert.deepEqual(a,{sales:98800000,cost:57000000,profit:11800000,volumeEffect:-2000000,priceEffect:3800000});
 assert.equal(P.shop([10400,10000]).profit-a.profit,2200000);
 assert.equal(P.shop([10000,11000]).profit-2000000,12000000);
});
test('10 구독과 중개 매출에는 거래액을 합산하지 않는다',()=>{
 const old=P.platform([1000,100,1000]),cur=P.platform([1100,120,800]);
 assert.equal(old.sales,1120000000);
 assert.equal(cur.sales-old.sales,-28000000);
 assert.equal(P.platform([1100,120,1000]).sales-cur.sales,240000000);
 assert.equal(cur.profit,undefined);
});
test('09 연습 흐름에서 방향만 선택하면 폭은 미정이다. 비교 후 원본을 복구한다',()=>{
 let page;
 const root={focus(){}};
 const ctx=vm.createContext({dlg:{querySelector:()=>root},popup:(title,body)=>page=body});
 vm.runInContext(read('practice.js')+';startPractice()',ctx);
 const click=trial=>root.onclick({target:{closest:()=>({dataset:{trial}})}});
 click('up');assert.match(page,/앱이 제시/);
 click('later');assert.match(page,/폭 미정/);click('unsure');assert.match(page,/판단 유보/);
 click('again');click('up');click('example');click('down');click('example');
 assert.match(page,/1,180만 원/);assert.match(page,/앱 예시 선택/);
 click('toggle');assert.match(page,/220만 원/);click('toggle');assert.match(page,/1,180만 원/);
 click('switch');for(const x of ['up','up','down']){click(x);click('example')}
 assert.match(page,/2,800만 원 감소/);
});
for(const [index,hash,expected] of [['index.html','','삼성전자'],['trend/index.html','#ss','삼성전자'],['simple/index.html','#virtual','가상 A사']]){
 test('정적 파일과 스크립트 초기화 '+index,()=>{
  const nodes={},saved={};
  function element(id){
   return nodes[id]??={dataset:{},style:{},classList:{add(){},remove(){}},innerHTML:'',textContent:'',clientWidth:0,querySelector:element,querySelectorAll:()=>[],addEventListener(){},removeEventListener(){},focus(){},prepend(){},append(){},insertAdjacentHTML(){},close(){},showModal(){},setAttribute(){}};
  }
  const ctx=vm.createContext({
   document:{body:element('body'),getElementById:id=>element('#'+id),querySelector:element,querySelectorAll:()=>[],createElement:element,addEventListener(){}},
   window:null,addEventListener(){},scrollTo(){},localStorage:{getItem(k){return saved[k]??null},setItem(k,v){saved[k]=v}},
   location:{hash,pathname:'/'},history:{replaceState(){}},ResizeObserver:class{observe(){} disconnect(){}},requestAnimationFrame(){},cancelAnimationFrame(){},setTimeout(){},clearTimeout(){},
  });
  ctx.window=ctx;
  for(const [,file] of read(index).matchAll(/<link [^>]*href="([^"]+)"/g))read(join(dirname(index),file));
  for(const [,file] of read(index).matchAll(/<script src="([^"]+)"/g))vm.runInContext(read(join(dirname(index),file)),ctx,{filename:file});
  assert.ok(nodes['#main'].innerHTML.includes(expected));
  if(index==='index.html'){
   const run=src=>vm.runInContext(src,ctx);
   const html=()=>nodes['#main'].innerHTML;
   const act=(q,value='')=>run('questionView.action(active(),'+JSON.stringify({q,value})+')');
   run('guidePopup()');
   assert.match(html(),/간단 분석 시작/);
   // 0.4에서 가격·판매량으로 답한 초안은 그 답과 화면, 결과 그대로 다시 열린다.
   run("state.questions={ss:Object.assign(FinoteQuestions.empty(active()),{at:'price',answers:{price:'1'}})}");
   run('navigate(7)');
   assert.match(html(),/제품 하나/);
   assert.doesNotMatch(html(),/추세 모드|%|영업이익|달라질 부분/);
   assert.equal((html().match(/data-q="pick"/g)||[]).length,6);
   assert.doesNotMatch(html(),/%|영업이익/);
   act('next');
   assert.match(html(),/그 가격이면/);
   act('pick','0');
   assert.match(html(),/8.09%/);
   assert.doesNotMatch(html(),/영업이익 변화|조 원/);
   act('next');
   act('pick','unsure');
   assert.match(html(),/0.96원/);
   act('next');
   assert.match(html(),/영업이익 변화/);
   const initial=html();
   act('compare','cost');
   assert.match(html(),/원래 예상으로/);
   act('compare');
   assert.equal(html(),initial);
   run("navigate(6,'nv')");
   // 새 질문은 가격·판매량을 따로 묻지 않고 매출 하나와 비용만 묻는다.
   assert.match(html(),/내년 NAVER 매출은 어떻게/);
   assert.doesNotMatch(html(),/광고 한 건|그 가격이면|모두 합치면|판매량/);
   assert.equal((html().match(/data-q="pick"/g)||[]).length,6);
   assert.match(html(),/data-q="next"[^>]*disabled/);
   act('pick','-1');act('pick','1');act('pick','-1');
   act('next');
   assert.match(html(),/100원어치/);
   assert.doesNotMatch(html(),/모두 합치면/);
   act('back');
   assert.match(html(),/내년 NAVER 매출은 어떻게/);
   run("navigate(7,'ss')");
   assert.equal(html(),initial);
   act('go','price');act('pick','-2');act('next');act('pick','1');
   act('next');assert.match(html(),/모두 합치면/);
   act('pick','0');act('next');act('next');
   assert.match(html(),/영업이익 변화/);
   const json=JSON.parse(saved['finote-preview-03']);
   assert.equal(json.questions.nv.answers.sales,'-1');
   assert.equal(json.questions.nv.answers.price,undefined);
   assert.equal(json.questions.ss.answers.total,'0');
   assert.equal(json.questions.ss.at,'result');
   assert.equal(run('webBackup.decode(webBackup.encode(state)).questions.ss.at'),'result');
   run("navigate(5)");assert.match(html(),/이어서 답하기/);
   run("location.hash='#simple-04';navigate(routePage())");
   assert.match(html(),/내 답으로 본 삼성전자/);
   assert.equal(vm.runInContext('parseNum("8,5")',ctx),NaN);
  }
 });
}

test('이전 모드의 일반 웹 주소와 기업별 즐겨찾기를 새 질문으로 보낸다',()=>{
 for(const [name,hash,expected] of [['simple','','../#simple'],['trend','#sk','../#simple/sk'],['trend','','../#simple']]){
  let redirect='';
  vm.runInNewContext(read(name+'/app.js'),{location:{protocol:'https:',hash,replace:v=>{redirect=v}},window:{}});
  assert.equal(redirect,expected);
 }
});
