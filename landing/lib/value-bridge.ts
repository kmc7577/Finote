import type { Input, Report } from "./report-types.ts";

// The engine only reports this share when the combined present value is positive.
export function terminalShareWarning(percent: number) {
  if (!Number.isFinite(percent) || percent <= 100) return "";
  const share = percent < 100.5 ? "100%를 넘어요" : "약 "+Math.round(percent).toLocaleString("ko-KR")+"%예요";
  return "전망 기간의 현금을 지금 가치로 따지면 들어올 돈보다 나갈 돈이 더 많아요. 그만큼 전체 가치가 줄어, 이후에 들어올 현금의 현재가치가 전체의 "+share+". 먼 미래에 대한 가정에 따라 결과가 크게 달라질 수 있어요.";
}

const guides: Record<string,string> = {
  pbr: "이익 중 배당하고 남은 돈이 순자산에 쌓여요. 한 주당 순자산에 배수를 곱해요.",
  per: "예상 이익을 한 주 몫으로 나누고, 그 이익의 몇 배로 평가할지 반영해요.",
  "per-normal": "예상 매출에 과거 여러 해의 이익률을 적용해 평소 한 주 이익을 구하고 배수를 곱해요.",
  peg: "PEG는 이익이 늘어나는 속도와 이익 배수를 비교하는 비율이에요.",
  "ev-sales": "매출에 배수를 곱해 사업 가치를 구하고 현금과 빚 등을 반영해 한 주 몫을 구해요.",
  "ev-ebitda": "영업이익에 감가상각비 등을 더한 뒤 배수를 곱하고 현금과 빚 등을 반영해 한 주 몫을 구해요.",
  "ev-ebit": "영업이익에 배수를 곱하고 현금과 빚 등을 반영한 뒤 주식 수로 나눠요.",
  psr: "한 주당 매출에 배수를 곱해요. 비용에 따라 실제로 남는 이익은 달라요.",
  dcf: "영업이익에서 세금과 투자에 쓸 돈을 빼고 남는 현금을 기준일 가치로 바꿔요.",
  fcfe: "주주에게 돌아갈 이익에서 투자에 필요한 돈을 반영하고 남는 현금을 기준일 가치로 바꿔요.",
  "reverse-dcf": "한 주 가격을 먼저 정하고 그만큼의 가치를 내려면 현금이 얼마나 늘어야 할지 거꾸로 계산해요.",
  rim: "주주가 기대한 수준보다 더 벌거나 덜 번 이익을 기준일 가치로 바꿔 한 주당 순자산에 더해요.",
  ddm: "앞으로 한 주에 받을 배당을 기준일 가치로 바꿔 더해요.",
  sotp: "사업별로 이 회사가 가진 지분의 가치를 더하고 본사 빚 등을 뺀 뒤 주식 수로 나눠요.",
  nav: "자산에서 빚과 다른 주주 몫을 빼고 남은 금액을 주식 수로 나눠요.",
  pffo: "리츠가 부동산을 운영해 번 이익에서 감가상각과 매각 효과를 조정한 뒤 한 주당 금액에 배수를 곱해요.",
};
export const methodGuide = (id:string) => guides[id] ?? "계산 기준을 확인하고 있어요.";

export function blockedReason(id:string, reason?:string) {
  if (id==="peg") return "이 비율로는 예상 한 주 가치를 원으로 구할 수 없어요.";
  if (id==="reverse-dcf") return "나루에서는 한 주 가격을 미리 정하지 않아 성장률을 역산하지 않아요.";
  if (id==="ddm" && reason?.includes("Finote")) return "배당 기록을 확인하지 못해 한 주에 얼마를 받을지 계산하기 어려워요.";
  if (reason?.includes("총 이자부채")) return "사업 가치에서 빼야 할 이자 붙는 빚의 총액을 확인하지 못했어요.";
  return reason?.split(" 사업별 지분가치를 알면")[0]
    .replace(/계산에 필요한 자료를 확인해 주세요 \((.+)\)\./,"$1 자료가 더 필요해요.") || "이 방법에 필요한 자료가 부족해요.";
}

type Row = {label:string; amount:string; kind:"start"|"plus"|"minus"|"total"|"divide"|"multiply"|"note"; value?:number};
const valid = (n:unknown):n is number => typeof n==="number" && Number.isFinite(n);
const num = (n:number, places=0) => n.toLocaleString("ko-KR",{maximumFractionDigits:places});
const won = (n:number) => num(n)+"원";
const money = (n:number) => Math.abs(n)>=1e12 ? num(n/1e12,2)+"조 원" :
  Math.abs(n)>=1e6 ? num(n/1e8,2)+"억 원" : won(n);
