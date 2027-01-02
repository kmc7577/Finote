import { changeAmount, noDirectionNote } from "./product-story.ts";
import { changeFormatter } from "./operating-bridge.ts";
import { reviewedCheck, uncertainty } from "./q631-checks.ts";
import { businessName, outcomeParts, type reportStory } from "./report-story.ts";
import { peerSummary, rateText, type Input, type Output, type Question, type Sensitivity } from "./report-types.ts";

// Suggest where to look. A company may report revenue without disclosing the
// volume or price separately. The scale's market series is not that disclosure.
function nextCheck(q: Question, fallback: string) {
  const material: Record<string, string> = {
    "005930-Q52-01": "삼성전자 스마트폰 실적 발표에서 실제 판매 대수와 판매점에 보낸 대수를 구분해 보세요.",
    "005930-Q52-02": "삼성전자 스마트폰 실적 발표에서 대당 평균 가격을 같은 통화로 비교하고 고급형 판매 비중도 살펴보세요.",
    "005930-Q52-03": "삼성전자 반도체 실적 발표에서 D램과 낸드를 각각 같은 용량으로 환산해 얼마나 팔렸는지 보세요.",
    "005930-Q52-04": "삼성전자 반도체 실적 발표에서 D램과 낸드의 용량당 판매가격이 같은 방향으로 움직였는지 보세요.",
    "005930-Q52-05": "삼성전자 영상기기 실적에서 TV와 모니터 판매 대수를 나눠 공개했는지 살펴보세요.",
    "005930-Q52-06": "삼성전자 영상기기 실적에서 화면 크기별 판매 비중과 대당 평균 가격을 함께 보세요.",
    "271560-Q51-01": "오리온 사업보고서와 분기 실적에서 국내외 과자 판매량을 무게로 따로 공개했는지 보세요.",
    "271560-Q51-04": "오리온 사업보고서와 분기 실적에서 같은 무게의 과자를 팔고 할인 후 받은 가격을 비교해 보세요.",
    "323410-Q01": "카카오뱅크 실적 발표에서 예금까지 포함한 전체 고객 중 대출을 이용한 사람 수를 따로 보세요.",
    "323410-Q02": "카카오뱅크 실적 발표에서 같은 날의 대출 잔액을 대출 이용자 수로 나눠 보세요.",
    "323410-Q05": "카카오뱅크 실적 발표에서 다른 금융사 대출로 이어진 건수와 건당 수수료를 나눠 보세요.",
    "323410-C28-1": "카카오뱅크 실적 발표에서 체크카드로 실제 결제한 고객 수가 따로 나오는지 보세요.",
    "323410-C28-2": "카카오뱅크 실적 발표에서 체크카드 결제 건수와 결제한 사람 수를 나눠 보세요.",
    "035420-Q01": "네이버 광고 실적에서 실제로 광고비를 낸 광고주 수를 따로 공개했는지 살펴보세요.",
    "035420-Q02": "네이버 광고 실적에서 광고주 수와 광고주 한 곳이 쓴 돈을 나눠 보세요.",
    "035420-Q04": "네이버 기업용 서비스 실적에서 클라우드 요금을 내는 고객 수를 따로 공개했는지 보세요.",
    "035420-N01-total": "네이버 쇼핑 실적에서 취소를 뺀 주문 수와 한 건당 결제액을 따로 보세요.",
    "035420-N03": "네이버 쇼핑 실적에서 같은 기간의 결제액을 주문 건수로 나눠 보세요.",
    "003490-N01-total": "대한항공 운송 실적에서 국내선과 국제선의 실제 탑승 인원을 보세요.",
    "003490-Q02": "대한항공 여객 운송 실적에서 같은 노선과 좌석 등급의 운임을 비교해 보세요.",
  };
  if (material[q.id]) return material[q.id];
  if (q.group === "항공화물") return "항공화물 운송 실적에서 같은 거리로 맞춰 화물을 얼마나 실었는지와 무게당 받은 운임을 따로 보세요.";
  if (/전기요금|전기 사용량/.test(q.driver)) return "전력 판매 실적에서 " + q.product + " 사용량과 1kWh에 받은 금액을 나눠 보세요.";
  if (q.driver === "판매량" || q.driver === "판매·제공 수량")
    return "분기 실적에서 " + q.product + " 판매 수량을 따로 공개했는지 보고, 같은 단위로 비교해 보세요.";
  if (q.axis === "price" && /판매가|제품 가격|조건의 가격/.test(q.driver))
    return "분기 실적에서 " + q.product + " 가격을 따로 공개했다면 같은 규격과 거래 조건끼리 비교해 보세요.";
  const source = /작업량|납품|인도/.test(q.driver) ? "분기 실적의 매출과 수주 내역" :
    q.axis === "price" ? "분기 실적의 제품·서비스별 가격 내역" : "분기 실적의 사업별 매출 내역";
  return source + "에서 " + fallback;
}

