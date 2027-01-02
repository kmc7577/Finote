import { peerSummary, type Input, type Report } from "@/lib/report-types";
import { valueBridge } from "@/lib/value-bridge";

type Row = ReturnType<typeof valueBridge>["rows"][number];
const operations = {
  start: ["", ""], note: ["·", "참고"], plus: ["+", "더하기"], minus: ["−", "빼기"],
  divide: ["÷", "나누기"], multiply: ["×", "곱하기"], total: ["=", "계산 결과"],
};

// 그래프만 누적 위치를 계산한다. 금액은 소계까지 모두 같은 보고서에서 읽는다.
function waterfall(rows: Row[]) {
  let balance = 0;
  const spans = rows.map(({ kind, value }) => {
    if (value == null || !Number.isFinite(value)) return null;
    const from = kind === "plus" || kind === "minus" ? balance : 0;
    balance = from + value;
    return { from, to: balance };
  });
  const points = spans.flatMap(span => span ? [span.from, span.to] : []);
  const min = Math.min(0, ...points);
  const range = Math.max(0, ...points) - min;
  if (points.length < 4 || !range) return [];
  const segment = (a:number,b:number) => ({
    left: (Math.min(a,b) - min) / range * 100 + "%",
    width: Math.abs(b - a) / range * 100 + "%",
  });
  return spans.map(span => span && ({
    previous: segment(0, span.from),
    change: segment(span.from, span.to),
    zero: min < 0 ? -min / range * 100 + "%" : null,
  }));
}

export default function ValueBridge({ input, report, preview = false }: {
  input: Input; report: Report; preview?: boolean;
}) {
  const bridge = valueBridge(input, report);
  const peer = report.comparison;
  // 비교를 다시 하러 돌아온 경우에도 선택 전 기본 배수까지만 보여 준다.
  const cutoff = bridge.rows.findIndex(row => row.kind === "multiply" && row.label === "적용 배수");
  const rows = !preview || !peer || cutoff < 0 ? bridge.rows : [
    ...bridge.rows.slice(0, cutoff),
    { kind: "multiply" as const, label: "기본 배수", amount: peer.base.toLocaleString("ko-KR", {maximumFractionDigits: 4}) + "배" },
  ];
  const bars = waterfall(rows);
  // 뒤로 가기에서는 기존 선택과 무관하게 비교 전의 동일 비중을 사용한다.
  const sources = preview && peer && input.peerProfile && peer.peers.length ? [
    {name:input.name, multiple:peer.own, weight:40},
    ...peer.peers.map(x=>({name:input.peerProfile!.names[input.peerProfile!.peers.indexOf(x.id)],
      multiple:x.multiple, weight:60/peer.peers.length})),
  ] : [];
  return <section className="@container mt-4 leading-relaxed [overflow-wrap:anywhere]">
    <h3 className="text-balance text-[1.125rem] font-bold tracking-tight">{bridge.title}</h3>
    <p className="mt-2 text-pretty text-ink-soft">{bridge.intro}</p>
    {!!rows.length && <ol aria-label={bridge.title} className={`mt-4 border-y border-blue/25 bg-paper tabular-nums ${preview ? "@max-[14rem]:-mx-3" : ""}`}>
      {rows.map(({ label, amount, kind }, i) => {
        const [symbol, name] = operations[kind];
        const bar = bars[i];
        return <li key={i} className={`grid grid-cols-[1.125rem_minmax(0,1fr)] items-baseline gap-x-2 px-2 py-2.5 sm:px-4 @max-[14rem]:gap-x-1 @max-[14rem]:px-[5px] ${kind === "total" ? "border-t border-line bg-wash font-bold text-blue-deep" : ""}`}>
          <span className="text-center text-[1.125rem] font-bold leading-none text-blue-deep">
            <span aria-hidden="true">{symbol}</span><span className="sr-only">{name}</span>
          </span>
          <div className="@max-[14rem]:contents">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 @max-[14rem]:contents">
              <span>{label}</span>
              <b className="ml-auto text-right @max-[14rem]:col-span-full @max-[14rem]:tracking-tight">{amount}</b>
            </div>
            {bar && <div aria-hidden="true" className="relative col-span-full mt-1.5 h-2.5 bg-line-soft">
              <i style={bar.previous} className="absolute inset-y-0 bg-[#c6d6f6]"/>
              <i style={bar.change} className={`absolute inset-y-0 ${kind === "plus" ? "bg-up" : kind === "start" ? "bg-ink" : "bg-blue"}`}/>
              {bar.zero && <i style={{left:bar.zero}} className="absolute -inset-y-0.5 w-px bg-ink"/>}
            </div>}
          </div>
        </li>;
      })}
      {bridge.available && <li className="flex flex-wrap items-baseline justify-between gap-x-2 border-t border-blue/25 px-2 py-3 font-bold text-blue-deep sm:px-4">
        <span><span className="mr-2 inline-block w-[1.125rem] text-center" aria-hidden="true">=</span>예상 한 주 가치</span>
        <span className={`ml-auto text-right ${preview ? "font-medium" : "text-[1.375rem] leading-snug tracking-tight"}`}>
          {preview ? peer ? "비교 후 확인" : "결과에서 확인" : bridge.result}
        </span>
      </li>}
    </ol>}
    {bridge.notes.map((note, i) => <p key={i} className="mt-2 text-pretty text-ink-soft">{note}</p>)}
    {peer && sources.length>0 && <div data-lesson-source="" className="mt-6">
      <h3 className="text-balance text-[1.125rem] font-bold tracking-tight">기본 {peer.base.toLocaleString("ko-KR",{maximumFractionDigits:4})}배는 어디서 왔나요?</h3>
      <p className="mt-2 text-pretty text-ink-soft">{input.name}의 과거 배수를 40%, 비교기업의 과거 배수를 합쳐서 60% 반영했어요. 막대가 길수록 비중이 커요.</p>
      <ol className="mt-3 border-y border-blue/25 bg-paper px-3 py-1 tabular-nums sm:px-4 @max-[14rem]:-mx-3 @max-[14rem]:px-[5px]">
        {sources.map(({name,multiple,weight},i)=><li key={i} className="py-2.5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
            <b>{name}</b>
            <span className="ml-auto text-right text-ink-soft">
              {multiple.toLocaleString("ko-KR",{maximumFractionDigits:4})}배 × {weight.toLocaleString("ko-KR",{maximumFractionDigits:2})}% ≈{" "}
              <b className="text-blue-deep">{(multiple*weight/100).toLocaleString("ko-KR",{maximumFractionDigits:4})}배</b>
            </span>
          </div>
          <div aria-hidden="true" className="mt-1.5 h-2.5 bg-line-soft">
            <div className={i===0 ? "h-full bg-ink" : "h-full bg-blue"} style={{width:weight+"%"}}/>
          </div>
        </li>)}
      </ol>
      <p className="mt-3 text-pretty text-ink-soft">각 배수에 비중을 곱한 뒤 모두 더해요. 한 곳을 고르면 비교기업 60% 안에서 그 회사의 비중이 다른 한 곳의 두 배가 돼요. 실적 전망은 그대로예요.</p>
    </div>}
    <p className="mt-2 text-[0.8125rem] text-muted">금융감독원 OpenDART · {input.engineEnd.replaceAll("-", ".")} 기준 · 나루 계산</p>
    {peer && <p className="text-[0.8125rem] text-muted">{peerSummary(input, peer).source}</p>}
  </section>;
}
