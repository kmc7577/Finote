import { rateText, type Input, type Output } from "./report-types.ts";

// 이 키 하나만 읽고 쓴다. 이전 앱의 저장소와 탭에서 진행 중인 분석은 백업에 포함하지 않는다.
export const libraryKey = "naru-analysis-library-v1";
export const backupLimit = 8 * 1024 * 1024;
const methods = ["per","per-normal","pbr","peg","ev-sales","ev-ebit","ev-ebitda","psr",
  "dcf","reverse-dcf","fcfe","ddm","rim","pffo","nav","sotp"];
const choices = ["similar","unknown","cancel","skip","default"];
const digest = /^[a-f0-9]{16}$/;
const codePattern = /^\d{6}$/;

export type Analysis = {
  product: string; receipt: string; digest: string | null;
  period: string; target: string; method: string; choice: string;
  answers: Record<string,number>; labels: string[]; comparison: string;
  sales: number; op: number; net: number; value: number | null; reason: string;
};
export type Entry = { id:string; savedAt:number; code:string; name:string; note:string; analysis:Analysis|null };

function fields(value:unknown, keys:string):value is Record<string,unknown> {
  if (!value || typeof value!=="object" || Array.isArray(value)) return false;
  const expected = keys.split(" ");
  return Object.keys(value).length===expected.length && expected.every(k=>Object.hasOwn(value,k));
}
const short = (v:unknown):v is string => typeof v==="string" && v.length>0 && v.length<=256;
function validAnalysis(a:unknown) {
  if (!fields(a,"product receipt digest period target method choice answers labels comparison sales op net value reason")) return false;
  const {product,receipt,digest:peer,period,target,method,choice,answers,labels,comparison,sales,op,net,value,reason} = a;
  if (!answers || typeof answers!=="object" || Array.isArray(answers)) return false;
  const pairs = Object.entries(answers);
  return short(product) && digest.test(product) && short(receipt) && /^\d{14}$/.test(receipt)
    && (peer===null || (short(peer) && digest.test(peer))) && short(period) && short(target)
    && short(method) && methods.includes(method) && short(choice)
    && (choices.includes(choice) || codePattern.test(choice)) && (peer!==null || choice==="default")
    && pairs.length>0 && pairs.length<=32 && pairs.every(([key,n])=>/^[a-zA-Z0-9_-]{1,100}$/.test(key)
      && !Object.hasOwn(Object.prototype,key) && Number.isInteger(n) && n>=0 && n<=6)
    && Array.isArray(labels) && labels.length===pairs.length && labels.every(short)
    && typeof comparison==="string" && comparison.length<=256
    && [sales,op,net].every(Number.isFinite) && typeof reason==="string" && reason.length<=4096
    && (value===null ? !!reason.trim() : Number.isFinite(value));
}

function validEntry(item:unknown):item is Entry {
  if (!fields(item,"id savedAt code name note analysis")) return false;
  const {id,savedAt,code,name,note,analysis} = item;
  return short(id) && /^[a-f0-9]{32}$/.test(id) && typeof savedAt==="number" && Number.isSafeInteger(savedAt)
    && savedAt>0 && savedAt<8640000000000000 && short(code) && codePattern.test(code) && short(name)
    && typeof note==="string" && note.length<=2000 && (analysis===null ? !!note.trim() : validAnalysis(analysis));
}

export function decodeLibrary(raw:string):Entry[] {
  const data:unknown = JSON.parse(raw);
  if (!fields(data,"format version entries") || data.format!=="naru-library" || data.version!==1
    || !Array.isArray(data.entries) || !data.entries.every(validEntry)
    || new Set(data.entries.map(item=>item.id)).size!==data.entries.length) throw Error("invalid library");
  return data.entries;
}

export function encodeLibrary(entries:Entry[]) {
  const raw = JSON.stringify({format:"naru-library",version:1,entries});
  decodeLibrary(raw);
  if (new Blob([raw]).size>backupLimit) throw Error("too large");
  return raw;
}

export function readLibrary(storage:Storage) {
  const raw = storage.getItem(libraryKey);
  return raw===null ? [] : decodeLibrary(raw);
}

