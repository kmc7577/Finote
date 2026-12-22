"use client";
import { useState } from "react";
import { ENGINE_BASE } from "@/lib/engine";
import type { Fonts } from "@/lib/pdf-writer";
import type { Input, Output, Sensitivity } from "@/lib/report-types";
import { saveFile } from "@/lib/save-file";
import { Btn } from "./ui";

let fonts: Promise<Fonts> | null = null;
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
function loadFonts() {
  return (fonts ??= fetch(ENGINE_BASE + "report-fonts.json")
    .then((r) => { if (!r.ok) throw Error(); return r.json(); })
    .then((d) => {
      const face = (f: { font: string; metrics: string; length: number }) => ({ font: bytes(f.font), metrics: bytes(f.metrics), length: f.length });
      return { body: face(d.body), heading: face(d.heading) };
    })
    .catch((e) => { fonts = null; throw e; }));
}

export default function PdfButton({ input, output, answers, sensitivity }: {
  input: Input; output?: Output; answers: Record<string, number>; sensitivity: () => Promise<Sensitivity>;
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
  return (
    <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
      <Btn disabled={!output || state === "busy"} onClick={make}>{state === "busy" ? "PDF 만드는 중" : "상세 리포트 PDF 받기"}</Btn>
      <p role="status" className="text-[0.95rem] text-muted">
        {state === "saved" ? "PDF를 저장했어요."
          : state === "unavailable" ? "이 창에서는 파일을 저장할 수 없어요. 나루 웹사이트에서 받아 주세요."
          : state === "error" ? "PDF를 만들지 못했어요. 다시 눌러 주세요."
          : "자세한 가정, 계산 순서, 주의사항을 모았어요."}
      </p>
    </div>
  );
}
