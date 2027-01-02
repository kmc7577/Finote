// No public route is created here. Release review covers the exact asset build.
import {buildWorker} from "./worker.mjs";
export function beta(catalog, reviewedNotice=false) {
  const app=buildWorker(catalog,"survey-5");
  const closed=(s)=>new Response(null,{status:s,headers:{"Cache-Control":"no-store"}});
  return {
    scheduled:app.scheduled,
    async fetch(req,env){
      const url=new URL(req.url);
      const local=env.STAGE==="rehearsal" && url.hostname==="127.0.0.1" && url.protocol==="http:";
      const withdrawing=env.RELEASE==="withdraw-only";
      if(!local && (url.origin!==env.PUBLIC_ORIGIN || url.protocol!=="https:" ||
         env.STAGE!=="guest200" || env.LOCAL_ADMIN_KEY ||
         (!withdrawing && (env.RELEASE!=="reviewed" || env.BUILD_REVIEW!==env.BUILD_HASH ||
           !/^[0-9a-f]{64}$/.test(env.BUILD_HASH||"")))))return closed(404);
      // A workers.dev Access policy covers a whole Worker. Keep that Worker
      // separate from the guest host and never serve assets on the admin host.
      const split=url.hostname.endsWith(".workers.dev");
      const admin=split && env.HOST_ROLE==="admin";
      if(split){
        const adminPath=["/admin","/admin/","/admin/summary.js","/api/admin/summary"].includes(url.pathname);
        if(admin){
          if(!adminPath || req.method!=="GET")return closed(404);
        }else if(env.HOST_ROLE!=="guest" || url.pathname.startsWith("/admin") ||
          url.pathname.startsWith("/api/admin"))return closed(404);
      }
      // No identity or IP address in rate-limit keys. Origin, body, consent,
      // revision, transactional global limits and signed admin checks still apply.
      if(!local && (url.pathname==="/api/guest/v1"||url.pathname==="/api/admin/summary")){
        try {
          const key=url.pathname.endsWith("summary")?"summary":req.method==="POST"?"submit":"availability";
          const verdict=await env.BUDGET.limit({key});
          if(!verdict.success)return closed(429);
        } catch {return closed(503);}
      }
      const conf=local||reviewedNotice?env:{...env,SURVEY_ENABLED:"0"};
      if(!local && !withdrawing && (!env.DB || (!admin && !env.ASSETS)))return closed(503);
      return app.fetch(req,conf);
    }
  };
}