// Use the selected wording to express degree. The app's percentages appear
// on a separate line. Never turn a missing or unrecognised answer into prose.
function myForecast(pair: Question[], out: Output) {
  const volume = pair.find(q => q.axis === "quantity" && q.driver === "판매량");
  const price = pair.find(q => q.axis === "price" && /가격|판매가/.test(q.driver));
  if (pair.length !== 2 || !volume || !price || volume.product !== price.product) return "";
  const wording = (q: Question) => q.choices[out.report.answers[q.id].index!]
    .replace(" 것 같아요", "").replace("어요", "").replace("올라요", "오를").replace("내려요", "내릴");
  const sold = wording(volume);
  const paid = wording(price);
  if (!/^(많이 |조금 |크게 )?(늘|줄)$/.test(sold) || !/^(많이 |조금 |크게 )?(오를|내릴)$/.test(paid)) return "";
  const key = price.driver + (price.driver.endsWith("가") ? "는" : "은");
  return volume.product + " 판매량은 " + sold + "고, " + key + " " + paid + " 걸로 봤어요.";
}

// A business is one worker subtotal. Effects of resetting individual answers
// overlap, so adding their deltas would count price × volume twice.
function businessOutlook(input: Input, out: Output, qs: Question[]) {
  const { report, base } = out;
  const sales = report.salesWon - base.salesWon;
  const profit = report.opWon - base.opWon;
  const { format } = changeFormatter([sales, profit, sales - profit,
    ...(report.businesses ?? []).flatMap(g => [g.delta, g.opDelta])]);
  const rows = (report.businesses ?? []).map(group => {
    const questions = qs.filter(q => q.group === group.name);
    const answers = questions.map(q => {
      const answer = report.answers[q.id];
      const index = answer?.index;
      const choice = index == null ? "미응답" : index < 5 ? q.choices[index] : answer.status;
      return q.driver + " “" + choice + "”";
    });
    return {
      name: businessName(group.name, questions[0]?.product ?? group.name),
      answers: answers.join(", "), sales: format(group.delta), profit: format(group.opDelta),
    };
  });
  return {
    revenue: ["323410", "035420"].includes(input.code) ? "영업수익" : "매출",
    rows, total: { sales: format(sales), profit: format(profit), costs: format(sales - profit) },
  };
}

