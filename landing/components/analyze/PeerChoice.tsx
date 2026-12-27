import { methodName, peerSummary, type Comparison, type Input } from "@/lib/report-types";
import { Btn, Details, Footer, Title } from "./ui";

type Props = {input:Input; comparison:Comparison; onChange:(choice:string)=>void};

export function PeerChoice({input,comparison:b,onChange,method,onBack}:Props & {method:string;onBack:()=>void}) {
  const p=input.peerProfile!;
  // 한 회사만 가리키는 문장만 해당 보기에 붙인다. 여러 회사를 함께 설명하면 원문 순서를 지킨다.
  const lines=p.why.trim().split(/(?<=[.。!?])\s+/);
  const owners=lines.map(line=>p.names.filter(name=>line.includes(name)));
  const split=owners.every(names=>names.length===1) && p.names.every(name=>owners.some(names=>names[0]===name));
  const selectedShare=120/(p.peers.length+1);
  return <section className="max-w-3xl pt-6 leading-relaxed [overflow-wrap:anywhere]">
    <p className="mb-2 font-semibold text-blue">기업 비교 · {methodName(method)}</p>
    <Title focusKey="peer">{p.question}</Title>
    <p className="mt-2 text-ink-soft"><b>내 실적 전망은 그대로예요.</b> 한 곳을 고르면 그 회사의 과거 배수를 더 많이 반영해요. 건너뛰면 모두 똑같이 반영해요.</p>
    {!split && <div className="mt-5 border-l-4 border-blue pl-4">
      <h2 className="font-bold">사업의 공통점과 차이</h2>
      {lines.map((line,i)=><p key={i} className="mt-2 leading-relaxed text-ink-soft">{line}</p>)}
    </div>}
    <div role="group" aria-label="비교기업 선택" className="mt-4 divide-y divide-line border-y border-line">
      {[...p.peers.map((code,i)=>[code,p.names[i]]),["similar","다 비슷해요"],["unknown","잘 모르겠어요"]].map(([code,name])=>
        <button key={code} type="button" aria-pressed={b.choice===code}
          className="flex min-h-14 w-full items-center justify-between gap-3 py-4 text-left font-semibold hover:text-blue aria-pressed:text-blue"
          aria-label={name} aria-describedby={split&&p.peers.includes(code)?"compare-"+code:undefined}
          onClick={()=>onChange(code)}><span className="min-w-0"><strong className={p.peers.includes(code)?"text-lg":"text-base"}>{name}</strong>
          {split && p.peers.includes(code) && <span id={"compare-"+code} className="mt-1 block font-normal leading-relaxed text-ink-soft">{lines.filter((_,i)=>owners[i][0]===name).join(" ")}</span>}</span><span aria-hidden="true" className="text-blue">{b.choice===code?"✓":"→"}</span></button>)}
    </div>
    <div className="mt-5 rounded-2xl bg-blue-tint p-4">
      <h2 className="font-bold text-blue-deep">나루의 가정 · {input.name} 40% + 비교기업 60%</h2>
      <p className="mt-1">비교기업 몫은 기본 {60/p.peers.length}%씩이에요. 한 곳을 고르면 그 회사는 {selectedShare}%, 나머지는 각각 {selectedShare/2}%로 바꿔요.</p>
      {b.count<36 && <p className="mt-2 font-medium">함께 비교할 수 있는 월말이 {b.count}개라 시기에 따라 배수가 크게 달라질 수 있어요.</p>}
      <p className="mt-2 text-[0.8125rem] text-muted">{peerSummary(input,b).source}</p>
    </div>
    <Footer><Btn variant="ghost" onClick={onBack}>이전</Btn>
      <Btn onClick={()=>onChange("skip")}>건너뛰기</Btn></Footer>
  </section>;
}

export function PeerResult({input,comparison:b,onChange,edit}:Props & {edit:()=>void}) {
  const s=peerSummary(input,b);
  return <section className="mt-3 max-w-3xl">
    <h2 className="text-xl font-bold tracking-[-0.02em]">비교기업 선택이 만든 차이</h2>
    <p className="mt-3 font-semibold text-blue">{s.picked}</p>
    <p className="mt-1 leading-relaxed text-ink-soft">{s.description} {s.explanation}</p>
    <p className="mt-3 break-keep rounded-2xl bg-blue-tint p-4 font-semibold leading-relaxed">{s.impact}</p>
    <div className="mt-3 divide-y divide-line tabular-nums">
      <div className="flex flex-wrap gap-3 py-2 text-note font-medium text-muted"><span className="mr-auto">회사</span><span>과거 배수</span><span className="min-w-12 text-right">비중</span></div>
      {s.rows.map(x=><div key={x.name} className="flex min-h-12 flex-wrap items-center gap-3 py-2">
        <span className="mr-auto">{x.name}</span><span>{x.multiple}</span><b className="min-w-12 text-right">{x.share}</b></div>)}
    </div>
    <p className="mt-2 text-[0.8125rem] text-muted">{s.source}</p>
    {b.warning && <p className="mt-2 text-sm leading-relaxed text-ink-soft">{b.warning}</p>}
    <Details summary="무엇을 비교했나요?"><p>{input.peerProfile!.why}</p>
      <p>각 회사의 같은 월말 배수에서 가운데 값을 찾고 위 비중으로 섞었어요. 40%와 60%는 나루가 정한 연습용 가정이에요.</p></Details>
    <div className="flex flex-wrap gap-2"><Btn onClick={edit}>비교기업 다시 고르기</Btn>
      {input.peerProfile!.peers.includes(b.choice)&&<Btn variant="ghost" onClick={()=>onChange("cancel")}>선택 취소</Btn>}</div>
  </section>;
}
