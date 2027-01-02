type Provenance = { url:string; retrieved:string; from:string; to:string };
type BasisCheck = {
  version529?:string;
  note521?:string; method521?:string; block521?:number;
  revised:boolean; market:boolean; label:string; n:number; ind:number|null; pooled:boolean;
  risk:number; raw:number[]; limit:string; finding:string; source:string; ref:string;
};
export type Question = {
  active: boolean; id: string; group: string; base_won: number; product: string; driver: string; question: string;
  source:string; axis:"price"|"quantity"|"balance"|"spend";
  relativeLabels?:boolean;
  calibration:{provenance?:Provenance;review520?:{up?:BasisCheck;down?:BasisCheck};spacing?:{version:string;original:number[]};fallback?:{provenance?:Provenance;why:string;grade:string;method:string;limit:string;n:number;source:string;horizon:number;down?:number;up?:number;years?:number[];version:string}|null;status?:string[];rates:number[];grade:string;why:string;limit:string;method:string;n:number;version:string;
    horizon:number;source:string;parts:number;years?:number[];up?:number;down?:number};
  lead: string; scope: string; choices: string[];
};
export type Input = {
  planning?: {operatingWon:number;expenseWon:number;currentTaxWon:number;note:string};
  verifiedStatement?: {bridge?:{discontinuedWon:number}};
  parent527?:string; shareReceipts?:string[]; shareLimit?:string;
  spacingVersion?:string;
  automatic?:string;
  study?: {name:string;note:string;paired?:{group:string;moves:[number,number][]};links?:{label:string;url:string}[]};
  reviewNotice?:string;expenseBasis?:{sales:number;cogs:number;sga:number;end:string;receipts:string};
  parent626?:string; inputDigest:string; modelVersion:string; financial_source:string;
  engineScope: string; engineSalesWon: number; engineOpWon: number;
  peerProfile?: PeerProfile;
  name: string; code: string; receipt: string; intro: string; period: string; target_period: string;
  recommended: string; recommendationReason: string; engineReceipts: string[]; engineEnd: string; caveat?: string;
  cost: { rule: string; why: string; limit?: string; variableWon?:number; groups?:Record<string,{why:string;segment?:string}> };
  questions: Question[];
};
export type Method = { id: string; usable: boolean; state: string; reason: string; value: number | null };
export type ProjectionBridge = {
  start:string; end:string; startWon?:number; issueWon:number; interimMonths:number;
  interimWon:number|null; targetWon:number|null; knownWon:number|null; estimatedWon:number|null;
  endWon:number|null; endShares?:number; preferred?:number; payout:number|null;
  assumedPayout:boolean; epsShares:number|null; weighted:boolean; baseEps?:number;
  baseParentWon:number|null; nopatWon:number|null; commonNetWon:number|null; fixedDividend:boolean;
};
export type Report = {
  bridge?:ProjectionBridge;
  pretaxWon?:number|null; parentWon?:number|null; commonWon?:number|null;
  comparison?: Comparison; noDifference?: boolean;
  answers: Record<string, { index?: number | null; pct: number; status: string }>;
  businesses?: { name: string; base: number; amount: number; delta: number; quantity?:number; unitFactor?:number; quantityDelta:number; unitDelta:number; interaction:number;segments?:{title:string;base:number;quantity:number;unit:number}[]; opDelta:number; costDelta:number; companyMarginDelta?:number }[];
  scope?: string;
  salesWon: number; opWon: number; netWon: number; eps: number; bps: number;
  limitations?: string; method: string; assumptions: string[]; note: string;
  valuation: {
    unit?:string; state?:string; value: number|null; reason: string; steps: [string, number | string, string][]; warnings: string[];
    // Cash and debt are in 억 원, valueAtMin is 원/주, spread is a fraction.
    cashTimeline?: {months:number; cash:number; present:number}[];
    debtRange?: {min:number; max:number; spread:number; valueAtMin:number};
    bookShares?: number;
    epsBasis?: "equivalent" | "weighted" | "scaled";
    dividendBasis?: "common" | "equivalent";
    inputs?: {
      cash?: number; debt?: number; preferred?: number; nci?: number; parentDebt?: number; parentClaims?: number;
      flows?:number[]; periods?:number[]; steady?:number; dividends?:number[]; termBase?:number;
      earnings?:number[]; epsList?:number[]; dpsList?:number[]; parts?:{name:string;value:number;share:number}[];
      multiple?: number; r?: number; g?: number; shares?: number;
    };
  };
};
export type Effect = { id: string; sales: number; op: number; value: number | null; scope: string };
export type Output = {
  blocked?: string | null; choice:string;
  id: number | string; error?: string; methods: Method[]; report: Report; base: Report;
  path: { op: number | null; value: number | null }[];
  effects: Effect[];
};
/** 질문마다 다섯 보기를 하나씩 골랐을 때의 한 주의 가치. 다른 답은 그대로 둔다. */
export type Sensitivity = { id: string; values: (number | null)[] }[];

