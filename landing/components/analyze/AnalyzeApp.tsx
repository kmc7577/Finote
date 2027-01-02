"use client";
// 간단분석 화면 전체. 계산 코드를 불러온 뒤 주소의 #회사 를 보고 알맞은 흐름을 보여 준다.
import { useEffect, useReducer, useState, useSyncExternalStore } from "react";
import {guestMode} from "./GuestFeedback";
import {invited,restricted,studiesOnly} from "@/lib/cohort";
import Mark from "@/components/Mark";
import { issuerFor } from "@/lib/company-list";
import CompanyLogo, { previewSheets } from "@/components/CompanyLogo";
import { logosOn } from "@/lib/logo";
import { fromAnalyze } from "@/lib/links";
import { ENGINE_BASE, evalGlobal, focusCompany, g, isReady, loadEngine, subscribe } from "@/lib/engine";
import { Library, CompanyNote } from "./Library";
import Learn from "./Learn";
import CompanyInsights from "./CompanyInsights";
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

function onRoute(changed: () => void) {
  const onHash = () => {
    g().__naruCalculator = false;
    changed();
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  addEventListener("hashchange", onHash);
  return () => removeEventListener("hashchange", onHash);
}

export default function AnalyzeApp({ firsts }: { firsts: Record<string, First> }) {
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  const [progress, setProgress] = useState<[number, number]>([0, 1]);
  const [error, setError] = useState("");
  const fullRoute = useSyncExternalStore(onRoute, readHash, () => "");

  const [route, step] = splitStep(fullRoute);
  const resume = route.startsWith("resume/");
  const calculator = isReady() && !!g().__naruCalculator;
  // 제품별 분석은 회사 이름표와 그 회사의 자료만으로 연다. 나머지 화면만 전체 계산 자료를 받는다.
  const menu = route === "library" || route === "learn";
  const saved = route.match(/^saved\/[^/]+\/(?:(?:refined|researched|plain|tuned|checked|grounded|spaced|aligned|reviewed|latest|auto|classic|focus|study)\/)?([^/]+)$/);
  const issuer = resume || menu ? undefined : issuerFor(saved?.[1] ?? route.replace(/^(?:refined|researched|plain|tuned|checked|grounded|spaced|aligned|reviewed|latest|auto|classic|focus|study)\//,""));
  const reviewed = issuer && productFor(issuer.code);
  const old = !!reviewed && step === "old";
  const product = !!reviewed && !old && !calculator;
  const profile = !!issuer && !reviewed && !step && !saved && !calculator;
  const outside = (studiesOnly && !!route && !menu && (!reviewed || old || resume || (!saved && route.includes("/")))) ||
    (guestMode && !!route && !menu && !saved && !resume && (!reviewed || old || route.includes("/"))) || restricted && !!route && !menu && (!issuer || !invited(issuer.code) || old || resume || (!saved && route.includes("/")));
  const needEngine = !outside && !!route && !menu && !profile && !product;
  const ready = !needEngine || isReady();

  useEffect(() => {
    delete document.documentElement.dataset.route;
    // 뒤로 갈 때 브라우저가 앞 화면의 스크롤 위치로 옮기지 않고 늘 질문부터 보이게 한다.
    history.scrollRestoration = "manual";
    const off = subscribe(rerender);
    return () => {
      history.scrollRestoration = "auto";
      off();
    };
  }, []);
  useEffect(() => {
    if (needEngine) loadEngine((d, t) => setProgress([d, t])).catch((e) => setError(String(e.message || e)));
  }, [needEngine]);

  let c: any = (product || profile) ? issuer : null;
  if (needEngine && ready) {
    const id = evalGlobal("canonicalIssuer")(resume ? route.slice(7) : route);
    c = evalGlobal("get")(id);
    if (c && evalGlobal("state").current !== c.id) focusCompany(c.id);
  }
  const openCalculator = () => rerender();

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
        className="fixed left-4 top-4 z-50 pointer-events-none opacity-0 focus:pointer-events-auto rounded-lg bg-paper px-4 py-3 focus:opacity-100"
      >
        본문으로 건너뛰기
      </a>
      <header className={`${c ? "naru-company-header sticky" : "sm:sticky"} top-0 z-40 border-b border-line bg-paper`}>
        <div className="mx-auto flex min-h-16 max-w-5xl flex-wrap items-center gap-x-2 gap-y-1 px-5 py-2 sm:px-8">
          <a href={fromAnalyze.home} className="flex min-h-11 shrink-0 items-center whitespace-nowrap gap-2 text-[1.35rem] font-bold tracking-[-0.04em] text-ink" aria-label="나루 소개로">
            <Mark className="size-7" />
            <span className="naru-brand-name">나루</span>
          </a>
          {c && (
            <p className="min-w-0 flex-1 border-l border-line pl-2 font-semibold text-ink">
              {c.name} <span className="ml-1 hidden text-sm font-normal text-muted sm:inline">{c.code}</span>
            </p>
          )}
          {!c && <nav aria-label="분석 메뉴" className="naru-tabs ml-auto">
            {[["","기업분석"],["learn","밸류에이션 기법"],["library","내 분석"]].map(([id,name])=>
              <a key={id} href={"#"+id} aria-current={route===id?"page":undefined}>{id==="learn" ? <><span className="naru-full-label">{name}</span><span className="naru-short-label">평가법</span></> : name}</a>)}
          </nav>}
          {c && (
            <a
              href="#" aria-label="다른 회사"
              className="ml-auto inline-flex min-h-11 shrink-0 items-center gap-1.5 pl-2 text-note font-medium text-blue-deep hover:underline underline-offset-4"
            >
              <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
                <circle cx="10.7" cy="10.7" r="7.3" fill="none" stroke="currentColor" strokeWidth="2" />
                <path d="m16 16 5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
              <span className="naru-switch-name">다른 회사</span>
            </a>
          )}
        </div>
      </header>

      <main id="analyze-main" tabIndex={-1} className="scroll-mt-20 min-h-dvh overflow-x-clip pb-16">
        <p role="status" className="route-wait px-5 pt-8 text-center text-ink-soft">회사 자료를 여는 중이에요.</p>
        <div className={"@container mx-auto max-w-5xl px-5 sm:px-8 " + (product ? "" : "pt-8 sm:pt-12")}>
          {outside ? <Card>
            <h1 className="text-xl font-bold">{guestMode || studiesOnly?"베타에 포함되지 않은 분석이에요":"이번 초대에서 분석할 수 없는 회사예요"}</h1>
            <a href="#" className="inline-block py-4 font-semibold text-blue">분석할 회사 찾기</a>
          </Card> : error && needEngine ? (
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
          ) : route === "library" ? <Library /> : route === "learn" ? <Learn /> : profile && issuer ? (
            <>
              <CompanyBar c={issuer}/>
              <h1 className="mb-3 text-2xl font-bold">{issuer.name}의 실적 흐름</h1>
              <p className="mb-4 text-ink-soft">이 회사는 아직 제품별 질문을 준비 중이에요. 지난 실적을 살펴보거나 기존 방식으로 분석할 수 있어요.</p>
              <Btn variant="primary" onClick={()=>{location.hash=route+"/old";}}>기존 간단분석 시작</Btn>
              <CompanyInsights key={issuer.code} code={issuer.code}/>
              <CompanyNote key={issuer.code+"-note"} code={issuer.code} name={issuer.name}/>
            </>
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
              {old && <Btn className="mb-4" onClick={() => { location.hash = "#" + route; }}>제품별 분석으로 돌아가기</Btn>}
              {!product && <CompanyBar c={c} />}
              {calculator ? (
                <Card>
                  <button
                    type="button"
                    onClick={() => g().render()}
                    className="mb-4 inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-note font-medium text-ink-soft hover:bg-wash"
                  >
                    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
                      <path d="m15 6-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    평가법 목록으로
                  </button>
                  <CalculatorSlot />
                </Card>
              ) : product ? (
                <ProductFlow key={route} company={c} route={route} step={step} />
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
          <div><nav aria-label="바로 가기" className="mb-3 flex flex-wrap gap-x-4 font-semibold text-blue">
            <a className="py-2" href="#">기업분석</a><a className="py-2" href="#learn">밸류에이션 기법</a><a className="py-2" href="#library">내 분석</a>
            {guestMode && <a className="py-2" href="/privacy/">개인정보 처리방침</a>}
            {process.env.NEXT_PUBLIC_NARU_INVITE_BETA==="1" && <a className="py-2" href="/withdraw">전송 기록 삭제</a>}
            {guestMode && process.env.NEXT_PUBLIC_NARU_BETA==="1" && <a href="/sources/" className="py-2">자료 출처</a>}
          </nav><p>저장한 분석은 이 브라우저에만 남아요.{guestMode&&process.env.NEXT_PUBLIC_NARU_ANALYSIS_ONLY!=="1"&&<> 보낸 설문은 <a className="underline" href="#library">내 분석</a>에서 확인할 수 있어요.</>}</p></div>
          <p className="max-w-xl sm:text-right">
            나루는 투자 권유가 아니에요. 예상 실적과 한 주의 가치는 사용자의 답과 앱의 가정으로 계산한 값이에요. 실적 자료 출처: 금융감독원 OpenDART 정기보고서
            {(logosOn || previewSheets) && (
              <>
                . 로고는 각 회사의 상표이며 나루와 제휴 관계가 아니에요.{" "}
                <a href="https://logo.dev" className="underline underline-offset-2 hover:text-blue">Logos provided by Logo.dev</a>
              </>
            )}
          </p>
        </div>
      </footer>
    </>
  );
}

function CompanyBar({ c }: { c: any }) {
  return (
    <div className="mb-5 flex items-center gap-3">
      <CompanyLogo code={issuerFor(c.id)?.code} name={c.name} className="size-12 text-lg" />
      <div className="min-w-0">
        <p className="truncate text-lg font-bold text-ink">{c.name}</p>
        <p className="text-sm text-muted">
          {[c.code, c.industry].filter(Boolean).join(" · ")}
        </p>
      </div>
    </div>
  );
}
