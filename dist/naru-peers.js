'use strict';
// Q3.27. Opt in explicitly. No DOM, network calls, prices, or saved-state writes.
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
  if(!Number.isInteger(common)||common<0||common>60||w!==0.4||
     !dates.length||dates.length>60||dates.some((d,j)=>!/^\d{4}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/.test(d)||(j&&d.slice(0,6)<=dates[j-1].slice(0,6)))||
     dates.length!==common||!positive(own)||
     values.length!==peers.length||!values.every(positive))throw Error('표본·배수 오류');
  const n=values.length;
  const g=dates.length>=36?'A':dates.length>=24?'B':dates.length>=12?'C':dates.length>=6?'D':'E';
  if(grade!==g||(key==='per-normal'&&![3,4,5].includes(row.years)))
   throw Error('기간 기준 오류');
  const weights=peers.map((_,j)=>(1-w)*(1+(j===i?1:0))/(n+(i<0?0:1)));
  const base=(own)*w+(1-w)*values.reduce((s,v)=>s+v,0)/n;
  const value=i<0?base:values.reduce((s,v,j)=>s+v*weights[j],(own)*w);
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
 return Object.freeze({blend,apply});
})();
if(typeof module!=='undefined')module.exports=NaruPeers;
