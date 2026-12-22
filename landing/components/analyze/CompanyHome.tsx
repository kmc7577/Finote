"use client";
// 간단분석 첫 화면: 회사 고르기와 이어서 할 분석.
import { useMemo, useRef, useState } from "react";
import { evalGlobal, g, state } from "@/lib/engine";
import { productFor } from "@/lib/product-catalog";
import { Card } from "./ui";

/* eslint-disable @typescript-eslint/no-explicit-any */

const QUICK = ["ss", "sk", "nv"];

const PAGE_SIZE = 20;
const normalize = (value: string) => value.normalize("NFKC").replace(/\s+/g, "").toLowerCase();

function Item({ c, note }: { c: any; note?: string }) {
  const product = productFor(c.code);
  return (
    <li className="min-w-0">
      <a
        href={(note ? "#resume/" : "#") + c.id}
        className="flex h-full min-h-16 scroll-mt-20 items-center gap-2 rounded-2xl border border-line bg-paper px-3 py-3 transition-colors hover:border-blue/50 hover:bg-wash active:bg-blue-tint"
      >
        <span aria-hidden="true" className="hidden min-[380px]:grid size-10 shrink-0 place-items-center rounded-xl bg-blue-tint text-xs font-bold text-blue">
          {g().FinoteCompanyEvidence.badge(c)}
        </span>
        <span className="min-w-0">
          <b className="block text-ink">{c.name}</b>
          <small className="block text-sm text-muted">{note ?? [c.code, product ? `제품별 질문 ${product.questions}개` : c.industry].filter(Boolean).join(" · ")}</small>
        </span>
        <svg viewBox="0 0 24 24" className="ml-auto size-5 shrink-0 text-blue" aria-hidden="true">
          <path d="m9 6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </a>
    </li>
  );
}

export default function CompanyHome() {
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

  return (
    <>
      <h1 className="text-[2rem] font-bold leading-tight tracking-[-0.035em] text-ink sm:text-[2.6rem]">
        어느 회사로 시작할까요?
      </h1>
      <p className="mt-3 max-w-2xl text-lg leading-relaxed text-ink-soft">
        잘 아는 회사의 제품이 더 많이 팔릴지 생각해 보세요. 내 답에 따라 예상 실적과 한 주의 가치가 어떻게 달라지는지 볼 수 있어요.
      </p>

      <Card className="mt-8">
        <label htmlFor="company-search" className="text-base font-semibold text-ink">
          회사 이름이나 종목코드
        </label>
        <div className="mt-2 flex h-14 items-center gap-2 rounded-2xl border border-muted bg-paper pl-3 pr-1 focus-within:border-blue focus-within:ring-2 focus-within:ring-blue">
          <svg viewBox="0 0 24 24" className="size-5 shrink-0 text-muted" aria-hidden="true">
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
            className="h-full min-w-0 flex-1 scroll-mt-20 bg-transparent text-base text-ink ring-by-parent outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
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
          {!term ? `회사 ${index.length.toLocaleString("ko-KR")}곳을 검색할 수 있어요.`
            : matches.length ? `검색 결과 ${matches.length.toLocaleString("ko-KR")}곳 중 ${found.length}곳 표시`
            : "일치하는 회사가 없어요. 이름을 줄이거나 종목코드 6자리로 찾아보세요."}
        </p>
        {term ? (
          <>
            {found.length > 0 && (
              <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2" aria-label="검색 결과">
                {found.map(({ company }) => <Item key={company.id} c={company} />)}
              </ul>
            )}
            {matches.length > limit && (
              <button
                type="button"
                className="mt-3 min-h-12 w-full rounded-2xl border border-line font-semibold text-blue hover:bg-wash active:bg-blue-tint"
                onClick={() => setLimit(limit + PAGE_SIZE)}
              >
                검색 결과 {Math.min(PAGE_SIZE, matches.length - limit)}곳 더 보기
              </button>
            )}
          </>
        ) : (
          <>
            <details className="group mt-5">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 rounded-2xl bg-blue-tint px-4 py-3 font-semibold text-blue hover:bg-mist [&::-webkit-details-marker]:hidden">
                제품별 분석 {products.length}개사 보기
                <svg viewBox="0 0 24 24" className="size-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true">
                  <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </summary>
              <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2" aria-label="제품별 분석 기업">
                {products.map(c => <Item key={c.id} c={c} />)}
              </ul>
            </details>
            <h2 className="mt-6 text-sm font-semibold text-muted">바로 시작하기</h2>
            <ul className="mt-2 grid grid-cols-1 gap-2 lg:grid-cols-3">
              {QUICK.map(id => get(id)).filter(Boolean).map(c => <Item key={c.id} c={c} />)}
            </ul>
          </>
        )}
      </Card>

      {drafts.length > 0 && (
        <Card className="mt-6">
          <h2 className="text-lg font-bold text-ink">이어서 할 분석</h2>
          <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {drafts.map((c) => (
              <Item key={c.id} c={c} note={`작성 중 · 저장한 분석 ${savedCount(c.id)}건`} />
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
