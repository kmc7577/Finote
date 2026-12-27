"use client";
// 간단분석 첫 화면: 회사 고르기와 이어서 할 분석.
import { useEffect, useMemo, useRef, useState } from "react";
import CompanyLogo from "@/components/CompanyLogo";
import { issuerFor, issuers, readSaved, type Issuer, type Saved } from "@/lib/company-list";
import { ENGINE_BASE } from "@/lib/engine";
import { productFor } from "@/lib/product-catalog";
import type { First } from "@/lib/questions.server";
import {invited,restricted} from "@/lib/cohort";
import { PICKS } from "@/lib/picks";

const guest=process.env.NEXT_PUBLIC_NARU_GUEST==="1";
const PAGE_SIZE = 20;
const normalize = (value: string) => value.normalize("NFKC").replace(/\s+/g, "").toLowerCase();

function Item({ c, note, first }: { c: Pick<Issuer, "id" | "name"> & Partial<Issuer>; note?: string; first?: First }) {
  return (
    <li className="min-w-0 border-b border-line">
      <a
        href={(note ? "#resume/" : "#") + c.id}
        className="group flex min-h-16 scroll-mt-20 items-center gap-3 py-3 active:bg-blue-tint"
      >
        <CompanyLogo code={issuerFor(c.id)?.code} name={c.name} />
        <span className="flex min-w-0 flex-col">
          <b className="text-ink group-hover:text-blue">{c.name}</b>
          <span className="text-sm text-muted">{note ?? (first ? "제품별 분석 · "+first.product : "기존 분석 · "+(c.industry || c.code))}</span>
        </span>
      </a>
    </li>
  );
}

