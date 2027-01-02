// Produces a private *offline* build. No account identifiers, secrets or publishing.
import {execFileSync} from "node:child_process";
import {readFileSync,writeFileSync,copyFileSync,mkdirSync,renameSync,unlinkSync} from "node:fs";
import {join,resolve} from "node:path";
import {strict as assert} from "node:assert";
import {make} from "../q557/catalog.mjs";
assert(process.argv[2] && process.env.NEXT_PUBLIC_NARU_GUEST==="1" &&
  process.env.NEXT_PUBLIC_NARU_PRIVATE==="1","Private guest build required");
assert(readFileSync("landing/out/privacy/index.html","utf8").includes("비공개 테스트에는 Cloudflare"));
const dir=resolve(process.argv[2]);
execFileSync(process.execPath,["tools/q557/prepare.mjs",dir],{stdio:"inherit"});
for(const sub of ["q557","q566"])mkdirSync(join(dir,sub));
for(const name of ["access","dashboard","worker","service"])
  renameSync(join(dir,name+".mjs"),join(dir,"q557",name+".mjs"));
copyFileSync("tools/q566/private.mjs",join(dir,"q566/private.mjs"));
const write=(file,data)=>writeFileSync(join(dir,file),data,{mode:0o600});
write("entry.mjs",'import {privateSite} from "./q566/private.mjs";export default privateSite('+JSON.stringify(make())+');');
const config=JSON.parse(readFileSync(join(dir,"wrangler.json"),"utf8"));
unlinkSync(join(dir,"wrangler.json"));
config.name="naru-private-offline";
config.vars={STAGE:"private200",SURVEY_ENABLED:"0",RELEASE:"closed"};
assert(config.assets.run_worker_first===true && !config.workers_dev && !config.preview_urls);
write("wrangler.example.json",JSON.stringify(config,null,2));
