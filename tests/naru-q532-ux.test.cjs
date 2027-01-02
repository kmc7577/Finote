'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {costReversal, gapEok, gapWon, plainReason, reportStory, smallGap} = require('../landing/lib/report-story.ts');
const {evidence, productStory, rateSource, scaleNote} = require('../landing/lib/product-story.ts');

function fixture() {
  const question = {
    id:'a', product:'초코쿠키', group:'과자', driver:'판매량', active:true, axis:'quantity',
    choices:['많이 감소','조금 감소','비슷해요','조금 증가','많이 증가','잘 모르겠어요','건너뛰기'],
    scope:'모든 과자 매출', source:'과자 매출표', calibration:{
      version:'Q5.5', kind:'issuer', rates:[-.1,-.05,0,.05,.1,0,0], horizon:24, n:14,
      status:['이 방향은 부족','이 방향은 부족'], why:'회사 자료를 봤어요.', source:'회사 판매량',
      fallback:{version:'Q4.4-v1',source:'시장 통계',n:9,horizon:24,why:'전체 과자 시장을 봤어요.'}
    },
  };
  const input = {code:'000001',period:'2025년',target_period:'2027년',questions:[question],cost:{rule:'margin'}};
  const output = {
    base:{salesWon:200e8,opWon:20e8,netWon:16e8,valuation:{value:1000}},
    report:{
      answers:{a:{index:3,pct:5,status:'선택'}},valuation:{value:1000.25},salesWon:205e8,opWon:20.5e8,netWon:16.4e8,
      businesses:[{name:'과자',amount:100e8,quantity:1.05,delta:5e8,opDelta:.5e8,costDelta:4.5e8}]
    },
    effects:[{id:'a',sales:5e8,op:.5e8,value:.25}]
  };
  return {input,output,question};
}

test('1원 미만이면 사업 범위와 반올림한 금액이 같은 이유를 보여 주고 0과 구분한다',()=>{
  const {input, output} = fixture();
  const story=reportStory(input,output);
  assert.equal(story.scope,'과자 기준 매출 100억 원');
  assert.match(story.answerText,/조금 증가.*나루의 가정.*\+5%.*회사·제품 자료/);
  assert.match(story.impact,/매출 \+5억 원.*영업비용 \+4.50억 원.*영업이익 \+0.50억 원/);
  assert.equal(story.steps[0].amount,story.steps[1].amount);
  assert.equal(story.steps[1].difference,'+0.25원');
  assert.match(story.detail,/1원 미만.*반올림.*같아요/);
  assert.doesNotMatch(smallGap(1000.49,1000.51),/같아요/);
  for(const x of [null,1000,1001]) assert.equal(smallGap(x,1000),'');
  assert.equal(gapWon(0),'변화 없음');
  assert.equal(gapWon(-.000001),'0.00001원 미만 감소');
  assert.equal(gapEok(170.52e8),'+170.52억 원');
  assert.equal(gapEok(-10004.25e8),'−10,004.25억 원');
});

test('선택한 방향에 쓴 시장·회사 자료를 구분하고 보정한 버전만 명시한다',()=>{
  const {question:q} = fixture();
  assert.equal(rateSource(q,1),'시장 통계');
  assert.match(scaleNote(q,0),/시장 통계.*다를 수/);
  assert.match(evidence(q,1),/9건.*시장 통계/);
  assert.equal(rateSource(q,4),'회사·제품 자료');
  for (const index of [undefined,2,5,6]) assert.equal(scaleNote(q,index),'');
  const up={market:true,label:'출하량',n:4,risk:.03,finding:'회사 자료 확인',method521:'조정',source:'시장'};
  q.calibration.review520={up};
  assert.equal(rateSource(q,3),'시장 통계');
  assert.match(evidence(q,4),/Q5\.21$/);
  up.version529='Q5.29';
  assert.match(evidence(q,4),/Q5\.29$/);
  assert.doesNotMatch(evidence(q,1),/Q5\.29/);
});

test('답을 보류한 경우에는 유지 전망이나 변화 폭의 출처로 꾸미지 않는다',()=>{
  const {input, output} = fixture();
  const r=output.report;
  Object.assign(r,output.base);
  Object.assign(r.businesses[0],{quantity:1,delta:0,opDelta:0,costDelta:0});
  output.effects[0]={id:'a',sales:0,op:0,value:0};
  for(const [index,status] of [[2,'유지'],[5,'모름'],[6,'건너뛰기']]) {
    r.answers.a={index,status,pct:0};
    const row=productStory(input,output).groups[0].rows[0];
    assert.match(row.answer,index===2?/비슷해요.*유지/:/판단 보류/);
    assert.doesNotMatch(row.source,/회사 판매량|시장 통계/);
    const report=reportStory(input,output);
    assert.equal(report.impact,'');
    assert.equal(report.unresolved.includes(status+' 1개'),index!==2);
  }
});

