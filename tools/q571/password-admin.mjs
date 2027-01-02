// Only for the dedicated admin Worker. No public Pages or survey route.
import {dashboard,client} from "../q557/dashboard.mjs";
import {summary,enabled} from "../q557/service.mjs";

const root="/admin/", name="__Host-naru-admin", ttl=12*3600;
const encode=s=>new TextEncoder().encode(s);
const hex=bytes=>Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,"0")).join("");
const random=()=>crypto.getRandomValues(new Uint8Array(32));
const key=bytes=>crypto.subtle.importKey("raw",bytes,{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
const headers={
  "Cache-Control":"private, no-store", "Referrer-Policy":"same-origin",
  "Content-Security-Policy":"default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  "X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow",
};
function reply(body,status=200,type="text/html"){
  return new Response(body,{status,headers:{...headers,"Content-Type":type+"; charset=utf-8"}});
}
const cookie=value=>new Response(null,{status:303,headers:{...headers,Location:root,
  "Set-Cookie":name+"="+value+"; Max-Age="+(value?ttl:0)+"; Path=/; Secure; HttpOnly; SameSite=Strict"}});
const login=(msg="",status=200)=>reply(`<!doctype html><html lang="ko"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>나루 · 관리자 로그인</title><style>
*{box-sizing:border-box}body{font:1rem/1.5 system-ui,sans-serif;color:#172339;margin:0}
main{width:min(100%,26rem);margin:10vh auto;padding:1.5rem}
b{color:#2459e7;font-size:1.4rem}h1{font-size:1.6rem;margin:2rem 0 1.4rem}
label,button{font-weight:700}input,button{display:block;width:100%;font:inherit;padding:.85rem;border-radius:.7rem;margin:.5rem 0 1rem;border:1px solid #657da3}
button{cursor:pointer;background:#2459e7;color:#fff;font-weight:700;border:none}
:focus-visible{outline:3px solid #172339;outline-offset:3px}p{color:#ac2338}</style>
<main><b>나루</b><h1>설문 관리자 로그인</h1>
<form method="post" action="/admin/login"><input hidden name="username" value="admin" autocomplete="username">
<label for="pw">관리자 비밀번호</label>
<input id="pw" name="password" type="password" autocomplete="current-password" required maxlength="128">
${msg?'<p role="alert">'+msg+'</p>':""}<button>로그인</button></form></main></html>`,status);
const page=dashboard.replace("</header>",'<form action="/admin/logout" method="post"><button>로그아웃</button></form></header>');
const script=client.replace("if(!r.ok)throw Error();","if(r.status===401){location.replace('/admin/');return;}if(!r.ok)throw Error();");

async function passwordMatches(candidate,secret){
  // Check a fixed-length tag with the platform's constant-time verifier.
  const ephemeral=await key(random());
  const tag=await crypto.subtle.sign("HMAC",ephemeral,encode(secret));
  return crypto.subtle.verify("HMAC",ephemeral,tag,encode(candidate));
}
async function fingerprint(token,secret){
  return hex(await crypto.subtle.sign("HMAC",await key(encode(secret)),encode("naru-admin-session:"+token)));
}
async function credentials(req){
  if(!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers.get("Content-Type")||"")||
    req.headers.has("Content-Encoding")||!req.body)return null;
  const reader=req.body.getReader(),raw=new Uint8Array(2048);
  let n=0;
  for(;;){
    const {value,done}=await reader.read();
    if(done)break;
    if(n+value.length>raw.length){await reader.cancel();return null;}
    raw.set(value,n);n+=value.length;
  }
  const form=new URLSearchParams(new TextDecoder().decode(raw.subarray(0,n)));
  return form.getAll("password").length===1?form.get("password"):null;
}

export function passwordAdmin(catalog,build,reviewed){
  return {async fetch(req,env){
    try{
      const u=new URL(req.url),path=u.pathname,now=Date.now(),secret=env.NARU_ADMIN_PASSWORD;
      if(!reviewed||env.HOST_ROLE!=="admin"||env.STAGE!=="guest200"||env.RELEASE!=="reviewed"||
        env.BUILD_HASH!==build||env.BUILD_REVIEW!==build||!/^[a-f0-9]{64}$/.test(build)||
        u.protocol!=="https:"||!u.hostname.endsWith(".workers.dev")||u.origin!==env.PUBLIC_ORIGIN||
        env.ASSETS||env.LOCAL_ADMIN_KEY||u.search||!env.DB)return reply(null,404);
      if(!env.ADMIN_LOGIN_LIMIT||!env.BUDGET||typeof secret!=="string"||Array.from(secret).length<12||
        secret.length>128||secret!==secret.trim())return reply(null,503);
      if(req.method==="POST"){
        if(req.headers.get("Origin")!==u.origin||!["same-origin",null].includes(req.headers.get("Sec-Fetch-Site")))return reply(null,403);
      }else if(req.method!=="GET")return reply(null,405);
      if(path==="/admin/login"&&req.method==="POST"){
        // Separate edge quota, never key a counter by password or e-mail.
        if(!(await env.ADMIN_LOGIN_LIMIT.limit({key:"admin-login"})).success)
          return login("잠시 후 다시 시도해 주세요.",429);
        const pw=await credentials(req);
        // Atomically reserve one global slot across all edge locations.
        // Successful logins release only their own slot. No IP or password is recorded.
        const ticket=hex(random());
        const [,slot]=await env.DB.batch([
          env.DB.prepare("DELETE FROM naru_admin_attempts WHERE expires<=?").bind(now),
          env.DB.prepare("INSERT INTO naru_admin_attempts(id,expires) SELECT ?,? WHERE (SELECT COUNT(*) FROM naru_admin_attempts)<5 RETURNING id").bind(ticket,now+15*60*1000)
        ]);
        if(!slot.results.length)return login("로그인 시도가 많아요. 15분 뒤 다시 시도해 주세요.",429);
        if(!pw||pw.length>128||!await passwordMatches(pw,secret))
          return login("비밀번호를 확인해 주세요.",401);
        const token=hex(random());
        await env.DB.batch([
          env.DB.prepare("DELETE FROM naru_admin_attempts WHERE id=?").bind(ticket),
          env.DB.prepare("DELETE FROM naru_admin_sessions WHERE expires<=?").bind(now),
          env.DB.prepare("INSERT INTO naru_admin_sessions(digest,expires) VALUES(?,?)").bind(await fingerprint(token,secret),now+ttl*1000)
        ]);
        return cookie(token);
      }
      const token=(req.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(name+"="))?.slice(name.length+1);
      const digest=token&&/^[a-f0-9]{64}$/.test(token)?await fingerprint(token,secret):null;
      if(path==="/admin/logout"&&req.method==="POST"){
        if(digest)await env.DB.prepare("DELETE FROM naru_admin_sessions WHERE digest=?").bind(digest).run();
        return cookie("");
      }
      const home=path===root||path==="/admin";
      if(req.method!=="GET"||(!home&&path!=="/admin/summary.js"&&path!=="/api/admin/summary"))return reply(null,404);
      if(!digest||!await env.DB.prepare("SELECT 1 FROM naru_admin_sessions WHERE digest=? AND expires>?").bind(digest,now).first())
        return home?login():reply(null,401);
      if(home)return reply(page);
      if(path==="/admin/summary.js")return reply(script,200,"text/javascript");
      if(!(await env.BUDGET.limit({key:"summary"})).success)return reply(null,429);
      const data=await summary(env.DB,catalog,now,"survey-5");
      return reply(JSON.stringify({...data,open:enabled(env,u)&&data.capacity}),200,"application/json");
    }catch{return reply(null,503);}
  }};
}
