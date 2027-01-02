"use client";
import FeedbackHelp from "./FeedbackHelp";
import understanding from "@/lib/understanding.json";
import { useEffect, useState } from "react";
import {
  changeFeedback, feedbackKey, feedbackOption, matchingOption, readFeedback, type Option,
  readUnderstanding, saveUnderstanding, understandingKey,
} from "@/lib/feedback";

import {GuestFeedback, guestMode} from "./GuestFeedback";
import SurveySend from "./SurveySend";
import {surveyEnabled} from "@/lib/survey";
import {surveyVersion} from "@/lib/survey-version";
import {productFor} from "@/lib/product-catalog";

function load(key:string) {
  try { return readFeedback(localStorage,key); }
  catch { return undefined; }
}

type Props={hasPeerResult?:boolean;hasValue?:boolean;code:string;name:string;options:Option[];studyDigest?:string};
export default function Feedback(props:Props){
  const row=productFor(props.code);
  if(guestMode && props.studyDigest && surveyVersion(props.code,row?.digest)===props.studyDigest)
    return <GuestFeedback hasPeerResult={props.hasPeerResult} hasValue={props.hasValue} key={props.code+props.studyDigest} code={props.code} digest={props.studyDigest} options={props.options}/>;
  return <section aria-label="선택 설문" className="my-6 max-w-3xl border-y border-line py-5">
    <h2 className="text-lg font-bold">선택 설문</h2>
    <p id="survey-help" className="mt-1 text-note leading-relaxed text-ink-soft">
      답하지 않아도 분석을 저장할 수 있어요. {surveyEnabled
        ? "선택한 답은 이 브라우저에 저장돼요. 동의하고 보내야 나루에 전달돼요."
        : "고른 답은 이 브라우저에만 저장되고 바꾸거나 취소할 수 없어요."}
    </p>
    <DeviceFeedback {...props}/>
    {!guestMode&&!surveyEnabled&&props.hasValue&&<LocalUnderstanding storageKey={understandingKey(props.code,props.studyDigest)}/>}
  </section>;
}
function DeviceFeedback({hasPeerResult,code,name,options,studyDigest}:Props){
  const key=feedbackKey(code,studyDigest);
  const [saved,setSaved]=useState(()=>load(key));
  const [unsaved,setUnsaved]=useState<Option>();
  const [status,setStatus]=useState("");
  const [manual,setManual]=useState(false);
  const eligible=surveyEnabled && !!studyDigest && surveyVersion(code,productFor(code)?.digest)===studyDigest;
  const current=unsaved || matchingOption(saved,code,name,options,studyDigest);
  const message=saved===undefined?"저장한 응답을 읽지 못했어요. 브라우저 저장 권한을 확인해 주세요.":
    !saved?"":saved.locked?"선택이 확정됐어요.":current?"이 브라우저에 저장한 응답이에요.":"이전에 고른 질문은 이번 목록에 없어요. 이 브라우저의 선택을 지우거나 새로 골라 주세요.";

  useEffect(()=>{
    function sync(e:StorageEvent) {
      if (!e.key || e.key===key) {
        setSaved(load(key));
        setStatus("");
      }
    }
    window.addEventListener("storage",sync);
    return ()=>window.removeEventListener("storage",sync);
  },[key]);

  function choose(option?:Option) {
    if(saved?.locked)return;
    setManual(false);
    if (unsaved && !option) {
      setUnsaved(undefined);
      setStatus("");
      return;
    }
    try {
      const next=option?feedbackOption(code,name,option):null;
      setSaved(changeFeedback(localStorage,key,saved??null,next,!surveyEnabled));
      setUnsaved(undefined);
      setStatus(option?"이 브라우저에 저장했어요.":"이 브라우저의 응답을 지웠어요.");
    } catch {
      setSaved(load(key));
      setUnsaved(load(key)?.locked ? undefined : option);
      setStatus(option?"":"응답 삭제를 확인하지 못했어요. 내 분석에서 다시 확인해 주세요.");
    }
  }

  async function copy(option:Option) {
    try {
      await navigator.clipboard.writeText(feedbackOption(code,name,option).text);
      setStatus("의견을 복사했어요.");
    } catch {
      setManual(true);
      setStatus("아래 내용을 직접 복사해 주세요.");
    }
  }

  return <div className="mt-4">
    <label htmlFor="hard-question" className="block font-semibold">어떤 질문이 가장 어려웠나요?</label>
    <select disabled={saved?.locked} id="hard-question" aria-describedby="survey-help" className="mt-3 min-h-12 w-full min-w-0 max-w-full rounded-xl border border-muted bg-paper px-3"
      value={current?.id??""} onChange={e=>choose(options.find(o=>o.id===e.target.value))}>
      <option value="">{saved?.locked?"응답 완료":unsaved?"변경 취소":current?(surveyEnabled?"이 브라우저에서 지우기":"선택 안 함"):"질문 선택하기"}</option>
      {options.map((o,i)=><option key={o.id} value={o.id}>{o.id==="none"?o.text:(i+1)+". "+o.text}</option>)}
    </select>
    {current && <p className="mt-2 text-ink-soft"><b>내 선택</b> · {current.text}</p>}
    {current && saved?.locked && <FeedbackHelp hasPeerResult={hasPeerResult} id={current.id}/>}
    {unsaved && <p role="alert">저장을 확인하지 못했어요. 브라우저 저장 권한과 남은 공간을 확인하거나 의견을 복사해 주세요.</p>}
    <div className="flex flex-wrap items-center gap-x-4 text-base">
      <span role="status" className="text-muted">{status || (!unsaved && message)}</span>
      {current && <>
        {unsaved && <button type="button" className="min-h-11 font-bold text-blue" onClick={()=>choose(current)}>다시 저장</button>}
        {(unsaved||!surveyEnabled)&&<button type="button" className="min-h-11 font-bold text-blue" onClick={()=>copy(current)}>의견 복사</button>}
      </>}
      {!saved?.locked && (unsaved || saved) && <button type="button" className="min-h-11 font-semibold text-muted" onClick={()=>choose()}>
        {unsaved?"변경 취소":surveyEnabled?"이 브라우저에서 지우기":"응답 지우기"}
      </button>}
    </div>
    {surveyEnabled && <SurveySend storageKey={key} row={saved??undefined} options={options}
      canSend={eligible && !unsaved && (saved===null || !!current)}/>}
    {manual&&current&&<textarea aria-label="복사할 의견" className="w-full" readOnly value={feedbackOption(code,name,current).text} onFocus={e=>e.target.select()}/>}
  </div>;
}

