import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {randomBytes, generateKeyPairSync, sign} from "node:crypto";
import worker from "./worker.mjs";

const schema = readFileSync(new URL("./schema.sql", import.meta.url), "utf8");
const day = 86400000;
const site = "http://127.0.0.1:8383";
const external = "https://exercise.example";
const receipt = (ts = Date.now()) => ts.toString(16).padStart(12, "0") + randomBytes(26).toString("hex");
const submission = (choice = "volume") => ({
  action:"save", code:"snack", version:"v1", notice:"survey-v1", choice,
  consent:true, age14:true, token:receipt(), revision:1
});
const revoke = ({token}) => ({token, action:"withdraw"});

function fixture(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(schema);
  const DB = {
    prepare(sql) {
      return {bind(...params) {
        const statement = db.prepare(sql);
        return {run() { return {results:statement.all(...params)}; }};
      }};
    },
    batch(statements) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const rows = statements.map(s => s.run());
        db.exec("COMMIT");
        return rows;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    }
  };
  const ASSETS = {fetch(req) {
    assert.equal(req.headers.get("Authorization"), null);
    return new Response(req.url, {headers:{"Content-Security-Policy":"default-src 'none'"}});
  }};
  const env = {DB, ASSETS, SURVEY_ENABLED:"1", LOCAL_ADMIN_TOKEN:randomBytes(32).toString("hex")};
  const headers = {Authorization:"Bearer " + env.LOCAL_ADMIN_TOKEN};
  const fetch = (path, opts = {}, origin = site) => worker.fetch(new Request(origin + path, opts), env);
  const admin = () => fetch("/api/admin/summary", {headers});
  const post = (body, origin = site, extra = {}) => fetch("/api/survey", {
    method:"POST", headers:{"Content-Type":"application/json", Origin:origin, ...extra},
    body:typeof body === "string" ? body : JSON.stringify(body)
  }, origin);
  const rows = () => db.prepare("SELECT * FROM survey").all();
  const sweep = () => worker.scheduled({}, env);
  return {db, env, fetch, post, admin, rows, headers, sweep};
}

test("새 수합은 기본 꺼짐, 외부 호스트에서 환경값만으로 켤 수 없음", async t => {
  const {fetch, env, post, rows} = fixture(t);
  const record = submission();
  delete env.SURVEY_ENABLED;
  assert.equal((await (await fetch("/api/survey")).json()).enabled, false);
  assert.equal((await post(record)).status, 503);
  env.SURVEY_ENABLED = "1";
  for (const host of [external, "https://localhost.example"]) {
    assert.equal((await (await fetch("/api/survey", {}, host)).json()).enabled, false);
    assert.equal((await post(record, host)).status, 503);
    assert.equal((await post(revoke(record), host)).status, 200);
  }
  assert.equal(rows().length, 0);
});

test("동의·연령·문항·버전·출처·크기·중복 필드 검증, 메모와 추가 답 거절", async t => {
  const {post, rows} = fixture(t);
  const body = submission();
  for (const bad of [{notice:"older"}, {age14:false}, {consent:1}, {consent:false},
    {age14:undefined}, {choice:""}, {choice:null}, {choice:"seen"}, {choice:["price"]},
    {revision:0}, {version:"v2"}, {revision:1.2}, {token:"0"}, {code:"005930"},
    {token:receipt(Date.now()+600000)}, {comment:"memo"}, {amount:1}, {extra:{}}]) {
    assert.equal((await post({...body,...bad})).status, 400, JSON.stringify(Object.keys(bad)));
  }
  for (const raw of ["null", "{", "[]", " ".repeat(1025) + JSON.stringify(body),
    '{"consent":false,' + JSON.stringify(body).slice(1)]) assert.equal((await post(raw)).status, 400);
  assert.equal((await post(body, site, {Origin:external})).status, 403);
  assert.equal((await post(body, site, {"Content-Type":"text/plain"})).status, 400);
  assert.equal((await post({...revoke(body),choice:"price"})).status, 400);
  assert.equal(rows().length, 0);
});

