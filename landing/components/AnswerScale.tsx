import { press } from "./press";
import styles from "./AnswerScale.module.css";

function Check({ className }: { className: string }) {
  return (
    <svg className={className} aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="m4 10 4 4 8-9" />
    </svg>
  );
}

// 줄어듦에서 늘어남까지 이어진 하나의 눈금. 보기 다섯 개를 따로 떨어진 버튼으로 보이지 않게 한다.
export function AnswerScale({
  choices,
  picked,
  onPick,
  label,
  compact = false,
  notes,
  rates,
}: {
  choices: string[];
  picked?: number;
  onPick: (i: number) => void;
  label: string;
  notes?: readonly string[]; // 보기마다 실제로 적용하는 폭
  rates?: readonly number[]; // 한 질문 안에서만 비교하는 실제 변화율
  compact?: boolean; // 짧은 보기: 좁은 화면에서도 가로로 둔다
}) {
  const largest = rates ? Math.max(0, ...rates.map(Math.abs)) : 0;
  return (
    <div className="naru-answers" role="group" aria-label={label}>
      <div className={`grid overflow-hidden rounded-2xl border border-control ${compact ? `naru-demo-scale ${styles.demo}` : notes ? "naru-scale" : "md:grid-cols-5"}`}>
        {choices.slice(0, 5).map((c, i) => {
          const on = picked === i;
          const rate = rates?.[i] ?? 0;
          return (
            <button
              key={i}
              type="button"
              {...press}
              aria-pressed={on}
              onClick={() => onPick(i)}
              className={`${styles.option} relative flex items-center justify-center gap-1.5 text-balance border-control text-center font-semibold transition-none focus-visible:-outline-offset-4 ${
                compact
                  ? "min-h-16 border-l px-1 py-3 text-sm first:border-l-0 sm:text-note"
                  : notes ? "min-h-11 border-t first:border-t-0" : "min-h-11 border-t px-2 text-note first:border-t-0 md:min-h-16 md:border-l md:border-t-0 md:first:border-l-0"
              } ${on ? "bg-blue text-white data-held:bg-blue-deep focus-visible:outline-white" : "bg-paper text-ink hover:bg-blue-tint data-held:bg-blue-tint"}`}
            >
              {notes ? <>
                <span className="naru-choice-label">{c}</span>
                {largest > 0 && <span className="naru-range" aria-hidden="true">
                  <span style={{width: Math.abs(rate) / largest * 50 + "%", [rate < 0 ? "right" : "left"]: "50%"}} />
                </span>}
                <span className="naru-choice-rate">{notes[i]}</span>
              </> : <span>{c}</span>}
              {on && <Check className="naru-picked" />}
            </button>
          );
        })}
      </div>
      <div className="naru-pass mt-1 flex flex-wrap gap-x-2">
        {choices.slice(5).map((c, k) => {
          const i = k + 5;
          const on = picked === i;
          return (
            <button
              key={i}
              type="button"
              {...press}
              aria-pressed={on}
              onClick={() => onPick(i)}
              className={`${styles.option} inline-flex min-h-11 items-center justify-center gap-1 rounded-lg px-2 text-note font-medium data-held:bg-blue-tint ${on ? "text-blue decoration-blue" : "text-muted decoration-line hover:text-ink"}`}
            >
              <span className="underline underline-offset-4 [text-decoration-color:inherit]">{c}</span>
              <Check className={`size-4 shrink-0 ${on ? "" : "invisible"}`} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
