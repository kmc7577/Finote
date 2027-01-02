// Compare two local builds, changing one active answer at a time.
// Other answers stay at index 2 (유지). Both builds use default peer weights.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const dirs = process.argv.slice(2);
if (dirs.length !== 2) {
  console.error("Usage: node tools/q598/parity.cjs <baseline-engine-dir> <candidate-engine-dir>");
  process.exit(2);
}
let catalog;
try {
  catalog=JSON.parse(fs.readFileSync(path.resolve(__dirname,"../../landing/lib/active-catalog.json"),"utf8"));
} catch (e) {
  console.error("Cannot read active company catalog",e.message);
  process.exit(2);
}
const ids = ["pbr","per","per-normal","peg","ev-ebitda","ev-ebit","ev-sales","psr",
  "dcf","fcfe","reverse-dcf","rim","ddm","sotp","nav","pffo"];
const questions = Object.values(catalog).reduce((n,c)=>n+c.questions,0);
const target = {companies:200, questions, scenarios:questions*7, methods:questions*7*ids.length};
const checked = {companies:0, questions:0, scenarios:0, methods:0};
let differences=0, errors=0, missing=0, numericPairs=0;
function problem(where,e) {
  if (e.code==="ENOENT") missing++;
  if (++errors<=10) console.error(where,e.message);
}
function compare(key,left,right,fields) {
  const changed=fields.filter(k=>left[k]!==right[k]);
  if (changed.length && ++differences<=10)
    console.error(key,changed.map(k=>k+" "+left[k]+" -> "+right[k]).join(", "));
}
const read=(dir,file)=>fs.readFileSync(path.join(dir,file),"utf8");
function engine(dir) {
  const core=new vm.Script(read(dir,"projection-core.js"));
  return (code,digest)=>{
    const input=JSON.parse(read(dir,"studies/"+code+"-"+digest+".json"));
    if (input.code!==code || input.inputDigest!==digest) throw Error(dir+" input mismatch");
    const active=input.questions.filter(q=>q.active).map(q=>q.id);
    let output;
    const cx=vm.createContext({console,URL,structuredClone,self:{postMessage:r=>{output=r;}},
      importScripts(file) {
        if (file!=="../projection-core.js") throw Error("Unexpected script "+file);
        core.runInContext(cx);
      }});
    vm.runInContext(read(dir,"company/"+code+".js"),cx);
    let first=true;
    return {active,run(answers){
      output=null;
      cx.self.onmessage({data:{input:first?input:undefined,answers,choice:"default"}});
      first=false;
      if (!output || output.error) throw Error(dir+" "+(output?.error||"no response"));
      const byId=new Map(output.methods.map(m=>[m.id,m]));
      if (output.methods.length!==ids.length || ids.some(id=>!byId.has(id)))
        throw Error(dir+" missing, duplicate or unexpected method");
      return {report:output.report,byId};
    }};
  };
}
function verify(code,{digest,questions},open) {
  const [before,after]=open.map(start=>start(code,digest));
  const active=before.active;
  if (!questions || new Set(active).size!==questions || active.length!==questions ||
      JSON.stringify(active)!==JSON.stringify(after.active)) throw Error("active question IDs mismatch");
  const held=Object.fromEntries(active.map(q=>[q,2]));
  for (const q of active) {
    for (let index=0;index<7;index++) {
      const key=[code,q,index].join("/");
      const [a,b]=[before,after].map(s=>s.run({...held,[q]:index}));
      for (const {report} of [a,b]) {
        if (report.answers[q]?.index!==index) throw Error(key+" answer not applied");
      }
      compare(key+"/answer",a.report.answers[q],b.report.answers[q],["status","pct"]);
      compare(key+"/forecast",a.report,b.report,["salesWon","opWon","pretaxWon","netWon","parentWon","commonWon","eps","bps","method"]);
      compare(key+"/headline",a.report.valuation,b.report.valuation,["value","unit"]);
      for (const id of ids) {
        const x=a.byId.get(id), y=b.byId.get(id);
        for (const m of [x,y]) if (m.value!==null && !Number.isFinite(m.value))
          throw Error(key+"/"+id+" invalid value");
        compare(key+"/"+id,x,y,["value","unit","state","ready","usable"]);
        if (Number.isFinite(x.value) && Number.isFinite(y.value)) numericPairs++;
        checked.methods++;
      }
      checked.scenarios++;
    }
    checked.questions++;
  }
  checked.companies++;
}
try {
  const open=dirs.map(engine);
  for (const [code,entry] of Object.entries(catalog)) {
    try { verify(code,entry,open); } catch(e) { problem(code,e); }
  }
} catch(e) { problem("engine",e); }
const complete=Object.keys(catalog).length===target.companies && Object.keys(target).every(k=>target[k]===checked[k]);
console.log(JSON.stringify({target,checked,numericPairs,differences,errors,missing,complete}));
if (!complete || errors || differences) process.exitCode=1;
