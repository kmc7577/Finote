'use strict';
const FinoteDartModel=(()=>{
const known=x=>Number.isFinite(x);
const positive=x=>known(x)&&x>0;
const rate=x=>known(x)&&x>=-100&&x<=1000;
const money=x=>known(x?.value)&&typeof x.currency==='string'&&x.currency.length===3;
function forecast(data,coef,company={}){
 const a=data?.statement??{},c=data?.common??{};
 const annual=data?.reportCode==='11011';
 const observed=money(a.sales)&&money(a.operating)&&a.sales.currency===a.operating.currency&&a.sales.value>0;
 const H=typeof FinoteForecastHorizon==='undefined'?null:FinoteForecastHorizon;
 const observedEnd=typeof data?.periodEnd==='string'?data.periodEnd:typeof data?.end==='string'?data.end:null;
 const end=observedEnd||(data?.year?String(data.year)+'-12-31':null),months=H?.months(end)??null;
 const factor=H?H.multiplier(coef.sales,months):rate(coef.sales)?1+coef.sales/100:null;
 const sales=annual&&money(a.sales)&&a.sales.value>0&&rate(coef.sales)&&Number.isFinite(factor)?a.sales.value*factor:null;
 const financial=/^6[4-6]/.test(String(company.ksic??''));
 const op=sales!==null&&observed&&!financial?sales*a.operating.value/a.sales.value:null;
 const eps=annual&&known(c.basicEps)&&rate(coef.eps)?c.basicEps*(1+coef.eps/100):null;
 const bps=annual&&known(c.bps)&&rate(coef.bps)?c.bps*(1+coef.bps/100):null;
 return {annual,sales:known(sales)?sales:null,op:known(op)?op:null,margin:observed?a.operating.value/a.sales.value:null,
   currency:a.sales?.currency??null,eps:known(eps)?eps:null,bps:known(bps)?bps:null,target:annual&&H?H.TARGET:null,
   baseEnd:annual?end:null,baseKnown:!!observedEnd,months:annual?months:null};
}
function valuation(candidate,ref){
 return positive(candidate)&&positive(ref?.multiple)&&known(candidate*ref.multiple)?{...ref,metric:candidate,won:candidate*ref.multiple}:null;
}
function perEligibility(company,data){
 const k=company?.ksic??'';
 if(/^6[4-6]/.test(k))return '금융업은 장부가치·수익성 기준부터 검토해요.';
 if(/^(19|20|24|26|30|31|41|42|50|51)/.test(k))return '이익 변동이 큰 산업이에요. 정상화 이익의 근거 없이 PER 추정가를 표시하지 않아요.';
 if(!k)return '업종 코드가 없어 PER의 적용 대상을 판정할 수 없어요.';
 if((data?.statement?.net?.value??0)<=0)return '확인된 순이익이 양수여야 PER로 비교할 수 있어요.';
 return null;
}
return {forecast,valuation,perEligibility};
})();
if(typeof module!=='undefined')module.exports=FinoteDartModel;
