import type { ReactNode } from "react";
import { reportStory } from "@/lib/report-story";
import { reportThesis } from "@/lib/report-thesis";
import type { Input, Output } from "@/lib/report-types";
import ValueBridge from "./ValueBridge";

export default function ReportStory({ input, output, lesson }: { input: Input; output: Output; lesson?: ReactNode }) {
  const story = reportStory(input, output);
  const thesis = reportThesis(input, output, story);
  const { outlook } = thesis;
  const { study } = input;
  return <section id="result-story" tabIndex={-1} className="scroll-mt-28 mt-8 max-w-3xl text-pretty leading-relaxed [overflow-wrap:anywhere]">
    <div className="border-t border-line pt-5 sm:pt-6">
      <h2 className="text-balance text-xl font-bold tracking-tight text-ink sm:text-2xl">
        {thesis.claim ? "내 핵심 가정" : story.headline}
      </h2>
      {thesis.claim && <>
        <p className="mt-2 font-semibold text-ink">{thesis.forecast}</p>
        <p className="mt-1 text-ink-soft">{thesis.result}</p>
        {thesis.evidenceGap && <p className="mt-1 text-note text-ink-soft">{thesis.evidenceGap}</p>}
      </>}
      {story.unresolved && <p className="mt-2 text-ink-soft">{story.unresolved}</p>}
      <p className="mt-2 font-semibold text-blue-deep">{story.performance}</p>
      {!!outlook.rows.length && thesis.risk && <details className="mt-1">
        <summary className="min-h-11 cursor-pointer py-2 font-semibold text-blue hover:text-blue-deep">내가 예상한 사업별 변화</summary>
        <p className="text-note text-ink-soft">{input.period} 기준과 비교해 같은 사업의 답을 함께 반영했어요.</p>
        <dl className="mt-2 divide-y divide-line border-y border-line">
          {outlook.rows.map(row => <div key={row.name} className="py-3">
            <dt className="font-semibold">{row.name}</dt>
            <dd className="text-ink-soft">{row.answers}</dd>
            <dd className="mt-1 flex flex-wrap gap-x-4 font-semibold">
              <span>{outlook.revenue} {row.sales}</span><span>영업이익 {row.profit}</span>
            </dd>
          </div>)}
        </dl>
        <p className="py-3 font-semibold text-blue-deep">전사 {outlook.revenue} {outlook.total.sales} → 영업비용 {outlook.total.costs} → 영업이익 {outlook.total.profit}</p>
      </details>}
      {thesis.claim && <h3 className="mt-4 text-balance text-lg font-bold tracking-tight">{story.headline}</h3>}
      {story.answerText && <p className="mt-2 text-ink">{story.answerText}</p>}
      {thesis.note && <p className="mt-1 text-ink-soft">{thesis.note}</p>}
      {story.scope && <p className="mt-2 text-note text-ink-soft">{story.scope} · 이 답 하나가 만든 차이</p>}
      {!!story.flow.length && <dl className="mt-2 grid rounded-xl bg-wash px-4 py-2 tabular-nums sm:grid-cols-3 sm:gap-5 sm:py-4">
        {story.flow.map((row,i)=><div key={row.label} className="flex flex-wrap items-baseline justify-between gap-x-2 py-1 sm:block sm:py-0">
          <dt className="text-ink-soft">{row.label}</dt>
          <dd className={"ml-auto font-bold sm:mt-1 "+(i===2?"text-blue-deep":"text-ink")}>{row.amount}</dd>
        </div>)}
      </dl>}
      {story.caution && <p className="mt-1 text-ink">{story.caution}</p>}
      <p className="mt-2 text-ink-soft">{story.detail}</p>
      {story.combined && <details className="mt-2"><summary className="min-h-11 cursor-pointer py-2 font-semibold text-blue hover:text-blue-deep">다른 답과 함께 보면</summary>
        <p className="text-ink-soft">{story.combined}</p></details>}
      <div className="mt-4 border-l-[3px] border-blue pl-4">
        {thesis.risk && <>
          <h3 className="font-bold text-ink">내 예상이 빗나갈 수 있는 이유</h3>
          <p className="mt-1 text-ink-soft">{thesis.risk}</p>
        </>}
        <h3 className="mt-3 font-bold text-ink">다음 분기에 확인할 것</h3>
        <p className="mt-1 text-ink-soft">{thesis.next}</p>
        {thesis.extra.map(item => <div key={item.id} className="mt-3">
          <h4 className="font-semibold text-ink">{item.title}</h4>
          <p className="text-ink-soft">{item.risk} {item.next}</p>
        </div>)}
        <p className="mt-2 text-note text-ink-soft">{thesis.compare}</p>
      </div>
      <button type="button" className="mt-2 min-h-11 text-left font-semibold text-blue underline underline-offset-4 hover:text-blue-deep"
        onClick={() => {
          const list = document.getElementById("impact-list");
          if (list instanceof HTMLDetailsElement) list.open = true;
          document.getElementById("impact-" + thesis.focusId)?.focus();
        }}>
        답을 바꿔 차이 확인하기 <span aria-hidden="true">↑</span>
      </button>
    </div>
    {story.formula && <p className="mt-2 font-semibold text-blue-deep">{story.formula}</p>}
    {!!story.steps.length && <details id="value-details" className="scroll-mt-28 mt-4 border-y border-line">
      <summary className="cursor-pointer py-4 font-semibold text-blue">실적이 한 주 가치가 되는 과정</summary>
      <div className="pb-5">
        <p className="text-note text-muted">{input.period} 기준 · {input.engineScope==="CFS"?"연결":"별도"}</p>
        <ValueBridge input={input} report={output.report}/>
        <p className="mt-2 text-note text-muted">{story.rounding}</p>
      </div>
    </details>}
    {lesson}
    {study && <details>
      <summary className="min-h-12 cursor-pointer py-3 font-semibold text-blue">변화 폭을 정한 근거</summary>
      <h3 className="font-semibold">{study.name}</h3>
      <p className="text-ink-soft">{study.note}</p>
      {!!study.links?.length && <details>
        <summary className="min-h-11 cursor-pointer py-2 font-medium text-blue">눈금에 쓴 원문 {study.links.length}건</summary>
        <ul className="grid sm:grid-cols-2">
          {study.links.map(({ label, url }) => <li key={label}>
            <a href={url} target="_blank" rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center text-note text-blue underline underline-offset-4">
              {label}<span className="sr-only"> 새 창에서 열기</span>
            </a>
          </li>)}
        </ul>
      </details>}
    </details>}
  </section>;
}
