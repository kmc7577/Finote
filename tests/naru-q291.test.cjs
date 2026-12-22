'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict'), vm=require('node:vm');
const cx=require('../scripts/naru-q28-check.cjs')();
const api=vm.runInContext('NaruQ28',cx);
const company=vm.runInContext("pubCompanies().find(c=>c.code==='189690')",cx);
const receipt='20250916000173', scope='CFS', code='189690';
const proof=()=>({
 version:'Q2.9.1',code,receipt,align:true,engineScope:scope,engineEnd:'2025-06-30',scale:1,
 period:'2025년 6월기',target_period:'2027년 6월기',engineSalesWon:32888840000,engineOpWon:4399160000,
 op:4399159063,sales:32888839235,allocation:'ratio',recommended:'rim',recommendationReason:'연결 자본',
 questions:[{active:true,group:'서식',driver_key:'volume',id:'q',base_won:12575669000}],
 cost:{ok:true,rule:'margin'},
 fiscalWindow:{start:'2024-07-01',endMonth:6,target:'2027-06-30',receipt,scope,source:'제17기 사업보고서 표지'},
 verifiedStatement:{end:'2025-06-30',scope,receipt,source:'연결 주석 20·29 및 주식의 총수',
  netWon:4545416888,parentWon:4550569575,dividendWon:1318438000,
  issued:27321969,own:953207,common:26368762,equityWon:75146475533},
 planning:{pretaxWon:3864070082,taxWon:-681346806,currentTaxWon:153202000,
  operatingWon:4399159063,expenseWon:0,expenseCeilingWon:0,source:'법인세 주석',note:'당기 법인세 유지'}
});
test('Q291 dated fiscal window, fixed current tax and report round trip',()=>{
 const row=proof(), saved=JSON.stringify(row), session=api.open(company,row);
 const base=session.project(), r=session.project({q:3}), m=session.report(r);
 assert.equal(m.window.target,'2027-06-30');assert.equal(m.window.months,24);
 assert.equal(r.projection.model.start,'2025-06-30');assert.equal(r.projection.model.target,m.window.target);
 assert.ok(Math.abs(base.netWon-3710868082)<.01);
 const delta=12575669000/20*4399160000/32888840000;
 assert.ok(Math.abs(r.netWon-base.netWon-delta)<.01);
 assert.ok(Math.abs(r.pretaxWon-r.netWon-153202000)<.01);
 assert.equal(m.valuation.state,'추천');
 session.report(r,'nav');assert.equal(session.evaluate(r).value,m.valuation.value);
 assert.equal(JSON.stringify(row),saved);
 assert.equal(vm.runInContext('FinoteBusiness.prepare',cx)(company).h.end,'2025-12-31');
});
test('Q291 rejects unverified or mismatched fiscal calendars and expense double counting',()=>{
 for(const changes of [{start:'2025-01-01'},{endMonth:12},{target:'2027-12-31'},{scope:'OFS'},{source:''}]){
  const d=proof();Object.assign(d.fiscalWindow,changes);assert.throws(()=>api.open(company,d));
 }
 for(const changes of [{currentTaxWon:-1},{operatingWon:10},{expenseWon:1},{taxWon:1},{source:''}]){
  const d=proof();Object.assign(d.planning,changes);assert.throws(()=>api.open(company,d));
 }
 const d=proof();Object.assign(d.planning,{expenseWon:100,expenseCeilingWon:100});
 assert.throws(()=>api.open(company,d));
});
test('Q291 reviewed expense removed only once across answers and years',()=>{
 const d=proof();Object.assign(d.planning,{expenseWon:1000000,expenseCeilingWon:1000000});
 d.cost={rule:'linked',ok:true,variableBaseWon:d.sales,variableWon:d.sales/2};
 const s=api.open(company,d),zero=s.project(),up=s.project({q:3});
 assert.ok(Math.abs(zero.opWon-4400159063)<.01);
 assert.ok(Math.abs(up.opWon-zero.opWon-12575669000/40)<.01);
 assert.equal(s.project({q:5}).opWon,zero.opWon);
 assert.equal(s.project({q:6}).opWon,zero.opWon);
});

