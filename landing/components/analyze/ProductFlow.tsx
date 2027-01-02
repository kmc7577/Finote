"use client";
import { useEffect, useRef, useState } from "react";
import { ENGINE_BASE, fmt, nextRequest, projectionWorker } from "@/lib/engine";
import { hasBreakdown } from "@/lib/revenue-coverage";
import { peerOptions } from "@/lib/peer-explanation";
import { surveyVersion } from "@/lib/survey-version";
import { productFor } from "@/lib/product-catalog";
import { SamsungOverview } from "./SamsungFlow";
import { businessFocus } from "@/lib/analysis-focus";
import CompanyInsights from "./CompanyInsights";
import { CommonSize } from "./RatioOverview";
import SalesDrivers from "./SalesDrivers";
import guidance from "@/lib/q614-guidance.json";
import prior626 from "@/lib/q626-catalog.json";
import calibrationNotes from "@/lib/q615-evidence.json";
import OperatingBridge from "./OperatingBridge";
import { bridgeLabels, planningNote } from "@/lib/operating-bridge";
import {restricted,studiesOnly} from "@/lib/cohort";
import {useParticipation} from "./Participation";
import Outcome from "./Outcome";
import Feedback from "./Feedback";
import ReportStory from "./ReportStory";
import MethodLesson from "./MethodLesson";
import { MethodIntro } from "./Learn";
import { CompanyNote, SaveAnalysis, draftKey, QuickSave, useAnalysisStore } from "./Library";
import River from "../River";
import CompanyLogo from "../CompanyLogo";
import { AnswerScale } from "../AnswerScale";
import { basis, evidence, productStory, noDirectionNote, scaleNote } from "@/lib/product-story";
import { calculationNote, riskNote } from "@/lib/report-copy";
import { costReversal, gapEok, gapWon, plainReason, scopeAmount, smallGap } from "@/lib/report-story";
import { methodName, percentages, rateText, type Input, type Output, type Question, type Sensitivity } from "@/lib/report-types";
import { blockedReason, methodGuide, valuationDate } from "@/lib/value-bridge";
import { PeerChoice, PeerResult } from "./PeerChoice";
import PdfButton from "./PdfButton";
import { Btn, Details, Footer, Note, Source, Title } from "./ui";

const leads: Record<string, Record<string,string>> = guidance;
const notes: Record<string,{up:string;down:string}> = calibrationNotes;
function reviewedText(input:Input) {
  return productFor(input.code)?.digest===input.inputDigest || prior626[input.code as keyof typeof prior626]?.digest===input.inputDigest;
}
function reasoning(input:Input,q:Question,choice:number){
  if(choice<2 && q.calibration.review520?.down?.version529==="Q6.28") return basis(q,choice);
  const note=reviewedText(input) && notes[q.id];
  if(!note || ![0,1,3,4].includes(choice))return basis(q,choice);
  return note[choice>2?"up":"down"];
}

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
    // Give a dropped connection a way out. Late replies must not replace
    // the fallback chart once the reader has started an analysis.
    const deadline=window.setTimeout(()=>{
      controller.abort();
      setFailed(true);
    },15000);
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
      const picture:Overview|undefined = extra ? await Promise.race([
        extra, new Promise<undefined>(resolve=>window.setTimeout(()=>resolve(undefined),250)),
      ]) : undefined;
      if (!signal.aborted) { setOverview(picture); setInput(data); }
    }
    load().catch(()=>{if(!signal.aborted) setFailed(true);})
      .finally(()=>window.clearTimeout(deadline));
    return ()=>{window.clearTimeout(deadline);controller.abort();};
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
  const { format } = bridgeLabels(sales,op);
  return <dl className="mt-1 flex flex-wrap gap-x-6 gap-y-1 tabular-nums">
    {([[revenue,sales],["영업비용",sales-op],["영업이익",op]] as const).map(([name,value])=>
      <div key={name} className="flex flex-wrap items-baseline gap-x-2">
        <dt>{name}</dt>
        <dd className="font-semibold">{name==="영업이익" ?
          <span className={value>0?"text-up":value<0?"text-down":"text-ink-soft"}>{format(value)}</span> : format(value)}</dd>
      </div>)}
  </dl>;
}

