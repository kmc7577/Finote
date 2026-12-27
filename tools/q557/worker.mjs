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
export function buildWorker(catalog){
  return {
    async scheduled(_event,env){await sweep(env.DB,Date.now());},
    async fetch(req,env){
      try{
        const u=new URL(req.url),path=u.pathname,now=Date.now();
        if(!local(u)&&(u.protocol!=="https:"||u.origin!==env.PUBLIC_ORIGIN||env.RELEASE!=="reviewed"))return error(404);
        if(path==="/api/guest/v1"){
          if(u.search||!env.DB)return error(400);
          if(req.method==="GET"){
            if(!enabled(env,u))return reply({open:false});
            const g=await ready(env.DB,now);
            return reply({open:!!(g.healthy&&g.available),notice});
          }
          if(req.method!=="POST")return error(405);
          if(req.headers.get("Origin")!==u.origin||
            (req.headers.has("Sec-Fetch-Site")&&req.headers.get("Sec-Fetch-Site")!=="same-origin"))return error(403);
          const body=await decode(req,catalog).catch(()=>null);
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
            const data=await summary(env.DB,catalog,now);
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
