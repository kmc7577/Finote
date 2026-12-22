"use client";
// 간단분석 화면 전체. 계산 코드를 불러온 뒤 주소의 #회사 를 보고 알맞은 흐름을 보여 준다.
import { useEffect, useReducer, useState } from "react";
import Mark from "@/components/Mark";
import { fromAnalyze } from "@/lib/links";
import { ENGINE_BASE, evalGlobal, focusCompany, g, isReady, loadEngine, subscribe } from "@/lib/engine";
import CompanyHome from "./CompanyHome";
import GeneralFlow from "./GeneralFlow";
import { CalculatorSlot } from "./Methods";
import SamsungFlow from "./SamsungFlow";
import ProductFlow from "./ProductFlow";
import { productFor } from "@/lib/product-catalog";
import type { First } from "@/lib/questions.server";
import { Btn, Card } from "./ui";

/* eslint-disable @typescript-eslint/no-explicit-any */

// 제품별 분석의 단계는 주소 끝에 적는다(예: #d271560/2). 그래야 뒤로 가기가 앞 질문으로 간다.
function splitStep(route: string): [string, string] {
  const m = route.match(/^(?!resume\/)(.+)\/(\d{1,2}|old)$/);
  return m ? [m[1], m[2]] : [route, ""];
}

function readHash() {
  const hash = location.hash.slice(1);
  try { return decodeURIComponent(hash); } catch { return hash; }
}

