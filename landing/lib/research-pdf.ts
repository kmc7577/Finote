import {lessons} from "./method-lessons.ts";
import {chartRows, revenueCoverage} from "./revenue-coverage.ts";
// 예상 한 주 가치와 계산 근거는 화면 리포트와 같은 결과 객체에서만 읽는다.
import { businessFocus, monthContext } from "./analysis-focus.ts";
import { noDirectionNote, productStory } from "./product-story.ts";
import { peerExplanation } from "./peer-explanation.ts";
import { answerScenario, reportThesis } from "./report-thesis.ts";
import { calculationNote, riskNote } from "./report-copy.ts";
import { blockedReason, methodGuide, shareBasis, terminalShareWarning, valuationDate, valueBridge } from "./value-bridge.ts";
import { income } from "./common-size.ts";
import { changeFormatter, planningNote } from "./operating-bridge.ts";
import { businessName, gapEok, gapWon, outcomeParts, plainReason, reportStory, resultSummary, scopeAmount, smallGap } from "./report-story.ts";
import { fmt } from "./format.ts";
import { createPdf, PAGE_H, PAGE_W, rgb, type Color, type Fonts } from "./pdf-writer.ts";
import { methodName, peerSummary, percentages, rateText, type Input, type Output, type Sensitivity } from "./report-types.ts";

const INK = rgb("#172339"), SOFT = rgb("#3a4760"), MUTED = rgb("#5a6780"), LINE = rgb("#d5dce8");
const BLUE = rgb("#2459e7"), PALE = rgb("#eaf1ff"), WHITE = rgb("#ffffff"), UP = rgb("#c8283a");
const L = 30, R = PAGE_W - 30, W = R - L, TOP = 72, BOTTOM = PAGE_H - 55;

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
  .replace(/(\d{1,3}(?:,\d{3}){1,}(?:\.\d+)?)억 원/g, (_, n:string) => Number(n.replaceAll(",", ""))>=100000 ? eok(Number(n.replaceAll(",", ""))*1e8) : _)
  .replace(/(\d[\d,]*(?:\.\d+)?)\s*(백만|천)\s?원/g, (_, n: string, u: string) => eok(Number(n.replaceAll(",", "")) * (u === "천" ? 1e3 : 1e6)))
  .replace("회사 정책이 아니며 0%도 직접 지정할 수 있어요.", "회사 정책이 아니에요.")
  .replace(/ (?:사업보고서의 총차입금을 넣으면 계산돼요|최근 배당을 직접 넣으면 계산돼요)\./, "")
  .replace("성장률을 역산하려면 비교할 한 주 가격을 입력해 주세요.", "비교할 한 주 가격이 있어야 하는데, 나루는 현재 주가를 쓰지 않아요.")
  .replace(" 사업별 지분가치를 알면 직접 넣을 수 있어요.", "");

export type ResearchInput = {
  input: Input; output: Output; answers: Record<string, number>; sensitivity: Sensitivity; date: string; fonts: Fonts;
};

