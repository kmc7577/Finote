import { reasons522 } from "./reasons522.ts";
import { fmt } from "./format.ts";
import { changeAmount, gapEok, rateSource } from "./product-story.ts";
import { peerSummary, rateText, type Input, type Output, type Question, type Report } from "./report-types.ts";

const won = (n: number | null) => n == null ? "계산 보류" : fmt.nf(n) + "원";
const eok = (n: number) => fmt.krw(n / 1e8);

// 특정 검토 메모만 풀어 쓴다. 다른 버전의 추천 이유나 뒤에 붙은 계산 경고는 덮어쓰지 않는다.
const explanations = new Map([
  ["재검토 후 4개. 터미널과 임대의 독립 수익 금액, 연료비의 전가율·회수 시점 부족. 연료비 변화를 운임과 별도로 중복시키지 않음. 경기·가격에 따른 이익 변동을 감안해 순자산 기준을 우선 검토.",
    "경기와 운임에 따라 한 해 이익이 크게 달라질 수 있어 순자산을 기준으로 봐요. 터미널과 임대 수입은 따로 구분하기 어려워요. 연료비가 운임에 언제 얼마나 반영될지 몰라 연료비 변화도 따로 더하지 않았어요."],
  ["발전 설비와 규제 요금의 영향을 고려했다. 가정과 공장의 사용량 차이가 커 고객 수로 나누지 않고 구입비 정산은 제외한다.",
    "전기요금은 규제를 받고 이익은 요금에 따라 달라져요. 발전 설비 같은 자산도 반영하는 순자산을 봐요. 가정과 공장의 전기 사용량이 달라 고객 수로 나누지 않았고, 전기를 사 온 비용의 정산은 따로 계산하지 않았어요."],
  ["보고서는 PER을 쓰지만 날씨와 원재료에 따른 단기 변동을 줄이기 위해 비교 가능한 이익의 중앙값에 배수를 적용한다.",
    "날씨와 원재료 가격에 따라 해마다 이익이 달라져요. 유난히 많이 벌거나 적게 번 해의 영향을 줄이려고 여러 해의 이익 중 가운데 값을 써요."],
  ["메모리 업황에 민감한 이익보다 예상 순자산을 기준으로 비교한다. 증권사 표의 산식 유형만 참고하고 제시 배수를 쓰지 않는다.",
    "메모리 경기에 따라 한 해 이익이 크게 달라질 수 있어 예상 순자산을 비교해요. 증권사 자료는 계산 방법만 참고했어요."],
  ["PER과 사업 합산 평가가 모두 확인된다. 사업별 지분·비상장 가치 입력이 부족해 광고와 거래 활동을 반영하는 연결 이익을 쓴다.",
    "사업별로 보유한 지분과 그 가치를 따로 확인하기 어려워요. 광고와 쇼핑 거래에서 얻은 이익을 자회사까지 합쳐서 봐요."],
  ["항공사 리서치의 EV/EBITDA와 PBR 중 기재·차입과 연결 자본을 반영할 수 있는 PBR 채택. 비교 EV 배수는 확인이 더 필요하다.",
    "비행기 같은 자산과 빌린 돈을 함께 볼 수 있어 순자산을 써요. 회사 전체의 가치를 비교할 배수는 더 확인해야 해요."],
  ["두 보고서의 SOTP와 달리 보유 지분별 시장가치 자료가 부족해 장부 NAV만 참고한다. 주요 건설 이익 미연결.",
    "보유 지분의 시장 가치를 각각 확인하기 어려워 장부에 적힌 순자산을 참고해요. 주요 건설 사업의 이익은 이 계산에 연결되지 않았어요."],
]);
export function plainReason(input:Input, text = input.recommendationReason) {
  const before = input.recommendationReason;
  const reviewed = reasons522[input.code];
  const after = reviewed && (reviewed.digest===input.inputDigest || reviewed.digest===input.parent527) && reviewed.before===before
    ? reviewed.after : explanations.get(before);
  return after && text.startsWith(before) ? after+text.slice(before.length) : text;
}

export { gapEok };
export function gapWon(n: number | null) {
  if (n == null) return "계산 보류";
  if (n === 0) return "변화 없음";
  const a = Math.abs(n);
  if (a < 0.00001) return n > 0 ? "0.00001원 미만 증가" : "0.00001원 미만 감소";
  return (n > 0 ? "+" : "−") + a.toLocaleString("ko-KR", { maximumFractionDigits: a < 1 ? 5 : 0 }) + "원";
}

