"use client";
import { useState, useEffect } from "react";
import {
  commentError, discardExpiredComment, readReceipt, receiptKey, submit, surveyEnabled, surveyItems, withdraw,
  type Answer, type Extra, type Receipt,
} from "@/lib/survey";
import type { FeedbackRecord, Option } from "@/lib/feedback";

function receipt(k:string) {
  try {
    const r=readReceipt(k);
    return r && {...r,expired:r.expires<=Date.now()};
  }
  catch { return undefined; }
}

const questions={
  business:"이 회사가 어떻게 돈을 버는지 이해했나요?",
  value:"내 판단이 예상 한 주 가치에 어떤 영향을 줬는지 이해했나요?",
  again:"다른 회사도 분석해 보고 싶나요?",
};
const labels={yes:"네",unsure:"잘 모르겠어요",no:"아니요"};

function Consent({choice,extra}:{choice?:string;extra?:Extra}) {
  const count=surveyItems.filter(k=>extra?.[k]).length;
  const items=[choice && (choice==="none"?"어려운 질문 없음":"선택한 질문"),count>0 && `추가 답변 ${count}개`,extra?.comment && "자유 의견"];
  return <div className="text-ink-soft">
    <p className="font-semibold text-ink">나루에 보낼 내용 · {items.filter(Boolean).join(" · ")}</p>
    <p>분석 화면을 개선하려고 회사 코드, 질문 버전, 삭제용 임시 키도 보내요. 전망과 메모는 보내지 않아요.</p>
    <p>나루는 접수 후 최대 30일 보관해요. 이 브라우저에서 ‘나루에서 삭제’로 지울 수 있어요.</p>
  </div>;
}

function SurveyDraft({choice,working,send}:{choice?:string;working:boolean;send:(extra:Extra)=>void}) {
  const [picked,pick]=useState<Extra>({});
  const [comment,edit]=useState("");
  const [include,toggle]=useState(false);
  const extra=include && comment.trim() ? {...picked,comment} : picked;
  const error=include && commentError(comment);
  const count=surveyItems.filter(k=>picked[k]).length;
  return <>
    <details className="mb-3">
      <summary className="min-h-11 cursor-pointer py-2 font-semibold text-blue">
        분석 경험 더 알려주기 (선택){count>0 && ` · ${count}개 선택`}{extra.comment && " · 의견 포함"}
      </summary>
      <fieldset disabled={working} className="min-w-0 space-y-3">
        <p className="text-muted">원하는 항목만 답해 주세요. 보내기 전에 나가면 추가 답변은 사라져요.</p>
        {surveyItems.map(key=><label key={key} className="block font-semibold">
          {questions[key]}
          <select className="mt-1 block min-h-11 w-full min-w-0 max-w-full rounded-xl border border-muted bg-paper px-3 font-normal"
            value={picked[key]??""} onChange={e=>pick({...picked,[key]:(e.target.value || undefined) as Answer|undefined})}>
            <option value="">선택 안 함</option>
            {Object.entries(labels).map(([value,text])=><option key={value} value={value}>{text}</option>)}
          </select>
        </label>)}
        <label className="flex min-h-11 items-center gap-2 font-semibold">
          <input type="checkbox" checked={include} onChange={e=>toggle(e.target.checked)} className="size-5 shrink-0 accent-blue"/>
          자유 의견도 함께 보내기
        </label>
        {include && <div>
          <label htmlFor="survey-comment">자유 의견 (선택) · {Array.from(comment).length}/160자</label>
          <p id="comment-help" className="text-muted">이름, 연락처 등 개인정보는 적지 마세요. 전송할 때 이 브라우저에 의견을 저장하고 접수를 확인하면 지워요. 확인하지 못하면 첫 요청 후 30일이 지나 이 설문을 다시 열 때 지워요.</p>
          <textarea id="survey-comment" rows={3} autoComplete="off" aria-describedby="comment-help comment-error" aria-invalid={!!error}
            className="mt-1 block w-full min-w-0 rounded-xl border border-muted p-3" value={comment} onChange={e=>edit(e.target.value)}/>
        </div>}
      </fieldset>
    </details>
    <p id="comment-error" role="alert" className="font-semibold text-up">{error}</p>
    {(choice || count>0 || extra.comment) && <>
      <Consent choice={choice} extra={extra}/>
      <button type="button" disabled={working || !!error} className="mt-2 min-h-11 rounded-full bg-blue px-5 font-semibold text-white disabled:opacity-60"
        onClick={()=>send(extra)}>{working?"확인 중…":"동의하고 나루에 보내기"}</button>
    </>}
  </>;
}

function ExtraSummary({r}:{r:Receipt}) {
  const extra=r.extra;
  if (!extra) return null;
  return <div className="my-2 text-ink-soft">
    {!r.id && <p>어려웠던 질문은 선택하지 않았어요.</p>}
    {surveyItems.map(key=>{
      const answer=extra[key];
      return answer && <p key={key}>{questions[key]} <b>{labels[answer]}</b></p>;
    })}
    {extra.comment && <details>
      <summary className="min-h-11 cursor-pointer py-2 font-semibold text-blue">이 브라우저에 남은 자유 의견 보기</summary>
      <p className="whitespace-pre-wrap">{extra.comment}</p>
    </details>}
    {r.commentSent && <p>자유 의견도 보냈어요. 이 브라우저에서 의견 내용은 지웠어요.</p>}
  </div>;
}