export function researchPdf({ input, output, answers, sensitivity, date, fonts }: ResearchInput) {
  const p = createPdf(fonts);
  const { report: r, base, effects, methods } = output;
  const story = reportStory(input, output);
  const thesis = reportThesis(input, output, story);
  const products = productStory(input, output);
  const qs = input.questions.filter((q) => q.active);
  const revenue = ["323410","035420"].includes(input.code) ? "영업수익" : "매출";
  const bridge = output.blocked ? null : valueBridge(input, r);
  const value = bridge?.available ? r.valuation.value : null;
  const reason = output.blocked ? blockedReason(r.method, output.blocked) : plainReason(input, r.valuation.reason);
  const {start,performance,middle} = outcomeParts(output);
  const gap = value == null || start == null ? null : value - start;
  const recommended = input.recommended === r.method;
  const comparison = value == null ? undefined : r.comparison;
  const peer = comparison && peerSummary(input, comparison);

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
    p.polygon([[L,34],[L+7,21],[L+8,33]],BLUE);
    p.polygon([[L+10,32],[L+9,23],[L+16,31]],BLUE);
    p.polygon([[L-1,37],[L+20,34],[L+15,41],[L+6,42]],BLUE);
    p.text(L+28, 40, `${input.name} (${input.code})`, 12, BLUE, { bold: true });
    p.text(R, 40, "나루 간단분석 상세 리포트", 11, MUTED, { right: true });
    p.rule(L, 48, R, BLUE, 1);
    y = TOP;
  }
  const need = (h: number) => { if (y + h > BOTTOM) page(); };
  function heading(s: string, following = 0) {
    if (y > 90) y += 6;
    need(Math.max(80, 20 + following));
    p.text(L, y, s, 17, INK, { bold: true });
    y += 20;
  }
  const linesFor = (s: string, size: number, width = W) => p.wrap(naru(s).replace(/\s*\n+\s*/g," "), size, width);
  const height=(s:string,size:number,width=W,after=3)=>s ? linesFor(s,size,width).length*size*1.48+after : 0;
  function para(s: string, o: { size?: number; color?: Color; x?: number; w?: number; after?: number; bullet?: boolean; url?: string; bold?: boolean; keepUnit?: boolean } = {}) {
    const size = o.size ?? 14, x = (o.x ?? L) + (o.bullet ? 10 : 0), max = (o.w ?? W) - (o.bullet ? 10 : 0);
    const lines = o.keepUnit ? p.wrap(s,size,max) : linesFor(s, size, max);
    const leading = size * 1.48;
    need(Math.min(3,lines.length)*leading);
    lines.forEach((line, i) => {
      need(leading * (i===lines.length-2?2:1));
      if (o.bullet && !i) p.rect(x - 9, y - size * 0.45, 3, 3, BLUE);
      p.text(x, y, line, size, o.url ? BLUE : (o.color ?? SOFT), { bold: o.bold });
      if (o.url) p.link(x, y, x + p.width(line, size), size, o.url);
      y += leading;
    });
    y += o.after ?? 3;
  }
  type Cell = string | { t: string; c?: Color; b?: boolean; keepUnit?: boolean; draw?: (x:number, top:number, w:number, h:number)=>void };
  function table(title: string, unit: string, cols: { h: string; w: number; left?: boolean }[], rows: Cell[][], o: { x?: number; intro?: string; source?: string; section?: string; mark?: number; chapter?: [string,string]; size?: number; measure?: boolean; keepTogether?: boolean } = {}) {
    const x0 = o.x ?? L, total = cols.reduce((n, c) => n + c.w, 0), size = o.size ?? 12, pad = 5;
    const caption = size - 1, labelSize = size - 2, leading = size * 1.35;
    const heads = cols.map(c => p.wrap(c.h, caption, c.w - pad * 2));
    const headerH = Math.max(...heads.map(lines => lines.length)) * caption * 1.25 + 8;
    const sourceLines = o.source ? p.wrap(o.source, 11, total) : [];
    const label = `표 ${tableNo+1}. ${title}`;
    const head = (cont: boolean) => {
      p.text(x0, y, label + (cont ? " (이어서)" : ""), size, INK, { bold: true });
      if (unit) p.text(x0 + total, y, unit, labelSize, MUTED, { right: true });
      y += 8;
      p.rect(x0, y, total, headerH, PALE);
      p.rule(x0, y, x0 + total, BLUE, 0.8);
      let x = x0;
      cols.forEach((c, i) => {
        heads[i].forEach((s, k) => p.text(c.left ? x + pad : x + c.w - pad, y + caption + 4 + k * caption * 1.25, s, caption, SOFT, { right: !c.left, bold: true }));
        x += c.w;
      });
      y += headerH;
    };
    const lay = rows.map(row => row.map((c, i) => {
      const text = typeof c !== "string" && c.keepUnit ? c.t : naru(typeof c === "string" ? c : c.t);
      const width = cols[i].w - pad * 2;
      // Keep a signed amount and its unit together in narrow appendix cells.
      const numeric = /^[+−-]?[0-9,.]+(?:[조억] )?(?:원|주|%|배)$/.test(text);
      const font = numeric ? Math.max(10, Math.min(size, (width - .1) / p.width(text,1))) : size;
      return {lines:p.wrap(text,font,width),font};
    }));
    const heights = lay.map(row => Math.max(...row.map(c => c.lines.length)) * leading + 8);
    const bodyH = heights.reduce((sum, h) => sum + h, 0);
    // 작은 표는 묶고, 긴 표는 두 행 이상 들어갈 때 시작한다.
    const introH = o.intro ? height(o.intro,14,total,8) : 0;
    const sourceH = sourceLines.length * 16;
    const headH = 8 + headerH;
    const fullHeight = introH + headH + bodyH + sourceH + 16;
    if (o.measure) return fullHeight + 7;
    tableNo++;
    const startHeight = o.keepTogether || rows.length <= 3 || fullHeight <= (o.intro ? 245 : 175)
      ? fullHeight : introH + headH + (heights[0] ?? 0) + (heights[1] ?? 0);
    // A section title stays with the first rows even when a short table moves as a unit.
    if (o.chapter) section(...o.chapter,86+startHeight);
    if (o.section) heading(o.section, startHeight);
    need(startHeight);
    if (o.intro) para(o.intro, { color: INK, after: 8 });
    head(false);
    rows.forEach((row, n) => {
      // Keep the subtotal, applied multiple and the result together.
      const endRows=o.intro && !o.chapter ? Math.min(4,rows.length-2) : 2;
      const reserve=n>=rows.length-endRows ? heights.slice(n+1).reduce((a,b)=>a+b,0)+sourceH+16 : 0;
      if (y + heights[n] + reserve > BOTTOM && n>0) { page(); head(true); }
      if (o.mark === n || (o.mark === Infinity && n === rows.length - 1)) p.rect(x0, y, total, heights[n], PALE);
      let x = x0;
      row.forEach((c, i) => {
        const cell = typeof c === "string" ? { t: c } : c;
        cell.draw?.(x+pad, y, cols[i].w-pad*2, heights[n]);
        const {lines,font} = lay[n][i];
        const offset = (heights[n] - 8 - lines.length * leading) / 2;
        lines.forEach((s, k) => p.text(cols[i].left ? x + pad : x + cols[i].w - pad, y + size + 4 + offset + k * leading, s, font, cell.c ?? (i ? INK : SOFT), { right: !cols[i].left, bold: cell.b }));
        x += cols[i].w;
      });
      y += heights[n];
      p.rule(x0, y, x0 + total, LINE);
    });
    y += 16;
    for (const line of sourceLines) { need(16); p.text(x0, y, line, 11, SOFT); y += 16; }
    y += 7;
    return fullHeight + 7;
  }
  /** 기준선에서 오른쪽은 늘어남, 왼쪽은 줄어듦 */
  function bars(title: string, rows: { name: string; v: number | null }[], x0: number, total: number) {
    const max = Math.max(...rows.map((d) => Math.abs(d.v ?? 0))) || 1;
    const nameW = total * 0.42, valueW = Math.max(62,...rows.map(d=>p.width(gapWon(d.v),13)+8)), chart = total - nameW - valueW, mid = x0 + nameW + chart / 2;
    const names = rows.map((d) => p.wrap(d.name, 13, nameW - 8));
    need(24 + names.reduce((n, l) => n + Math.max(18, l.length * 18 + 6), 0));
    p.text(x0, y, `그림 ${++chartNo}. ${title}`, 13, INK, { bold: true });
    y += 9;
    const top = y;
    rows.forEach((d, i) => {
      const h = Math.max(18, names[i].length * 18 + 6), v = d.v ?? 0, w = (Math.abs(v) / max) * (chart / 2 - 2);
      names[i].forEach((s, k) => p.text(x0, y + 15 + k * 18, s, 13, SOFT));
      if (v) p.rect(v > 0 ? mid : mid - Math.max(w, 1), y + h / 2 - 4, Math.max(w, 1), 8, tone(v));
      p.text(x0 + total, y + h / 2 + 3, gapWon(d.v), 13, tone(d.v), { right: true, bold: true });
      y += h;
    });
    p.rect(mid - 0.3, top, 0.6, y - top, MUTED);
    y += 18;
  }

  const groups = r.businesses ?? [];
  const count = qs.filter(q=>answered(q.id)).length;
  const adjustmentNote=planningNote(input);
  const plan=count ? adjustmentNote : adjustmentNote?.replace("기준과 내 전망 모두","조정한 기준에서는");
  const basis=plan?"조정한 기준":"기준 실적";
  const baselineLabel=plan?basis:"기준 실적 유지";
  const scenario = count ? "내 답으로 본 전망" : plan ? "조정한 기준으로 본 예시" : "기준 실적을 유지한 예시";
  const teal = rgb("#087e78");
  const money = (k: string, a: number, b: number, f = eok): Cell[] =>
    [k, { t: f(a), c: SOFT }, { t: f(b), b: true }, { t: growth(a, b), c: tone(b - a) }];
  const unit = (v:number) => !Number.isFinite(v) ? "미확인" : Math.abs(v)>=1e13 ? eok(v) : Math.abs(v)<1e8 ? nf(v)+"원" : nf(v/1e8,2)+"억 원";
  const ratio = (x:number) => x>0 && x<.01 ? "0.01% 미만" : nf(x,2)+"%";
  const tail = r.valuation.steps?.find(([k]) => k === "이후 기간의 현재가치 비중")?.[1];
  const tailNote = typeof tail==="number" && Number.isFinite(tail)
    ? terminalShareWarning(tail) || (r.method==="dcf"?"사업 가치": "현금흐름의 현재가치")+" 중 "+nf(tail)+"%가 전망 기간 이후에 달려 있어요. 먼 미래의 성장률이나 할인율이 달라지면 결과도 크게 바뀔 수 있어요." : "";
  const chapters = [{page:0,top:0}];
  const section = (n:string, title:string, keep=n.startsWith("02")?270:n.startsWith("03")?242:195) => {
    if(n.startsWith("01") || y+keep>BOTTOM) page();
    else { y+=9; p.rule(L,y,R,BLUE,1); y+=21; }
    chapters.push({page:p.count()-1,top:y-24});
    p.text(L,y,n,14,BLUE,{bold:true}); y+=28;
    p.text(L,y,title,21,INK,{bold:true});y+=28;
  };
  // Intervals are cumulative amounts for a bridge, independent values for a comparison.
  function intervals(title:string, entries:{name:string;from:number;to:number;text:string;color:Color}[]) {
    if(!entries.length || entries.some(e=>!Number.isFinite(e.from+e.to)))return;
    const low=Math.min(0,...entries.flatMap(e=>[e.from,e.to]));
    const span=Math.max(0,...entries.flatMap(e=>[e.from,e.to]))-low;
    if(!span)return;
    const legend=entries.map(e=>p.wrap(e.name,10.5,154));
    const height=legend.map(l=>Math.max(26,l.length*14+6));
    const sum=height.reduce((a,b)=>a+b,0);
    const left=L+164, width=W-174-Math.max(...entries.map(e=>p.width(e.text,10.5)));
    const at=(v:number)=>left+width*(v-low)/span;
    need(sum+54);
    p.text(L,y,"그림 "+(++chartNo)+". "+title,11.5,INK,{bold:true}); y+=12;
    p.rect(at(0)-.35,y,.7,sum,MUTED);
    entries.forEach((e,i)=>{
      const mid=y+height[i]/2;
      legend[i].forEach((line,k)=>p.text(L,mid+4+(k-(legend[i].length-1)/2)*14,line,10.5,SOFT));
      p.rect(left,mid-5,width,10,PALE);
      if(e.to!==e.from)p.rect(at(Math.min(e.to,e.from)),mid-5,Math.abs(at(e.from)-at(e.to)),10,e.color);
      p.text(R,mid+4,e.text,10.5,e.color,{right:true,bold:true});
      y+=height[i];
    });
    y+=19;
  }

  // Three amounts read left to right. Keep the equation and its explanation on one page.
  function equation(items:[string,string][], operator:string, caption:string){
    const w=(W-56)/3;
    const lines=linesFor(caption,11);
    need(62+lines.length*11*1.48);
    for (const [i,[label,amount]] of items.entries()){
      const x=L+i*(w+28);
      p.rect(x,y-7,w,53,i===2?PALE:rgb("#f3f6fa"));
      p.text(x+10,y+10,label,10.5,SOFT);
      p.text(x+10,y+32,amount,Math.min(14,(w-20)/p.width(amount,1)),i===2?BLUE:INK,{bold:true});
      if(i!==2)p.text(x+w+7,y+25,i===0?operator:"=",16,INK,{bold:true});
    }
    y+=62;
    para(caption,{size:11,color:INK,after:7});
  }

  // The cover stands on its own even with no opinions or an unavailable valuation.
  p.addPage();
  p.rect(0,0,PAGE_W,171,BLUE);
  p.polygon([[L,40],[L+10,21],[L+12,38]],WHITE);
  p.polygon([[L+14,37],[L+13,24],[L+23,36]],WHITE);
  p.polygon([[L-3,44],[L+28,40],[L+23,48],[L+16,51],[L+6,51],[L,48]],WHITE);
  p.text(L+38,45,"나루   /   내 기업분석 리포트",16,WHITE,{bold:true});
  p.text(R,45,date,14,WHITE,{right:true});
  const name = input.name+"   "+input.code;
  p.text(L,83,name,Math.min(27,W/p.width(name,1)),WHITE,{bold:true});
  p.text(L,112,(value==null?"실적 전망": "예상 한 주 가치")+"   ·   "+scenario,16,WHITE);
  const resultSize=Math.min(36,252/p.width(won(value),1));
  p.text(L,154,won(value),resultSize,WHITE,{bold:true});
  const label = (recommended?"기본":"선택")+"   /   "+methodName(r.method);
  p.text(R,133,label,Math.min(16,(W-263)/p.width(label,1)),WHITE,{right:true});
  if(value!=null) p.text(R,155,valuationDate(input,r.method),13,WHITE,{right:true});

  // The cover has three columns even when a multiple applies. Show that
  // multiplication under the step it belongs to, not in two extra columns.
  const metric = r.method==="pbr"?"한 주당 순자산":r.method==="per"?"한 주당 이익":
    r.method==="per-normal"?"평소 한 주당 이익":"";
  const step=(label:string,data:typeof r,multiple:number|undefined,amount:number|null,diff?:number|null):Cell[]=>{
    const basis=data.valuation.steps.find(([name,,u])=>name==="주당 기준" && u==="원")?.[1];
    const formula=metric && multiple!=null && typeof basis==="number" && Number.isFinite(basis)
      ? "\n"+nf(basis,2)+"원 × "+nf(multiple,4)+"배" : "";
    return [label+formula,{t:won(amount),b:true},diff===undefined?"":{t:gapWon(diff),b:true,c:tone(diff)}];
  };
  const steps=[step(baselineLabel,base,comparison?.base,start),
    step(!count?"실적 전망 보류":comparison?"실적 답변만 반영":"내 실적 전망",r,comparison?.base,middle,performance)];
  if(comparison && peer)steps.push(step("비교기업 · "+peer.picked,r,comparison.value,value,comparison.change));
  const stepTable=(size:number,measure:boolean)=>table("예상 한 주 가치 계산 순서",gap==null?"":"기준과의 차이 "+gapWon(gap),[
    {h:comparison && metric ? metric+" × 적용 배수" : "계산 단계",w:W-262,left:true},
    {h:"예상 한 주 가치",w:128},{h:"앞 단계와 차이",w:134}],
    steps,{mark:Infinity,keepTogether:true,size,measure});

  const period=input.period+" → "+input.target_period+" · "+(r.scope==="CFS"?"연결":r.scope==="OFS"?"별도":"공시 기준")+" · 실적 답변 "+count+" / "+qs.length+"개";
  const notes:string[]=[];
  if(value!=null){
    if(start==null)notes.push(basis+"만으로는 한 주 가치를 계산할 수 없어요. "+blockedReason(r.method,base.valuation.reason));
    if(comparison && peer){
      const selected=comparison.peers.find(item=>item.id===comparison.choice);
      const share=selected?ratio(60/comparison.peers.length)+"에서 "+ratio(100*selected.weight)+"로":"";
      notes.push(selected?"실적은 그대로 두고 "+peer.picked+" 비중을 "+share+" 높였어요.":
        "비교기업을 같은 비중으로 반영해 기본 배수를 그대로 썼어요.");
    }
    const debt=r.valuation.debtRange;
    if(debt)notes.push("이자 내는 빚의 총액을 확인하기 어려워 상한을 적용했어요. 빚의 범위에 따라 한 주 가치는 "+won(value)+"에서 "+won(debt.valueAtMin)+"까지 달라져요.");
    const tiny=smallGap(start,value);
    if(tiny)notes.push(tiny);
    else if(start!=null && performance!=null && gap!=null && middle!=null &&
      (Math.round(start)+Math.round(performance)!==Math.round(middle) ||
       Math.round(middle)+Math.round(comparison?.change??0)!==Math.round(value) ||
       Math.round(performance)+Math.round(comparison?.change??0)!==Math.round(gap)))
      notes.push("차이를 계산한 뒤 반올림해서 표시한 금액과 1원 차이가 날 수 있어요.");
  }
  // Fit the complete summary including long peer names and unresolved answers.
  // Measure with the same wrapping and row heights used for drawing.
  const methodIntro=r.method==="pbr" ? "배당 후 남은 이익이 순자산에 쌓여요. 배수는 순자산 1원에 얼마의 가치를 매길지 나타내요." :
    r.method==="per" ? "예상 이익을 한 주 몫으로 나눠요. 배수는 이익 1원에 얼마의 가치를 매길지 나타내요." :
    methodGuide(r.method);
  const summary=thesis.forecast || (count?resultSummary(input,output):"아직 실적 전망을 정하지 않았어요");
  const noticeText=calculationNote+" "+riskNote;
  const noticeTop=BOTTOM-height(noticeText,12);
  function cover(size:number,measure:boolean){
    let top=197;
    const block=(text:string|undefined,font:number,color=SOFT,bold=false,after=4)=>{
      if(!text)return;
      if(measure)top+=height(text,font,W,after);
      else para(text,{size:font,color,bold,after});
    };
    const space=(amount:number)=>{if(measure)top+=amount;else y+=amount;};
    if(!measure)y=top;
    block(period,size-2,SOFT,false,9);
    if(thesis.claim)block("내 핵심 가정",size,BLUE,true,2);
    block(summary,size+2,INK,true);
    if(thesis.claim)block(thesis.result,size,INK);
    block(thesis.evidenceGap,size-2);
    block(story.unresolved,size-2);
    block(plan,size-2);
    block(story.performance,size,BLUE,true,8);
    if(value!=null){
      block(methodIntro,size,INK,false,10);
      top+=stepTable(size,measure);
      if(tailNote)block(tailNote,size,BLUE,true);
      for(const note of notes)block(note,size-2);
    }else block(reason,size,BLUE,true);
    space(7);
    block("다음 공시에서 확인할 것 · "+thesis.title,size,INK,true);
    block(thesis.risk,size-1);
    block(thesis.next,size,BLUE);
    return top;
  }
  let coverSize=18;
  while(coverSize>13 && cover(coverSize,true)>noticeTop-6)coverSize-=.5;
  cover(coverSize,false);
  y=Math.max(y,noticeTop);
  para(noticeText,{size:12,color:SOFT});

  section("01   /   사업과 고객","어디에서 돈을 벌까요?");
  para(input.intro,{size:13,color:INK});
  const focus=businessFocus(input);
  if(focus)para(focus);
  const covered=groups.reduce((n,g)=>n+g.amount,0);
  const fixed=base.salesWon-covered;
  const coverage=revenueCoverage(input,groups,base.salesWon,revenue);
  const slices=chartRows(coverage.parts,coverage.remainder).rows;
  const totalRatio=slices.reduce((v,s)=>v+s.ratio,0);
  if(!coverage.excess && covered>0 && base.salesWon>0 && Math.abs(totalRatio-100)<.01 && slices.every(s=>s.ratio>=0)){
    const ink=[BLUE,teal,rgb("#8155bf"),rgb("#b77515"),rgb("#2b96c8"),rgb("#504b95")];
    const legend=slices.map(s=>p.wrap(s.name,13,250));
    const heights=legend.map(l=>Math.max(28,l.length*18+8));
    const area=Math.max(146,heights.reduce((a,b)=>a+b,0));
    heading(count?"내 답을 적용한 제품과 사업":"질문에 담긴 제품과 사업",area+68);
    para(input.period+" 전사 "+revenue+" "+eok(base.salesWon)+"을 100%로 봤어요. 제품명은 답을 적용한 사업을 대표해요.",{size:13});
    const cx=L+71,cy=y+area/2;
    let pos=-Math.PI/2, top=y+area/2-heights.reduce((a,b)=>a+b,0)/2;
    slices.forEach(({ratio:part},i)=>{
      const fixedPart=!!coverage.remainder && i>=slices.length-(coverage.remainder.breakdown?.length??1);
      const color=fixedPart?rgb("#abb7cb"):ink[i%ink.length];
      const arc=part/totalRatio*Math.PI*2;
      const n=Math.max(2,Math.ceil(part*1.5));
      const points=(radius:number)=>Array.from({length:n+1},(_,k)=>[cx+radius*Math.cos(pos+k*arc/n),cy+radius*Math.sin(pos+k*arc/n)]);
      p.polygon([...points(63),...points(45).reverse()],color);
      pos+=arc;
      p.rect(L+164,top+6,9,9,color);
      legend[i].forEach((s,j)=>p.text(L+181,top+15+j*18,s,13,INK));
      p.text(R,top+15,ratio(part),13,INK,{right:true,bold:true});
      top+=heights[i];
    });
    p.text(cx-p.width("전체",10)/2,cy-6,"전체",10,MUTED);
    p.text(cx-p.width("100%",16)/2,cy+15,"100%",16,INK,{bold:true});
    y+=area+17;
    if(coverage.remainder)para("회색 항목은 이번 질문에 포함되지 않아 기준 금액을 유지했어요.");
    if(coverage.note)para(coverage.note,{size:10});
  }else if(coverage.excess)para("사업별 계산 금액을 합하면 전사 "+revenue+"보다 커요. 비중으로 환산하지 않고 사업별 변화분만 더해요.");
  if(input.study)para(input.study.name+" · "+input.study.note);
  if(input.reviewNotice)para("답을 적용하는 범위 · "+input.reviewNotice,{color:BLUE});
  // Read across one business before going into its assumptions. Keep the
  // company change independent from the sum of rounded business figures.
  const {outlook} = thesis;
  if (count && outlook.rows.length) {
    const rows:Cell[][] = outlook.rows.map(row=>[
      row.name+"\n"+row.answers, {t:row.sales,keepUnit:true}, {t:row.profit,keepUnit:true},
    ]);
    if(rows.length>1) rows.push([{t:"회사 전체",b:true},
      {t:outlook.total.sales,keepUnit:true,b:true}, {t:outlook.total.profit,keepUnit:true,b:true}]);
    const columns = [{h:"사업과 내가 고른 답",w:W-220,left:true},{h:revenue+" 증감",w:110},{h:"영업이익 증감",w:110}];
    const caption = "내가 예상한 사업별 변화";
    const options = {size:13,mark:rows.length>1?Infinity:undefined,
      source:"같은 사업의 답을 함께 반영해 기준과 비교했어요."+(rows.length>1?" 표시 금액은 반올림해서 합계와 차이가 날 수 있어요.":"")};
    y+=10;
    table(caption,"",columns,rows,options);
  }
  // Read all answers for the same product before the combined calculation.
  // The appendix keeps the derivation of each rate next to its source.
  for (const [index,g] of products.groups.entries()) {
    const scope=g.scopes.filter(s=>s && s!==focus && s!==input.reviewNotice).join(" · ");
    const business=groups[index];
    const questions=qs.filter(q=>q.group===business.name);
    const responses=g.rows.map(row=>{
      const q=questions.find(q=>q.id===row.id)!;
      const note=noDirectionNote(q,indexOf(q.id));
      return row.driver+" · "+row.answer+(note?" · 이 방향의 관측 사례 없음":"");
    });
    // Keep the multiplication together. For the split scope the worker
    // applies each quantity and price to its own base before adding sales.
    const splitAt=g.bridge.indexOf(". "+revenue+" ");
    const formula=business.segments ? g.bridge.split(/(?<=\.) /) :
      splitAt>0 && linesFor(g.bridge,14).length>1 ? [g.bridge.slice(0,splitAt+1),g.bridge.slice(splitAt+2)] : [g.bridge];
    const priced=questions.some(q=>q.axis==="price");
    const paired=priced && !!business.quantityDelta && !!business.unitDelta;
    const interaction=paired?"수량이 달라진 부분에도 새 가격을 적용해요. 두 답을 따로 계산한 뒤 더하면 이 차이가 빠져요.":g.interaction;
    const showCost=groups.length>1 && g.cost && !products.earnings.startsWith(g.cost);
    const amounts=[business.quantityDelta,business.unitDelta,business.interaction,business.delta];
    const {format:display,rounded}=changeFormatter([...(paired?amounts:[business.delta]),...(showCost?[business.costDelta,business.opDelta]:[])]);
    const rounding=(paired && amounts.slice(0,3).reduce((sum,n)=>sum+rounded(n),0)!==rounded(business.delta)) ||
      (showCost && rounded(business.delta)-rounded(business.costDelta)!==rounded(business.opDelta));
    const costLine=showCost ? revenue+" "+display(business.delta)+" → 영업비용 "+display(business.costDelta)+" → 영업이익 "+display(business.opDelta) : "";
    const keep=height(g.title,16)+height(scope,12)+formula.reduce((sum,s)=>sum+height(s,14),0)+height(interaction,12)
      +responses.reduce((sum,s)=>sum+height(s,14,W-10),0)+(paired?60:0)+(costLine?p.wrap(costLine,14,W).length*14*1.48+3:0)+height(g.limit,12)+(rounding?20:0);
    if(!index)heading(count?"제품별로 내 답을 어떻게 반영했나요?":"제품별로 어떤 기준 금액을 썼나요?",keep+32);
    else {
      need(keep+23);
      y+=3; p.rule(L,y,R,LINE); y+=18;
    }
    para(g.title,{color:BLUE,bold:true,size:16});
    if(scope)para(scope,{size:12});
    for(const answer of responses)para(answer,{color:INK,bullet:true});
    for(const line of formula)para(line,{color:INK,bold:true});
    if(interaction)para(interaction,{size:12});
    if(paired){
      const labels=["수량만 바꾸면","가격만 바꾸면","함께 바꿔 생긴 차이",revenue+" 변화 합계"];
      const w=W/4;
      p.rect(L,y-4,W,47,rgb("#f3f6fa"));
      p.rect(L+3*w,y-4,w,47,PALE);
      amounts.forEach((amount,i)=>{
        const x=L+(i+1)*w-10;
        const text=display(amount);
        p.text(x,y+11,labels[i],12,SOFT,{right:true});
        p.text(x,y+33,text,Math.min(14,(w-18)/p.width(text,1)),i===3?BLUE:INK,{right:true,bold:true});
      });
      y+=60;
    }
    if(costLine)para(costLine,{color:BLUE,bold:true,keepUnit:true});
    if(rounding)para("계산한 뒤 반올림해서 표시 금액의 끝자리가 다를 수 있어요.",{size:11,color:MUTED});
    if(g.limit)para(g.limit,{size:12});
    y+=9;
  }
  const delta=r.salesWon-base.salesWon;
  const {format:showBusiness,rounded}=changeFormatter([delta,...groups.map(g=>g.delta)]);
  const summed=groups.reduce((v,g)=>v+g.delta,0);
  if(groups.length && Math.abs(summed-delta)<1e4){
    let cursor=0;
    const changes=groups.map(g=>{
      const from=cursor;
      cursor+=g.delta;
      return {name:businessName(g.name,qs.find(q=>q.group===g.name)?.product??g.name),from,to:cursor,text:showBusiness(g.delta),color:tone(g.delta)};
    });
    if(changes.length>1 && changes.some(x=>x.to!==x.from)){
      const note=groups.reduce((sum,g)=>sum+rounded(g.delta),0)!==rounded(delta)
        ? " · 반올림 전 금액을 더해 끝자리가 다를 수 있어요." : "";
      intervals("사업별 증감을 차례로 더한 결과"+note,[
        ...changes,{name:"전사 "+revenue+" 증감",from:0,to:delta,text:showBusiness(delta),color:INK}]);
    }
    if(fixed>5000 && coverage.remainder){
      para("답을 적용한 사업 "+unit(covered+summed)+" + 기준대로 둔 부분 "+unit(fixed)+" ≈ 전사 "+revenue+" "+unit(r.salesWon),{color:BLUE,bold:true});
    }
  }
  y+=6;
  para("기준 "+revenue+" "+eok(base.salesWon)+"   →   "+input.target_period+" "+eok(r.salesWon)+"   ("+showBusiness(delta)+")",{bold:true,color:INK,keepUnit:true});
  section("02   /   비용과 이익",revenue+"에서 비용을 빼면 얼마가 남을까요?");
  const expense=Number.isFinite(r.salesWon) && Number.isFinite(r.opWon) ? r.salesWon-r.opWon : NaN;
  const changeOp=r.opWon-base.opWon;
  const changeCost=delta-changeOp, changeNet=r.netWon-base.netWon;
  const {format:showChange,magnitude}=changeFormatter([delta,changeCost,changeOp,changeNet]);
  const loss=r.opWon<0 && base.opWon<=0;
  const whyProfit=!Number.isFinite(r.opWon) || !Number.isFinite(base.opWon) ? basis+"과 영업이익을 비교할 수 없어요." :
    changeOp===0?basis+"과 영업이익이 같아요.":
    basis+"보다 "+(loss?"영업손실":"영업이익")+"이 "+(Math.abs(changeOp)<1e8?unit(Math.abs(changeOp)):magnitude(changeOp))+((changeOp>0)!==loss?" 늘었어요.":" 줄었어요.");
  equation([[revenue,unit(r.salesWon)],["영업비용",unit(expense)],["영업이익",unit(r.opWon)]],"−",
    input.target_period+" 전망 · "+whyProfit);
  const margin=({salesWon,opWon}:typeof r)=>Number.isFinite(salesWon) && salesWon>0 && Number.isFinite(opWon) ? opWon/salesWon : NaN;
  const before=margin(base), after=margin(r);
  const same=Math.abs(after-before)<1e-9 && Math.sign(before)===Math.sign(after) && Math.sign(1-before)===Math.sign(1-after);
  const proceeds=same ? [{label:plan?"조정한 기준과 전망 공통":"두 기간 공통",data:r}] : [{label:basis,data:base},{label:count?"내 전망":"기준 가정",data:r}];
  // 비용이 100원을 넘으면 같은 눈금에서 초과분을 손실로 표시한다.
  const scale=Math.max(1,...proceeds.map(item=>margin(item.data)).filter(Number.isFinite).map(v=>1-v));
  const per100=(v:number)=>v!==0 && Math.abs(v)<.005 ? (v<0?"−0.01원 이내":"0.01원 미만") : nf(v,2)+"원";
  const amber=rgb("#a64917"), shade=rgb("#b1bed1");
  need(25+36*proceeds.length);
  para(scale>1 ? "세로선은 "+revenue+" 100원이에요. 영업비용이 이 선을 넘으면 그만큼 손실이 나요." :
    revenue+" 100원당 영업비용과 영업이익"+(same && !plan?"은 두 기간 모두 같아요.":""),{size:11});
  for(const {label,data:d} of proceeds){
    const frac=margin(d);
    if(!Number.isFinite(frac)){
      para(label+" · "+(Number.isFinite(d.salesWon) && d.salesWon<=0?revenue+"이 0원 이하여서 100원당 금액을 구할 수 없어요.":revenue+"과 영업이익이 모두 필요해요."));
      continue;
    }
    const cost=1-frac, color=frac<0?amber:BLUE;
    const costText="영업비용 "+per100(cost*100), profitText="영업이익 "+per100(frac*100);
    const split=R-p.width(profitText,11)-24;
    p.text(L,y,label,11,INK,{bold:true});
    p.text(split,y,costText,11,INK,{right:true});
    p.text(R,y,profitText,11,color,{right:true,bold:true});
    if(cost>=0){
      const hundred=W/scale;
      p.rect(split-p.width(costText,11)-12,y-8,8,8,shade);
      p.rect(split+12,y-8,8,8,color);
      if(cost>0)p.rect(L,y+9,hundred*cost,12,shade);
      if(frac>0)p.rect(L+hundred*cost,y+9,hundred*frac,12,color);
      if(frac<0)p.rect(L+hundred,y+12,hundred*-frac,6,color);
      if(scale>1)p.rect(L+hundred-.4,y+6,.8,18,INK);
      y+=36;
    }else y+=21;
  }
  if(r.opWon!==base.opWon || r.salesWon!==base.salesWon)para(
    revenue+" "+showChange(delta)+" → 영업비용 "+showChange(changeCost)+" → 영업이익 "+showChange(changeOp)+" → 순이익 "+showChange(changeNet),
    {color:BLUE,bold:true,keepUnit:true});
  para(products.rule);
  if(input.cost.limit)para(input.cost.limit);
  // Keep the complete forecast, including share counts, in one place.
  const forecast = [money(revenue,base.salesWon,r.salesWon),money("영업비용",base.salesWon-base.opWon,r.salesWon-r.opWon),money("영업이익",base.opWon,r.opWon),money("순이익",base.netWon,r.netWon)];
  const perShare=[money("한 주당 이익",base.eps,r.eps,won),money("한 주당 순자산",base.bps,r.bps,won)];
  const basisNote=shareBasis(r);
  const shareSource=[basisNote.earnings,basisNote.book].filter(Boolean).join("\n");
  const forecastCols=[{h:"항목",w:128,left:true},{h:baselineLabel,w:138},{h:count?"내 답 반영":"기준 가정",w:138},{h:"변화율",w:W-404}];
  y+=8;
  table(input.target_period+" 전망",basis+"과 비교",forecastCols,[...forecast,...perShare],
    {source:shareSource,keepTogether:true,size:14});
  const projected=income(r.salesWon,r.opWon,r.netWon,revenue);
  table(revenue+"을 100%로 본 손익",plan?basis+"과 비교":"각 기간 기준",[{h:"항목",w:142,left:true},{h:plan?basis:input.period,w:182},{h:input.target_period+" 전망",w:W-324}],
    income(base.salesWon,base.opWon,base.netWon,revenue).map(([name,v],i)=>[name,v,projected[i][1]]),
    {source:(plan?plan+"\n":"")+"영업비용은 "+revenue+"에서 영업이익을 뺀 금액이에요. 순이익은 이자와 세금 등까지 반영한 결과라 영업이익과 더하지 않아요."});
  // 소계는 0원에서, 조정은 앞 소계에서 시작한다. 세전 이익이 없으면 차이만 한 번에 보여 준다.
  const flow=[{label:"영업이익",from:0,to:r.opWon,adjustment:false}];
  const line=(label:string,to:number,change?:string)=>{
    if(change)flow.push({label:change,from:flow.at(-1)!.to,to,adjustment:true});
    flow.push({label,from:0,to,adjustment:false});
  };
  if(typeof r.pretaxWon==="number" && Number.isFinite(r.pretaxWon)){
    line("세금을 반영하기 전 이익",r.pretaxWon,"이자 등 영업 외 손익");
    line("회사 전체 순이익",r.netWon,"세금 등 순이익까지의 조정");
  }else line("회사 전체 순이익",r.netWon,"이자·세금 등 순이익까지의 조정");
  const hasParent=r.scope==="CFS" && typeof r.parentWon==="number" && Number.isFinite(r.parentWon);
  if(hasParent)line("이 회사 주주 몫 (지배주주 순이익)",r.parentWon!,"자회사의 다른 주주 몫을 제외한 효과");
  const hasCommon=r.bridge?.weighted && typeof r.commonWon==="number" && Number.isFinite(r.commonWon);
  if(hasCommon)line("그중 보통주에 돌아가는 이익",r.commonWon!);
  const amounts=[0,...flow.map(row=>row.to).filter(Number.isFinite)];
  const low=Math.min(...amounts), span=Math.max(...amounts)-low;
  // 소계와 증감액을 한 단위로 읽되 작은 조정을 0으로 반올림하지 않는다.
  const sizes=flow.map(row=>Math.abs(row.to-row.from)).filter(Number.isFinite);
  const trillion=Math.max(...sizes)>=1e13 && sizes.every(v=>v===0 || v>=1e11);
  const flowAmount=(v:number,adjustment:boolean)=>{
    if(adjustment && Math.abs(v)<1e8)return gapEok(v);
    if(!trillion && Math.abs(v)<1e8)return v && Math.abs(v)<1e4 ? unit(v) : eok(v);
    const prefix=adjustment || v<0 ? sign(v) : "";
    return prefix+fmt.nf(Math.abs(v)/(trillion?1e12:1e8),2)+(trillion?"조 원":"억 원");
  };
  const rows:Cell[][]=flow.map(({label,from,to,adjustment},i)=>{
    const known=Number.isFinite(from) && Number.isFinite(to);
    const last=i===flow.length-1;
    const color=last?BLUE:adjustment?amber:MUTED;
    return [{t:label,b:last},{
      t:"",draw(x,top,w,h){
        if(!span || !known)return;
        const at=(v:number)=>x+w*(v-low)/span;
        const mid=top+h/2;
        p.rect(at(0)-.4,top,.8,h,MUTED);
        if(adjustment && from!==to){
          p.rect(at(from)-.4,top,.8,h/2,MUTED);
          p.rect(at(to)-.4,mid,.8,h/2,MUTED);
        }
        if(to!==from)p.rect(at(Math.min(from,to)),mid-4,Math.abs(at(to)-at(from)),8,color);
      }
    },{t:known?flowAmount(to-from,adjustment):"미확인",keepUnit:true,b:!adjustment,c:last?BLUE:adjustment?color:INK}];
  });
  const owners=hasParent || hasCommon;
  table("영업이익에서 "+(owners?"주주 몫":"순이익")+"까지",input.target_period,
    [{h:"계산 과정",w:193,left:true},{h:span?"손익 변화 (긴 세로선은 0원)":"손익 변화",w:W-327,left:true},{h:"금액",w:134}],rows,
    {keepTogether:true,mark:Infinity,section:owners?"손익 중 이 회사 주주 몫은 얼마일까요?":"영업이익에서 순이익까지 어떻게 계산할까요?",intro:hasParent?
    "회사 전체 순이익에서 자회사의 다른 주주 몫을 빼요. 남은 몫은 실제 배당과 달라요.":
    "영업이익에 이자와 세금 등을 반영해요."+(r.scope==="CFS" && !hasCommon?" 이 회사 주주 몫은 확인하기 어려워요.":" 순이익과 실제로 지급한 배당은 달라요.")});


  const nonMonetary = (id:string) => id==="peg" || id==="reverse-dcf";
  section("03   /   "+methodName(r.method),nonMonetary(r.method)?"이 방법으로 무엇을 알 수 있을까요?":"한 주의 가치는 어떻게 구할까요?");
  para(reason,{color:INK,after:9});
  if(recommended && !reason.includes(plainReason(input)))para(plainReason(input));
  const multipleEquation = value!=null && comparison && (r.method==="per" || r.method==="pbr") &&
    Math.abs((r.method==="per"?r.eps:r.bps)*comparison.value-value)<.01;
  if (bridge?.available) {
    const symbol = { start: "", plus: "+ ", minus: "− ", divide: "÷ ", multiply: "× ", total: "= ", note: "" };
    const rows = bridge.rows.map(({ kind, label, amount }): Cell[] => [
      { t: symbol[kind] + label, b: kind === "total" },
      { t: amount, b: kind === "total", c: kind === "note" ? MUTED : INK },
    ]);
    if(!multipleEquation) rows.push([{ t: "= 예상 한 주 가치", b: true }, { t: bridge.result, b: true, c: BLUE }]);
    // For PER and PBR the following diagram supplies the multiplication once.
    if(multipleEquation && bridge.rows.at(-1)?.kind==="multiply")rows.pop();
    const intro = multipleEquation && r.method==="per"?undefined:bridge.intro;
    const notes=plan?bridge.notes.map(note=>note.replace("기준 실적을 월수에",basis+"을 월수에")):bridge.notes;
    const source = [...notes, `금융감독원 OpenDART · 실적 기준일 ${input.engineEnd.replaceAll("-", ".")} · 나루 계산`].join("\n");
    table(bridge.title, valuationDate(input,r.method), [
      { h: "계산 순서", w: W * 0.6, left: true }, { h: "대입한 숫자", w: W * 0.4 },
    ], rows, { intro, mark: Infinity, source });
  }

  if(multipleEquation && comparison && value!=null){
    const per=r.method==="per";
    const basis=per?r.eps:r.bps;
    equation([[per?"한 주당 이익":"한 주당 순자산",nf(basis,2)+"원"],["적용한 배수",nf(comparison.value,4)+"배"],["예상 한 주 가치",won(value)]],"×",
      input.target_period+"에 예상한 "+(per?"한 주 이익":"한 주 순자산")+" 1원에 약 "+nf(comparison.value,2)+"원의 가치를 매긴 셈이에요.");
  }
  if(comparison && peer && comparison.peers.length){
    const explanation=peerExplanation(input,comparison,r.method);
    const weights=[.4,...comparison.peers.map(c=>c.weight)];
    const multiples=[comparison.own,...comparison.peers.map(c=>c.multiple)];
    heading("왜 "+nf(comparison.value,4)+"배를 썼을까요?",190);
    para(comparison.count===1?"모든 회사를 함께 비교할 수 있는 달이 한 달뿐이라 그 달의 배수를 썼어요.":
      "모든 회사의 자료가 있는 달은 "+comparison.count+"개월이에요. 회사별로 그 달들의 배수를 크기순으로 놓고 가운데 값을 썼어요. 짝수 개면 가운데 두 값의 평균이에요.");
    const selected=comparison.peers.some(p=>p.id===comparison.choice);
    para("나루는 이 회사의 과거 배수를 40%, 비교기업을 합쳐 60% 반영해요. "+(selected?peer.description:""));
    para(explanation.reason,{color:INK});
    y+=8;
    table("회사마다 몇 배씩 더했나요?","반올림 전 배수로 계산",[
      {h:"회사",w:W-350,left:true},{h:"과거 배수",w:93},{h:"기본 비중",w:76},{h:"적용 비중",w:76},{h:"배수 × 비중",w:105}],
      [...peer.rows.map((row,i)=>[row.name,row.multiple,i?ratio(60/comparison.peers.length):"40%",ratio(100*weights[i]),nf(multiples[i]*weights[i],4)+"배"]),
       ["적용 배수","","","100%",nf(comparison.value,4)+"배"]],{mark:Infinity,source:peer.source});
    para(explanation.why);
    const periodNote=monthContext(input,comparison,r.method);
    if(periodNote)para(periodNote);
    if(r.method==="per-normal" && comparison.years)para("정상화 PER은 모두 같은 "+comparison.years+"년간 이익의 중앙값을 기준으로 비교했어요.");
    if(comparison.warning && !reason.includes(comparison.warning))para(comparison.warning);
    para("40%와 60%는 나루의 연습용 가정이에요. 과거의 배수가 "+input.target_period+"에도 맞는다는 보장은 없어요.");
  }

  if(r.noDifference)para("어느 회사를 골라도 원 단위 결과가 같아 비교기업 질문을 생략했어요.");
  section("04   /   다시 생각해 보기",thesis.claim?"내 판단에서 가장 중요한 변수":count?"내가 고른 답은 얼마나 영향을 줬나요?":"실적 전망을 보류하면 어떻게 계산할까요?");
  para(story.headline,{color:BLUE,bold:true,size:16});
  if(story.answerText)para([story.answerText,story.scope].filter(Boolean).join(" · "),{color:INK,bold:true});
  if(thesis.note)para(thesis.note,{size:13});
  if(story.impact)para(story.impact,{color:INK});
  if(story.caution)para(story.caution);
  para(plan?story.detail.replace("기준 실적을 그대로 두고",basis+"으로").replace("실적은 기준 그대로", "실적은 조정한 기준 그대로"):story.detail);
  if(value!=null && changed.length>1){
    y+=10;
    bars("각 답을 유지로 돌렸을 때와 비교한 한 주 가치 차이",changed.map(e=>({
      name:titleOf(qs.find(q=>q.id===e.id)!)+" ("+applied(e.id)+")",v:e.value})),L,W);
    para((comparison?"다른 답과 비교기업 비중":"다른 답")+"은 고정했어요. 각 금액에는 두 답이 함께 만든 효과가 겹칠 수 있어요. 그래서 모두 더하면 전체 변화와 다를 수 있어요.",{size:13});
  }
  // This is a check on an assumption, not an extrapolation of a single
  // quarter or a prediction about a company's next disclosure.
  const questionsToCheck=[{id:thesis.focusId,title:thesis.title,risk:thesis.risk,next:thesis.next},...thesis.extra];
  const checkHeight=(item:typeof questionsToCheck[number])=>height(item.title,14)+height(item.risk,13)+height("다음 분기에 확인할 것 · "+item.next,13,W,8);
  heading(thesis.risk?"내 예상이 빗나갈 수 있는 이유":"다음 분기에 먼저 볼 자료",checkHeight(questionsToCheck[0])+height(thesis.compare,12));
  for(const [index,item] of questionsToCheck.entries()){
    need(checkHeight(item)+(index===questionsToCheck.length-1?height(thesis.compare,12):0));
    para(item.title,{size:14,color:INK,bold:true});
    if(item.risk)para(item.risk,{size:13});
    para("다음 분기에 확인할 것 · "+item.next,{size:13,color:BLUE,after:8});
  }
  para(thesis.compare,{size:12});
  const example=answerScenario(input,output,sensitivity,story.focusId);
  const ranges=sensitivity.flatMap(s=>{
    const q=qs.find(q=>q.id===s.id);
    if(!q||s.values.length!==5||!s.values.every(v=>typeof v==="number" && Number.isFinite(v)))return [];
    const min=Math.min(...s.values as number[]),max=Math.max(...s.values as number[]);
    return [{q,s,min,max,width:max-min}];
  }).sort((a,b)=>b.width-a.width);
  if(value!=null && start!=null && example){
    const {q,values,pick,index,after,crosses}=example;
    const entries=values.map((v,i)=>({
      name:q.choices[i]+(i===2?"":" "+rateText(percentages(q)[i]))+(i===pick?" (내 답)":i===index?" (가정)":""),
      from:0,to:v-start,text:gapWon(v-start),color:tone(v-start)}));
    const prompt=q.product+" · "+q.driver+" 답만 “"+q.choices[pick]+"”에서 “"+q.choices[index]+"”로 바꿔 봤어요.";
    const tiny=smallGap(value,after);
    const result="예상 한 주 가치 "+won(value)+" → "+won(after)+" ("+gapWon(after-value)+")";
    const fixed=(comparison?"다른 답과 비교기업 비중":"다른 답")+"은 그대로예요. ";
    const position=after===start?"기준과 같아져요.":after>start?"기준보다 높아요.":"기준보다 낮아요.";
    const allAboveOrBelow=values.every(n=>n>start)||values.every(n=>n<start);
    const conclusion=crosses ? (value>start?"기준보다 높던 결과가 기준 아래로 내려가요.":"기준보다 낮던 결과가 기준 위로 올라가요.") :
      (allAboveOrBelow?"다섯 보기 모두 ":"이 경우 ")+position;
    const roundNote=Math.round(after)-Math.round(value)!==Math.round(after-value) ? " 차이는 반올림 전에 계산했어요." : "";
    const note=fixed+(tiny || conclusion+roundNote);
    const chartHeight=entries.reduce((sum,e)=>sum+Math.max(26,p.wrap(e.name,10.5,154).length*14+6),0);
    heading("이 답 하나가 달라지면 어떻게 될까요?",chartHeight+54+height(prompt,14)+height(result,15)+height(note,13));
    para(prompt,{color:INK});
    para(result,{size:15,bold:true,color:BLUE});
    para(note,{size:13});
    intervals("표 1의 기준 금액 "+won(start)+"과 비교한 다섯 보기의 차이",entries);
  } else if(value!=null && ranges[0]?.width){
    const {q,s,min,max}=ranges[0];
    const anchor=s.values[2]!;
    const entries=s.values.map((n,i)=>({
      name:q.choices[i]+(i===2?"":" "+rateText(percentages(q)[i]))+(indexOf(q.id)===i?" (내 답)":""),from:0,to:n!-anchor,
      text:gapWon(n!-anchor),color:tone(n!-anchor)}));
    const rangeH=entries.reduce((sum,e)=>sum+Math.max(26,p.wrap(e.name,10.5,154).length*14+6),0);
    heading("보기 전체를 비교하면 어떤 질문의 영향이 클까요?",rangeH+145);
    para((ranges.length<qs.length?"다섯 보기를 모두 계산할 수 있는 질문 중 ":"")+"한 주 가치의 차이가 가장 큰 질문은 ‘"+titleOf(q)+
      "’예요. 이 답만 바꾸면 "+won(min)+"에서 "+won(max)+"까지 달라져요.");
    intervals("기준 수준을 유지할 때와의 차이   /   기준 "+won(anchor),entries);
    para(count?"위에서는 내가 고른 답을 유지와 비교했어요. 여기서는 다섯 보기에서 가장 높은 값과 낮은 값을 비교해요.":"아직 고르지 않은 답을 하나씩 넣어 본 예시예요.",{size:13});
  }

  table("질문별 답과 영향", "", [{ h: "질문", w: 183, left: true }, { h: "적용한 폭", w: 76 }, { h: revenue, w: 88 }, { h: "영업이익", w: 88 }, { h: "예상 한 주 가치", w: W - 435 }],
    qs.map((q, i) => {
      const e = effects.find(effect=>effect.id===q.id)!;
      const scope = scopeAmount(q,r,revenue);
      const diff = value == null ? null : e.value;
      const tiny = diff != null && diff !== 0 && Math.abs(diff) < 1;
      const pick = indexOf(q.id);
      const answer = pick == null ? "미응답" : q.choices[pick] + (pick < 5 ? "\n" + applied(q.id) : "");
      return [`${i+1}. ${q.question}${scope ? "\n"+scope : ""}`, { t: answer, b: true }, { t: gapEok(e.sales), c: tone(e.sales) }, { t: gapEok(e.op), c: tone(e.op) }, { t: gapWon(diff)+(tiny?"\n1원 미만":""), c: tone(diff), b: true }];
    }),{chapter:["부록   /   계산 근거","내 답과 계산에 쓴 수치"],
      intro:"각 줄은 지금 결과에서 그 답 하나만 유지로 바꾼 결과를 뺀 값이에요. 모름과 건너뛰기는 내 전망에서 뺐어요."});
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

  // ── 가정 ──
  if (!r.businesses?.length) heading("적용한 가정");
  if (r.businesses?.length) table(count?"답을 적용한 사업 금액":"질문에 쓴 사업 금액", "", [{ h: "사업", w: W * 0.4, left: true }, { h: "기준 금액", w: W * 0.3 }, { h: count?"내 답으로 달라진 금액":"기준과의 차이", w: W * 0.3 }],
    r.businesses.map((b) => [businessName(b.name,qs.find(q=>q.group===b.name)?.product ?? b.name), eok(b.amount), { t: gapEok(b.delta), c: tone(b.delta) }]), { section: "적용한 가정", source: "여기에 없는 사업의 금액은 기준 그대로 뒀어요." });
  // 같은 문장이 비용, 가정, 한계에 겹쳐 들어 있어 한 번만 적는다.
  const seen = new Set([products.rule,input.cost.limit,reason,...(bridge?.notes??[])].flatMap(s=>s?.split(/(?<=\.)\s+(?=\S)/)??[]));
  const fresh = (s: string) => {
    const rest = s.split(/(?<=\.)\s+(?=\S)/).filter((x) => { const k = x.trim(); if (seen.has(k)) return false; seen.add(k); return true; });
    if (rest.length) para(rest.join(" "), { bullet: true, size:10.5 });
  };
  const sub = (s: string) => { need(34); p.text(L, y, s, 10.4, BLUE, { bold: true }); y += 16; };
  for (const a of r.assumptions) {
    const key="배당 자료 미수집";
    const item=a.includes(key) && [...seen].some(v=>v.includes(key)) ? a.split(key)[0] : a;
    if(item.trim())fresh(item);
  }
  const rate = r.valuation.inputs?.r;
  if (rate !== undefined) para("가치 계산에 쓴 할인율과 성장률은 나루의 가정이에요. 회사가 밝힌 값이 아니에요.", { bullet: true });
  y += 10;
  // ── 주의사항 ──
  heading("주의해서 볼 점");
  const share = base.salesWon>0 ? (r.businesses ?? []).reduce((n,b)=>n+b.amount,0)*100/base.salesWon : null;
  const cautions = [
    `다른 조건이 같을 때 ${revenue}에서 영업비용이 차지하는 비율이 1%p 오르면 영업이익은 약 ${eok(r.salesWon * 0.01)} 줄어들어요.`,
    share != null && share > 100.01 ? "사업별 계산 기준액의 합이 전사 수익보다 커요. 각 사업 금액을 전사 매출 비중으로 단순 합산하지 않아요." : share != null && share > 0 && share < 90 ? `질문에 담은 사업이 전체 ${revenue}의 약 ${nf(share)}%예요. 나머지 사업이 달라지면 결과도 달라져요.` : null,
    r.limitations, input.caveat, ...(r.valuation.warnings ?? []).map((w) => w.replace("FCFF를 기업 할인율(WACC)로 할인했어요.", "회사 전체가 벌어들일 현금을 기업 할인율(WACC)로 지금 가치로 바꿨어요.")),
    rate !== undefined ? "할인율이 높아지면 한 주의 가치는 대체로 낮아져요. 먼 미래의 금액이 큰 비중을 차지하는 방법일수록 더 크게 움직여요." : null,
    "확인하지 않은 신제품, 인수합병, 소송, 증자, 자사주 변화는 반영하지 않았어요.",
    qs.some((q) => !answered(q.id)) ? "답하지 않은 질문은 지금 수준으로 뒀어요. 그 항목이 그대로일 것이라는 전망은 아니에요." : null,
  ];
  for (const c of cautions) if (c) fresh(c);

  // Keep the teaching case separate from the actual company calculation.
  const lesson=lessons[r.method];
  if(lesson){
    const example=lesson.cases[lesson.focus??1];
    const result=(v:number)=>nf(v,2)+(lesson.unit==="성장률"?"%":lesson.unit?"":"원");
    const examples=lesson.cases.map(c=>c.label+" → "+result(c.value)).join("   /   ");
    const eq=[example.detail,example.equation+" = "+result(example.value)].filter(Boolean).join("   ·   ");
    const lines=[
      lesson.why,lesson.story,...lesson.steps.map(([title,body])=>title+" · "+body),
      eq,lesson.axis+"   /   "+examples,lesson.note,lesson.link
    ].flatMap(s=>p.wrap(s,10,W-28).map(line=>({line,strong:s===eq})));
    const height=42+lines.length*14.5;
    need(height+27);
    p.rect(L,y-8,W,height,PALE);
    p.text(L+14,y+10,(r.method==="pffo"?"가상 임대 회사":"가상 빵집")+"   /   "+lesson.topic,11,BLUE,{bold:true});
    p.text(R-14,y+10,"예시 숫자는 실제 분석에 쓰지 않아요.",9,SOFT,{right:true});
    y+=30;
    for(const {line,strong} of lines){
      p.text(L+14,y,line,10,strong?BLUE:INK,{bold:strong});
      y+=14.5;
    }
    y+=23;
  }

  const usable = methods.filter((m) => m.usable && !nonMonetary(m.id));
  if (usable.length) table("평가법마다 달라지는 예상 한 주 가치", "같은 답, 같은 실적 전망", [
    { h: "평가법", w: 99, left: true }, { h: "무엇을 기준으로 보나요?", w: W - 357, left: true },
    { h: "구분", w: 82 }, { h: "언제 기준인가요?", w: 90 }, { h: "예상 한 주 가치", w: 86 },
  ], usable.map((m) => [
    { t: methodName(m.id), b: m.id === r.method }, methodGuide(m.id),
    m.id === input.recommended ? (m.id === r.method ? "기본, 이번 계산" : "기본 평가법") : m.id === r.method ? "이번 계산" : "사용 가능",
    valuationDate(input,m.id), { t: hidden(m.id) ? "비교기업 선택 전" : won(m.value), b: m.id === r.method },
  ]), { mark: usable.findIndex((m) => m.id === r.method), source: "전망 시점의 가치와 더 이른 시점으로 할인한 가치는 기준일이 달라요. 금액만으로 어느 쪽이 더 정확한지 알 수 없어요." });

  const blocked = methods.filter((m) => !m.usable || nonMonetary(m.id)).map(m => ({ ...m, reason: blockedReason(m.id, m.reason) }));
  if (blocked.length) {
    y += 10;
    const groups = new Map<string, typeof blocked>();
    for (const m of blocked) {
      const key = m.state + m.reason;
      groups.set(key, [...(groups.get(key) ?? []), m]);
    }
    table("한 주의 가치를 비교하지 않은 평가법", "", [
      { h: "평가법과 계산 기준", w: W * 0.5, left: true }, { h: "구분", w: 62, left: true }, { h: "이유", w: W * 0.5 - 62, left: true },
    ], [...groups.values()].map((group) => {
      const { state, reason } = group[0];
      return [
        group.map((m) => methodName(m.id) + " · " + methodGuide(m.id)).join("\n"),
        state === "사용 가능" || state === "추천" ? "단위가 다름" : state, reason,
      ];
    }));
  }

  // ── 출처와 고지 ──

  heading("자료와 가정을 확인하려면",190);
  para(`계산 규격 ${input.modelVersion} · 입력 ${input.inputDigest}${input.peerProfile ? " · 비교기업 "+input.peerProfile.digest : ""}`);
  if(changed.length)para(products.guide,{size:10.5});
  // Collapse only consecutive years. Missing years must remain apparent.
  const sourceText=(s:string)=>s.replace(/(?:\b(?:19|20)\d{2}, ){2,}(?:19|20)\d{2}(?=년 종료분)/g, years=>{
    const list=years.split(", ").map(Number);
    return list.every((v,i)=>v===list[0]+i)?list[0]+"~"+list.at(-1):years;
  });
  const receipts=(input.shareReceipts?.length??0)+input.engineReceipts.length;
  const tables = new Set(qs.flatMap(q=>JSON.stringify(q.calibration).match(/\b[0-9]{3}Y[0-9]{3}\b/g)??[]));
  const hasMarket=process.env.NEXT_PUBLIC_NARU_BETA==="1" && tables.size>0;
  const single=receipts===1 && !hasMarket;
  const closingHeight=single?106:146+Math.min(4,receipts)*24+18;
  // Wrap link labels once and reserve the entire final set. Otherwise a
  // single link can be stranded with the disclaimer on an extra page.
  const links:{line:string;url:string;x:number;row:number;width:number}[]=[];
  let linkX=L,linkRow=0;
  for (const {label,url} of input.study?.links??[]) {
    for(const line of p.wrap(label,10,W)) {
      const width=p.width(line,10);
      if(linkX+width>R) { linkRow++; linkX=L; }
      links.push({line,url,x:linkX,row:linkRow,width});
      linkX+=width+15;
    }
  }
  const linkHeight=links.length ? 16+linkRow*17+24 : 0;
  for (const [index,g] of products.groups.entries()) {
    const source=g.title+" · "+g.source.split("https://")[0];
    const rows=g.rows.filter(row=>r.answers[row.id]?.pct).map(row=>{
      const why=row.driver+" · "+row.why;
      const evidence=sourceText(row.source);
      return {why,evidence,h:height(why,12,W-10,1)+height(evidence,11,W-10,6)};
    });
    // Link each assumption to the supporting observation on the same page.
    // Keep the final source with the citation and disclaimer if they would
    // otherwise be the only content on the last page.
    const last=index===products.groups.length-1 && !products.cpi;
    const reserve=last?Math.min(BOTTOM-TOP,closingHeight+linkHeight):0;
    const lead=height(source,13)+(g.source.includes("https://")?24:0);
    const together=lead+rows.reduce((sum,row)=>sum+row.h,0)+reserve;
    need(together<=BOTTOM-TOP ? together : lead+(rows[0]?.h??0));
    para(source,{size:13,color:INK,bold:true});
    if (g.source.includes("https://")) para("기업 발표 자료 열기", {url:g.source.slice(g.source.indexOf("https://"))});
    for(const [i,row] of rows.entries()) {
      need(row.h+(i===rows.length-1?reserve:0));
      para(row.why,{bullet:true,size:12,color:INK,after:1});
      para(row.evidence,{x:L+10,w:W-10,size:11,after:6});
    }
  }
  if (products.cpi) para(products.cpi.caption, {bullet:true,url:products.cpi.url});
  if (links.length) {
    need(Math.min(BOTTOM-TOP,linkHeight+closingHeight));
    sub("눈금에 쓴 원문");
    let currentRow=0;
    for (const {line,url,x,row,width} of links) {
      if(row!==currentRow){ y+=17; currentRow=row; }
      need(17);
      p.text(x,y,line,10,BLUE);
      p.link(x,y,x+width,10,url);
    }
    y+=24;
  }
  // Keep the final source links and the scope of use together.
  need(closingHeight);
  if(!single)sub("공시 원문과 계산 기준");
  for (const id of input.shareReceipts ?? []) para("금융감독원 OpenDART 주식 수 근거 (접수번호 "+id+")",{bullet:true,url:"https://dart.fss.or.kr/dsaf001/main.do?rcpNo="+id});
  for (const id of input.engineReceipts) para(`금융감독원 OpenDART ${id === input.receipt ? "사업보고서" : "분기보고서"} (접수번호 ${id})`, { bullet: true, url: "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=" + id });

  if(hasMarket) para("시장 통계 제공처 · 한국은행 ECOS "+[...tables].join(", ")+". 나루가 통계를 가공해 답변의 변화 폭을 정했어요. 원자료 작성기관은 기업별 자료 출처에서 확인하세요.",{bullet:true});
  y+=7;
  const notice = p.wrap(`금액은 반올림해 표시하고 차이는 반올림 전에 계산해요. 이 문서는 내 답과 나루의 가정으로 계산한 교육용 자료예요. 증권사 조사분석자료가 아니며 미래 실적을 보장하지 않아요. ${riskNote} 투자 판단과 그 결과에 대한 책임은 투자자 본인에게 있어요.`, 8.6, W - 24);
  need(notice.length * 13.5 + 30);
  p.rect(L, y - 6, W, notice.length * 13.5 + 34, PALE);
  p.text(L + 12, y + 11, "알려 드려요", 9.4, INK, { bold: true });
  notice.forEach((s, i) => p.text(L + 12, y + 27 + i * 13.5, s, 8.6, SOFT));

  const total = p.count();
  for (let i = 0; i < total; i++) p.onPage(i, () => {
    p.rule(L, PAGE_H - 40, R, LINE);
    let x=L;
    ["요약",revenue,"이익","평가법","답별 영향","근거"].forEach((label,k)=>{
      const {page,top}=chapters[k];
      const title=label+" "+(page+1),w=p.width(title,12);
      p.text(x,PAGE_H-24,title,12,BLUE,{bold:true});
      p.jump(x-5,PAGE_H-24,x+w+5,page,top);
      x+=w+15;
    });
    p.text(R-48, PAGE_H - 24, "가정에 따른 계산값, 투자 권유 아님", 9, MUTED, { right: true });
    p.text(R, PAGE_H - 24, `${i + 1} / ${total}`, 11, INK, { right: true });
  });
  return { bytes: p.finish(`${input.name} 나루 상세 리포트`), pages: total, missing: [...p.missing] };
}
