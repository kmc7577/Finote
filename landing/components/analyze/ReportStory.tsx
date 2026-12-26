import type { ReactNode } from "react";
import { reportStory } from "@/lib/report-story";
import type { Input, Output } from "@/lib/report-types";

export default function ReportStory({ input, output, feedback }: { input: Input; output: Output; feedback?: ReactNode }) {
  const story = reportStory(input, output);
  const { study } = input;
  return <section className="mt-7 max-w-3xl leading-relaxed [overflow-wrap:anywhere]">
    <div className="rounded-2xl bg-blue-tint p-4 sm:p-5">
      <h2 className="font-bold text-ink">{story.headline}</h2>
      {story.answerText && <p className="mt-2 text-ink">{story.answerText}</p>}
      {story.impact && <p className="mt-1 font-medium tabular-nums text-blue-deep">{story.impact}</p>}
      <p className="mt-2 text-ink-soft">{story.detail}</p>
      {story.combined && <p className="mt-3 border-t border-line pt-3 text-ink-soft">{story.combined}</p>}
      {story.unresolved && <p className="mt-2 text-ink-soft">{story.unresolved}</p>}
      <p className="mt-3 text-ink-soft"><b className="text-blue-deep">다음 공시에서</b> {story.next}</p>
      <button type="button" className="mt-2 min-h-11 text-left font-semibold text-blue underline underline-offset-4"
        onClick={() => {
          const list = document.getElementById("impact-list");
          if (list instanceof HTMLDetailsElement) list.open = true;
          document.getElementById("impact-" + story.focusId)?.focus();
        }}>
        답을 바꿔 차이 확인하기 <span aria-hidden="true">↓</span>
      </button>
    </div>
    {feedback}
    <h2 className="mt-6 text-xl font-bold tracking-[-0.02em] text-ink">내 전망이 계산에 들어간 순서</h2>
    <p className="mt-2 text-note text-muted">{input.period} 기준 · {input.engineScope==="CFS"?"연결":"별도"}</p>
    <p className="mt-2 text-ink-soft">{story.performance}</p>
    {study && <div className="mt-3 border-l-2 border-blue pl-3">
      <h3 className="font-semibold text-blue-deep">{study.name}</h3>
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
    </div>}
    {story.steps.length > 0 && <>
      <ol className="mt-4 divide-y divide-line border-y border-line tabular-nums" aria-label="단계별 예상 한 주 가치">
        {story.steps.map(({ label, amount, difference }) => (
          <li key={label} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-3 last:font-bold last:text-blue">
            <span className="mr-auto">{label}</span>
            {difference && <span className="text-note font-medium text-ink-soft"><span className="sr-only">직전 단계와 차이 </span>{difference}</span>}
            <b className="min-w-24 text-right">{amount}</b>
          </li>
        ))}
      </ol>
      {story.formula && <p className="mt-3 font-medium tabular-nums text-blue-deep">{story.formula}</p>}
      {story.explanation && <p className="mt-3 text-ink-soft">{story.explanation}</p>}
      {output.report.comparison?.change ? <p className="mt-2 text-note text-ink-soft">위 표는 실적을 먼저, 비교기업 비중을 나중에 바꿨어요. 답 하나의 영향을 볼 때는 마지막에 고른 비중을 그대로 써서 차이가 다를 수 있어요.</p> : null}
      <p className="mt-2 text-note text-muted">{story.rounding}</p>
    </>}
  </section>;
}
