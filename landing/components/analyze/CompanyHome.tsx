"use client";
// 간단분석 첫 화면: 회사 고르기와 이어서 할 분석.
import { useMemo, useRef, useState } from "react";
import { evalGlobal, state } from "@/lib/engine";
import { productFor } from "@/lib/product-catalog";
import type { First } from "@/lib/questions.server";
import { PICKS } from "@/lib/picks";

/* eslint-disable @typescript-eslint/no-explicit-any */

const PAGE_SIZE = 20;
const normalize = (value: string) => value.normalize("NFKC").replace(/\s+/g, "").toLowerCase();

function Item({ c, note, first }: { c: any; note?: string; first?: First }) {
  return (
    <li className="min-w-0 border-b border-line">
      <a
        href={(note ? "#resume/" : "#") + c.id}
        className="group flex min-h-16 scroll-mt-20 flex-col justify-center py-3 active:bg-blue-tint"
      >
        <b className="text-ink group-hover:text-blue">{c.name}</b>
        <span className="text-sm text-muted">{note ?? first?.product ?? c.industry ?? c.code}</span>
      </a>
    </li>
  );
}

export default function CompanyHome({ firsts }: { firsts: Record<string, First> }) {
  const [q, setQ] = useState("");
  const all: any[] = useMemo(() => evalGlobal("list")(), []);
  const get = evalGlobal("get");
  const search = useRef<HTMLInputElement>(null);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const products = useMemo(() => {
    const distinct = new Map<string, typeof all[number]>();
    for (const c of all) {
      if (productFor(c.code) && (!distinct.has(c.code) || c.id === "ss")) distinct.set(c.code, c);
    }
    return Array.from(distinct.values()).sort((a, b) => a.name.localeCompare(b.name, "ko"));
  }, [all]);
  const index = useMemo(() => [...products, ...all.filter(c => !productFor(c.code))].map(c => ({
    company: c, name: normalize(String(c.name)), code: normalize(String(c.code ?? "")),
  })), [all, products]);
  const term = normalize(q);
  const matches = term ? index.filter(({ name, code }) => name.includes(term) || code.includes(term)) : [];
  const rank = ({ name, code }: typeof index[number]) =>
    name === term || code === term ? 0 : name.startsWith(term) || code.startsWith(term) ? 1 : 2;
  const found = matches.sort((a, b) => rank(a) - rank(b)).slice(0, limit);
  function updateQuery(value: string) {
    setQ(value);
    setLimit(PAGE_SIZE);
  }

  const s = state();
  const drafts: any[] = [
    ...(s.samsung?.draft && Object.keys(s.samsung.draft.answers ?? {}).length ? [get("ss")] : []),
    ...Object.entries(s.questions ?? {})
      .filter(([, d]: any) => Object.keys(d?.answers ?? {}).length)
      .map(([id]) => get(id)),
  ].filter(Boolean);
  const savedCount = (id: string) => (id === "ss" ? (s.samsung?.saved?.length ?? 0) : (s.questionHistory?.[id]?.length ?? 0));

  const list = "grid grid-cols-1 gap-x-8 sm:grid-cols-2 lg:grid-cols-3";
  const picks = PICKS.map(code => products.find(c => c.code === code)).filter(Boolean);

  return (
    <>
      <h1 className="font-thought text-[2rem] leading-snug tracking-[-0.05em] text-ink sm:text-[3rem]">
        어느 회사가 잘될 것 같아요?
      </h1>
      <label htmlFor="company-search" className="mt-3 block text-lg leading-relaxed text-ink-soft">
        회사 이름이나 종목코드를 적어 주세요.
      </label>
      <div className="mt-6 flex h-16 max-w-2xl items-center gap-2 rounded-2xl border-2 border-blue bg-paper pl-4 pr-1 focus-within:ring-4 focus-within:ring-blue/25">
        <svg viewBox="0 0 24 24" className="size-6 shrink-0 text-blue" aria-hidden="true">
          <circle cx="10.7" cy="10.7" r="7.3" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="m16 16 5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <input
          ref={search}
          id="company-search"
          type="search"
          value={q}
          onChange={(e) => updateQuery(e.target.value)}
          placeholder="예: 삼성전자, 005930"
          autoComplete="off"
          className="ring-by-parent h-full min-w-0 flex-1 scroll-mt-20 bg-transparent text-lg text-ink outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
        />
        {q && (
          <button
            type="button"
            aria-label="검색어 지우기"
            className="grid size-12 shrink-0 place-items-center rounded-full text-muted hover:bg-wash active:bg-blue-tint"
            onClick={() => { updateQuery(""); search.current?.focus(); }}
          >
            <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
              <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </div>
      <p className="mt-3 text-sm text-muted" role="status" aria-atomic="true">
        {!term ? `상장사 ${index.length.toLocaleString("ko-KR")}곳을 찾을 수 있어요.`
          : matches.length ? `${matches.length.toLocaleString("ko-KR")}곳을 찾았어요.${matches.length > found.length ? ` 먼저 ${found.length}곳을 보여 드려요.` : ""}`
          : "일치하는 회사가 없어요. 이름을 줄이거나 종목코드 6자리로 찾아보세요."}
      </p>

      {term ? (
        <>
          {found.length > 0 && (
            <ul className={`mt-6 border-t border-line ${list}`} aria-label="검색 결과">
              {found.map(({ company }) => <Item key={company.id} c={company} first={firsts[company.code]} />)}
            </ul>
          )}
          {matches.length > limit && (
            <button
              type="button"
              className="mt-4 min-h-12 rounded-full border border-blue/40 px-6 font-semibold text-blue hover:bg-blue-tint"
              onClick={() => setLimit(limit + PAGE_SIZE)}
            >
              {Math.min(PAGE_SIZE, matches.length - limit)}곳 더 보기
            </button>
          )}
        </>
      ) : (
        <>
          {drafts.length > 0 && (
            <section className="mt-12">
              <h2 className="text-lg font-bold text-ink">이어서 할 분석</h2>
              <ul className={`mt-3 border-t border-line ${list}`}>
                {drafts.map((c) => (
                  <Item key={c.id} c={c} note={`작성 중, 저장한 분석 ${savedCount(c.id)}건`} />
                ))}
              </ul>
            </section>
          )}
          <section className="mt-12">
            <h2 className="text-lg font-bold text-ink">질문부터 보고 고르기</h2>
            <ul className="mt-3 grid grid-cols-1 gap-x-12 border-t border-line md:grid-cols-2">
              {picks.map(c => (
                <li key={c.id} className="border-b border-line">
                  <a href={"#" + c.id} className="group flex h-full scroll-mt-20 flex-col py-5">
                    <span className="font-thought text-xl leading-snug tracking-[-0.03em] text-ink group-hover:text-blue">{firsts[c.code].question}</span>
                    <span className="mt-1.5 text-[0.95rem] text-muted">{c.name}</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
          <details className="group mt-8">
            <summary className="inline-flex min-h-12 cursor-pointer list-none items-center gap-2 font-semibold text-blue [&::-webkit-details-marker]:hidden">
              제품별로 물어보는 회사 {products.length}곳 모두 보기
              <svg viewBox="0 0 24 24" className="size-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true">
                <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </summary>
            <ul className={`mt-2 border-t border-line ${list}`} aria-label="제품별 분석 기업">
              {products.map(c => <Item key={c.id} c={c} first={firsts[c.code]} />)}
            </ul>
          </details>
        </>
      )}
    </>
  );
}
