'use strict';
// Q3.20. Opt in explicitly. No DOM, network calls, prices, or saved-state writes.
const NaruPeers=(()=>{
 const positive=x=>Number.isFinite(x)&&x>0;
 const neutral=['default','similar','unknown','skip','cancel'];
 function blend(profile,id,choice='default'){
  const {code,peers,methods}=profile;
  if(![2,3].includes(peers.length)||new Set([code,...peers]).size!==peers.length+1||
     ![code,...peers].every(c=>/^[0-9A-Z]{6}$/.test(c)))throw Error('비교기업 코드 오류');
  const i=peers.indexOf(choice);
  if(i<0&&!neutral.includes(choice))throw Error('비교기업 선택 오류');
  const key=id==='peg'?'per':id;
  const row=Object.hasOwn(methods,key)?methods[key]:null;
  if(!row)return null;
  const {weight:w,own,values,dates,grade,common}=row;
  if(!Number.isInteger(common)||common<0||common>60||w!==(common>=36?.5:common>=6?.3:0)||
     !dates.length||dates.length>60||dates.some((d,j)=>!/^\d{8}$/.test(d)||(j&&d<=dates[j-1]))||
     (w>0&&(dates.length!==common||!positive(own)))||(!w&&own!==null)||
     values.length!==peers.length||!values.every(positive))throw Error('표본·배수 오류');
  const n=values.length;
  const g=dates.length>=36?'A':dates.length>=24?'B':dates.length>=12?'C':dates.length>=6?'D':'E';
  if(grade!==g||(g==='E'&&dates.length!==1)||(key==='per-normal'&&![3,4,5].includes(row.years)))
   throw Error('기간 기준 오류');
  const weights=peers.map((_,j)=>(1-w)*(1+(j===i?1:0))/(n+(i<0?0:1)));
  const base=(own??0)*w+(1-w)*values.reduce((s,v)=>s+v,0)/n;
  const value=i<0?base:values.reduce((s,v,j)=>s+v*weights[j],(own??0)*w);
  if(!positive(value)||!positive(base))throw Error('배수 범위 오류');
  return Object.freeze({kind:'peer',code,key,grade,choice,value,base,own,weight:w,count:dates.length,
    start:dates[0],end:dates.at(-1),years:row.years,warning:row.warning,
    peers:Object.freeze(peers.map((id,j)=>Object.freeze({id,weight:weights[j],multiple:values[j]})))});
 }
 function apply(result,profile,choice='default'){
  if(!result.projection)throw Error('실적 전망 필요');
  const peerSet=Object.freeze(Object.fromEntries(['per','per-normal','pbr','peg'].map(k=>[k,blend(profile,k,choice)])));
  return Object.freeze({...result,projection:Object.freeze({...result.projection,peerCode:profile.code,peerSet})});
 }
 function report(session,forecast,profile,choice,id){
  const projected=apply(forecast,profile,choice);
  const r=session.report(projected,id);
  if(r.code!==profile.code)throw Error('다른 기업의 비교 자료');
  const b=projected.projection.peerSet[r.method]??null;
  const previous=b?session.evaluate(apply(forecast,profile),r.method).value:null;
  const change=Number.isFinite(previous)&&Number.isFinite(r.valuation.value)?r.valuation.value-previous:null;
  return {...r,comparison:b?{...b,previous,change,why:profile.why,question:profile.question,limits:profile.note}:null};
 }
 // Reprice the counterfactual with the same peer choice. Never subtract a legacy-sector result.
 function effect(session,forecast,profile,choice,id,method){
  if(!Object.hasOwn(forecast.states,id))throw Error('실적 질문 오류');
  const answers=Object.fromEntries(Object.entries(forecast.states).map(([k,v])=>[k,v.index]));
  const prior=session.project({...answers,[id]:2});
  const values=[forecast,prior].map(r=>r.projection?session.evaluate(apply(r,profile,choice),method).value:null);
  return values.every(Number.isFinite)?values[0]-values[1]:null;
 }
 function open(engine,company,input,profile){
  if(company.code!==profile.code||input.code!==profile.code||input.recommended!==profile.recommended)
   throw Error('비교 자료와 기업·추천 불일치');
  const session=engine.open(company,{...input,recommendationReason:profile.recommendationReason});
  function project(answers={}){return session.project(answers)}
  // The anchor for a one-notch answer is neutral; keep all other current answers.
  function compareImpact(f,choice,id=input.recommended){
   const r=report(session,f,profile,choice,id);
   const b=r.comparison;
   if(!b||b.change==null)return r;
   const answers=Object.fromEntries(Object.entries(f.states).map(([k,v])=>[k,v.index]));
   let max=null,missing=0;
   for(const q of Object.keys(answers)){
    const values=[2,1,3].map(i=>{
     const a=project({...answers,[q]:i});
     return a.projection?session.evaluate(apply(a,profile),id).value:null;
    });
    if(!values.every(Number.isFinite)){missing++;continue}
    const diff=Math.max(...values.slice(1).map(v=>Math.abs(v-values[0])));
    if(!max||max.diff<diff)max={question:q,diff};
   }
   const larger=max&&!missing?Math.abs(b.change)>max.diff:null;
   return {...r,comparison:{...b,max,missing,larger,
    explanation:larger?'비교기업 선택은 한 주 전체의 배수를 바꿔요. 제품에 대한 답은 해당 사업의 실적부터 바꿔요.':null}};
  }
  return {project,compareImpact,
   methods:(f,choice)=>session.methods(apply(f,profile,choice)),
   report:(f,choice,id)=>report(session,f,profile,choice,id),
   effect:(f,choice,id,method)=>effect(session,f,profile,choice,id,method)};
 }
 return Object.freeze({blend,apply,report,effect,open});
})();
if(typeof module!=='undefined')module.exports=NaruPeers;
