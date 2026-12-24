// Q5.2 supplementary numeric scenario sweep. Run from the checkout with NARU_PEERS_FILE.
const fs=require('fs'),assert=require('assert/strict'),path=require('path');
const {worker}=require(process.cwd()+'/tools/q51/worker.cjs');
const {variant}=require(process.cwd()+'/tools/q52/pilot.cjs');
const p=JSON.parse(fs.readFileSync(process.env.NARU_PEERS_FILE,'utf8'));
const run=worker();
const result=[];
for (const code of ['271560','005930'])for(const mode of ['issuer']){
 const input=variant(code,mode,p);
 const base=run({input}).report;
 const n=input.questions.length;
 const roll={code,mode,count:0,priced:0,failures:0,salesUpProfitDown:0,salesDownProfitUp:0,profitNegative:0,maxSalesGap:0,maxOpGap:0};
 const f=fs.openSync(path.join(process.argv[2],code+'-'+mode+'.jsonl'),'w');
 for(let i=0;i<5**n;i++){
  const states=i.toString(5).padStart(n,'0').split('').map(Number);
  const answers=Object.fromEntries(input.questions.map((q,j)=>[q.id,states[j]]));
  const o=run({answers}),r=o.report;
  let sales=base.salesWon,op=base.opWon;
  const groups=new Map();
  input.questions.forEach((q,j)=>{
   let entry=groups.get(q.group)||{base:q.base_won,total:q.base_won};
   entry.total*=1+q.calibration.rates[states[j]];
   groups.set(q.group,entry);
  });
  for(const [k,g] of groups){
   const delta=g.total-g.base;
   const c=input.cost.groups?.[k];
   sales+=delta;
   op+=delta*(c?(c.variableBaseWon-c.variableWon)/c.variableBaseWon:base.opWon/base.salesWon);
  }
  const sd=Math.abs(sales-r.salesWon),od=Math.abs(op-r.opWon);
  if(!(sd<1&&od<1))roll.failures++;
  roll.maxSalesGap=Math.max(sd,roll.maxSalesGap);roll.maxOpGap=Math.max(od,roll.maxOpGap);
  if(sales>base.salesWon&&op<base.opWon)roll.salesUpProfitDown++;
  if(sales<base.salesWon&&op>base.opWon)roll.salesDownProfitUp++;
  if(op<0)roll.profitNegative++;
  if(Number.isFinite(r.valuation.value))roll.priced++;
  else assert.ok(o.blocked);
  fs.writeSync(f,JSON.stringify([states.join(''),r.salesWon,r.opWon,r.pretaxWon,r.netWon,r.parentWon,r.commonWon,r.eps,r.bps,r.valuation.value])+'\n');
  roll.count++;
  if(roll.count%2000===0)console.log(code,mode,roll.count);
 }
 fs.closeSync(f);
 result.push(roll);console.log(roll)
}
fs.writeFileSync(path.join(process.argv[2],'grid.json'),JSON.stringify(result,null,2));