export default function CompanyHome({ firsts }: { firsts: Record<string, First> }) {
  const [q, setQ] = useState("");
  const [saved, setSaved] = useState<Saved>({ drafts: [], custom: [] });
  // 기존 앱의 list()와 같은 순서: 자세한 자료가 있는 회사, 직접 넣은 회사, 나머지 상장사
  const all = useMemo(() => {
    if(guest)return issuers.filter(c=>productFor(c.code));
    if(restricted)return issuers.filter(c=>invited(c.code));
    const own = issuers.filter((c) => !c.id.startsWith("d"));
    return [...own, ...saved.custom, ...issuers.filter((c) => c.id.startsWith("d"))];
  }, [saved]);
  const search = useRef<HTMLInputElement>(null);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const products = useMemo(() => {
    const distinct = new Map<string, Issuer>();
    for (const c of all) {
      if (productFor(c.code) && (!distinct.has(c.code) || c.id === "ss")) distinct.set(c.code, c);
    }
    return Array.from(distinct.values()).sort((a, b) => a.name.localeCompare(b.name, "ko"));
  }, [all]);
  const index = useMemo(() => [...products, ...all.filter(c => !productFor(c.code))].map(c => ({
    terms:firsts[c.code]?.products.map(product=>({product,text:normalize(product)}))??[],
    company: c, name: normalize(String(c.name)), code: normalize(String(c.code ?? "")),
  })), [all, products, firsts]);
  const term = normalize(q);
  const matches = term ? index.filter(({ name, code, terms }) => name.includes(term) || code.includes(term) || terms.some(v=>v.text.includes(term))) : [];
  const rank = ({ name, code, terms }: typeof index[number]) =>
    name === term || code === term ? 0 : term.length>1 && terms.some(v=>v.text.startsWith(term)) ? 1 :
      name.startsWith(term) || code.startsWith(term) ? 2 : name.includes(term) ? 3 : 4;
  const found = matches.sort((a, b) => rank(a) - rank(b)).slice(0, limit);
  const results=useRef<HTMLUListElement>(null);
  const reveal=useRef<number|null>(null);
  useEffect(()=>{
    const index=reveal.current;
    reveal.current=null;
    if (index!==null) results.current?.querySelectorAll("a")[index]?.focus();
  },[limit]);
  function updateQuery(value: string) {
    reveal.current=null;
    setQ(value);
    setLimit(PAGE_SIZE);
  }

  useEffect(() => {
    // 화면 코드가 준비되기 전에 적은 글자도 찾는다.
    let raw: string | null = null;
    try { raw = localStorage.getItem("finote-preview-03"); } catch { /* 저장 공간이 막힌 브라우저 */ }
    const at = requestAnimationFrame(() => {
      const typed = search.current?.value;
      if (typed) updateQuery(typed);
      setSaved(readSaved(raw));
    });
    // 회사를 고르는 동안 모든 회사가 함께 쓰는 계산 코드를 미리 받아 둔다.
    const link = document.createElement("link");
    link.rel = "prefetch";
    link.as = "script";
    link.href = ENGINE_BASE + "projection-core.js";
    const timer = setTimeout(() => document.head.append(link), 1000);
    return () => { cancelAnimationFrame(at); clearTimeout(timer); link.remove(); };
  }, []);
  const list = "grid grid-cols-1 gap-x-8 sm:grid-cols-2 lg:grid-cols-3";
  const picks = restricted ? products : PICKS.flatMap(code => products.find(c => c.code === code) ?? []);

  return (
    <>
      <h1 className="font-bold text-[1.5rem] leading-snug tracking-[-0.03em] text-ink sm:text-[2.25rem]">
        {guest?"어떤 회사의 미래를 예상해 볼까요?":"어떤 회사의 가치를 계산해 볼까요?"}
      </h1>
      <label htmlFor="company-search" className="mt-3 block text-lg leading-relaxed text-ink-soft">
        {guest && "로그인 없이 시작해요. "}제품이나 회사 이름, 종목코드로 찾아보세요.
      </label>
      <div className="mt-6 flex h-16 max-w-2xl items-center gap-2 rounded-2xl border-2 border-blue bg-paper pl-4 pr-1 focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-blue">
        <svg viewBox="0 0 24 24" className="size-6 shrink-0 text-blue" aria-hidden="true">
          <circle cx="10.7" cy="10.7" r="7.3" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="m16 16 5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        {/* 값은 입력칸이 갖는다. React가 값을 쥐면 준비되기 전에 적은 글자가 지워진다. */}
        <input
          ref={search}
          id="company-search"
          type="search"
          onChange={(e) => updateQuery(e.target.value)}
          placeholder="갤럭시, 초코파이, 005930"
          autoComplete="off"
          className="ring-by-parent h-full min-w-0 flex-1 scroll-mt-20 bg-transparent text-lg text-ink outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
        />
        {q && (
          <button
            type="button"
            aria-label="검색어 지우기"
            className="grid size-12 shrink-0 place-items-center rounded-full text-muted hover:bg-wash active:bg-blue-tint"
            onClick={() => { if (search.current) search.current.value = ""; updateQuery(""); search.current?.focus(); }}
          >
            <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
              <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </div>
      <p className="mt-3 text-sm text-muted" role="status" aria-atomic="true">
        {!term && restricted ? `이번 초대에서는 ${products.length}곳을 분석할 수 있어요.` : !term ? `${products.length}개 회사는 제품에 관한 질문에 답하며 분석할 수 있어요.`
          : matches.length ? `${matches.length.toLocaleString("ko-KR")}곳을 찾았어요.${matches.length > found.length ? ` 먼저 ${found.length}곳을 보여 드려요.` : ""}`
          : guest ? "베타에 참여하는 200개 회사에서 찾지 못했어요. 회사 이름이나 종목코드를 확인해 주세요." : "일치하는 회사가 없어요. 이름을 줄이거나 종목코드 6자리로 찾아보세요."}
      </p>

      {term ? (
        <>
          {found.length > 0 && (
            <ul ref={results} className={`mt-6 border-t border-line ${list}`} aria-label="검색 결과">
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
              className="mt-4 min-h-12 rounded-full border border-blue/70 px-6 font-semibold text-blue hover:bg-blue-tint"
              onClick={() => {reveal.current=found.length;setLimit(n=>n+PAGE_SIZE);}}
            >
              {Math.min(PAGE_SIZE, matches.length - limit)}곳 더 보기
            </button>
          )}
        </>
      ) : (
        <>
          {!guest && !restricted && saved.drafts.length > 0 && (
            <section className="mt-12">
              <h2 className="text-lg font-bold text-ink">이어서 할 분석</h2>
              <ul className={`mt-3 border-t border-line ${list}`}>
                {saved.drafts.map((c) => (
                  <Item key={c.id} c={c} note={`작성 중, 저장한 분석 ${c.saved}건`} />
                ))}
              </ul>
            </section>
          )}
          <section className="mt-8">
            <h2 className="text-lg font-bold text-ink">이런 질문에 답해 볼까요?</h2>
            <ul className="mt-3 grid grid-cols-1 gap-x-12 border-t border-line md:grid-cols-2">
              {picks.map(c => (
                <li key={c.id} className="border-b border-line">
                  <a href={"#" + c.id} className="group flex h-full scroll-mt-20 flex-col py-5">
                    <span className="font-bold text-[1.0625rem] leading-snug tracking-[-0.02em] text-ink group-hover:text-blue">{firsts[c.code].question}</span>
                    <span className="mt-2.5 flex items-center gap-2 text-note text-muted">
                      <CompanyLogo code={c.code} name={c.name} className="size-7 rounded-lg text-xs" />
                      {c.name}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
          {!restricted && <details className="group/all mt-8">
            <summary className="inline-flex min-h-12 cursor-pointer list-none items-center gap-2 font-semibold text-blue [&::-webkit-details-marker]:hidden">
              제품별로 물어보는 회사 {products.length}곳 모두 보기
              <svg viewBox="0 0 24 24" className="size-5 shrink-0 transition-transform group-open/all:rotate-180" aria-hidden="true">
                <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </summary>
            <ul className={`mt-2 border-t border-line ${list}`} aria-label="제품별 분석 기업">
              {products.map(c => <Item key={c.id} c={c} first={firsts[c.code]} />)}
            </ul>
          </details>}
        </>
      )}
    </>
  );
}
