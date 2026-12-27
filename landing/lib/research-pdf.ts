// 증권사 기업분석 리포트의 짜임(왼쪽 요약 칸, 오른쪽 핵심 문장과 표, 번호 붙은 표, 끝쪽 고지)을 참고한 상세 PDF.
// 예상 한 주 가치와 계산 근거는 화면 리포트와 같은 결과 객체에서만 읽는다.
import { productStory } from "./product-story.ts";
import { income } from "./common-size.ts";
import { businessName, gapEok, gapWon, plainReason, reportStory, scopeAmount, smallGap } from "./report-story.ts";
import { fmt } from "./format.ts";
import { createPdf, PAGE_H, PAGE_W, rgb, type Color, type Fonts } from "./pdf-writer.ts";
import { methodName, peerSummary, percentages, rateText, type Input, type Output, type Sensitivity } from "./report-types.ts";

const INK = rgb("#172339"), SOFT = rgb("#3a4760"), MUTED = rgb("#5a6780"), LINE = rgb("#d5dce8");
const BLUE = rgb("#2459e7"), PALE = rgb("#eaf1ff"), WHITE = rgb("#ffffff"), UP = rgb("#c8283a");
const L = 36, R = PAGE_W - 36, W = R - L, BOTTOM = PAGE_H - 56;

const nf = (n: number, d = 0) => n.toLocaleString("ko-KR", { maximumFractionDigits: d });
const won = (n: number | null) => (n == null ? "계산 보류" : nf(n) + "원");
const eok = (n: number) => fmt.krw(n / 1e8);
const sign = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "");
const tone = (n: number | null): Color => (!n ? MUTED : n > 0 ? UP : BLUE);
const growth = (from: number, to: number) => {
  if (!(from > 0)) return "비교 안 함";
  const p = (to / from - 1) * 100;
  if (p === 0) return "0%";
  return Math.abs(p) < 0.005 ? sign(p)+"0.005% 미만" : sign(p) + nf(Math.abs(p), Math.abs(p) < 1 ? 2 : 1) + "%";
};
/** 공시 단위(백만원, 천원)를 억 원으로 읽기 쉽게 바꾸고, 이 화면에서 할 수 없는 입력 안내는 뺀다. */
const naru = (s: string) => s.replaceAll("Finote", "나루")
  .replace(/(\d[\d,]*(?:\.\d+)?)\s*(백만|천)\s?원/g, (_, n: string, u: string) => eok(Number(n.replaceAll(",", "")) * (u === "천" ? 1e3 : 1e6)))
  .replace("회사 정책이 아니며 0%도 직접 지정할 수 있어요.", "회사 정책이 아니에요.")
  .replace(/ (?:사업보고서의 총차입금을 넣으면 계산돼요|최근 배당을 직접 넣으면 계산돼요)\./, "")
  .replace("성장률을 역산하려면 비교할 한 주 가격을 입력해 주세요.", "비교할 한 주 가격이 있어야 하는데, 나루는 현재 주가를 쓰지 않아요.")
  .replace(" 사업별 지분가치를 알면 직접 넣을 수 있어요.", "");
const stepName = (s: string) => (/^(이후 기간의 현재가치 비중|마지막 예상 BPS|이후 기간의 경상 배당 기준)$/.test(s) ? "참고: " : "") + s.replace("입력한 배수", "적용한 배수").replace("BPS", "주당순자산").replace("경상 ", "");

export type ResearchInput = {
  input: Input; output: Output; answers: Record<string, number>; sensitivity: Sensitivity; date: string; fonts: Fonts;
};

