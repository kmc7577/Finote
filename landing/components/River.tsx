import type { ReactNode } from "react";
import { BOAT } from "./Mark";

/*
  나루의 대표 그림: 지금(왼쪽 물가)에서 전망(오른쪽 물가)으로 건너는 강.
  - 가로는 질문 순서, 세로는 기준과의 차이다. 가운데 점선은 지금 수준이 그대로 이어질 때다.
  - at까지는 건너온 길(실선), 그 뒤는 지금까지 답한 대로 이어질 길(점선)이다.
*/
type Shore = { label: string; value: string; note?: string; source?: string };

export default function River({
  levels,
  at,
  scale,
  left,
  right,
  summary,
  stops,
  hero = false,
  slim,
}: {
  levels: number[]; // levels[0]은 늘 0. 질문 수 + 1개
  at: number;
  scale: number; // 이만큼 달라지면 강폭의 위아래 끝에 닿는다
  left: Shore;
  right: Shore;
  summary: string; // 화면 읽기 프로그램이 읽을 한 문장
  stops?: string[];
  slim?: { text: ReactNode }; // 답하는 동안: 질문이 먼저 보이도록 얇게 줄인다
  hero?: boolean; // 소개 페이지: 더 넓고 높은 강
}) {
  const n = levels.length - 1;
  const top = Math.max(scale, ...levels.map(Math.abs)) || 1;
  const x = (i: number) => (n ? (i / n) * 100 : 0);
  const y = (v: number) => 50 - (v / top) * 40;
  const line = (from: number, to: number) =>
    levels.slice(from, to + 1).map((v, i) => `${x(from + i)},${y(v)}`).join(" ");

  if (slim) {
    return (
      <div className="bg-river text-ink">
        <div className="mx-auto max-w-5xl px-5 pb-2.5 pt-2 sm:px-8 sm:pb-4 sm:pt-3">
          <div role="img" aria-label={summary} className="relative mx-4 h-9 sm:h-11">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
              <line x1="0" x2="100" y1="78" y2="78" stroke="var(--color-blue)" strokeOpacity=".45" strokeWidth="2" vectorEffect="non-scaling-stroke" />
              <line x1="0" x2={x(at)} y1="78" y2="78" stroke="var(--color-blue)" strokeWidth="3" vectorEffect="non-scaling-stroke" />
            </svg>
            {levels.map((_, i) => (
              <span key={i} aria-hidden="true" className={`absolute top-[78%] size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-blue ${i <= at ? "bg-blue" : "bg-river"}`} style={{ left: `${x(i)}%` }} />
            ))}
            <svg viewBox="6.3 6.8 19.6 18.4" aria-hidden="true" className="absolute top-[82%] w-9 -translate-x-1/2 -translate-y-full transition-[left] duration-700 ease-out sm:w-11" style={{ left: `${x(at)}%` }}>
              <path d={BOAT} fill="var(--color-blue)" stroke="var(--color-river)" strokeWidth=".7" strokeLinejoin="round" paintOrder="stroke" />
            </svg>
          </div>
          <div className="mt-1 text-[0.95rem] leading-snug">{slim.text}</div>
        </div>
      </div>
    );
  }
  return (
    <div className="bg-river text-ink">
      <div className={`mx-auto grid ${hero ? "max-w-6xl" : "max-w-5xl"} grid-cols-[repeat(auto-fit,minmax(min(100%,7.5rem),1fr))] gap-x-6 gap-y-3 px-5 py-4 sm:px-8 md:grid-cols-[minmax(9rem,auto)_1fr_minmax(9rem,auto)] md:items-center md:gap-x-10 md:py-8`}>
        <ShoreText {...left} />
        <div role="img" aria-label={summary} className="order-last col-span-full mt-1 px-4 md:order-none md:col-span-1 md:mt-0">
          <div className={`relative h-20 ${hero ? "md:h-44" : "md:h-36"}`}>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
              <line x1="0" x2="100" y1="50" y2="50" stroke="var(--color-muted)" strokeOpacity=".6" strokeDasharray="2 6" vectorEffect="non-scaling-stroke" />
              {at < n && (
                <polyline points={line(at, n)} fill="none" stroke="var(--color-blue)" strokeOpacity=".7" strokeWidth="2" strokeDasharray="1 8" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              )}
              {at > 0 && (
                <polyline points={line(0, at)} fill="none" stroke="var(--color-blue)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              )}
            </svg>
            {levels.map((v, i) => (
              <span
                key={i}
                aria-hidden="true"
                className={`absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-blue transition-[top] duration-500 ${i <= at ? "bg-blue" : "bg-river"}`}
                style={{ left: `${x(i)}%`, top: `${y(v)}%` }}
              />
            ))}
            <svg
              viewBox="6.3 6.8 19.6 18.4"
              aria-hidden="true"
              className="absolute w-12 -translate-x-1/2 -translate-y-[88%] transition-[left,top] duration-700 ease-out md:w-14"
              style={{ left: `${x(at)}%`, top: `${y(levels[at] ?? 0)}%` }}
            >
              <path d={BOAT} fill="var(--color-blue)" stroke="var(--color-river)" strokeWidth=".7" strokeLinejoin="round" paintOrder="stroke" />
            </svg>
          </div>
          {stops && (
            <div aria-hidden="true" className="relative mt-1 hidden h-10 text-sm leading-tight md:block">
              {/* 네 곳을 넘으면 이름이 겹치므로 배가 선 곳만 적는다 */}
              {stops.map((s, i) => (n <= 4 || i === at - 1) && (
                <span
                  key={i}
                  className={`absolute text-balance ${i === n - 1 ? "-translate-x-full pl-1 text-right" : n > 4 && i === 0 ? "text-left -translate-x-4" : "-translate-x-1/2 text-center"} ${i < at ? "text-ink" : "text-muted"}`}
                  style={{ left: `${x(i + 1)}%`, width: `${n <= 4 ? Math.min(100 / n, 40) : 40}%` }}
                >
                  {s}
                </span>
              ))}
            </div>
          )}
        </div>
        <ShoreText {...right} end />
      </div>
    </div>
  );
}

function ShoreText({ label, value, note, source, end }: Shore & { end?: boolean }) {
  return (
    <div className={end ? "text-right md:text-left" : ""}>
      <p className="text-sm text-ink-soft">{label}</p>
      <p className="mt-0.5 text-xl font-bold tracking-[-0.03em] md:text-2xl">{value}</p>
      {note && <p className="mt-0.5 text-sm font-semibold">{note}</p>}
      {source && <p className="mt-1 text-[0.8125rem] text-muted">{source}</p>}
    </div>
  );
}
