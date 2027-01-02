"use client";
import FeedbackHelp from "./FeedbackHelp";
import {useCallback,useEffect,useState} from "react";
import {productFor} from "@/lib/product-catalog";
import understanding from "@/lib/understanding.json";
import type {Option} from "@/lib/feedback";

// A build flag alone never enables collection. The server must accept this exact notice.
export const guestMode=process.env.NEXT_PUBLIC_NARU_GUEST==="1";
const prefix="naru-guest-v1:";
const direct=process.env.NEXT_PUBLIC_NARU_BETA==="1" && process.env.NEXT_PUBLIC_NARU_PRIVATE!=="1";
const revision=direct?"survey-5":process.env.NEXT_PUBLIC_NARU_BETA==="1"?"difficulty-2":"difficulty-1";
const secondPrefix="naru-understanding-v1:";
const event="naru-guest-update";
const path="/api/guest/v1";
type Receipt={notice?:string;token:string; id:string; expires:number; status:"pending"|"saved"|"removing"};
let verifiedNow=0;
let offset=0;
async function request(options:RequestInit,ms:number){
  const ctrl=new AbortController();
  const timer=setTimeout(()=>ctrl.abort(),ms);
  try{
    const res=await fetch(path,{credentials:process.env.NEXT_PUBLIC_NARU_PRIVATE==="1"?"same-origin":"omit",redirect:"error",cache:"no-store",mode:"same-origin",
      // WebKit sends Origin: null on POST with no-referrer. Keep the
      // same-origin check and expose only the origin, never the analysis URL.
      referrerPolicy:"strict-origin",...options,signal:ctrl.signal});
    if(res.status===410)return {status:"expired"};
    if(!res.ok)throw Error();
    return await res.json();
  }finally{clearTimeout(timer);}
}
function useAvailability(){
  const [open,enable]=useState(false);
  useEffect(()=>{
    if(process.env.NEXT_PUBLIC_NARU_ANALYSIS_ONLY==="1")return;
    let live=true,seq=0;
    async function update(){
      if(document.hidden)return;
      const id=++seq;
      try{
        const s=await request({},6000);
        if(!live||seq!==id)return;
        if(Number.isSafeInteger(s.now)){
          verifiedNow=s.now;
          offset=s.now-Date.now();
          window.dispatchEvent(new Event(event));
        }
        enable(s.open===true&&s.notice===revision&&!!navigator.locks);
      }catch{if(live&&seq===id)enable(false);}
    }
    void update();
    const interval=setInterval(update,120000);
    window.addEventListener("pageshow",update);
    window.addEventListener("online",update);
    document.addEventListener("visibilitychange",update);
    return ()=>{
      live=false;
      clearInterval(interval);
      window.removeEventListener("pageshow",update);
      window.removeEventListener("online",update);
      document.removeEventListener("visibilitychange",update);
    };
  },[]);
  return open;
}
function read(key:string):Receipt|null{
  const raw=localStorage.getItem(key);
  if(raw===null)return null;
  const r=JSON.parse(raw);
  if(!/^[a-f0-9]{64}$/.test(r?.token)||!Number.isSafeInteger(r.expires)||
    !["pending","saved","removing"].includes(r.status)||typeof r.id!=="string")throw Error();
  // Keep withdrawal capability when the device clock changes.
  if(r.expires<=verifiedNow)return null;
  return r;
}
function write(key:string,r:Receipt|null){
  const raw=r?JSON.stringify(r):null;
  if(raw)localStorage.setItem(key,raw);else localStorage.removeItem(key);
  if(localStorage.getItem(key)!==raw)throw Error();
  window.dispatchEvent(new Event(event));
}
function useSync(refresh:()=>void){
  useEffect(()=>{
    const update=()=>refresh();
    const timer=setTimeout(update,0);
    const interval=setInterval(update,60000);
    for(const t of ["storage",event,"pageshow"])window.addEventListener(t,update);
    return ()=>{
      clearTimeout(timer);clearInterval(interval);
      for(const t of ["storage",event,"pageshow"])window.removeEventListener(t,update);
    };
  },[refresh]);
}
async function post(payload:object){
  return request({method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)},10000);
}
function createToken(){
  return (Date.now()+offset).toString(16).padStart(12,"0")+
    Array.from(crypto.getRandomValues(new Uint8Array(26)),n=>n.toString(16).padStart(2,"0")).join("");
}
const action="min-h-11 py-2 font-semibold text-blue underline underline-offset-4";
function Withdrawal({storageKey,receipt,onRemoved}:{storageKey:string;receipt:Receipt;onRemoved?:()=>void}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function remove(){
    if(receipt.notice==="difficulty-4"||receipt.notice==="survey-5")return;
    setBusy(true);
    try{
      const run=async()=>{
        const latest=read(storageKey);
        if(!latest||latest.token!==receipt.token)throw Error();
        try{write(storageKey,{...latest,status:"removing"});}catch{/* Lack of space cannot block a deletion. */}
        const res=await post({action:"withdraw",token:latest.token});
        if(res.status!=="removed")throw Error();
        if(read(storageKey)?.token===latest.token)write(storageKey,null);
        onRemoved?.();
      };
      if(navigator.locks)await navigator.locks.request(storageKey,run);else await run();
    }catch{setError("삭제를 확인할 수 없어요. 연결을 확인하고 다시 철회해 주세요.");}
    finally{setBusy(false);}
  }
  if(receipt.notice==="difficulty-4"||receipt.notice==="survey-5")return null;
  return <><button type="button" className={action} onClick={remove} disabled={busy}>
    {busy?"확인 중…":receipt.status==="removing"?"철회 다시 시도":"철회하고 삭제하기"}</button>
    {error&&<p role="alert">{error}</p>}</>;
}
type Props={hasPeerResult?:boolean;code:string;digest:string;options:Option[];hasValue?:boolean};
export function GuestFeedback({hasPeerResult,code,digest,options,hasValue=true}:Props){
  const open=useAvailability();
  return <>
    <SurveyItem code={code} digest={digest} options={options} hasPeerResult={hasPeerResult} open={open}/>
    {direct&&hasValue&&<SurveyItem code={code} digest={digest} options={understanding.options} open={open} second/>}
  </>;
}
function SurveyItem({hasPeerResult,code,digest,options,open,second=false}:Props & {open:boolean;second?:boolean}){
  const key=(second?secondPrefix:prefix)+code+":"+digest;
  const titleId=second?"understanding-title":"difficulty-title";
  const hintId=second?"understanding-hint":"survey-hint";
  const [choice,pick]=useState("");
  const [adult,confirm]=useState(false);
  const [receipt,setReceipt]=useState<Receipt|null|undefined>();
  const [busy,setBusy]=useState(false);
  const [msg,say]=useState("");
  const refresh=useCallback(()=>{
    try{
      const next=read(key);
      setReceipt(next);
      if(!next && localStorage.getItem(key)!==null && navigator.locks){
        void navigator.locks.request(key,()=>{if(!read(key))localStorage.removeItem(key);}).catch(()=>{});
      }
    }catch{setReceipt(undefined);}
  },[key]);
  useSync(refresh);

  const existing=options.find(o=>o.id===receipt?.id);
  async function send(selected:string){
    if(!open||busy||(!receipt&&((!direct&&!adult)||!options.some(o=>o.id===selected))))return;
    setBusy(true);say("");
    try{
      await navigator.locks.request(key,async()=>{
        const prev=read(key);
        if(prev?.token!==receipt?.token||prev&&prev.status!=="pending")throw Error();
        const r:Receipt=prev??{notice:revision,id:selected,token:createToken(),status:"pending",expires:Date.now()+offset+31*86400000};
        if(!options.some(o=>o.id===r.id))throw Error();
        write(key,r);
        confirm(false);pick("");
        const result=await post({action:"save",code,digest,id:r.id,token:r.token,notice:r.notice??(direct?"difficulty-3":revision),...(direct?{}:{age14:true,consent:true})});
        if(result.status==="expired"&&read(key)?.token===r.token){
          write(key,null);say("이전 응답이 접수되지 않았어요. 다시 선택해 주세요.");return;
        }
        if(result.status!=="accepted"||!Number.isSafeInteger(result.expires)||read(key)?.token!==r.token)throw Error();
        write(key,{...r,status:"saved",expires:result.expires});
      });
    }catch{refresh();say("접수를 확인하지 못했어요. 같은 답으로 다시 보내 주세요.");}
    finally{setBusy(false);}
  }
  if(receipt===undefined||(!receipt&&!open))return null;
  return <section aria-labelledby={titleId} className="my-4 max-w-3xl border-t border-line pt-4" data-guest={second?"understanding":"difficulty"}>
    <h2 id={titleId} className="text-pretty text-lg font-semibold leading-snug text-ink">
      <span className="mr-2 inline-block text-note font-medium text-blue-deep">선택 설문</span>
      {second?understanding.question:"어떤 질문이 가장 어려웠나요?"}
    </h2>
    {receipt?<div aria-live="polite">
      <p className="mt-2">{receipt.status==="saved"?"설문이 접수됐어요.":receipt.status==="pending"?(busy?"보내고 있어요.":"접수를 확인하지 못했어요."):"철회를 확인하고 있어요."} {existing?.text}</p>
      <p className="mt-1 text-muted">응답은 30일 뒤 삭제해요.</p>
      {receipt.status==="pending"&&existing&&open&&<button className={action+" mr-5"} type="button" disabled={busy} onClick={()=>send(choice)}>다시 보내기</button>}
      {existing&&receipt.status==="saved"&&<FeedbackHelp hasPeerResult={hasPeerResult} id={existing.id}/>}
      {!busy&&<Withdrawal receipt={receipt} storageKey={key} onRemoved={()=>say("설문을 철회했어요.")}/>}
    </div>:direct?<div>
      <p id={hintId} className="mt-1.5 text-pretty text-note text-ink-soft">
        {!second&&"답하지 않아도 분석을 저장할 수 있어요. "}선택하면 바로 전송되고 바꾸거나 취소할 수 없어요. 응답은 30일 뒤 삭제해요.
      </p>
      <details className="group mt-3 rounded-xl border border-muted bg-paper">
        <summary aria-describedby={hintId} className="flex min-h-13 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-4 py-3 font-semibold text-blue-deep focus-visible:outline-2 focus-visible:outline-blue [&::-webkit-details-marker]:hidden">
          {second?"답변 선택하기":"질문 선택하기"}
          <svg className="size-5 shrink-0 group-open:rotate-180" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="m4 7 6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
        </summary>
        {options.map((o,i)=><button type="button" key={o.id} disabled={busy} onClick={()=>send(o.id)}
          className="flex min-h-12 w-full items-baseline gap-3 border-t border-line px-4 py-3 text-left leading-relaxed hover:bg-wash focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue last:rounded-b-xl">
          {!second&&o.id!=="none"&&<span aria-hidden="true" className="shrink-0 font-bold tabular-nums text-blue">{i+1}</span>}
          <span className="text-pretty [overflow-wrap:anywhere]">{o.text}</span>
        </button>)}
      </details>
    </div>:<>
      <p className="mt-1 text-ink-soft">선택 사항이에요. 건너뛰어도 리포트를 볼 수 있어요.</p>
      <select aria-labelledby={titleId} className="mt-3 min-h-12 w-full min-w-0 max-w-full rounded-xl border border-muted bg-paper px-3" value={choice}
        onChange={e=>{pick(e.target.value);confirm(false);say("");}} disabled={busy}>
        <option value="">질문 하나 고르기</option>
        {options.map((o,i)=><option key={o.id} value={o.id}>{o.id==="none"?o.text:(i+1)+". "+o.text}</option>)}
      </select>
      {choice&&<div className="mt-3 space-y-2">
        <p className="font-semibold">{options.find(o=>o.id===choice)?.text}</p>
        <p className="text-ink-soft">질문 개선을 위해 선택한 항목과 회사 코드, 질문 버전을 30일간 보관해요. 분석 답변과 메모는 보내지 않아요.</p>
        {process.env.NEXT_PUBLIC_NARU_TRANSFER_NOTICE&&<p className="text-ink-soft">동의하면 응답을 Cloudflare의 북미 동부 서버로 보내요. 거절해도 분석과 리포트를 이용할 수 있어요.</p>}
        <a className={action+" inline-flex items-center"} href="/privacy/#survey" target="_blank" rel="noopener noreferrer" aria-label="수집 항목과 철회 방법 (새 탭)">수집 항목과 철회 방법</a>
        <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5" checked={adult} disabled={busy}
          onChange={e=>confirm(e.target.checked)}/>만 14세 이상이에요</label>
        <button type="button" className="min-h-12 rounded-xl bg-blue px-5 font-bold text-white disabled:bg-line disabled:text-ink-soft" disabled={busy||!adult} onClick={()=>send(choice)}>동의하고 설문 보내기</button>
      </div>}
    </>}
    {msg&&receipt?.status!=="saved"&&<p role="status">{msg}</p>}
  </section>;
}
export function GuestReceipts(){
  useAvailability();
  const [rows,setRows]=useState<Array<[string,Receipt]>>([]);
  const [error,setError]=useState(false);
  const refresh=useCallback(()=>{
    try{
      const entries:Array<[string,Receipt]>=[];
      let missed=false;
      for(const key of Object.keys(localStorage)){
        const root=key.startsWith(secondPrefix)?secondPrefix:prefix;
        if(!key.startsWith(root)||!/^\d{6}:[0-9a-f]{16}$/.test(key.slice(root.length)))continue;
        try{const r=read(key);if(r)entries.push([key,r]);else if(navigator.locks){
          void navigator.locks.request(key,()=>{if(!read(key))localStorage.removeItem(key);}).catch(()=>{});
        }}catch{missed=true;}
      }
      setRows(entries);setError(missed);
    }catch{setError(true);}
  },[]);
  useSync(refresh);
  return <section className="my-6 border-t border-line pt-5">
    <h2 className="text-lg font-bold">보낸 설문</h2>
    {error?<p>일부 전송 기록을 읽지 못했어요. 브라우저 저장 설정을 확인해 주세요.</p>:!rows.length&&<p role="status">이 브라우저에 남은 전송 기록이 없어요.</p>}
    {rows.map(([k,r])=>{
      const code=k.split(":")[1];
      return <div key={k} className="mt-3"><b>{productFor(code)?.name??code}</b> · {k.startsWith(secondPrefix)?"결과 이해도":"질문 난이도"} · {r.status==="saved"?"접수 완료":r.status==="pending"?"접수 확인 필요":"철회 확인 필요"}
        <p className="text-muted">기록 만료 예정일 {new Date(r.expires).toLocaleDateString("ko-KR")}</p>
        <Withdrawal storageKey={k} receipt={r}/></div>;
    })}
  </section>;
}