test("같은 영수증은 한 건, 선택 수정과 없음 집계, 이전 수정 충돌, 철회 시 차감", async t => {
  const {post, rows, admin, fetch} = fixture(t);
  const a = submission(), b = submission("none");
  const first = await (await post(a)).json();
  assert.equal(first.status, "accepted");
  assert.deepEqual(await (await post(a)).json(), first);
  assert.equal((await post({...a,choice:"price"})).status, 409);
  assert.equal((await post({...a,revision:3})).status, 409);
  assert.equal((await post({...submission(),revision:2})).status, 409);
  assert.equal((await post(b)).status, 200);
  const before = await (await admin()).json();
  assert.equal(before.total, 2);
  assert.deepEqual(before.counts, {volume:1,price:0,none:1});
  const edited = {...a,choice:"price",revision:2};
  assert.deepEqual(await (await post(edited)).json(), {...first,revision:2});
  assert.equal((await post(a)).status, 409);
  const after = await (await admin()).json();
  assert.deepEqual(after.counts, {volume:0,price:1,none:1});
  assert.equal(after.total, 2);
  assert.equal(rows().length, 2);
  const row = rows().find(r => r.choice === "price");
  assert.equal(row.expires - row.received, 30*day);
  assert.equal(row.notice,"survey-v1");
  assert.equal(row.scope,"difficulty");
  assert.equal(JSON.stringify(rows()).includes(a.token), false);
  assert.equal(JSON.stringify(after).includes(row.digest), false);
  assert.deepEqual(Object.keys(after).sort(), ["asOf","code","counts","days","enabled","notice","total","version"]);
  assert.equal((await (await fetch("/api/survey")).json()).counts, undefined);
  assert.deepEqual(await (await post(revoke(a))).json(), {status:"removed"});
  assert.equal((await (await admin()).json()).total, 1);
  assert.deepEqual((await (await admin()).json()).counts, {volume:0,price:0,none:1});
  assert.equal((await post(edited)).status, 409);
});

test("먼저 도착한 철회, 중단 후 철회, 만료 뒤 늦은 재시도가 내용을 되살리지 않음", async t => {
  const {env, post, rows, sweep, admin} = fixture(t);
  t.mock.timers.enable({apis:["Date"], now:Date.now()});
  const a = submission(), b = submission("none");
  assert.equal((await post(revoke(a))).status, 200);
  assert.equal((await post(a)).status, 409);
  assert.equal((await post(b)).status, 200);
  env.SURVEY_ENABLED = "0";
  assert.equal((await post(revoke(b))).status, 200);
  const until = rows()[0].expires;
  assert.ok(until <= Date.now()+day);
  t.mock.timers.tick(600000);
  assert.equal((await post(revoke(a))).status, 200);
  assert.equal(rows()[0].expires, until);
  assert.equal((await (await admin()).json()).total, 0);
  for (const row of rows()) {
    assert.deepEqual(Object.keys(row).filter(k => row[k] !== null), ["digest","expires"]);
  }
  t.mock.timers.tick(day);
  await sweep();
  assert.equal(rows().length, 0);
  env.SURVEY_ENABLED = "1";
  assert.equal((await post(a)).status, 409);
  assert.equal((await post(b)).status, 409);
});

test("30일 경계, 늦은 정리 시 수합과 조회 중지, 철회 유지, 수정으로 연장 불가", async t => {
  const {post, rows, admin, sweep, fetch} = fixture(t);
  t.mock.timers.enable({apis:["Date"], now:Date.now()});
  const a = submission(), b = submission();
  const {expiresAt} = await (await post(a)).json();
  await post(b);
  t.mock.timers.tick(30*day-1);
  assert.equal((await post(submission())).status, 503);
  assert.equal((await admin()).status, 503);
  assert.equal((await (await fetch("/api/survey")).json()).enabled, false);
  assert.equal((await post(revoke(b))).status, 200);
  assert.equal(rows().length, 1);
  await sweep();
  const edit = {...a,revision:2,choice:"none"};
  assert.equal((await (await post(edit)).json()).expiresAt, expiresAt);
  t.mock.timers.tick(1);
  assert.equal((await (await admin()).json()).total, 0);
  assert.equal((await post(edit)).status, 409);
  await sweep();
  assert.equal(rows().length, 0);
  assert.equal((await post(a)).status, 409);
});

test("분·일 한도, 다음 구간 재개, 과부하 때도 접수된 응답 철회 우선", async t => {
  const {db, post, rows, sweep} = fixture(t);
  t.mock.timers.enable({apis:["Date"], now:Date.now()});
  const a = submission();
  for (let i = 0; i < 30; i++) assert.equal((await post(a)).status, 200);
  assert.equal((await post(submission())).status, 429);
  t.mock.timers.tick(60000);
  assert.equal((await post(a)).status, 200);
  db.exec("UPDATE budget SET day_count=500");
  assert.equal((await post(submission())).status, 429);
  for (let i=0; i<30; i++) assert.equal((await post(revoke(submission()))).status, 200);
  assert.equal((await post(revoke(submission()))).status, 429);
  assert.equal((await post(revoke(a))).status, 200);
  assert.equal(rows().filter(r => r.choice).length, 0);
  t.mock.timers.tick(day);
  await sweep();
  assert.equal((await post(submission())).status, 200);
});

