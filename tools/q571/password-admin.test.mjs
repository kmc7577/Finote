import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {passwordAdmin} from './password-admin.mjs';
const origin='https://example.test.workers.dev',build='1'.repeat(64);
function setup(catalog={}){
  const sql=new DatabaseSync(':memory:');
  for(const file of ['../q557/schema.sql','password-admin.sql'])
    sql.exec(readFileSync(new URL(file,import.meta.url),'utf8'));
  const DB={
    prepare(q){return {bind(...values){
      const stmt=sql.prepare(q);
      const args=q.includes('?1')?[Object.fromEntries(values.map((v,i)=>['?'+(i+1),v]))]:values;
      return {first:()=>stmt.get(...args),run:()=>stmt.run(...args),all:()=>({results:stmt.all(...args)})};
    }}},
    batch(items){
      sql.exec('BEGIN');
      try{const results=items.map(i=>i.all());sql.exec('COMMIT');return results;}
      catch(e){sql.exec('ROLLBACK');throw e;}
    }
  };
  const limit={limit:async()=>({success:true})};
  const env={PUBLIC_ORIGIN:origin,BUILD_REVIEW:build,BUILD_HASH:build,HOST_ROLE:'admin',STAGE:'guest200',RELEASE:'reviewed',
    DB,ADMIN_LOGIN_LIMIT:limit,BUDGET:limit,NARU_ADMIN_PASSWORD:crypto.randomUUID()};
  const worker=passwordAdmin(catalog,build,true);
  const request=(path,cookie='',form,source=origin)=>worker.fetch(new Request(origin+path,{
    method:form?'POST':'GET',headers:{origin:source,cookie},body:form
  }),env);
  const login=(password=env.NARU_ADMIN_PASSWORD,source)=>request('/admin/login','',new URLSearchParams({password}),source);
  return {request,login,env,sql};
}
test('admin authentication fails closed and throttles login requests',async()=>{
  const {request,env,login}=setup();
  assert.match(await (await request('/admin/')).text(),/관리자 비밀번호/);
  assert.equal((await request('/api/admin/summary')).status,401);
  assert.equal((await request('/admin/summary.js')).status,401);
  assert.equal((await login('wrong')).status,401);
  assert.equal((await login(undefined,'https://other.invalid')).status,403);
  env.ADMIN_LOGIN_LIMIT={limit:async()=>({success:false})};
  assert.equal((await login()).status,429);
  delete env.NARU_ADMIN_PASSWORD;
  assert.equal((await request('/admin/')).status,503);
});
test('admin login, protected aggregate, logout, expiry and credential rotation',async()=>{
  const {request,login,env,sql}=setup();
  const enter=async()=>{
    const r=await login();
    assert.equal(r.status,303);
    const cookie=r.headers.get('set-cookie');
    assert.match(cookie,/Secure; HttpOnly; SameSite=Strict/);
    return cookie.split(';')[0];
  };
  const api=token=>request('/api/admin/summary',token);
  const cookie=await enter();
  assert.match(await (await request('/admin/',cookie)).text(),/로그아웃/);
  assert.equal((await (await api(cookie)).json()).total,0);
  assert.equal((await request('/admin/logout',cookie,new URLSearchParams())).status,303);
  assert.equal((await api(cookie)).status,401);
  const second=await enter();
  sql.exec('UPDATE naru_admin_sessions SET expires=1');
  assert.equal((await api(second)).status,401);
  const third=await enter();
  env.NARU_ADMIN_PASSWORD=crypto.randomUUID();
  assert.equal((await api(third)).status,401);
});

test('global limit survives multiple requests and expires, successful logins cost no slot',async()=>{
  const {login,env,sql}=setup();
  env.NARU_ADMIN_PASSWORD=crypto.randomUUID().slice(0,11);
  assert.equal((await login()).status,503);
  env.NARU_ADMIN_PASSWORD=crypto.randomUUID().slice(0,12);
  assert.equal((await login()).status,303);
  for(let i=0;i<5;i++)assert.equal((await login('invalid')).status,401);
  assert.equal((await login()).status,429);
  sql.exec('UPDATE naru_admin_attempts SET expires=1');
  assert.equal((await login()).status,303);
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM naru_admin_attempts').get().n,0);
});

test("Pages and password admin share two independent counts through an isolated database",async()=>{
  const {createPages}=await import("./pages.mjs");
  const {service}=await import("./service.mjs");
  const digest="a".repeat(16),code="271560";
  const catalog={[code]:{name:"오리온",digest,options:{item:"질문",none:"없음"}}};
  const {request,login,env}=setup(catalog);
  const site="https://naru-ur-analyst.pages.dev";
  const backend=service(catalog,build,true);
  const shared={PUBLIC_ORIGIN:site,BUILD_REVIEW:build,RELEASE:"reviewed",SURVEY_ENABLED:"1"};
  const serviceEnv={...shared,DB:env.DB,BUDGET:env.BUDGET,STAGE:"pages-feedback",
    ACCESS_AUD:"test",ACCESS_TEAM:"test",ACCESS_EMAIL:"test@example.org"};
  const app=createPages(catalog,false,build,true);
  const pagesEnv={...shared,STAGE:"public-pages",ASSETS:{},SURVEYS:{fetch:r=>backend.fetch(r,serviceEnv)}};
  const send=body=>app.fetch(new Request(site+"/api/guest/v1",body?{method:"POST",body:JSON.stringify(body),
    headers:{Origin:site,"Content-Type":"application/json"}}:{}),pagesEnv);
  const {notice,open,now}=await (await send()).json();
  assert.equal(notice,"survey-5");
  assert.equal(open,true);
  for(const [i,id] of ["item","none","understand:clear"].entries()){
    const token=now.toString(16).padStart(12,"0")+String(i).padStart(52,"0");
    assert.equal((await send({action:"save",digest,code,notice,token,id})).status,200);
  }
  assert.equal((await request("/api/admin/summary")).status,401);
  const cookie=(await login()).headers.get("set-cookie").split(";")[0];
  const data=await (await request("/api/admin/summary",cookie)).json();
  assert.deepEqual([data.total,data.none,data.comprehension.total],[2,1,1]);
  assert.equal(data.companies[0].comprehension.options[0].n,1);
  assert(!JSON.stringify(data).includes("token"));
});