// Personal preview. Never promote this browser-only choice into a server submission.
function LocalUnderstanding({storageKey}:{storageKey:string}){
  const [saved,setSaved]=useState("");
  const [error,setError]=useState(false);
  useEffect(()=>{
    function read(){
      try {setSaved(readUnderstanding(localStorage,storageKey)?.id??"");setError(false);}
      catch {setError(true);}
    }
    const timer=setTimeout(read,0);
    window.addEventListener("storage",read);
    return ()=>{clearTimeout(timer);window.removeEventListener("storage",read);};
  },[storageKey]);
  async function choose(id:string){
    const persist=()=>{
      setSaved(saveUnderstanding(localStorage,storageKey,id).id);
      setError(false);
    };
    try{
      if(navigator.locks)await navigator.locks.request(storageKey,persist);
      else persist();
    }catch{setError(true);}
  }
  return <div className="mt-4">
    <label htmlFor="understanding" className="block font-semibold">{understanding.question}</label>
    {saved?<p role="status" className="mt-2 font-semibold text-blue-deep">{understanding.options.find(o=>o.id===saved)?.text??"응답 완료"}</p>:
      <select id="understanding" aria-describedby="survey-help" value="" onChange={e=>{if(e.target.value)void choose(e.target.value);}}
        className="mt-3 min-h-12 w-full min-w-0 max-w-full rounded-xl border border-muted bg-paper px-3">
        <option value="" disabled>답변 선택하기</option>
        {understanding.options.map(o=><option key={o.id} value={o.id}>{o.text}</option>)}
      </select>}
    {saved&&<FeedbackHelp id={saved}/>}
    {error&&<p role="alert">저장한 응답을 확인하지 못했어요. 브라우저 저장 설정을 확인해 주세요.</p>}
  </div>;
}
