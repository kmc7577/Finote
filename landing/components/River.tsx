"use client";
import { useLayoutEffect, useRef } from "react";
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
  highlightValue = false,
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
  highlightValue?: boolean; // 최종 결과에서만 한 주 가치를 기준값보다 먼저 읽는다.
  hero?: boolean; // 소개 페이지: 더 넓고 높은 강
}) {
  const n = levels.length - 1;
  // 뒤로 돌아와 답을 고칠 때는 지금 질문 이후의 답을 길에 미리 반영하지 않는다.
  const visible = slim ? levels.slice(0, at + 1) : levels;
  const heights = hero
    ? levels.map(v => 50 - 40 * v / (Math.max(scale, ...levels.map(Math.abs)) || 1))
    : riverHeights(visible, scale);
  const { track, ahead, carrier, past, future, transform } = useCourse([
    at, ...levels.map((_, i) => heights[i] ?? heights.at(-1) ?? 50),
  ]);
  const flat = levels.every(level=>level===0);
  const course = (
    <div className={slim
      ? "relative h-14 short:h-12 sm:h-20"
      : `relative ${highlightValue ? "h-14 sm:h-20" : hero ? "h-12 short:h-9 md:h-24" : flat ? "h-12 md:h-20" : "h-20 md:h-36"}`}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
        <line x1="0" x2="100" y1="50" y2="50" stroke="#fff" strokeOpacity=".4" strokeDasharray="2 6" vectorEffect="non-scaling-stroke" />
        <polyline ref={ahead} points={future} fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="2" strokeDasharray="1 8" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        <polyline ref={track} className="naru-track" points={past} fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <div ref={carrier} className="pointer-events-none absolute inset-0 transition-none" style={{ transform }}>
        <svg
          viewBox="6.3 6.8 19.6 18.4"
          aria-hidden="true"
          className={`-translate-x-1/2 -translate-y-[88%] naru-vessel ${highlightValue ? "w-9 sm:w-12" : slim ? "w-8 short:w-7 sm:w-10" : "w-12 short:w-9 md:w-14"}`}
        >
          <path d={BOAT} fill="#fff" stroke="var(--color-blue)" strokeWidth=".7" strokeLinejoin="round" paintOrder="stroke" />
        </svg>
      </div>
    </div>
  );

  if (slim) {
    return (
      <div className="naru-water overflow-x-clip bg-blue text-white">
        <div role="img" aria-label={summary} className="naru-question-course mx-auto max-w-5xl px-9 pb-2 pt-8 short:pt-7 sm:px-12 sm:pt-10">
          {course}
        </div>
      </div>
    );
  }
  if (highlightValue) {
    return (
      <div className="naru-water overflow-x-clip bg-blue text-white">
        <div className="naru-value-summary mx-auto max-w-3xl px-5 pt-5 pb-3 text-center tabular-nums sm:px-8 sm:pt-7 sm:pb-5">
          <p className="font-medium sm:text-lg">{right.label}</p>
          <p className="naru-share-value mt-1 font-bold" data-long={right.value.length>10 || undefined}>{right.value}</p>
          <div className="mt-2 flex flex-wrap items-baseline justify-center gap-x-2 gap-y-1 text-note">
            <span className="text-white/90">{left.label} <span className="inline-block">{left.value}</span></span>
            {right.note && <span className="inline-block font-semibold">({right.note})</span>}
          </div>
          <div role="img" aria-label={summary} className="mt-7 px-2 sm:mt-9 sm:px-4">
            {course}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="naru-water overflow-x-clip bg-blue text-white">
      <div className={`mx-auto grid ${hero ? "max-w-6xl" : "max-w-5xl"} grid-cols-[repeat(auto-fit,minmax(min(100%,7.5rem),1fr))] gap-x-6 gap-y-3 px-5 py-4 short:py-2 sm:px-8 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)] md:items-center md:gap-x-10 md:py-6`}>
        <ShoreText {...left} />
        <div role="img" aria-label={summary} className={`order-last col-span-full px-4 md:order-none md:col-span-1 ${hero ? "mt-6 short:mt-3 md:mt-0" : "mt-9 md:mt-4"}`}>
          {course}
          {stops && <div aria-hidden="true" className={`mt-1 gap-2 text-center text-[0.9375rem] leading-snug ${hero ? "grid" : "hidden md:grid"}`}
            style={{gridTemplateColumns:`repeat(${n>4 ? 1 : n},minmax(0,1fr))`}}>
            {stops.map((stop,i)=>(n<=4 || i===at-1) && <span key={i}>{stop}</span>)}
          </div>}
        </div>
        <ShoreText {...right} end />
      </div>
    </div>
  );
}

function ShoreText({ label, value, note, source, end }: Shore & { end?: boolean }) {
  return (
    <div className={end ? "text-right" : ""}>
      <p className="text-sm text-white/90">{label}</p>
      <p className="mt-0.5 text-xl font-bold tracking-[-0.03em] lg:text-[1.75rem] lg:leading-tight">{value}</p>
      {note && <p className="mt-0.5 text-sm font-semibold">{note}</p>}
      {source && <p className="mt-1 text-[0.8125rem] text-white/90">{source}</p>}
    </div>
  );
}

// 그림과 같은 크기의 상자를 움직여 배와 실선·점선이 한 좌표를 쓰도록 한다.
function courseGeometry([position, ...rows]: number[]) {
  const n = rows.length - 1;
  const x = (i: number) => n ? (i / n) * 100 : 0;
  const step = Math.max(0, Math.min(position, n));
  const floor = Math.floor(step);
  const base = rows[floor] ?? 50;
  const tipY = base + ((rows[floor + 1] ?? base) - base) * (step - floor);
  const tip = `${x(step)},${tipY}`;
  const points = rows.map((value, i) => `${x(i)},${value}`);
  return {
    past: step > 0 ? [...points.slice(0, Math.ceil(step)), tip].join(" ") : "",
    future: step < n ? [tip, ...points.slice(floor + 1)].join(" ") : "",
    transform: `translate(${x(step)}%, ${tipY}%)`,
  };
}

function useCourse(target: number[]) {
  const track = useRef<SVGPolylineElement>(null);
  const ahead = useRef<SVGPolylineElement>(null);
  const carrier = useRef<HTMLDivElement>(null);
  const last = useRef(target);
  const key = JSON.stringify(target);

  useLayoutEffect(() => {
    const to: number[] = JSON.parse(key);
    const from = last.current;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    // 답을 바꾸거나 뒤로 가면 직전에 그린 위치에서 이어 간다.
    function draw(frame: number[]) {
      last.current = frame;
      const { past, future, transform } = courseGeometry(frame);
      track.current?.setAttribute("points", past);
      ahead.current?.setAttribute("points", future);
      if (carrier.current) carrier.current.style.transform = transform;
    }
    if (from.length !== to.length || motion.matches || document.activeElement?.matches(":focus-visible")) {
      draw(to);
      return;
    }

    if (from.every((v, i) => v === to[i])) return;
    draw(from);
    const start = performance.now();
    let id: number;
    function tick(now: number) {
      const t = motion.matches ? 1 : Math.max(0, Math.min(1, (now - start) / 250));
      const ease = 1 - (1 - t) ** 3;
      draw(t === 1 ? to : to.map((v, i) => from[i] + (v - from[i]) * ease));
      if (t < 1) id = requestAnimationFrame(tick);
    }
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [key]);

  return { track, ahead, carrier, ...courseGeometry(target) };
}