test("원문 경로·정적 우회 차단, 화면·스크립트·집계 인증, 로컬 자격증명 외부 무효", async t => {
  const {fetch, headers} = fixture(t);
  for (const path of ["/admin/","/admin/admin.js","/admin/admin.css","/api/admin/summary"]) {
    assert.equal((await fetch(path)).status, 401);
    assert.equal((await fetch(path, {headers}, external)).status, 401);
    const result = await fetch(path, {headers});
    assert.equal(result.status, 200);
    assert.match(result.headers.get("Cache-Control"), /no-store/);
  }
  for (const path of ["/api/admin/raw", "/admin/index.html", "/admin", "/%61dmin/",
    "/admin//admin.js", "/admin/?t=x", "/api/survey?token=x", "/schema.sql", "/worker.mjs"]) {
    assert.equal((await fetch(path, {headers})).status, 404);
  }
  assert.equal((await fetch("/api/survey", {method:"OPTIONS"})).status, 405);
  assert.equal((await fetch("/")).headers.get("Content-Security-Policy"),"default-src 'none'");
  assert.equal(await (await fetch("/?source=example")).text(), site + "/");
});

test("Access 서명·계정·발급자·대상·만료 검증, 인증서 조회는 가상 응답으로 격리", async t => {
  const {fetch:visit, env} = fixture(t);
  const {publicKey, privateKey} = generateKeyPairSync("rsa", {modulusLength:2048});
  const kid = "demo";
  const issuer = "https://demo.cloudflareaccess.com";
  const now = Math.floor(Date.now()/1000);
  Object.assign(env, {ACCESS_TEAM:"demo", ACCESS_AUD:"report", ACCESS_EMAILS:"admin@example.invalid"});
  t.mock.method(globalThis, "fetch", async url => {
    assert.equal(url, issuer + "/cdn-cgi/access/certs");
    return Response.json({keys:[{...publicKey.export({format:"jwk"}),kid}]});
  });
  const encoded = value => Buffer.from(JSON.stringify(value)).toString("base64url");
  const visitAdmin = (claims, corrupt = false) => {
    const payload = encoded({alg:"RS256", kid}) + "." + encoded({
      iss:issuer, aud:["report"], sub:"operator", email:env.ACCESS_EMAILS, type:"app",
      iat:now-20, exp:now+1200, ...claims
    });
    const signature = sign("RSA-SHA256", Buffer.from(payload), privateKey);
    if (corrupt) signature[0] ^= 1;
    const headers = {"Cf-Access-Jwt-Assertion":payload+"."+signature.toString("base64url")};
    return visit("/api/admin/summary",{headers},external);
  };
  assert.equal((await visitAdmin({})).status, 200);
  assert.equal((await visitAdmin({},true)).status, 401);
  for (const claims of [{iss:"wrong"}, {aud:["other"]}, {exp:now}, {email:"other@example.invalid"},
    {nbf:now+120}, {iat:now+120}, {type:"service"}]) assert.equal((await visitAdmin(claims)).status, 401);
});

test("DB 장애를 성공·0건으로 표시하지 않으며 SQL 세부 내용은 숨김", async t => {
  const {post, db, admin} = fixture(t);
  db.exec("DROP TABLE survey");
  for (const response of [await post(submission()), await admin(), await post(revoke(submission()))]) {
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {error:"unavailable"});
  }
});

test("정리와 수합의 중간 실패 시 만료 확인 시각과 내용 모두 원복", async t => {
  const {db, post, rows, sweep} = fixture(t);
  t.mock.timers.enable({apis:["Date"], now:Date.now()});
  const a = submission();
  db.exec("CREATE TRIGGER fail_budget BEFORE INSERT ON budget BEGIN SELECT RAISE(ABORT, 'fixture'); END");
  assert.equal((await post(a)).status, 503);
  assert.equal(rows().length, 0);
  db.exec("DROP TRIGGER fail_budget");
  assert.equal((await post(a)).status, 200);
  const previous = db.prepare("SELECT last_sweep FROM maintenance").get();
  t.mock.timers.tick(30*day);
  db.exec("CREATE TRIGGER stop_sweep BEFORE UPDATE ON maintenance BEGIN SELECT RAISE(ABORT, 'fixture'); END");
  await assert.rejects(sweep());
  assert.deepEqual(db.prepare("SELECT last_sweep FROM maintenance").get(),previous);
  assert.equal(rows().length, 1);
  db.exec("DROP TRIGGER stop_sweep");
  await sweep();
  assert.equal(rows().length, 0);
});