function AnswerPreview({q,index,output,revenue}:{q:Question;index?:number;output?:Output;revenue:string}) {
  const effect=output?.effects.find(e=>e.id===q.id);
  const answer=output?.report.answers[q.id];
  const note=scaleNote(q,index);
  const reversal=effect && costReversal(effect.sales,effect.op,revenue);
  return <div className="naru-impact mt-1 rounded-xl bg-wash px-4 py-3 leading-normal sm:mt-2 sm:py-4">
    <div role="status" aria-atomic="true">
      {index===undefined ? <p>답을 고르면 {revenue}과 영업이익의 변화를 볼 수 있어요.</p>
        : !effect || !answer ? <p>이 답으로 다시 계산하고 있어요.</p>
        : index>=5 ? <p><b>{index===5?"아직 잘 모르는 항목이에요.":"이 질문은 건너뛰었어요."}</b> 전망을 정하지 않고 계산할 때만 기존 수준을 써요.</p>
        : index===2 ? <p><b>{q.driver} 유지 (0%)</b>를 골랐어요. 이 답으로 인한 실적 변화는 없어요.</p>
        : <>
          <p className="font-semibold text-blue-deep">{q.driver} {rateText(answer.pct)}
            {q.relativeLabels && Math.abs(answer.pct)>=50 && <span> · 기존의 약 {(1+answer.pct/100).toLocaleString("ko-KR",{maximumFractionDigits:2})}배</span>}</p>
          {note && <p className="text-note text-ink-soft">{note}</p>}
          <EarningsChange sales={effect.sales} op={effect.op} revenue={revenue}/>
          {reversal && <p className="mt-1 font-medium text-ink">{reversal}</p>}
          {reversal && q.id==="123010-Q04" && <p className="mt-1 text-note">센서 가공은 매출 100원에 연동 비용이 약 140원이에요. 요금만 바뀌어도 같은 비율로 비용이 변한다고 가정했어요. 실제 비용이 그대로라면 결과가 달라져요.</p>}
          <p className="mt-2 text-note text-ink-soft">{output && scopeAmount(q,output.report,revenue)} · 이 답만 ‘{q.choices[2]}’로 바꿔 비교했어요.</p>
        </>}
    </div>
  </div>;
}

