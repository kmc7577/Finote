"use client";

import { press } from "../press";
import { useEffect, useRef, useState } from "react";
import {
  backupLimit, changeEntry, compatible, decodeLibrary, draftKey, encodeLibrary, libraryKey,
  mergeLibrary, newId, readLibrary, snapshot, type Analysis, type Entry,
} from "@/lib/analysis-library";
import { issuers } from "@/lib/company-list";
import { ENGINE_BASE, fmt } from "@/lib/engine";
import { changeFeedback, encodeFeedback, feedbackPrefix, listFeedback, understandingPrefix, type FeedbackRecord } from "@/lib/feedback";
import {receiptKeys,receiptPrefix,surveyEnabled} from "@/lib/survey";
import {GuestReceipts,guestMode} from "./GuestFeedback";
import SurveySend from "./SurveySend";
import { surveyVersion } from "@/lib/survey-version";
import { exactProduct, productFor } from "@/lib/product-catalog";
import { calculationNote, riskNote } from "@/lib/report-copy";
import { methodName, type Input, type Output } from "@/lib/report-types";
import { saveFile } from "@/lib/save-file";
import { Btn, Note, Title } from "./ui";

export { draftKey };
const link = "inline-flex min-h-11 items-center font-semibold text-blue underline underline-offset-4";
const action = "min-h-11 cursor-pointer py-2 font-semibold text-blue";
const storageError = "저장하지 못했어요. 브라우저 저장 권한과 남은 공간을 확인해 주세요.";

function Memo({value, setValue}:{value:string; setValue:(v:string)=>void}) {
  return <label className="block">
    <span className="font-semibold text-ink">내 메모</span>
    <textarea className="mt-2 block w-full min-w-0 rounded-xl border border-muted bg-paper p-3 text-base text-ink placeholder:text-muted placeholder:opacity-100"
      rows={3} maxLength={2000} value={value} onChange={e=>setValue(e.target.value)}
      placeholder="그렇게 생각한 이유나 다음에 확인할 점을 적어 보세요."/>
  </label>;
}

function useEntryStore(code:string, name:string, analysis?:Analysis|null) {
  const [note,setNote] = useState("");
  const [saved,setSaved] = useState<Entry>();
  const [error,setError] = useState("");
  // 이 화면에서 생성한 항목만 메모를 갱신한다. 보관함에서 열어 온 원본은 건드리지 않는다.
  const same = saved && JSON.stringify(saved.analysis)===JSON.stringify(analysis) ? saved : null;
  const done = same?.note===note;
  const disabled = analysis===undefined || done || (!analysis && !note.trim());
  function submit() {
    if(disabled || analysis===undefined)return;
    try {
      if (same && analysis) {
        changeEntry(localStorage,same,note);
        setSaved({...same,note});
      } else {
        const entry = {code,name,id:newId(),savedAt:Date.now(),note,analysis};
        if (!mergeLibrary(localStorage,[entry])) throw Error();
        setSaved(entry);
      }
      setError("");
    } catch {
      setError(same && analysis
        ? "메모를 저장하지 못했어요. 다른 탭에서 기록을 바꿨거나 저장 공간이 부족할 수 있어요. 메모를 따로 복사해 주세요."
        : storageError);
    }
  }
  return {note,setNote,submit,disabled,done,error,onlyNote:analysis===null,updateNote:!!(same&&analysis)};
}

type Store=ReturnType<typeof useEntryStore>;
function StoreForm({store}:{store:Store}) {
  const {note,setNote,onlyNote,updateNote,disabled,submit,done,error}=store;
  return <div className="max-w-2xl">
    <Memo value={note} setValue={setNote}/>
    <p className="mt-2 text-note leading-relaxed text-ink-soft">
      {updateNote?"방금 저장한 분석에 메모를 남겨요. ":!onlyNote?"메모를 비워도 답과 결과를 저장할 수 있어요. ":""}이 브라우저에만 남아요.
    </p>
    <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
      <Btn variant="primary" className="max-w-full" disabled={disabled} onClick={submit}>
        {onlyNote||updateNote?"메모 저장":"분석 저장"}
      </Btn>
      <a href="#library" className={link}>내 분석 열기</a>
    </div>
    <p role="status" className="mt-2 text-ink-soft">{error || (done?"보관함에 저장했어요.":"")}</p>
  </div>;
}

