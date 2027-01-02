// Q5.65 private rehearsal. No market data or public static assets.
import {buildWorker} from "../q557/worker.mjs";
import {authorized} from "../q557/access.mjs";
import {page,script} from "./view.mjs";
const catalog={"000001":{name:"나루과자 (가상)",digest:"0000000000000565",options:{
  buyers:"나루과자를 사는 사람이 늘어날까요?",price:"같은 크기의 나루과자 한 봉지 가격이 오를까요?",none:"없었어요"}}};
const base=buildWorker(catalog);
const deny=()=>new Response(null,{status:403,headers:{"Cache-Control":"no-store"}});
const render=(s,type)=>new Response(s,{headers:{
  "Content-Type":type+"; charset=utf-8","Cache-Control":"private, no-store","X-Robots-Tag":"noindex, nofollow",
  "X-Content-Type-Options":"nosniff","Referrer-Policy":"strict-origin",
  "Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'"
}});
export default {
  async scheduled(event,env){if(env.DB)await base.scheduled(event,env)},
  async fetch(request,env){
    const u=new URL(request.url);
    if(!env.DB||u.search||!['GET','POST'].includes(request.method))return deny();
    const local=env.STAGE==='local' && u.hostname==='127.0.0.1' && u.protocol==='http:';
    if(!local && (env.STAGE!=='access' || u.protocol!=='https:' || u.origin!==env.PUBLIC_ORIGIN ||
      env.RELEASE!=='reviewed'||!await authorized(request,env)))return deny();
    if(request.method==='GET' && u.pathname==='/')return render(page,'text/html');
    if(request.method==='GET' && u.pathname==='/survey.js')return render(script,'text/javascript');
    if(!['/admin','/admin/','/admin/summary.js','/api/admin/summary','/api/guest/v1'].includes(u.pathname))return deny();
    return base.fetch(request,env);
  }
};
