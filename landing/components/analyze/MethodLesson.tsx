"use client";

import { useEffect, useRef } from "react";
import { lessons, showFirstLesson } from "@/lib/method-lessons";
import { methodName } from "@/lib/report-types";

// 한 사례만 보여 준다. 결과는 리포트와 같은 예시에서 가져온다.
type Flow = [string, ...[string,string][]];
const flows: Record<string,Flow> = {
  per:["옆 빵집처럼 한 해 이익의 10배로 가치를 매겨 볼게요.",
    ["순이익 10만 원 ÷ 100주","한 주 이익 1,000원"],["이익의 10배","1,000원 × 10"]],
  pbr:["배당하고 남긴 이익만큼 순자산이 늘어요. 비슷한 가게처럼 순자산의 1.5배로 볼게요.",
    ["순자산 90만 원 + 이익 15만 원 − 배당 5만 원","100만 원"],["100주로 나누면","한 주당 1만 원"],["순자산의 1.5배","1만 원 × 1.5"]],
  "per-normal":["유난히 잘된 해 대신 평소처럼 매출의 10%가 남는다고 봐요.",
    ["한 주 매출 1만 원 × 10%","평소 이익 1,000원"],["이익의 10배","1,000원 × 10"]],
  psr:["이익이 들쭉날쭉할 때, 얼마나 팔았는지로 비교해요.",
    ["매출 100만 원 ÷ 100주","한 주 매출 1만 원"],["옆집처럼 매출의 2배","1만 원 × 2"]],
  peg:["이익이 자라는 속도에 비해 이익 배수가 얼마나 큰지 봐요.",
    ["이익의 15배로 평가","PER 15배"],["이익이 매년 10% 늘면","15 ÷ 10"]],
  "ev-sales":["매출로 가게 전체의 가치를 구한 뒤 주주 몫을 나눠요.",
    ["매출 100만 원 × 2배","200만 원"],["현금 10만 원을 더하고 빚 30만 원을 빼면","180만 원"],["100주로 나누기","180만 원 ÷ 100"]],
  "ev-ebit":["이자를 내기 전 영업이익으로 가게끼리 비교해요.",
    ["영업이익 10만 원 × 10배","100만 원"],["현금 10만 원을 더하고 빚 30만 원을 빼면","80만 원"],["100주로 나누기","80만 원 ÷ 100"]],
  "ev-ebitda":["예전에 산 오븐 값을 올해 비용으로 나눠 적은 만큼 다시 더해요.",
    ["영업이익 10만 원 + 감가상각비 2만 원","12만 원"],["10배로 보고 현금 10만 원을 더한 뒤 빚 30만 원을 빼면","100만 원"],["100주로 나누기","100만 원 ÷ 100"]],
  dcf:["투자하고 매년 11만 원씩 계속 남아요. 연 10%로 이 돈을 만들려면 지금 얼마가 필요할까요?",
    ["11만 원 ÷ 10%","사업 가치 110만 원"],["현금을 뺀 빚 20만 원 차감","주주 몫 90만 원"],["100주로 나누기","90만 원 ÷ 100"]],
  fcfe:["투자와 빚 상환 후 매년 주주에게 11만 원씩 계속 남는다고 봐요.",
    ["연 10%를 기대하면","11만 원 ÷ 10%"],["주주 몫을 100주로 나누기","110만 원 ÷ 100"]],
  ddm:["내년부터 매년 같은 배당을 계속 받는다면 지금 얼마를 맡긴 것과 같을까요?",
    ["매년 한 주에 받는 배당","110원"],["연 10%를 기대하면","110원 ÷ 10%"]],
  rim:["매년 한 주당 이익 155원을 전부 배당해 순자산은 한 주당 1,000원으로 유지돼요. 연 10%를 기대하면 한 해에 100원을 벌어야 해요.",
    ["매년 이익 155원 − 기대한 100원","55원 더 벌어요"],["연 10%로 환산","55원 ÷ 10% = 550원"],["순자산에 더하기","1,000원 + 550원"]],
  "reverse-dcf":["가게를 100만 원으로 보려면 앞으로 남을 돈이 매년 얼마나 늘어야 할까요?",
    ["내년에 남을 돈 ÷ 가게 가치","8만 원 ÷ 100만 원 = 8%"],["기대 수익률에서 빼기","10% − 8%"]],
  nav:["가게가 가진 재산에서 빚을 빼고 주식 수로 나눠요.",
    ["재산 130만 원 − 빚 30만 원","순자산 100만 원"],["100주로 나누기","100만 원 ÷ 100"]],
  sotp:["빵집은 전부, 카페는 가진 지분만큼만 더해요.",
    ["카페 60만 원 × 지분 50%","30만 원"],["빵집 100만 원을 더하고 본사 빚 30만 원을 빼면","100만 원"],["100주로 나누기","100만 원 ÷ 100"]],
  pffo:["임대 수익을 보려고 건물 감가상각비를 더하고 일회성 매각 이익을 빼요.",
    ["한 주 이익 900원 + 200원 − 100원","한 주 FFO 1,000원"],["비슷한 회사처럼 10배","1,000원 × 10"]],
};

