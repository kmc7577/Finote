"use client";
// 리포트 화면과 확인 창.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CompareTable } from "./Forecast";
import { Btn, Title } from "./ui";

export type ReportBlock = (string | undefined | null)[];

const isSource = (v: string) => /^https:\/\/(?:dart\.fss\.or\.kr|kosis\.kr|images\.samsung\.com|ecos\.bok\.or\.kr)\//.test(v);

type Row = { name: string; a: [number | null | undefined, number | null | undefined]; b: [number | null | undefined, number | null | undefined] };

export function ReportView({
  title,
  blocks,
  table,
  actions,
  memo,
  text,
}: {
  title: string;
  blocks: ReportBlock[];
  table: Row[];
  actions?: ReactNode;
  memo?: { value: string; onChange: (v: string) => void };
  text: string;
}) {
  const [copied, setCopied] = useState("");
  const readable = Array.isArray(blocks) && blocks.every((b) => Array.isArray(b));
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("리포트 내용을 복사했어요.");
    } catch {
      setCopied("복사하지 못했어요. 내용을 직접 선택해 복사해 주세요.");
    }
  }
  return (
    <>
      <p className="text-sm font-semibold text-blue">나루 · 기업 리서치</p>
      <Title focusKey={"report-" + title}>{title}</Title>
      {readable ? (
        <div className="mt-6 space-y-6">
          {blocks.map(([name, ...rows], index) => (
            <section key={String(name) + index} className="border-t border-line pt-5 first:border-0 first:pt-0">
              <h2 className="text-lg font-bold text-ink">{name}</h2>
              <div className="mt-2 space-y-1.5 text-[0.95rem] leading-relaxed text-ink-soft">
                {rows.filter(Boolean).map((v, i) => (
                  <p key={i} className="break-words">
                    {isSource(String(v)) ? (
                      <a className="text-blue underline decoration-blue/30" href={String(v)} target="_blank" rel="noopener noreferrer">
                        {String(v)}
                      </a>
                    ) : (
                      String(v)
                    )}
                  </p>
                ))}
              </div>
              {index === 2 && table.length > 0 && (
                <CompareTable caption="공시 실적과 전망 · 각 기간 매출 대비 %" heads={["최근 공시 4개 분기", "2027년 말 연간 수준"]} rows={table} />
              )}
            </section>
          ))}
        </div>
      ) : (
        <p className="mt-4 whitespace-pre-wrap text-ink-soft">{text}</p>
      )}
      {memo && (
        <label className="mt-6 grid gap-1.5 text-sm font-medium text-ink-soft">
          메모
          <textarea
            id="ss-memo"
            maxLength={3000}
            defaultValue={memo.value}
            onChange={(e) => memo.onChange(e.target.value)}
            className="min-h-28 rounded-xl border border-line bg-paper p-3 text-base text-ink"
          />
        </label>
      )}
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6">
        <span className="flex flex-wrap gap-2">{actions}</span>
        <span className="flex flex-wrap gap-2">
          <Btn variant="ghost" onClick={copy}>텍스트 복사</Btn>
          <Btn variant="ghost" onClick={() => window.print()}>인쇄 / PDF</Btn>
        </span>
      </div>
      {copied && (
        <p role="status" className="mt-2 text-sm text-muted">
          {copied}
        </p>
      )}
      <p className="mt-6 text-sm text-muted">
        이 리포트의 한 주의 가치와 예상 실적은 내 답과 앱의 가정으로 계산한 값이에요. 실제 주가가 그렇게 움직인다는 뜻이 아니고, 투자 권유도 아니에요.
      </p>
    </>
  );
}

// 브라우저 기본 확인 창 대신 쓰는 확인 창.
export function Confirm({ title, body, ok, onClose }: { title: string; body: string; ok: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="confirm-title"
      className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-3xl border border-line bg-paper p-6 text-ink shadow-2xl backdrop:bg-ink/35 backdrop:backdrop-blur-sm"
    >
      <h2 id="confirm-title" className="text-xl font-bold">{title}</h2>
      <p className="mt-2 leading-relaxed text-ink-soft">{body}</p>
      <div className="mt-6 flex justify-end gap-2">
        <Btn variant="ghost" onClick={() => ref.current?.close()}>취소</Btn>
        <Btn
          variant="primary"
          onClick={() => {
            ref.current?.close();
            ok();
          }}
        >
          확인
        </Btn>
      </div>
    </dialog>
  );
}
