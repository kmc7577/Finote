import { methodName, peerSummary, type Comparison, type Input } from "@/lib/report-types";
import { Btn, Details, Footer, Title } from "./ui";

type Props = {input:Input; comparison:Comparison; onChange:(choice:string)=>void};

export function PeerChoice({input,comparison:b,onChange,method,onBack}:Props & {method:string;onBack:()=>void}) {
  const p=input.peerProfile!;
  return <section className="max-w-3xl pt-4">
    <p className="mb-2 font-semibold text-blue">기업 비교 · {methodName(method)}</p>
    <Title focusKey="peer">{p.question}</Title>
    {method===input.recommended && <p className="mt-3 leading-relaxed text-ink-soft">{input.recommendationReason}</p>}
    <p className="mt-4 whitespace-pre-line leading-relaxed">{p.why.replace(/。|\. /g,".\n")}</p>
    <div className="mt-5 rounded-2xl bg-blue-tint p-4 leading-relaxed">
      <b>{input.name} 과거 40% · 비교기업 합계 60%</b>
      <p className="mt-1">한 곳을 고르면 그 회사의 비중을 다른 한 곳의 두 배로 잡아요. 내가 예상한 실적은 그대로여도, 어떤 회사와 비교하느냐에 따라 예상 한 주 가치는 크게 달라질 수 있어요.</p>
      {b.count<6 && <p className="mt-2 text-sm">같이 비교할 수 있는 월말이 {b.count}개뿐이라 시기에 따라 차이가 클 수 있어요.</p>}
    </div>
    <div role="group" aria-label="비교기업 선택" className="mt-4 divide-y divide-line border-y border-line">
      {[...p.peers.map((code,i)=>[code,p.names[i]]),["similar","다 비슷해요"],["unknown","잘 모르겠어요"]].map(([code,name])=>
        <button key={code} type="button" aria-pressed={b.choice===code}
          className="flex min-h-14 w-full items-center justify-between gap-3 py-3 text-left font-semibold hover:text-blue aria-pressed:text-blue"
          onClick={()=>onChange(code)}>{name}<span aria-hidden="true" className="text-blue">{b.choice===code?"✓":"→"}</span></button>)}
    </div>
    <Footer><Btn variant="ghost" onClick={onBack}>이전</Btn>
      <Btn onClick={()=>onChange("skip")}>건너뛰기</Btn></Footer>
  </section>;
}

export function PeerResult({input,comparison:b,onChange,edit}:Props & {edit:()=>void}) {
  const s=peerSummary(input,b);
  return <section className="mt-8 max-w-3xl">
    <h2 className="text-xl font-bold tracking-[-0.02em]">비교기업 선택이 만든 차이</h2>
    <p className="mt-3 font-semibold text-blue">{s.picked}</p>
    <p className="mt-1 leading-relaxed text-ink-soft">{s.description} {s.explanation}</p>
    <p className="mt-3 break-keep rounded-2xl bg-blue-tint p-4 font-semibold leading-relaxed">{s.impact}</p>
    <div className="mt-3 divide-y divide-line">
      {s.rows.map(x=><div key={x.name} className="flex min-h-12 flex-wrap items-center gap-3 py-2">
        <span className="mr-auto">{x.name}</span><span>{x.multiple}</span><b className="w-12 text-right">{x.share}</b></div>)}
    </div>
    <p className="mt-2 text-[0.8125rem] text-muted">{s.source}</p>
    {b.warning && <p className="mt-2 text-sm leading-relaxed text-ink-soft">{b.warning}</p>}
    <Details summary="무엇을 비교했나요?"><p>{input.peerProfile!.why}</p>
      <p>각 회사의 같은 월말 배수에서 가운데 값을 찾고 위 비중으로 섞었어요. 40%와 60%는 나루가 정한 연습용 가정이에요.</p></Details>
    <div className="flex flex-wrap gap-2"><Btn onClick={edit}>비교기업 다시 고르기</Btn>
      {input.peerProfile!.peers.includes(b.choice)&&<Btn variant="ghost" onClick={()=>onChange("cancel")}>선택 취소</Btn>}</div>
  </section>;
}
