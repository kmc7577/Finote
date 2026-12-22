'use strict';
const FinoteMultiples=(()=>{
  const positive=n=>Number.isFinite(n)&&n>0;
  const knownMarkets=new Set(['KOSPI','KOSDAQ']);
  const statUrl=id=>/^DT_343_\d{4}_S\d{4}$/.test(id??'')?'https://kosis.kr/statHtml/statHtml.do?orgId=343&tblId='+encodeURIComponent(id):null;
  function industry(kosis,market,sector,kind){
    if(!knownMarkets.has(market)||!sector||!['PER','PBR'].includes(kind)||!['ok','partial'].includes(kosis?.status))return null;
    const table=kosis.tables?.[market==='KOSPI'?'kospiSector':'kosdaqSector'];
    const url=statUrl(table?.id);
    if(!url||!Array.isArray(table.rows))return null;
    const accounts={PER:'주가이익비율',PBR:'주가순자산비율'};
    // Anchor the window to the market table, not the last reported month of a stale sector.
    const monthly=table.rows.filter(r=>Array.isArray(r)&&/^\d{4}(0[1-9]|1[0-2])$/.test(r[0]));
    const period=monthly.reduce((m,r)=>r[0]>m?r[0]:m,'');
    if(!period)return null;
    const ym=i=>String(Math.floor(i/12))+String(i%12+1).padStart(2,'0');
    const end=Number(period.slice(0,4))*12+Number(period.slice(4))-1;
    const window=Array.from({length:12},(_,i)=>ym(end-11+i));
    const observations=new Map();
    for(const [date,name,account,,value,unit] of monthly){
      if(name!==sector||account!==accounts[kind]||!window.includes(date))continue;
      if(observations.has(date)||unit!=='배'||!positive(value))return null;
      observations.set(date,value);
    }
    if(observations.size!==12)return null;
    const multiple=12/window.reduce((sum,k)=>sum+1/observations.get(k),0);
    if(!positive(multiple))return null;
    const label=m=>m.slice(0,4)+'년 '+Number(m.slice(4))+'월';
    const periodLabel=label(window[0])+'~'+label(period)+' · 12개월 조화평균';
    return {kind,multiple,market,sector,period,periodLabel,months:12,start:window[0],id:table.id,url,
      source:'KOSIS(작성기관: 한국거래소)',extracted:kosis.extracted??null};
  }
  function value(metric,ref){
    if(!positive(metric)||!positive(ref?.multiple))return null;
    const won=metric*ref.multiple;
    return Number.isFinite(won)?{...ref,metric,won}:null;
  }
  return {industry,value,statUrl};
})();
if(typeof module!=='undefined')module.exports=FinoteMultiples;
