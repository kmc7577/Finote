import type { Metadata } from "next";
import AnalyzeApp from "@/components/analyze/AnalyzeApp";
import { firstQuestions } from "@/lib/questions.server";

export const metadata: Metadata = {
  title: "간단분석 · 나루",
  description: "회사 하나를 골라 일상어 질문에 답하고, 그 답이 예상 실적과 한 주의 가치를 어떻게 바꾸는지 확인해요.",
};

// HTML에는 회사 찾기 화면이 들어 있다. 회사 주소로 바로 들어오면 그 화면이 잠깐 보이지 않게 먼저 표시해 둔다.
const markRoute = 'if(location.hash.length>1)document.documentElement.dataset.route=""';

export default function AnalyzePage() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: markRoute }} />
      <AnalyzeApp firsts={firstQuestions()} />
    </>
  );
}
