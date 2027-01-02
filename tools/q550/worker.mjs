import {authorized, digest, loopback} from "./access.mjs";

const survey = {code:"snack", version:"v1", notice:"survey-v1", days:30};
const choices = ["volume", "price", "none"];
const DAY = 86400000, MINUTE = 60000, SWEEP_GRACE = 120 * MINUTE;
const MAX_BODY = 1024;
const publicFiles = new Set(["/", "/privacy/", "/404.html", "/practice.js", "/site.css", "/boat.svg", "/sail.svg", "/survey.js"]);
const privateFiles = new Set(["/admin/", "/admin/admin.js", "/admin/admin.css"]);

function reply(status, data) {
  return Response.json(typeof data === "string" ? {error:data} : data, {
    status, headers:{
      "Cache-Control":"private, no-store", "Referrer-Policy":"no-referrer",
      "X-Content-Type-Options":"nosniff", "X-Frame-Options":"DENY",
      "Cross-Origin-Resource-Policy":"same-origin", "X-Robots-Tag":"noindex, nofollow",
      "Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
    }
  });
}

async function readBody(request) {
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get("Content-Type")) ||
      request.headers.has("Content-Encoding") || !request.body ||
      Number(request.headers.get("Content-Length")) > MAX_BODY) return null;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(MAX_BODY);
  let size = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    if (size + value.length > MAX_BODY) {
      await reader.cancel();
      return null;
    }
    bytes.set(value, size);
    size += value.length;
  }
  const raw = new TextDecoder("utf-8", {fatal:true}).decode(bytes.subarray(0, size));
  const body = JSON.parse(raw);
  // This protocol only accepts flat ASCII fields, with no embedded colons or escapes.
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      raw.includes("\\") || raw.split(":").length - 1 !== Object.keys(body).length ||
      typeof body.token !== "string" || !/^[a-f0-9]{64}$/.test(body.token)) return null;
  if (body.action === "withdraw" && Object.keys(body).length === 2) return body;
  if (body.action !== "save" || Object.keys(body).length !== 9 || body.consent !== true ||
      body.age14 !== true || body.code !== survey.code || body.version !== survey.version ||
      body.notice !== survey.notice || !choices.includes(body.choice) ||
      !Number.isSafeInteger(body.revision) || body.revision < 1) return null;
  return body;
}

// Check and charge in the same D1 batch as the mutation. No per-user counters.
// Separate lanes ensure heavy submission traffic never consumes the withdrawal allowance.
const room = `NOT EXISTS (SELECT 1 FROM budget WHERE lane = ?1 AND
  ((minute >= ?2 AND short_count >= 30) OR (day >= ?3 AND day_count >= 500)))`;
function limits(db, lane, now) {
  const args = [lane, Math.floor(now / MINUTE), Math.floor(now / DAY)];
  return {
    args,
    check:db.prepare(`SELECT ${room} AS available,
      EXISTS(SELECT 1 FROM maintenance WHERE last_sweep BETWEEN ?4 AND ?5) AS healthy`)
      .bind(...args, now - SWEEP_GRACE, now + MINUTE),
    charge:db.prepare(`INSERT INTO budget SELECT ?1, ?2, 1, ?3, 1 WHERE ${room}
      ON CONFLICT(lane) DO UPDATE SET
      short_count = CASE WHEN minute >= ?2 THEN short_count + 1 ELSE 1 END,
      minute = MAX(minute, ?2),
      day_count = CASE WHEN day >= ?3 THEN day_count + 1 ELSE 1 END,
      day = MAX(day, ?3)`).bind(...args)
  };
}

// Save only during local rehearsal. Changing the collection flag alone cannot open a public receiver.
function permitted(env, url) {
  return loopback(url) && env.SURVEY_ENABLED === "1";
}

async function save(db, body, hash, now, fresh) {
  const quota = limits(db, "save", now);
  const [gate, saved] = await db.batch([
    quota.check,
    db.prepare(`INSERT INTO survey (digest, code, version, notice, scope, choice, revision, received, expires)
      SELECT ?4, ?5, ?6, ?7, 'difficulty', ?8, ?9, ?10, ?11
      WHERE ${room} AND EXISTS(SELECT 1 FROM maintenance WHERE last_sweep BETWEEN ?12 AND ?13)
      AND ((?9 = 1 AND ?14 = 1) OR EXISTS(SELECT 1 FROM survey WHERE digest = ?4))
      ON CONFLICT(digest) DO UPDATE SET choice = excluded.choice, revision = excluded.revision
      WHERE survey.code = ?5 AND survey.version = ?6 AND survey.notice = ?7 AND survey.expires > ?10
      AND ((survey.revision = ?9 AND survey.choice = ?8) OR survey.revision + 1 = ?9)
      RETURNING revision, expires AS expiresAt`)
      .bind(...quota.args, hash, survey.code, survey.version, survey.notice, body.choice, body.revision,
        now, now + survey.days * DAY, now - SWEEP_GRACE, now + MINUTE, Number(fresh)),
    quota.charge
  ]);
  if (!gate.results[0].healthy) return reply(503, "unavailable");
  if (!gate.results[0].available) return reply(429, "limited");
  if (!saved.results.length) return reply(409, "conflict");
  return reply(200, {status:"accepted", ...saved.results[0]});
}

