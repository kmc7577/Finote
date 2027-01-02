"use client";
// 간단분석 첫 화면: 회사 고르기와 이어서 할 분석.
import { useEffect, useMemo, useState } from "react";
import { searchCompanies, searchEntry } from "@/lib/company-search";
import { useCompanySearch } from "@/components/StartCompany";
import CompanyLogo from "@/components/CompanyLogo";
import { issuerFor, issuers, readSaved, type Issuer, type Saved } from "@/lib/company-list";
import { ENGINE_BASE } from "@/lib/engine";
import { productFor } from "@/lib/product-catalog";
import type { First } from "@/lib/questions.server";
import {invited,restricted,studiesOnly} from "@/lib/cohort";
import { PICKS } from "@/lib/picks";

const guest=process.env.NEXT_PUBLIC_NARU_GUEST==="1";
const PAGE_SIZE = 20;


function Item({ c, note, first, question }: {
  c: Pick<Issuer, "id" | "name"> & Partial<Issuer>;
  note?: string;
  first?: First;
  question?: string;
}) {
  return (
    <li className="min-w-0 border-b border-line">
      <a
        href={(note ? "#resume/" : "#") + c.id}
        className="naru-pick group flex h-full min-h-16 scroll-mt-28 items-center gap-3 py-3.5 active:bg-blue-tint"
      >
        <CompanyLogo code={issuerFor(c.id)?.code} name={c.name} className="size-10 text-base" />
        <span className="min-w-0 flex-1 @max-[17rem]:order-last @max-[17rem]:basis-full">
          <b className="block text-[1.0625rem] leading-snug tracking-tight text-ink group-hover:text-blue sm:text-lg">{c.name}</b>
          <span className="mt-1 block text-base leading-normal text-pretty text-ink-soft">
            {question ?? note ?? (first ? "제품별 분석 · "+first.product : "기존 분석 · "+(c.industry || c.code))}
          </span>
        </span>
        <svg viewBox="0 0 24 24" className="ml-auto size-5 shrink-0 text-muted group-hover:text-blue" fill="none" aria-hidden="true">
          <path d="m9 5 7 7-7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </a>
    </li>
  );
}

