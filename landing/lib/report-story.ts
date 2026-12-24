import { fmt } from "./format.ts";
import { peerSummary, rateText, type Input, type Output, type Question } from "./report-types.ts";

const won = (n: number | null) => n == null ? "계산 보류" : fmt.nf(n) + "원";
const eok = (n: number) => fmt.krw(n / 1e8);
export function gapWon(n: number | null) {
  if (n == null) return "계산 보류";
  if (n === 0) return "변화 없음";
  const a = Math.abs(n);
  if (a < 0.00001) return n > 0 ? "0.00001원 미만 증가" : "0.00001원 미만 감소";
  return (n > 0 ? "+" : "−") + a.toLocaleString("ko-KR", { maximumFractionDigits: a < 1 ? 5 : 0 }) + "원";
}

function checkNext(input: Input, q: Question) {
  const subject = `‘${q.product} · ${q.driver}’`;
  const hint = /평균.*가격/.test(q.driver)
    ? "같은 제품의 가격이 달라졌는지, 비싼 제품이 더 많이 팔렸는지 나눠 보세요."
    : /가격|판매가|이용료|요금/.test(q.driver)
    ? "비싼 제품을 더 많이 팔아도 평균 가격은 올라가요. 같은 조건끼리 비교해 보세요."
    : /빈도|횟수/.test(q.driver)
      ? "전체 횟수와 한 고객이 이용한 횟수를 구분해 보세요."
      : /구매자|고객 수|사는 사람/.test(q.driver)
        ? "기존 고객이 더 많이 사도 매출은 늘 수 있어요. 고객 수가 따로 나오는지 살펴보세요."
        : "매출만으로는 어느 요인이 달라졌는지 알기 어려워요. 이 항목이 따로 공개됐는지 살펴보세요.";
  let check = /대출/.test(q.product) ? "대출을 받은 사람 수와 한 사람당 빌린 금액을 나눠 보세요." : hint;
  if (input.study && input.code === "005930") {
    if (q.group === "스마트폰") check = q.axis === "quantity"
      ? "출하한 대수와 실제로 팔린 대수는 다를 수 있어요. 발표한 대수가 어느 쪽인지 확인해 보세요."
      : "달러 기준 평균 가격과 원화 매출은 환율에 따라 다르게 움직일 수 있어요.";
    if (q.group === "메모리") check = q.axis === "quantity"
      ? "D램과 낸드가 각각 얼마나 팔렸는지 같은 용량 단위로 비교해 보세요."
      : "D램과 낸드의 가격이 서로 다른 방향으로 움직였는지 살펴보세요.";
  }
  if (input.study && input.code === "271560") check = q.axis === "quantity"
    ? "가격만 올라도 매출이 늘어요. 팔린 과자의 무게를 따로 공개했는지 살펴보세요."
    : "같은 무게의 과자를 팔고 할인 후 받은 금액을 비교해 보세요. 국내와 해외의 변화는 다를 수 있어요.";
  return `다음 실적 발표에서 ${subject}부터 확인해 보세요. ${check}`;
}

