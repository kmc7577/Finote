import {apply,decode,enabled,notice,ready,summary,sweep} from "./service.mjs";
import {authorized} from "./access.mjs";
import {dashboard,client} from "./dashboard.mjs";
const policies={
  "Cache-Control":"private, no-store",
  "Referrer-Policy":"no-referrer",
  "X-Content-Type-Options":"nosniff",
  "X-Robots-Tag":"noindex, nofollow",
  "Content-Security-Policy":"default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
};
function reply(value,status=200,type){
  return new Response(type?value:JSON.stringify(value),{status,headers:{
    ...policies,"Content-Type":(type||"application/json")+"; charset=utf-8"
  }});
}
const error=status=>reply({ok:false},status);
const local=url=>["localhost","127.0.0.1"].includes(url.hostname);
export function buildWorker(catalog,revision=notice){
  return {
    async scheduled(_event,env){await sweep(env.DB,Date.now());},
    async fetch(req,env){
      try{
        const u=new URL(req.url),path=u.pathname,now=Date.now();
        if(!local(u)&&(u.protocol!=="https:"||u.origin!==env.PUBLIC_ORIGIN))return error(404);
        const live=env.RELEASE!=="withdraw-only" && (local(u)||env.RELEASE==="reviewed");
        if(!live&&env.RELEASE!=="withdraw-only")return error(404);
        if(!live && path!=="/api/guest/v1"){
          if(req.method!=="GET")return error(404);
          if(path==="/withdraw.js")return reply(env.STAGE==="private200"?removeScript.replace('credentials:"omit"','credentials:"same-origin"'):removeScript,200,"text/javascript");
          if(path==="/"||path==="/withdraw/"||path==="/analyze/")return reply(removePage,200,"text/html");
          return error(404);
        }
        if(path==="/api/guest/v1"){
          if(u.search||!env.DB)return error(400);
          if(req.method==="GET"){
            if(!enabled(env,u))return reply({open:false,now});
            const g=await ready(env.DB,now);
            return reply({open:!!(g.healthy&&g.available),notice:revision,now});
          }
          if(req.method!=="POST")return error(405);
          if(req.headers.get("Origin")!==u.origin||
            (req.headers.has("Sec-Fetch-Site")&&req.headers.get("Sec-Fetch-Site")!=="same-origin"))return error(403);
          const body=await decode(req,catalog,revision).catch(()=>null);
          if(!body)return error(400);
          if(body.action==="save"&&!enabled(env,u))return error(503);
          const [status,value]=await apply(env.DB,body,now);
          return status===200?reply(value):error(status);
        }
        if(path.startsWith("/admin")||path.startsWith("/api/admin")){
          if(req.method!=="GET"||u.search||!await authorized(req,env))return error(403);
          if(path==="/admin/"||path==="/admin")return reply(dashboard,200,"text/html");
          if(path==="/admin/summary.js")return reply(client,200,"text/javascript");
          if(path==="/api/admin/summary"){
            const data=await summary(env.DB,catalog,now,revision);
            return reply({...data,open:enabled(env,u)&&data.capacity});
          }
          return error(404);
        }
        if(path.startsWith("/api")||!["GET","HEAD"].includes(req.method))return error(404);
        const asset=await env.ASSETS.fetch(new Request(u.href,{method:req.method}));
        const result=new Response(asset.body,asset);
        result.headers.set("X-Content-Type-Options","nosniff");
        result.headers.set("Referrer-Policy","no-referrer");
        result.headers.set("X-Robots-Tag","noindex, nofollow");
        result.headers.set("Content-Security-Policy","frame-ancestors 'none'; base-uri 'self'; object-src 'none'; connect-src 'self'; form-action 'self'; img-src 'self' data: blob:");
        return result;
      }catch{return error(503);}
    }
  };
}

const removePage=`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>나루 · 설문 철회</title><style>body{max-width:40rem;padding:5%;margin:auto;font:1.1rem/1.7 system-ui;color:#172339}button{padding:1rem;font:inherit;color:white;background:#204ecc;border:0;border-radius:1rem}</style>
<main><h1>나루 베타를 쉬고 있어요</h1><p>철회가 허용된 이전 설문만 지울 수 있어요. 분석과 메모는 그대로 남아요.</p><p id="status" role="status"></p><button disabled>이전 설문 철회하기</button></main><script src="/withdraw.js"></script></html>`;
const removeScript=String.raw`const btn=document.querySelector("button"),msg=document.getElementById("status");
const eligible=k=>{
  if(!/^naru-guest-v1:\d{6}:[a-f0-9]{16}$/.test(k))return false;
  try{return !["survey-5","difficulty-4"].includes(JSON.parse(localStorage.getItem(k)).notice);}catch{return false;}
};
async function update(remove){
  btn.disabled=true;
  try{
    const keys=Object.keys(localStorage).filter(eligible);
    if(!remove){
      msg.textContent=keys.length?"이 기기에 전송 기록이 "+keys.length+"건 있어요.":"남은 전송 기록이 없어요.";
      btn.disabled=!keys.length;
      return;
    }
    let removed=0;
    for(const k of keys){
      // A damaged or outdated receipt must not block another company's withdrawal.
      try{
        const r=localStorage.getItem(k);
        const t=JSON.parse(r).token;
        if(typeof t!=="string"||!/^[a-f0-9]{64}$/.test(t))continue;
        const v=await fetch("/api/guest/v1",{
          method:"POST",credentials:"omit",redirect:"error",mode:"same-origin",
          referrerPolicy:"strict-origin",cache:"no-store",
          headers:{"Content-Type":"application/json"},
          body:JSON.stringify({action:"withdraw",token:t}),signal:AbortSignal.timeout(10000)
        });
        if(!v.ok||(await v.json()).status!=="removed")continue;
        if(localStorage.getItem(k)===r){
          localStorage.removeItem(k);
          removed++;
        }
      }catch{ /* Retain the receipt on failure. */ }
    }
    const left=Object.keys(localStorage).filter(eligible).length;
    btn.disabled=!left;
    msg.textContent=left
      ? removed+"건을 철회했어요. 남은 "+left+"건은 철회를 확인하지 못했어요. 저장 설정과 연결을 확인해 주세요."
      : "설문을 철회했어요.";
  }catch{msg.textContent="철회를 확인하지 못했어요. 저장 설정과 연결을 확인하고 다시 시도해 주세요.";btn.disabled=false;}
}
btn.onclick=()=>update(true);update(false);`;
