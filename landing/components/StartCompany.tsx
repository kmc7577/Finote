"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { links } from "@/lib/links";
import { normalize, searchCompanies, searchEntry } from "@/lib/company-search";
import { PICKS } from "@/lib/picks";
import CompanyLogo from "./CompanyLogo";

type Entry = { code: string; name: string; products: string[] };

// 홈과 회사 목록에서 같은 키로 검색하고, 더 보기를 누른 위치부터 탐색한다.
export function useCompanySearch(pageSize: number) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const term = normalize(query);
  const search = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLUListElement>(null);
  const reveal = useRef<number | null>(null);

  // 입력값은 브라우저에 둔다. 스크립트가 도착하기 전에 적은 글자도 연결 즉시 읽는다.
  const connect = useCallback((node: HTMLInputElement | null) => {
    search.current = node;
    if (node?.value) setQuery(node.value);
  }, []);

  function updateQuery(value: string) {
    reveal.current = null;
    setQuery(value);
    setLimit(pageSize);
  }

  function clear() {
    if (search.current) search.current.value = "";
    updateQuery("");
    search.current?.focus();
  }

  function showMore() {
    reveal.current = limit;
    setLimit(limit + pageSize);
  }

  useLayoutEffect(() => {
    const index = reveal.current;
    reveal.current = null;
    if (index !== null) results.current?.querySelectorAll("a")[index]?.focus();
  }, [limit]);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // 한글 조합을 확정하는 Enter는 검색 결과를 열지 않는다. 일부 브라우저는 229만 보낸다.
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 ||
      event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === "Escape" && event.currentTarget.value) {
      event.preventDefault();
      clear();
      return;
    }
    if (event.key !== "Enter" && event.key !== "ArrowDown") return;
    if (!term || normalize(event.currentTarget.value) !== term) return;
    const items = results.current?.querySelectorAll("a");
    if (!items?.length) return;
    event.preventDefault();
    if (event.key === "Enter" && items.length === 1) items[0].click();
    else items[0].focus();
  }

  const input = {
    ref: connect,
    onChange: (event: ChangeEvent<HTMLInputElement>) => updateQuery(event.currentTarget.value),
    onKeyDown,
  };
  return { input, query, term, results, limit, showMore, clear };
}

// 제품 이름은 이 화면 안에서만 찾는다. 검색 결과에는 실제로 일치한 제품을 표시한다.
export default function StartCompany({ studies }: { studies: Entry[] }) {
  const { input, term, results, limit, showMore } = useCompanySearch(6);
  const index = useMemo(() => studies.map(row => searchEntry(row, row.products)), [studies]);
  const matches = term ? searchCompanies(index, term)
    : index.filter(c => PICKS.includes(c.code))
      .sort((a, b) => PICKS.indexOf(a.code) - PICKS.indexOf(b.code)).slice(0, 4);

  return (
    <div className="@container min-w-0">
      <label className="naru-finder flex items-center gap-3 rounded-2xl border-2 border-blue px-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="size-6 shrink-0 text-blue">
          <circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>
        </svg>
        <input type="search" id="home-search" {...input}
          name="company" spellCheck={false} enterKeyHint="search"
          aria-label="제품, 회사 이름 또는 종목코드로 찾기" placeholder="회사나 제품을 찾아보세요"
          autoComplete="off" className="ring-by-parent min-h-13 min-w-0 flex-1 bg-transparent text-[1rem] placeholder:text-muted"/>
      </label>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2">
        <h2 className="py-2 font-semibold">{term ? "검색 결과" : "익숙한 회사부터"}</h2>
        <a className="inline-flex min-h-11 items-center gap-1 text-note font-medium text-blue-deep hover:underline" href={links.analyze}>
          {studies.length}개사 둘러보기
          <svg aria-hidden="true" className="size-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m8 5 5 5-5 5"/></svg>
        </a>
      </div>
      <p role="status" aria-atomic="true" className="text-note text-ink-soft not-empty:mb-2">
        {term && (matches.length ? `${matches.length}곳을 찾았어요.${matches.length > limit ? ` 먼저 ${limit}곳을 보여 드려요.` : ""}`
          : "검색 결과가 없어요. 다른 제품이나 회사 이름으로 찾아보세요.")}
      </p>
      <ul ref={results} className="divide-y divide-line" aria-label={term ? "검색 결과" : "익숙한 제품으로 시작하기"}>
        {matches.slice(0, limit).map(({ company: c, terms }) => {
          const product = term && terms.find(t => t.text.includes(term))?.product;
          return <li key={c.code}>
            <a href={links.company(c.code === "005930" ? "ss" : "d" + c.code)}
              className="naru-pick group flex items-center gap-3 py-3 active:bg-blue-tint">
              <CompanyLogo home code={c.code} name={c.name} />
              <span className="min-w-0 flex-1">
                <strong className="block text-lg leading-snug tracking-[-0.025em] group-hover:text-blue">{c.name}</strong>
                <span className="block text-note leading-snug text-muted">{product || c.products[0]}
                  {!product && c.products[1] && <span className="hidden @min-[20rem]:inline"> · {c.products[1]}</span>}</span>
              </span>
              <svg aria-hidden="true" className="size-5 shrink-0 text-muted group-hover:text-blue" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m9 5 7 7-7 7"/></svg>
            </a>
          </li>;
        })}
      </ul>
      {matches.length > limit && <button type="button" className="mt-1 min-h-11 font-semibold text-blue hover:underline" onClick={showMore}>결과 더 보기</button>}
    </div>
  );
}