export function businessName(group: string, product: string) {
  return /[가-힣]/.test(group) && group !== "생계외" ? group : product;
}

export function scopeAmount(q: Question, report: Report, revenue: string) {
  const group = report.businesses?.find(g => g.name === q.group);
  if (!group || !Number.isFinite(group.amount)) return "";
  const name = businessName(group.name, q.product);
  return `${name} 기준 ${revenue} ${eok(group.amount)}`;
}

export function costReversal(sales: number, op: number, revenue: string) {
  if (!(sales * op < 0)) return "";
  const change = sales > 0 ? "늘어 영업이익이 줄었어요" : "줄어 영업이익이 늘었어요";
  return `영업비용이 ${revenue}보다 더 많이 ${change}. 비용이 그대로라면 영업이익도 ${revenue}과 같은 폭으로 달라져요.`;
}

export function smallGap(before: number | null, after: number | null) {
  if (before == null || after == null || !Number.isFinite(after - before) || before === after ||
      Math.abs(after - before) >= 1) return "";
  return won(before) === won(after)
    ? "차이가 1원 미만이라 원 단위로 반올림하면 두 금액이 같아요."
    : "반올림하기 전 차이는 1원 미만이에요.";
}

// 평가법마다 워커가 실제로 사용한 항목을 읽는다. 평소 이익을 이번 전망 EPS로 대체하지 않는다.
export function valueExplanation(r: Report) {
  const {value,steps,inputs}=r.valuation;
  if(value==null || !Number.isFinite(value) || !steps?.length) return "";
  const step=(key:string,unit:string)=>{
    const v=steps.find(([k,,u])=>k===key && u===unit)?.[1];
    return typeof v==="number" && Number.isFinite(v) ? v : undefined;
  };
  const metric=step("주당 기준","원"), multiple=step("입력한 배수","배");
  const name:Record<string,string>={pbr:"한 주당 순자산",per:"한 주당 이익","per-normal":"평소 한 주당 이익",pffo:"한 주당 운영 이익"};
  if(name[r.method] && metric!=null && multiple!=null) {
    const why=r.method==="pbr" ? "이익 중 배당하고 남은 돈은 순자산에 더하고 손실은 뺐어요." :
      r.method==="per-normal" ? "여러 해의 이익을 크기순으로 놓고 가운데 값을 썼어요." :
      r.method==="per" ? "보통주에 돌아가는 이익을 한 주 기준으로 봐요." : "";
    return [why,name[r.method]+" "+fmt.nf(metric,2)+"원 × "+fmt.nf(multiple,4)+"배 ≈ "+won(value)].filter(Boolean).join(" ");
  }
  if(r.method==="rim") {
    const book=step("기초 보통주 BPS","원"), first=step("예상 기간 초과이익 현재가치","원"), later=step("이후 초과이익 현재가치","원");
    if(book!=null && first!=null && later!=null) {
      const term=(v:number,label:string)=> (v<0?" − ":" + ")+label+" "+won(Math.abs(v));
      return "주주가 기대한 이익과의 차이를 오늘 돈으로 바꿔 순자산에 반영했어요. 처음 한 주당 순자산 "+won(book)+term(first,"전망 기간")+term(later,"그 이후")+" ≈ "+won(value);
    }
  }
  if(r.method==="ddm") {
    const first=step("예상 기간 배당 현재가치","원"), later=step("이후 배당 현재가치","원");
    if(first!=null && later!=null) return "한 주에 받을 배당을 오늘 돈으로 바꿨어요. 전망 기간 "+won(first)+" + 그 이후 "+won(later)+" ≈ "+won(value);
  }
  const equity=step("보통주 몫","억 원") ?? step("보통주 지분가치","억 원");
  if(equity!=null && inputs?.shares && inputs.shares>0) {
    const cash = r.method==="dcf" ? "앞으로 사업에서 남을 현금을 오늘 가치로 바꾼 뒤 현금과 빚 등을 반영했어요. " :
      r.method==="fcfe" ? "투자와 빚 상환 등을 반영한 뒤 주주에게 남을 현금을 오늘 가치로 바꿨어요. " : "";
    return cash + "보통주에 돌아가는 금액을 주식 수로 나눠요. "+fmt.nf(equity,2)+"억 원 ÷ "+fmt.nf(inputs.shares)+"주 ≈ "+won(value);
  }
  return "";
}

