"use client";
// 3단계 · 실적 전망에서 함께 쓰는 조각. 숫자는 기존 계산 코드(currentProjection 등)가 만든다.
import { evalGlobal, fmt, g } from "@/lib/engine";

/* eslint-disable @typescript-eslint/no-explicit-any */

// 예상 순이익·순자산·EPS·주당 순자산 네 칸. 기존 forecastHeadline과 같은 값과 문구를 쓴다.
export function ForecastHeadline({ c, override }: { c: any; override?: any }) {
  const p = g().currentProjection(c, override ?? null);
  if (!p) return null;
  if (p.base.reit && !p.base.periodConfirmed)
    return (
      <p className="mt-4 text-sm text-muted">
        리츠는 결산 주기가 다를 수 있어요. 평가법에서 결산 기간을 선택하면 연간 전망을 계산해요.
      </p>
    );
  const x = p.model;
  const a = (n: number, f: (n: number) => string = fmt.krw) => (Number.isFinite(n) ? f(n) : "가정 정하기");
  const share = (n: number) => fmt.nf(n, 0) + "원/주";
  const label =
    x.startingBook?.type === "proxy"
      ? "예상 주당 순자산 · 주식 수 가정"
      : x.book?.type === "verified-scenario"
        ? "예상 주당 순자산"
        : "예상 주당 순자산 · 한 주당 같은 몫 가정";
  const date = new Date(x.target + "T00:00:00Z").getUTCFullYear() + "년 말";
  const cells: [string, string, string][] = [
    ["예상 당기순이익", a(x.ni), "연간 수준"],
    ["예상 기말 지배주주 순자산", a(x.book?.parent), "기준일 이후 누적 이익·배당 반영"],
  ];
  if (Number.isFinite(x.eps))
    cells.push([p.base.equivalentEPS ? "주식 수 가정으로 계산한 EPS" : "예상 한 주의 보통주 이익 (EPS)", a(x.eps, share), "연간 수준"]);
  if (Number.isFinite(x.book?.bps)) cells.push([label, a(x.book.bps, share), date + " 기말"]);
  return (
    <section aria-label="예상 순이익과 순자산" className="mt-5 rounded-2xl bg-wash p-4 sm:p-5">
      <p className="text-sm font-medium text-muted">
        {date} 전망 · {p.h.dateKnown ? p.h.end + " 공시 기준" : p.h.row[0] + "년 공시"}
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {cells.map(([k, v, sub]) => (
          <div key={k} className="rounded-xl border border-line bg-paper px-4 py-3">
            <p className="text-sm text-muted">{k}</p>
            <p className="mt-1 text-[1.45rem] font-bold leading-tight tracking-tight text-ink tabular-nums">{v}</p>
            <p className="mt-0.5 text-xs text-muted">{sub}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

// 금액과 매출 100원 기준 비율을 한 칸에 보여 준다. 기존 sizeCell과 같은 규칙이다.
export function SizeCell({ amount, base }: { amount: number | null | undefined; base: number | null | undefined }) {
  if (!Number.isFinite(amount as number)) return <span className="text-muted">자료 없음</span>;
  return (
    <>
      <b className="block font-semibold tabular-nums text-ink">{fmt.krw(amount as number)}</b>
      <small className="block text-xs text-muted tabular-nums">{evalGlobal("sizeText")(amount, base)}</small>
    </>
  );
}

// 기준 실적과 전망을 나란히 놓은 표.
export function CompareTable({
  caption,
  heads,
  rows,
}: {
  caption: string;
  heads: [string, string];
  rows: { name: string; a: [number | null | undefined, number | null | undefined]; b: [number | null | undefined, number | null | undefined] }[];
}) {
  return (
    <div className="mt-5 overflow-x-auto rounded-2xl border border-line">
      <table className="w-full min-w-[30rem] border-collapse text-[0.95rem]">
        <caption className="bg-wash px-4 py-2.5 text-left text-sm font-medium text-muted">{caption}</caption>
        <thead>
          <tr className="border-b border-line text-sm text-muted">
            <th scope="col" className="px-4 py-2.5 text-left font-medium">항목</th>
            <th scope="col" className="px-4 py-2.5 text-right font-medium">{heads[0]}</th>
            <th scope="col" className="px-4 py-2.5 text-right font-medium">{heads[1]}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className="border-b border-line-soft last:border-0">
              <th scope="row" className="px-4 py-3 text-left font-medium text-ink-soft">{r.name}</th>
              <td className="px-4 py-3 text-right"><SizeCell amount={r.a[0]} base={r.a[1]} /></td>
              <td className="px-4 py-3 text-right"><SizeCell amount={r.b[0]} base={r.b[1]} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// 회사가 하는 일 한 줄. 기존 companyEvidence와 같은 자료를 쓴다.
export function BusinessLine({ c }: { c: any }) {
  const E = g().FinoteCompanyEvidence;
  const p = E.lookup(c);
  const fallback = E.source(c);
  const pieces = !p && g().FinoteRevenueComposition.match(c);
  if (p)
    return (
      <p className="mt-3 text-[0.95rem] leading-relaxed text-ink-soft">
        <b className="font-semibold text-ink">하는 일</b> · {p.items.join(" · ")}{" "}
        <span className="text-sm text-muted">공시 기준: {p.period}</span>
      </p>
    );
  if (pieces && pieces.kind !== "reported-geography")
    return (
      <p className="mt-3 text-[0.95rem] leading-relaxed text-ink-soft">
        <b className="font-semibold text-ink">공시에 나온 매출 항목</b> ·{" "}
        {pieces.rows
          .filter((z: any) => z.amount > 0)
          .sort((a: any, b: any) => b.amount - a.amount)
          .slice(0, 4)
          .map((z: any) => z.name)
          .join(" · ")}{" "}
        <span className="text-sm text-muted">공시 기준: {pieces.period}</span>
      </p>
    );
  return (
    <p className="mt-3 text-[0.95rem] leading-relaxed text-ink-soft">
      {E.noProducts}{" "}
      {fallback && (
        <a className="text-blue underline" href={fallback.url} target="_blank" rel="noopener noreferrer">
          {fallback.label}에서 확인
        </a>
      )}
    </p>
  );
}