export function CompanyNote({code,name}:{code:string;name:string}) {
  const store=useEntryStore(code,name,null);
  return <details className="mt-4 border-t border-line pt-1 [overflow-wrap:anywhere]">
    <summary className={action}>회사 메모 남기기</summary>
    <StoreForm store={store}/>
  </details>;
}

export function useAnalysisStore({input,output,answers,choice}:{
  input:Input; output?:Output|null; answers:Record<string,number>; choice:string;
}) {
  const product = exactProduct(input.code,input.inputDigest);
  const analysis = output && product && output.choice===choice &&
    input.questions.every(q=>!q.active || Number.isInteger(answers[q.id]) && answers[q.id]===output.report.answers[q.id]?.index)
    ? snapshot(input,product.digest,answers,output) : undefined;
  return useEntryStore(input.code,input.name,analysis);
}

export function QuickSave({store}:{store:Store}) {
  const {disabled,submit,done,error,updateNote}=store;
  return <div>
    <button {...press} type="button" disabled={disabled} onClick={submit}
      className="naru-action flex min-h-14 w-full items-center justify-center gap-1.5 rounded-xl bg-blue px-2 py-3 font-bold leading-snug text-white hover:bg-blue-deep focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue disabled:cursor-default disabled:bg-blue-tint disabled:text-blue-deep">
      <svg aria-hidden="true" className="size-5 shrink-0" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d={done?"M4 12l5 5L20 6":"M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-5-7 5Z"}/>
      </svg>
      {done?"저장 완료":updateNote?"메모 변경 저장":"내 분석에 저장"}
    </button>
    <p role="status" className="mt-2 text-note leading-relaxed text-ink-soft">
      {error || (done ? <>이 브라우저에 저장했어요. <a href="#library" className={link}>내 분석으로</a></>
        : updateNote?"저장하면 방금 남긴 분석의 메모가 바뀌어요.":"이 브라우저에서 편집")}
    </p>
  </div>;
}

export function SaveAnalysis({store}:{store:Store}) {
  return <section className="mt-6 max-w-2xl rounded-2xl bg-blue-tint p-4 [overflow-wrap:anywhere] sm:p-5">
    <h2 className="mb-3 text-lg font-bold text-ink">이번 분석 남기기</h2>
    <StoreForm store={store}/>
  </section>;
}

// 저장 시점의 숫자와 지금 자료로 다시 계산한 결과가 일치할 때만 새 사본을 연다.
// 분석 중인 화면의 워커를 교체하거나 그 화면의 답을 덮어쓰지 않는다.
async function reopen(item:Entry, signal:AbortSignal) {
  const a=item.analysis, product=a && exactProduct(item.code,a.product);
  const issuer=issuers.find(c=>c.code===item.code);
  if (!a || !issuer || !product || a.product!==product.digest) throw Error();
  const response=await fetch(ENGINE_BASE+product.folder+"/"+item.code+"-"+product.digest+".json",{signal,cache:"no-cache"});
  if (!response.ok) throw Error();
  const input:Input=await response.json();
  if (input.inputDigest!==product.digest || !compatible(item,input,product.digest) || signal.aborted) throw Error();
  const {answers,method,choice,receipt,digest}=a;
  const worker=new Worker(ENGINE_BASE+"company/"+item.code+".js");
  try {
    const output=await new Promise<Output>((resolve,reject)=>{
      const timeout=setTimeout(reject,15000);
      const stop=()=>{clearTimeout(timeout);reject();};
      signal.addEventListener("abort",stop,{once:true});
      worker.onerror=stop;
      worker.onmessage=({data})=>{ clearTimeout(timeout); resolve(data); };
      worker.postMessage({id:1,input,answers,method,choice});
    });
    if (signal.aborted || output.error) throw Error();
    const check=snapshot(input,product.digest,answers,output);
    if (check.method!==a.method || check.choice!==choice || check.comparison!==a.comparison ||
      check.value!==a.value || check.sales!==a.sales || check.op!==a.op || check.net!==a.net || check.reason!==a.reason) throw Error();
  } finally { worker.terminate(); }
  const route="saved/"+newId()+"/"+product.kind+"/"+issuer.id;
  sessionStorage.setItem(draftKey(input,route),JSON.stringify({answers,method,choice,receipt,digest,product:product.digest}));
  location.hash=route+"/"+(Object.keys(answers).length+3);
}