function Analysis({input,overview,route,step}:Props & {input:Input; overview?:Overview}) {
  const intro=input.intro.replace("해외 판매와 국내 판매의 여건이 달라 면·스낵을 나눠 봐요.", "국내외 라면과 스낵은 함께 보고, 소스와 냉동식품은 따로 살펴봐요.");
  const revenue = ["323410","035420"].includes(input.code) ? "영업수익" : "매출";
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
    if(active && distance>0 && active.getBoundingClientRect().top-distance>=88)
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
  const [edit,setEdit]=useState<{id:string;index:number;op:number;value:number|null;method:string;choice:string}>();
  const editResult = useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const panel=editResult.current;
    // Only follow a completed change if the user is still in this control.
    if (output && panel && panel.closest("li")?.querySelector("select")===document.activeElement) {
      panel.scrollIntoView({block:"nearest"});
    }
  },[edit,output]);
  function calculate(next:Record<string,number>, selected:string, pick=choice, edited?:string) {
    setEdit(edited && output && answers[edited]!==undefined ? {id:edited,index:answers[edited],op:output.report.opWon,
      value:output.blocked?null:output.report.valuation.value,method:selected,choice:pick}:undefined);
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
  const back = <Btn variant="ghost" className="-ml-3 sm:-ml-6" onClick={()=>go(page-1)}>이전</Btn>;
  const inputRoute=route.split("/").at(-1);
  const old = restricted || studiesOnly || process.env.NEXT_PUBLIC_NARU_GUEST==="1" ? null : <Btn variant="ghost" className="-ml-6" onClick={()=>{location.hash = "#"+inputRoute+"/old";}}>기존 분석과 저장 기록 열기</Btn>;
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
  const store=useAnalysisStore({input,output,answers,choice});
  if(error) return <div className="pt-8"><Note tone="warn">{error} {old?"새로고침하거나 기존 분석을 이용해 주세요.":"새로고침해 주세요."}</Note>{old}</div>;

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
  const count = qs.filter(item=>(drawn?.report.answers[item.id]?.index ?? 5)<5).length;
  const assumed = done && count===0;
  const basisNote = planningNote(input);
  const adjusted = assumed ? basisNote?.replace("기준과 내 전망 모두","조정한 기준에서는") : basisNote;
  const peerIndex=comp ? input.peerProfile?.peers.indexOf(comp.choice) ?? -1 : -1;
  const comparisonOnly=assumed && byValue && peerIndex>=0;
  const valueLabel = comparisonOnly ? input.peerProfile!.names[peerIndex]+" 비중을 높인 예시"
    : assumed ? (adjusted ? "기준 가정의 한 주 가치" : "실적 유지 시 한 주 가치") : "내 예상 한 주 가치";
  const baselineLabel=comparisonOnly ? "기본 비중일 때" : adjusted ? "기준 가정" : "기준 실적 유지";
  const peerLeg=byValue && !!comp;
  const river = <div className={"mx-[calc(50%-50vw)] "+(q?"mb-2 short:mb-2 sm:mb-8":byValue?"mb-5 sm:mb-8":"mb-6 sm:mb-10")}>
    <River
      slim={!!q}
      highlightValue={byValue}
      at={at+(peerLeg?1:0)}
      scale={Math.abs(start ?? 0)*0.1}
      levels={[0,...(drawn ? drawn.path.map(p=>{const v=byValue?p.value:p.op;return v==null||start==null?0:v-start;}) : qs.map(()=>0)),...(peerLeg?[drift]:[])]}
      left={{label:byValue?(assumed && !comparisonOnly?"실적 전망":baselineLabel):(input.planning?.expenseWon?"조정한 기준 영업이익":"기준 영업이익"), value:byValue && assumed && !comparisonOnly ? "보류" : drawn?show(start ?? null):"계산 준비 중"}}
      right={{label:byValue?valueLabel:"예상 영업이익",
        value:drawn?show(end ?? null):"계산 준비 중",
        note:start==null||end==null||!drawn||!Object.keys(answers).length||(byValue && assumed && !comparisonOnly)?undefined:byValue?gapWon(drift):bridgeLabels(drawn.report.salesWon-drawn.base.salesWon,drift).format(drift)}}
      stops={peerLeg||page===0||(done&&n>4)?undefined:qs.map(item=>item.driver)}
      summary={!drawn?"계산을 준비하고 있어요":`${byValue?"한 주의 가치가":"영업이익이"} ${q ? "답에 따라 위아래로 움직이는 뱃길" : `기준 ${show(start ?? null)}에서 ${show(end ?? null)}으로 건너가는 그림`}. 높낮이는 움직임을 강조해요. 실적 질문 ${n}개 중 ${Math.min(n,at)}개를 지났어요.${peerLeg?" 마지막 구간은 비교기업 선택의 영향이에요.":""}`}
    />
  </div>;

  if(!page) return <article className="pt-7 sm:pt-12">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-3 sm:gap-4">
        <CompanyLogo code={input.code} name={input.name} className="naru-intro-logo size-11 text-lg sm:size-14 sm:text-xl"/>
        <div>
          <p className="mb-1 text-sm font-semibold text-blue">기업분석 · {input.code}</p>
          <Title focusKey="intro">{input.name}, 어떤 회사예요?</Title>
        </div>
      </div>
      {Object.keys(answers).length===0 && <Btn className="max-sm:w-full" variant="primary" disabled={!output} onClick={()=>go(1)}>{output?"답하러 가기":"계산 준비 중"}</Btn>}
    </div>
    <p className="mt-4 max-w-3xl text-lg leading-relaxed text-ink-soft">
      {intro.split(/(\d{4}년 \d{1,2}월~\d{4}년 \d{1,2}월)/).map((part,i) =>
        i % 2 ? <span className="inline-block" key={i}>{part}</span> : part)}
    </p>
    {!intro.includes("2027") && <div className="mt-5 flex flex-wrap gap-x-3 gap-y-1 text-note font-semibold text-muted">
      <span>{input.period} 실적</span><span aria-hidden>→</span><span className="text-blue">{input.target_period} 전망</span>
    </div>}
    <p className="mt-3 max-w-3xl leading-relaxed text-ink-soft">
      <b className="text-ink">실적 질문 {n}개</b> · {businessFocus(input) || "답을 고르면 "+revenue+"과 영업이익이 얼마나 달라지는지 볼 수 있어요."}
    </p>
    {Object.keys(answers).length>0 && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-blue-tint p-4">
      <p>이 탭에 이전 답이 <b>{Object.keys(answers).length}개</b> 남아 있어요.</p>
      <div className="flex flex-wrap items-center gap-3">
        <Btn variant="primary" disabled={!output} onClick={()=>go(missing<0?n+1:missing+1)}>{missing<0?"내 전망 보기":(missing+1)+"번부터 이어하기"}</Btn>
        <button type="button" disabled={!output} className="min-h-11 font-semibold text-blue-deep underline underline-offset-4" onClick={()=>{
          if(window.confirm("이 탭에서 답한 내용만 비우고 다시 시작할까요? 내 분석에 저장한 기록은 남아 있어요.")){
            calculate({},input.recommended,"default");go(1);
          }
        }}>새로 시작</button>
      </div>
    </div>}
    {participation}
    {input.reviewNotice && (!(input.automatic==="Q5.12" || input.automatic==="Q5.17") || !hasBreakdown(input.code) || input.code==="051900") &&
      <p className="mt-3 rounded-lg bg-wash p-3">{input.reviewNotice}</p>}
    {overview?.samsung && <SamsungOverview {...overview.samsung}/>}
    <CompanyInsights code={input.code} input={input} output={output} samsung={!!overview?.samsung}/>
    <Details summary={old?"메모와 이전 분석":"개인 메모"}><CompanyNote code={input.code} name={input.name}/>{old}</Details>
  </article>;

  if(q) {
    const group=output?.report.businesses?.find(g=>g.name===q.group);
    const rates = percentages(q);
    return <section className="naru-question">
    {river}
    <p className="mb-1 mt-3 flex flex-wrap items-baseline gap-x-2 font-semibold text-blue short:mt-2 sm:mb-2">
      <span>질문 {page} / {n}</span><span className="font-medium text-ink-soft">{q.product}</span>
    </p>
    <Title focusKey={q.id} dense><span className="sr-only">{input.name}, 질문 {page} / {n}, {q.product}. </span>{q.question}</Title>
    <p className="mb-2 mt-1 max-w-3xl whitespace-pre-line sm:mb-5 sm:mt-3 short:mb-2 short:mt-1 leading-relaxed text-ink-soft short:leading-normal sm:text-lg">{(reviewedText(input) && leads[input.code]?.[q.id])||q.lead}</p>
    <p className="mb-2 font-semibold">{q.driver} <span className="font-normal text-ink-soft">· {input.target_period}까지 한 번만 적용해요.</span> <span className="sr-only">{input.period} 대비 {input.target_period}까지예요.</span></p>
    <div className="[&_button]:text-base">
      <AnswerScale label={q.question} notes={rates.map(rateText)} rates={rates} choices={q.choices} picked={answers[q.id]}
        onPick={i=>{picked.current={id:q.id,scroll:window.scrollY};calculate({...answers,[q.id]:i},method);}}/>
    </div>
    <AnswerPreview q={q} index={answers[q.id]} output={output} revenue={revenue}/>
    <div ref={advance} className="naru-advance max-sm:[&>div]:mt-2 max-sm:[&>div]:pt-2">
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
        : <><p><b>변화 폭의 근거</b> · {reasoning(input,q,answers[q.id])}</p>
          <details><summary className="min-h-11 cursor-pointer py-2 font-semibold text-blue">산정 방법과 출처</summary>
            <p>{basis(q,answers[q.id])}</p><p className="mt-1 text-note text-muted">{evidence(q,answers[q.id])}</p></details></>}
    </Details>
    <CompanyInsights key={"insights-"+q.id} code={input.code} compact/>
    </div>
  </section>;
  }

  // 평가법을 바꾸거나 비교기업을 다시 고르는 동안에도 작성 중인 메모를 유지한다.
  const onReport=page>n+1 && !!shown && !comparing;
  const save=<div key="save" hidden={!onReport}>
    <SaveAnalysis store={store}/>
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
  const summary = <><div className="mt-4 overflow-x-auto"><table className="w-full table-fixed text-right text-sm tabular-nums sm:text-base [overflow-wrap:anywhere]">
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
    <p className="mt-2 text-[0.8125rem] text-muted">{adjusted ?? ("기준 가정은 "+input.period+" 실적 수준이 이어진다고 본 전망이에요.")} {sources}, {asOf}.</p>
  </>;

  // 전체 변화와 달리 각 답의 영향은 다른 답을 고정하고 하나씩 비교한다.
  const sizes = effects.map(e=>(byValue?e.value:e.op) ?? 0);
  const widest = Math.max(...sizes.map(Math.abs));
  const top = sizes.findIndex(v=>Math.abs(v)===widest);
  const alone = widest>0 && (!byValue || effects.every(e=>e.value!=null)) && sizes.every((v,i)=>i===top||Math.abs(v)<widest*0.99);
  const now = byValue?r.valuation.value:r.opWon, from = byValue?base.valuation.value:base.opWon;
  const impacts = <section className="mt-4" aria-busy={!output}>
    <h2 className="font-bold text-xl tracking-[-0.02em] text-ink sm:text-2xl">{assumed?"보류한 질문 다시 보기":"내 답이 만든 차이"}</h2>
    <p className="mt-2 max-w-3xl leading-relaxed text-ink-soft">
      {alone && <>{byValue?"한 주의 가치를":"영업이익을"} 가장 크게 움직인 답은 <b className="text-ink">{qs[top].product}의 {qs[top].driver}</b>{copula(qs[top].driver)}. </>}
      다른 답은 그대로 두고 각 항목만 기준 수준일 때와 비교했어요. 여러 답이 함께 만든 변화가 겹칠 수 있어 아래 차이는 더하지 않아요.
    </p>
    <div role="status" className="z-10 -mx-5 @min-[32rem]:sticky @min-[32rem]:top-16 mt-4 flex flex-wrap items-baseline gap-x-3 border-y border-line bg-paper px-5 py-3 sm:mx-0 sm:px-0">
      <span className="text-note text-ink-soft">{byValue?valueLabel:`${input.target_period} 영업이익 전망`}</span>
      <b className="text-xl text-ink">{byValue?won(now):money(r.opWon)}</b>
      {now==null||from==null?null:now===from?<span className="text-muted">기준과 같음</span>:<b><Delta value={now-from} perShare={byValue}/></b>}
    </div>
    <ul>{effects.map((e,i)=>{
      const v=byValue?e.value:e.op, choice=r.answers[e.id].index!;
      const inferred=noDirectionNote(qs[i],choice);
      const previous=output && edit?.id===e.id && edit.method===method && edit.choice===shown.choice ? edit : undefined;
      // Use the same space before and after an edit. The neutral bar above still
      // compares one answer with the baseline, never with the previous choice.
      const priorAmount=previous ? (byValue ? previous.value : previous.op)
        : now!=null && v!=null ? now-v : null;
      const difference=now!=null && priorAmount!=null ? now-priorAmount : null;
      const tiny=byValue && now!=null && v!=null ? smallGap(now-v,now) : "";
      return <li key={e.id} id={"impact-"+e.id} tabIndex={-1} className="scroll-mt-4 @min-[32rem]:scroll-mt-24 border-b border-line py-4">
        <div className="grid items-center gap-x-8 gap-y-3 md:grid-cols-[1fr_1fr]">
          <div>
            <p className="font-semibold text-ink">{qs[i].question}</p>
            <p className="mt-0.5 text-note text-ink-soft">{qs[i].choices[choice]}
              <span className="ml-2 text-muted">{choice>=5?"판단 보류":choice===2?"지금 수준 유지":qs[i].driver+" "+rateText(r.answers[e.id].pct)}</span></p>
            {choice!==2 && choice<5 && <p className="mt-1 text-note text-ink-soft">{scopeAmount(qs[i],r,revenue)}</p>}
          </div>
          <div>
            <p className="flex flex-wrap items-baseline gap-x-2 text-lg font-bold"><span className="text-note font-medium text-ink-soft">{thing} · 이 답만 기준과 비교</span>{v===0?<span className="font-medium text-muted">변화 없음</span>:<Delta value={v} perShare={byValue}/>}</p>
            {tiny && <p className="text-note text-ink-soft">{tiny}</p>}
            {v==null ? <p className="text-note text-ink-soft">이 답을 기준 수준으로 되돌리면 한 주 가치를 계산할 수 없어 차이도 표시하지 않아요.</p> : <div aria-hidden="true" className="relative mt-1.5 h-2.5 rounded-full bg-line-soft">
              <i className="absolute inset-y-[-3px] left-1/2 w-px bg-muted"/>
              {!!v && <i className={`absolute inset-y-0 rounded-full ${v>0?"left-1/2 bg-up":"right-1/2 bg-down"}`} style={{width:`max(3px,${Math.abs(v)/widest*50}%)`}}/>}
            </div>}
          </div>
        </div>
        {inferred && <p className="mt-3 max-w-prose border-l-2 border-blue pl-3 text-note leading-relaxed text-ink-soft">
          {inferred} {v!=null && now!=null && v!==0 && <b className="text-ink">이 답만 ‘{qs[i].choices[2]}’로 바꾸면 {thing} <span className="inline-block">{byValue?won(now-v):money(now-v)}</span></b>}
        </p>}
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
          <label className="flex max-w-full flex-wrap items-center gap-2 font-semibold text-blue">
            답 바꾸기
            <select aria-label={`답 바꾸기: ${qs[i].question}`} value={answers[e.id]}
              className="min-h-11 min-w-0 max-w-full rounded-xl border border-muted bg-paper px-2 text-base text-ink"
              aria-disabled={!output} onChange={event=>{
                if(output && Number(event.target.value)!==answers[e.id]) calculate({...answers,[e.id]:Number(event.target.value)},method,shown.choice,e.id);
              }}>
              {qs[i].choices.map((name,k)=><option key={k} value={k}>{name}{k<5?" · "+rateText(percentages(qs[i])[k]):""}</option>)}
            </select>
          </label>
        <div ref={previous ? editResult : undefined}
          className={"mt-1 w-full max-w-3xl scroll-mb-4 rounded-lg px-3 pt-2 text-note tabular-nums "+(previous?"bg-blue-tint":"bg-wash")}>
          <div role="status" aria-atomic="true" className="leading-relaxed text-ink-soft">
            {previous && <span className="sr-only">방금 바꾼 답 · {qs[i].choices[previous.index]} → {qs[i].choices[choice]}. </span>}
            <dl className="tabular-nums">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                <dt>{previous ? "바꾸기 전" : "이 답만 유지할 때"}</dt>
                <dd>{priorAmount==null?"비교 불가":show(priorAmount)}</dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 font-semibold text-ink">
                <dt>{previous ? "바꾼 뒤" : "내 답을 반영할 때"}</dt>
                <dd>{show(now)}</dd>
              </div>
            </dl>
            {previous && <span className="sr-only">{thing} <Delta value={difference} perShare={byValue}/></span>}
          </div>
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-2">
            {previous ? <>
              <button type="button" className="min-h-11 font-semibold text-blue-deep underline underline-offset-4" onClick={event=>{
                event.currentTarget.closest("li")?.querySelector("select")?.focus({preventScroll:true});
                calculate({...answers,[e.id]:previous.index},method);
              }}>이전 답으로 되돌리기</button>
              {difference!=null && <b><Delta value={difference} perShare={byValue}/></b>}
            </> : <>
              <span className="text-ink-soft">{byValue?"영업이익 차이":revenue+" 차이"}</span>
              <b><Delta value={byValue?e.op:e.sales}/></b>
            </>}
          </div>
        </div>
        <details className="group mt-1 w-full">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center text-note font-medium text-blue underline decoration-blue/30 underline-offset-4 [&::-webkit-details-marker]:hidden">{v?"왜 이만큼 달라졌나요?":"이 답 자세히 보기"}</summary>
          <div className="max-w-3xl space-y-2 pb-2 leading-relaxed text-ink-soft">
            {choice>=5 ? <p>답을 보류해 계산할 때만 기준 수준을 적용했어요.</p> : choice===2 ?
              <p>기준과 비슷할 것으로 봤어요. 이 답으로 바뀐 금액은 없어요.</p> : <>
              <EarningsChange sales={e.sales} op={e.op} revenue={revenue}/>
              <p>{costReversal(e.sales,e.op,revenue)}</p>
              <p>{reasoning(input,qs[i],choice)}</p>
              <details className="text-note text-ink-soft">
                <summary className="min-h-11 cursor-pointer py-2.5 font-semibold text-blue-deep">자료 출처와 계산 근거</summary>
                <p className="[overflow-wrap:anywhere]">{evidence(qs[i],choice)}</p>
              </details>
            </>}
            <p>{e.scope}</p>
            {previous && <p className="text-note">이전 답 ‘{qs[i].choices[previous.index]}’ 대비 영업이익 <Delta value={r.opWon-previous.op}/></p>}
          </div>
        </details>
        </div>
      </li>;
    })}</ul>
    {r.note && r.note!=="가정에 따른 계산값입니다. 같은 사업의 답변은 서로 영향을 주므로 개별 효과의 합이 전체와 다를 수 있어요." &&
      <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted">{r.note}</p>}
  </section>;

  const salesChange = r.salesWon-base.salesWon;
  const opChange = r.opWon-base.opWon;
  const reversal = costReversal(salesChange,opChange,revenue);
  if(page===n+1) return <>
    {river}
    <Title focusKey="forecast">{assumed?"실적 전망을 모두 보류했어요":input.target_period+" 실적은 이렇게 돼요"}</Title>
    <div className="mt-2 mb-6 leading-relaxed" role="status">
      <p className="font-semibold text-blue-deep">{assumed?(adjusted?"조정한 기준으로 계산한 예시예요.":"계산 예시로 "+input.period+" 실적을 그대로 썼어요."):`전망 ${count}개 반영${count<n?" · 보류 "+(n-count)+"개는 기존 수준 유지":""}`}</p>
      {adjusted ? <p className="mt-1 text-ink-soft">{input.period} 실적에서 일시적인 항목을 조정했어요. {adjusted}</p> :
        !assumed && <p className="mt-1 text-ink-soft">{input.period} 실적이 그대로 이어질 때와 비교한 변화예요.</p>}
      <OperatingBridge sales={salesChange} op={opChange} revenue={revenue}/>
      {reversal && <p className="mt-2 text-note text-ink-soft">{reversal}</p>}
    </div>
    <SalesDrivers input={input} report={r} delta={salesChange} revenue={revenue}/>
    <CommonSize input={input} base={base} report={r} revenue={revenue} period={input.period} target={input.target_period}/>
    <p className="mt-2 text-sm text-muted">{sources} · {asOf} · {input.engineScope==="CFS"?"연결":"별도"}</p>
    <Details summary="실제 금액과 비용 가정">{summary}<p>{plainCost(input.cost.why)}</p></Details>
    <Details summary="실적 답변 수정">{impacts}</Details>
    <MethodIntro input={input} report={r} blocked={shown.blocked}/>
    <Footer>{back}<Btn variant="primary" disabled={!output} onClick={()=>go(comp?n+2:n+3)}>{comp?"비교기업 고르기":shown.blocked?"분석 결과 보기":"예상 한 주 가치 보기"}</Btn></Footer>
    {save}
  </>;
  const unavailable = new Map<string, string[]>();
  for (const m of methods.filter(m=>!m.usable)) {
    const reason = m.state + " · " + blockedReason(m.id,m.reason);
    unavailable.set(reason,[...(unavailable.get(reason) ?? []),m.id]);
  }
  const others = <details className="group border-b border-line">
    <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-3 font-semibold text-blue [&::-webkit-details-marker]:hidden">
      다른 평가법으로 보기
      <svg viewBox="0 0 24 24" className="ml-auto size-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true">
        <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    </summary>
    <p className="max-w-3xl leading-relaxed text-ink-soft">실적 전망은 그대로예요. 평가법마다 가치를 계산하는 날짜와 기준이 달라요.</p>
    <div role="group" aria-label="평가법" aria-busy={!output} className="mt-3 border-t border-line">{methods.filter(m=>m.usable).map(m=>{
      const on=m.id===r.method;
      const needsPeer=choice==="default" && input.peerProfile?.methods[m.id] && !(on && r.noDifference);
      return <button key={m.id} type="button" aria-pressed={on} disabled={!output} onClick={()=>{
        if(on) return;
        calculate(answers,m.id);
        window.scrollTo({top:0,behavior:"instant"});
      }}
        aria-labelledby={"method-"+m.id} aria-describedby={"guide-"+m.id}
        className={`grid min-h-14 w-full grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 border-b border-line py-3 text-left ${on?"text-blue":"text-ink hover:text-blue"}`}>
        <span aria-hidden="true" className={`grid size-6 shrink-0 place-items-center rounded-full border-2 ${on?"border-blue":"border-control"}`}>{on && <i className="size-3 rounded-full bg-blue"/>}</span>
        <span>
          <span id={"method-"+m.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <span className="font-semibold">{label(m.id)}{m.id===input.recommended && <span className="ml-2 inline-block rounded-full bg-blue-tint px-2.5 text-sm">기본 평가법</span>}</span>
            <b className="text-lg">{needsPeer?"비교기업 고르기":won(m.value)}</b>
          </span>
          <span id={"guide-"+m.id} className="mt-1 block text-ink-soft">{methodGuide(m.id)} <span className="inline-block text-note font-semibold">{valuationDate(input,m.id)}</span></span>
        </span>
      </button>;
    })}</div>
    <div className="max-w-3xl py-4 leading-relaxed text-ink-soft">
      <h3 className="font-semibold text-ink">고를 수 없는 평가법</h3>
      <ul className="divide-y divide-line">{Array.from(unavailable,([reason,ids])=><li key={reason} className="space-y-1 py-3">
        {ids.map(id=><p key={id}><b className="text-ink">{label(id)}</b> · {methodGuide(id)}</p>)}
        <p>{reason}</p>
      </li>)}</ul>
    </div>
  </details>;

  const story=productStory(input,shown);
  const feedback = <Feedback hasPeerResult={!!comp} hasValue={!shown.blocked && r.valuation.value!=null} key={input.inputDigest} code={input.code} name={input.name} studyDigest={input.study || input.automatic ? surveyVersion(input.code,input.inputDigest) : undefined}
    options={[...qs.map(item=>({id:item.id,text:item.question})),...(choice!=="default"&&input.peerProfile?[{id:"peer",text:peerOptions(input).question}]:[]),{id:"none",text:"어려운 질문은 없었어요"}]}/>;
  const isDefault = r.method===input.recommended;

  const notice = <p className="mt-3 max-w-[72ch] text-pretty text-note leading-relaxed text-ink-soft">
    {assumed?(adjusted?"조정한 기준으로 계산한 예시예요.":"실적을 그대로 두고 나루의 가정으로 계산한 예시예요."):calculationNote} {riskNote}
  </p>;
  const periodInfo = <>
    <p className="text-note text-ink-soft"><span className="inline-block">{input.period} 기준</span>{" "}<span className="inline-block">→ {input.target_period} 전망</span></p>
    {adjusted && <p className="text-note text-ink-soft">{adjusted}</p>}
    {count<n && <p className="text-note text-ink-soft">{assumed?"실적 전망을 정하지 않아 "+(adjusted?"조정한 기준":"기준 실적")+"으로 계산했어요.":`전망 ${count}개 반영 · 보류 ${n-count}개는 기존 수준 유지`}</p>}
  </>;
  return <>
    {river}
    {shown.blocked ? <>
      <Title focusKey="report">{input.name}의 실적 전망까지 계산했어요</Title>
      {periodInfo}
      <div className="mt-4"><Note tone="warn"><b>{label(r.method)} 계산 보류</b> · {blockedReason(r.method,shown.blocked)}</Note></div>
      {notice}
      {methods.some(m=>m.usable) && <p className="mt-4 text-ink-soft">
        같은 답으로 다른 방법을 선택할 수 있어요. 아래 금액은 방법별 계산 예시예요.
      </p>}
      {others}
    </> : <>
    <Outcome input={input} output={shown}/>
    <div className="mt-3">{periodInfo}</div>
    {input.shareLimit && <p className="mt-2 text-ink-soft">{input.shareLimit}</p>}
    </>}
    {participation}
    {input.reviewNotice && <p className="mt-3 rounded-lg bg-wash p-3"><b>{(input.automatic==="Q5.12" || input.automatic==="Q5.17") ? "계산할 때 참고해 주세요" : "검토 중인 계산 예시예요."}</b> {input.reviewNotice}</p>}
    <div className="mt-5 grid max-w-3xl grid-cols-[repeat(auto-fit,minmax(min(100%,9.25rem),1fr))] items-start gap-2 sm:gap-3">
      <QuickSave store={store}/>
      <PdfButton key={r.method+choice+JSON.stringify(answers)} input={input} output={output} answers={answers} sensitivity={()=>sensitivity(r.method)}/>
    </div>
    {!shown.blocked && notice}
    <details id="impact-list" className="mt-4 max-w-3xl border-y border-line"><summary className="cursor-pointer py-4 font-semibold text-blue">질문별 영향과 답변 수정</summary>
      {impacts}
    </details>
    <ReportStory input={input} output={shown}
      lesson={!shown.blocked && <MethodLesson key={r.method} id={r.method}/>}/>
    <div className="max-w-3xl">{feedback}</div>
    <details className="border-b border-line leading-relaxed [overflow-wrap:anywhere]">
      <summary className="cursor-pointer py-4 font-bold text-blue">{assumed?"기준 실적의 ":"내 답으로 계산한 "}{revenue}과 이익</summary>
      <p className="mb-4 text-ink-soft">{story.guide}</p>
      {story.groups.map(g=><article className="border-t border-line py-4" key={g.group}>
        <h3 className="font-bold">{g.title}</h3>
        <p className="mt-2">{g.bridge}</p>
        {g.interaction && <p className="mt-1">{g.interaction}</p>}
        <p className="mt-2 text-blue-deep">{g.cost}</p>
        {g.limit && <p className="mt-1">{g.limit}</p>}
        <p className="mt-2 text-note text-ink-soft">{g.scopes.join(" ")}</p>
        <p className="mt-1 text-[0.8125rem] text-muted">기준 금액 근거 · {g.source}</p>
        {g.rows.map(row=><div className="mt-4 border-t border-line-soft pt-4" key={row.id}>
          <b>{row.driver} · {row.answer}</b>
          <p>{row.why}</p>
          <p className="mt-1 text-sm text-muted">{row.source}</p>
        </div>)}
      </article>)}
      {story.cpi && <p className="mb-4 text-sm text-muted"><a className="underline" href={story.cpi.url} target="_blank" rel="noopener noreferrer">{story.cpi.caption}</a></p>}
      <div className="mb-5 space-y-2 border-t border-line pt-4">
        <h3 className="font-bold">비용과 이익</h3>
        <p>{story.rule}</p>{input.cost.limit && <p>{input.cost.limit}</p>}
        <strong className="block">{story.earnings}</strong>
        <h3 className="pt-2 font-bold">{label(r.method)} 계산</h3>
        <p>{shown.blocked ? blockedReason(r.method,shown.blocked) : story.valuation}</p>
      </div>
    </details>
    {(isDefault || comp) && <details id="peer-details" className="scroll-mt-28 border-b border-line">
    <summary className="cursor-pointer py-4 font-semibold text-blue">
      {comp ? "평가법과 비교 기준 자세히 보기" : "이 평가법을 기본으로 쓰는 이유"}
    </summary>
    {isDefault && <p className="max-w-3xl leading-relaxed"><b>기본 평가법 · {label(r.method)}</b> · {plainReason(input)}</p>}
    {comp && <PeerResult method={r.method} input={input} comparison={comp} onChange={choose} edit={()=>go(n+2)}/>}
    </details>}
    {!shown.blocked && others}
    <Details summary="실적 전망 금액 보기">
      {summary}
    </Details>
    <Details summary="계산 근거와 한계">
      <p>{intro}</p><p>{input.financial_source}</p>
      <p>{shown.blocked ? blockedReason(r.method,r.valuation.reason) : plainReason(input,r.valuation.reason)}</p>
      {r.valuation.steps?.map(([key,x,u],i)=><p key={i}>{key} {typeof x==="number"?fmt.nf(x,4):x}{u}</p>)}
      {[input.cost.why,r.limitations,...r.assumptions,...(r.valuation.warnings??[])].filter(Boolean).map((s,i)=><p key={i}>{s}</p>)}
      <p>한 주의 가치는 원 단위로 반올림해요. 차이는 반올림 전에 계산하고 1원 미만이면 소수점 아래까지 표시해요.</p>
      {input.engineReceipts.map(id=><p key={id}><Source href={"https://dart.fss.or.kr/dsaf001/main.do?rcpNo="+id}>
        {id===input.receipt?"사업보고서":"분기보고서"} 원문
      </Source></p>)}
    </Details>
    {save}

  </>;
}
