"use client";
import { useEffect, useState } from "react";
import {
  changeFeedback, feedbackKey, feedbackOption, matchingOption, readFeedback, type Option,
} from "@/lib/feedback";

import {GuestFeedback, guestMode} from "./GuestFeedback";
import SurveySend from "./SurveySend";
import {surveyEnabled} from "@/lib/survey";
import {productFor} from "@/lib/product-catalog";

function load(key:string) {
  try { return readFeedback(localStorage,key); }
  catch { return undefined; }
}

type Props={code:string;name:string;options:Option[];studyDigest?:string};
export default function Feedback(props:Props){
  const row=productFor(props.code);
  if(guestMode && props.studyDigest && row?.digest===props.studyDigest)
    return <GuestFeedback key={props.code+props.studyDigest} code={props.code} digest={props.studyDigest} options={props.options}/>;
  return <DeviceFeedback {...props}/>;
}
function DeviceFeedback({code,name,options,studyDigest}:Props){
  const key=feedbackKey(code,studyDigest);
  const [saved,setSaved]=useState(()=>load(key));
  const [unsaved,setUnsaved]=useState<Option>();
  const [status,setStatus]=useState("");
  const [manual,setManual]=useState(false);
  const current=unsaved || matchingOption(saved,code,name,options,studyDigest);
  const message=saved===undefined?"저장한 응답을 읽지 못했어요. 브라우저 저장 권한을 확인해 주세요.":
    !saved?"":current?"이 브라우저에 저장한 응답이에요.":"이전에 고른 질문은 이번 목록에 없어요. 새로 고르면 이전 응답을 바꿔요.";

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
    setManual(false);
    if (unsaved && !option) {
      setUnsaved(undefined);
      setStatus("");
      return;
    }
    try {
      const next=option?feedbackOption(code,name,option):null;
      setSaved(changeFeedback(localStorage,key,saved??null,next));
      setUnsaved(undefined);
      setStatus(option?"이 브라우저에 저장했어요.":"이 브라우저의 응답을 지웠어요.");
    } catch {
      setSaved(load(key));
      setUnsaved(option);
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

  return <section className="my-6 border-y border-line py-5">
    <label htmlFor="hard-question" className="block text-lg font-bold">이번 분석에서 가장 답하기 어려웠던 질문은 무엇인가요?</label>
    <p id="survey-help" className="mt-1 text-base text-muted">선택 사항이에요. {surveyEnabled?"고르기만 하면 이 브라우저에만 저장돼요.":"이 브라우저에 저장돼요. ‘내 분석’에서 다시 볼 수 있어요."}</p>
    <select id="hard-question" aria-describedby="survey-help" className="mt-3 min-h-12 w-full min-w-0 max-w-full rounded-xl border border-muted bg-paper px-3"
      value={current?.id??""} onChange={e=>choose(options.find(o=>o.id===e.target.value))}>
      <option value="">{unsaved?"변경 취소":current?(surveyEnabled?"이 브라우저에서 지우기":"선택 안 함"):"질문 선택하기"}</option>
      {options.map((o,i)=><option key={o.id} value={o.id}>{o.id==="none"?o.text:(i+1)+". "+o.text}</option>)}
    </select>
    {current && <p className="mt-2 text-ink-soft">{current.text}</p>}
    {unsaved && <p role="alert">저장을 확인하지 못했어요. 브라우저 저장 권한과 남은 공간을 확인하거나 의견을 복사해 주세요.</p>}
    <div className="flex flex-wrap items-center gap-x-4 text-base">
      <span role="status" className="text-muted">{status || (!unsaved && message)}</span>
      {current && <>
        {unsaved && <button type="button" className="min-h-11 font-bold text-blue" onClick={()=>choose(current)}>다시 저장</button>}
        {(unsaved||!surveyEnabled)&&<button type="button" className="min-h-11 font-bold text-blue" onClick={()=>copy(current)}>의견 복사</button>}
        {(unsaved||!surveyEnabled)&&<button type="button" className="min-h-11 font-semibold text-muted" onClick={()=>choose()}>{unsaved?"변경 취소":"응답 지우기"}</button>}
      </>}
    </div>
    <SurveySend storageKey={key} row={saved??undefined} canSend={!unsaved && (saved===null || !!current) && !!studyDigest && productFor(code)?.digest===studyDigest}/>
    {manual&&current&&<textarea aria-label="복사할 의견" className="w-full" readOnly value={feedbackOption(code,name,current).text} onFocus={e=>e.target.select()}/>}
  </section>;
}
