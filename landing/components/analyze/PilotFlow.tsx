"use client";
import { useEffect, useState, type ReactNode } from "react";
import { g } from "@/lib/engine";
import { Btn, Card, Choice, Footer, Note, Stepper, Title } from "./ui";
import { ReportView } from "./Report";

type Answers = Record<string, number>;
type Projection = { sales: number; op: number; net: number; eps: number; value: number };
type Company = {
  name: string; intro: string; receipt: string; sector: string; multiple: number; url: string;
  questions: { id: string; group: string; driver: string; scope: string; question: string; lead: string; choices: string[] }[];
};
const number = (x: number) => Math.round(x).toLocaleString("ko-KR");
const amount = (x: number) => number(x) + "억 원";
const won = (x: number) => number(x) + "원";
const signed = (x: number) => (x > 0 ? "+" : "") + won(x);

export default function PilotFlow({ code, calculator, children }: {
  code: string; calculator: boolean; children: ReactNode;
}) {
  const [legacy, setLegacy] = useState(false);
  const [index, go] = useState(-1);
  const [answers, setAnswers] = useState<Answers>({});
  const engine = g().NaruPilot;
  const c: Company = engine?.companies[code];
  useEffect(() => { if (c && !calculator) window.scrollTo(0, 0); }, [c, calculator, index, legacy]);
  if (!c || calculator) return children;
  if (legacy) return <>
    <Btn onClick={() => setLegacy(false)}>제품별 분석으로 돌아가기</Btn>
    {children}
  </>;

  const rows = c.questions;
  const count = rows.length;
  const q = rows[index];
  const project = (a: Answers): Projection => engine.project(code, a);
  const base = project({});
  const result = project(answers);
  const step = index < 0 ? 1 : index < count ? 2 : index === count ? 3 : 4;
  const scope = code === "005930"
    ? "갤럭시와 TV·모니터는 각각 같은 제품군 전체를 대표해요. 메모리는 서버용 외의 제품도 포함해요. 내부거래 금액은 그대로 두고 외부 판매만 바뀐다고 봐요."
    : "초코파이와 포카칩을 국내외 과자 사업의 대표로 보고 고객에게 판매해 얻는 수익에 적용해요. 그 밖의 수익은 그대로 둬요.";
  const costs = "다른 사업은 그대로 두고, 매출에서 원가와 판매·관리비가 차지하는 비율을 유지해요. 영업 외 손익과 세율, 보통주 이익 비중과 주식 수도 그대로 둬요.";
  const method = `한 주당 이익 ${won(result.eps)}에 같은 업종(${c.sector})의 이익 배수 ${c.multiple.toFixed(2)}배를 곱했어요. 이익으로 비교하는 방식(PER)이라 이익이 크게 흔들리면 결과도 달라져요. 반올림 전 값으로 계산해요.`;
  const value = `한 주의 계산값 ${won(result.value)} · 모두 유지할 때보다 ${signed(result.value - base.value)}`;
  const facts = [
    `매출 ${amount(base.sales)} → ${amount(result.sales)}`,
    `영업이익 ${amount(base.op)} → ${amount(result.op)}`,
    `순이익 ${amount(base.net)} → ${amount(result.net)}`,
    `한 주당 이익 ${won(base.eps)} → ${won(result.eps)}`,
  ];
  const scale = "조금은 5%, 많이는 10%로 한 번만 반영해요. 연간 성장률이 아닌 연습용 눈금이에요. 모르거나 건너뛴 답은 계산에서 유지로 봐요.";
  if (index === count + 2) {
    const blocks = [
      ["2025년 연결 실적 → 2027년 연간 전망", ...facts],
      ["이익으로 본 한 주의 가치", value, method, "실제 주가 예측이나 매매 신호가 아니에요."],
      ["내 답의 영향", scale, "다른 답은 그대로 두고 이 답만 유지로 돌렸을 때와 비교한 차이예요. 같은 제품의 요인은 곱하므로 차이를 더하면 전체 변화와 다를 수 있어요.",
        ...rows.map(r => {
          const choice = answers[r.id];
          const without = project({ ...answers, [r.id]: 2 });
          return `${r.group} · ${r.driver} — ${r.choices[choice]} (${engine.rates[choice]}%) · 매출 차이 ${amount(result.sales - without.sales)} · 한 주 차이 ${signed(result.value - without.value)}`;
        })],
      ["적용 범위와 가정", scope, costs],
      ["자료 출처", "2025년 사업보고서", "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=" + c.receipt,
        "한국거래소 업종 PER · 2025년 11월~2026년 10월 조화평균", c.url],
    ];
    const title = c.name + " 리포트";
    return <Card><ReportView title={title} blocks={blocks} table={[]} text={[title,...blocks.flat()].join("\n")}
      actions={<><Btn onClick={() => go(index - 1)}>이전</Btn>
        <Btn onClick={() => go(0)}>답변 수정</Btn>
        <Btn onClick={() => { setAnswers({}); go(-1); }}>새 분석</Btn></>} /></Card>;
  }
  return <>
    <Card>
      <Stepper step={step} />
      {index < 0 ? <>
        <Title focusKey="intro">{c.name}{code === "005930" ? "는" : "은"} 어떻게 돈을 버나요?</Title>
        <p className="my-4 leading-relaxed">{c.intro}</p>
        <Note>2025년 연결 매출 {amount(base.sales)} · 영업이익 {amount(base.op)}</Note>
        <p className="mt-4 text-ink-soft">{scope}</p>
        <p className="mt-3 text-sm text-muted">제품별 질문 {count}개 · 이 분석은 자동 저장되지 않아요. 마지막에 리포트를 복사하거나 인쇄할 수 있어요.</p>
      </> : q ? <>
        <p className="mb-2 font-semibold text-blue">{q.group} · 질문 {index + 1}/{count}</p>
        <Title focusKey={q.id}>{q.question}</Title>
        <p className="my-4 whitespace-pre-line leading-relaxed text-ink-soft">{q.lead.replace(". ", ".\n")}</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {q.choices.map((label, i) => <Choice className={i === 2 ? "col-span-2 sm:col-span-1" : ""} key={label} selected={answers[q.id] === i}
            tone={i >= 5 ? "quiet" : "normal"} onClick={() => setAnswers({ ...answers, [q.id]: i })}>
            {label}{i < 5 && (" (" + (i > 2 ? "+" : "") + engine.rates[i] + "%)")}
          </Choice>)}
        </div>
        <p className="my-4 text-sm text-muted">{scale}</p>
        <div aria-live="polite"><Note>지금까지의 답변 · 예상 매출 {amount(result.sales)} · 영업이익 {amount(result.op)}</Note></div>
      </> : index === count ? <>
        <Title focusKey="forecast">실적 전망</Title>
        <p className="my-4 text-muted">2025년 실적 → 2027년 전망</p>
        <div className="mb-5 grid gap-3 sm:grid-cols-2">{facts.map(f => <div className="rounded-xl bg-wash p-4 font-semibold" key={f}>{f}</div>)}</div>
        <Note>{costs}</Note>
      </> : <>
        <Title focusKey="per">이익으로 본 한 주의 가치</Title>
        <p className="my-5 text-xl font-bold text-blue">{value}</p>
        <p className="mb-4">{method}</p>
        <Note>이번 제품별 분석은 업종 PER을 고정해 내 답의 영향만 비교해요. 실제 주가를 예측하는 값은 아니에요.</Note>
      </>}
      <Footer>
        {index < 0 ? <Btn onClick={() => setLegacy(true)}>기존 분석 · 저장한 분석 열기</Btn>
          : <Btn onClick={() => go(index - 1)}>이전</Btn>}
        <Btn variant="primary" disabled={!!q && answers[q.id] === undefined} onClick={() => go(index + 1)}>
          {index === count + 1 ? "리포트 보기" : "다음"}
        </Btn>
      </Footer>
    </Card>
  </>;
}
