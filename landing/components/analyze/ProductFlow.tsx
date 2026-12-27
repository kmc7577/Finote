"use client";
import { useEffect, useRef, useState } from "react";
import { ENGINE_BASE, fmt, nextRequest, projectionWorker } from "@/lib/engine";
import { hasBreakdown } from "@/lib/revenue-coverage";
import { productFor } from "@/lib/product-catalog";
import { SamsungOverview } from "./SamsungFlow";
import CompanyInsights from "./CompanyInsights";
import { CommonSize } from "./RatioOverview";
import {restricted} from "@/lib/cohort";
import {useParticipation} from "./Participation";
import Feedback from "./Feedback";
import ReportStory from "./ReportStory";
import { MethodHint, MethodIntro } from "./Learn";
import { CompanyNote, SaveAnalysis, draftKey } from "./Library";
import River from "../River";
import CompanyLogo from "../CompanyLogo";
import { AnswerScale } from "../AnswerScale";
import { basis, evidence, productStory, scaleNote } from "@/lib/product-story";
import { costReversal, gapEok, gapWon, plainReason, scopeAmount, smallGap } from "@/lib/report-story";
import { methodName, percentages, rateText, type Input, type Output, type Question, type Sensitivity } from "@/lib/report-types";
import { PeerChoice, PeerResult } from "./PeerChoice";
import PdfButton from "./PdfButton";
import { Btn, Details, Footer, Note, Source, Title } from "./ui";

type Props = {company:{id:string; code:string}; route:string; step:string};
// 회사 소개의 매출 구성. 삼성전자만 있고 빌드할 때 기존 앱의 함수로 만든다.
type Overview = {samsung?:{f:unknown; filing:unknown}};
const OVERVIEWS = ["005930"];

// 답은 이 창(탭)에만 둔다. 새로고침하거나 뒤로 가도 남고, 창을 닫으면 사라진다.
type Kept = {answers:Record<string,number>; method:string; choice:string; digest?:string};

function readKept(input:Input, route:string):Kept {
  const none:Kept = {answers:{}, method:input.recommended, choice:"default"};
  try {
    const kept = JSON.parse(sessionStorage.getItem(draftKey(input,route)) ?? "null");
    if(!kept || kept.product!==input.inputDigest || kept.receipt!==input.receipt) return none;
    const ids = new Set(input.questions.filter(q=>q.active).map(q=>q.id));
    const answers = Object.fromEntries(Object.entries(kept.answers as Record<string,number>)
      .filter(([id,v])=>ids.has(id) && Number.isInteger(v) && v>=0 && v<=6));
    const p=input.peerProfile;
    const valid=p && p.digest===kept.digest && [...p.peers,"similar","unknown","cancel","skip","default"].includes(kept.choice);
    const method=typeof kept.method==="string" && (!kept.digest || valid) ? kept.method : input.recommended;
    return {answers,method,choice:valid?kept.choice:"default"};
  } catch { return none; }
}
function keep(input:Input, route:string, kept:Kept) {
  try { sessionStorage.setItem(draftKey(input,route), JSON.stringify({...kept,product:input.inputDigest,receipt:input.receipt,digest:input.peerProfile?.digest})); } catch { /* 저장이 막혀도 분석은 계속한다 */ }
}

// AnalyzeApp keys this component by issuer. Never display another company's response.
export default function ProductFlow(props:Props) {
  const code = props.company.code;
  const [input,setInput] = useState<Input>();
  const [overview,setOverview] = useState<Overview>();
  const [failed,setFailed] = useState(false);
  useEffect(()=>{
    const controller = new AbortController();
    const {signal} = controller;
    async function load() {
      const entry = productFor(code,props.route);
      if (!entry) throw Error();
      // 질문을 받는 동안 계산 워커도 함께 준비한다. 실패는 Analysis가 다시 만들면서 알린다.
      try { projectionWorker(code); } catch {}
      // 소개 그림은 없어도 분석할 수 있으므로 실패해도 넘어간다.
      const extra = OVERVIEWS.includes(code)
        ? fetch(ENGINE_BASE+"overview/"+code+".json",{signal}).then(r=>r.ok?r.json():undefined).catch(()=>undefined) : undefined;
      const res = await fetch(ENGINE_BASE+entry.folder+"/"+code+"-"+entry.digest+".json",{signal,cache:"no-cache"});
      if (!res.ok) throw Error();
      const data:Input = await res.json();
      if (data.modelVersion!=="Q4.9" || data.inputDigest!==entry.digest || data.code!==code || data.name!==entry.name || data.questions.length!==entry.questions) throw Error();
      const picture:Overview|undefined = await extra;
      if (!signal.aborted) { setOverview(picture); setInput(data); }
    }
    load().catch(()=>{if(!signal.aborted) setFailed(true);});
    return ()=>controller.abort();
  },[code,props.route]);
  if(failed) return <div className="pt-8"><Note tone="warn">이 회사의 질문을 불러오지 못했어요. 새로고침해 주세요.</Note>
    <Btn onClick={()=>location.reload()}>다시 시도</Btn></div>;
  if(!input) return <p role="status" className="pt-8 text-ink-soft">질문을 불러오고 있어요.</p>;
  return <Analysis {...props} input={input} overview={overview}/>;
}
const label = methodName;
const won = (x:number|null) => x == null ? "계산 보류" : fmt.nf(x,0)+"원";
const money = (x:number) => fmt.krw(x/1e8);
// 받침이 있으면 ‘이에요’, 없으면 ‘예요’
const copula = (word:string) => (word.charCodeAt(word.length-1)-0xac00)%28 ? "이에요" : "예요";
// 자료에 가장 많이 나오는 비용 가정만 쉬운 말로 옮긴다. 뜻은 같고, 원문은 리포트의 계산 근거에 그대로 둔다.
const plainCost = (why:string) => why.trim()==="기준 원가율·판관비율 유지. 사업별 이익률은 전사 평균으로 근사."
  ? "매출에서 만들고 파는 비용이 차지하는 비율은 지금과 같다고 봤어요. 사업마다 남는 정도는 따로 알기 어려워 회사 전체 평균으로 어림했어요."
  : why;
