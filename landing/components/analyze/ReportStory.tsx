import { reportStory } from "@/lib/report-story";
import type { Input, Output } from "@/lib/report-types";

export default function ReportStory({ input, output }: { input: Input; output: Output }) {
  const story = reportStory(input, output);
  return <section className="mt-7 max-w-3xl leading-relaxed [overflow-wrap:anywhere]">
    <div className="rounded-2xl bg-blue-tint p-4 sm:p-5">
      <h2 className="font-bold text-ink">{story.headline}</h2>
      <p className="mt-1 text-ink-soft">{story.detail}</p>
      {story.unresolved && <p className="mt-2 text-ink-soft">{story.unresolved}</p>}
      <button type="button" className="mt-2 min-h-11 text-left font-semibold text-blue underline underline-offset-4"
        onClick={() => {
          const list = document.getElementById("impact-list");
          if (list instanceof HTMLDetailsElement) list.open = true;
          document.getElementById("impact-" + story.focusId)?.focus();
        }}>
        답을 바꿔 차이 확인하기 <span aria-hidden="true">↓</span>
      </button>
    </div>
    <h2 className="mt-6 text-xl font-bold tracking-[-0.02em] text-ink">내 전망이 계산에 들어간 순서</h2>
    <p className="mt-2 text-ink-soft">{story.performance}</p>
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
      {story.explanation && <p className="mt-3 text-ink-soft">{story.explanation}</p>}
      {output.report.comparison?.change ? <p className="mt-2 text-note text-ink-soft">위 표는 실적을 먼저, 비교기업 비중을 나중에 바꿨어요. 답 하나의 영향을 볼 때는 마지막에 고른 비중을 그대로 써서 차이가 다를 수 있어요.</p> : null}
      <p className="mt-2 text-note text-muted">{story.rounding}</p>
    </>}
    <p className="mt-4 text-ink-soft"><b className="text-blue">다음에 볼 것</b> · {story.next}</p>
  </section>;
}
