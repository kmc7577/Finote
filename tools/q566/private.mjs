// The Access application must cover the entire host. Also require a valid
// signed assertion inside the Worker before serving even one static file.
import {authorized} from '../q557/access.mjs';
import {buildWorker} from '../q557/worker.mjs';
export function privateSite(catalog) {
  const app=buildWorker(catalog);
  return {
    async fetch(req,env) {
      const url=new URL(req.url);
      if(env.STAGE!=="private200"||!env.DB||!env.ASSETS||url.protocol!=="https:"||
        url.origin!==env.PUBLIC_ORIGIN||!["GET","HEAD","POST"].includes(req.method)||
        !(await authorized(req,env))) {
        return new Response(null,{status:403,headers:{"Cache-Control":"no-store"}});
      }
      const res=await app.fetch(req,env);
      const out=new Response(res.body,res);
      out.headers.set("Cache-Control","private, no-store");
      out.headers.set("X-Robots-Tag","noindex, nofollow, noarchive");
      out.headers.set("X-Content-Type-Options","nosniff");
      return out;
    },
    scheduled:app.scheduled
  };
}