// 복원은 추가만 허용한다. 같은 ID의 메모를 수정한 경우에는 현재 브라우저의 글을 지킨다.
export function mergeLibrary(storage:Storage, additions:Entry[]) {
  const current = readLibrary(storage);
  const ids = new Set(current.map(item=>item.id));
  const fresh = additions.filter(item=>!ids.has(item.id));
  if (fresh.length) storage.setItem(libraryKey,encodeLibrary([...fresh,...current]));
  return fresh.length;
}

export function changeEntry(storage:Storage, original:Entry, note:string|null) {
  const rows = readLibrary(storage);
  const index = rows.findIndex(item=>item.id===original.id);
  if (index===-1 || JSON.stringify(rows[index])!==JSON.stringify(original)) throw Error("stale entry");
  if (note===null) rows.splice(index,1);
  else rows[index]={...original,note};
  storage.setItem(libraryKey,encodeLibrary(rows));
}

export function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,"0")).join("");
}

export function draftKey(input:Input,route:string) {
  return route.startsWith("saved/")
    ? ["naru-copy",route,input.code,input.receipt,input.peerProfile?.digest].join(":")
    : "naru-product-"+input.code+(input.inputDigest?":"+input.inputDigest:"");
}

function recordLabel(q:Input["questions"][number],i:number) {
  if (!q.calibration) return q.question+" "+q.choices[i];
  const rate=i<5 ? " · "+rateText(q.calibration.rates[i]*100) : "";
  // Labels form part of the saved-copy compatibility check. Preserve all
  // historical formatting, including its question-wide version convention.
  if (!["Q6.21","Q6.28"].includes(q.calibration.review520?.down?.version529 ?? "")) {
    return q.question+" "+q.choices[i]+rate+" ["+(q.calibration.review520?.up?.method521 || q.calibration.review520?.down?.method521?"Q5.21":q.calibration.review520?"Q5.20":q.calibration.spacing?.version??q.calibration.version)+"]";
  }
  const side=i<2 ? q.calibration.review520?.down : i===3 || i===4 ? q.calibration.review520?.up : undefined;
  const version=side?.version529 ?? (side?.method521 ? "Q5.21" :
    side ? (q.id==="015760-B28-6" && side.source.includes("한국전력통계 2004") ? "Q6.15" : "Q5.20") :
    q.calibration.spacing?.version ?? q.calibration.version);
  return q.question+" "+q.choices[i]+rate+" ["+version+"]";
}

export function snapshot(input:Input, product:string, answers:Record<string,number>, output:Output):Analysis {
  const {report,choice,blocked} = output;
  const p=input.peerProfile;
  const peer=p?.peers.indexOf(choice) ?? -1;
  const comparison = !report.comparison ? "" : peer>=0 ? p!.names[peer] :
    ({skip:"건너뛰기",similar:"다 비슷해요",unknown:"잘 모르겠어요",cancel:"선택 취소"} as Record<string,string>)[choice];
  const labels = input.questions.filter(q=>q.active).map(q=>recordLabel(q,answers[q.id]));
  return {product,receipt:input.receipt,digest:p?.digest??null,period:input.period,target:input.target_period,
    method:report.method,choice,answers:{...answers},labels,comparison,sales:report.salesWon,op:report.opWon,
    net:report.netWon,value:blocked?null:report.valuation.value,reason:blocked||report.valuation.reason||""};
}

export function compatible(item:Entry,input:Input,product:string) {
  const a=item.analysis, p=input.peerProfile, qs=input.questions.filter(q=>q.active);
  return !!a && item.code===input.code && item.name===input.name && a.product===product
    && a.receipt===input.receipt && a.period===input.period && a.target===input.target_period
    && a.digest===(p?.digest??null) && (choices.includes(a.choice) || !!p?.peers.includes(a.choice))
    && qs.length===Object.keys(a.answers).length && qs.every((q,i)=>Object.hasOwn(a.answers,q.id)
      && a.labels[i]===recordLabel(q,a.answers[q.id]));
}
