// 줄어듦에서 늘어남까지 이어진 하나의 눈금. 보기 다섯 개를 따로 떨어진 버튼으로 보이지 않게 한다.
export function AnswerScale({
  choices,
  picked,
  onPick,
  label,
  compact = false,
  notes,
}: {
  choices: string[];
  picked?: number;
  onPick: (i: number) => void;
  label: string;
  notes?: readonly string[]; // 보기마다 실제로 적용하는 폭
  compact?: boolean; // 짧은 보기: 좁은 화면에서도 가로로 둔다
}) {
  return (
    <div role="group" aria-label={label}>
      <div className={`grid overflow-hidden rounded-2xl border border-[#8b9ab8] ${compact ? "grid-cols-[repeat(auto-fit,minmax(min(100%,3.4rem),1fr))]" : "md:grid-cols-5"}`}>
        {choices.slice(0, 5).map((c, i) => {
          const on = picked === i;
          return (
            <button
              key={i}
              type="button"
              aria-pressed={on}
              onClick={() => onPick(i)}
              className={`relative flex items-center justify-center gap-1.5 text-balance border-line text-center font-semibold transition-colors focus-visible:-outline-offset-4 ${
                compact
                  ? "min-h-16 border-l px-1 py-3 text-sm first:border-l-0 sm:text-note"
                  : "min-h-11 border-t px-2 text-note first:border-t-0 md:min-h-16 md:border-l md:border-t-0 md:first:border-l-0"
              } ${on ? "bg-blue text-white focus-visible:outline-white" : "bg-paper text-ink hover:bg-blue-tint active:bg-blue-tint"}`}
            >
              {on && <span aria-hidden="true" className="absolute top-0.5 right-1 text-[11px] leading-none">✓</span>}
              <span className={notes ? "flex-1 md:flex-none" : ""}>{c}{notes && <span className={`ml-2 whitespace-nowrap font-normal md:ml-0 md:mt-0.5 md:block ${on ? "text-white" : "text-muted"}`}>{notes[i]}</span>}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-1 flex flex-wrap gap-x-2">
        {choices.slice(5).map((c, k) => {
          const i = k + 5;
          const on = picked === i;
          return (
            <button
              key={i}
              type="button"
              aria-pressed={on}
              onClick={() => onPick(i)}
              className={`min-h-11 rounded-lg px-2 text-note underline underline-offset-4 ${on ? "font-bold text-blue decoration-blue" : "text-muted decoration-line hover:text-ink"}`}
            >
              {c}
              {on && " (선택함)"}
            </button>
          );
        })}
      </div>
    </div>
  );
}
