import type { Metadata } from "next";
import AnalyzeApp from "@/components/analyze/AnalyzeApp";
import manifest from "@/lib/engine-manifest.json";
import { firstQuestions } from "@/lib/questions.server";

export const metadata: Metadata = {
  title: "간단분석 · 나루",
  description: "회사 하나를 골라 일상어 질문에 답하고, 그 답이 예상 실적과 한 주의 가치를 어떻게 바꾸는지 확인해요.",
};

export default function AnalyzePage() {
  return (
    <>
      {/* 화면 코드가 실행되기 전에 계산 자료부터 받기 시작한다. */}
      {manifest.map((src) => <link key={src} rel="preload" as="script" href={"../engine/" + src} />)}
      <AnalyzeApp firsts={firstQuestions()} />
    </>
  );
}
