"use client";
import { useState, useEffect } from "react";
import { readReceipt, receiptKey, submit, surveyEnabled, withdraw } from "@/lib/survey";
import type { FeedbackRecord } from "@/lib/feedback";

function receipt(k:string) {
  try {
    const r=readReceipt(k);
    return r && {...r,expired:r.expires<=Date.now()};
  }
  catch { return undefined; }
}

export default function SurveySend({storageKey,row,canSend=false}:{storageKey:string;row?:FeedbackRecord;canSend?:boolean}) {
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
  if (!surveyEnabled) return null;
  if (r===undefined) return <p>보낸 기록을 읽을 수 없어 전송을 보류했어요.</p>;
  const allowed=canSend && row?.digest && (!r || (r.state==="pending" && r.id===row.id && !r.expired));
  if (!allowed && !r && !message) return null;

  async function act(remove:boolean) {
    setWorking(true);
    say("");
    try {
      if (remove && r) {
        await withdraw(storageKey,r.token);
        say("나루에서 응답을 삭제했어요.");
      } else if (!remove && row) {
        await submit(row);
      }
    } catch {
      say(remove?"삭제 확인에 실패했어요. 다시 삭제해 주세요.":"접수를 확인하지 못했어요. 연결과 저장 권한을 확인해 주세요.");
    } finally {
      set(receipt(storageKey));
      setWorking(false);
    }
  }
  return <div className="mt-2 text-base leading-relaxed">
    <div role="status">
      {r && <p className="font-semibold text-ink">{r.state==="accepted"?
        (r.expired?"보낸 응답의 보관 기간이 끝났어요.":r.id===row?.id?"나루에 보냈어요.":"이전에 보낸 응답이 있어요."):
        r.state==="withdrawing"?"삭제 여부를 확인해야 해요.":"접수 확인 전이에요."}</p>}
      {message && <p>{message}</p>}
    </div>
    {allowed && <p className="text-ink-soft">동의하면 질문 개선을 위해 회사 코드, 질문 버전, 고른 항목과 삭제용 임시 키를 나루에 보내요. 전망과 메모는 보내지 않아요. 최대 30일 보관하며 이 브라우저에서 ‘나루에서 삭제’를 눌러 지울 수 있어요.</p>}
    {r && process.env.NEXT_PUBLIC_NARU_INVITE_BETA==="1" &&
      <p>참여가 끝나도 이 브라우저에서 <a className="text-blue underline" href="/withdraw">보낸 설문 삭제</a>를 할 수 있어요.</p>}
    {r && r.id!==row?.id && row && <p>응답을 바꾸려면 먼저 나루에서 이전 응답을 지워 주세요.</p>}
    <div className="flex flex-wrap gap-x-4">
      {allowed && <button type="button" disabled={working} className="mt-2 min-h-11 rounded-full bg-blue px-5 font-semibold text-white" onClick={()=>act(false)}>{working?"확인 중…":r?"다시 보내기":"동의하고 나루에 보내기"}</button>}
      {r && <button type="button" disabled={working} className="min-h-11 font-semibold text-muted" onClick={()=>act(true)}>나루에서 삭제</button>}
    </div>
  </div>;
}
