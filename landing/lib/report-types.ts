export type Question = {
  active: boolean; id: string; group: string; base_won: number; product: string; driver: string; question: string;
  lead: string; scope: string; choices: string[];
};
export type Input = {
  name: string; code: string; receipt: string; intro: string; period: string; target_period: string;
  recommended: string; recommendationReason: string; engineReceipts: string[]; engineEnd: string; caveat?: string;
  cost: { rule: string; why: string; limit?: string };
  questions: Question[];
};
export type Method = { id: string; usable: boolean; state: string; reason: string; value: number | null };
export type Report = {
  answers: Record<string, { index?: number | null; pct: number; status: string }>;
  businesses?: { name: string; base: number; delta: number }[];
  scope?: string;
  salesWon: number; opWon: number; netWon: number; eps: number; bps: number;
  limitations?: string; method: string; assumptions: string[]; note: string;
  valuation: {
    value: number; reason: string; steps: [string, number | string, string][]; warnings: string[];
    inputs?: {
      cash?: number; debt?: number; preferred?: number; nci?: number; parentDebt?: number; parentClaims?: number;
      multiple?: number; r?: number; g?: number; shares?: number;
    };
  };
};
export type Effect = { id: string; sales: number; op: number; value: number | null; scope: string };
export type Output = {
  id: number | string; error?: string; methods: Method[]; report: Report; base: Report;
  path: { op: number | null; value: number | null }[];
  effects: Effect[];
};
/** 질문마다 다섯 보기를 하나씩 골랐을 때의 한 주의 가치. 다른 답은 그대로 둔다. */
export type Sensitivity = { id: string; values: (number | null)[] }[];

const names: Record<string, string> = {
  pbr: "순자산 기준 (PBR)", per: "이익 기준 (PER)", "per-normal": "평균 이익 기준 (정상화 PER)",
  dcf: "현금흐름 할인 (DCF)", nav: "순자산가치 (NAV)", ddm: "배당 할인 (DDM)",
  rim: "잔여이익 (RIM)", fcfe: "주주 현금흐름 (FCFE)", "reverse-dcf": "역산 DCF",
  "ev-sales": "EV/Sales", "ev-ebitda": "EV/EBITDA", "ev-ebit": "EV/EBIT", pffo: "P/FFO",
};
export const methodName = (id: string) => names[id] ?? id.toUpperCase();
/** 보기 순서대로 적용하는 폭(%). 앞에서부터 많이 줄어듦, 조금 줄어듦, 비슷함, 조금 늘어남, 많이 늘어남 */
export const RATES = [-10, -5, 0, 5, 10] as const;
export const rateText = (r: number) => (r === 0 ? "유지" : `${r > 0 ? "+" : "−"}${Math.abs(r)}%`);
