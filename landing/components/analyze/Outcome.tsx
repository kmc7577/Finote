import { gapWon, outcomeParts, resultLead, smallGap } from "@/lib/report-story";
import { methodName, peerSummary, type Input, type Output } from "@/lib/report-types";
import { blockedReason, terminalShareWarning, valuationDate } from "@/lib/value-bridge";
import { Title } from "./ui";

const won=(v:number)=>v.toLocaleString("ko-KR",{maximumFractionDigits:0})+"원";
const times=(v:number)=>v.toLocaleString("ko-KR",{maximumFractionDigits:4})+"배";

export default function Outcome({input,output}:{input:Input;output:Output}){
  const {start,middle,value,performance,comparison,peer}=outcomeParts(output);
  const r=output.report;
  const ranked=peer && input.peerProfile?.peers.includes(peer.choice);
  const tail=r.valuation.steps?.find(([k])=>k==="이후 기간의 현재가치 비중")?.[1];
  const range=r.valuation.debtRange;
  const rows=performance==null?[]:[
    {key:"sales",name:input.questions.some(q=>q.active && (r.answers[q.id]?.index??5)<5)?"실적 답변":"실적 전망 보류",amount:performance,detail:middle==null?"":won(middle)},
    ...(peer?[{key:"peer",name:ranked?"비교기업 · "+peerSummary(input,peer).picked:"비교기업 · 기본 비중",amount:comparison,detail:value==null?"":won(value)}]:[])
  ];
  const peerLeads=performance!=null&&Math.abs(comparison)>Math.abs(performance);
  const lead=resultLead(input,output);
  const title=peerLeads && performance
    ? (performance*comparison<0
      ? (comparison>0?"실적만 보면 낮아졌지만, 비교기업을 고르자 기준보다 높아졌어요.":"실적만 보면 높아졌지만, 비교기업을 고르자 기준보다 낮아졌어요.")
      : "한 주 가치가 "+(comparison>0?"높아진":"낮아진")+" 가장 큰 이유는 비교기업 선택이에요.")
    : lead.headline;
  const chosen=peer?.peers.find(p=>p.id===peer.choice);
  const share=peer&&chosen ? Math.round(60/peer.peers.length)+"%에서 "+Math.round(chosen.weight*100)+"%로" : "";
  const max=Math.max(0,...rows.map(x=>Math.abs(x.amount)));
  const tiny=smallGap(start,value);
  return <section className="max-w-3xl" data-outcome="">
    <p className="mb-2 text-note font-semibold text-blue-deep"><span className="inline-block">{input.name} · {methodName(r.method)}</span>{" "}<span className="inline-block font-medium text-ink-soft">{valuationDate(input,r.method)}</span></p>
    <Title focusKey="report"><span className="text-balance">{title}</span></Title>
    {!peerLeads && lead.detail && <p className="mt-2 text-pretty text-ink-soft">{lead.detail}</p>}
    {peer && !!rows.length && <figure className="mt-4 border-y border-line py-4 tabular-nums">
      <figcaption className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 font-semibold">
        <span>한 주 가치 계산 순서</span>
        {start!=null && <span className="text-note font-medium text-muted">기준 {won(start)}</span>}
      </figcaption>
      <ol className="space-y-3">
        {rows.map(({key,name,amount,detail})=><li key={key}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <span className="font-semibold">{name}</span>
            <span className="ml-auto"><b className={amount<0?"text-down":amount>0?"text-up":"text-muted"}>{gapWon(amount)}</b>
              {amount!==0 && <span className="ml-2 text-note text-ink-soft">→ {detail}</span>}
            </span>
          </div>
          {amount!==0 && <div aria-hidden className="relative mt-1.5 h-2 rounded-sm bg-wash">
            <span className="absolute left-1/2 -top-0.5 h-3 w-px bg-[#8493ad]"/>
            <span className={"absolute h-full rounded-sm "+(amount>0?"left-1/2 bg-up":"right-1/2 bg-down")} style={{width:Math.abs(amount)/max*50+"%"}}/>
          </div>}
        </li>)}
      </ol>
      <p className="mt-3 text-note text-ink-soft">{comparison
        ? (share?"선택한 회사의 비중을 "+share+" 높였어요. ":"")+"실적은 그대로 두고 배수만 "+times(peer.base)+"에서 "+times(peer.value)+"로 바꿨어요."
        : ranked?"비중을 바꿔도 계산 결과는 같아요.":"비교기업을 같은 비중으로 반영했어요. 적용 배수는 "+times(peer.value)+"예요."}</p>
      {start!=null&&value!=null&&middle!=null&&(
        Math.round(start)+Math.round(performance!)!==Math.round(middle)||
        Math.round(middle)+Math.round(comparison)!==Math.round(value)||
        Math.round(performance!)+Math.round(comparison)!==Math.round(value-start)
      ) && <p className="text-sm text-muted">차이를 계산한 뒤 반올림해서 1원 차이가 날 수 있어요.</p>}
    </figure>}
    {start==null && <p className="mt-3 text-ink-soft">기준 실적만으로는 한 주 가치를 계산할 수 없어요. {blockedReason(r.method,output.base.valuation.reason)}</p>}
    {tiny && <p className="mt-2 text-blue-deep">{tiny}</p>}
    {r.noDifference && <p className="mt-2">비교기업에 따라 값이 달라지지 않아 기본 비중을 적용했어요.</p>}
    {typeof tail==="number" && Number.isFinite(tail) && <p className="mt-3 border-l-4 border-blue pl-3">
      {terminalShareWarning(tail) || <>{r.method==="dcf"?"사업 가치":"현금흐름의 현재가치"} 중 <b>약 {Math.round(tail)}%</b>가 전망 기간 이후에 달려 있어요. 먼 미래에 대한 가정에 민감해요.</>}
    </p>}
    {range && value!=null && <p className="mt-3 border-l-4 border-blue pl-3">이자 내는 빚을 확인하기 어려워 가능한 상한을 적용했어요. 빚의 범위에 따라 한 주 가치는 {won(value)}에서 {won(range.valueAtMin)}까지 달라져요.</p>}
  </section>;
}
