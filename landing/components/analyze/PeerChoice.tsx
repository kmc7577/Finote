import { press } from "../press";
import { methodName, peerSummary, type Comparison, type Input } from "@/lib/report-types";
import { monthContext } from "@/lib/analysis-focus";
import { peerExplanation, peerOptions } from "@/lib/peer-explanation";
import { Btn, Details, Footer, Title } from "./ui";

type Props = {input:Input; comparison:Comparison; onChange:(choice:string)=>void};

function WeightExample({ count, selected }: { count: number; selected: boolean }) {
  const unit = 60 / (count + Number(selected));
  return <div className="mt-3 tabular-nums">
    <p className="flex flex-wrap items-baseline justify-between gap-x-2">
      <b>{selected ? "한 곳을 고르면" : "기본 비중"}</b>
      <span className="text-ink-soft">{selected
        ? <>고른 곳 <b className="text-blue-deep">{unit * 2}%</b> · 나머지 {unit}%{count > 2 && "씩"}</>
        : <>비교기업 {count}곳에 {unit}%씩</>}</span>
    </p>
    <div aria-hidden="true" className="mt-1.5 flex h-3 divide-x-2 divide-paper">
      <span className="w-2/5 bg-ink"/>
      {Array.from({length: count}, (_, i) => {
        const picked = selected && i === 0;
        return <span key={i} className={picked ? "bg-blue" : "bg-[#738bbd]"}
          style={{width: unit * (picked ? 2 : 1) + "%"}}/>;
      })}
    </div>
  </div>;
}

