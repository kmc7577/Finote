// Advanced-mode Pages. The preview and the public candidate are separate builds.
import {authorized} from "../q557/access.mjs";
import {buildWorker} from "../q557/worker.mjs";
const production="https://naru-ur-analyst.pages.dev";
const preview="https://beta.naru-ur-analyst.pages.dev";
const deny=(s=404)=>new Response(null,{status:s,headers:{"Cache-Control":"private, no-store","X-Robots-Tag":"noindex, nofollow"}});
export function createPages(catalog,privateBuild,digest,noticeReady){
  const app=buildWorker(catalog,"difficulty-2");
  return {async fetch(req,env){
    const u=new URL(req.url);
    if(!env.ASSETS || env.LOCAL_ADMIN_KEY || env.PUBLIC_ORIGIN!==u.origin ||
       !["GET","HEAD","POST"].includes(req.method))return deny();
    if(privateBuild){
      if(u.origin!==preview || env.STAGE!=="private200" || !env.DB || !(await authorized(req,env)))return deny(403);
      // The authenticated flag and JWT must both be checked before every asset.
      const response=await app.fetch(req,env);
      const result=new Response(response.body,response);
      result.headers.set("Cache-Control","private, no-store");
      result.headers.set("X-Robots-Tag","noindex,nofollow,noarchive");
      return result;
    }
    // Production settings are deliberately absent from the preview. Do not bind the QA DB.
    if(u.origin!==production || env.STAGE!=="public-pages" || env.DB ||
       !["reviewed","withdraw-only"].includes(env.RELEASE) ||
       env.BUILD_REVIEW!==digest || !/^[a-f0-9]{64}$/.test(digest))return deny();
    if(u.pathname.startsWith("/admin")||u.pathname.startsWith("/api/admin"))return deny();
    if(u.pathname==="/api/guest/v1"){
      if(!env.SURVEYS)return deny(503);
      // Only forward the same-origin, minimal survey request to a private service binding.
      if(!["GET","POST"].includes(req.method)||u.search)return deny(400);
      if(req.method==="POST" && (req.headers.get("Origin")!==production ||
        (req.headers.has("Sec-Fetch-Site")&&req.headers.get("Sec-Fetch-Site")!=="same-origin")))return deny(403);
      const headers=new Headers();
      for(const key of ["Content-Type","Content-Encoding","Origin","Sec-Fetch-Site"]){
        if(req.headers.has(key))headers.set(key,req.headers.get(key));
      }
      if(!noticeReady||env.RELEASE==="withdraw-only"||env.SURVEY_ENABLED!=="1")headers.set("X-Naru-Withdraw-Only","1");
      return env.SURVEYS.fetch(new Request(req.url,{method:req.method,headers,body:req.body,duplex:"half",redirect:"manual"}));
    }
    const response=await app.fetch(req,env);
    if(env.COMPANY_IMAGES==="logo.dev" && response.headers.get("Content-Type")?.includes("text/html")){
      const csp=response.headers.get("Content-Security-Policy");
      if(csp?.endsWith("img-src 'self' data: blob:"))response.headers.set("Content-Security-Policy",csp+" https://img.logo.dev");
    }
    return response;
  }};
}
