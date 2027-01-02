import understanding from "./understanding.json" with {type:"json"};

// Q5.17과 같은 키와 문구를 쓴다. 회사가 같아도 버전이 다른 답은 합치지 않는다.
export const feedbackPrefix = "naru-feedback-v1-";
export const understandingPrefix = "naru-local-understanding:";
export type Option = {id:string; text:string};
export type FeedbackRecord = Option & {key:string; code:string; digest?:string; locked?:boolean; savedAt?:number; localOnly?:boolean};

// 개인 미리보기의 기존 응답은 JSON이 아닌 선택지 ID다. 전송 가능한 설문과 분리한다.
export function understandingKey(code:string,digest?:string) {
  return understandingPrefix+code+":"+(digest??"base");
}

export function readUnderstanding(store:Storage,key:string):FeedbackRecord|null {
  const [,code,version]=/^naru-local-understanding:(\d{6}):(base|[0-9a-f]{16})$/.exec(key)??[];
  if (!code) throw Error("invalid understanding key");
  const id=store.getItem(key);
  if (id===null) return null;
  const option=understanding.options.find(o=>o.id===id);
  if (!option) throw Error("invalid understanding answer");
  return {key,code,digest:version==="base"?undefined:version,id,text:option.text,locked:true,localOnly:true};
}

export function saveUnderstanding(store:Storage,key:string,id:string) {
  const previous=readUnderstanding(store,key);
  if (previous) return previous;
  if (!understanding.options.some(o=>o.id===id)) throw Error("invalid understanding answer");
  store.setItem(key,id);
  const saved=readUnderstanding(store,key);
  if (!saved) throw Error("understanding not persisted");
  return saved;
}

export function feedbackKey(code:string, digest?:string) {
  return feedbackPrefix+code+(digest?":"+digest:"");
}

export function feedbackOption(code:string, name:string, option:Option):Option {
  return {id:option.id, text:name+" ("+code+") · "+(option.id==="none"?"":"가장 어려웠던 질문 — ")+option.text};
}

export function matchingOption(saved:FeedbackRecord|null|undefined, code:string, name:string, options:Option[], digest?:string) {
  if (saved?.key!==feedbackKey(code,digest)) return undefined;
  return options.find(o=>o.id===saved.id && feedbackOption(code,name,o).text===saved.text);
}

function decode(key:string, raw:string):FeedbackRecord {
  const [,code,digest]=/^naru-feedback-v1-(\d{6})(?::([a-f0-9]{16}))?$/.exec(key)??[];
  const {id,text,savedAt,locked}=JSON.parse(raw);
  const marker=" ("+code+") · ";
  if (!code || typeof id!=="string" || !/^[\w:.-]{1,100}$/.test(id) ||
      typeof text!=="string" || text.length>1024 || text.indexOf(marker)<1 ||
      !(id==="none" ? text.endsWith(marker+"어려운 질문은 없었어요") : text.includes(marker+"가장 어려웠던 질문 — ")) ||
      (savedAt!==undefined && !(Number.isSafeInteger(savedAt) && savedAt>0 && savedAt<8640000000000000))) {
    throw Error("invalid feedback");
  }
  return {key,code,digest,id,text,savedAt,...(locked===true?{locked:true}:{})};
}

export function readFeedback(store:Storage,key:string) {
  const raw=store.getItem(key);
  return raw===null?null:decode(key,raw);
}

export function changeFeedback(store:Storage,key:string,previous:FeedbackRecord|null,next:Option|null,lock=false) {
  const current=readFeedback(store,key);
  if (current?.locked || current?.key!==previous?.key || current?.id!==previous?.id ||
      current?.text!==previous?.text || current?.savedAt!==previous?.savedAt) throw Error("feedback changed");
  const raw=next && JSON.stringify({id:next.id,text:next.text,savedAt:Date.now(),...(lock?{locked:true}:{})});
  const result=raw===null?null:decode(key,raw);
  if (raw===null) store.removeItem(key);
  else store.setItem(key,raw);
  if (store.getItem(key)!==raw) throw Error("feedback not persisted");
  return result;
}

export function listFeedback(store:Storage) {
  const rows:FeedbackRecord[]=[];
  let skipped=0;
  for (let i=0; i<store.length; i++) {
    const key=store.key(i);
    if (!key || (!key.startsWith(feedbackPrefix) && !key.startsWith(understandingPrefix))) continue;
    try {
      const row=key.startsWith(understandingPrefix)?readUnderstanding(store,key):readFeedback(store,key);
      if (row) rows.push(row);
    } catch { skipped++; }
  }
  rows.sort((a,b)=>(b.savedAt??0)-(a.savedAt??0));
  return {rows,skipped};
}

export function encodeFeedback(rows:FeedbackRecord[]) {
  const responses=rows.map(({code,digest,id,text,savedAt})=>({code,digest,id,text,savedAt}));
  return JSON.stringify({format:"naru-feedback",version:1,responses},null,2);
}
