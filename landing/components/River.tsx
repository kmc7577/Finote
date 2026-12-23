import { riverHeights } from "../lib/river";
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
  scale: number; // 높이 조절에 쓰는 참조 폭
  left: Shore;
  right: Shore;
  summary: string; // 화면 읽기 프로그램이 읽을 한 문장
  stops?: string[];
  slim?: boolean; // 답하는 동안: 질문이 먼저 보이도록 얇게 줄인다
  hero?: boolean; // 소개 페이지: 더 넓고 높은 강
}) {
  const n = levels.length - 1;
  const x = (i: number) => (n ? (i / n) * 100 : 0);
  // 뒤로 돌아와 답을 고칠 때는 지금 질문 이후의 답을 길에 미리 반영하지 않는다.
  const visible = slim ? levels.slice(0, at + 1) : levels;
  const heights = hero
    ? levels.map(v => 50 - 40 * v / (Math.max(scale, ...levels.map(Math.abs)) || 1))
    : riverHeights(visible, scale);
  const y = (i: number) => heights[i] ?? heights.at(-1) ?? 50;
  const line = (from: number, to: number) =>
    levels.slice(from, to + 1).map((_, i) => `${x(from + i)},${y(from + i)}`).join(" ");
  const course = (
    <div className={slim
      ? "relative h-14 short:h-12 sm:h-20"
      : `relative ${hero ? "h-20 md:h-44" : "h-28 md:h-36"}`}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
        <line x1="0" x2="100" y1="50" y2="50" stroke="#fff" strokeOpacity=".4" strokeDasharray="2 6" vectorEffect="non-scaling-stroke" />
        {at < n && (
          <polyline points={line(at, n)} fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="2" strokeDasharray="1 8" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        )}
        {at > 0 && (
          <polyline points={line(0, at)} fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        )}
      </svg>
      {!hero && levels.map((_, i) => i !== at && (
        <span key={i} aria-hidden="true" style={{ left: `${x(i)}%`, top: `${y(i)}%` }}
          className={`absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-white ${i < at ? "bg-white" : "bg-blue opacity-75"}`} />
      ))}
      <svg
        viewBox="6.3 6.8 19.6 18.4"
        aria-hidden="true"
        className={`absolute -translate-x-1/2 -translate-y-[88%] transition-[left,top] duration-500 ease-out ${slim ? "w-8 short:w-7 sm:w-10" : "w-12 md:w-14"}`}
        style={{ left: `${x(at)}%`, top: `${y(at)}%` }}
      >
        <path d={BOAT} fill="#fff" stroke="var(--color-blue)" strokeWidth=".7" strokeLinejoin="round" paintOrder="stroke" />
      </svg>
    </div>
  );

  if (slim) {
    return (
      <div className="bg-blue text-white">
        <div role="img" aria-label={summary} className="mx-auto max-w-5xl px-9 pb-2 pt-8 short:pt-7 sm:px-12 sm:pt-10">
          {course}
        </div>
      </div>
    );
  }
  return (
    <div className="bg-blue text-white">
      <div className={`mx-auto grid ${hero ? "max-w-6xl" : "max-w-5xl"} grid-cols-[repeat(auto-fit,minmax(min(100%,7.5rem),1fr))] gap-x-6 gap-y-3 px-5 py-4 sm:px-8 md:grid-cols-[minmax(9rem,auto)_1fr_minmax(9rem,auto)] md:items-center md:gap-x-10 md:py-8`}>
        <ShoreText {...left} />
        <div role="img" aria-label={summary} className={`order-last col-span-full px-4 md:order-none md:col-span-1 ${hero ? "mt-7 md:mt-0" : "mt-9 md:mt-4"}`}>
          {course}
          {stops && (
            <div aria-hidden="true" className="relative mt-1 hidden h-10 text-sm leading-tight md:block">
              {/* 네 곳을 넘으면 이름이 겹치므로 배가 선 곳만 적는다 */}
              {stops.map((s, i) => (n <= 4 || i === at - 1) && (
                <span
                  key={i}
                  className={`absolute text-balance ${i === n - 1 ? "-translate-x-full pl-1 text-right" : n > 4 && i === 0 ? "text-left -translate-x-4" : "-translate-x-1/2 text-center"} ${i < at ? "text-white" : "text-white/90"}`}
                  style={{ left: `${x(i + 1)}%`, width: `${n <= 4 ? Math.min(100 / n, 40) : 40}%` }}
                >
                  {s}
                </span>
              ))}
            </div>
          )}
        </div>
        <ShoreText {...right} end />
        {!hero && <p className="order-last col-span-full text-center text-sm text-white/90">
          작은 변화도 보이도록 높이 차이를 키웠어요. 금액은 숫자로 확인해 주세요.
        </p>}
      </div>
    </div>
  );
}

function ShoreText({ label, value, note, source, end }: Shore & { end?: boolean }) {
  return (
    <div className={end ? "text-right md:text-left" : ""}>
      <p className="text-sm text-white/90">{label}</p>
      <p className="mt-0.5 text-xl font-bold tracking-[-0.03em] md:text-2xl">{value}</p>
      {note && <p className="mt-0.5 text-sm font-semibold">{note}</p>}
      {source && <p className="mt-1 text-[0.8125rem] text-white/90">{source}</p>}
    </div>
  );
}
