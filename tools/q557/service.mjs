// Dedicated guest database. No account, session cookie, forecast, note, or free text.
const minute=60000, day=86400000;
export const notice="difficulty-1";
const ok="EXISTS(SELECT 1 FROM heartbeat WHERE last_ok BETWEEN ?1 AND ?2)";
const room="NOT EXISTS (SELECT 1 FROM quota WHERE lane=?3 AND ((minute>=?4 AND m>=30) OR (day>=?5 AND d>=500)))";
export function enabled(env,url){
  return env.SURVEY_ENABLED==="1" && (
    (url.hostname==="127.0.0.1"||url.hostname==="localhost") ||
    (env.PUBLIC_ORIGIN===url.origin && url.protocol==="https:" && env.RELEASE==="reviewed" && env.ACCESS_AUD && env.ACCESS_TEAM && env.ACCESS_EMAIL)
  )?true:false;
}
const bind=(db,sql,...params)=>db.prepare(sql).bind(...params);
export async function sweep(db,now){
  await db.batch([bind(db,"DELETE FROM feedback WHERE expires<=?",now),
     bind(db,"INSERT OR REPLACE INTO heartbeat VALUES(1,?)",now)]);
}
function gate(db,lane,now){
  const args=[now-120*minute,now+minute,lane,Math.floor(now/minute),Math.floor(now/day)];
  return {
    args, check:bind(db,"SELECT "+ok+" AS healthy,"+room+" AS available",...args),
    charge:bind(db,`INSERT INTO quota SELECT ?3,?4,1,?5,1 WHERE ?1<=?2 AND ${room}
      ON CONFLICT(lane) DO UPDATE SET m=CASE WHEN minute>=?4 THEN m+1 ELSE 1 END,minute=MAX(minute,?4),
        d=CASE WHEN day>=?5 THEN d+1 ELSE 1 END,day=MAX(day,?5)`,...args)
  };
}
export async function ready(db,now){
  return (await gate(db,"save",now).check.all()).results[0];
}
export async function decode(req,catalog){
  if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('Content-Type')||'') ||
      !req.body||req.headers.has('Content-Encoding')||Number(req.headers.get('Content-Length'))>1024)return;
  const reader=req.body.getReader(),data=new Uint8Array(1024);
  let n=0;
  for(;;){
    const {value,done}=await reader.read();
    if(done)break;
    if(n+value.length>1024){await reader.cancel();return;}
    data.set(value,n);n+=value.length;
  }
  const raw=new TextDecoder("utf-8",{fatal:true}).decode(data.subarray(0,n));
  const body=JSON.parse(raw);
  if(!body||typeof body.token!=="string"||!/^[a-f0-9]{64}$/.test(body.token)||
    raw.includes("\\")||(raw.match(/"\s*:/g)||[]).length!==Object.keys(body).length)return;
  if(body.action==="withdraw"&&Object.keys(body).length===2)return body;
  if(body.action!=="save"||Object.keys(body).length!==8||body.age14!==true||body.consent!==true||
     body.notice!==notice||typeof body.code!=="string"||!Object.hasOwn(catalog,body.code)||
     typeof body.id!=="string"||!Object.hasOwn(catalog[body.code].options,body.id)||
     body.digest!==catalog[body.code].digest)return;
  return body;
}
export async function apply(db,body,now){
  const issued=parseInt(body.token.slice(0,12),16);
  const until=issued+day-5*minute;
  if(issued>now+5*minute)return [400,"clock"];
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(body.token))),n=>n.toString(16).padStart(2,"0")).join("");
  const q=gate(db,body.action,now);
  if(body.action==="withdraw"){
    if(until<=now)await bind(db,"DELETE FROM feedback WHERE digest=?",hash).run();
    else {
      const [gone]=await db.batch([bind(db,`INSERT INTO feedback(digest,expires) SELECT ?6,?7 WHERE ?1<=?2 AND
        (${room} OR EXISTS(SELECT 1 FROM feedback WHERE digest=?6))
        ON CONFLICT(digest) DO UPDATE SET code=NULL,version=NULL,choice=NULL,notice=NULL,received=NULL,expires=?7
        RETURNING 1 AS gone`,...q.args,hash,until),q.charge]);
      if(!gone.results.length)return [429,"limited"];
    }
    return [200,{status:"removed"}];
  }
  if(until<=now){
    const existing=await bind(db,"SELECT expires FROM feedback WHERE digest=? AND code=? AND version=? AND choice=? AND notice=? AND expires>?",hash,body.code,body.digest,body.id,notice,now).first();
    return existing?[200,{status:"accepted",expires:existing.expires}]:[410,"expired"];
  }
  const [g,,row]=await db.batch([q.check,bind(db,`INSERT INTO feedback
    SELECT ?6,?7,?8,?9,?10,?11,?12 WHERE ${room} AND ${ok} ON CONFLICT(digest) DO NOTHING`,
    ...q.args,hash,body.code,body.digest,body.id,notice,now,now+30*day),
    bind(db,"SELECT expires FROM feedback WHERE digest=? AND code=? AND version=? AND choice=? AND notice=? AND expires>?",
      hash,body.code,body.digest,body.id,notice,now)]);
  if(row.results.length)return [200,{status:"accepted",expires:row.results[0].expires}];
  if(!g.results[0].healthy)return [503,"closed"];
  if(!g.results[0].available)return [429,"limited"];
  return [409,"conflict"];
}
export async function summary(db,catalog,now){
  const [g,rows]=await db.batch([gate(db,"save",now).check,
    bind(db,`SELECT code,version,choice,COUNT(*) AS n FROM feedback
      WHERE choice IS NOT NULL AND expires>? AND notice=? GROUP BY code,version,choice`,now,notice)]);
  if(!g.results[0].healthy)throw Error("maintenance");
  const map=new Map();
  let total=0,previous=0,none=0;
  for(const {code,version,choice,n} of rows.results){
    const item=catalog[code];
    if(!item||item.digest!==version||!Object.hasOwn(item.options,choice)){previous+=n;continue;}
    const row=map.get(code)??{name:item.name,code,version,total:0,none:0,questions:[]};
    row.total+=n;total+=n;
    if(choice==="none"){row.none+=n;none+=n;}
    else row.questions.push({id:choice,title:item.options[choice],n});
    map.set(code,row);
  }
  const companies=[...map.values()].sort((a,b)=>b.total-a.total||a.code.localeCompare(b.code));
  for(const c of companies)c.questions.sort((a,b)=>b.n-a.n||a.id.localeCompare(b.id));
  return {total,previous,none,companies,asOf:now,capacity:!!g.results[0].available};
}
