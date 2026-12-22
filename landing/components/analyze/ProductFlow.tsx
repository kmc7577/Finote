"use client";
import { useEffect, useRef, useState } from "react";
import { ENGINE_BASE, evalGlobal, fmt } from "@/lib/engine";
import { productFor } from "@/lib/product-catalog";
import SamsungFlow, { SamsungOverview } from "./SamsungFlow";
import GeneralFlow from "./GeneralFlow";
import { Btn, Card, Choice, Details, EngineHtml, Footer, Note, Source, Stepper, Title } from "./ui";

type Input = {
  name:string; code:string; receipt:string; intro:string; period:string; target_period:string;
  recommended:string; recommendationReason:string; engineReceipts:string[]; caveat?:string;
  cost:{rule:string; why:string; limit?:string};
  questions:{active:boolean; id:string; product:string; driver:string; question:string;
    lead:string; scope:string; choices:string[]}[];
};
type Props = {company:{id:string; code:string}; onCalculator:()=>void};

// AnalyzeApp keys this component by issuer. Never display another company's response.
export default function ProductFlow(props:Props) {
  const code = props.company.code;
  const [input,setInput] = useState<Input>();
  const [failed,setFailed] = useState(false);
  useEffect(()=>{
    const controller = new AbortController();
    const {signal} = controller;
    async function load() {
      const entry = productFor(code);
      if (!entry) throw Error();
      const res = await fetch(ENGINE_BASE+"products/"+code+"-"+entry.digest+".json",{signal});
      if (!res.ok) throw Error();
      const data:Input = await res.json();
      if (data.code!==code || data.name!==entry.name || data.questions.length!==entry.questions) throw Error();
      if (!signal.aborted) setInput(data);
    }
    load().catch(()=>{if(!signal.aborted) setFailed(true);});
    return ()=>controller.abort();
  },[code]);
  if(failed) return <Card><Note tone="warn">이 회사의 질문을 불러오지 못했어요. 새로고침해 주세요.</Note>
    <Btn onClick={()=>location.reload()}>다시 시도</Btn></Card>;
  if(!input) return <Card><p role="status">제품별 질문을 불러오고 있어요.</p></Card>;
  return <Analysis {...props} input={input}/>;
}
type Method = { id: string; usable: boolean; state: string; reason: string; value: number | null };
type Report = {
  answers:Record<string,{pct:number;status:string}>;
  salesWon: number; opWon: number; netWon: number; eps: number; bps: number;
  limitations?:string; method: string; assumptions: string[]; note: string;
  valuation: { value: number; reason: string; steps: [string,number,string][]; warnings: string[] };
};
type Output = {
  id: number; error?: string; methods: Method[]; report: Report; base: Report;
  effects: {id:string; sales:number; op:number; value:number|null; scope:string}[];
};
const names: Record<string,string> = {
  pbr:"순자산 기준 (PBR)", per:"이익 기준 (PER)", "per-normal":"평균 이익 기준 (정상화 PER)",
  dcf:"현금흐름 할인 (DCF)", nav:"순자산가치 (NAV)", ddm:"배당 할인 (DDM)",
  rim:"잔여이익 (RIM)", fcfe:"주주 현금흐름 (FCFE)", "reverse-dcf":"역산 DCF",
  "ev-sales":"EV/Sales", "ev-ebitda":"EV/EBITDA", "ev-ebit":"EV/EBIT", pffo:"P/FFO",
};
const label = (id:string) => names[id] ?? id.toUpperCase();
const won = (x:number|null) => x == null ? "계산 보류" : fmt.nf(x,0)+"원";
const money = (x:number) => fmt.krw(x/1e8);
function Delta({value, perShare=false}:{value:number|null; perShare?:boolean}) {
  if(value==null) return <span>계산 보류</span>;
  const amount = Math.abs(value);
  const tiny = amount > 0 && amount < (perShare ? 0.00001 : 10000);
  const formatted = tiny ? (perShare ? "0.00001원 미만" : "0.0001억 원 미만")
    : !perShare ? money(amount)
    : amount > 0 && amount < 1 ? fmt.nf(amount,5).replace(/0+$/, "").replace(/\.$/, "")+"원"
    : won(amount);
  return <span className={value>0?"text-up":value<0?"text-down":"text-ink-soft"}>
    {tiny ? formatted + (value>0?" 증가":" 감소") : (value>0?"+":value<0?"−":"")+formatted}
  </span>;
}

