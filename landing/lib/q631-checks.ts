import reviewed from "./q628-rates.json" with { type: "json" };
import type { Input, Question, Report } from "./report-types.ts";

type Review = { code: string; digest: string; direction: string; risk: string; check: string };
const checks: Record<string, Review> = reviewed;

// Guidance belongs to one side of a particular historical scale, never to the
// issuer in general. An unselected side must not appear as the user's premise.
export function reviewedCheck(input: Input, report: Report, q: Question) {
  const item = checks[q.id];
  if (!item || item.code !== input.code || !item.digest || item.digest !== input.inputDigest) return;
  const answer = report.answers[q.id];
  const i = answer?.index;
  if (i == null || ![0, 1, 3, 4].includes(i)) return;
  const down = item.direction === "down";
  if ((down ? i < 2 && answer.pct < 0 : i > 2 && answer.pct > 0) && item.risk && item.check) {
    return { id: q.id, title: q.product + " · " + q.driver, risk: item.risk, next: item.check };
  }
}

// Describe an alternative explanation for the observed figure. These are
// possible mechanisms, not statements about current orders, prices or demand.
export function uncertainty(q: Question, pct: number) {
  const up = pct > 0;
  switch (q.id) {
    case "005930-Q52-01": return up
      ? "판매점에 재고가 쌓이면 다음 주문이 줄어 갤럭시 출하량이 기대만큼 늘지 않을 수 있어요."
      : "기존 사용자가 교체 시기를 앞당기면 갤럭시 판매가 예상보다 많을 수 있어요.";
    case "005930-Q52-02": return up
      ? "고급형 가격이 올라도 보급형이 더 많이 팔리면 대당 평균 가격은 내려갈 수 있어요."
      : "같은 기기의 가격이 그대로여도 고급형이 더 많이 팔리면 평균 가격은 올라요.";
    case "005930-Q52-03": return up
      ? "서버가 더 필요해도 고객사가 쌓아 둔 메모리부터 쓰면 새 주문은 적을 수 있어요."
      : "서버 한 대에 넣는 메모리 용량이 늘면 서버 대수가 같아도 더 많이 팔릴 수 있어요.";
    case "005930-Q52-04": return up
      ? "고성능 메모리가 더 많이 팔려도 일반 메모리 공급이 넘치면 평균 가격이 내려갈 수 있어요."
      : "일반 메모리 가격이 내려도 비싼 서버용 메모리가 더 많이 팔리면 평균 가격은 덜 떨어질 수 있어요.";
    case "005930-Q52-05": return "큰 화면을 고르는 사람이 늘어도 TV를 바꾸는 집이 줄면 판매 대수는 감소할 수 있어요.";
    case "005930-Q52-06": return "대형 화면이 더 잘 팔리면 같은 모델의 가격이 내려도 전체 평균은 오를 수 있어요.";
    case "271560-Q51-01": return up
      ? "과자를 더 자주 사도 큰 상자 대신 낱개를 고르면 팔린 무게는 줄 수 있어요."
      : "구매 횟수가 줄어도 한 번에 큰 묶음을 사면 팔린 무게는 늘 수 있어요.";
    case "271560-Q51-04": return "한 봉지 값이 올라도 묶음 할인이 커지면 같은 무게에서 받는 돈은 줄 수 있어요.";
    case "323410-Q01": return "총대출이 늘어도 기존 고객이 더 빌린 결과라면 대출 고객 수는 그대로일 수 있어요.";
    case "323410-Q02": return up
      ? "큰돈을 새로 빌리는 사람이 늘어도 기존 고객이 먼저 갚으면 1인당 잔액은 줄 수 있어요."
      : "소액 대출 고객이 먼저 갚으면 총대출이 줄어도 1인당 잔액은 늘 수 있어요.";
    case "323410-Q05": return "앱에서 조건만 비교하고 다른 경로로 빌리면 그만큼 연결 수수료를 받기 어려워요.";
    case "323410-C28-1": return "카드를 발급받아도 결제하지 않으면 결제 고객 수는 늘지 않아요.";
    case "323410-C28-2": return "큰 금액을 한 번 더 결제하는 것만으로도 총결제액이 크게 달라져요.";
    case "035420-Q01": return "기존 광고주가 예산을 늘리면 새 광고주가 없어도 광고 수입이 늘어요.";
    case "035420-Q02": return "소액 광고주가 많이 늘면 전체 광고비가 늘어도 광고주 한 곳당 금액은 줄 수 있어요.";
    case "035420-Q04": return "기존 고객이 서버를 더 빌리면 새 유료 고객이 없어도 수입이 늘어요.";
    case "035420-N01-total": return "비싼 상품이 많이 팔리면 주문 수가 줄어도 결제액은 늘 수 있어요.";
    case "035420-N03": return "소액 주문이 늘면 쇼핑 결제액이 커져도 한 건당 금액은 작아질 수 있어요.";
    case "003490-N01-total": return "장거리 노선의 비중이 커지면 탑승객 수가 그대로여도 여객 매출은 늘 수 있어요.";
    case "003490-Q02": return "같은 노선의 요금이 내려도 장거리 승객이 늘면 평균 운임은 오를 수 있어요.";
    case "003490-Q03": return "항공 운임이 오르면 물건을 배로 보내면서 실제 항공 물량은 줄 수 있어요.";
    case "003490-Q04": return "급한 배송이 몰리면 같은 노선, 같은 무게에도 더 비싼 운임을 받을 수 있어요.";
  }
  if (/전기요금/.test(q.driver)) return "요금표가 같아도 비싼 시간대에 전기를 더 쓰면 실제 평균 요금은 오를 수 있어요.";
  if (/전기 사용량/.test(q.driver)) return "날씨에 따라 냉난방에 쓰는 전기가 달라져요. 한 계절의 변화가 연말까지 이어지지 않을 수 있어요.";
  if (/작업량|인도|납품|설치/.test(q.driver) && q.axis === "quantity")
    return "이미 받은 주문도 작업이나 인도가 미뤄지면 이번 실적에 잡히는 금액이 줄 수 있어요.";
  if (q.axis === "price") return up
    ? "비싼 품목이 더 많이 팔리면 같은 조건의 가격이 오르지 않아도 평균 가격은 올라요."
    : "저렴한 품목이 더 많이 팔리면 같은 조건의 가격이 내리지 않아도 평균 가격은 내려가요.";
  if (q.axis === "spend") return "한 번에 쓰는 돈과 거래 횟수가 반대로 움직이면 전체 금액만으로는 어느 쪽이 달라졌는지 알기 어려워요.";
  if (/고객 수|구매자|사는 사람|이용자|가구 수|가입/.test(q.driver))
    return "기존 고객이 더 자주 이용하면 새 고객이 늘지 않아도 매출은 늘어요.";
  if (/건수|횟수/.test(q.driver)) return "한 건에서 받는 금액이 달라지면 이용 횟수와 매출이 서로 반대로 움직일 수 있어요.";
  return up ? "가격이 오르면 팔린 양이 그대로여도 매출은 늘어요."
    : "가격이 내리면 팔린 양이 그대로여도 매출은 줄어요.";
}