function checkNext(input: Input, q: Question) {
  if(q.id==="039240-q530-volume") return "고객이 맡긴 철판의 가공 수수료와 직접 판 철판의 매출을 구분해 보세요.";
  if(q.id==="088910-q530-volume") return "살아 있는 닭과 병아리의 판매 마릿수를 손질한 닭고기 판매량과 나눠 보세요.";
  if(q.id==="163280-q530-volume") return "바이오가스용 필터를 따로 얼마나 팔았는지 살펴보세요. 설비 전체의 납품액과 구분해요.";
  if(q.id==="030200-q513-devices") return "KT가 기기를 판 금액과 사 온 비용이 얼마나 벌어졌는지 확인해 보세요. 통신 요금은 따로 봐요.";
  if(q.id==="163280-q516-capture") return "수주한 금액 중 올해 설치를 끝내 고객에게 넘긴 설비가 얼마인지 확인해 보세요.";
  if(q.group==="톡비즈 광고") return "카카오톡에서 광고를 보여 준 횟수와 같은 광고 한 번에 받은 돈을 나눠 보세요.";
  if(q.group==="톡비즈 커머스") return "선물 주문이 늘었는지, 한 번에 더 비싼 선물을 샀는지 나눠 보세요.";
  if(q.id==="185750-q513-bone") return "한 약에서 다른 약으로 바꾼 경우를 빼고 두 골다공증 약을 합쳐 얼마나 더 썼는지 보세요.";
  if(q.id==="002390-q513-sleep") return "한독이 계속 약을 공급하는지, 처방 한 건당 수량이 달라졌는지 확인해 보세요.";
  if (input.study && input.code === "005930") {
    if (q.group === "스마트폰") return q.axis === "quantity"
      ? "출하한 대수와 실제로 팔린 대수는 다를 수 있어요. 발표한 대수가 어느 쪽인지 확인해 보세요."
      : "대당 평균 가격을 같은 통화로 비교해 보세요. 환율만 바뀌어도 원화 매출이 달라져요.";
    if (q.group === "메모리") return q.axis === "quantity"
      ? "D램과 낸드가 각각 얼마나 팔렸는지 같은 용량 단위로 비교해 보세요."
      : "D램과 낸드의 가격이 서로 다른 방향으로 움직였는지 살펴보세요.";
  }
  if (input.study && input.code === "271560") return q.axis === "quantity"
    ? "가격만 올라도 매출이 늘어요. 팔린 과자의 무게를 따로 공개했는지 살펴보세요."
    : "같은 무게의 과자를 팔고 할인 후 받은 금액을 비교해 보세요. 국내와 해외의 변화는 다를 수 있어요.";
  if (q.id.includes("-q59-")) {
    const cue:Record<string,string>={
      album:"앨범 판매 장수와 음반 매출을 함께 보세요. 한정판이 많이 팔리면 장당 금액도 달라져요.",
      stream:"음원 수입이 달라졌다면 재생 횟수와 한 번 재생할 때 받는 돈을 구분해 보세요.",
      "built-in":"건설사 주문 물량 중 실제로 설치를 끝낸 가구가 얼마나 되는지 확인해 보세요.",
      concert:"유료 관객 수와 회사에 돌아간 공연 수입을 함께 보세요. 티켓 가격이 전부 회사 몫은 아니에요.",
      agency:"광고를 맡은 건수와 한 건에서 번 돈을 나눠 보세요.",
      license:"새로 가입한 병원과 계약을 끝낸 병원을 함께 살펴보세요. 전산망 구축비는 따로 봐요.",
      expired:"새로 판 상품권보다 사용과 환불 기한이 모두 끝난 미사용 금액을 확인해 보세요.",
      mircera:"환자 수와 환자 한 명이 주사를 맞는 횟수를 나눠 보세요.",
    };
    const key=q.id.split("-q59-")[1].replace(/-(quantity|price|volume)$/,"");
    return cue[key] ?? "약국에 공급한 수량과 한 개당 받은 돈을 나눠 보세요. 같은 용량끼리 비교하면 더 정확해요.";
  }
  if (q.driver === "대출 연결 건수") return "다른 은행 대출을 연결한 건수와 건당 받은 수수료를 나눠 보세요.";
  if (q.axis === "balance" || q.driver === "대출 이용자 수") return "대출을 받은 사람 수와 한 사람당 빌린 금액을 나눠 보세요.";
  if (/작업량|인도 물량/.test(q.driver)) return "이미 받은 주문 중 실제로 작업을 마쳐 매출로 잡힌 금액을 확인해 보세요.";
  if (/평균.*가격/.test(q.driver)) return "같은 제품의 가격이 달라졌는지, 비싼 제품이 더 많이 팔렸는지 나눠 보세요.";
  if (q.axis === "price") return "비싼 제품이 더 많이 팔려도 평균 가격은 올라가요. 같은 조건끼리 비교해 보세요.";
  if (q.axis === "spend") return q.driver === "광고주당 광고비"
    ? "광고주 수와 광고주 한 곳이 쓴 금액을 나눠 보세요."
    : "전체 금액과 한 번에 쓴 금액을 구분해 보세요.";
  if (/빈도|횟수/.test(q.driver)) return "전체 횟수와 한 고객이 이용한 횟수를 구분해 보세요.";
  if (/구매자|고객 수|사는 사람|광고주 수/.test(q.driver)) return "기존 고객이 돈을 더 써도 매출은 늘어요. 고객 수를 따로 공개했는지 살펴보세요.";
  if (/판매량|대수|물량|수량|납품량/.test(q.driver)) return "가격만 바뀌어도 매출이 달라져요. 실제로 팔린 수량을 따로 공개했는지 살펴보세요.";
  return "이 항목을 따로 공개했다면 지난해 같은 기간과 비교해 보세요.";
}

