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
  calibration:{review520?:{up?:BasisCheck;down?:BasisCheck};spacing?:{version:string;original:number[]};fallback?:{why:string;grade:string;method:string;limit:string;n:number;source:string;horizon:number;down?:number;up?:number;years?:number[];version:string}|null;status?:string[];rates:number[];grade:string;why:string;limit:string;method:string;n:number;version:string;
    horizon:number;source:string;parts:number;years?:number[];up?:number;down?:number};
  lead: string; scope: string; choices: string[];
};
export type Input = {
  parent527?:string; shareReceipts?:string[]; shareLimit?:string;
  spacingVersion?:string;
  automatic?:string;
  study?: {name:string;note:string;paired?:{group:string;moves:[number,number][]};links?:{label:string;url:string}[]};
  reviewNotice?:string;expenseBasis?:{sales:number;cogs:number;sga:number;end:string;receipts:string};
  inputDigest:string; modelVersion:string; financial_source:string;
  engineScope: string; engineSalesWon: number; engineOpWon: number;
  peerProfile?: PeerProfile;
  name: string; code: string; receipt: string; intro: string; period: string; target_period: string;
  recommended: string; recommendationReason: string; engineReceipts: string[]; engineEnd: string; caveat?: string;
  cost: { rule: string; why: string; limit?: string; variableWon?:number; groups?:Record<string,{why:string;segment?:string}> };
  questions: Question[];
};
export type Method = { id: string; usable: boolean; state: string; reason: string; value: number | null };
export type Report = {
  comparison?: Comparison; noDifference?: boolean;
  answers: Record<string, { index?: number | null; pct: number; status: string }>;
  businesses?: { name: string; base: number; amount: number; delta: number; quantity?:number; unitFactor?:number; quantityDelta:number; unitDelta:number; interaction:number;segments?:{title:string;base:number;quantity:number;unit:number}[]; opDelta:number; costDelta:number; companyMarginDelta?:number }[];
  scope?: string;
  salesWon: number; opWon: number; netWon: number; eps: number; bps: number;
  limitations?: string; method: string; assumptions: string[]; note: string;
  valuation: {
    value: number|null; reason: string; steps: [string, number | string, string][]; warnings: string[];
    inputs?: {
      cash?: number; debt?: number; preferred?: number; nci?: number; parentDebt?: number; parentClaims?: number;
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
  methods:Record<string,{common:number}>; digest:string; names:string[]; peers:string[]; question:string; why:string;
};
export type Comparison = {
  choice:string; previous:number; change:number; larger:boolean;
  value:number; base:number; own:number; count:number; start:string; end:string;
  years?:number; warning:string; peers:{id:string;weight:number;multiple:number}[];
};
export function peerSummary(input:Input,b:Comparison) {
  const p=input.peerProfile!;
  const index=p.peers.indexOf(b.choice);
  const picked=index>=0?p.names[index]:({similar:"다 비슷해요",unknown:"잘 모르겠어요",skip:"건너뛰기",cancel:"선택 취소"} as Record<string,string>)[b.choice]??"기본 비중";
  const amount=(x:number)=>x.toLocaleString("ko-KR",{maximumFractionDigits:0})+"원";
  const multiple=(x:number)=>x.toLocaleString("ko-KR",{maximumFractionDigits:4})+"배";
  const month=(s:string)=>s.slice(0,4)+"."+s.slice(4,6);
  const span=b.start===b.end?month(b.start):month(b.start)+"~"+month(b.end);
  return {
    picked,
    description:index<0?"비교기업을 같은 비중으로 반영했어요.":
      "같은 실적 전망에서 "+p.names[index]+"에 다른 비교기업 한 곳의 두 배만큼 비중을 뒀어요.",
    impact:"적용 배수 "+multiple(b.base)+" → "+multiple(b.value)+" · 예상 한 주 가치 "+amount(b.previous)+" → "+amount(b.previous+b.change),
    rows:[{name:input.name+" 과거",share:"40%",multiple:multiple(b.own)},...b.peers.map((x,i)=>({
      name:p.names[i],share:Math.round(x.weight*100)+"%",multiple:multiple(x.multiple)}))],
    source:"금융위원회 주식시세 · 금융감독원 OpenDART · "+span+" 공통 월말 "+b.count+"개 기준",
    explanation:b.change && Math.abs(b.change)<1 ? "배수 선택으로 생긴 차이가 1원 미만이라 반올림하면 금액이 같아 보일 수 있어요." : b.larger?"비교기업은 한 주 전체에 적용하는 배수를 바꿔요. 그래서 제품 질문 하나를 한 칸 바꿀 때보다 영향이 컸어요.":""
  };
}
