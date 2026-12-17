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
    const rows=table.rows.filter(r=>Array.isArray(r)&&r[1]===sector&&r[2]===accounts[kind]&&/^\d{4}(0[1-9]|1[0-2])$/.test(r[0])&&r[5]==='배');
    const period=rows.reduce((m,r)=>r[0]>m?r[0]:m,'');
    const now=rows.filter(r=>r[0]===period);
    if(now.length!==1||!positive(now[0][4]))return null;
    return {kind,multiple:now[0][4],market,sector,period,id:table.id,url,source:'KOSIS(작성기관: 한국거래소)',extracted:kosis.extracted??null};
  }
  function value(metric,ref){
    if(!positive(metric)||!positive(ref?.multiple))return null;
    const won=metric*ref.multiple;
    return Number.isFinite(won)?{...ref,metric,won}:null;
  }
  return {industry,value,statUrl};
})();
if(typeof module!=='undefined')module.exports=FinoteMultiples;