const shares = (n:number) => num(n)+"주";
const date = (d:string) => d.replaceAll("-",".");

// The financial statements used as a starting point and the date of the value
// are identical only for the discounted methods.
export function valuationDate(input:Input,id:string):string {
  if (["dcf","fcfe","rim","ddm","reverse-dcf"].includes(id))
    return input.engineEnd ? date(input.engineEnd)+" 기준" : "기초 공시일 기준";
  const target=input.target_period;
  const match=/^(\d{4})년 (?:연간|(\d{1,2})월 결산)$/.exec(target);
  if (match) {
    const month=Number(match[2]??12);
    if (month>=1 && month<=12)
      return date(new Date(Date.UTC(Number(match[1]),month,0)).toISOString().slice(0,10))+" 기준";
  }
  return (target||"전망 기간")+" 기준";
}

function bookUnits(r:Report) {
  const n=r.valuation.bookShares ?? r.bridge?.endShares;
  if (!n) return "";
  return (r.bridge?.preferred?"보통주와 우선주를 합친 ":"보통주 ")+shares(n);
}

export function shareBasis(r:Report) {
  const b=r.bridge, units=bookUnits(r);
  let earnings="", book="";
  if (b && valid(r.eps)) {
    const basis=r.valuation.epsBasis ?? (b.weighted?"weighted":b.epsShares?"equivalent":"scaled");
    if (basis==="weighted" && b.epsShares)
      earnings="실적표의 한 주 이익은 보통주 이익을 기간 평균 보통주 "+shares(b.epsShares)+"로 나눈 값이에요.";
    else if (basis==="equivalent" && units)
      earnings="실적표의 한 주 이익은 주주 몫의 순이익을 "+units+"로 나눈 값이에요.";
    else if (basis==="scaled" && valid(b.baseEps) && valid(b.baseParentWon))
      earnings="실적표에서는 주주 몫의 이익이 변한 비율만큼 공시된 한 주 이익을 조정했어요.";
  }
  if (b?.endShares && valid(r.bps)) {
    const kind=b.preferred?"보통주와 우선주를 합친 ":"보통주 ";
    book="한 주당 순자산은 주주 몫의 순자산을 기말 "+kind+shares(b.endShares)+"로 나눈 값이에요.";
  }
  return {earnings,book};
}

function periodLabel(start:string,elapsed:number,months:number) {
  if (!/^\d{4}-\d\d-\d\d$/.test(start)) return (elapsed+1)+"~"+(elapsed+months)+"개월차";
  const [year,month]=start.split("-").map(Number);
  const first=new Date(Date.UTC(year,month+elapsed,1)), last=new Date(Date.UTC(year,month+elapsed+months-1,1));
  const from=first.getUTCMonth()+1, to=last.getUTCMonth()+1;
  if (from===1 && to===12) return first.getUTCFullYear()+"년";
  const prefix=first.getUTCFullYear()===last.getUTCFullYear()?"":last.getUTCFullYear()+"년 ";
  return first.getUTCFullYear()+"년 "+from+"월~"+prefix+to+"월";
}

