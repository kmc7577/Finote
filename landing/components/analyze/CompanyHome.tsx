"use client";
// 간단분석 첫 화면: 회사 고르기와 이어서 할 분석.
import { useMemo, useState } from "react";
import { evalGlobal, g, state } from "@/lib/engine";
import { Card } from "./ui";

/* eslint-disable @typescript-eslint/no-explicit-any */

const QUICK = ["ss", "sk", "nv"];

export default function CompanyHome() {
  const [q, setQ] = useState("");
  const all: any[] = useMemo(() => evalGlobal("list")(), []);
  const get = evalGlobal("get");
  const term = q.trim().toLowerCase();
  const found = term
    ? all.filter((c) => String(c.name).toLowerCase().includes(term) || String(c.code ?? "").includes(term)).slice(0, 20)
    : [];

  const s = state();
  const drafts: any[] = [
    ...(s.samsung?.draft && Object.keys(s.samsung.draft.answers ?? {}).length ? [get("ss")] : []),
    ...Object.entries(s.questions ?? {})
      .filter(([, d]: any) => Object.keys(d?.answers ?? {}).length)
      .map(([id]) => get(id)),
  ].filter(Boolean);
  const savedCount = (id: string) => (id === "ss" ? (s.samsung?.saved?.length ?? 0) : (s.questionHistory?.[id]?.length ?? 0));

  const Item = ({ c, note }: { c: any; note?: string }) => (
    <li className="min-w-0">
      <a
        href={(note?.startsWith("작성 중") ? "#resume/" : "#") + c.id}
        className="flex min-h-16 items-center gap-3 rounded-2xl border border-line bg-paper px-4 py-3 transition-colors hover:border-blue/50 hover:bg-wash"
      >
        <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-tint text-xs font-bold text-blue">
          {g().FinoteCompanyEvidence.badge(c)}
        </span>
        <span className="min-w-0">
          <b className="block truncate text-ink">{c.name}</b>
          <small className="block truncate text-sm text-muted">{note ?? [c.code, c.industry].filter(Boolean).join(" · ")}</small>
        </span>
        <svg viewBox="0 0 24 24" className="ml-auto size-5 shrink-0 text-blue" aria-hidden="true">
          <path d="m9 6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </a>
    </li>
  );

  return (
    <>
      <h1 className="text-[2rem] font-bold leading-tight tracking-[-0.035em] text-ink sm:text-[2.6rem]">
        어느 회사로 시작할까요?
      </h1>
      <p className="mt-3 max-w-2xl text-lg leading-relaxed text-ink-soft">
        잘 아는 회사 하나를 고르면, 회사 소개를 보고 일상어 질문에 답해요. 그 답이 예상 실적과 한 주의 가치를 어떻게 바꾸는지 보여 드려요.
      </p>

      <Card className="mt-8">
        <label htmlFor="company-search" className="text-base font-semibold text-ink">
          회사 이름이나 종목코드
        </label>
        <div className="mt-2 flex h-14 items-center gap-3 rounded-2xl border border-line bg-paper px-4 focus-within:border-blue focus-within:ring-2 focus-within:ring-blue/20">
          <svg viewBox="0 0 24 24" className="size-5 shrink-0 text-muted" aria-hidden="true">
            <circle cx="10.7" cy="10.7" r="7.3" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="m16 16 5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <input
            id="company-search"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="예: 삼성전자, 005930"
            autoComplete="off"
            className="h-full min-w-0 flex-1 bg-transparent text-base text-ink ring-by-parent outline-none placeholder:text-muted/70"
          />
        </div>
        {term ? (
          found.length ? (
            <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2" aria-label="검색 결과">
              {found.map((c) => (
                <Item key={c.id} c={c} />
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-muted" role="status">
              ‘{q}’에 맞는 회사가 없어요. 이름을 줄이거나 종목코드 6자리로 찾아보세요.
            </p>
          )
        ) : (
          <>
            <h2 className="mt-6 text-sm font-semibold text-muted">많이 찾는 회사</h2>
            <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {QUICK.map((id) => get(id)).filter(Boolean).map((c) => (
                <Item key={c.id} c={c} />
              ))}
            </ul>
            <p className="mt-4 text-sm text-muted">
              OpenDART 정기보고서가 있는 상장사 {all.length.toLocaleString("ko-KR")}곳을 찾을 수 있어요.
            </p>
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
