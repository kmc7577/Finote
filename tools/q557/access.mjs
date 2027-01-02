// Cloudflare Access must also cover both admin paths at the edge.
const bytes=s=>Uint8Array.from(atob(s.replaceAll("-","+").replaceAll("_","/")),c=>c.charCodeAt(0));
const unpack=s=>JSON.parse(new TextDecoder().decode(bytes(s)));
export async function authorized(request,env,get=fetch){
  try{
    const u=new URL(request.url);
    if(["localhost","127.0.0.1"].includes(u.hostname)){
      return /^[a-f0-9]{64}$/.test(env.LOCAL_ADMIN_KEY??"")&&
        request.headers.get("Authorization")==="Bearer "+env.LOCAL_ADMIN_KEY;
    }
    if(u.protocol!=="https:"||env.PUBLIC_ORIGIN!==u.origin||!env.ACCESS_EMAIL||!env.ACCESS_AUD||
      !/^[a-z0-9][a-z0-9-]{0,61}$/.test(env.ACCESS_TEAM??""))return false;
    const jwt=request.headers.get("Cf-Access-Jwt-Assertion");
    if(!jwt||jwt.length>8192||jwt.split(".").length!==3)return false;
    const [a,b,c]=jwt.split(".");
    const head=unpack(a),claims=unpack(b);
    const issuer="https://"+env.ACCESS_TEAM+".cloudflareaccess.com";
    const now=Date.now()/1000;
    if(head.alg!=="RS256"||typeof head.kid!=="string"||!head.kid||claims.iss!==issuer||
      ![claims.aud].flat().includes(env.ACCESS_AUD)||!Number.isSafeInteger(claims.exp)||claims.exp<=now||
      !Number.isSafeInteger(claims.iat)||claims.iat>now+30||
      (claims.nbf!=null&&(!Number.isSafeInteger(claims.nbf)||claims.nbf>now))||
      !claims.sub||typeof claims.email!=="string"||claims.email.toLowerCase()!==env.ACCESS_EMAIL.toLowerCase())return false;
    // Older Workers compatibility dates reject redirect:"error" at Request construction.
    // Never follow Location, and accept only a 200 response from the configured issuer.
    const res=await get(issuer+"/cdn-cgi/access/certs",{redirect:"manual",signal:AbortSignal.timeout(4000)});
    if(res.status!==200||res.redirected)return false;
    const jwk=(await res.json()).keys.find(k=>k.kid===head.kid&&k.kty==="RSA");
    if(!jwk)return false;
    const alg="RSASSA-PKCS1-v1_5";
    const key=await crypto.subtle.importKey("jwk",jwk,{name:alg,hash:"SHA-256"},false,["verify"]);
    return crypto.subtle.verify(alg,key,bytes(c),new TextEncoder().encode(a+"."+b));
  }catch{return false;}
}
