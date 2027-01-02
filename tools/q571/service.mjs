// Service binding only, with no public route. Use a separate production DB.
// The administration Worker uses the same production DB, not the preview one.
import {buildWorker} from "../q557/worker.mjs";
const origin="https://naru-ur-analyst.pages.dev";
const deny=status=>new Response(null,{status,headers:{"Cache-Control":"no-store"}});
export function service(catalog,build,noticeReady){
  const inner=buildWorker(catalog,"survey-5");
  return {
    scheduled:inner.scheduled,
    async fetch(req,env){
      const url=new URL(req.url);
      if(url.origin!==origin||env.PUBLIC_ORIGIN!==origin||env.STAGE!=="pages-feedback"||
         env.BUILD_REVIEW!==build||!/^[0-9a-f]{64}$/.test(build)||!env.DB||env.ASSETS||env.LOCAL_ADMIN_KEY||
         !["reviewed","withdraw-only"].includes(env.RELEASE)||url.pathname!=="/api/guest/v1"||
         !["GET","POST"].includes(req.method)||url.search)return deny(404);
      try{
        const status=await env.BUDGET.limit({key:req.method==="GET"?"availability":"submit"});
        if(!status.success)return deny(429);
      }catch{return deny(503);}
      const collect=noticeReady&&env.SURVEY_ENABLED==="1"&&!req.headers.has("X-Naru-Withdraw-Only");
      return inner.fetch(req,collect?env:{...env,SURVEY_ENABLED:"0"});
    }
  };
}
