'use strict';
const {unzipFirst,parseCorpCodes,pickAccounts,pickEps,toRows}=require('./collect-public-data.cjs');
const fs=require('node:fs');
const codes=['005930','000660','000990','042700','058470','039030','240810'];
async function main(){
 const key=process.env.DART_API_KEY?.trim();
 if(!key)throw Error('DART_API_KEY missing');
 async function api(path,params={},zip=false){
  const url=new URL('https://opendart.fss.or.kr/api/'+path);
  url.search=new URLSearchParams({crtfc_key:key,...params});
  const res=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(45000)});
  if(!res.ok)throw Error('HTTP '+res.status);
  const bytes=Buffer.from(await res.arrayBuffer());
  if(zip&&bytes.readUInt16LE(0)===0x4b50)return unzipFirst(bytes).toString('utf8');
  const status=bytes.toString().match(/<status>(\d{3})<\/status>/);
  if(status)throw Error('DART '+status[1]);
  const j=JSON.parse(bytes.toString());
  if(j.status!=='000')throw Error('DART '+String(j.status).slice(0,3));
  return j;
 }
 const probe=await api('company.json',{corp_code:'00126380'});
 if(probe.stock_code!=='005930')throw Error('Identity mismatch');
 console.log('OpenDART 000');
 const all=parseCorpCodes(await api('corpCode.xml',{},true));
 const selected=codes.map(code=>all.find(x=>x.stock===code));
 if(selected.some(x=>!x))throw Error('Incomplete company list');
 const reports={};
 for(const year of [2023,2025]){
  const j=await api('fnlttMultiAcnt.json',{corp_code:selected.map(x=>x.corp).join(','),bsns_year:year,reprt_code:'11011'});
  reports[year]=j.list;
 }
 const companies=[];
 for(const c of selected){
  const get=y=>pickAccounts(reports[y].filter(x=>x.corp_code===c.corp&&x.currency==='KRW'),y);
  const latest=get(2025),prior=get(2023);
  if(!latest?.years[2025]||!/^\d{14}$/.test(latest.rcept))throw Error('Missing filing '+c.stock);
  const rows=toRows({...prior?.fs===latest.fs?prior.years:{},...latest.years});
  if(rows.length<3)throw Error('Short history '+c.stock);
  const j=await api('fnlttSinglAcntAll.json',{corp_code:c.corp,bsns_year:2025,reprt_code:'11011',fs_div:latest.fs});
  const eps=pickEps(j.list.filter(x=>x.rcept_no===latest.rcept));
  const market=reports[2025].find(x=>x.corp_code===c.corp).corp_cls;
  companies.push([c.stock,c.name,{Y:'KOSPI',K:'KOSDAQ'}[market],'','',eps,latest.fs,latest.rcept,rows]);
  console.log(c.stock,latest.rcept,rows.length);
 }
 const data=JSON.stringify({name:'OpenDART',status:'ok',extracted:new Date().toISOString().slice(0,10),year:2025,report:'사업보고서',companies});
 if(data.includes(key))throw Error('Invalid output');
 fs.writeFileSync('dart-seven.json',data);
}
main().catch(e=>{console.error(/^(DART \d{3}|HTTP \d{3}|DART_API_KEY missing|Identity mismatch|Incomplete company list|(Missing filing|Short history) \d{6})$/.test(e.message)?e.message:'DART request or format failed');process.exitCode=1});