export function PeerChoice({input,comparison:b,onChange,method,onBack}:Props & {method:string;onBack:()=>void}) {
  const p=input.peerProfile!;
  const {question,why}=peerOptions(input);
  // Keep any shared introduction above the choices. Never detach a follow-up sentence
  // or a comparison of several companies from the original paragraph.
  const lines=why.trim().split(/(?<=[.。!?])\s+/);
  const owners=lines.map(line=>p.names.filter(name=>line.includes(name)));
  const first=owners.findIndex(names=>names.length>0);
  const split=first>=0 && owners.slice(first).every(names=>names.length===1)
    && p.names.every(name=>owners.some(names=>names[0]===name));
  const intro=split ? lines.slice(0,first) : lines;
  const choices = [...p.peers.map((code,i) => [code,p.names[i]]), ["similar","다 비슷해요"], ["unknown","잘 모르겠어요"]];
  return <section className="@container max-w-3xl pt-6 leading-relaxed [overflow-wrap:anywhere]">
    <p className="mb-2 font-semibold text-blue">기업 비교 · {methodName(method)}</p>
    <Title focusKey="peer">{question}</Title>
    <p className="mt-3 text-pretty text-ink-soft"><b className="text-ink">내 실적 전망은 그대로예요.</b> 한 곳을 고르면 그 회사 전체의 과거 배수를 더 많이 반영해요. 고르지 않으면 같은 비중으로 나눠요.</p>
    {intro.length>0 && <div className="mt-5 border-l-2 border-blue pl-4">
      <h2 className="font-bold text-blue-deep">사업의 공통점과 차이</h2>
      {intro.map((line,i)=><p key={i} className="mt-1 text-pretty text-ink-soft">{line}</p>)}
    </div>}
    <div role="group" aria-label="비교기업 선택" className="mt-5 grid grid-cols-1 gap-2 @min-[21rem]:grid-cols-2">
      {choices.map(([code,name]) => {
        const company = p.peers.includes(code);
        const selected = b.choice === code;
        const description = split && company ? lines.filter((_,i)=>owners[i][0]===name).join(" ") : "";
        return <button {...press} key={code} type="button" aria-pressed={selected}
          className={`naru-action min-h-12 rounded-[10px] border border-control px-3 text-left hover:border-blue hover:bg-wash aria-pressed:border-blue aria-pressed:bg-blue-tint aria-pressed:text-blue-deep aria-pressed:ring-1 aria-pressed:ring-blue sm:px-4 @max-[16rem]:px-[8px] ${company ? "col-span-full py-3" : "py-2 text-ink-soft"}`}
          onClick={()=>onChange(code)}>
          <span className="flex items-center justify-between gap-2 @max-[16rem]:gap-1">
            <strong className={company ? "text-[1.125rem] @max-[16rem]:text-base" : "font-semibold"}>{name}</strong>
            <svg aria-hidden="true" className="size-5 shrink-0 text-blue @max-[16rem]:size-4" viewBox="0 0 24 24" fill="none">
              <path d={selected ? "m4 12 5 5L20 6" : "M4 12h16m-7-7 7 7-7 7"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </span>
          {description && <span className="mt-1 block text-pretty leading-relaxed text-ink-soft">{description}</span>}
        </button>;
      })}
    </div>
    <Footer><Btn variant="ghost" onClick={onBack}>이전</Btn>
      <Btn onClick={()=>onChange("skip")}>건너뛰기</Btn></Footer>
    <div className="mt-7">
      <h2 className="font-bold">나루의 가정 · {input.name} 40% + <span className="text-blue-deep">비교기업 60%</span></h2>
      <WeightExample count={p.peers.length} selected={false}/>
      <WeightExample count={p.peers.length} selected/>
      {b.count<36 && <p className="mt-2 font-medium">{monthContext(input,b,method) || "함께 비교할 수 있는 월말이 "+b.count+"개라 시기에 따라 배수가 크게 달라질 수 있어요."}</p>}
      <p className="mt-2 text-[0.8125rem] text-muted">{peerSummary(input,b).source}</p>
    </div>
  </section>;
}

export function PeerResult({input,comparison:b,onChange,edit,method}:Props & {edit:()=>void;method:string}) {
  const s=peerSummary(input,b);
  const {reason,why}=peerExplanation(input,b,method);
  const picked=b.peers.find(x=>x.id===b.choice);
  return <section className="@container mt-5 max-w-3xl pb-4 leading-relaxed [overflow-wrap:anywhere]">
    <h2 className="text-xl font-bold tracking-[-0.02em]">비교기업 선택이 만든 차이</h2>
    <p className="mt-3 font-semibold text-blue">{s.picked}{picked && <span className="ml-1 inline-block">비중 {Math.round(60/b.peers.length)}% → {Math.round(picked.weight*100)}%</span>}</p>
    <p className="mt-1 text-pretty leading-relaxed text-ink-soft tabular-nums">{reason}</p>
    <div className="mt-4 border-l-2 border-blue bg-blue-tint px-3 py-2.5 text-blue-deep tabular-nums">
      {s.impacts.map(line=><p className="font-semibold" key={line}>{line}</p>)}
    </div>
    <div className="mt-4 flex flex-wrap gap-2"><Btn onClick={edit}>비교기업 다시 고르기</Btn>
      {picked&&<Btn variant="ghost" onClick={()=>onChange("cancel")}>선택 취소</Btn>}</div>
    <table className="mt-4 w-full text-right tabular-nums">
      <caption className="pb-2 text-left text-ink-soft">{input.name}의 비중은 40%로 고정해요. 나머지 60%만 비교기업끼리 나눠요.</caption>
      <thead className="border-b border-muted text-note text-muted @max-[16rem]:sr-only">
        <tr>
          <th scope="col" className="py-2 text-left font-medium">회사</th>
          <th scope="col" className="py-2 font-medium">과거 배수</th>
          <th scope="col" className="w-[24%] py-2 font-medium">비중</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line @max-[16rem]:block">
        {s.rows.map(x=><tr key={x.name} className="@max-[16rem]:block @max-[16rem]:py-2">
          <th scope="row" className="py-3 pr-2 text-left font-medium @max-[16rem]:block @max-[16rem]:py-1">{x.name}</th>
          <td className="py-3 @max-[16rem]:flex @max-[16rem]:flex-wrap @max-[16rem]:gap-x-2 @max-[16rem]:py-1">
            <span aria-hidden="true" className="hidden @max-[16rem]:inline">과거 배수</span><span className="ml-auto">{x.multiple}</span>
          </td>
          <td className="py-3 pl-3 @max-[16rem]:block @max-[16rem]:p-0">
            <span className="flex flex-wrap items-center justify-end gap-2">
              <span aria-hidden="true" className="mr-auto hidden @max-[16rem]:inline">비중</span>
              <span aria-hidden="true" className="hidden h-2 flex-1 bg-line-soft @min-[24rem]:block">
                <span className="block h-full bg-blue" style={{width:x.share}}/>
              </span>
              <b>{x.share}</b>
            </span>
          </td>
        </tr>)}
      </tbody>
    </table>
    <p className="mt-2 text-[0.8125rem] text-muted">{s.source}</p>
    {b.warning && <p className="mt-2 text-sm leading-relaxed text-ink-soft">{b.warning}</p>}
    <Details summary="무엇을 비교했나요?"><p>{why}</p>
      <p>{b.count===1 ? "서로 비교할 수 있는 한 달치 배수에 위 비중을 적용했어요." : "각 회사의 같은 월말 배수에서 가운데 값을 찾고 위 비중으로 섞었어요."} 40%와 60%는 나루가 정한 연습용 가정이에요.</p></Details>
  </section>;
}