function Delta({value, perShare=false}:{value:number|null; perShare?:boolean}) {
  if(value==null) return <span>계산 보류</span>;
  const formatted = perShare ? gapWon(value) : gapEok(value);
  return <span className={value>0?"text-up":value<0?"text-down":"text-ink-soft"}>
    {formatted}
  </span>;
}

function EarningsChange({sales,op,revenue}:{sales:number;op:number;revenue:string}) {
  return <dl className="mt-1 flex flex-wrap gap-x-6 gap-y-1 tabular-nums">
    {([[revenue,sales],["영업비용",sales-op],["영업이익",op]] as const).map(([name,value])=>
      <div key={name} className="flex flex-wrap items-baseline gap-x-2">
        <dt>{name}</dt><dd className="font-bold"><Delta value={value}/></dd>
      </div>)}
  </dl>;
}

function AnswerPreview({q,index,output,revenue}:{q:Question;index?:number;output?:Output;revenue:string}) {
  const effect=output?.effects.find(e=>e.id===q.id);
  const answer=output?.report.answers[q.id];
  const note=scaleNote(q,index);
  const reversal=effect && costReversal(effect.sales,effect.op,revenue);
  return <div className="mt-1 sm:mt-2 max-w-3xl rounded-2xl bg-wash px-4 py-2 sm:py-3 leading-relaxed">
    <div role="status" aria-atomic="true">
      {index===undefined ? <p>답을 고르면 {revenue}에서 비용을 빼고 얼마가 남는지 보여 드려요.</p>
        : !effect || !answer ? <p>이 답으로 다시 계산하고 있어요.</p>
        : index>=5 ? <p><b>{index===5?"아직 잘 모르는 항목이에요.":"이 질문은 건너뛰었어요."}</b> 전망을 정하지 않고 계산할 때만 기존 수준을 써요.</p>
        : index===2 ? <p><b>{q.driver} 유지 (0%)</b>를 골랐어요. 이 답으로 인한 실적 변화는 없어요.</p>
        : <>
          <p className="font-semibold text-blue-deep">{q.driver} {rateText(answer.pct)}
            {q.relativeLabels && Math.abs(answer.pct)>=50 && <span> · 기존의 약 {(1+answer.pct/100).toLocaleString("ko-KR",{maximumFractionDigits:2})}배</span>}</p>
          {note && <p className="text-note text-ink-soft">{note}</p>}
          <EarningsChange sales={effect.sales} op={effect.op} revenue={revenue}/>
          {reversal && <p className="mt-1 font-medium text-ink">{reversal}</p>}
          <p className="mt-1 text-note text-ink-soft">{output && scopeAmount(q,output.report,revenue)} · 이 답만 ‘{q.choices[2]}’일 때와 비교했어요.</p>
        </>}
    </div>
  </div>;
}

