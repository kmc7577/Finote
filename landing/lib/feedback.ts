// Q5.17과 같은 키와 문구를 쓴다. 회사가 같아도 버전이 다른 답은 합치지 않는다.
export const feedbackPrefix = "naru-feedback-v1-";
export type Option = {id:string; text:string};
export type FeedbackRecord = Option & {key:string; code:string; digest?:string; savedAt?:number};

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
  const {id,text,savedAt}=JSON.parse(raw);
  const marker=" ("+code+") · ";
  if (!code || typeof id!=="string" || !/^[\w:.-]{1,100}$/.test(id) ||
      typeof text!=="string" || text.length>1024 || text.indexOf(marker)<1 ||
      !(id==="none" ? text.endsWith(marker+"어려운 질문은 없었어요") : text.includes(marker+"가장 어려웠던 질문 — ")) ||
      (savedAt!==undefined && !(Number.isSafeInteger(savedAt) && savedAt>0 && savedAt<8640000000000000))) {
    throw Error("invalid feedback");
  }
  return {key,code,digest,id,text,savedAt};
}

export function readFeedback(store:Storage,key:string) {
  const raw=store.getItem(key);
  return raw===null?null:decode(key,raw);
}

export function changeFeedback(store:Storage,key:string,previous:FeedbackRecord|null,next:Option|null) {
  const current=readFeedback(store,key);
  if (current?.key!==previous?.key || current?.id!==previous?.id ||
      current?.text!==previous?.text || current?.savedAt!==previous?.savedAt) throw Error("feedback changed");
  const raw=next && JSON.stringify({id:next.id,text:next.text,savedAt:Date.now()});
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
    if (!key?.startsWith(feedbackPrefix)) continue;
    try {
      const row=readFeedback(store,key);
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
