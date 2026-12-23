"use client";
import {useState} from "react";
export default function Feedback({name,code,id,question}:{name:string;code:string;id:string;question:string}){
 const [status,msg]=useState("");
 const [manual,show]=useState(false);
 const text=name+" ("+code+") · "+(id==="none"?"어려운 질문이 없었어요":"가장 어려웠던 질문 — "+question);
 function save(){
  try{localStorage.setItem("naru-feedback-v1-"+code,JSON.stringify({id,text}));msg("이 회사에 대한 최근 의견을 이 브라우저에 저장했어요.")}
  catch{msg("이 브라우저에서 저장할 수 없어요. 복사를 이용해 주세요.")}
 }
 async function copy(){
  try{await navigator.clipboard.writeText(text);msg("의견을 복사했어요. 공유할 곳에 붙여 넣어 주세요.")}
  catch{show(true);msg("아래 문장을 선택해서 복사해 주세요.")}
 }
 return <div className="mt-4 rounded-2xl bg-wash p-5">
   <p>{text}</p>
   <div className="mt-3 flex flex-wrap gap-4 text-blue font-semibold">
    <button type="button" className="min-h-11" onClick={save}>이 기기에 저장</button>
    <button type="button" className="min-h-11" onClick={copy}>의견 복사</button>
   </div>
   <p role="status" className="text-ink-soft">{status}</p>
   {manual&&<textarea aria-label="복사할 의견" className="w-full" readOnly value={text} onFocus={e=>e.target.select()}/>}
 </div>;
}
