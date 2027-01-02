"use client";
import {useEffect, useRef, useState} from "react";

const enabled = process.env.NEXT_PUBLIC_NARU_INVITE_BETA==="1" && process.env.NEXT_PUBLIC_NARU_MEASURE==="1";
const prefix = "naru-flow-v1-";
const steps = ["intro","questions","forecast","valuation","report"] as const;
type Stage=typeof steps[number];
type Entry={key:string;token:string;code:string;expires:number};
function hex(n:number) {
  return Array.from(crypto.getRandomValues(new Uint8Array(n)),v=>v.toString(16).padStart(2,"0")).join("");
}
async function post(data:object,expected:string){
  const r=await fetch("/api/naru-survey/v1",{method:"POST",redirect:"error",mode:"same-origin",credentials:"same-origin",
    cache:"no-store",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(10000),keepalive:true,
    headers:{"Content-Type":"application/json","X-Naru-Survey":"1"},body:JSON.stringify(data)});
  if(!r.ok || (await r.json()).status!==expected)throw Error("not confirmed");
}
function read(key:string):Entry|null {
  const row=JSON.parse(localStorage.getItem(key)??"null");
  if(!row || row.key!==key || !/^[0-9a-f]{64}$/.test(row.token) ||
    !/^\d{6}$/.test(row.code) || !Number.isFinite(row.expires))return null;
  return row;
}
async function remove(row:Entry){
  if(read(row.key)?.token!==row.token)throw Error();
  await post({action:"progress-withdraw",token:row.token},"removed");
  if(read(row.key)?.token===row.token)localStorage.removeItem(row.key);
  window.dispatchEvent(new Event("naru-revoke"));
}

// Opt in separately for a single visit. Only the deletion receipt survives navigation.
export function useParticipation(code:string,digest:string,eligible:boolean,stage:Stage,answers:Record<string,number>){
  const [entry,setEntry]=useState<Entry>();
  const [message,say]=useState("");
  const [deletion,setDeletion]=useState<"idle"|"pending"|"retry">("idle");
  const order=useRef({seq:0,high:0,last:"",paused:false});
  useEffect(()=>{
    if(!entry)return;
    function check(){
      if(!entry)return;
      try{ if(read(entry.key)?.token===entry.token)return; }catch{}
      order.current.paused=true;
      setEntry(undefined);
      say("이용 기록 전송을 멈췄어요.");
    }
    window.addEventListener("storage",check);
    window.addEventListener("naru-revoke",check);
    return ()=>{window.removeEventListener("storage",check);window.removeEventListener("naru-revoke",check);};
  },[entry]);
  useEffect(()=>{
    const current=order.current;
    if(!entry || !eligible || current.paused)return;
    try{if(read(entry.key)?.token!==entry.token)return;}catch{return;}
    const high=Math.max(current.high,steps.indexOf(stage));
    // Restored answers do not count as new participation at the introduction.
    const states=high===0 ? {} : Object.fromEntries(Object.entries(answers).map(([id,i])=>[id,i===5?"unknown":i===6?"skip":"answer"]));
    const signature=JSON.stringify([high,states]);
    if(current.last===signature)return;
    current.high=high;
    current.last=signature;
    const seq=++current.seq;
    post({action:"progress-v1",token:entry.token,code,digest,stage:steps[high],states,seq},"accepted")
      .then(()=>{if(!current.paused && current.seq===seq)say("이번 분석의 이용 기록을 공유하고 있어요.");})
      .catch(()=>{if(!current.paused && current.seq===seq){
        current.last="";
        say("전송을 확인하지 못했어요. 분석은 계속할 수 있어요.");
      }});
  },[entry,eligible,stage,answers,code,digest]);
  function start(){
    try {
      const row={key:prefix+hex(12),token:hex(32),code,expires:Date.now()+30*86400000};
      localStorage.setItem(row.key,JSON.stringify(row));
      if(read(row.key)?.token!==row.token)throw Error();
      order.current={seq:0,high:0,last:"",paused:false};
      setDeletion("idle");
      setEntry(row);
      say("전송을 요청했어요.");
    }catch{say("이 기기에 삭제 기록을 남길 수 없어 보내지 않았어요.");}
  }
  async function stop(){
    if(!entry || deletion==="pending")return;
    order.current.paused=true;
    setDeletion("pending");
    say("전송을 멈췄어요. 삭제를 확인하고 있어요.");
    try{await remove(entry);setEntry(undefined);say("이용 기록을 삭제했어요.");}
    catch{setDeletion("retry");say("전송은 멈췄어요. 삭제를 다시 시도해 주세요.");}
  }
  if(!enabled || !eligible)return null;
  // Never turn an old analysis or a report visit into a newly completed run.
  if(!entry && (stage!=="intro" || Object.keys(answers).length>0)){
    return message?<p role="status">{message}</p>:null;
  }
  return <details className="my-4 rounded-xl bg-wash px-4 text-base">
    <summary className="cursor-pointer py-3 font-semibold">{!entry?"나루 개선에 참여하기 (선택)":deletion==="idle"?"이용 기록 공유 중 · 관리":"이용 기록 공유 중단 · 삭제 확인"}</summary>
    <div className="pb-3 leading-relaxed">
      <p>어디서 막히는지 살펴볼 수 있게 이번 분석의 회사와 질문 버전, 도달한 단계와 시각, 문항별 응답 여부·모름·건너뛰기를 보내요. 전망 방향과 금액, 메모는 보내지 않아요.</p>
      <p className="mt-2">삭제용 임시 키도 함께 보내고 이 브라우저에 남겨요. 이용 기록은 첫 접수 후 최대 30일 보관해요. 새로고침하거나 회사를 떠나면 전송이 끝나요. 이 브라우저의 <a className="underline" href="/withdraw">전송 기록</a>에서 삭제할 수 있어요. 설문과 별개이고 참여하지 않아도 분석할 수 있어요.</p>
      <button className="mt-2 min-h-11 font-bold text-blue" disabled={!!entry && deletion==="pending"} onClick={entry?stop:start}>
        {!entry?"동의하고 이용 기록 공유":deletion==="idle"?"공유 중단하고 삭제":deletion==="retry"?"다시 삭제":"삭제 확인 중…"}
      </button>
      <p role="status">{message}</p>
    </div>
  </details>;
}