export default function CompanyHome({ firsts }: { firsts: Record<string, First> }) {
  const { input, query, term, results, limit, showMore, clear } = useCompanySearch(PAGE_SIZE);
  const [saved, setSaved] = useState<Saved>({ drafts: [], custom: [] });
  // 기존 앱의 list()와 같은 순서: 자세한 자료가 있는 회사, 직접 넣은 회사, 나머지 상장사
  const all = useMemo(() => {
    if(guest || studiesOnly)return issuers.filter(c=>invited(c.code) && productFor(c.code));
    if(restricted)return issuers.filter(c=>invited(c.code));
    const own = issuers.filter((c) => !c.id.startsWith("d"));
    return [...own, ...saved.custom, ...issuers.filter((c) => c.id.startsWith("d"))];
  }, [saved]);
  const products = useMemo(() => {
    const distinct = new Map<string, Issuer>();
    for (const c of all) {
      if (productFor(c.code) && (!distinct.has(c.code) || c.id === "ss")) distinct.set(c.code, c);
    }
    return Array.from(distinct.values()).sort((a, b) => a.name.localeCompare(b.name, "ko"));
  }, [all]);
  const index = useMemo(() => [...products, ...all.filter(c => !productFor(c.code))]
    .map(c=>searchEntry(c,firsts[c.code]?.products)), [all, products, firsts]);
  const matches = searchCompanies(index,term);
  const found = matches.slice(0,limit);

  useEffect(() => {
    let raw: string | null = null;
    try { raw = localStorage.getItem("finote-preview-03"); } catch { /* 저장 공간이 막힌 브라우저 */ }
    const at = requestAnimationFrame(() => setSaved(readSaved(raw)));
    // 회사를 고르는 동안 모든 회사가 함께 쓰는 계산 코드를 미리 받아 둔다.
    const link = document.createElement("link");
    link.rel = "prefetch";
    link.as = "script";
    link.href = ENGINE_BASE + "projection-core.js";
    const timer = setTimeout(() => document.head.append(link), 1000);
    return () => { cancelAnimationFrame(at); clearTimeout(timer); link.remove(); };
  }, []);
  const list = "grid grid-cols-1 gap-x-8 @[38rem]:grid-cols-2 @[56rem]:grid-cols-3";
  const picks = restricted ? products : PICKS.flatMap(code => products.find(c => c.code === code) ?? []);

  return (
    <>
      <h1 className="text-[1.625rem] leading-snug font-bold tracking-[-0.035em] text-ink sm:text-4xl @max-[17rem]:text-[1.375rem]">
        {guest?"어떤 회사의 미래가 궁금하세요?":"어떤 회사를 분석할까요?"}
      </h1>
      <label htmlFor="company-search" className="mt-2 block text-lg leading-relaxed text-ink-soft">
        {guest && process.env.NEXT_PUBLIC_NARU_PRIVATE!=="1" && "로그인 없이 시작해요. "}제품이나 회사 이름, 종목코드로 찾아보세요.
      </label>
      <div className="mt-4 flex min-h-14 max-w-2xl items-center gap-3 rounded-2xl border-2 border-blue bg-paper pl-4 pr-1 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue @max-[17rem]:pl-2">
        <svg viewBox="0 0 24 24" className="size-6 shrink-0 text-blue @max-[17rem]:hidden" aria-hidden="true">
          <circle cx="10.7" cy="10.7" r="7.3" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="m16 16 5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <input
          {...input}
          id="company-search"
          name="company"
          spellCheck={false}
          enterKeyHint="search"
          type="search"
          placeholder="갤럭시, 005930"
          autoComplete="off"
          className="ring-by-parent min-h-13 min-w-0 flex-1 scroll-mt-28 bg-transparent text-lg text-ink outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
        />
        {query && (
          <button
            type="button"
            aria-label="검색어 지우기"
            className="grid size-12 shrink-0 place-items-center rounded-full text-muted hover:bg-wash active:bg-blue-tint"
            onClick={clear}
          >
            <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
              <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </div>
      <p className="mt-2 text-note text-muted empty:mt-0" role="status" aria-atomic="true">
        {!term ? (restricted ? `이번 초대에서는 ${products.length}곳을 분석할 수 있어요.` : "")
          : matches.length ? `${matches.length.toLocaleString("ko-KR")}곳을 찾았어요.${matches.length > found.length ? ` 먼저 ${found.length}곳을 보여 드려요.` : ""}`
          : guest || studiesOnly ? "분석할 수 있는 회사에서 찾지 못했어요. 회사 이름이나 종목코드를 확인해 주세요." : "일치하는 회사가 없어요. 이름을 줄이거나 종목코드 6자리로 찾아보세요."}
      </p>

      {term ? (
        <>
          {found.length > 0 && (
            <ul ref={results} className={`mt-5 border-t border-muted/60 ${list}`} aria-label="검색 결과">
              {found.map(({company,terms}) => {
                const match=terms.find(v=>v.text.includes(term));
                const first=firsts[company.code];
                return <Item key={company.id} c={company} first={match?{...first,product:match.product}:first}/>;
              })}
            </ul>
          )}
          {matches.length > limit && (
            <button
              type="button"
              className="mt-4 min-h-12 w-full rounded-xl bg-blue-tint px-4 font-semibold text-blue-deep hover:bg-mist"
              onClick={showMore}
            >
              {Math.min(PAGE_SIZE, matches.length - limit)}곳 더 보기
            </button>
          )}
        </>
      ) : (
        <>
          {!restricted && <details className="group/all mt-1">
            <summary className="flex min-h-12 max-w-2xl cursor-pointer list-none items-center gap-2 py-2 font-semibold text-blue-deep hover:underline [&::-webkit-details-marker]:hidden">
              제품별로 물어보는 회사 {products.length}곳 모두 보기
              <svg viewBox="0 0 24 24" className="size-5 shrink-0 transition-transform group-open/all:rotate-180" aria-hidden="true">
                <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </summary>
            <ul className={`mt-2 border-t border-muted/60 ${list}`} aria-label="제품별 분석 기업">
              {products.map(c => <Item key={c.id} c={c} first={firsts[c.code]} />)}
            </ul>
          </details>}
          {!guest && !restricted && !studiesOnly && saved.drafts.length > 0 && (
            <section className="mt-8 sm:mt-10">
              <h2 className="text-xl font-bold tracking-tight text-ink">이어서 할 분석</h2>
              <ul className={`mt-3 border-t border-muted/60 ${list}`}>
                {saved.drafts.map((c) => (
                  <Item key={c.id} c={c} note={`작성 중, 저장한 분석 ${c.saved}건`} />
                ))}
              </ul>
            </section>
          )}
          <section className="mt-5 sm:mt-8">
            <h2 className="text-xl font-bold tracking-tight text-ink">이런 질문에 답해 볼까요?</h2>
            <ul className="mt-3 grid grid-cols-1 gap-x-10 border-t border-muted/60 @[42rem]:grid-cols-2">
              {picks.map(c => (
                <Item key={c.id} c={c} question={firsts[c.code].question} />
              ))}
            </ul>
          </section>
        </>
      )}
    </>
  );
}