function LibrarySummary({children}:{children:React.ReactNode}) {
  return <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 py-3 font-semibold text-ink hover:text-blue-deep group-open/library:text-blue-deep [&::-webkit-details-marker]:hidden">
    <span>{children}</span>
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="size-5 shrink-0 text-blue group-open/library:rotate-180">
      <path d="m4 7 6 6 6-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  </summary>;
}

function SavedResult({analysis:a,code}:{analysis:Analysis;code:string}) {
  return <>
    <p className="mt-3 text-note font-medium text-ink-soft">{a.target} 전망 · {methodName(a.method)}</p>
    <p className="mt-1 text-xl leading-snug font-bold tracking-tight text-blue-deep sm:text-2xl">예상 한 주 가치 {a.value===null?"계산 보류":fmt.nf(a.value)+"원"}</p>
    {a.value===null ? <p className="mt-1 text-ink-soft">{a.reason}</p> :
      <p className="mt-2 text-note leading-relaxed text-muted">{calculationNote} {riskNote}</p>}
    <details className="group/library mt-4 border-y border-line open:pb-4">
      <LibrarySummary>저장 당시의 답과 실적 보기</LibrarySummary>
      <p>{a.period} 기준 · {a.target} 전망</p>
      <p>{(code==="323410"||code==="035420")?"영업수익":"매출"} {fmt.krw(a.sales/1e8)} · 영업이익 {fmt.krw(a.op/1e8)} · 순이익 {fmt.krw(a.net/1e8)}</p>
      <ul className="my-3 list-disc space-y-1 pl-5">
        {a.labels.map((answer,i)=><li key={i}>{answer}</li>)}
        {a.comparison && <li>비교기업 선택 · {a.comparison}</li>}
      </ul>
      {a.value!==null && a.reason && <p>{a.reason}</p>}
      <p className="text-note text-muted">금융감독원 OpenDART 자료와 내 답, 나루의 가정으로 계산했어요.</p>
    </details>
  </>;
}

