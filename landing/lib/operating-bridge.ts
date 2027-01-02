import { fmt } from "./format.ts";
import { gapEok } from "./product-story.ts";
import type { Input } from "./report-types.ts";

// The worker already applies these adjustments. Explain them without making
// another adjustment to the actual amounts or to the user's scenario.
export function planningNote(input: Input): string | undefined {
  const plan = input.planning;
  if (plan) {
    if (input.code === "050120" && plan.expenseWon > 0) {
      const amount = fmt.nf(plan.expenseWon / 1e8, 2);
      return `기준과 내 전망 모두 판매보증비 ${amount}억 원과 일시적인 세금 혜택이 반복되지 않는다고 봤어요.`;
    }
    if (input.code === "189690" && !plan.expenseWon)
      return "기준과 내 전망 모두 과거 세금 정산 효과를 빼고, 한 해 세금을 "+fmt.nf(plan.currentTaxWon / 1e8, 2)+"억 원으로 봤어요.";
    return plan.note;
  }
  if (input.code === "217590" && (input.verifiedStatement?.bridge?.discontinuedWon ?? 0) < 0)
    return "기준과 내 전망 모두 중단한 조명·디스플레이 사업에서 났던 손실을 뺐어요.";
}

// Pick the unit for the whole comparison. Preserve small net changes even if
// sales and costs are in the trillions. Never use rounded numbers for geometry.
export function changeFormatter(values: number[]) {
  const large = values.some(x => Math.abs(x) >= 1e12) &&
    values.every(x => !x || Math.abs(x) >= 1e10);
  const scale = large ? 1e12 : 1e8;
  const magnitude = (x: number) => {
    const v = Math.abs(x) / scale;
    const digits = !large && v > 0 && v < 1 ? Math.min(4, 1 - Math.floor(Math.log10(v))) : 2;
    return fmt.nf(v, digits);
  };
  const format = (x: number) => {
    if (!x || !Number.isFinite(x) || Math.abs(x) < 1e4) return gapEok(x);
    return (x > 0 ? "+" : "−") + magnitude(x) + (large ? "조 원" : "억 원");
  };
  return {format, magnitude: (x: number) => magnitude(x)+(large ? "조 원" : "억 원"),
    rounded: (x: number) => Math.sign(x)*Math.round(Number(magnitude(x).replaceAll(",", ""))*1e4)};
}

export function bridgeLabels(sales: number, op: number) {
  const values = [sales, op - sales, op];
  const { format, rounded } = changeFormatter(values);
  // Compare exactly what was printed, in ten-thousandths of the shared unit.
  const [a, b, c] = values.map(rounded);
  return { format, rounding: values.every(x => !x || Math.abs(x) >= 1e4) && a + b !== c };
}

// Positions refer to changes in won, never to the level of sales or to a margin.
// The second bar travels from the revenue delta to the operating profit delta.
// Its signed length is the effect on profit, the opposite of the expense change.
export function operatingBridge(sales: number, op: number) {
  if (!Number.isFinite(sales) || !Number.isFinite(op) || !Number.isFinite(op - sales)) return null;
  const min = Math.min(0, sales, op);
  const max = Math.max(0, sales, op);
  const span = max - min;
  const position = (x: number) => span ? (x - min) / span * 100 : 0;
  const bar = (from: number, to: number) => ({
    delta: to - from,
    left: position(Math.min(from, to)),
    width: span ? Math.abs(to - from) / span * 100 : 0,
  });
  return {
    zero: position(0),
    sales: bar(0, sales),
    expenses: bar(sales, op),
    profit: bar(0, op),
  };
}