// 한 답의 효과들을 더하지 않는다. 여러 답의 결과는 워커가 계산한 사업별 증감액을 읽는다.
function businessChange(r: Report, focus: Question, changed: Question[], revenue: string) {
  const group = r.businesses?.find(g => g.name === focus.group);
  if (!group) return "";
  const same = changed.filter(q => q.group === focus.group);
  const other = r.businesses?.filter(g => g.delta * group.delta < 0)
    .sort((a,b) => Math.abs(b.delta) - Math.abs(a.delta))[0];
  const counter = other && changed.find(q => q.group === other.name);
  if (same.length < 2 && !counter) return "";
  const subject = businessName(group.name, focus.product);
  const rest = same.filter(q => q.id !== focus.id);
  const offset = rest.some(q => r.answers[q.id].pct * r.answers[focus.id].pct < 0);
  const combined = rest.length ? rest.map(q => q.driver+" "+rateText(r.answers[q.id].pct)).join(" · ")+
    (offset ? "도 반영했어요. 두 변화가 반대 방향으로 작용했어요. " : "도 함께 반영했어요. ") : "";
  const opposite = counter && other ? ` 반대로 ${counter.product} ${revenue}은 ${gapEok(other.delta)}이에요.` : "";
  const both = rest.length && group.amount>0 ? ` (${rateText(group.delta/group.amount*100)})` : "";
  const relation = rest.length && !group.segments?.length && group.quantity!==1 && group.unitFactor!==1 &&
    group.quantity!=null && group.unitFactor!=null && Number.isFinite(group.interaction) && Math.abs(group.interaction)>=1
    ? ` 수량이 달라진 부분에도 새 ${same.some(q=>q.axis==="price")?"가격":"단위당 금액"}을 적용한 차이 ${gapEok(group.interaction)}도 들어 있어요.` : "";
  return `${combined}${subject} ${revenue} 변화는 기준 ${eok(group.amount)} 대비 ${gapEok(group.delta)}${both}입니다.${relation}${opposite}`;
}