function RecordRow({item,refresh}:{item:Entry;refresh:()=>void}) {
  const legacy=item.analysis && !exactProduct(item.code,item.analysis.product);
  const current=productFor(item.code);
  const issuer=issuers.find(c=>c.code===item.code);
  // Unversioned saved URLs point to classic inputs. Start a separate, versioned
  // draft instead of silently copying the old answers or resetting a live draft.
  const fresh=current && issuer ? "#saved/"+item.id+"/"+current.kind+"/"+issuer.id : null;
  const [unavailable,setUnavailable]=useState(false);
  const [mode,setMode]=useState<"edit"|"delete"|"open"|null>(null);
  const [text,setText]=useState(item.note);
  const original=useRef(item);
  const [message,setMessage]=useState("");
  const request=useRef<AbortController|null>(null);
  useEffect(()=>()=>request.current?.abort(),[]);
  async function open() {
    const controller=new AbortController();
    request.current=controller;
    setUnavailable(false);
    setMode("open");
    setMessage("저장 당시의 자료와 결과를 확인하고 있어요.");
    try { await reopen(item,controller.signal); }
    catch {
      if (!controller.signal.aborted) {
        setMode(null);
        setUnavailable(true);
        setMessage("같은 자료와 결과를 확인하지 못했거나 이 탭에 사본을 만들 수 없어요. 저장한 답과 결과는 여기에서 볼 수 있어요.");
      }
    }
  }
  function commit(note:string|null) {
    try {
      changeEntry(localStorage,original.current,note);
      setMode(null);
      setMessage("메모를 저장했어요.");
      refresh();
    } catch { setMessage("기록이 바뀌었거나 저장 공간을 쓸 수 없어요. 메모를 따로 복사한 뒤 새로고침해 주세요."); }
  }
  return <li className="border-t border-muted/60 py-6">
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">{item.name}{!item.analysis && " 메모"}</h2>
      <time className="text-note text-muted">{new Date(item.savedAt).toLocaleString("ko-KR")}</time>
    </div>
    {item.analysis && <SavedResult analysis={item.analysis} code={item.code}/>}
    {mode==="edit" ? <div className="mt-3"><Memo value={text} setValue={setText}/></div> :
      item.note && <p className="mt-3 whitespace-pre-wrap rounded-xl bg-wash p-4">{item.note}</p>}
    {mode==="delete" && <p className="mt-4">이 기록을 지우면 되돌릴 수 없어요. 삭제할까요?</p>}
    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
      {!mode ? <>
        {legacy ? <div>
          <p className="text-note text-ink-soft">이전 기준으로 저장한 결과예요. 당시 계산은 위에서 확인할 수 있어요.</p>
          {fresh && <a className={link} href={fresh}>새 기준으로 다시 답하기</a>}
        </div> : item.analysis ? <Btn variant="primary" onClick={open}>분석 다시 열기</Btn> :
          <a className={link} href={"#"+(issuers.find(c=>c.code===item.code)?.id??"")}>회사 보기</a>}
        {unavailable && !legacy && fresh && <a className={link} href={fresh}>새 기준으로 다시 답하기</a>}
        <button className={action} onClick={()=>{original.current=item;setText(item.note);setMode("edit");setMessage("");}}>{item.note?"메모 수정":"메모 추가"}</button>
        <button className="min-h-11 min-w-11 text-ink-soft" onClick={()=>{original.current=item;setMode("delete");setMessage("");}}>삭제</button>
      </> : <>
        {mode==="edit" && <Btn variant="primary" disabled={!item.analysis&&!text.trim()} onClick={()=>commit(text)}>메모 저장</Btn>}
        {mode==="delete" && <Btn variant="dark" onClick={()=>commit(null)}>기록 삭제</Btn>}
        <Btn onClick={()=>{request.current?.abort();setMode(null);setMessage("");}}>취소</Btn>
      </>}
    </div>
    <p role="status" className="mt-2 text-note text-ink-soft empty:mt-0">{message}</p>
  </li>;
}

function Backup({rows,refresh}:{rows:Entry[];refresh:()=>void}) {
  const [pending,setPending]=useState<Entry[]>();
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const file=useRef<HTMLInputElement>(null);
  async function download() {
    try {
      const raw=encodeLibrary(readLibrary(localStorage));
      const status=await saveFile("naru-"+new Date().toISOString().slice(0,10)+".json",new Blob([raw],{type:"application/json"}));
      setMessage(status==="saved"?"백업 파일 저장을 요청했어요.":"백업 파일을 저장하지 못했어요.");
    } catch { setMessage("보관함을 백업하지 못했어요. 저장 공간을 확인해 주세요."); }
  }
  async function preview(source:File) {
    setBusy(true);
    setPending(undefined);
    setMessage("");
    try {
      if (source.size>backupLimit) throw Error();
      const entries=decodeLibrary(await source.text());
      if (!entries.length) throw Error();
      setPending(entries);
    } catch { setMessage("이 보관함의 백업인지 확인해 주세요. 비어 있거나 손상된 파일, 다른 버전, 8MB가 넘는 파일은 복원할 수 없어요."); }
    finally { setBusy(false); }
  }
  function restore() {
    if (!pending) return;
    try {
      const count=mergeLibrary(localStorage,pending);
      setMessage(count+"건을 복원했어요. 같은 기록 "+(pending.length-count)+"건은 기존 내용을 유지했어요.");
      setPending(undefined);
      refresh();
    } catch { setMessage(storageError); }
  }
  return <details className="group/library border-b border-line">
    <LibrarySummary>백업과 복원</LibrarySummary>
    <div className="space-y-3 pb-4">
      <p>이 보관함의 분석과 메모만 JSON 파일에 담아요. 기기에 저장한 설문은 ‘설문 응답 내보내기’로 따로 받을 수 있어요. 파일을 열면 누구나 읽을 수 있어요. 직접 만든 백업만 골라 주세요.</p>
      <div className="flex flex-wrap gap-2">
        <Btn disabled={!rows.length} onClick={download}>백업 받기</Btn>
        <Btn disabled={busy} onClick={()=>file.current?.click()}>복원할 파일 고르기</Btn>
        <input type="file" hidden accept=".json,application/json" ref={file} onChange={e=>{
          const source=e.target.files?.[0];
          e.target.value="";
          if (source) void preview(source);
        }}/>
      </div>
      {pending && <>
        <p>파일에 기록이 {pending.length}건 있어요. 같은 기록은 그대로 두고 새 기록만 추가할까요?</p>
        <div className="flex flex-wrap gap-2"><Btn variant="primary" onClick={restore}>복원하기</Btn><Btn onClick={()=>setPending(undefined)}>취소</Btn></div>
      </>}
      <p role="status">{message}</p>
    </div>
  </details>;
}