test('판매가 늘어도 영업손실이 커지는 비용 가정과 반대 방향을 설명한다',()=>{
  assert.match(costReversal(8.96e8,-3.56e8,'매출'),/비용이 매출보다 더 많이 늘어.*이익이 줄었어요.*비용이 그대로/);
  assert.match(costReversal(-8.96e8,3.56e8,'매출'),/더 많이 줄어.*이익이 늘었어요/);
  assert.equal(costReversal(1,.3,'매출'),'');
});

test('검토한 회사와 원문, 직전 자료 버전이 모두 일치해야 추천 설명을 이어 쓴다',()=>{
  const {reasons522}=require('../landing/lib/reasons522.ts');
  const [code,reviewed]=Object.entries(reasons522)[0];
  const next={code,inputDigest:'next',parent527:reviewed.digest,recommendationReason:reviewed.before};
  assert.equal(plainReason(next),reviewed.after);
  assert.equal(plainReason({...next,parent527:'other'}),reviewed.before);
  assert.equal(plainReason({...next,recommendationReason:'다른 사유'}),'다른 사유');
});

// 빌드하지 않은 저장소에서도 위 단위 검사를 실행할 수 있다. 배포본 전수 검사는 명시한 엔진만 읽는다.
if (process.env.NARU_Q532_ENGINE) test('빌드의 회사별 워커에서 답별 설명과 혼합 응답 PDF를 검증한다',t=>{
  const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
  const {researchPdf}=require('../landing/lib/research-pdf.ts');
  const engine=process.env.NARU_Q532_ENGINE;
  const read=(...parts)=>fs.readFileSync(path.join(engine,...parts),'utf8');
  const catalog=process.env.NARU_Q532_CATALOG ? JSON.parse(fs.readFileSync(process.env.NARU_Q532_CATALOG,'utf8')) :
    require('../landing/lib/active-catalog.json');
  const shared=new vm.Script(read('projection-core.js'));
  const {body}=JSON.parse(read('report-fonts.json'));
  const fonts={body:{font:Buffer.from(body.font,'base64'),metrics:Buffer.from(body.metrics,'base64'),length:body.length}};
  const stats={companies:0,questions:0,small:0,same:0,reversed:0,source:{},pdf:0,pages:0};
  for(const [code,{digest,questions}] of Object.entries(catalog)) {
    const input=JSON.parse(read('studies',code+'-'+digest+'.json'));
    assert.equal(input.inputDigest,digest);
    const qs=input.questions.filter(q=>q.active);
    assert.equal(qs.length,questions);
    let result;
    const cx=vm.createContext({console,URL,structuredClone,self:{postMessage:r=>{result=r}},
      importScripts(f){assert.equal(f,'../projection-core.js');shared.runInContext(cx)}});
    vm.runInContext(read('company',code+'.js'),cx);
    function run(data) {
      result=null;
      cx.self.onmessage({data});
      assert.ok(result && !result.error,result?.error);
      return result;
    }
    const base=run({input}).report;
    const held=Object.fromEntries(qs.map(q=>[q.id,2]));
    stats.companies++;
    for (const q of qs) {
      stats.questions++;
      for (const index of [1,3]) {
        const source=rateSource(q,index);
        assert.ok(source,q.id);
        stats.source[source]=(stats.source[source]||0)+1;
      }
      const output=run({answers:{...held,[q.id]:3},explain:true});
      const story=reportStory(input,output);
      const effect=output.effects.find(e=>e.id===q.id);
      const before=base.valuation.value,after=output.report.valuation.value;
      assert.equal(story.focusId,q.id);
      assert.equal(story.steps[1].difference,gapWon(after-before));
      assert.equal(story.steps[1].difference,gapWon(effect.value));
      assert.ok(story.scope,q.id);
      if(effect.sales*effect.op<0) { stats.reversed++; assert.ok(story.caution,q.id); }
      if(before!==after && Math.abs(after-before)<1) {
        stats.small++;
        assert.match(story.detail,/1원 미만/);
        if(Math.round(before)===Math.round(after)) {
          stats.same++;
          assert.match(story.detail,/반올림.*같아요/);
        }
      }
    }
    const answers=Object.fromEntries(qs.map((q,i)=>[q.id,i%2?1:3]));
    const choice=input.peerProfile?.peers[0] ?? 'skip';
    const output=run({answers,choice,explain:true});
    const sensitivity=run({answers,choice,sensitivity:true}).sensitivity;
    const products=productStory(input,output);
    assert.doesNotMatch(JSON.stringify([reportStory(input,output),products]),/undefined|NaN|Infinity/);
    const pdf=researchPdf({input,output,answers,sensitivity,fonts,date:'2026.12.24'});
    assert.deepEqual([...pdf.missing],[],code);
    stats.pdf++;
    stats.pages+=pdf.pages;
  }
  assert.equal(stats.companies,200);
  assert.equal(stats.questions,Object.values(catalog).reduce((sum,row)=>sum+row.questions,0));
  t.diagnostic(JSON.stringify(stats));
});