function Analysis({input,overview,route,step}:Props & {input:Input; overview?:Overview}) {
  const revenue = input.code==="323410" ? "영업수익" : "매출";
  const [first] = useState(()=>readKept(input,route));
  const [answers,setAnswers] = useState(first.answers);
  const [method, setMethod] = useState(first.method);
  const [choice,setChoice] = useState(first.choice);
  const [output,setOutput] = useState<Output>();
  // 새 계산이 끝날 때까지 강 그림만 직전 결과를 그대로 둔다. 숫자 설명은 output이 있을 때만 보여 준다.
  const [drawn,setDrawn] = useState<Output>();
  const [error,setError] = useState("");
  const latest = useRef(0);
  const qs = input.questions.filter(q=>q.active);
  const n = qs.length;
  // 답하지 않은 질문을 건너뛴 주소로 들어오면 아직 답하지 않은 첫 질문을 보여 준다.
  const missing = qs.findIndex(item=>answers[item.id]===undefined);
  const wanted = Math.min(Number(step)||0, n+3);
  const page = missing<0 ? wanted : wanted>1 && missing===0 ? 0 : Math.min(wanted, missing+1);
  const q = qs[page-1];
  const advance = useRef<HTMLDivElement>(null);
  const picked = useRef<{id:string; scroll:number} | null>(null);
  // Only reveal the existing controls after a deliberate choice. Never steal focus,
  // hide the chosen answer, or move a page that the reader has already scrolled.
  useEffect(()=>{
    if(!output || !picked.current) return;
    const intent=picked.current;
    picked.current=null;
    const bar=advance.current;
    if(!bar || intent.id!==q?.id || Math.abs(window.scrollY-intent.scroll)>2 ||
       !window.matchMedia("(max-width: 767px)").matches) return;
    const active=bar.parentElement?.querySelector('[aria-pressed="true"]');
    const distance=bar.getBoundingClientRect().bottom+12-window.innerHeight;
    if(active && distance>0 && active.getBoundingClientRect().top-distance>=76)
      window.scrollBy({top:distance,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
  },[output,q]);
  const address = (p:number|"old") => "#"+route+(p ? "/"+p : "");
  useEffect(()=>{
    if(page!==wanted) location.replace("#"+route+(page?"/"+page:""));
  },[page,wanted,route]);
  // 지나온 단계. 화면의 ‘이전’도 브라우저의 뒤로 가기와 같은 길을 되짚는다.
  const trail = useRef<number[]>([]);
  useEffect(()=>{
    const t = trail.current;
    if(t.at(-2)===page) t.pop(); else if(t.at(-1)!==page) t.push(page);
  },[page]);
  function go(p:number) {
    if(p<page && trail.current.at(-2)===p) history.back();
    else location.hash = address(p);
  }
  useEffect(()=>{
    let w:Worker;
    try { w = projectionWorker(input.code); } catch { queueMicrotask(()=>setError("계산 도구를 불러오지 못했어요.")); return; }
    const onMessage = ({data}:MessageEvent<Output>)=>{
      if(data.id!==latest.current) return;
      if(data.error) setError(data.error);
      else { setOutput(data); setDrawn(data); }
    };
    const onError = ()=>setError("계산 도구를 불러오지 못했어요.");
    w.addEventListener("message",onMessage);
    w.addEventListener("error",onError);
    w.postMessage({id:latest.current=nextRequest(),input,answers:first.answers,method:first.method,choice:first.choice,explain:true});
    return ()=>{w.removeEventListener("message",onMessage);w.removeEventListener("error",onError);};
  },[input,first]);
  function calculate(next:Record<string,number>, selected:string, pick=choice) {
    setChoice(pick);
    setOutput(undefined);
    setAnswers(next);
    setMethod(selected);
    keep(input,route,{answers:next,method:selected,choice:pick});
    projectionWorker(input.code).postMessage({id:latest.current=nextRequest(),answers:next,method:selected,choice:pick,explain:true});
  }
  // PDF를 누를 때만 계산한다. 화면 계산과 번호가 섞이지 않게 문자 id를 쓴다.
  function sensitivity(selected:string) {
    return new Promise<Sensitivity>((resolve,reject)=>{
      const w = projectionWorker(input.code), id = "pdf-"+nextRequest();
      const done = ({data}:MessageEvent<{id:string;error?:string;sensitivity?:Sensitivity}>)=>{
        if(data.id!==id) return;
        w.removeEventListener("message",done);
        if(data.sensitivity) resolve(data.sensitivity); else reject(Error(data.error));
      };
      w.addEventListener("message",done);
      w.postMessage({id,answers,method:selected,choice,sensitivity:true});
    });
  }
  const back = <Btn variant="ghost" className="-ml-6" onClick={()=>go(page-1)}>이전</Btn>;
  const inputRoute=route.split("/").at(-1);
  const old = restricted || process.env.NEXT_PUBLIC_NARU_GUEST==="1" ? null : <Btn variant="ghost" className="-ml-6" onClick={()=>{location.hash = "#"+inputRoute+"/old";}}>기존 분석과 저장 기록 열기</Btn>;
  // 강 그림. 평가법을 고르기 전에는 영업이익, 리포트에서는 한 주의 가치로 건넌다.
  // Keep the same DOM while an answer on the report is being recalculated.
  // Never reuse a different method or a different comparison on a new page.
  const shown=output ?? (drawn?.report.method===method && drawn.choice===choice ? drawn : undefined);
  const comp=shown?.report.comparison;
  // The hash is only a navigation hint. A deep link cannot skip an unanswered comparison.
  const comparing=!!comp && (page===n+2 || (page===n+3 && choice==="default"));
  const stage = !page ? "intro" : page<=n ? "questions" : page===n+1 || !shown ? "forecast" : comparing ? "valuation" : "report";
  const participation=useParticipation(input.code,input.inputDigest,
    !route.includes("/") && productFor(input.code)?.digest===input.inputDigest && !error,stage,answers);
  if(error) return <div className="pt-8"><Note tone="warn">{error} 새로고침하거나 기존 분석을 이용해 주세요.</Note>{old}</div>;

  const byValue = page>n+1 && !comparing && !!shown && !shown.blocked;
  const start = drawn && (byValue ? drawn.base.valuation.value : drawn.base.opWon);
  const end = drawn && (byValue ? drawn.report.valuation.value : drawn.report.opWon);
  const drift = start!=null && end!=null ? end-start : 0;
  const done = page>n;
  // 새 답과 그 답으로 계산한 높이가 도착하는 시점을 맞춘다.
  const at = done ? n : page===0 ? 0 : drawn?.report.answers[q.id]?.index == null ? page-1 : page;
  const show = (v:number|null) => v==null ? "계산 보류" : byValue ? won(v) : money(v);
  const thing = byValue ? "예상 한 주 가치" : "영업이익";
  const sources = `금융감독원 OpenDART ${input.engineReceipts.some(id=>id!==input.receipt)?"사업·분기보고서":"사업보고서"}`;
  const asOf = input.engineEnd.replaceAll("-",".")+" 기준";
  const peerLeg=byValue && !!comp;
  const river = <div className={"mx-[calc(50%-50vw)] "+(q?"mb-2 short:mb-2 sm:mb-8":"mb-8 sm:mb-10")}>
    <River
      slim={!!q}
      at={at+(peerLeg?1:0)}
      scale={Math.abs(start ?? 0)*0.1}
      levels={[0,...(drawn ? drawn.path.map(p=>{const v=byValue?p.value:p.op;return v==null||start==null?0:v-start;}) : qs.map(()=>0)),...(peerLeg?[drift]:[])]}
      left={{label:byValue?"모두 비슷하다고 보면":input.period+" 영업이익", value:drawn?show(start ?? null):"계산 준비 중", source:byValue?undefined:`OpenDART, ${asOf}`}}
      right={{label:byValue?"내 예상 한 주 가치":input.target_period+" 영업이익 전망",
        value:drawn?show(end ?? null):"계산 준비 중",
        note:start==null||end==null||!Object.keys(answers).length?undefined:byValue?gapWon(drift):gapEok(drift)}}
      stops={peerLeg||page===0||(done&&n>4)?undefined:qs.map(item=>item.driver)}
      summary={!drawn?"계산을 준비하고 있어요":`${byValue?"한 주의 가치가":"영업이익이"} ${q ? "답에 따라 위아래로 움직이는 뱃길" : `기준 ${show(start ?? null)}에서 ${show(end ?? null)}으로 건너가는 그림`}. 실적 질문 ${n}개 중 ${at}개를 지났어요.${peerLeg?" 마지막 구간은 비교기업 선택의 영향이에요.":""}`}
    />
    {q && <p className="mt-1 px-4 text-center text-[0.8125rem] text-muted">작은 차이가 보이도록 배의 높낮이를 키웠어요.</p>}
  </div>;

  if(!page) return <article className="pt-7 sm:pt-12">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-3 sm:gap-4">
        <CompanyLogo code={input.code} name={input.name} className="size-11 text-lg sm:size-14 sm:text-xl"/>
        <div>
          <p className="mb-1 text-sm font-semibold text-blue">기업분석 · {input.code}</p>
          <Title focusKey="intro">{input.name}, 어떤 회사예요?</Title>
        </div>
      </div>
      <Btn variant="primary" disabled={!output} onClick={()=>go(1)}>{output?"답하러 가기":"계산 준비 중"}</Btn>
    </div>
    <p className="mt-4 max-w-3xl text-lg leading-relaxed text-ink-soft">{input.intro}</p>
    {process.env.NEXT_PUBLIC_NARU_GUEST==="1" && <p className="mt-3 font-semibold text-blue-deep">
      질문 {n}개에 답하면 예상 실적을 볼 수 있어요.{!input.peerProfile&&" 평가 자료가 부족하면 한 주 가치는 표시하지 않아요."}
    </p>}
    {!input.intro.includes("2027") && <div className="mt-5 flex flex-wrap gap-x-3 gap-y-1 text-note font-semibold text-muted">
      <span>{input.period} 실적</span><span aria-hidden>→</span><span className="text-blue">{input.target_period} 전망</span>
    </div>}
    <p className="mt-3 max-w-3xl leading-relaxed text-ink-soft">
      <b className="text-ink">실적 질문 {n}개</b> · 답을 고를 때마다 {revenue}과 영업이익이 얼마나 달라지는지 볼 수 있어요. 모르는 질문은 건너뛰어도 돼요.
    </p>
    {participation}
    {input.reviewNotice && (!(input.automatic==="Q5.12" || input.automatic==="Q5.17") || !hasBreakdown(input.code) || input.code==="051900") &&
      <p className="mt-3 rounded-lg bg-wash p-3">{input.reviewNotice}</p>}
    {overview?.samsung && <SamsungOverview {...overview.samsung}/>}
    <CompanyInsights code={input.code} input={input} output={output} samsung={!!overview?.samsung}/>
    <Details summary={restricted?"개인 메모":"메모와 이전 분석"}><CompanyNote code={input.code} name={input.name}/>{old}</Details>
  </article>;

  if(q) {
    const group=output?.report.businesses?.find(g=>g.name===q.group);
    return <>
    {river}
    <p className="mb-1 sm:mb-2 font-semibold text-blue">질문 {page} / {n} · {q.product}</p>
    <Title focusKey={q.id} dense><span className="sr-only">{input.name}, 질문 {page} / {n}, {q.product}. </span>{q.question}</Title>
    <p className="mb-2 mt-1 max-w-3xl whitespace-pre-line sm:mb-5 sm:mt-3 short:mb-2 short:mt-1 leading-relaxed text-ink-soft short:leading-normal sm:text-lg">{q.lead}</p>
    <p className="mb-2 font-semibold">{q.driver} <span className="font-normal text-ink-soft">· 나루가 정한 변화 폭을 한 번만 적용해요.</span> <span className="sr-only">{input.period} 대비 {input.target_period}까지예요.</span></p>
    <div className="[&_button]:text-base [&_button_span]:min-w-0 [&_button_span_span]:whitespace-normal">
      <AnswerScale label={q.question} notes={percentages(q).map(rateText)} choices={q.choices} picked={answers[q.id]}
        onPick={i=>{picked.current={id:q.id,scroll:window.scrollY};calculate({...answers,[q.id]:i},method);}}/>
    </div>
    <AnswerPreview q={q} index={answers[q.id]} output={output} revenue={revenue}/>
    <div ref={advance} className="max-sm:[&>div]:mt-2 max-sm:[&>div]:pt-2">
      <Footer>{back}<Btn variant="primary" disabled={!output || answers[q.id]===undefined} onClick={()=>go(page+1)}>{page===n?"내 전망 보기":"다음 질문"}</Btn></Footer>
    </div>
    <div className="mt-5">
    <Details key={q.id} summary="내 답은 어디에 들어가나요?">
      <p className="font-bold text-ink">{q.product} · {q.driver}{group && <> · 기준 금액 {money(group.amount)}</>}</p>
      <p>{input.period} 실적에서 {input.target_period}까지의 변화예요. {q.scope}</p>
      <p className="text-[0.8125rem] text-muted">{input.period} · {q.source}</p>
      <p><b>이익을 계산할 때</b> · {plainCost(input.cost.groups?.[q.group]?.why || input.cost.why)}</p>
      {answers[q.id]===undefined || answers[q.id]===2 || answers[q.id]>=5 ?
        <p>{answers[q.id]===undefined?"오르거나 내리는 답을 고르면 참고한 자료도 보여 드려요.":
          answers[q.id]===2?"기준과 비슷할 것으로 봐서 변화율은 0%예요.":"전망을 정하지 않아 변화 폭을 적용하지 않았어요."}</p>
        : <><p><b>변화 폭의 근거</b> · {basis(q,answers[q.id])}</p>
          <p className="text-note text-muted">{evidence(q,answers[q.id])}</p></>}
    </Details>
    <CompanyInsights key={"insights-"+q.id} code={input.code} compact/>
    </div>
  </>;
  }

  // 평가법을 바꾸거나 비교기업을 다시 고르는 동안에도 작성 중인 메모를 유지한다.
  const onReport=page>n+1 && !!shown && !comparing;
  const save=<div key="save" hidden={!onReport}>
    <SaveAnalysis input={input} output={onReport?output:undefined} answers={answers} choice={choice}/>
  </div>;
  if(!shown) return <>{river}<p role="status">같은 전망으로 다시 계산하고 있어요.</p>{save}</>;

  const {report:r,base,methods,effects}=shown;
  const choose=(pick:string)=>{
    calculate(answers,method,pick);
    if(page===n+2) go(n+3);
    else window.scrollTo({top:0,behavior:"instant"});
  };
  if(comparing && comp) return <><PeerChoice input={input} method={method} comparison={comp}
    onChange={choose} onBack={()=>go(n+1)}/>{save}</>;
  const summary = <><div className="mt-4 overflow-x-auto"><table className="w-full table-fixed text-right text-note sm:text-base [overflow-wrap:anywhere]">
    <thead className="text-sm text-muted">
      <tr className="border-b border-ink/60">
        <th scope="col" className="w-[28%] py-2 text-left font-medium">실적</th>
        <th scope="col" className="py-2 font-medium">기준 가정</th>
        <th scope="col" className="py-2 font-semibold text-ink">{input.target_period} 전망</th>
      </tr>
    </thead>
    <tbody>
      {([[revenue,"salesWon"],["영업비용","cost"],["영업이익","opWon"],["순이익","netWon"],["한 주당 이익","eps"],["한 주당 순자산","bps"]] as const).map(([title,k])=>{
        const format=(report:Output["report"])=>k==="cost"?money(report.salesWon-report.opWon):k==="eps"||k==="bps"?won(report[k]):money(report[k]);
        return <tr key={k} className="border-b border-line">
          <th scope="row" className="py-3 text-left font-medium text-ink-soft">{title}</th>
          <td className="pl-1 text-muted">{format(base)}</td>
          <td className="pl-1 font-bold text-ink">{format(r)}</td>
        </tr>;
      })}
    </tbody>
  </table></div>
    <p className="mt-2 text-[0.8125rem] text-muted">기준 가정은 {input.period} 실적 수준이 이어진다고 본 전망이에요. {sources}, {asOf}.</p>
  </>;

  // 전체 변화와 달리 각 답의 영향은 다른 답을 고정하고 하나씩 비교한다.
  const sizes = effects.map(e=>(byValue?e.value:e.op) ?? 0);
  const widest = Math.max(...sizes.map(Math.abs));
  const top = sizes.findIndex(v=>Math.abs(v)===widest);
  const alone = widest>0 && sizes.every((v,i)=>i===top||Math.abs(v)<widest*0.99);
  const now = byValue?r.valuation.value:r.opWon, from = byValue?base.valuation.value:base.opWon;
  const impacts = <section className="mt-4" aria-busy={!output}>
    <h2 className="font-bold text-xl tracking-[-0.02em] text-ink sm:text-2xl">내 답이 만든 차이</h2>
    <p className="mt-2 max-w-3xl leading-relaxed text-ink-soft">
      {alone && <>{byValue?"한 주의 가치를":"영업이익을"} 가장 크게 움직인 답은 <b className="text-ink">{qs[top].product}의 {qs[top].driver}</b>{copula(qs[top].driver)}. </>}
      다른 답은 그대로 두고 각 항목만 기준 수준일 때와 비교했어요. 여러 답이 함께 만든 변화가 겹칠 수 있어 아래 차이는 더하지 않아요.
    </p>
    <div role="status" className="z-10 -mx-5 @min-[32rem]:sticky @min-[32rem]:top-16 mt-4 flex flex-wrap items-baseline gap-x-3 border-y border-line bg-paper px-5 py-3 sm:mx-0 sm:px-0">
      <span className="text-note text-ink-soft">{byValue?"내 예상 한 주 가치":`${input.target_period} 영업이익 전망`}</span>
      <b className="text-xl text-ink">{byValue?won(now):money(r.opWon)}</b>
      {now==null||from==null?null:now===from?<span className="text-muted">기준과 같음</span>:<b><Delta value={now-from} perShare={byValue}/></b>}
    </div>
    <ul>{effects.map((e,i)=>{
      const v=byValue?e.value:e.op, choice=r.answers[e.id].index!;
      const tiny=byValue && now!=null && v!=null ? smallGap(now-v,now) : "";
      return <li key={e.id} id={"impact-"+e.id} tabIndex={-1} className="scroll-mt-40 border-b border-line py-4">
        <div className="grid items-center gap-x-8 gap-y-3 md:grid-cols-[1fr_1fr]">
          <div>
            <p className="font-semibold text-ink">{qs[i].question}</p>
            <p className="mt-0.5 text-note text-ink-soft">{qs[i].choices[choice]}
              <span className="ml-2 text-muted">{choice>=5?"판단 보류":choice===2?"지금 수준 유지":qs[i].driver+" "+rateText(r.answers[e.id].pct)}</span></p>
            {choice!==2 && choice<5 && <p className="mt-1 text-note text-ink-soft">{scopeAmount(qs[i],r,revenue)}</p>}
          </div>
          <div>
            <p className="flex flex-wrap items-baseline gap-x-2 text-lg font-bold"><span className="text-note font-medium text-ink-soft">{thing}</span>{v===0?<span className="font-medium text-muted">변화 없음</span>:<Delta value={v} perShare={byValue}/>}</p>
            {tiny && <p className="text-note text-ink-soft">{tiny}</p>}
            <div aria-hidden="true" className="relative mt-1.5 h-2.5 rounded-full bg-line-soft">
              <i className="absolute inset-y-[-3px] left-1/2 w-px bg-muted"/>
              {!!v && <i className={`absolute inset-y-0 rounded-full ${v>0?"left-1/2 bg-up":"right-1/2 bg-down"}`} style={{width:`max(3px,${Math.abs(v)/widest*50}%)`}}/>}
            </div>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
          <label className="flex max-w-full flex-wrap items-center gap-2 font-semibold text-blue">
            답 바꾸기
            <select aria-label={`답 바꾸기: ${qs[i].question}`} value={answers[e.id]}
              className="min-h-11 min-w-0 max-w-full rounded-xl border border-muted bg-paper px-2 text-base text-ink"
              onChange={event=>calculate({...answers,[e.id]:Number(event.target.value)},method)}>
              {qs[i].choices.map((name,k)=><option key={k} value={k}>{name}{k<5?" · "+rateText(percentages(qs[i])[k]):""}</option>)}
            </select>
          </label>
        <details className="group mt-1">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center text-note font-medium text-blue underline decoration-blue/30 underline-offset-4 [&::-webkit-details-marker]:hidden">{v?"왜 이만큼 달라졌나요?":"이 답 자세히 보기"}</summary>
          <div className="max-w-3xl space-y-2 pb-2 leading-relaxed text-ink-soft">
            {choice>=5 ? <p>답을 보류해 계산할 때만 기준 수준을 적용했어요.</p> : choice===2 ?
              <p>기준과 비슷할 것으로 봤어요. 이 답으로 바뀐 금액은 없어요.</p> : <>
              <EarningsChange sales={e.sales} op={e.op} revenue={revenue}/>
              {byValue && now!=null && v!=null && <p>이 답만 유지할 때 → 내 답을 반영할 때 · {won(now-v)} → {won(now)}</p>}
              <p>{costReversal(e.sales,e.op,revenue)}</p>
              <p>{scaleNote(qs[i],choice)} {basis(qs[i],choice)}</p><p>{evidence(qs[i],choice)}</p>
            </>}
            <p>{e.scope}</p>
          </div>
        </details>
        </div>
      </li>;
    })}</ul>
    {r.note && r.note!=="가정에 따른 계산값입니다. 같은 사업의 답변은 서로 영향을 주므로 개별 효과의 합이 전체와 다를 수 있어요." &&
      <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted">{r.note}</p>}
  </section>;

  if(page===n+1) return <>
    {river}
    <Title focusKey="forecast">내 생각대로면 {input.target_period} 실적은 이렇게 돼요</Title>
    <div className="mt-4 rounded-2xl bg-wash p-4 leading-relaxed [overflow-wrap:anywhere]" role="status">
      <p className="text-ink-soft">{input.period} 실적 수준이 이어질 때와 비교하면</p>
      <EarningsChange sales={r.salesWon-base.salesWon} op={r.opWon-base.opWon} revenue={revenue}/>
      <p className="mt-2 text-note text-ink-soft">{revenue}에서 영업비용을 빼면 영업이익이 남아요. {costReversal(r.salesWon-base.salesWon,r.opWon-base.opWon,revenue)}</p>
    </div>
    <CommonSize input={input} base={base} report={r} revenue={revenue} period={input.period} target={input.target_period}/>
    <p className="mt-2 text-sm text-muted">{sources} · {asOf} · {input.engineScope==="CFS"?"연결":"별도"}</p>
    <Details summary="실제 금액과 비용 가정">{summary}<p>{plainCost(input.cost.why)}</p></Details>
    <Details summary="실적 답변 수정">{impacts}</Details>
    <MethodIntro input={input} report={r} blocked={shown.blocked}/>
    <Footer>{back}<Btn variant="primary" disabled={!output} onClick={()=>go(comp?n+2:n+3)}>{comp?"비교기업 고르기":shown.blocked?"분석 결과 보기":"예상 한 주 가치 보기"}</Btn></Footer>
    {save}
  </>;
  const others = <details className="group mt-6 border-y border-line">
    <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-3 font-semibold text-blue [&::-webkit-details-marker]:hidden">
      다른 평가법으로 보기
      <svg viewBox="0 0 24 24" className="ml-auto size-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true">
        <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    </summary>
    <p className="max-w-3xl leading-relaxed text-ink-soft">답과 실적 전망은 그대로 두고 한 주의 가치를 구하는 방법만 바꿔요.</p>
    <div role="group" aria-label="평가법" aria-busy={!output} className="mt-3 border-t border-line">{methods.filter(m=>m.usable).map(m=>{
      const on=m.id===r.method;
      return <button key={m.id} type="button" aria-pressed={on} disabled={!output} onClick={()=>{
        if(on) return;
        calculate(answers,m.id);
        window.scrollTo({top:0,behavior:"instant"});
      }}
        className={`flex min-h-14 w-full flex-wrap items-center gap-x-4 gap-y-1 border-b border-line py-3 text-left ${on?"text-blue":"text-ink hover:text-blue"}`}>
        <span aria-hidden="true" className={`grid size-6 shrink-0 place-items-center rounded-full border-2 ${on?"border-blue":"border-[#7f8dab]"}`}>{on && <i className="size-3 rounded-full bg-blue"/>}</span>
        <span className="font-semibold">{label(m.id)}{m.state==="추천" && <span className="ml-2 whitespace-nowrap rounded-full bg-blue-tint px-2.5 py-1 text-sm">추천</span>}</span>
        <b className="ml-auto text-lg">{choice==="default" && input.peerProfile?.methods[m.id==="peg"?"per":m.id]?"비교기업 고르기":won(m.value)}</b>
      </button>;
    })}</div>
    <div className="max-w-3xl space-y-2 py-4 text-note leading-relaxed text-ink-soft">
      <p className="font-semibold text-ink">고를 수 없는 평가법</p>
      {methods.filter(m=>!m.usable).map(m=><p key={m.id}><b>{label(m.id)}, {m.state}.</b> {m.reason.replaceAll("Finote","나루").replace("성장률을 역산하려면 비교할 한 주 가격을 입력해 주세요.","나루에서는 현재 주가를 입력받지 않아요.")}</p>)}
    </div>
  </details>;

  const story=productStory(input,shown);
  const feedback = <Feedback key={input.inputDigest} code={input.code} name={input.name} studyDigest={input.study || input.automatic ? input.inputDigest : undefined}
    options={[...qs.map(item=>({id:item.id,text:item.question})),...(choice!=="default"&&input.peerProfile?[{id:"peer",text:input.peerProfile.question}]:[]),{id:"none",text:"어려운 질문은 없었어요"}]}/>;
  const isRecommended = methods.some(m=>m.id===r.method && m.state==="추천");
  const gap=r.valuation.value==null || base.valuation.value==null ? null : r.valuation.value-base.valuation.value;
  const tiny=smallGap(base.valuation.value,r.valuation.value);
  return <>
    {river}
    <p className="mb-2 font-semibold text-blue">{input.period} 기준 → {input.target_period} 전망</p>
    {shown.blocked ? <>
      <Title focusKey="report">{input.name}의 실적 전망까지 계산했어요</Title>
      <div className="mt-4"><Note tone="warn"><b>{label(r.method)} 계산 보류</b> · {shown.blocked}</Note></div>
      {methods.some(m=>m.usable) && <p className="mt-4 text-ink-soft">
        같은 답으로 다른 방법을 선택할 수 있어요. 아래 금액은 방법별 계산 예시예요.
      </p>}
      {others}
    </> : <>
    <Title focusKey="report">{input.name}의 예상 한 주 가치는 {won(r.valuation.value)}이에요</Title>
    {input.shareLimit && <p className="mt-2 text-ink-soft">{input.shareLimit}</p>}
    <p className="mt-2 flex max-w-3xl flex-wrap items-baseline gap-x-2 text-lg leading-relaxed">
      <b>{label(r.method)}{comp && <> · {comp.value.toLocaleString("ko-KR",{maximumFractionDigits:4})}배</>}</b>
      {gap==null ? "기준 가정에서는 금액을 계산할 수 없어요." : gap===0 ? "기준 가정과 같아요." :
        <span>기준 {won(base.valuation.value)} 대비 <b><Delta value={gap} perShare/></b></span>}
    </p>
    <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted">내 답과 나루의 가정으로 계산했어요. {comp && "뱃길의 마지막 구간은 비교기업 선택의 영향이에요. "}실제 주가를 예측하거나 거래를 권하는 정보가 아니에요.</p>
    {tiny && <p className="mt-2 text-blue-deep">{tiny}</p>}
    {r.noDifference && <p className="mt-3 text-ink-soft">어느 비교기업을 선택해도 결과가 같아 기본 비중을 적용했어요.</p>}
    </>}
    {participation}
    {input.reviewNotice && <p className="mt-3 rounded-lg bg-wash p-3"><b>{(input.automatic==="Q5.12" || input.automatic==="Q5.17") ? "계산할 때 참고해 주세요" : "검토 중인 계산 예시예요."}</b> {input.reviewNotice}</p>}
    <ReportStory input={input} output={shown} feedback={feedback}/>
    <details id="impact-list" className="mt-6 border-y border-line"><summary className="cursor-pointer py-4 font-semibold text-blue">질문별 영향과 답변 수정</summary>
      {impacts}
    </details>
    <details className="mt-6 max-w-3xl border-y border-line leading-relaxed [overflow-wrap:anywhere]">
      <summary className="cursor-pointer py-4 font-bold text-blue">내 답이 {revenue}과 이익이 되기까지</summary>
      <p className="mb-4 text-ink-soft">{story.guide}</p>
      {story.groups.map(g=><article className="border-t border-line py-4" key={g.group}>
        <h3 className="font-bold">{g.title}</h3>
        <p className="mt-2">{g.bridge}</p>
        {g.interaction && <p className="mt-1">{g.interaction}</p>}
        <p className="mt-2 text-blue-deep">{g.cost}</p>
        {g.limit && <p className="mt-1">{g.limit}</p>}
        <p className="mt-2 text-note text-ink-soft">{g.scopes.join(" ")}</p>
        <p className="mt-1 text-[0.8125rem] text-muted">기준 금액 근거 · {g.source}</p>
        {g.rows.map(row=><div className="mt-3 rounded-xl bg-wash p-3" key={row.id}>
          <b>{row.driver} · {row.answer}</b>
          <p>{row.why}</p>
          <p className="mt-1 text-sm text-muted">{row.source}</p>
        </div>)}
      </article>)}
      <div className="mb-5 space-y-2 border-t border-line pt-4">
        <h3 className="font-bold">비용과 이익</h3>
        <p>{story.rule}</p>{input.cost.limit && <p>{input.cost.limit}</p>}
        <strong className="block">{story.earnings}</strong>
        <h3 className="pt-2 font-bold">{label(r.method)} 계산</h3>
        <p>{story.valuation}</p>
      </div>
    </details>
    <details className="mt-5 border-t border-line"><summary className="cursor-pointer py-4 font-semibold text-blue">평가법과 비교 기준 자세히 보기</summary>
    {isRecommended && <p className="max-w-3xl leading-relaxed"><b>{label(r.method)} 추천 이유</b> · {plainReason(input)}</p>}
    {comp && <PeerResult input={input} comparison={comp} onChange={choose} edit={()=>go(n+2)}/>}
    <MethodHint id={r.method}/>
    </details>
    {!shown.blocked && others}
    <Details summary="실적 전망 금액 보기">
      {summary}
    </Details>
    <Details summary="계산 근거와 한계">
      <p>{input.intro}</p><p>{input.financial_source}</p>
      <p>{plainReason(input,r.valuation.reason)?.replace("성장률을 역산하려면 비교할 한 주 가격을 입력해 주세요.","나루에서는 현재 주가를 입력받지 않아요.")}</p>
      {r.valuation.steps?.map(([key,x,u],i)=><p key={i}>{key} {typeof x==="number"?fmt.nf(x,4):x}{u}</p>)}
      {[input.cost.why,r.limitations,...r.assumptions,...(r.valuation.warnings??[])].filter(Boolean).map((s,i)=><p key={i}>{s}</p>)}
      <p>한 주의 가치는 원 단위로 반올림해요. 차이는 반올림 전에 계산하고 1원 미만이면 소수점 아래까지 표시해요.</p>
      {input.engineReceipts.map(id=><p key={id}><Source href={"https://dart.fss.or.kr/dsaf001/main.do?rcpNo="+id}>
        {id===input.receipt?"사업보고서":"분기보고서"} 원문
      </Source></p>)}
    </Details>
    <PdfButton key={r.method+choice+JSON.stringify(answers)} input={input} output={output} answers={answers} sensitivity={()=>sensitivity(r.method)}/>
    {save}

  </>;
}
