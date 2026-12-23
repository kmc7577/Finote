import { reportStory } from "@/lib/report-story";
import type { Input, Output } from "@/lib/report-types";

export default function ReportStory({ input, output }: { input: Input; output: Output }) {
  const story = reportStory(input, output);
  return <section className="mt-7 max-w-3xl leading-relaxed [overflow-wrap:anywhere]">
    <h2 className="text-xl font-bold tracking-[-0.02em] text-ink">내 답을 따라가 볼까요?</h2>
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
      <p className="mt-2 text-note text-muted">{story.rounding}</p>
    </>}
    <div className="mt-5 rounded-2xl bg-blue-tint p-4 sm:p-5">
      <h3 className="font-bold text-ink">{story.headline}</h3>
      <p className="mt-1 text-ink-soft">{story.detail}</p>
      {story.unresolved && <p className="mt-2 text-ink-soft">{story.unresolved}</p>}
      <p className="mt-4 border-t border-line pt-3 text-ink-soft"><b className="text-blue">다음에 볼 것</b> · {story.next}</p>
    </div>
  </section>;
}