function loadFeedback() {
  try {
    const saved=listFeedback(localStorage);
    return {...saved,other:surveyEnabled?receiptKeys().filter(key=>!saved.rows.some(row=>row.key===key)):[]};
  }
  catch { return null; }
}

function FeedbackList() {
  const [data,setData]=useState(loadFeedback);
  const [deleting,setDeleting]=useState<FeedbackRecord>();
  const [message,setMessage]=useState("");
  useEffect(()=>{
    function sync(e:StorageEvent) {
      if (!e.key || e.key.startsWith(feedbackPrefix)||e.key.startsWith(understandingPrefix)||e.key.startsWith(receiptPrefix)) {
        setData(loadFeedback());
        setDeleting(undefined);
        setMessage("");
      }
    }
    window.addEventListener("storage",sync);
    return ()=>window.removeEventListener("storage",sync);
  },[]);

  function remove(row:FeedbackRecord) {
    try {
      changeFeedback(localStorage,row.key,row,null);
      setMessage("설문 응답을 지웠어요.");
    } catch { setMessage("응답이 바뀌었거나 삭제를 확인할 수 없어요. 목록을 다시 확인해 주세요."); }
    setDeleting(undefined);
    setData(loadFeedback());
  }
  async function download() {
    try {
      const latest=loadFeedback();
      if (!latest) throw Error();
      setData(latest);
      if (!latest.rows.length) throw Error();
      const file=new Blob([encodeFeedback(latest.rows)],{type:"application/json"});
      const result=await saveFile("naru-feedback-"+new Date().toISOString().slice(0,10)+".json",file);
      setMessage(result==="saved"?latest.rows.length+"건의 파일 저장을 요청했어요.":"파일을 저장하지 못했어요.");
    } catch { setMessage("응답을 내보내지 못했어요. 저장한 응답을 확인해 주세요."); }
  }
  return <details className="group/library border-b border-line open:pb-4">
    <LibrarySummary>{guestMode?"기기에만 저장한 설문":"설문 응답"}{data && " "+data.rows.length+"건"+(data.other.length?" · 전송 기록 "+data.other.length+"건":"")}</LibrarySummary>
    {!data ? <Note tone="warn">설문을 읽을 수 없어요. 브라우저 저장 권한을 확인해 주세요.</Note> : <>
      {data.skipped>0 && <Note tone="warn">읽지 못한 응답 {data.skipped}건은 그대로 두고 목록과 파일에서 제외했어요.</Note>}
      {data.rows.length ? <>
        <p>회사와 질문 버전별로 각 문항의 응답을 따로 보관해요. {surveyEnabled?"브라우저에서 지워도 보낸 응답은 남아요. 전송을 취소하려면 ‘나루에서 삭제’를 눌러 주세요.":"나루에 전송하지 않아요."}</p>
        <ul>{data.rows.map(row=>{
          const product=productFor(row.code);
          const older=surveyVersion(row.code,product?.digest)!==row.digest;
          return <li key={row.key} className="border-b border-line pt-3">
            <p className="font-semibold text-ink">{row.localOnly&&<>{product?.name??row.code} · 결과 이해도 — </>}{row.text}</p>
            {!row.localOnly && <SurveySend storageKey={row.key} row={row}/>}
            <div className="flex flex-wrap items-center gap-x-4">
              <span className="text-note text-muted">{older?"이전 질문":"현재 질문"}{row.savedAt && " · "+new Date(row.savedAt).toLocaleString("ko-KR")}</span>
              {row.locked ? null : deleting?.key===row.key ? <>
                <Btn variant="dark" onClick={()=>remove(deleting)}>응답 삭제</Btn>
                <Btn onClick={()=>setDeleting(undefined)}>취소</Btn>
              </> : <button type="button" className={action} onClick={()=>{setDeleting(row);setMessage("");}}>{surveyEnabled?"이 브라우저에서 지우기":"응답 지우기"}</button>}
            </div>
          </li>;
        })}</ul>
        <p className="mt-3">설문만 JSON 파일에 담아요. 분석과 메모는 포함하지 않아요. 파일은 누구나 읽을 수 있어요.</p>
        <button type="button" className={action} onClick={download}>설문 응답 내보내기</button>
      </> : !data.skipped && <p>이 브라우저에 저장한 설문 응답이 없어요.</p>}
      {data.other.map(k=>{
        const code=k.slice(feedbackPrefix.length,feedbackPrefix.length+6);
        return <div className="mt-3" key={k}>{productFor(code)?.name??code} · 전송 기록
          <SurveySend storageKey={k}/>
        </div>;
      })}
    </>}
    <p role="status">{message}</p>
  </details>;
}

