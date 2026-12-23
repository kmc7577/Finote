// 빌드할 때만 실행된다. 회사별 질문 자료에서 화면 안내에 쓸 첫 질문과 대표 제품만 꺼낸다.
import fs from "node:fs";
import path from "node:path";
import catalog from "./q4-catalog.json";

export type First = { product: string; question: string };

export function firstQuestions(): Record<string, First> {
  return Object.fromEntries(
    Object.keys(catalog).map((code) => {
      const file = path.join(process.cwd(), "public/engine/products", `${code}-${catalog[code as keyof typeof catalog].digest}.json`);
      const data = JSON.parse(fs.readFileSync(file, "utf8"));
      const q = data.questions.find((item: { active: boolean }) => item.active);
      return [code, { product: q.product, question: q.question }];
    }),
  );
}

export const companyName = (code: string) => catalog[code as keyof typeof catalog].name;