export default function SurveySend({storageKey,row,options,canSend=false}:{
  storageKey:string;row?:FeedbackRecord;options?:Option[];canSend?:boolean;
}) {
  const [r,set]=useState(()=>receipt(storageKey));
  const [working,setWorking]=useState(false);
  const [message,say]=useState("");
  useEffect(()=>{
    function sync(e:StorageEvent){
      if (!e.key||e.key===receiptKey(storageKey)||e.key===storageKey) {
        set(receipt(storageKey));
        say("");
      }
    }
    window.addEventListener("storage",sync);
    return ()=>window.removeEventListener("storage",sync);
  },[storageKey]);
  useEffect(()=>{
    if (!surveyEnabled || !r) return;
    if (r.expired) {
      discardExpiredComment(storageKey).catch(()=>say("이 브라우저에서 자유 의견을 지우지 못했어요. 저장 권한을 확인해 주세요."));
      return;
    }
    // A 30-day timer overflows the browser's signed 32-bit timeout.
    const timer=setTimeout(()=>set(receipt(storageKey)),Math.min(2_000_000_000,r.expires-Date.now()));
    return ()=>clearTimeout(timer);
  },[storageKey,r]);
  if (!surveyEnabled) return null;
  if (r===undefined) return <p>보낸 기록을 읽을 수 없어 전송을 보류했어요.</p>;
  if (!canSend && !r && !message) return null;
  const same=r?.id===(row?.id??"");
  const previous=r?.id==="none"?"어려운 질문은 없었어요":options?.find(option=>option.id===r?.id)?.text;
  const retry=canSend && r?.state==="pending" && same && !r.expired && !r.invalidExtra;

  async function act(remove:boolean,extra?:Extra) {
    setWorking(true);
    say("");
    try {
      if (remove && r) {
        await withdraw(storageKey,r.token);
        say("나루에서 응답을 삭제했어요.");
      } else if (!remove) {
        await submit(storageKey,row,extra,r?.token);
      }
    } catch {
      say(remove?"삭제 확인에 실패했어요. 연결과 저장 권한을 확인해 주세요.":"접수를 확인하지 못했어요. 연결과 저장 권한을 확인해 주세요.");
    } finally {
      set(receipt(storageKey));
      setWorking(false);
    }
  }
  return <div className={`mt-2 text-base leading-relaxed${r?" rounded-xl bg-wash p-3":""}`}>
    <div role="status">
      {r && !message && <p className="font-semibold text-ink">{r.state==="withdrawing"?"삭제 여부를 확인해야 해요.":
        r.expired?"첫 전송 요청 후 30일이 지났어요. 접수 시점에 따라 나루에 응답이 남아 있을 수 있어요.":
        r.state==="pending"?"접수 확인 전이에요.":same?"나루에 보냈어요.":"이전에 보낸 응답이 있어요."}</p>}
      {message && <p>{message}</p>}
      {r && !same && r.id && r.state!=="withdrawing" && previous && <p>이전 선택 · {previous}</p>}
    </div>
    {!r && canSend && <SurveyDraft choice={row?.id} working={working} send={extra=>act(false,extra)}/>}
    {r?.invalidExtra ? <p>추가 답변을 읽지 못했어요. 삭제는 할 수 있어요.</p> : r && <ExtraSummary r={r}/>}
    {r && process.env.NEXT_PUBLIC_NARU_INVITE_BETA==="1" &&
      <p>참여가 끝나도 이 브라우저에서 <a className="text-blue underline" href="/withdraw">보낸 설문 삭제</a>를 할 수 있어요.</p>}
    {r && r.state!=="withdrawing" && <p className="my-2">
      {retry && "다시 보내도 한 건으로 접수돼요. "}
      {!same && "이 브라우저에서 바꾼 내용은 보내지 않았어요. "}
      응답을 바꿔 보내려면 먼저 ‘나루에서 삭제’를 눌러 주세요. {row && "이 브라우저의 선택은 남아요."}
    </p>}
    {r?.state==="withdrawing" && <p>삭제를 확인하려면 ‘나루에서 삭제’를 다시 눌러 주세요.</p>}
    {retry && <Consent choice={r.id} extra={r.extra}/>}
    <div className="flex flex-wrap gap-x-4">
      {retry && <button type="button" disabled={working} className="mt-2 min-h-11 rounded-full bg-blue px-5 font-semibold text-white" onClick={()=>act(false,r.extra)}>{working?"확인 중…":"다시 보내기"}</button>}
      {r && <button type="button" disabled={working} className="min-h-11 font-semibold text-muted" onClick={()=>act(true)}>나루에서 삭제</button>}
    </div>
  </div>;
}
