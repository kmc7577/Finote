import { feedbackPrefix, readFeedback, type FeedbackRecord } from "./feedback";

export const surveyEnabled = process.env.NEXT_PUBLIC_NARU_SURVEY === "1";
export const receiptPrefix = "naru-survey-v1-";
export type Receipt = {token:string; id:string; state:"pending"|"accepted"|"withdrawing"; expires:number};
export function receiptKey(key:string) {
  return receiptPrefix+key.slice(feedbackPrefix.length);
}
export function readReceipt(key:string):Receipt|null {
  const raw=localStorage.getItem(receiptKey(key));
  if (!raw) return null;
  const r=JSON.parse(raw);
  if (!/^[a-f0-9]{64}$/.test(r.token) || typeof r.id!=="string" ||
      !Number.isSafeInteger(r.expires) || !["pending","accepted","withdrawing"].includes(r.state)) throw Error("receipt");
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

async function post(body:Record<string,string>, expected:string) {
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

export function submit(row:FeedbackRecord) {
  return locked(row.key,async()=>{
    const {key,code,digest,id}=row;
    const saved=readFeedback(localStorage,key);
    if (!surveyEnabled || !digest || saved?.id!==id || saved.text!==row.text || saved.savedAt!==row.savedAt) throw Error("changed");
    let r=readReceipt(key);
    if (!r) {
      const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,"0")).join("");
      r={token,id,state:"pending",expires:Date.now()+30*86400000};
      write(key,r); // Never send unless a withdrawal is possible after reload.
    }
    if (r.state!=="pending" || r.id!==id || Date.now()>=r.expires) throw Error("stale");
    await post({action:"consent-v1",code,digest,id,token:r.token},"accepted");
    const check=readReceipt(key);
    if (check?.token!==r.token || check.state!=="pending") throw Error("changed");
    write(key,{...r,state:"accepted"});
  });
}

export function withdraw(key:string,token:string) {
  return locked(key,async()=>{
    const r=readReceipt(key);
    if (!surveyEnabled || !r || r.token!==token) throw Error("changed");
    write(key,{...r,state:"withdrawing"});
    await post({action:"withdraw",token},"removed");
    if (readReceipt(key)?.token===token) write(key,null);
  });
}