// Keep the reader's words separate from the worker's combined business result.
// Never infer a forecast from an unanswered question, even if its rate is zero.
export function reportThesis(input: Input, out: Output, story: ReturnType<typeof reportStory>) {
  const { report } = out;
  const qs = input.questions.filter(q => q.active);
  const answered = qs.filter(q => (report.answers[q.id]?.index ?? 5) < 5);
  const focus = answered.find(q => q.id === story.focusId) ?? answered[0] ?? qs[0];
  const outlook = businessOutlook(input, out, qs);
  const group = report.businesses?.find(g => g.name === focus.group);
  const same = answered.filter(q => q.group === focus.group);
  const relevant = same.some(q => report.answers[q.id].pct !== 0);
  let claim = "", result = "", evidenceGap = "";
  if (relevant && group && Number.isFinite(group.delta)) {
    claim = same.map((q, i) => (i && q.product === same[0].product ? "" : q.product + " · ") +
      q.driver + " “" + q.choices[report.answers[q.id].index!] + "”").join(", ");
    const { revenue } = outlook;
    const change = !group.delta ? "기준과 같아요." : "기준보다 " + changeAmount(group.delta) + (group.delta > 0 ? " 늘어요." : " 줄어요.");
    const rates = same.map(q => q.driver + " " + rateText(report.answers[q.id].pct)).join(", ");
    result = "나루의 가정 · " + rates + " → " + businessName(group.name, focus.product) + " " + revenue + "은 " + change;
    const missing = same.filter(q => noDirectionNote(q, report.answers[q.id].index));
    if (missing.length) evidenceGap = missing.map(q => q.driver).join(", ") + " · 고른 방향으로 변한 사례가 없어 폭은 나루가 가정했어요.";
  }
  const { start, middle, value, peer } = outcomeParts(out);
  if (peer && start != null && middle != null && value != null && (middle - start) * (value - start) < 0) {
    const picked = peerSummary(input, peer).picked;
    result += " 실적만 반영한 한 주 가치는 기준보다 " + (middle < start ? "낮지만 " : "높지만 ") +
      picked + " 비중을 높이자 기준보다 " + (value > start ? "높아졌어요." : "낮아졌어요.");
  }
  const note = noDirectionNote(focus, report.answers[focus.id]?.index);
  const extra = answered.flatMap(q => {
    const item = reviewedCheck(input, report, q);
    return item && q.id !== focus.id ? [item] : [];
  });
  const review = reviewedCheck(input, report, focus);
  const title = focus.product + " · " + focus.driver;
  const risk = answered.length ? review?.risk ?? uncertainty(focus, report.answers[focus.id].pct) : "";
  const fallback = story.focusId === focus.id ? story.next : "‘" + title + "’ 항목을 따로 공개했는지 보세요.";
  const next = review?.next ?? nextCheck(focus, fallback);
  const compare = "지난해 같은 분기와 비교해 보세요. 따로 공개하지 않은 항목은 " + outlook.revenue + "만으로 판단하기 어려워요.";
  const forecast = relevant ? myForecast(same,out) || claim : "";
  return { claim, forecast, result, note, evidenceGap, next, risk, title, extra, compare, outlook, focusId:focus.id };
}

// Only compare actual worker outputs with the selected answers and final peer
// weights. Prefer a reversal requiring few changes on the five-point scale.
// A non-crossing example describes that choice alone, never an implied threshold.
export function answerScenario(input: Input, out: Output, rows: Sensitivity, focusId: string) {
  const { start, value } = outcomeParts(out);
  if (value == null || start == null || !Number.isFinite(value - start)) return;
  const candidates = rows.flatMap(row => {
    const q = input.questions.find(item => item.active && item.id === row.id);
    const pick = out.report.answers[row.id]?.index;
    if (!q || pick == null || pick < 0 || pick > 4 || row.values.length !== 5 ||
        row.values[pick] !== value || !row.values.every(Number.isFinite)) return [];
    const values = row.values as number[];
    return values.flatMap((after, index) => {
      if (index === pick || after === value) return [];
      const crosses = (value - start) * (after - start) < 0;
      const steps = Math.abs(index - pick);
      return [{ q, pick, index, values, after, crosses, steps, distance: Math.abs(after - start) }];
    });
  });
  return candidates.sort((a, b) => Number(b.crosses) - Number(a.crosses) ||
    a.steps - b.steps || Number(b.q.id === focusId) - Number(a.q.id === focusId) ||
    a.distance - b.distance)[0];
}
