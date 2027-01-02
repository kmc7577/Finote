// Access must also protect both admin prefixes at the edge. Never trust an email header.
export function loopback(url) {
  return ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
}

const utf8 = new TextEncoder();
export async function digest(value) {
  const data = await crypto.subtle.digest("SHA-256", utf8.encode(value));
  return Array.from(new Uint8Array(data), b => b.toString(16).padStart(2, "0")).join("");
}

function bytes(part) {
  if (!/^[a-zA-Z0-9_-]+$/.test(part)) throw Error("invalid encoding");
  return Uint8Array.from(atob(part.replace(/-/g, "+").replace(/_/g, "/")), ch => ch.charCodeAt(0));
}

function decode(part) {
  return JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(bytes(part)));
}

async function accessJwt(jwt, env) {
  const team = env.ACCESS_TEAM;
  const aud = env.ACCESS_AUD;
  const emails = env.ACCESS_EMAILS?.split(",").map(email => email.trim().toLowerCase()).filter(Boolean);
  if (!jwt || jwt.length > 16384 || !team || !/^[a-z0-9-]{1,63}$/.test(team) ||
      !aud || !emails?.length) return false;

  const issuer = "https://" + team + ".cloudflareaccess.com";
  const parts = jwt.split(".");
  if (parts.length !== 3) return false;
  const {alg, kid} = decode(parts[0]);
  const claims = decode(parts[1]);
  const now = Math.floor(Date.now() / 1000);
  if (alg !== "RS256" || !kid || typeof kid !== "string" ||
      claims.iss !== issuer || claims.type !== "app" || !claims.sub ||
      !Array.isArray(claims.aud) || !claims.aud.includes(aud) ||
      !Number.isInteger(claims.exp) || claims.exp <= now ||
      !Number.isInteger(claims.iat) || claims.iat > now ||
      (claims.nbf !== undefined && (!Number.isInteger(claims.nbf) || claims.nbf > now)) ||
      typeof claims.email !== "string" || !emails.includes(claims.email.toLowerCase())) return false;

  // The key source is fixed by server configuration and never by the incoming JWT.
  const res = await fetch(issuer + "/cdn-cgi/access/certs", {
    redirect:"error", cf:{cacheEverything:true, cacheTtl:300}
  });
  if (!res.ok) return false;
  const jwk = (await res.json()).keys.find(k => k.kid === kid && k.kty === "RSA");
  if (!jwk) return false;
  const algorithm = "RSASSA-PKCS1-v1_5";
  const key = await crypto.subtle.importKey("jwk", jwk, {name:algorithm, hash:"SHA-256"}, false, ["verify"]);
  return crypto.subtle.verify(algorithm, key, bytes(parts[2]), utf8.encode(parts[0] + "." + parts[1]));
}

export async function authorized(request, env, url) {
  if (loopback(url)) {
    const secret = env.LOCAL_ADMIN_TOKEN;
    const header = request.headers.get("Authorization");
    if (!secret || !/^[a-f0-9]{64}$/.test(secret) || !/^Bearer [a-f0-9]{64}$/.test(header)) return false;
    return await digest(secret) === await digest(header.slice(7));
  }
  if (url.protocol !== "https:") return false;
  try {
    return await accessJwt(request.headers.get("Cf-Access-Jwt-Assertion"), env);
  } catch {
    return false;
  }
}