async function withdraw(db, hash, now, until, local) {
  if (until <= now) {
    // Once initial submission is impossible, no replay marker is needed.
    await db.prepare("DELETE FROM survey WHERE digest = ?").bind(hash).run();
  } else if (!local) {
    // A closed external host cannot create records or erase an active replay barrier.
    await db.prepare(`UPDATE survey SET code=NULL, version=NULL, notice=NULL, scope=NULL,
      choice=NULL, revision=NULL, received=NULL, expires=? WHERE digest=?`).bind(until, hash).run();
  } else {
    const quota = limits(db, "withdraw", now);
    const [removed] = await db.batch([
      db.prepare(`INSERT INTO survey (digest, expires)
        SELECT ?4, ?5 WHERE ${room} OR EXISTS(SELECT 1 FROM survey WHERE digest = ?4)
        ON CONFLICT(digest) DO UPDATE SET code=NULL, version=NULL, notice=NULL, scope=NULL,
          choice=NULL, revision=NULL, received=NULL, expires=excluded.expires
        RETURNING 1 AS removed`).bind(...quota.args, hash, until),
      quota.charge
    ]);
    if (!removed.results.length) return reply(429, "limited");
  }
  return reply(200, {status:"removed"});
}

async function receive(request, env, url) {
  if (request.headers.get("Origin") !== url.origin) return reply(403, "forbidden");
  const body = await readBody(request).catch(() => null);
  if (!body) return reply(400, "invalid");
  if (body.action === "save" && !permitted(env, url)) return reply(503, "closed");
  const hash = await digest(body.token);
  const now = Date.now();
  // First 6 bytes are the device clock, followed by 26 random bytes.
  // Five minutes of clock tolerance are included within the 24-hour replay window.
  const issued = parseInt(body.token.slice(0, 12), 16);
  if (issued > now + 5 * MINUTE) return reply(400, "invalid");
  const until = issued + DAY - 5 * MINUTE;
  if (body.action === "withdraw") return withdraw(env.DB, hash, now, until, loopback(url));
  return save(env.DB, body, hash, now, until > now);
}

async function report(env, url, admin) {
  const open = permitted(env, url);
  if (!admin && !open) return reply(200, {...survey, enabled:false});
  const asOf = Date.now();
  const quota = limits(env.DB, "save", asOf);
  const [gate, grouped] = await env.DB.batch(admin ? [
    quota.check,
    env.DB.prepare(`SELECT choice, COUNT(*) AS n FROM survey
      WHERE code=? AND version=? AND notice=? AND expires>? GROUP BY choice`)
      .bind(survey.code, survey.version, survey.notice, asOf)
  ] : [quota.check]);
  const {healthy, available} = gate.results[0];
  const info = {...survey, enabled:Boolean(open && healthy && available)};
  if (!admin) return reply(200, info);
  if (!healthy) return reply(503, "unavailable");
  const counts = Object.fromEntries(choices.map(id => [id, 0]));
  let total = 0;
  for (const {choice, n} of grouped.results) {
    if (!choices.includes(choice)) return reply(503, "unavailable");
    counts[choice] = n;
    total += n;
  }
  return reply(200, {...info, asOf, total, counts});
}

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const summary = path === "/api/admin/summary";
  const admin = summary || privateFiles.has(path);
  if (url.search && !publicFiles.has(path)) return reply(404, "missing");
  url.search = "";
  url.hash = "";
  if (request.method === "POST" && path === "/api/survey") return receive(request, env, url);
  if (request.method !== "GET" && request.method !== "HEAD") return reply(405, "method");
  if (admin && !await authorized(request, env, url)) return reply(401, "unauthorized");
  if (summary || path === "/api/survey") {
    if (request.method !== "GET") return reply(405, "method");
    return report(env, url, summary);
  }
  if (!publicFiles.has(path) && !admin) return reply(404, "missing");
  // Forward canonical paths only and strip access credentials before fetching assets.
  const asset = await env.ASSETS.fetch(new Request(url.href, {method:request.method}));
  if (!admin) return asset;
  const response = new Response(asset.body, asset);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Cross-Origin-Resource-Policy", "same-origin");
  return response;
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch {
      return reply(503, "unavailable");
    }
  },
  async scheduled(_event, env) {
    const now = Date.now();
    // D1 rolls back the heartbeat too if deletion fails.
    await env.DB.batch([
      env.DB.prepare("DELETE FROM survey WHERE expires <= ?").bind(now),
      env.DB.prepare("UPDATE maintenance SET last_sweep = ? WHERE id = 1").bind(now)
    ]);
  }
};
