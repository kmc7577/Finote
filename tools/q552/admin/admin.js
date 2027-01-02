"use strict";
const $ = id => document.getElementById(id);
const groups = [["volume","과자가 더 많이 팔릴지"],["price","한 봉지에 얼마를 받을지"],["none","어려운 질문은 없었어요"]];
function clear(){
  $("report").hidden=true;
  $("bars").replaceChildren();
  $("total").textContent=$("state").textContent="";
  $("status").textContent="집계를 확인하고 있어요.";
}
let generation=0;
async function load(){
  const current=++generation;
  clear();
  $("reload").disabled=true;
  try {
    const res=await fetch("/api/admin/summary",{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8000)});
    if(!res.ok)throw Error(String(res.status));
    const v=await res.json();
    if(current!==generation)return;
    if(v.version!=="v1" || v.code!=="snack" || v.notice!=="survey-v1" || v.days!==30 ||
       !Number.isSafeInteger(v.asOf) || typeof v.enabled!=="boolean" ||
       !groups.every(([k])=>Number.isSafeInteger(v.counts[k])&&v.counts[k]>=0) ||
       groups.reduce((sum,[k])=>sum+v.counts[k],0)!==v.total) throw Error();
    $("status").textContent=new Date(v.asOf).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"})+" 한국 시간";
    $("total").textContent=v.total.toLocaleString("ko-KR")+"건";
    $("state").textContent=v.enabled?"시험 접수 중":"접수 중지";
    $("empty").hidden=!!v.total;
    if(v.total) for(const [key,label] of groups){
      const count=v.counts[key];
      const row=document.createElement("div");
      const value=document.createElement("b");
      row.className="row";
      row.append(label);
      value.textContent=count+"건 · "+(count/v.total*100).toLocaleString("ko-KR",{maximumFractionDigits:1})+"%";
      row.append(value);
      const bar=document.createElement("progress");
      bar.max=v.total;
      bar.value=count;
      bar.setAttribute("aria-label",label);
      $("bars").append(row,bar);
    }
    $("report").hidden=false;
  } catch(e) {
    if(current!==generation)return;
    clear();
    $("status").textContent=["401","403"].includes(e.message)?"관리자 인증을 다시 확인해 주세요.":"지금은 집계를 확인할 수 없어요. 잠시 후 새로고침해 주세요.";
  } finally {if(current===generation)$("reload").disabled=false;}
}
$("reload").onclick=load;
window.addEventListener("pageshow",load);
window.addEventListener("pagehide",()=>{generation++;clear();});