export function researchPdf({ input, output, answers, sensitivity, date, fonts }: ResearchInput) {
  const p = createPdf(fonts);
  const { report: r, base, effects, methods } = output;
  const story = reportStory(input, output);
  const products = productStory(input, output);
  const qs = input.questions.filter((q) => q.active);
  const revenue = input.code === "323410" ? "영업수익" : "매출";
  const value = output.blocked ? null : r.valuation.value;
  const start = output.blocked ? null : base.valuation.value;
  const gap = value == null || start == null ? null : value - start;
  const recommended = input.recommended === r.method;
  const comparison = value == null ? undefined : r.comparison;
  const peer = comparison && peerSummary(input, comparison);
  const multiple = comparison?.value;
  const hidden = (id: string) => output.choice === "default" && input.peerProfile?.methods[id === "peg" ? "per" : id] && !(id === r.method && r.noDifference);
  const indexOf = (id: string) => r.answers[id] ? r.answers[id].index : answers[id];
  const changed = effects.filter((e) => r.answers[e.id]?.pct)
    .sort((a, b) => Math.abs(b.value ?? 0) - Math.abs(a.value ?? 0));
  const answered = (id: string) => (indexOf(id) ?? 7) < 5;
  const applied = (id: string) => (answered(id) ? rateText(r.answers[id].pct) : indexOf(id) === 5 ? "모름" : indexOf(id) === 6 ? "건너뛰기" : "미응답");
  const titleOf = (q: (typeof qs)[number]) => `${q.product}, ${q.driver}`;
  let y = 0, tableNo = 0, chartNo = 0;

  // ── 공통 조각 ──
  function page() {
    p.addPage();
    p.text(L, 40, `${input.name} (${input.code})`, 9.5, BLUE, { bold: true });
    p.text(R, 40, "나루 간단분석 상세 리포트", 9, MUTED, { right: true });
    p.rule(L, 48, R, BLUE, 1);
    y = 78;
  }
  const need = (h: number) => { if (y + h > BOTTOM) page(); };
  function heading(s: string) {
    if (y > 90) y += 10;
    need(120);
    p.text(L, y, s, 15, INK, { bold: true });
    y += 20;
  }
  function para(s: string, o: { size?: number; color?: Color; x?: number; w?: number; after?: number; bullet?: boolean; url?: string; bold?: boolean } = {}) {
    const size = o.size ?? 9.5, x = (o.x ?? L) + (o.bullet ? 10 : 0), max = (o.w ?? W) - (o.bullet ? 10 : 0);
    const lines = p.wrap(naru(s), size, max);
    if (lines.length <= 6) need(lines.length * size * 1.6);
    lines.forEach((line, i) => {
      need(size * 1.6);
      if (o.bullet && !i) p.rect(x - 9, y - size * 0.45, 3, 3, BLUE);
      p.text(x, y, line, size, o.url ? BLUE : (o.color ?? SOFT), { bold: o.bold });
      if (o.url) p.link(x, y, x + p.width(line, size), size, o.url);
      y += size * 1.6;
    });
    y += o.after ?? 4;
  }
  type Cell = string | { t: string; c?: Color; b?: boolean };
  function table(title: string, unit: string, cols: { h: string; w: number; left?: boolean }[], rows: Cell[][], o: { x?: number; source?: string; mark?: number } = {}) {
    const x0 = o.x ?? L, total = cols.reduce((n, c) => n + c.w, 0), size = 8.6, pad = 4;
    const label = `표 ${++tableNo}. ${title}`;
    const head = (cont: boolean) => {
      p.text(x0, y, label + (cont ? " (이어서)" : ""), 9.4, INK, { bold: true });
      if (unit) p.text(x0 + total, y, unit, 8, MUTED, { right: true });
      y += 7;
      const heads = cols.map((c) => p.wrap(c.h, 8.2, c.w - pad * 2)), h = Math.max(...heads.map((l) => l.length)) * 11 + 7;
      p.rect(x0, y, total, h, PALE);
      p.rule(x0, y, x0 + total, BLUE, 0.8);
      let x = x0;
      cols.forEach((c, i) => {
        heads[i].forEach((s, k) => p.text(c.left ? x + pad : x + c.w - pad, y + 12 + k * 11, s, 8.2, SOFT, { right: !c.left, bold: true }));
        x += c.w;
      });
      y += h;
    };
    const lay = rows.map((row) => row.map((c, i) => p.wrap(naru(typeof c === "string" ? c : c.t), size, cols[i].w - pad * 2)));
    const heights = lay.map((row) => Math.max(...row.map((l) => l.length)) * 12 + 7);
    const bodyH = heights.reduce((sum, h) => sum + h, 0);
    // 짧은 표는 각주까지 한쪽에 싣고, 긴 표는 두 줄 이상 들어갈 때 시작한다.
    const sourceH = o.source ? p.wrap(o.source, 7.8, total).length * 11 : 0;
    need(bodyH + sourceH < 200 ? 50 + bodyH + sourceH : 40 + (heights[0] ?? 0) + (heights[1] ?? 0));
    head(false);
    rows.forEach((row, n) => {
      if (y + heights[n] > BOTTOM) { page(); head(true); }
      if (o.mark === n || (o.mark === Infinity && n === rows.length - 1)) p.rect(x0, y, total, heights[n], PALE);
      let x = x0;
      row.forEach((c, i) => {
        const cell = typeof c === "string" ? { t: c } : c;
        lay[n][i].forEach((s, k) => p.text(cols[i].left ? x + pad : x + cols[i].w - pad, y + 13 + k * 12, s, size, cell.c ?? (i ? INK : SOFT), { right: !cols[i].left, bold: cell.b }));
        x += cols[i].w;
      });
      y += heights[n];
      p.rule(x0, y, x0 + total, LINE);
    });
    y += 11;
    if (o.source) { p.wrap(o.source, 7.8, total).forEach((s) => { need(11); p.text(x0, y, s, 7.8, MUTED); y += 11; }); }
    y += 14;
  }
  /** 기준선에서 오른쪽은 늘어남, 왼쪽은 줄어듦 */
  function bars(title: string, rows: { name: string; v: number | null }[], x0: number, total: number) {
    const max = Math.max(...rows.map((d) => Math.abs(d.v ?? 0))) || 1;
    const nameW = total * 0.42, valueW = Math.max(62,...rows.map(d=>p.width(gapWon(d.v),8.4)+8)), chart = total - nameW - valueW, mid = x0 + nameW + chart / 2;
    const names = rows.map((d) => p.wrap(d.name, 8.4, nameW - 8));
    need(24 + names.reduce((n, l) => n + Math.max(18, l.length * 11 + 6), 0));
    p.text(x0, y, `그림 ${++chartNo}. ${title}`, 9.4, INK, { bold: true });
    y += 9;
    const top = y;
    rows.forEach((d, i) => {
      const h = Math.max(18, names[i].length * 11 + 6), v = d.v ?? 0, w = (Math.abs(v) / max) * (chart / 2 - 2);
      names[i].forEach((s, k) => p.text(x0, y + 12 + k * 11, s, 8.4, SOFT));
      if (v) p.rect(v > 0 ? mid : mid - Math.max(w, 1), y + h / 2 - 4, Math.max(w, 1), 8, tone(v));
      p.text(x0 + total, y + h / 2 + 3, gapWon(d.v), 8.4, tone(d.v), { right: true, bold: true });
      y += h;
    });
    p.rect(mid - 0.3, top, 0.6, y - top, MUTED);
    y += 18;
  }

  // ── 1쪽: 요약 ──
  p.addPage();
  const sideW = 142, mx = L + sideW + 20, mw = R - mx;
  const nameLines = p.wrap(input.name, 20, sideW - 24);
  const panelH = 230 + nameLines.length * 25 + (comparison ? 37 : 0);
  p.rect(L, 30, sideW, panelH, BLUE);
  let sy = 62;
  for (const s of nameLines) { p.text(L + 12, sy, s, 20, WHITE, { bold: true }); sy += 25; }
  p.text(L + 12, sy - 4, input.code, 11, WHITE); sy += 26;
  const stat = (k: string, v: string, size = 11) => {
    const fitted = Math.min(size, (sideW - 24) / p.width(v, 1));
    p.text(L + 12, sy, k, 8.2, WHITE);
    p.text(L + 12, sy + 6 + fitted, v, fitted, WHITE, { bold: true });
    sy += size + 26;
  };
  stat("예상 한 주 가치", won(value), Math.min(17, (sideW - 24) / p.width(won(value), 1)));
  stat("기준 가정", won(start));
  if (comparison) stat("실적 답변만 반영", won(comparison.previous));
  stat("기준 대비 전체 차이", gapWon(gap));
  stat(recommended ? "추천 평가법" : "직접 고른 평가법", methodName(r.method), 9.4);
  sy = 30 + panelH + 20;
  const facts: [string, string][] = [
    ["기준 실적", input.period], ["전망", input.target_period],
    ["재무 범위", r.scope === "CFS" ? "연결" : r.scope === "OFS" ? "별도" : "공시 기준"],
    ["예상 한 주당 이익", won(r.eps)], ["예상 한 주당 순자산", won(r.bps)],
    ...(multiple ? [["적용한 배수", nf(multiple, 4) + "배"] as [string, string]] : []),
    ["반영한 실적 답", `${qs.filter((q) => answered(q.id)).length} / ${qs.length}개`], ["작성일", date],
  ];
  p.rule(L, sy - 10, L + sideW, BLUE, 1);
  for (const [k, v] of facts) {
    p.text(L, sy + 3, k, 8, MUTED);
    const vs = p.wrap(v, 8.4, sideW - p.width(k, 8) - 8);
    vs.forEach((s, i) => p.text(L + sideW, sy + 3 + i * 11, s, 8.4, INK, { right: true, bold: true }));
    sy += vs.length * 11 + 8;
    p.rule(L, sy - 7, L + sideW, LINE);
  }
  sy += 14;
  p.text(L, sy, "읽기 전에", 9, BLUE, { bold: true }); sy += 15;
  for (const s of p.wrap("이 문서는 내 답과 가정으로 계산한 연습용 리포트예요. 매수나 매도 의견은 담지 않았고, 실제 주가가 이렇게 움직인다는 뜻도 아니에요. 현재 주가는 조회하지 않았어요.", 8.2, sideW)) { p.text(L, sy, s, 8.2, SOFT); sy += 12.5; }

  p.rect(mx, 30, mw, 18, INK);
  p.text(mx + 8, 43, "나루 간단분석 상세 리포트", 9, WHITE);
  y = 80;
  const title = value == null ? "실적까지 계산했어요" : "내 답으로 계산한 예상 한 주 가치";
  for (const s of p.wrap(title, 19, mw)) { p.text(mx, y, s, 19, INK, { bold: true }); y += 26; }
  y += 2;
  const cover = { x: mx, w: mw, size: 10 };
  function coverHeading(title: string) {
    y += 10;
    p.rule(mx, y - 6, R, LINE); y += 12;
    p.text(mx, y, title, 11, BLUE, { bold: true }); y += 18;
  }
  if (output.blocked) para(output.blocked, cover);
  para(story.headline, { ...cover, color: BLUE, bold: true, size: 11 });
  if (story.answerText) para(story.answerText, { ...cover, color: INK, bold: true });
  if (story.scope) para(story.scope + " · 이 답만 기준 수준일 때와 비교했어요.", cover);
  if (story.impact) para(story.impact, { ...cover, color: INK });
  if (story.caution) para(story.caution, cover);
  if (story.unresolved) para(story.unresolved, cover);
  coverHeading("회사 전체의 실적 전망과 계산 과정");
  para(story.performance, { ...cover, color: INK, bold: true });
  para(products.earnings, cover);
  if (value != null) {
    para(story.formula || `${methodName(r.method)} 방법으로 계산했어요. 자세한 식은 ‘가치 계산’에 있어요.`, cover);
    if (peer && comparison) {
      const assumption = comparison.change
        ? `실적은 그대로 두고 배수만 바꿨어요. ${nf(comparison.base,4)}배 → ${nf(comparison.value,4)}배 · 예상 한 주 가치 ${gapWon(comparison.change)}`
        : `기본 배수 ${nf(comparison.base,4)}배를 그대로 썼어요.`;
      para(`비교기업 · ${peer.picked} · ${assumption}`, cover);
    }
    const tiny = smallGap(start, value);
    if (tiny) para(tiny, cover);
  }
  if (value != null && changed.length) {
    y += 10;
    bars("실적 답 하나씩 비교한 차이" + (changed.length > 3 ? " (영향이 큰 3개)" : ""), changed.slice(0,3).map((e) =>
      ({ name: `${titleOf(qs.find((q) => q.id === e.id)!)} (${applied(e.id)})`, v: e.value })), mx, mw);
    para("각 답만 기준 수준으로 돌려 비교했어요. 함께 바뀐 부분이 겹치므로 차이를 더하지 않아요.", { ...cover, size: 8.6, after: 10 });
  }
  const money = (k: string, a: number, b: number, f = eok): Cell[] => [k, { t: f(a), c: SOFT }, { t: f(b), b: true }, { t: growth(a, b), c: tone(b - a) }];
  const forecast = [money(revenue, base.salesWon, r.salesWon), money("영업비용",base.salesWon-base.opWon,r.salesWon-r.opWon), money("영업이익", base.opWon, r.opWon), money("순이익", base.netWon, r.netWon), money("한 주당 이익", base.eps, r.eps, won), money("한 주당 순자산", base.bps, r.bps, won)];
  const src = `‘모두 비슷할 때’는 ${input.period} 실적 수준이 이어진다고 본 값이에요. 실적 출처: 금융감독원 OpenDART, ${input.engineEnd.replaceAll("-", ".")} 기준.`;
  table(`${input.target_period} 전망`, "", [{ h: "항목", w: mw * 0.26, left: true }, { h: "모두 비슷할 때", w: mw * 0.27 }, { h: "내 답대로", w: mw * 0.27 }, { h: "변화율", w: mw * 0.2 }], forecast, { x: mx, source: src });

  // ── 내 답 ──
  page();
  heading("어떤 사업에 내 답을 적용했나요?");
  para(input.intro);
  if (input.study) para(input.study.name + " · " + input.study.note);
  if (input.reviewNotice) para(((input.automatic === "Q5.12" || input.automatic === "Q5.17") ? "답을 적용하는 범위 · " : "검토 중인 계산 예시예요. ")+input.reviewNotice, { color: BLUE });
  para("변화를 예상한 답에만 나루가 정한 폭을 적용해요. 시장 통계를 쓴 경우 이 회사의 실제 변화와 다를 수 있어요. "+products.guide);
  for (const g of products.groups) {
    need(134);
    y += 9;
    p.rule(L, y-7, R, LINE); y += 12;
    para(g.title, { color: BLUE, bold: true, size: 12 });
    para(g.scopes.join(" · "));
    for(const row of g.rows) {
      const height = p.wrap(row.driver+" · "+row.answer,9.5,W-10).length + p.wrap(naru(row.why),9.5,W-10).length;
      need(10 + height * 15.2);
      para(row.driver+" · "+row.answer, { color: INK, bullet: true, bold: true });
      para(row.why, { x:L+10 });
    }
    need(66);
    para(g.bridge, { color: BLUE, size: 10.2 });
    if(g.interaction) para(g.interaction);
    if(g.cost) para(g.cost, { color: INK, bold: true });
    if(g.limit) para(g.limit);
  }
  heading("얼마가 이익으로 남을까요?");
  para(products.earnings,{color:BLUE});
  para(products.rule);
  if (input.cost.limit) para(input.cost.limit);
  heading("다른 답은 두고 하나만 바꿔 보면");
  if (story.answerText) para(story.answerText, { color: BLUE, bold: true });
  para(story.detail);
  if (story.combined) para(story.combined);
  para("다음 공시에서 "+story.next, { color: BLUE });
  para("아래 표는 지금 결과에서 그 답만 유지로 되돌린 결과를 뺀 값이에요. 가격과 수량이 함께 바뀐 부분은 양쪽에 들어가므로 줄별 차이를 더하지 않아요."+(comparison?.change?" 비교기업 비중은 마지막 선택대로 고정해요.":""), { after: 12 });
  table("질문별 답과 영향", "", [{ h: "질문", w: 197, left: true }, { h: "적용한 폭", w: 62 }, { h: revenue, w: 88 }, { h: "영업이익", w: 88 }, { h: "예상 한 주 가치", w: W - 435 }],
    qs.map((q, i) => {
      const e = effects.find(effect=>effect.id===q.id)!;
      const scope = scopeAmount(q,r,revenue);
      const diff = value == null ? null : e.value;
      const tiny = diff != null && diff !== 0 && Math.abs(diff) < 1;
      const pick = indexOf(q.id);
      const answer = pick == null ? "미응답" : q.choices[pick] + (pick < 5 ? "\n" + applied(q.id) : "");
      return [`${i+1}. ${q.question}${scope ? "\n"+scope : ""}`, { t: answer, b: true }, { t: gapEok(e.sales), c: tone(e.sales) }, { t: gapEok(e.op), c: tone(e.op) }, { t: gapWon(diff)+(tiny?"\n1원 미만":""), c: tone(diff), b: true }];
    }));
  if (value != null && sensitivity.length) table("답을 바꾸면 예상 한 주 가치는 얼마가 되나요?", "단위: 원", [{ h: "바꿔 볼 질문", w: 188, left: true }, ...(qs.some(q=>q.relativeLabels)?["큰 감소","감소","유지","증가","큰 증가"]:["많이 감소","조금 감소","유지","조금 증가","많이 증가"]).map((n) => ({ h: n, w: (W - 188) / 5 }))],
    sensitivity.map((s) => {
      const q = qs.find((x) => x.id === s.id)!;
      return [titleOf(q), ...s.values.map((v, i): Cell => {
        const picked = indexOf(s.id) === i;
        const held = s.values[2];
        const tiny = held != null && v != null && smallGap(held,v) ? "\n" + gapWon(v-held) : "";
        return { t: rateText(percentages(q)[i])+"\n"+(v == null ? "보류" : nf(v))+tiny, b: picked, c: picked ? BLUE : INK };
      })];
    }),
    { source: "한 줄에서 답 하나만 바꿨어요. 내가 고른 답은 파란색 굵은 글씨예요. 모름·건너뛰기에는 표시가 없어요. 유지와의 차이가 1원 미만이면 금액 아래에 차이를 따로 적었어요." });

  // ── 가치 계산 ──
  heading(revenue+" 대비 이익과 비용");
  const projected=income(r.salesWon,r.opWon,r.netWon,revenue);
  table(revenue+"을 100%로 본 손익", "단위: %", [{h:"항목",w:140,left:true},{h:input.period,w:190},{h:input.target_period+" 전망",w:W-330}],
    income(base.salesWon,base.opWon,base.netWon,revenue).map(([name,ratio],i)=>[name,ratio,projected[i][1]]),
    {source:"각 기간의 "+revenue+"을 100%로 뒀어요. 영업비용은 "+revenue+"에서 영업이익을 뺀 금액이에요. 순이익은 이자·세금 등을 반영한 최종 결과예요."});
  heading("가치 계산");
  if(peer) para("같은 실적이라도 비교기업을 고르면 한 주당 금액에 곱하는 배수가 달라질 수 있어요.");

  const reason = output.blocked || plainReason(input,r.valuation.reason);
  para(reason, { after: 8 });
  if (recommended && !reason.includes(plainReason(input))) para(`추천한 이유 · ${plainReason(input)}`, { after: 10 });
  if (story.steps.length) {
    table("예상 한 주 가치가 달라진 과정", "", [
      { h: "어디까지 반영했나요?", w: W * 0.43, left: true }, { h: "예상 한 주 가치", w: W * 0.29 }, { h: "직전 단계와 차이", w: W * 0.28 },
    ], story.steps.map(step => [step.label, step.amount, step.difference || "기준"]),
    { mark: Infinity, source: story.rounding });
  }
  if (comparison && peer) {
    if (story.explanation) para(story.explanation);
    para(peer.description + (comparison.larger ? "" : " " + peer.explanation));
    if (!comparison.change) para(peer.impact, { color: BLUE, after: 12 });
    table("공통 월말의 회사별 배수와 비중", "", [
      { h: "회사", w: W * 0.4, left: true }, { h: "배수의 중앙값", w: W * 0.25 },
      { h: "기본 비중", w: W * 0.17 }, { h: "적용 비중", w: W * 0.18 },
    ], peer.rows.map((x, i) => [x.name, x.multiple, i ? nf(60 / comparison.peers.length) + "%" : "40%", x.share]), { source: peer.source });
    para(input.peerProfile!.why);
    para(`모든 회사의 자료가 있는 월말만 골라 회사별로 배수의 가운데 값을 구했어요. 이 값에 각 비중을 곱해 더했어요. 자체 40%와 비교기업 합계 60%는 나루의 연습용 가정이에요. 과거의 배수가 ${input.target_period}에도 맞는다는 보장은 없어요.`);
    if (r.method === "per-normal" && comparison.years) para(`정상화 PER은 모두 같은 ${comparison.years}년간 이익의 중앙값을 기준으로 비교했어요.`);
    if (comparison.warning && !reason.includes(comparison.warning)) para(comparison.warning);
    y += 10;
  } else if (r.noDifference) para("어느 회사를 골라도 원 단위 결과가 같아 비교기업 질문을 생략했어요.");
  if (value != null) table(`${methodName(r.method)} 계산 순서`, "", [{ h: "단계", w: W * 0.6, left: true }, { h: "대입한 숫자", w: W * 0.4 }],
    [...r.valuation.steps.flatMap(([k, v, u]): [string, number | string, string][] => {
      // 엔진의 단계에는 빚 등을 빼는 줄이 없어, 더해서 맞지 않아 보인다. 실제 대입값을 끼워 넣는다.
      const i = r.valuation.inputs ?? {}, own: [string, number | string, string] = [k, v, u];
      if (k === "주당 기준" && multiple) return [[r.method === "pbr" ? "예상 한 주당 순자산" : r.method === "per" ? "예상 한 주당 이익" : "한 주당 평소 이익", v, u]];
      if (k !== "보통주 몫") return [own];
      const minus: [string, number | undefined][] = [["빼기: 빌린 돈", i.debt], ["빼기: 우선주 몫", i.preferred], ["빼기: 자회사 다른 주주 몫", i.nci], ["빼기: 부채", i.parentDebt], ["빼기: 다른 주주 몫", i.parentClaims]];
      return [...(i.cash ? [["더하기: 가진 현금", i.cash, "억 원"] as [string, number, string]] : []),
        ...minus.filter(([, n]) => n).map(([name, n]) => [name, n!, "억 원"] as [string, number, string]), own];
    }).concat(r.valuation.inputs?.shares && r.valuation.steps.at(-1)?.[2] === "억 원" ? [["나누기: 보통주 수", r.valuation.inputs.shares, "주"]] : []).map(([k, v, u]): Cell[] => [stepName(k), typeof v === "number" ? fmt.nf(v, 4).replace("-", "−") + u : v + u]), [{ t: "예상 한 주 가치", b: true }, { t: won(value), b: true, c: BLUE }]], { mark: Infinity });
  const usable = methods.filter((m) => m.usable);
  if (usable.length) table("평가법마다 달라지는 예상 한 주 가치", "같은 답, 같은 실적 전망", [{ h: "평가법", w: W * 0.42, left: true }, { h: "구분", w: W * 0.2 }, { h: "예상 한 주 가치", w: W * 0.38 }],
    usable.map((m) => [{ t: methodName(m.id), b: m.id === r.method }, m.id === r.method ? (m.state === "추천" ? "추천, 이번 계산" : "이번 계산") : m.state, { t: hidden(m.id) ? "비교기업 고르기" : won(m.value), b: m.id === r.method }]),
    { mark: usable.findIndex((m) => m.id === r.method), source: "방법마다 보는 기준이 달라 값도 달라요. 가장 높거나 낮은 값이 더 정확하다는 뜻은 아니에요." });

  // ── 가정 ──
  heading("적용한 가정");
  if (r.businesses?.length) table("답을 적용한 사업 금액", "", [{ h: "사업", w: W * 0.4, left: true }, { h: "기준 금액", w: W * 0.3 }, { h: "내 답으로 달라진 금액", w: W * 0.3 }],
    r.businesses.map((b) => [businessName(b.name,qs.find(q=>q.group===b.name)?.product ?? b.name), eok(b.amount), { t: gapEok(b.delta), c: tone(b.delta) }]), { source: "여기에 없는 사업의 금액은 기준 그대로 뒀어요." });
  // 같은 문장이 비용, 가정, 한계에 겹쳐 들어 있어 한 번만 적는다.
  const seen = new Set<string>();
  const fresh = (s: string) => {
    const rest = s.split(/(?<=\.)\s+(?=\S)/).filter((x) => { const k = x.trim(); if (seen.has(k)) return false; seen.add(k); return true; });
    if (rest.length) para(rest.join(" "), { bullet: true });
  };
  const sub = (s: string) => { need(34); p.text(L, y, s, 10.4, BLUE, { bold: true }); y += 16; };
  sub("이익, 주식 수, 자본");
  for (const a of r.assumptions) fresh(a);
  const { r: rate, g } = r.valuation.inputs ?? {};
  if (rate !== undefined) para(`미래 금액을 지금 가치로 바꾸는 할인율은 연 ${nf(rate, 2)}%, 전망 기간 이후 성장률은 연 ${nf(g ?? 0, 2)}%로 뒀어요. 나루가 정한 값이며 회사가 밝힌 값이 아니에요.`, { bullet: true });
  y += 10;
  // ── 주의사항 ──
  heading("주의해서 볼 점");
  const spread = sensitivity.map((s) => ({ s, w: s.values.every((v) => v != null) ? Math.abs(s.values[4]! - s.values[0]!) : 0 })).sort((a, b) => b.w - a.w)[0];
  const tail = r.valuation.steps?.find(([k]) => k === "이후 기간의 현재가치 비중")?.[1];
  const values = methods.filter((m) => m.usable && !hidden(m.id) && m.value != null).sort((a, b) => a.value! - b.value!);
  const share = base.salesWon>0 ? (r.businesses ?? []).reduce((n,b)=>n+b.amount,0)*100/base.salesWon : null;
  const cautions = [
    spread?.w ? `결과가 가장 민감한 질문은 ‘${titleOf(qs.find((q) => q.id === spread.s.id)!)}’예요. 이 답 하나를 가장 낮은 선택에서 가장 높은 선택까지 바꾸면 한 주의 가치가 ${won(Math.min(spread.s.values[0]!, spread.s.values[4]!))}에서 ${won(Math.max(spread.s.values[0]!, spread.s.values[4]!))} 사이로 움직여요.` : null,
    `다른 조건이 같을 때 ${revenue}에서 영업비용이 차지하는 비율이 1%p 오르면 영업이익은 약 ${eok(r.salesWon * 0.01)} 줄어들어요.`,
    values.length > 1 ? `평가법에 따라 결과가 크게 달라요. 같은 답으로 계산해도 ${methodName(values[0].id)} ${won(values[0].value)}부터 ${methodName(values.at(-1)!.id)} ${won(values.at(-1)!.value)}까지 나와요.` : null,
    share != null && share > 100.01 ? "사업별 계산 기준액의 합이 전사 수익보다 커요. 각 사업 금액을 전사 매출 비중으로 단순 합산하지 않아요." : share != null && share > 0 && share < 90 ? `내 답은 전체 ${revenue}의 약 ${nf(share)}%에 해당하는 사업에만 적용했어요. 나머지 사업이 달라지면 결과도 달라져요.` : null,
    r.assumptions.some((a) => a.includes("35%")) ? "배당 자료가 없어 이익의 35%를 배당한다고 가정했어요. 실제 배당이 다르면 예상 순자산과, 순자산을 쓰는 평가법의 결과가 달라져요." : null,
    typeof tail === "number" ? `이 결과의 ${nf(tail)}%는 전망 기간 이후의 먼 미래에서 나와요. 이후 성장률과 할인율 가정에 특히 민감해요.` : null,
    r.limitations, input.caveat, ...(r.valuation.warnings ?? []).map((w) => w.replace("FCFF를 기업 할인율(WACC)로 할인했어요.", "회사 전체가 벌어들일 현금을 기업 할인율(WACC)로 지금 가치로 바꿨어요.")),
    rate !== undefined ? "할인율이 높아지면 한 주의 가치는 대체로 낮아져요. 먼 미래의 금액이 큰 비중을 차지하는 방법일수록 더 크게 움직여요." : null,
    "확인하지 않은 신제품, 인수합병, 소송, 증자, 자사주 변화는 반영하지 않았어요.",
    qs.some((q) => !answered(q.id)) ? "답하지 않은 질문은 지금 수준으로 뒀어요. 그 항목이 그대로일 것이라는 전망은 아니에요." : null,
  ];
  for (const c of cautions) if (c) fresh(c);
  const blocked = methods.filter((m) => !m.usable);
  if (blocked.length) {
    y += 10;
    table("한 주의 가치를 비교하지 않은 평가법", "", [{ h: "평가법", w: 118, left: true }, { h: "구분", w: 62, left: true }, { h: "이유", w: W - 180, left: true }], [...blocked.reduce((a, m) => a.set(m.state + m.reason, [...(a.get(m.state + m.reason) ?? []), m]), new Map<string, typeof blocked>()).values()].map((g) =>
      [g.map((m) => methodName(m.id)).join(", "), g[0].state === "사용 가능" || g[0].state === "추천" ? "단위가 다름" : g[0].state, g[0].reason]));
  }

  // ── 출처와 고지 ──
  // 한 사업의 자료와 원문 목록만 있는 경우 목록이 쪽 경계에서 갈라지지 않게 한다.
  if (products.groups.length===1 && input.study?.links?.length) need(460);
  heading("자료와 가정을 확인하려면");
  para(`계산 규격 ${input.modelVersion} · 입력 ${input.inputDigest}${input.peerProfile ? " · 비교기업 "+input.peerProfile.digest : ""}`);
  for (const g of products.groups) {
    need(82);
    para(g.title, {color:BLUE,size:11});
    para(g.source.split("https://")[0]);
    if (g.source.includes("https://")) para("기업 발표 자료 열기", {url:g.source.slice(g.source.indexOf("https://"))});
    for(const row of g.rows) para(row.driver+" · "+row.source, {bullet:true});
  }
  if (input.study?.links?.length) {
    sub("눈금에 쓴 원문");
    let x=L;
    for (const {label,url} of input.study.links) {
      for(const line of p.wrap(label,8.6,W)) {
        const width=p.width(line,8.6);
        if(x+width>R) { y+=16; x=L; }
        need(16);
        p.text(x,y,line,8.6,BLUE);
        p.link(x,y,x+width,8.6,url);
        x+=width+15;
      }
    }
    y+=22;
  }
  for (const id of input.shareReceipts ?? []) para("금융감독원 OpenDART 주식 수 근거 (접수번호 "+id+")",{bullet:true,url:"https://dart.fss.or.kr/dsaf001/main.do?rcpNo="+id});
  for (const id of input.engineReceipts) para(`금융감독원 OpenDART ${id === input.receipt ? "사업보고서" : "분기보고서"} (접수번호 ${id})`, { bullet: true, url: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=" + id });
  if (peer) para(peer.source, { bullet: true });
  para("금액은 반올림해서 적었고, 차이는 반올림하기 전 값으로 계산했어요.", { bullet: true, after: 12 });
  const notice = p.wrap("이 문서는 사용자가 고른 답과 나루의 가정으로 자동 계산한 교육용 자료예요. 증권사 조사분석자료가 아니며 금융투자상품의 매수나 매도를 권유하지 않아요. 계산 결과는 미래 실적이나 주가를 보장하지 않아요. 투자 판단과 그 결과에 대한 책임은 투자자 본인에게 있어요.", 8.6, W - 24);
  need(notice.length * 13.5 + 30);
  p.rect(L, y - 6, W, notice.length * 13.5 + 34, PALE);
  p.text(L + 12, y + 11, "알려 드려요", 9.4, INK, { bold: true });
  notice.forEach((s, i) => p.text(L + 12, y + 27 + i * 13.5, s, 8.6, SOFT));

  const total = p.count();
  for (let i = 0; i < total; i++) p.onPage(i, () => {
    p.rule(L, PAGE_H - 40, R, LINE);
    p.text(L, PAGE_H - 26, `나루  ${date}`, 8, BLUE, { bold: true });
    p.text(PAGE_W / 2 + p.width("가정에 따른 계산값, 투자 권유 아님", 8) / 2, PAGE_H - 26, "가정에 따른 계산값, 투자 권유 아님", 8, MUTED, { right: true });
    p.text(R, PAGE_H - 26, `${i + 1} / ${total}`, 8, INK, { right: true });
  });
  return { bytes: p.finish(`${input.name} 나루 상세 리포트`), pages: total, missing: [...p.missing] };
}