// Presentation only. Never reverse-engineer missing operands from a displayed
// share value or recompute the forecast when switching between web and PDF.
export function valueBridge(input:Input,r:Report) {
  const {method:id,bridge:b,valuation:v}=r;
  const a=v.inputs ?? {}, rows:Row[]=[], notes:string[]=[];
  const usable = valid(v.value) && (!v.unit || v.unit==="원") && !["peg","reverse-dcf"].includes(id)
    && (!v.state || ["추천","사용 가능"].includes(v.state));
  let title="실적에서 한 주의 가치까지", intro=methodGuide(id);
  if (!usable) return {title,intro,rows,notes:[blockedReason(id,v.reason)],available:false,result:"계산 보류"};
  const add=(kind:Row["kind"],label:string,amount:string,value?:number)=>rows.push({kind,label,amount,value});
  const step=(name:string,unit:string)=>{
    const n=v.steps.find(([k,,u])=>name===k && unit===u)?.[1];
    return valid(n)?n:undefined;
  };
  const term=(label:string,n:number,fmt=money,bar=false)=>{
    add(n<0?"minus":"plus",label,fmt(Math.abs(n)),bar?n:undefined);
  };
  const parent=input.engineScope==="CFS"?"지배주주":"주주";
  const year=input.target_period?.replace(" 연간","") || (b?.end?.endsWith("06-30")?"2027년 6월 결산":"2027년");
  const metric=step("주당 기준","원");
  const shareNote=()=>{
    if (b?.preferred && (a.shares===b.endShares || id==="pbr"))
      notes.push("우선주 "+shares(b.preferred)+"도 보통주와 같은 몫으로 보고 함께 나눴어요.");
  };
  if (id==="pbr" || id==="nav") {
    title=id==="pbr"?"번 돈이 한 주당 순자산에 어떻게 쌓일까요?":"주주에게 남는 자산은 얼마일까요?";
    intro="순자산은 가진 자산에서 빚을 뺀 금액이에요. 이익이 나면 늘고, 손실이 나거나 배당을 주면 줄어요.";
    if (b && valid(b.startWon) && valid(b.interimWon) && valid(b.targetWon) && valid(b.endWon) &&
        valid(b.knownWon) && valid(b.estimatedWon) && b.endShares && b.endShares>0) {
      if (parent==="지배주주" && valid(r.netWon))
        intro+=" "+year+" 전체 "+(r.netWon<0?"순손실 ":"순이익 ")+money(Math.abs(r.netWon))+"에서 자회사의 다른 주주 몫을 뺀 금액이 지배주주 몫이에요.";
      add("start",date(b.start)+" "+parent+" 순자산",money(b.startWon),b.startWon);
      if (b.issueWon) term("유상증자로 들어온 돈",b.issueWon,money,true);
      if (b.interimMonths>0) term((b.interimMonths===3?"2026년 10~12월":year.includes("결산")?"2026년 6월 결산":"2026년")+" "+(b.interimWon<0?"손실":"이익")+" 가정",b.interimWon,money,true);
      term(year+" "+parent+(b.targetWon<0?" 순손실":" 순이익"),b.targetWon,money,true);
      if (b.knownWon>0) term("이미 공시한 배당",-b.knownWon,money,true);
      add("minus",b.knownWon?"추가 배당 가정":"예상 배당 합계",money(b.estimatedWon),-b.estimatedWon);
      add("total",date(b.end)+" 예상 순자산",money(b.endWon),b.endWon);
      add("divide","기말 주식 수",shares(b.endShares));
      if (b.interimMonths>0) notes.push("전망 연도 전 "+b.interimMonths+"개월은 기준 실적을 월수에 맞춰 적용했어요. 내 답은 "+year+"에만 반영돼요.");
      if (b.assumedPayout) notes.push("배당 자료가 없어 흑자일 때 이익의 35%를 배당한다고 가정했어요. 회사 방침은 아니에요.");
      else if (valid(b.payout)) notes.push("흑자일 때 이익의 "+num(100*b.payout,2)+"%를 배당한다고 가정했어요.");
      else if (b.fixedDividend) notes.push(b.knownWon?"이미 공시한 배당과 별개로 2027년에는 기존 정규 배당 규모를 유지한다고 봤어요.":"기존 배당 금액을 유지한다고 가정했어요.");
      shareNote();
    }
    if (!rows.length && id==="nav") {
      const equity=step("보통주 몫","억 원");
      if (valid(equity) && a.shares) {
        add("start","주주에게 남는 순자산",money(equity*1e8));
        add("divide","주식 수",shares(a.shares));
      }
    }
    if (id==="pbr" && valid(metric)) {
      add(rows.length?"total":"start","한 주당 순자산(BPS)",num(metric,2)+"원");
      notes.push("배수는 한 주당 순자산 1원을 얼마로 평가할지 나타내요.");
    } else if (id==="nav") {
      notes.push("자산의 장부 금액을 쓰고, 이미 뺀 빚이나 다른 주주 몫은 다시 빼지 않아요. 배수도 곱하지 않아요.");
    }
  } else if (id==="per" || id==="per-normal") {
    const normal=id==="per-normal";
    title=normal?"평소라면 한 주에 얼마나 벌까요?":"예상 이익 중 한 주 몫은 얼마일까요?";
    if (normal) {
      add("start","예상 매출",money(r.salesWon));
      const median=step("보통주 귀속 이익 중앙값","억 원");
      if (valid(median)) add("note","과거 "+(a.earnings?.length ? a.earnings.length+"년" : "여러 해")+" 이익률로 구한 이익의 중앙값",money(median*1e8));
      if (a.shares) add("divide","주식 수",shares(a.shares));
      notes.push("예상 매출은 그대로 두고 이익률만 해마다 바꿔 본 뒤, 이익을 크기순으로 놓고 가운데 값을 썼어요.");
    } else if (b && valid(r.parentWon)) {
      add("start",parent+" 순이익",money(r.parentWon));
      if (b.epsShares) {
        if (b.weighted && valid(r.commonWon)) add("note","그중 보통주 이익",money(r.commonWon));
        add("divide",b.weighted?"기간 평균 보통주 수":"주식 수",shares(b.epsShares));
        if (!b.weighted && b.preferred) notes.push("우선주도 같은 몫으로 보고 함께 나눴어요.");
      } else if (valid(b.baseParentWon) && valid(b.baseEps)) {
        add("divide","기준 "+parent+" 순이익",money(b.baseParentWon));
        add("multiply","기준 한 주당 이익",num(b.baseEps,2)+"원");
        notes.push("주식 수로 직접 나누는 대신 이익이 변한 비율만큼 기존 한 주 이익을 조정했어요.");
      }
    }
    if (valid(metric)) add("total",normal?"평소 한 주당 이익":"한 주당 이익(EPS)",num(metric,2)+"원");
  } else if (id==="dcf" || id==="fcfe") {
    const firm=id==="dcf", profit=firm?b?.nopatWon:b?.commonNetWon, flow=a.flows?.at(-1);
    title=firm?"사업에서 남는 현금의 가치는 얼마일까요?":"주주에게 남는 현금의 가치는 얼마일까요?";
    if (firm && valid(r.opWon)) add("note",year+" 영업이익",money(r.opWon));
    if (valid(profit)) add("note",year+(firm?" 세후 영업이익":" 보통주 이익"),money(profit));
    if (valid(profit) && valid(flow)) {
      const investment=profit-flow*1e8;
      if (Math.abs(investment)>1000) add("note",year+(investment<0?" 회수한 돈":" 사업에 다시 쓸 돈"),money(Math.abs(investment)));
    }
    const first=step("예상 기간의 현재가치","억 원"), later=step("이후 기간의 현재가치","억 원");
    const timeline=v.cashTimeline;
    if (timeline?.length && valid(first)) {
      let elapsed=0;
      for (const {months,cash,present} of timeline) {
        add("note",periodLabel(b?.start||input.engineEnd,elapsed,months)+" 투자 반영 후 현금",money(cash*1e8));
        elapsed+=months;
        const label=elapsed+"개월 뒤의 현금을 할인한 금액";
        if (elapsed===months) add("start",label,money(present*1e8));
        else term(label,present*1e8);
      }
      add("total","전망 기간 현금의 현재가치",money(first*1e8));
    } else {
      if (valid(flow)) add("note",year+" 투자 반영 후 현금",money(flow*1e8));
      if (valid(first)) add("start","전망 기간 현금의 현재가치",money(first*1e8));
    }
    if (valid(later)) term("이후 현금의 현재가치",later*1e8);
    if (firm) {
      const range=v.debtRange;
      const debtLabel=range?"이자 내는 빚 (상한 가정)":"이자 내는 빚";
      for (const [label,n,sign] of [["보유 현금",a.cash,1],[debtLabel,a.debt,-1],["우선주 몫",a.preferred,-1],["다른 주주 몫",a.nci,-1]] as const)
        if (n) term(label,n*1e8*sign);
      if (range) {
        notes.push("이자 내는 빚의 총액이 확인되지 않았어요. "+money(range.min*1e8)+"~"+money(range.max*1e8)+
          " 범위에서 한 주 가치 차이가 5% 이내여서 빚을 가장 크게 잡았어요. 가장 적게 잡으면 한 주 가치는 "+
          won(range.valueAtMin)+"으로 "+num(range.spread*100,2)+"% 높아져요.");
      }
      shareNote();
    } else notes.push("주주에게 남는 현금으로 시작해 빚을 다시 빼지 않아요.");
    const equity=step(firm?"보통주 몫":"보통주 지분가치","억 원");
    if (valid(equity)) add("total","주주 몫",money(equity*1e8));
    if (a.shares) add("divide","주식 수",shares(a.shares));
    if (valid(a.steady) && a.g===0) notes.push("전망 이후 연간 현금은 추가 성장 투자가 필요 없다고 보고 "+money(a.steady*1e8)+"으로 잡았어요.");
  } else if (id==="rim" || id==="ddm") {
    const rim=id==="rim", opening=step("기초 보통주 BPS","원");
    title=rim?"기대보다 더 번 이익은 얼마일까요?":"앞으로 받을 배당의 가치는 얼마일까요?";
    const units=bookUnits(r);
    if (rim) {
      const eps=a.epsList?.at(-1),dps=a.dpsList?.at(-1);
      if (valid(eps) && valid(dps)) {
        if (units) add("note","순자산과 같은 기준으로 나누는 주식 수",units);
        add("note",year+" 순이익과 배당을 한 주로 환산",num(eps,2)+"원 · "+num(dps,2)+"원");
        if (units) notes.push("순자산 변화를 계산하기 위해 주주 몫의 순이익과 배당 총액을 모두 기말 "+units+"로 나눴어요.");
        const basis=shareBasis(r);
        if (valid(r.eps) && Math.abs(r.eps-eps)>.005 && basis.earnings)
          notes.push(basis.earnings+" 이 기준 차이로 실적표의 "+won(r.eps)+"과 여기서 쓴 한 주 이익이 달라요.");
      }
      if (valid(opening) && valid(eps) && valid(a.r) && a.epsList && a.dpsList) {
        const dividends=a.dpsList;
        const start=a.epsList.slice(0,-1).reduce((book,e,i)=>book+e-dividends[i],opening);
        const required=start*a.r/100;
        if (valid(required)) notes.push(year+"에는 한 주 이익 "+num(eps,2)+"원에서 기대한 이익 "+num(required,2)+"원을 빼면 초과이익은 "+num(eps-required,2)+"원이에요.");
      }
      if (valid(opening)) add("start","처음 한 주당 순자산",num(opening,2)+"원");
      notes.push("매 기간 처음 순자산에 그 기간의 기대 수익률을 곱한 만큼을 한 주 이익에서 빼요. 배당한 돈은 다음 순자산에 남지 않아요.");
    } else {
      const label=v.dividendBasis==="common"?" 보통주 한 주 배당":" 한 주 배당";
      a.dividends?.forEach((n,i,list)=>add("note",i===list.length-1?year+label:(b?.interimMonths?"그 전 "+b.interimMonths+"개월":"이전 기간")+" 한 주 배당",num(n,2)+"원"));
      if (v.dividendBasis==="common") notes.push("기존 보통주 한 주의 정규 배당액을 유지한다고 봤어요. 전체 배당을 주식 수로 나눈 금액과 다를 수 있어요.");
      else if (v.dividendBasis==="equivalent" && units) notes.push("정규 배당 총액을 "+units+"로 나눠 한 주 배당을 계산했어요.");
      if (b?.fixedDividend) notes.push("배당 금액을 고정해 실적 답변이 바뀌어도 이 값은 같아요.");
      else if (valid(b?.payout)) notes.push("한 주 이익이 양수일 때 "+num(100*b.payout,2)+"%를 배당한다고 봤어요.");
    }
    const first=step(rim?"예상 기간 초과이익 현재가치":"예상 기간 배당 현재가치","원");
    const later=step(rim?"이후 초과이익 현재가치":"이후 배당 현재가치","원");
    if (valid(first)) {
      if (rim) term("전망 기간 초과이익의 현재가치",first,won);
      else add("start","전망 기간 배당의 현재가치",won(first));
    }
    if (valid(later)) term(rim?"이후 초과이익의 현재가치":"이후 배당의 현재가치",later,won);
  }
  if (!rows.length) for (const [label,n,unit] of v.steps) {
    if (valid(n) && label!=="입력한 배수") add("note",label,num(n,2)+unit);
  }
  if (valid(a.multiple)) {
    add("multiply","적용 배수",num(a.multiple,4)+"배");
    notes.push("금액과 배수는 반올림해 표시하고, 계산에는 반올림 전 숫자를 써요.");
  }
  if (valid(a.r) && valid(a.g)) notes.push("나중에 받을 돈은 연 "+num(a.r,2)+"%로 할인해 "+valuationDate(input,id)+" 가치로 바꿨어요. 전망 이후 성장률은 연 "+num(a.g,2)+"%로 가정했어요.");
  return {title,intro,rows,notes,available:true,result:won(v.value!)};
}
