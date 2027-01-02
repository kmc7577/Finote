import { salesDrivers } from "@/lib/sales-drivers";
import { fmt } from "@/lib/format";
import { gapEok } from "@/lib/product-story";
import { rateText, type Input, type Report } from "@/lib/report-types";

const sign=(v:number)=>v>0?"text-up":v<0?"text-down":"text-ink";
const money=(v:number)=>fmt.krw(v/1e8);
const change=(v:number)=>Math.abs(v)>=1e12?(v<0?"−":"+")+money(Math.abs(v)):gapEok(v);

export default function SalesDrivers({input,report,delta,revenue}:{
  input:Input;report:Report;delta:number;revenue:string;
}){
  const rows=salesDrivers(input,report,delta);
  if(!rows.length)return null;
  return <section className="mb-6 max-w-3xl" aria-labelledby="sales-drivers" data-drivers="">
    <h2 id="sales-drivers" className="text-lg font-bold tracking-tight">{revenue}이 달라진 이유</h2>
    <div className="mt-2 divide-y divide-line border-y border-line">
      {rows.map(({group,title,answers,parts,split,base,end,delta:gap,width})=>
      <details key={group} open={rows.length===1} className="group">
        <summary className="cursor-pointer list-none py-3 [&::-webkit-details-marker]:hidden">
          <span className="flex flex-wrap items-center justify-between gap-x-2 font-semibold">
            <span className="min-w-0 break-keep [overflow-wrap:anywhere]">{split?"과자 전체":title}</span>
            <span className={"ml-auto inline-flex items-center gap-2 tabular-nums "+sign(gap)}>{change(gap)}
              <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 text-blue group-open:rotate-180">
                <path d="M2 5l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2"/>
              </svg>
            </span>
          </span>
          {rows.length>1&&<span aria-hidden="true" className="relative my-2 block h-2 bg-wash">
            <span className="absolute -top-0.5 left-1/2 h-3 w-px bg-muted"/>
            <span className={"absolute top-0 h-2 "+(gap>0?"left-1/2 rounded-r bg-up":"right-1/2 rounded-l bg-down")} style={{width:width+"%"}}/>
          </span>}
          <span className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-note text-ink-soft">
            {answers.map(({label,choice,rate},i)=><span key={i}>{label} <b>{choice===5?"잘 모르겠어요":choice===6?"건너뛰기":rateText(rate)}</b></span>)}
          </span>
        </summary>
        <div className="pb-4 leading-relaxed text-ink-soft">
          {parts ? <>
            <dl className="space-y-1 tabular-nums" data-sales-steps="">
              <div className="flex flex-wrap justify-between gap-x-2">
                <dt>기준 {revenue}</dt><dd className="ml-auto">{money(base)}</dd>
              </div>
              <div className="flex flex-wrap justify-between gap-x-2">
                <dt>{answers[0].label} 변화</dt>
                <dd className={"ml-auto font-semibold "+sign(parts.quantity)}>{change(parts.quantity)}</dd>
              </div>
              <div className="flex flex-wrap justify-between gap-x-2">
                <dt>새 수량에 {answers[1].label} 적용</dt>
                <dd className={"ml-auto font-semibold "+sign(parts.unit+parts.interaction)}>{change(parts.unit+parts.interaction)}</dd>
              </div>
              <div className="flex flex-wrap justify-between gap-x-2 border-t border-line pt-1 font-semibold text-ink">
                <dt>예상 {revenue}</dt><dd className="ml-auto">{money(end)}</dd>
              </div>
            </dl>
            {Math.abs(parts.interaction)>=1e8&&<p className="mt-2 text-note text-pretty">
              {parts.quantity>0?"수량이 늘어":"수량이 줄어"} {answers[1].label} 변화로 {revenue}이 {parts.unit>0?"늘어나는":"줄어드는"} 폭도 처음 수량으로 계산할 때보다 {money(Math.abs(parts.interaction))}만큼 {parts.quantity>0?"커졌어요.":"작아졌어요."}
            </p>}
          </> : <p className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
            <span>기준 {money(base)}</span><span className="font-semibold text-ink">→ 전망 {money(end)}</span>
          </p>}
          {split&&<p className="mt-1 text-note">국내 파이·스낵과 나머지 과자를 따로 계산해 합쳤어요. 위 비율은 과자 전체 기준이에요.</p>}
          {answers.some(a=>a.choice>=5)&&<p className="mt-1 text-note">보류한 항목은 계산할 때만 기존 수준을 썼어요.</p>}
        </div>
      </details>)}
    </div>
  </section>;
}