// 단계별 변화는 기본 비중에서 시작한다. 답 하나를 되돌리는 비교는 최종 비중을 고정한다.
export function reportStory(input: Input, output: Output) {
  const { report: r, base, effects } = output;
  const value = output.blocked ? null : r.valuation.value;
  const peer = value == null ? undefined : r.comparison;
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
  const unresolved = counts.length ? counts.join(" · ") + ". 내 전망에서 빼고 계산할 때만 기준 수준을 썼어요." : "";
  const changed = questions.filter(q => (r.answers[q.id]?.index ?? 5) < 5 && r.answers[q.id]?.pct);
  const ranked = changed.flatMap(q => {
    const effect = effects.find(e => e.id === q.id);
    if (!effect) return [];
    const diff = value == null ? effect.op : effect.value;
    return diff == null || !Number.isFinite(diff) ? [] : [{ q, effect, size: Math.abs(diff) }];
  }).sort((a, b) => b.size - a.size);
  const top = ranked[0];
  const focus = top?.q ?? changed[0] ?? pending[0] ?? questions[0];
  const revenue = input.code === "323410" ? "영업수익" : "매출";
  const metric = value == null ? "영업이익" : "예상 한 주 가치";
  const held = questions.length - pending.length - changed.length;
  let headline = !held ? "아직 실적 전망을 정하지 않았어요" : `실적 항목 ${held}개는 비슷할 걸로 봤어요`;
  let detail = peer?.change ? "실적은 기준 그대로예요. 비교기업 비중만 바뀌어 예상 한 주 가치가 달라졌어요." : "기준 실적을 그대로 두고 계산했어요.";
  let answerText = "", impact = "", scope = "", caution = "";
  if (top && top.size > 0) {
    const { q, effect } = top;
    const answer = r.answers[q.id];
    const tied = ranked.filter(x => x.size >= top.size * 0.99).length;
    const qualifier = ranked.length < changed.length ? "비교 가능한 답 중 " : "";
    const label = tied > 1 ? `영향이 비슷하게 큰 실적 답 ${tied}개 중 하나` : "가장 영향이 큰 실적 답";
    const difference = value == null ? gapEok(effect.op) : gapWon(effect.value);
    headline = `${qualifier}${label} · ${metric} ${difference}`;
    const current = value == null ? eok(r.opWon) : won(value);
    const before = value == null ? eok(r.opWon - effect.op) : won(value - effect.value!);
    const fixed = peer?.change ? "비교기업 비중과 다른 답" : "다른 답";
    const profit = r.opWon < 0 && r.opWon - effect.op < 0 && Math.abs(effect.op) >= 10000
      ? `영업손실 ${changeAmount(effect.op)} ${effect.op > 0 ? "감소" : "증가"}` : `영업이익 ${gapEok(effect.op)}`;
    const source = rateSource(q, answer.index);
    answerText = `${q.product} · ${q.driver} “${q.choices[answer.index!]}” → 나루의 가정 ${rateText(answer.pct)}${source ? " (" + source + ")" : ""}`;
    scope = scopeAmount(q, r, revenue);
    caution = costReversal(effect.sales, effect.op, revenue);
    impact = `${revenue} ${gapEok(effect.sales)} → 영업비용 ${gapEok(effect.sales - effect.op)} → ${profit}`;
    const reset = current === before
      ? `${metric} 차이 ${value == null ? gapEok(-effect.op) : gapWon(-effect.value!)} (반올림 전)`
      : `${metric} ${current} → ${before}`;
    detail = `${fixed}은 그대로 두고 이 답만 ‘${q.choices[2] || "유지"}’로 되돌리면 ${reset}.`;
    if (value != null && effect.value != null) {
      const tiny = smallGap(value - effect.value, value);
      if (tiny) detail += " " + tiny;
    }
  } else if (changed.length) {
    headline = "실적 전망을 바꾼 답이 있어요";
    detail = `‘${focus.product} · ${focus.driver}’에 변화 폭 ${rateText(r.answers[focus.id].pct)}를 적용했어요. 답별 차이는 아래에서 확인할 수 있어요.`;
  }
  const operating = r.opWon < 0 ? "영업손실 "+eok(-r.opWon) : "영업이익 "+eok(r.opWon);
  const performance = `${input.target_period} 전망 · ${revenue} ${eok(r.salesWon)}, ${operating}`;
  const combined = businessChange(r,focus,changed,revenue);
  const next = `‘${focus.product} · ${focus.driver}’부터 확인해 보세요. ${checkNext(input,focus)}`;
  const formula=value==null ? "" : valueExplanation(r);
  const rounding = (formula ? "식에 표시한 숫자는 읽기 쉽게 반올림했어요. " : "")+
    "차이는 반올림 전에 계산해서 표시한 금액을 직접 뺀 값과 1원 차이가 날 수 있어요.";
  return { focusId: focus.id, headline, answerText, scope, impact, caution, detail, combined, performance, steps, formula, explanation, unresolved, rounding, next };
}
