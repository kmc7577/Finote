"use client";
import {useState} from "react";

type Option = {id:string;text:string};

export default function Feedback({code,name,options,studyDigest}:{code:string;name:string;options:Option[];studyDigest?:string}){
 const key="naru-feedback-v1-"+code+(studyDigest?":"+studyDigest:"");
 const textFor=(o:Option)=>name+" ("+code+") · "+(o.id==="none"?o.text:"가장 어려웠던 질문 — "+o.text);
 const [id,setId]=useState(()=>{
   try {
     const saved=JSON.parse(localStorage.getItem(key)??"null");
     return options.find(o=>o.id===saved?.id && textFor(o)===saved.text)?.id??"";
   } catch {return "";}
 });
 const [status,setStatus]=useState(id?"이 브라우저에 저장한 응답이에요.":"");
 const [manual,setManual]=useState(false);
 const current=options.find(o=>o.id===id);
 function choose(next:string){
   setId(next);setManual(false);
   const option=options.find(o=>o.id===next);
   try{
     if(option) localStorage.setItem(key,JSON.stringify({id:next,text:textFor(option)}));
     else localStorage.removeItem(key);
     setStatus(option?"이 브라우저에 저장했어요.":"저장한 응답을 지웠어요.");
   }catch{setStatus(option?"저장하지 못했어요. 의견을 복사할 수 있어요.":"저장한 응답을 지우지 못했어요.");}
 }
 return <section className="my-6 border-y border-line py-5">
   <label htmlFor="hard-question" className="block text-lg font-bold">이번 분석에서 가장 답하기 어려웠던 질문은 무엇인가요?</label>
   <p id="survey-help" className="mt-1 text-base text-muted">선택 사항 · 이 브라우저에만 자동 저장되고 나루에 전송되지 않아요.</p>
   <select id="hard-question" aria-describedby="survey-help" className="mt-3 min-h-12 w-full min-w-0 max-w-full rounded-xl border border-muted bg-paper px-3" value={id} onChange={e=>choose(e.target.value)}>
    <option value="">질문 선택하기</option>
    {options.map((o,i)=><option key={o.id} value={o.id}>{o.id==="none"?o.text:(i+1)+". "+o.text}</option>)}
   </select>
   {current && <p className="mt-2 text-ink-soft">{current.text}</p>}
   <div className="flex flex-wrap items-center gap-x-4 text-base">
    <span role="status" className="text-muted">{status}</span>
    {current && <><button type="button" className="min-h-11 font-bold text-blue" onClick={async()=>{
     try{await navigator.clipboard.writeText(textFor(current));setStatus("의견을 복사했어요.");}
     catch{setManual(true);setStatus("아래 내용을 직접 복사해 주세요.");}
    }}>의견 복사</button>
    <button type="button" className="min-h-11 font-semibold text-muted" onClick={()=>choose("")}>응답 지우기</button></>}
   </div>
   {manual&&current&&<textarea aria-label="복사할 의견" className="w-full" readOnly value={textFor(current)} onFocus={e=>e.target.select()}/>}
 </section>;
}
