"use client";
// 분석 화면에서 함께 쓰는 조각. 첫 화면(소개 페이지)과 같은 모양을 쓴다.
import { useEffect, useRef, type ReactNode } from "react";

export function cx(...v: (string | false | null | undefined)[]) {
  return v.filter(Boolean).join(" ");
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section
      className={cx(
        "rounded-3xl border border-line bg-paper p-5 shadow-[0_1px_2px_rgb(23_35_57/0.04),0_12px_40px_-16px_rgb(36_89_231/0.18)] sm:p-8",
        className,
      )}
    >
      {children}
    </section>
  );
}

const STEPS = ["회사 소개", "매출 가정", "실적 전망", "평가법"];

// 지금 몇 번째 단계인지 보여 준다. 숫자 대신 이름과 진행 막대로 표시한다.
export function Stepper({ step, label }: { step: number; label?: string }) {
  return (
    <div className="mb-6">
      <p className="text-sm font-semibold text-blue">
        {step}/4 · {label ?? STEPS[step - 1]}
      </p>
      <ol className="mt-3 grid grid-cols-4 gap-1.5" aria-label="분석 단계">
        {STEPS.map((name, i) => (
          <li key={name} aria-current={i + 1 === step ? "step" : undefined}>
            <span
              className={cx(
                "block h-1.5 rounded-full",
                i + 1 < step ? "bg-blue/45" : i + 1 === step ? "bg-blue" : "bg-line",
              )}
            />
            <span
              className={cx(
                "mt-1.5 hidden text-xs sm:block",
                i + 1 === step ? "font-semibold text-ink" : "text-muted",
              )}
            >
              {name}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

// 단계가 바뀌면 제목으로 초점을 옮겨 화면 읽기 프로그램이 새 내용을 읽게 한다.
export function Title({ children, focusKey }: { children: ReactNode; focusKey?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusKey === undefined) return;
    ref.current?.focus({ preventScroll: true });
  }, [focusKey]);
  return (
    <h1
      ref={ref}
      tabIndex={-1}
      id="q-title"
      className="text-[1.6rem] font-bold leading-snug tracking-[-0.03em] text-ink outline-none sm:text-[2rem]"
    >
      {children}
    </h1>
  );
}

type BtnProps = {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "ghost" | "dark";
  disabled?: boolean;
  type?: "button" | "submit";
  className?: string;
  pressed?: boolean;
};

export function Btn({ children, onClick, variant = "secondary", disabled, type = "button", className = "", pressed }: BtnProps) {
  const look = {
    primary:
      "bg-blue text-white shadow-[0_6px_16px_-6px_rgb(36_89_231/0.55)] hover:bg-[#1d4cc9] disabled:bg-blue/40 disabled:shadow-none",
    secondary: "border border-blue/30 bg-paper text-blue hover:border-blue/60 hover:bg-blue-tint",
    ghost: "text-ink-soft hover:bg-wash",
    dark: "bg-ink text-white hover:bg-ink-soft",
  }[variant];
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      className={cx(
        "inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-6 text-base font-semibold transition-colors disabled:cursor-not-allowed",
        look,
        className,
      )}
    >
      {children}
    </button>
  );
}

// 답 고르기 버튼. 첫 화면 데모의 보기와 같은 모양이다.
export function Choice({
  children,
  selected,
  onClick,
  tone = "normal",
  className = "",
}: {
  children: ReactNode;
  selected?: boolean;
  onClick: () => void;
  tone?: "normal" | "quiet";
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={!!selected}
      onClick={onClick}
      className={cx(
        "flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 text-center text-[0.95rem] font-medium transition-colors",
        selected
          ? "border-blue bg-blue-tint text-blue"
          : tone === "quiet"
            ? "border-dashed border-line text-muted hover:border-blue/40 hover:text-ink"
            : "border-line text-ink hover:border-blue/40 hover:bg-wash",
        className,
      )}
    >
      {selected && (
        <svg viewBox="0 0 24 24" className="size-4 shrink-0" aria-hidden="true">
          <path d="m4 13 5 5L20 6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
      <span>{children}</span>
      {selected && <span className="sr-only">(선택됨)</span>}
    </button>
  );
}

export function Details({ summary, children, open }: { summary: ReactNode; children: ReactNode; open?: boolean }) {
  return (
    <details className="group mt-4 rounded-2xl border border-line bg-paper px-4 py-3 open:bg-wash/60" open={open}>
      <summary className="flex min-h-8 cursor-pointer list-none items-center gap-2 text-[0.95rem] font-semibold text-ink-soft marker:hidden">
        <svg viewBox="0 0 24 24" className="size-4 shrink-0 text-blue transition-transform group-open:rotate-90" aria-hidden="true">
          <path d="m9 6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {summary}
      </summary>
      <div className="mt-3 space-y-2 text-[0.95rem] leading-relaxed text-ink-soft">{children}</div>
    </details>
  );
}

export function Footer({ children }: { children: ReactNode }) {
  return <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6">{children}</div>;
}

export function Note({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" }) {
  return (
    <div
      role="status"
      className={cx(
        "mt-4 rounded-2xl px-4 py-3 text-[0.95rem] leading-relaxed",
        tone === "info" ? "bg-blue-tint text-ink" : "bg-[#fff7e8] text-[#6b4b00]",
      )}
    >
      {children}
    </div>
  );
}

// 출처 링크. 새 창으로 연다.
export function Source({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-blue underline decoration-blue/30 underline-offset-2 hover:decoration-blue"
    >
      {children}
    </a>
  );
}

// 기존 계산 코드가 만든 설명 조각(이미 안전하게 이스케이프된 HTML)을 새 디자인 안에 넣는다.
export function EngineHtml({ html, className = "" }: { html: string; className?: string }) {
  if (!html) return null;
  return <div className={cx("engine engine-inline", className)} dangerouslySetInnerHTML={{ __html: html }} />;
}