function Analysis({company,input,onCalculator}:Props & {input:Input}) {
  const revenue = input.code==="323410" ? "영업수익" : "매출";
  const [legacy,setLegacy] = useState(false);
  const [page, setPage] = useState(0);
  const [answers,setAnswers] = useState<Record<string,number>>({});
  const [method, setMethod] = useState(input.recommended);
  const [output,setOutput] = useState<Output>();
  const [error,setError] = useState("");
  const worker = useRef<Worker|null>(null);
  const latest = useRef(0);
  const qs = input.questions.filter(q=>q.active);
  const n = qs.length;
  const q = qs[page-1];
  function go(p:number) {
    setPage(p);
    window.scrollTo(0,0);
  }
  useEffect(()=>{
    const w = new Worker(ENGINE_BASE+"projection-worker.js");
    worker.current = w;
    w.onmessage = ({data}:MessageEvent<Output>)=>{
      if(data.id!==latest.current) return;
      if(data.error) setError(data.error);
      else setOutput(data);
    };
    w.onerror = ()=>setError("계산 도구를 불러오지 못했어요.");
    w.postMessage({id:++latest.current,input,answers:{}});
    return ()=>{w.terminate();worker.current=null;};
  },[input]);
  function calculate(next:Record<string,number>, selected:string) {
    setOutput(undefined);
    setAnswers(next);
    setMethod(selected);
    worker.current?.postMessage({id:++latest.current,answers:next,method:selected});
  }
  const impact = output?.effects[page-1];
  const back = <Btn onClick={()=>go(page-1)}>이전</Btn>;
  const old = <Btn variant="ghost" onClick={()=>setLegacy(true)}>기존 분석과 저장 기록 열기</Btn>;
  if(legacy) return <>
    <Btn className="mb-4" onClick={()=>{setLegacy(false);go(0);}}>제품별 분석으로 돌아가기</Btn>
    {company.id==="ss"?<SamsungFlow onCalculator={onCalculator}/>:<GeneralFlow c={company} onCalculator={onCalculator}/>}
  </>;
  if(error) return <Card><Note tone="warn">{error} 새로고침하거나 기존 분석을 이용해 주세요.</Note>{old}</Card>;
  if(!page) return <Card>
    <Stepper step={1}/>
    <Title focusKey="intro">{input.name}의 주요 사업</Title>
    <p className="mt-3 leading-relaxed text-ink-soft">{input.intro}</p>
    {company.id==="ss" ? <SamsungOverview/> : input.code==="271560" ?
      <EngineHtml className="mt-5" html={evalGlobal("salesOverview")(company,true)}/> :
      <div className="mt-5 rounded-2xl bg-wash p-4">
        <p className="text-sm text-muted">이번에 살펴볼 제품과 서비스</p>
        <p className="mt-1 font-semibold text-ink">{[...new Set(qs.map(item=>item.product))].join(" · ")}</p>
      </div>}
    <Footer>{old}<Btn variant="primary" disabled={!output} onClick={()=>go(1)}>{output?"다음":"계산 준비 중"}</Btn></Footer>
    <p className="mt-3 text-sm text-muted">제품별 질문 {n}개예요. 이번 답변은 이 화면을 나가면 저장되지 않아요.</p>
  </Card>;
  const period=<p className="mt-2 text-sm leading-relaxed text-muted">{input.period} 기준 → {input.target_period} 전망</p>;
  if(q) return <Card className="max-sm:[&>h1]:text-[1.35rem] max-sm:[&>div:first-child]:mb-4 max-sm:[&>div:last-child]:mt-4 max-sm:[&>div:last-child]:pt-4">
    <Stepper step={2} label={q.product+" · "+page+"/"+n}/>
    <Title focusKey={q.id}>{q.question}</Title>
    <p className="mt-3 whitespace-pre-line text-[0.95rem] leading-relaxed text-ink-soft sm:text-base">{q.lead}</p>
    <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-10" role="group" aria-label={q.question}>
      {q.choices.map((choice,i)=><Choice key={i} selected={answers[q.id]===i}
        tone={i>4?"quiet":"normal"} className={`text-balance max-sm:px-1 max-sm:gap-1 ${i===2?"col-span-2":i>4?"md:col-span-5":"md:col-span-2"}`}
        onClick={()=>calculate({...answers,[q.id]:i},method)}>{choice}</Choice>)}
    </div>
    <p className="mt-3 text-sm text-muted">조금은 5%, 많이는 10%로 한 번만 반영해요. 모름과 건너뛰기는 기존 수준을 유지해요.</p>
    <p role="status" className="mt-3 flex flex-wrap gap-x-3 text-sm font-semibold text-ink-soft empty:hidden">
      {impact && answers[q.id] !== undefined && <><span>이 답으로 {revenue} <Delta value={impact.sales}/></span><span>영업이익 <Delta value={impact.op}/></span></>}
    </p>
    <Details summary="내 답은 어디에 반영되나요?">{period}<p>{q.scope}</p></Details>
    <Footer>{back}<Btn variant="primary" disabled={!output || answers[q.id]===undefined} onClick={()=>go(page+1)}>{page===n?"실적 전망 보기":"다음"}</Btn></Footer>
  </Card>;
  if(!output) return <Card><p role="status">같은 실적 전망으로 다시 계산하고 있어요.</p></Card>;
  const {report:r,base,methods,effects}=output;
  const summary = <table className="mt-5 w-full table-fixed text-right text-sm sm:text-base">
    <thead className="bg-wash text-muted">
      <tr>
        <th scope="col" className="w-[28%] rounded-l-xl py-2 pl-2 text-left font-medium">실적</th>
        <th scope="col" className="py-2 font-medium">기준</th>
        <th scope="col" className="rounded-r-xl py-2 pr-2 font-semibold text-ink">전망</th>
      </tr>
    </thead>
    <tbody>
      {([[revenue,"salesWon"],["영업이익","opWon"],["순이익","netWon"],["한 주당 이익","eps"],["한 주당 순자산","bps"]] as const).map(([title,k])=>{
        const format=k==="eps"||k==="bps"?won:money;
        return <tr key={k} className="border-b border-line-soft">
          <th scope="row" className="py-3 pl-2 text-left font-medium text-ink-soft">{title}</th>
          <td className="pl-1 text-muted">{format(base[k])}</td>
          <td className="pl-1 pr-2 font-semibold text-ink">{format(r[k])}</td>
        </tr>;
      })}
    </tbody>
  </table>;
  const impacts=<section className="mt-6">
    <h2 className="text-lg font-bold text-ink">답변별 변화</h2>
    <p className="mt-1 text-sm leading-relaxed text-muted">다른 답은 그대로 두고 이 답만 기준 수준으로 돌렸을 때와 비교했어요. 5%와 10%는 계산을 연습하기 위한 눈금이에요.</p>
    {effects.map((e,i)=><Details key={e.id} summary={qs[i].product+" · "+qs[i].driver}>
      <p>{qs[i].question}</p>
      <p className="font-semibold text-blue">{qs[i].choices[answers[e.id]]} · {answers[e.id] >= 5 ? "기준 유지" :
        (r.answers[e.id].pct > 0 ? "+" : "") + r.answers[e.id].pct + "%"}</p>
      <p>{e.scope}</p>
      <dl className="space-y-1 border-y border-line py-3 font-semibold">
        <div className="flex flex-wrap justify-between gap-x-2"><dt>{revenue}</dt><dd><Delta value={e.sales}/></dd></div>
        <div className="flex flex-wrap justify-between gap-x-2"><dt>영업이익</dt><dd><Delta value={e.op}/></dd></div>
        {page===n+3 && <div className="flex flex-wrap justify-between gap-x-2"><dt>한 주의 가치</dt><dd><Delta value={e.value} perShare/></dd></div>}
      </dl>
      <Btn onClick={()=>go(i+1)}>답변 수정</Btn>
    </Details>)}
  </section>;
  if(page===n+1) return <Card>
    <Stepper step={3}/><Title focusKey="forecast">내 답으로 계산한 실적 전망</Title>
    {period}{summary}
    <Note>{input.cost.why}</Note>
    {impacts}
    <Footer>{back}<Btn variant="primary" onClick={()=>go(page+1)}>평가법 보기</Btn></Footer>
  </Card>;
  if(page===n+2) return <Card>
    <Stepper step={4}/><Title focusKey="methods">한 주의 가치를 어떤 기준으로 볼까요?</Title>
    <p className="my-4 text-ink-soft">{input.recommendationReason}</p>
    <div className="grid gap-2 sm:grid-cols-2">{methods.filter(m=>m.usable).map(m=>
      <Choice key={m.id} selected={m.id===r.method} onClick={()=>calculate(answers,m.id)}>
        {m.state==="추천"?"추천 · ":""}{label(m.id)}<br/>{won(m.value)}
      </Choice>)}</div>
    <Details summary="다른 평가법을 선택할 수 없는 이유">{methods.filter(m=>!m.usable).map(m=>
      <p key={m.id}><b>{label(m.id)} · {m.state}</b> {m.reason}</p>)}</Details>
    <Footer>{back}<Btn variant="primary" onClick={()=>go(page+1)}>리포트 보기</Btn></Footer>
  </Card>;
  return <Card>
    <Title focusKey="report">{input.name} 분석 리포트</Title>{period}
    <div className="mt-5 rounded-2xl bg-blue-tint p-4 sm:p-5">
      <p>{label(r.method)}으로 계산한 한 주의 가치</p>
      <strong className="text-3xl mt-1 block tracking-tight text-blue">{won(r.valuation.value)}</strong>
      <p className="mt-3 flex flex-wrap gap-x-4 border-t border-blue/15 pt-3 text-ink-soft">
        <span>기준 {won(base.valuation.value)}</span>
        <span className="font-semibold">내 답으로 <Delta value={r.valuation.value-base.valuation.value} perShare/></span>
      </p>
      <p className="mt-2 text-sm leading-relaxed text-ink-soft">한 주의 가치는 원 단위로 반올림해요. 차이는 반올림 전에 계산하고 1원 미만이면 소수점 아래까지 표시해요.</p>
    </div>
    <p className="mt-3 text-sm leading-relaxed text-muted">내 가정에 따른 계산값이에요. 실제 주가를 예측하거나 거래를 권하는 정보가 아니에요.</p>
    <Details summary="계산 근거와 한계">
      <p>{input.intro}</p>
      <p>{r.valuation.reason}</p>
      {r.valuation.steps.map(([key,x,u],i)=><p key={i}>{key} {typeof x==="number"?fmt.nf(x,4):x}{u}</p>)}
      {[input.cost.why,input.cost.limit,r.limitations,...r.assumptions,...r.valuation.warnings].filter(Boolean).map((s,i)=><p key={i}>{s}</p>)}
      {input.engineReceipts.map(id=><p key={id}><Source href={"https://dart.fss.or.kr/dsaf001/main.do?rcpNo="+id}>
        {id===input.receipt?"사업보고서":"분기보고서"}
      </Source></p>)}
    </Details>
    {summary}<p className="mt-6 text-sm text-muted">{r.note}</p>{impacts}
    <Footer><Btn onClick={()=>go(page-1)}>평가법 바꾸기</Btn><Btn variant="primary" onClick={()=>go(1)}>답변 다시 보기</Btn></Footer>
  </Card>;
}
