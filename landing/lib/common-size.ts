// 같은 기간의 수익으로만 나눈다. 영업비용은 세부 원가를 추정하지 않고 잔액으로 계산한다.
export function percent(amount: number, sales: number) {
  if (!(sales > 0) || !Number.isFinite(sales) || !Number.isFinite(amount)) return "산출 불가";
  const n = 100 * amount / sales;
  if (n !== 0 && Math.abs(n) < 0.05) return n < 0 ? "−0.1% 이내" : "0.1% 미만";
  return n.toFixed(1) + "%";
}

export function income(sales: number, op: number, net: number, revenue: string) {
  const cost = Number.isFinite(op) && Number.isFinite(sales) ? sales - op : NaN;
  return [
    [revenue, percent(sales, sales)],
    ["영업비용", percent(cost, sales)],
    ["영업이익", percent(op, sales)],
    ["순이익", percent(net, sales)],
  ] as const;
}