const issuer=vm.runInContext("pubCompanies().find(c=>c.code==='123010')",cx);
const rolling=()=>({
  "version": "Q2.9.1",
  "code": "123010",
  "receipt": "20260320001397",
  "align": true,
  "engineScope": "CFS",
  "engineEnd": "2026-09-30",
  "scale": 1,
  "period": "2025년 10월~2026년 9월",
  "target_period": "2027년 연간",
  "engineSalesWon": 32784586022,
  "engineOpWon": -793209306,
  "op": -793209306,
  "sales": 32784586022,
  "allocation": "ratio",
  "parentWon": -5221506221,
  "recommended": "pbr",
  "questions": [{active:true,group:"센서",driver_key:"volume",id:"q",base_won:4924037623}],
  "cost": {
    "ok": true,
    "rule": "margin"
  },
  "recommendationReason": "분기 자본 검산",
  "rollForward": {
    "end": "2026-09-30",
    "scope": "CFS",
    "receipt": "20261112000496",
    "receipts": [
      "20260320001397",
      "20261112000496"
    ],
    "salesWon": 32784586022,
    "opWon": -793209306,
    "pretaxWon": -2847167533,
    "taxWon": 2374338688,
    "netWon": -5221506221,
    "parentWon": -5221506221,
    "dividendWon": 0,
    "equityWon": 33974096040,
    "issued": 20215767,
    "own": 119773,
    "common": 20095994,
    "additionalCommon": 8934114,
    "proceedsWon": 16000998174,
    "issueFeesWon": null,
    "forecastCommon": 29030108,
    "adjustedEquityWon": 49975094214,
    "dividendNote": "누적 결손과 과거 무배당을 근거로 2027년까지 배당이 없다고 가정해요.",
    "annual": [
      38376486409,
      207964299,
      -1348828031,
      1939559313,
      -3288387344,
      -3288387344
    ],
    "recent": [
      24884935234,
      -33340114,
      -730902274,
      693464144,
      -1424366418,
      -1424366418
    ],
    "previous": [
      30476835621,
      967833491,
      767437228,
      258684769,
      508752459,
      508752459
    ],
    "issuePriceWon": 1791,
    "paidDate": "2026-12-11",
    "equityChangesWon": [
      26418953011,
      -1424366418,
      374580210,
      6199996850,
      642807343,
      1488921348,
      426315820,
      -153112124
    ],
    "equityOrder": "기초·순손익·확정급여재측정·증자·전환사채발행·사채전환·주식선택권부여·자기주식처분손실",
    "preferred": 0,
    "asOf": "2026-12-22",
    "source": "연결 손익 및 12월 11일 유상증자 결과",
    "shareNote": "9월 말 유통주식과 12월 납입분만 반영"
  }
});
test('Q291 combines three statements and includes a paid capital increase exactly once',()=>{
 const d=rolling(),original=JSON.stringify(d);
 const s=api.open(issuer,d),base=s.project();
 const loss=-3288387344-1424366418-508752459;
 assert.ok(Math.abs(base.netWon-loss)<.01);
 const book=(33974096040+8934114*1791+loss*1.25)/(20215767-119773+8934114);
 assert.ok(Math.abs(base.bps-book)<1e-7);
 assert.equal(JSON.stringify(d),original);
 assert.equal(api.open(issuer,d).project().bps,base.bps);
});
test('Q291 rejects unmatched proceeds, double counting, future payment and period mismatch',()=>{
 for(const changes of [{adjustedEquityWon:33974096040},{forecastCommon:20095994},{paidDate:'2026-12-23'},
  {proceedsWon:0},{netWon:0},{end:'2026-06-30'},{issueFeesWon:-1},{scope:'OFS'}]){
  const d=rolling(); Object.assign(d.rollForward,changes);assert.throws(()=>api.open(issuer,d));
 }
 const d=rolling();d.verifiedStatement=d.rollForward;assert.throws(()=>api.open(issuer,d));
});
