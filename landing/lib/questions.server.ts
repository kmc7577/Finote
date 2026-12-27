// 빌드할 때만 실행된다. 회사별 질문 자료에서 화면 안내에 쓸 첫 질문과 대표 제품만 꺼낸다.
import fs from "node:fs";
import path from "node:path";
import {productFor} from "./product-catalog";
import catalog from "./q4-catalog.json";

export type First = { product: string; question: string; products:string[] };

export function firstQuestions(): Record<string, First> {
  return Object.fromEntries(
    Object.keys(catalog).map((code) => {
      const entry=productFor(code)!;
      const file = path.join(process.cwd(), "public/engine",entry.folder, `${code}-${entry.digest}.json`);
      const data = JSON.parse(fs.readFileSync(file, "utf8"));
      const active=data.questions.filter((item:{active:boolean})=>item.active);
      if(!active.length) throw Error("활성 질문이 없어요. "+code);
      const q=active[0];
      return [code, { product: q.product, question: q.question, products:[...new Set<string>(active.map((item:First)=>item.product))] }];
    }),
  );
}

export const companyName = (code: string) => catalog[code as keyof typeof catalog].name;

// Use only the two derived market series. No company financials or peer data go into the fictional example.
export function demoRates():number[][] {
  const entry=productFor("271560","focus/d271560")!;
  const file=path.join(process.cwd(),"public/engine",entry.folder,"271560-"+entry.digest+".json");
  return JSON.parse(fs.readFileSync(file,"utf8")).questions.map((q:{calibration:{rates:number[]}})=>q.calibration.rates.slice(0,5));
}
