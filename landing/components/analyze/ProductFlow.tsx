"use client";
import { useEffect, useRef, useState } from "react";
import { ENGINE_BASE, evalGlobal, fmt } from "@/lib/engine";
import pilot from "../../q30/pilot.json";
import SamsungFlow, { SamsungOverview } from "./SamsungFlow";
import GeneralFlow from "./GeneralFlow";
import { Btn, Card, Choice, Details, EngineHtml, Footer, Note, Source, Stepper, Title } from "./ui";

type Input = (typeof pilot)[keyof typeof pilot];
export function pilotFor(code: string): Input | undefined {
  return Object.hasOwn(pilot, code) ? pilot[code as keyof typeof pilot] : undefined;
}
type Method = { id: string; usable: boolean; state: string; reason: string; value: number | null };
type Report = {
  salesWon: number; opWon: number; netWon: number; eps: number; bps: number;
  method: string; assumptions: string[]; note: string;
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
const sign = (x:number|null) => x && x>0 ? "+" : "";

export default function ProductFlow({company,input,onCalculator}:{
  company:{id:string}; input:Input; onCalculator:()=>void;
}) {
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
    <Title focusKey="intro">{input.name}는 어떻게 돈을 버나요?</Title>
    <p className="mt-3 leading-relaxed text-ink-soft">{input.intro}</p>
    {company.id==="ss"?<SamsungOverview/>:<EngineHtml className="mt-5" html={evalGlobal("salesOverview")(company,true)}/>}
    <Footer>{old}<Btn variant="primary" disabled={!output} onClick={()=>go(1)}>{output?"다음":"계산 준비 중"}</Btn></Footer>
    <p className="mt-3 text-sm text-muted">제품별 질문 {n}개예요. 이번 답변은 이 화면을 나가면 저장되지 않아요.</p>
  </Card>;
  if(q) return <Card>
    <Stepper step={2} label={q.product+" · "+page+"/"+n}/>
    <Title focusKey={q.id}>{q.question}</Title>
    <p className="mt-3 whitespace-pre-line leading-relaxed text-ink-soft">{q.lead}</p>
    <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-5" role="group" aria-label={q.question}>
      {q.choices.map((choice,i)=><Choice key={i} selected={answers[q.id]===i}
        tone={i>4?"quiet":"normal"} className={i===2?"col-span-2 sm:col-span-1":""}
        onClick={()=>calculate({...answers,[q.id]:i},method)}>{choice}</Choice>)}
    </div>
    <p className="mt-4 text-sm text-muted">조금은 5%, 많이는 10%로 한 번만 반영해요. 모름과 건너뛰기는 기존 수준을 유지해요.</p>
    <p role="status" className="mt-3 text-sm font-semibold text-blue">
      {impact && answers[q.id] !== undefined && <>이 답으로 매출 {sign(impact.sales)}{money(impact.sales)} · 영업이익 {sign(impact.op)}{money(impact.op)}</>}
    </p>
    <Details summary="내 답은 어디에 반영되나요?">{q.scope}</Details>
    <Footer>{back}<Btn variant="primary" disabled={!output || answers[q.id]===undefined} onClick={()=>go(page+1)}>{page===n?"실적 전망 보기":"다음"}</Btn></Footer>
  </Card>;
  if(!output) return <Card><p role="status">같은 실적 전망으로 다시 계산하고 있어요.</p></Card>;
  const {report:r,base,methods,effects}=output;
  const summary = <div className="mt-5 grid gap-3 sm:grid-cols-2">
    {([["매출","salesWon"],["영업이익","opWon"],["순이익","netWon"],["한 주당 이익","eps"],["한 주당 순자산","bps"]] as const).map(([title,k])=>{
      const format=k==="eps"||k==="bps"?won:money;
      return <div key={k} className="rounded-2xl bg-wash p-4">
        <p className="text-sm text-muted">{title}</p>
        <strong className="text-lg text-ink">{format(r[k])}</strong>
        <p className="text-sm text-muted">기준 {format(base[k])}</p>
      </div>;
    })}
  </div>;
  const period=<p className="mt-2 text-sm text-muted">{input.period} 기준 → {input.target_period} 전망</p>;
  const impacts=effects.map((e,i)=><Details key={e.id} summary={qs[i].product+" · "+qs[i].driver}>
    <p>{qs[i].question}</p>
    <p className="font-semibold">{qs[i].choices[answers[e.id]]}</p>
    <p>{e.scope}</p>
    <p>매출 {sign(e.sales)}{money(e.sales)} · 영업이익 {sign(e.op)}{money(e.op)}
      {page===n+3 && <> · 한 주의 가치 {sign(e.value)}{won(e.value)}</>}</p>
    <Btn onClick={()=>go(i+1)}>답변 수정</Btn>
  </Details>);
  if(page===n+1) return <Card>
    <Stepper step={3}/><Title focusKey="forecast">내 답으로 계산한 실적 전망</Title>
    {period}{summary}
    <Note>매출에서 원가와 판매·관리 비용이 차지하는 비율은 그대로 뒀어요. 사업별로 남는 몫이 다를 수 있어요.</Note>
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
    <div className="mt-5 rounded-2xl bg-blue-tint p-5">
      <p>{label(r.method)}으로 계산한 한 주의 가치</p>
      <strong className="text-3xl text-blue">{won(r.valuation.value)}</strong>
      <p>기준 {won(base.valuation.value)} · 내 답으로 {sign(r.valuation.value-base.valuation.value)}{won(r.valuation.value-base.valuation.value)}</p>
    </div>
    <Note>내 가정에 따른 계산값이에요. 실제 주가를 예측하거나 거래를 권하는 정보가 아니에요.</Note>
    <Details summary="계산 근거와 한계">
      <p>{input.intro}</p>
      <p>{r.valuation.reason}</p>
      {r.valuation.steps.map(([key,x,u],i)=><p key={i}>{key} {typeof x==="number"?fmt.nf(x,4):x}{u}</p>)}
      {[input.cost.why,...r.assumptions,...r.valuation.warnings].map((s,i)=><p key={i}>{s}</p>)}
      {input.engineReceipts.map(id=><p key={id}><Source href={"https://dart.fss.or.kr/dsaf001/main.do?rcpNo="+id}>
        {id===input.receipt?"사업보고서":"분기보고서"}
      </Source></p>)}
    </Details>
    {summary}<p className="mt-6 text-sm text-muted">{r.note}</p>{impacts}
    <Footer><Btn onClick={()=>go(page-1)}>평가법 바꾸기</Btn><Btn variant="primary" onClick={()=>go(1)}>답변 다시 보기</Btn></Footer>
  </Card>;
}