// 첫 칸은 한 주 몫이다. 1.5배처럼 끝에 반 칸이 남아도 같은 눈금을 쓴다.
function MultipleBar({ multiple, result = false }: { multiple: number; result?: boolean }) {
  const units = Math.floor(multiple);
  const fraction = multiple - units;
  return <div aria-hidden="true" className="mt-2 grid h-3 gap-0.5"
    style={{gridTemplateColumns: `repeat(${units}, minmax(0, 1fr))${fraction ? " " + fraction + "fr" : ""}`}}>
    {Array.from({length: Math.ceil(multiple)}, (_, i) =>
      <span key={i} className={result ? "bg-blue" : i === 0 ? "bg-ink" : "bg-line"}/>)}
  </div>;
}

export default function MethodLesson({ id, manualOnly = false }: {
  id: string; manualOnly?: boolean;
}) {
  const panel = useRef<HTMLDetailsElement>(null);
  const math = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!manualOnly && panel.current && math.current)
      return showFirstLesson(id, panel.current, math.current);
  }, [id, manualOnly]);
  if (!Object.hasOwn(lessons, id) || !Object.hasOwn(flows,id)) return null;
  const lesson = lessons[id];
  const [intro,...steps] = flows[id];
  const scenario = lesson.cases[lesson.focus ?? 1];
  const value = scenario.value.toLocaleString("ko-KR",{maximumFractionDigits:2});
  const multiple = Number(scenario.label.match(/^(\d+(?:\.\d+)?)배$/)?.[1]);
  const result = id==="peg"?"PEG":id==="reverse-dcf"?"필요한 연 성장률":"예상 한 주 가치";
  const example = id==="pffo"?"가상 임대 회사":"가상 빵집";
  return <details key={id + manualOnly} ref={panel} data-method-lesson={id}
    className={`group/lesson @container max-w-3xl leading-relaxed text-ink [overflow-wrap:anywhere] ${manualOnly ? "border-b border-line" : "mt-4 border-y border-blue/20"}`}>
    <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 py-3 font-semibold hover:text-blue-deep group-open/lesson:text-blue-deep [&::-webkit-details-marker]:hidden">
      <span>{manualOnly ? methodName(id) : example+" 예시"}</span>
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="size-5 shrink-0 text-blue group-open/lesson:rotate-180">
        <path d="m4 7 6 6 6-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    </summary>
    <div ref={math} data-lesson-math="" className="pb-5">
      <p className="text-pretty text-ink-soft">{manualOnly && <b className="text-blue-deep">{example} 예시 · </b>}{intro}</p>
      <ol className={`mt-3 px-3 py-1 tabular-nums sm:px-5 @max-[15rem]:px-[6px] ${manualOnly ? "bg-wash" : "bg-paper"}`}>
        {steps.map(([text,number],i)=><li key={i} className="py-2.5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <span className="text-ink-soft">{text}</span>
            <b className="ml-auto text-right">{number}</b>
          </div>
          {multiple > 1 && i === steps.length - 2 && <MultipleBar multiple={multiple}/>}
        </li>)}
        <li className="border-t border-blue/25 py-3 font-bold text-blue-deep">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <span>{result}</span>
            <span data-example-result="" className="ml-auto text-right text-[1.375rem] leading-snug tracking-tight @max-[15rem]:text-[1.125rem]">{value}{id==="peg"?"":id==="reverse-dcf"?"%":"원"}</span>
          </div>
          {multiple > 1 && <MultipleBar multiple={multiple} result/>}
        </li>
      </ol>
    </div>
  </details>;
}
