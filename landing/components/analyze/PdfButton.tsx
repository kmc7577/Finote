"use client";
import { press } from "../press";
import { useState } from "react";
import { ENGINE_BASE } from "@/lib/engine";
import type { Fonts } from "@/lib/pdf-writer";
import type { Input, Output, Sensitivity } from "@/lib/report-types";
import { saveFile } from "@/lib/save-file";


let fonts: Promise<Fonts> | null = null;
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
function loadFonts() {
  return (fonts ??= fetch(ENGINE_BASE + "report-fonts.json")
    .then((r) => { if (!r.ok) throw Error(); return r.json(); })
    .then((d) => {
      const face = (f: { font: string; metrics: string; length: number }) => ({ font: bytes(f.font), metrics: bytes(f.metrics), length: f.length });
      return { body: face(d.body) };
    })
    .catch((e) => { fonts = null; throw e; }));
}

export default function PdfButton({ input, output, answers, sensitivity }: {
  input: Input; output?: Output | null; answers: Record<string, number>; sensitivity: () => Promise<Sensitivity>;
}) {
  const [state, setState] = useState<"" | "busy" | "saved" | "declined" | "unavailable" | "error">("");
  async function make() {
    if (!output) return;
    setState("busy");
    try {
      const [f, s, { researchPdf }] = await Promise.all([loadFonts(), sensitivity(), import("@/lib/research-pdf")]);
      const now = new Date(), two = (n: number) => String(n).padStart(2, "0");
      const { bytes: pdf } = researchPdf({ input, output, answers, sensitivity: s, fonts: f, date: `${now.getFullYear()}.${two(now.getMonth() + 1)}.${two(now.getDate())}` });
      setState(await saveFile(`나루-${input.name.replace(/[\\/:*?"<>|]/g, "-")}-상세리포트.pdf`, new Blob([pdf as BlobPart], { type: "application/pdf" })));
    } catch {
      setState("error");
    }
  }
  const busy = state === "busy";
  return (
    <div>
      <button {...press} type="button" disabled={!output || busy} aria-busy={busy} onClick={make}
        className="naru-action flex min-h-14 w-full items-center justify-center gap-1.5 rounded-xl border border-blue bg-paper px-2 py-3 font-bold leading-snug text-blue-deep hover:bg-blue-tint focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue disabled:opacity-70">
        <svg aria-hidden="true" className="size-5 shrink-0" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>
        </svg>
        {busy ? "리포트 만드는 중…" : "PDF 내려받기"}
      </button>
      <p role="status" className="text-note text-ink-soft not-empty:mt-2">
        {state === "saved" ? "PDF를 열어 확인해 주세요."
          : state === "unavailable" ? "이 창에서는 파일을 저장할 수 없어요. 브라우저에서 열어 주세요."
          : state === "error" ? "PDF를 만들지 못했어요. 다시 눌러 주세요."
          : state === "declined" ? "저장을 취소했어요." : "파일로 보관"}
      </p>
    </div>
  );
}
