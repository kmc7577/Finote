import { feedbackPrefix, readFeedback, type FeedbackRecord } from "./feedback.ts";

export const surveyEnabled = process.env.NEXT_PUBLIC_NARU_SURVEY === "1";
export const receiptPrefix = "naru-survey-v1-";
export const surveyItems = ["business","value","again"] as const;
export type Answer = "yes"|"unsure"|"no";
export type Extra = Partial<Record<typeof surveyItems[number],Answer>> & {comment?:string};
export type Receipt = {
  token:string; id:string; state:"pending"|"accepted"|"withdrawing"; expires:number;
  extra?:Extra; commentSent?:boolean; invalidExtra?:boolean;
};

export function commentError(text:string) {
  if (Array.from(text).length>160) return "자유 의견을 160자 이내로 줄여 주세요.";
  const normalized=text.normalize("NFKC");
  if (/(?:[0-9][ .()-]*){8}|@|https?:|www\.|\b[a-z0-9-]+\.[a-z]{2,}\b/i.test(normalized))
    return "개인정보가 들어갈 수 있는 연락처, 긴 숫자나 링크를 지워 주세요.";
  if (/[\p{Cc}\p{Cs}\p{Cf}]/u.test(text.replace(/[\n\t\u200d]/gu,"")))
    return "자유 의견에 보낼 수 없는 문자가 있어요. 다시 입력해 주세요.";
  return "";
}

// Only these survey fields can cross the network, including on retries from local storage.
function answers(extra:Extra={}) {
  const clean:Extra={};
  for (const key of surveyItems) {
    const value=extra[key];
    if (value===undefined) continue;
    if (value!=="yes" && value!=="no" && value!=="unsure") throw Error("invalid answer");
    clean[key]=value;
  }
  if (extra.comment?.trim()) {
    if (commentError(extra.comment)) throw Error("invalid comment");
    clean.comment=extra.comment;
  }
  return Object.keys(clean).length ? clean : undefined;
}

export function receiptKey(key:string) {
  return receiptPrefix+key.slice(feedbackPrefix.length);
}
export function readReceipt(key:string):Receipt|null {
  const raw=localStorage.getItem(receiptKey(key));
  if (raw===null) return null;
  const r=JSON.parse(raw);
  if (typeof r?.token!=="string" || !/^[a-f0-9]{64}$/.test(r.token) || typeof r.id!=="string" ||
      !Number.isSafeInteger(r.expires) || !["pending","accepted","withdrawing"].includes(r.state)) throw Error("receipt");
  if (r.extra!==undefined) {
    try {
      if (!r.extra || typeof r.extra!=="object" || Array.isArray(r.extra)) throw Error("extra");
      // Never display text once a retry is no longer possible.
      const retryable=r.state==="pending" && r.expires>Date.now();
      if (!retryable) delete r.extra.comment;
      const selected=answers(r.extra);
      if (!selected && retryable) throw Error("empty draft");
      r.extra=selected ?? {};
    } catch {
      // A damaged draft must not prevent withdrawal with a valid receipt.
      return {...r,extra:undefined,invalidExtra:true};
    }
  }
  return r;
}

function write(key:string,r:Receipt|null) {
  const k=receiptKey(key), raw=r && JSON.stringify(r);
  if (raw) localStorage.setItem(k,raw);
  else localStorage.removeItem(k);
  if (localStorage.getItem(k)!==raw) throw Error("receipt not saved");
}

// Separate from analysis records, survey exports and the previous local-only build.
export function receiptKeys() {
  return Object.keys(localStorage).filter(k=>k.startsWith(receiptPrefix) && /^\d{6}:[a-f0-9]{16}$/.test(k.slice(receiptPrefix.length)))
    .map(k=>feedbackPrefix+k.slice(receiptPrefix.length));
}

async function post(body:Record<string,string|Extra>, expected:string) {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),10000);
  try {
    const response=await fetch("/api/naru-survey/v1",{method:"POST",redirect:"error",mode:"same-origin",credentials:"same-origin",
      referrerPolicy:"no-referrer",cache:"no-store",signal:controller.signal,
      headers:{"Content-Type":"application/json","X-Naru-Survey":"1"},body:JSON.stringify(body)});
    if (!response.ok || (await response.json()).status!==expected) throw Error("unconfirmed");
  } finally {clearTimeout(timer);}
}

function locked(key:string,fn:()=>Promise<void>) {
  return navigator.locks ? navigator.locks.request(receiptKey(key),fn) : fn();
}

// Keep the deletion token. The first attempt may precede actual acceptance.
export function discardExpiredComment(key:string) {
  return locked(key,async()=>{
    const k=receiptKey(key);
    const raw=localStorage.getItem(k);
    if (!raw) return;
    const r=JSON.parse(raw);
    if (!Number.isSafeInteger(r?.expires) || r.expires>Date.now() || r.extra?.comment===undefined) return;
    delete r.extra.comment;
    if (localStorage.getItem(k)===raw) write(key,r);
  });
}

export function submit(key:string,row?:FeedbackRecord,extra?:Extra,pendingToken?:string) {
  return locked(key,async()=>{
    const [,code,digest]=/^(\d{6}):([a-f0-9]{16})$/.exec(key.slice(feedbackPrefix.length))??[];
    const saved=readFeedback(localStorage,key);
    const id=row?.id??"";
    const selected=answers(extra);
    if (!surveyEnabled || !key.startsWith(feedbackPrefix) || !digest || (!id && !selected) ||
        saved?.key!==row?.key || saved?.id!==row?.id || saved?.text!==row?.text || saved?.savedAt!==row?.savedAt) throw Error("changed");
    let r=readReceipt(key);
    if (r?.token!==pendingToken) throw Error("receipt changed");
    if (!r) {
      const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,"0")).join("");
      r={token,id,state:"pending",expires:Date.now()+30*86400000,extra:selected};
      write(key,r); // Never send unless a withdrawal is possible after reload.
    }
    if (r.invalidExtra || r.state!=="pending" || r.id!==id || Date.now()>=r.expires ||
        JSON.stringify(r.extra)!==JSON.stringify(selected)) throw Error("stale");
    const fields={code,digest,id,token:r.token};
    await post(selected ? {action:"consent-v2",...fields,extra:selected} : {action:"consent-v1",...fields},"accepted");
    const check=readReceipt(key);
    if (check?.token!==r.token || check.state!=="pending") throw Error("changed");
    // Keep the choices visible, but discard free text as soon as retries are no longer needed.
    write(key,{...r,state:"accepted",extra:selected && {...selected,comment:undefined},commentSent:selected?.comment ? true : undefined});
  });
}

export function withdraw(key:string,token:string) {
  return locked(key,async()=>{
    const r=readReceipt(key);
    if (!surveyEnabled || !r || r.token!==token) throw Error("changed");
    write(key,{token,id:r.id,expires:r.expires,state:"withdrawing"});
    await post({action:"withdraw",token},"removed");
    if (readReceipt(key)?.token===token) write(key,null);
  });
}
