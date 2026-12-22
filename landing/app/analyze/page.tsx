import type { Metadata } from "next";
import AnalyzeApp from "@/components/analyze/AnalyzeApp";
import { firstQuestions } from "@/lib/questions.server";

export const metadata: Metadata = {
  title: "간단분석 · 나루",
  description: "회사 하나를 골라 일상어 질문에 답하고, 그 답이 예상 실적과 한 주의 가치를 어떻게 바꾸는지 확인해요.",
};

export default function AnalyzePage() {
  return <AnalyzeApp firsts={firstQuestions()} />;
}
