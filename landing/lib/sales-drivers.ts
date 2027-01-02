import type { Input, Report } from "./report-types.ts";

// Use the worker's joint result, including segment-level pricing. A marginal
// effect computed by resetting one answer is not an additive contribution.
export function salesDrivers(input:Input,report:Report,salesChange:number){
  const groups=report.businesses??[];
  const near=(a:number,b:number)=>Math.abs(a-b)<=Math.max(1,Math.abs(a)*1e-10);
  if(!near(groups.reduce((sum,g)=>sum+g.delta,0),salesChange))return [];
  const peak=Math.max(0,...groups.map(g=>Math.abs(g.delta)));
  const result=[];
  for(const g of groups){
    const qs=input.questions.filter(q=>q.active&&q.group===g.name);
    const answers=qs.flatMap(q=>{
      const a=report.answers[q.id];
      return a?.index==null?[]:[{label:q.driver,rate:a.pct,choice:a.index}];
    });
    if(!answers.some(a=>a.choice<5&&a.rate!==0))continue;
    if(!qs.length||answers.length!==qs.length||!(g.amount>0)||!Number.isFinite(g.delta))return [];
    const parts=qs.length===2&&qs[0].axis==="quantity"&&qs[1].axis!=="quantity"
      &&near(g.quantityDelta+g.unitDelta+g.interaction,g.delta)
      &&answers.every(a=>a.choice<5&&a.rate!==0)
      ? {quantity:g.quantityDelta, unit:g.unitDelta, interaction:g.interaction}:null;
    result.push({group:g.name,title:qs[0].product,answers,parts,split:!!g.segments?.length,
      base:g.amount,end:g.amount+g.delta,delta:g.delta,width:peak?50*Math.abs(g.delta)/peak:0});
  }
  return result.sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta));
}