function load() {
  try { return readLibrary(localStorage).sort((a,b)=>b.savedAt-a.savedAt); }
  catch { return null; }
}

export function Library() {
  const [rows,setRows]=useState(load);
  const refresh=()=>setRows(load());
  useEffect(()=>{
    const sync=(event:StorageEvent)=>{ if (!event.key || event.key===libraryKey) refresh(); };
    window.addEventListener("storage",sync);
    return ()=>window.removeEventListener("storage",sync);
  },[]);
  const empty = rows?.length === 0;
  return <div className="mx-auto max-w-3xl leading-relaxed text-ink-soft [overflow-wrap:anywhere] [&_button]:max-w-full">
    <div className="[&_h1]:text-[1.625rem] [&_h1]:tracking-[-0.035em] sm:[&_h1]:text-4xl">
      <Title focusKey="library">내 분석과 메모</Title>
    </div>
    <p className="mt-2 text-lg leading-relaxed">
      저장한 분석과 회사 메모는 이 브라우저에만 남아요.
      {!empty && " 분석을 다시 열면 사본에서 답을 바꿔 볼 수 있어요."}
    </p>
    <div className={empty ? "my-7 rounded-2xl bg-wash px-4 py-8 text-center sm:py-10" : "mt-2 mb-4"}>
      {empty && <>
        <svg className="mx-auto mb-4 size-10 text-blue" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
          <path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-5-7 5Z"/>
        </svg>
        <h2 className="text-xl font-bold tracking-tight text-ink">아직 저장한 분석이나 메모가 없어요.</h2>
        <p className="mx-auto mt-2 mb-5 max-w-md text-balance">회사 소개에서 메모를 남기거나 리포트에서 분석을 저장해 보세요.</p>
      </>}
      <a href="#" className={empty ? "inline-flex min-h-12 items-center justify-center rounded-xl bg-blue px-6 py-2 font-semibold text-white hover:bg-blue-deep" : link}>회사 고르기</a>
    </div>
    {rows===null ? <Note tone="warn">보관함을 읽을 수 없어요. 저장 권한이나 기록 형식을 확인해 주세요. 기존 내용은 그대로 두었어요.</Note> :
      !empty && <ul>{rows.map(item=><RecordRow key={item.id} item={item} refresh={refresh}/>)}</ul>}
    {guestMode && <GuestReceipts/>}
    <div className="mt-4 border-t border-muted/60">
      <FeedbackList/>
      {rows && <Backup rows={rows} refresh={refresh}/>}
    </div>
  </div>;
}