export default function AnalyzeApp({ firsts }: { firsts: Record<string, First> }) {
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  const [progress, setProgress] = useState<[number, number]>([0, 1]);
  const [error, setError] = useState("");
  const [fullRoute, setRoute] = useState(() => (typeof window === "undefined" ? "" : readHash()));

  useEffect(() => {
    const onHash = () => {
      g().__naruCalculator = false;
      setRoute(readHash());
      window.scrollTo({ top: 0, behavior: "instant" });
    };
    // 뒤로 갈 때 브라우저가 앞 화면의 스크롤 위치로 옮기지 않고 늘 질문부터 보이게 한다.
    history.scrollRestoration = "manual";
    addEventListener("hashchange", onHash);
    const off = subscribe(rerender);
    loadEngine((d, t) => setProgress([d, t])).catch((e) => setError(String(e.message || e)));
    return () => {
      removeEventListener("hashchange", onHash);
      history.scrollRestoration = "auto";
      off();
    };
  }, []);

  const ready = isReady();
  const [route, step] = splitStep(fullRoute);
  const resume = route.startsWith("resume/");
  let c: any = null;
  if (ready && route) {
    const id = evalGlobal("canonicalIssuer")(resume ? route.slice(7) : route);
    c = evalGlobal("get")(id);
    if (c && evalGlobal("state").current !== c.id) focusCompany(c.id);
  }
  const calculator = ready && !!g().__naruCalculator;
  const openCalculator = () => rerender();
  // 제품별 분석은 화면 너비를 꽉 채운 강 그림으로 시작하므로 위 여백과 회사 줄을 따로 둔다.
  const product = c && !calculator && !resume && productFor(c.code);

  return (
    <>
      <link rel="stylesheet" href={ENGINE_BASE + "engine.css"} precedence="default" />
      <a
        href="#analyze-main"
        onClick={(event) => {
          event.preventDefault();
          const main = document.getElementById("analyze-main");
          main?.focus({ preventScroll: true });
          main?.scrollIntoView({ block: "start" });
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-paper focus:px-4 focus:py-2"
      >
        본문으로 건너뛰기
      </a>
      <header className="sticky top-0 z-40 border-b border-line bg-paper">
        <div className="mx-auto flex min-h-16 max-w-5xl flex-wrap items-center gap-x-4 gap-y-1 px-5 sm:px-8">
          <a href={fromAnalyze.home} className="flex shrink-0 items-center whitespace-nowrap gap-2 text-[1.35rem] font-bold tracking-[-0.04em] text-ink" aria-label="나루 소개로">
            <Mark className="size-7" />
            나루
          </a>
          {c && (
            <p className="min-w-0 truncate border-l border-line pl-4 font-semibold text-ink">
              {c.name} <span className="ml-1 hidden text-sm font-normal text-muted sm:inline">{c.code}</span>
            </p>
          )}
          {c && (
            <a
              href="#"
              className="ml-auto inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-3 text-[0.95rem] font-medium text-ink-soft hover:bg-blue-tint hover:text-blue"
            >
              <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
                <circle cx="10.7" cy="10.7" r="7.3" fill="none" stroke="currentColor" strokeWidth="2" />
                <path d="m16 16 5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
              다른 회사
            </a>
          )}
        </div>
      </header>

      <main id="analyze-main" tabIndex={-1} className="scroll-mt-20 min-h-[70vh] overflow-x-clip pb-16">
        <div className={"@container mx-auto max-w-5xl px-5 sm:px-8 " + (product ? "" : "pt-8 sm:pt-12")}>
          {error ? (
            <Card>
              <h1 className="text-xl font-bold text-ink">계산 자료를 불러오지 못했어요</h1>
              <p className="mt-2 text-ink-soft">{error} 새로고침해 주세요.</p>
            </Card>
          ) : !ready ? (
            <Card>
              <p className="font-semibold text-ink">공시 자료와 계산 도구를 불러오는 중이에요</p>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={progress[1]} aria-valuenow={progress[0]} aria-label="불러오는 중">
                <i className="block h-full rounded-full bg-blue transition-[width]" style={{ width: `${(100 * progress[0]) / progress[1]}%` }} />
              </div>
              <p className="mt-2 text-sm text-muted">
                {progress[0]} / {progress[1]}
              </p>
            </Card>
          ) : route && !c ? (
            <Card>
              <h1 className="text-xl font-bold text-ink">회사를 찾지 못했어요</h1>
              <p className="mt-2 text-ink-soft">주소의 회사 코드({route})가 나루 자료에 없어요. 회사를 다시 골라 주세요.</p>
              <Btn className="mt-4" variant="primary" onClick={() => (location.hash = "")}>회사 고르기</Btn>
            </Card>
          ) : !c ? (
            <CompanyHome firsts={firsts} />
          ) : (
            <>
              {!product && <CompanyBar c={c} />}
              {calculator ? (
                <Card>
                  <button
                    type="button"
                    onClick={() => g().render()}
                    className="mb-4 inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-[0.95rem] font-medium text-ink-soft hover:bg-wash"
                  >
                    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
                      <path d="m15 6-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    평가법 목록으로
                  </button>
                  <CalculatorSlot />
                </Card>
              ) : product ? (
                <ProductFlow key={c.id} company={c} route={route} step={step} onCalculator={openCalculator} />
              ) : c.id === "ss" ? (
                <SamsungFlow onCalculator={openCalculator} />
              ) : (
                <GeneralFlow key={c.id} c={c} onCalculator={openCalculator} />
              )}
            </>
          )}
        </div>
      </main>
      <footer className="border-t border-line py-10">
        <div className="mx-auto flex max-w-5xl px-5 sm:px-8 flex-col gap-2 text-sm text-muted sm:flex-row sm:justify-between">
          <p className="font-semibold text-ink">저장한 분석은 이 브라우저에만 남아요.</p>
          <p className="max-w-xl sm:text-right">
            나루는 투자 권유가 아니에요. 예상 실적과 한 주의 가치는 사용자의 답과 앱의 가정으로 계산한 값이에요. 실적 자료 출처: 금융감독원 OpenDART 정기보고서
          </p>
        </div>
      </footer>
    </>
  );
}

function CompanyBar({ c }: { c: any }) {
  const badge = g().FinoteCompanyEvidence.badge(c);
  return (
    <div className="mb-5 flex items-center gap-3">
      <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-2xl bg-blue-tint text-sm font-bold text-blue">
        {badge}
      </span>
      <div className="min-w-0">
        <p className="truncate text-lg font-bold text-ink">{c.name}</p>
        <p className="text-sm text-muted">
          {[c.code, c.industry].filter(Boolean).join(" · ")}
        </p>
      </div>
    </div>
  );
}
