'use strict';
const FinotePeerIndex=(()=>{
 const defaultMarket=s=>({코스피:'KOSPI',코스닥:'KOSDAQ',유가증권:'KOSPI'}[s]??s??'').toUpperCase();
 const norm=s=>String(s??'').normalize('NFKC').replace(/\(주\)|주식회사|\s/g,'').toUpperCase();
 const industry=s=>String(s??'').match(/^\d{2,5}/)?.[0]??'';
 const source='https://opendart.fss.or.kr/guide/detail.do?apiGrpCd=DS001&apiId=2019002';
 const pairs={'005930':['000660'],'000660':['005930']};
 let last,cache;
 function build(raw){
  if(last===raw&&cache)return cache;
  const vals=Array.isArray(raw?.companies)?raw.companies:[];
  const names=new Set(vals.map(a=>norm(a?.[1])));
  const isPreferred=a=>{const flat=norm(a[1]),stripped=flat.replace(/(?:[0-9]우[A-Z]?|우[A-Z]?)$/,'');return flat!==stripped&&names.has(stripped);};
  const ranks={KOSPI:0,KOSDAQ:1},rows=[],seen=new Set(),by=new Map();
  for(const [code,name,m,k,e,eps,fs,receipt,r] of vals.filter(a=>Array.isArray(a)&&!isPreferred(a)).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))){
   const market=defaultMarket(m), label=norm(name),row=r?.at(-1);
   if(!/^\d{6}$/.test(code)||!label||!(market in ranks)||!Number.isFinite(row?.[1])||row[1]<=0||!/^[0-9]{14}$/.test(receipt??''))continue;
   const cls=industry(k);
   if(seen.has(receipt)||seen.has(label))continue;
   const item={code,name,market,cls,period:row[0],sales:row[1],eps,fs,receipt,ecos:e};seen.add(receipt);seen.add(label);by.set(code,item);rows.push(item);
  }
  last=raw;cache={rows,by,rawCount:vals.length};return cache;
 }
 function recommend(c,raw,limit=3){
  if(!c||c.custom||c.demo||c.quick)return [];
  const {by,rows}=build(raw),code=String(c.stockCode??c.code??''),base=by.get(code),m=defaultMarket(base?.market??c.market),cls=industry(base?.cls??c.ksic);
  const year=base?.period??c.rows?.at(-1)?.[0],sales=base?.sales??c.rows?.at(-1)?.[1],eps=base?.eps??c.eps;
  if(!m||!year||!Number.isFinite(sales)||sales<=0||(!cls&&!pairs[code]))return [];
  return rows.filter(x=>x.code!==code&&norm(x.name)!==norm(c.name)&&x.receipt!==base?.receipt&&x.market===m&&
     x.period===year&&(!base?.fs||base.fs===x.fs)&&(pairs[code]?.includes(x.code)||x.cls&&cls&&x.cls.slice(0,2)===cls.slice(0,2)))
   .map(x=>{const same=cls.length>=3&&x.cls===cls,confirmed=pairs[code]?.includes(x.code)??false;
    const p=confirmed?0:same?1:x.cls.slice(0,3)===cls.slice(0,3)&&cls.length>=3?2:3;
    return {...x,rank:p,size:Math.abs(Math.log(x.sales/sales)),profit:Math.sign(x.eps??0)===Math.sign(eps??0)?0:1,
     reason:confirmed?'두 회사 모두 메모리 반도체 사업을 공시했어요.':same?'같은 DART 세부 업종 '+cls+' · 매출 규모 참고':p===2?'가까운 DART 업종 '+cls.slice(0,3)+' · 비교 참고':'같은 큰 업종 '+cls.slice(0,2)+' · 범위가 넓어요.'};})
   .sort((a,b)=>a.rank-b.rank||a.size-b.size||a.profit-b.profit||a.code.localeCompare(b.code)).slice(0,Math.max(1,Math.min(limit,12)));
 }
 return {build,recommend,source};
})();
if(typeof module!=='undefined')module.exports=FinotePeerIndex;
