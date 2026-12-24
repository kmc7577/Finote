import { versions } from "@/lib/product-catalog";
import type { Input } from "@/lib/report-types";

export default function StudyChoice({input,id,copy}:{input:Input;id:string;copy:boolean}) {
  const options=versions(input.code);
  if (options.length<2) return null;
  const samsung=input.code==="005930", orion=input.code==="271560";
  const labels={
    classic:samsung?"구매자 수 기준":"구매 행동별",
    focus:samsung?"판매 대수 기준":orion?"국내외 과자":"핵심 질문",
    study:samsung?"스마트폰 실적":"국내 파이·스낵",
  };
  const notice=input.study?.note ?? (samsung?"스마트폰은 구매자 수로 판매량을 가정해요.":
    "전체 수량의 변화를 여러 행동으로 나눠 봐요. 행동별 수치는 같은 시장 통계에서 나눈 가정이에요.");
  const trial=(kind:string)=>kind==="study" || ((samsung || orion) && kind==="focus");
  const current=options.find(x=>x.digest===input.inputDigest)!;
  return <details className="mt-3 max-w-3xl rounded-xl bg-blue-tint px-4 pb-0 open:pb-4" aria-label="분석 범위">
    <summary className="min-h-11 cursor-pointer py-3 font-semibold text-blue-deep">
      {labels[current.kind]} · {current.questions}문항{trial(current.kind)?" (실험)":""}
      <span className="ml-2 inline-block text-sm font-medium underline underline-offset-4">{copy?"기준 확인":"분석 기준 바꾸기"}</span>
    </summary>
    {!copy && <nav className="flex flex-wrap gap-2" aria-label="분석 기준 선택">
      {options.map(entry=>{
        const active=entry.digest===input.inputDigest;
        return <a key={entry.kind} href={"#"+entry.kind+"/"+id} aria-current={active?"page":undefined}
          onClick={e=>{if(active)e.preventDefault();}}
          className="inline-flex min-h-11 items-center rounded-xl bg-wash px-3 py-2 text-[0.95rem] font-semibold text-ink-soft aria-[current]:bg-blue aria-[current]:text-white">
          {labels[entry.kind]} · {entry.questions}문항{trial(entry.kind)?" (실험)":""}
        </a>;
      })}
    </nav>}
    <p className="mt-2 leading-relaxed text-ink-soft">{notice}</p>
    {!copy && <p className="mt-1 text-sm text-muted">기준별로 답을 따로 보관해요. 기존 답을 다른 기준으로 옮기지 않아요.</p>}
  </details>;
}