// 단계별 변화는 기본 비중에서 시작한다. 답 하나를 되돌리는 비교는 최종 비중을 고정한다.
export function reportStory(input: Input, output: Output) {
  const { report: r, base, effects } = output;
  const value = output.blocked ? null : r.valuation.value;
  const peer = r.comparison;
  const start = base.valuation.value;
  const forecast = peer ? peer.previous : value;
  const steps = value == null ? [] : [
    { label: "기준 실적이 이어지면", amount: won(start), difference: "" },
    { label: peer ? "실적 답변만 반영" : "내 실적 전망을 반영하면", amount: won(forecast),
      difference: gapWon(start == null || forecast == null ? null : forecast - start) },
    ...(peer ? [{ label: "비교기업 · " + peerSummary(input, peer).picked, amount: won(value), difference: gapWon(peer.change) }] : []),
  ];
  let explanation = "";
  if (peer && peer.change && start != null && value != null) {
    const first = peer.previous - start;
    const reversed = first * (value - start) < 0;
    const direction = peer.change > 0 ? "높아졌어요" : "낮아졌어요";
    const change = reversed
      ? `실적 전망만 보면 기준보다 ${first > 0 ? "높았지만" : "낮았지만"}, 비교기업 비중을 바꾸자 기준보다 ${direction}. `
      : "";
    explanation = change+`마지막 단계에서는 실적을 그대로 두고 배수만 ${fmt.nf(peer.base,4)}배에서 ${fmt.nf(peer.value,4)}배로 바꿨어요.`;
    if (peer.larger) explanation += " 배수가 한 주 전체에 적용돼 실적 답 하나를 한 칸 바꿀 때보다 차이가 컸어요.";
  }
  const questions = input.questions.filter(q => q.active);
  const pending = questions.filter(q => (r.answers[q.id]?.index ?? 5) >= 5);
  const counts = ["모름", "건너뛰기", "미응답"].flatMap(status => {
    const n = pending.filter(q => (r.answers[q.id]?.status ?? "미응답") === status).length;
    return n ? [status + " " + n + "개"] : [];
  });
  const unresolved = counts.length ? counts.join(" · ") + ". 이 항목들은 전망을 정하지 않고 계산할 때만 기준 수준을 썼어요." : "";
  const changed = questions.filter(q => r.answers[q.id]?.pct);
  const ranked = changed.flatMap(q => {
    const effect = effects.find(e => e.id === q.id);
    if (!effect) return [];
    const diff = value == null ? effect.op : effect.value;
    return diff == null ? [] : [{ q, effect, size: Math.abs(diff) }];
  }).sort((a, b) => b.size - a.size);
  const top = ranked[0];
  const focus = top?.q ?? changed[0] ?? pending[0] ?? questions[0];
  const revenue = input.code === "323410" ? "영업수익" : "매출";
  const metric = value == null ? "영업이익" : "예상 한 주 가치";
  let headline = pending.length === questions.length ? "아직 실적 전망을 정하지 않았어요" : "답한 항목은 모두 비슷할 걸로 봤어요";
  let detail = "기준 실적을 그대로 두고 계산했어요.";
  if (top && top.size > 0) {
    const { q, effect } = top;
    const answer = r.answers[q.id];
    const tied = ranked.filter(x => x.size >= top.size * 0.99).length;
    const qualifier = ranked.length < changed.length ? "비교 가능한 답 중 " : "";
    headline = qualifier + (tied > 1 ? `${metric}에 미친 영향이 비슷하게 큰 답 ${tied}개 중 하나예요` : `${metric}에 가장 큰 차이를 만든 실적 답이에요`);
    const current = value == null ? eok(r.opWon) : won(value);
    const before = value == null ? eok(r.opWon - effect.op) : won(value - effect.value!);
    const fixed = peer?.change ? "비교기업 비중과 다른 답" : "다른 답";
    const driver = effect.sales && value != null
      ? ` ${revenue} ${effect.sales > 0 ? "+" : "−"}${eok(Math.abs(effect.sales))}, 영업이익 ${effect.op > 0 ? "+" : effect.op < 0 ? "−" : ""}${eok(Math.abs(effect.op))} 차이예요.`
      : "";
    const reset = current === before && effect.value != null && value != null
      ? `${metric} 차이 ${gapWon(-effect.value)} (반올림 전)`
      : `${metric} ${current} → ${before}`;
    detail = `‘${q.product} · ${q.driver}’에 “${q.choices[answer.index!]}”를 골랐어요. 나루가 적용한 폭은 ${rateText(answer.pct)}예요.${driver} ${fixed}은 그대로 두고 이 답만 ‘비슷해요’로 되돌리면? ${reset}`;
  } else if (changed.length) {
    headline = "실적 전망을 바꾼 답이 있어요";
    detail = `‘${focus.product} · ${focus.driver}’에 변화 폭 ${rateText(r.answers[focus.id].pct)}를 적용했어요. 답별 차이는 아래에서 확인할 수 있어요.`;
  }
  const performance = `${input.target_period} 전망 · ${revenue} ${eok(r.salesWon)}, 영업이익 ${eok(r.opWon)}`;
  const rounding = "차이는 반올림 전에 계산해서 표시한 금액을 직접 뺀 값과 1원 차이가 날 수 있어요.";
  return { focusId: focus.id, headline, detail, performance, steps, explanation, unresolved, rounding, next: checkNext(input,focus) };
}
