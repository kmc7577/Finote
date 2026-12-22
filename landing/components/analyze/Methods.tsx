"use client";
// 4단계 · 평가법 고르기. 추천·사용 가능 여부와 기본 계산값은 모두 기존 계산 코드(FinoteReview)가 정한다.
import { useEffect, useRef } from "react";
import { evalGlobal, g } from "@/lib/engine";
import { Details, cx } from "./ui";

/* eslint-disable @typescript-eslint/no-explicit-any */

const GROUPS = ["추천", "사용 가능", "비추천", "자료 부족", "적용 불가"] as const;

const tagTone: Record<string, string> = {
  추천: "bg-blue text-white",
  "사용 가능": "bg-blue-tint text-blue",
  비추천: "bg-up-tint text-up",
  "자료 부족": "bg-wash text-muted",
  "적용 불가": "bg-wash text-muted",
};

export function MethodTag({ state }: { state: string }) {
  return (
    <span className={cx("inline-flex rounded-md px-2 py-0.5 text-xs font-semibold", tagTone[state] ?? "bg-wash text-muted")}>
      {state}
    </span>
  );
}

// 평가법 계산기를 연다. 계산기 화면은 기존 코드가 #main 안에 그리고, 새 화면이 그 자리를 보여 준다.
export function openMethod(c: any, id: string, onOpen: () => void) {
  g().__naruCalculator = true;
  onOpen();
  // 계산기가 그려질 자리가 화면에 붙은 뒤 연다.
  requestAnimationFrame(() => g().openValuationMethod(c, id));
}

export function openLab(c: any, id: string, onOpen: () => void) {
  g().__naruCalculator = true;
  onOpen();
  requestAnimationFrame(() => (id === "pbr" ? g().openValuationMethod(c, "PBR") : g().openValuationLab(c, id)));
}

export function MethodsPicker({ c, mode, onOpen }: { c: any; mode: "samsung" | "general"; onOpen: () => void }) {
  const R = g().FinoteReview;
  const rows: any[] = R.assess(c, g().currentProjection(c));
  const list: any[] = evalGlobal("guidedMethods")(c, mode, { assessment: rows });
  const nf = evalGlobal("nf");
  const Lab = g().FinoteValuationLab;

  return (
    <div>
      {GROUPS.map((state) => {
        const items = list.filter((x) => x.state === state);
        if (!items.length) return null;
        const cards = (
          <div className="grid gap-3 sm:grid-cols-2">
            {items.map((x) => {
              const [name, desc] = String(x.label).split(" · ");
              return (
                <button
                  key={x.id}
                  type="button"
                  onClick={() => openMethod(c, x.id, onOpen)}
                  className="group flex min-h-24 flex-col items-start gap-1.5 rounded-2xl border border-line bg-paper p-4 text-left transition-colors hover:border-blue/50 hover:bg-wash"
                >
                  <span className="flex w-full items-center gap-2">
                    <span className="text-lg font-bold tracking-tight text-ink">{name}</span>
                    <MethodTag state={x.state} />
                    <svg viewBox="0 0 24 24" className="ml-auto size-5 text-blue transition-transform group-hover:translate-x-0.5" aria-hidden="true">
                      <path d="m9 6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <span className="text-sm font-medium text-ink-soft">{desc}</span>
                  <span className="text-sm leading-relaxed text-muted">{x.reason}</span>
                </button>
              );
            })}
          </div>
        );
        if (state === "추천" || state === "사용 가능")
          return (
            <section key={state} className="mt-6 first:mt-0">
              <h2 className="mb-3 text-base font-bold text-ink">{state}</h2>
              {cards}
            </section>
          );
        return (
          <Details key={state} summary={`${state} · ${items.length}개`}>
            {cards}
          </Details>
        );
      })}

      <Details summary="16개 평가법 기본 계산 비교">
        <p className="text-sm text-muted">
          같은 전망에서 계산기별 직접 수정 전의 값이에요. 배수는 전망 시점, 할인한 가치는 공시 기준일을 기준으로 해요.
          이름을 누르면 가정과 계산 과정을 볼 수 있어요.
        </p>
        <ul className="mt-3 divide-y divide-line">
          {rows.map(({ id, value, unit, state, reason, ready }) => {
            const label = id === "pbr" ? "PBR" : String(Lab.categories[id].title).split(" · ")[0];
            const amount = ready ? nf(value, unit === "원" ? 0 : 2) + (unit === "비율" ? "" : unit) : "—";
            return (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => openLab(c, id, onOpen)}
                  className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1 py-3 text-left hover:bg-wash/70"
                >
                  <span className="flex items-center gap-2 font-semibold text-ink">
                    {label} <MethodTag state={state} />
                  </span>
                  <b className="text-right tabular-nums text-ink">{amount}</b>
                  <span className="col-span-2 text-sm text-muted">{reason}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </Details>
    </div>
  );
}

// 기존 계산기 화면(#main)을 이 자리로 옮겨 보여 준다. 나갈 때는 원래 자리로 돌려놓는다.
export function CalculatorSlot() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = document.getElementById("main");
    const slot = ref.current;
    if (!host || !slot) return;
    host.hidden = false;
    slot.append(host);
    return () => {
      host.hidden = true;
      host.replaceChildren();
      document.body.append(host);
    };
  }, []);
  return <div ref={ref} className="naru-calculator" />;
}