const names: Record<string, string> = {
  pbr: "순자산 기준 (PBR)", per: "이익 기준 (PER)", "per-normal": "평소 이익 기준 (정상화 PER)",
  dcf: "현금흐름 할인 (DCF)", nav: "순자산가치 (NAV)", ddm: "배당 할인 (DDM)",
  rim: "잔여이익 (RIM)", fcfe: "주주 현금흐름 (FCFE)", "reverse-dcf": "역산 DCF",
  "ev-sales": "EV/Sales", "ev-ebitda": "EV/EBITDA", "ev-ebit": "EV/EBIT", pffo: "P/FFO",
};
export const methodName = (id: string) => names[id] ?? id.toUpperCase();
export const percentages=(q:Question)=>q.calibration.rates.slice(0,5).map(r=>r*100);
export const rateText=(r:number)=>r===0?"유지":(r>0?"+":"−")+
  (Math.abs(r)<0.01?"0.01% 미만":Math.abs(r).toLocaleString("ko-KR",{maximumFractionDigits:2})+"%");

export type PeerProfile = {
  methods:Record<string,{common:number;dates?:string[]}>; digest:string; names:string[]; peers:string[]; question:string; why:string;
};
export type Comparison = {
  choice:string; previous:number; change:number; larger:boolean;
  value:number; base:number; own:number; count:number; start:string; end:string;
  years?:number; warning:string; peers:{id:string;weight:number;multiple:number}[];
};
export function valueMovement(delta:number) {
  if (delta===0) return "그대로예요";
  const amount=Math.abs(delta)<1?"1원 미만":Math.abs(delta).toLocaleString("ko-KR",{maximumFractionDigits:0})+"원";
  return amount+(delta>0?" 올랐어요":" 내렸어요");
}
export function peerSummary(input:Input,b:Comparison) {
  const p=input.peerProfile!;
  const index=p.peers.indexOf(b.choice);
  const picked=index>=0?p.names[index]:({similar:"다 비슷해요",unknown:"잘 모르겠어요",skip:"건너뛰기",cancel:"선택 취소"} as Record<string,string>)[b.choice]??"기본 비중";
  const amount=(x:number)=>x.toLocaleString("ko-KR",{maximumFractionDigits:0})+"원";
  const multiple=(x:number)=>x.toLocaleString("ko-KR",{maximumFractionDigits:4})+"배";
  const month=(s:string)=>s.slice(0,4)+"."+s.slice(4,6);
  const span=b.start===b.end?month(b.start):month(b.start)+"~"+month(b.end);
  const impacts=["적용 배수 "+multiple(b.base)+" → "+multiple(b.value),
    "예상 한 주 가치 "+amount(b.previous)+" → "+amount(b.previous+b.change)];
  return {
    picked,
    description:index<0?"비교기업을 같은 비중으로 반영했어요.":
      "다른 비교기업보다 "+p.names[index]+"의 배수를 두 배 비중으로 반영했어요.",
    impacts,impact:impacts.join(" · "),
    rows:[{name:input.name+" 과거",share:"40%",multiple:multiple(b.own)},...b.peers.map((x,i)=>({
      name:p.names[i],share:Math.round(x.weight*100)+"%",multiple:multiple(x.multiple)}))],
    source:"금융위원회 주식시세(한국거래소) · 금융감독원 OpenDART · 나루 계산 · "+span+" 공통 월말 "+b.count+"개 기준",
    explanation:index<0?"":"실적은 그대로 두고 배수만 바꾸니 예상 한 주 가치가 "+valueMovement(b.change)+"."
  };
}
