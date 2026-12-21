"use client";
// 삼성전자 외 회사의 간단분석. 기존 question-view.js와 같은 상태(state.questions)와 계산(FinoteQuestions)을 쓴다.
import { useState, type FormEvent, type ReactNode } from "react";
import { evalGlobal, fmt, g, notify, save, state } from "@/lib/engine";
import { BusinessLine, ForecastHeadline, SizeCell } from "./Forecast";
import { MethodsPicker } from "./Methods";
import { Confirm } from "./Report";
import { Btn, Card, Choice, Details, EngineHtml, Footer, Note, Source, Stepper, Title } from "./ui";

/* eslint-disable @typescript-eslint/no-explicit-any */

const labels: Record<string, string> = {
  "-2": "많이 줄어들 것 같아요",
  "-1": "조금 줄어들 것 같아요",
  "0": "비슷할 것 같아요",
  "1": "조금 늘어날 것 같아요",
  "2": "많이 늘어날 것 같아요",
  unsure: "과거 추세를 참고할래요",
  defer: "잘 모르겠어요",
  skip: "건너뛰기",
};
const short: Record<string, string> = {
  "-2": "많이 감소",
  "-1": "조금 감소",
  "0": "비슷",
  "1": "조금 증가",
  "2": "많이 증가",
  unsure: "과거 추세",
  defer: "판단 유보",
  skip: "건너뜀",
};
const origin: Record<string, string> = {
  same: "내 답 · 유지",
  history: "회사 기록으로 추정",
  base: "상장사 일반 폭으로 추정",
  trend: "과거 추세",
  manual: "직접 입력",
  accepted: "과거 한 해를 선택",
  single: "폭 미정",
  missing: "폭 미정",
  defer: "판단 유보",
  skip: "건너뜀",
  unverified: "판단 유보",
};
const profile: Record<string, string[]> = {
  ss: ["같은 제품 하나를 팔 때 받는 돈은 어떻게 달라질까요?", "메모리 반도체나 스마트폰의 실제 판매 가격을 생각해 보세요.", "제품은 얼마나 팔릴까요?", "반도체 출하량이나 스마트폰 판매 대수를 생각해 보세요.", ""],
  generic: ["같은 상품이나 서비스를 한 번 팔 때 받는 돈은 어떻게 달라질까요?", "할인 후 회사가 실제로 받는 금액을 생각해 보세요.", "상품이나 서비스는 얼마나 팔릴까요?", "돈을 내고 산 개수나 이용 횟수를 생각해 보세요.", "재료비, 인건비, 광고비를 생각해 보세요."],
};
const names = (c: any): Record<string, string> => ({
  sales: "내년 매출",
  price: c.id === "nv" ? "광고 단가" : "판매 가격",
  volume: c.id === "nv" ? "유료 광고 건수" : "판매량",
  total: "전체 매출",
  cost: "100원당 비용",
});
const title = (metric: string) => (metric === "sales" ? "전체 매출" : "100원당 비용");
const unit = (metric: string) => (metric === "sales" ? "%" : "원");
const value = (metric: string, x: number | null) =>
  x == null ? "미정" : evalGlobal("sign")(x) + fmt.nf(Math.abs(x), Number.isInteger(x) ? 0 : 2) + unit(metric);

export default function GeneralFlow({ c, onCalculator }: { c: any; onCalculator: () => void }) {
  const Q = g().FinoteQuestions;
  const H = g().FinoteForecastHorizon;
  const [reset, setReset] = useState("");
  const [ask, setAsk] = useState<null | { title: string; body: string; ok: () => void }>(null);
  const [editing, setEditing] = useState<string>("");
  const [editError, setEditError] = useState("");
  const [savedOpen, setSavedOpen] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false);

  const getDraft = () => Q.draft(c, state().questions?.[c.id]);
  const archive = (): any[] => state().questionHistory?.[c.id] ?? [];

  function commit(d: any, toTop = false) {
    const s = state();
    s.questions ??= {};
    s.questions[c.id] = d;
    save();
    setReset("");
    setEditing("");
    notify();
    if (toTop) window.scrollTo(0, 0);
  }

  const timed = (d: any, previous = false) => {
    const item = g().FinoteScenarioBook.snapshot(
      Q,
      c,
      d,
      "q-" + (crypto.randomUUID?.() ?? Date.now().toString(36) + "-" + Math.random().toString(36).slice(2)),
      Date.now(),
      previous,
    );
    if (item && d.horizon) {
      const projection = g().currentProjection(c, { d });
      item.result.forward = evalGlobal("freezeProjection")(projection?.model);
    }
    return item;
  };

  function saveState(item: any, d: any, msg?: string) {
    const s = state();
    const before = s.questionHistory,
      drafts = s.questions;
    if (item) s.questionHistory = { ...before, [c.id]: [item, ...archive()] };
    if (d) s.questions = { ...drafts, [c.id]: d };
    if (save(msg)) return true;
    if (before) s.questionHistory = before;
    else delete s.questionHistory;
    if (drafts) s.questions = drafts;
    else delete s.questions;
    return false;
  }

  function fresh() {
    const d = state().questions?.[c.id],
      hasDraft = !!d && Object.keys(d.answers).length > 0;
    const already = archive().some((x) => g().FinoteScenarioBook.same(x.draft, d));
    const keep = hasDraft && !already ? timed(d, true) : null;
    const start = () => {
      if (saveState(keep, Q.empty(c), keep ? "이전 결과를 보관하고 새 분석을 시작했어요." : undefined)) {
        setSavedOpen(null);
        notify();
        window.scrollTo(0, 0);
      }
    };
    if (hasDraft && !already && !keep)
      return setAsk({ title: "새 분석을 시작할까요?", body: "저장하지 않은 답변은 초기화돼요. 저장한 분석은 그대로 남아요.", ok: start });
    start();
  }

  const d = getDraft();
  const m = Q.model(c, d);
  const i = m.seq.indexOf(m.at);
  const move = (at: string) => commit({ ...d, at }, true);

  function act(q: string, v = "") {
    switch (q) {
      case "start":
        return move("sales");
      case "segment":
        return commit(Q.selectSegment(c, d, v));
      case "pick":
        return commit(Q.choose(d, m.at, v));
      case "next":
        if (d.answers[m.at]) {
          const step = m.seq[i + 1] || m.pending || "result";
          return commit({ ...d, at: step, section: "outlook" }, true);
        }
        return;
      case "back":
        return move(i > 0 ? m.seq[i - 1] : "intro");
      case "outlook":
        return commit({ ...d, at: "result", section: "outlook" }, true);
      case "methods":
        return commit({ ...d, at: "result", section: "methods" }, true);
      case "go":
        if (m.seq.includes(v)) move(v);
        return;
      case "accept":
        return commit({ ...d, edits: { ...d.edits, [v]: { type: "accept" } } });
      case "clear": {
        const edits = { ...d.edits };
        delete edits[v];
        return commit({ ...d, edits });
      }
      case "save": {
        const item = timed({ ...d, at: "result" });
        if (item && saveState(item, null, "별도 분석으로 저장했어요.")) {
          setSavedOpen(item.id);
          notify();
          window.scrollTo(0, 0);
        }
        return;
      }
    }
  }

  function submitEdit(k: string, e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const field = (e.currentTarget.elements.namedItem("amount") as HTMLInputElement).value;
    const n = Q.parseValue(field);
    if (!Q.possible(c, k, n, d)) {
      setEditError("소수 둘째 자리까지 숫자로 적어 주세요. " + (k === "sales" ? "매출은 100% 넘게 줄일 수 없어요." : "비용이 음수가 될 수 없어요."));
      return;
    }
    setEditError("");
    commit({ ...d, edits: { ...d.edits, [k]: { type: "manual", value: n } } });
  }

  // ───── 답에 적용한 숫자와 근거 ─────
  function basisSummary(k: string, x: any) {
    const p = x.original || x,
      period = (p.used || []).map((v: any) => v.year).sort((a: number, b: number) => a - b),
      win = period.length ? (period.length === 1 ? period[0] - 1 + "–" + period[0] + "년" : period[0] - 1 + "–" + period.at(-1) + "년") : "";
    if (x.source === "manual") return "내가 직접 입력한 값이에요.";
    if (["defer", "skip", "unverified"].includes(x.source)) return "자동으로 변화율을 정하지 않았어요.";
    if (x.source === "same") return "비슷하다는 답은 변화 없음으로 계산해요.";
    if (x.source === "accepted") return "한 해의 변화(" + (win || "연간 실적") + ")를 내가 선택했어요.";
    if (x.source === "trend") return "과거 추세 적용을 골라, " + (win ? win + " " : "") + "연간 변화의 가운데 값을 썼어요.";
    if (x.source === "base") return "이 회사 기록이 부족해 상장사 전체에서 같은 방향으로 " + (Math.abs(+x.choice) === 1 ? "변화가 작은" : "변화가 큰") + " 쪽의 가운데 값을 썼어요.";
    if (x.source === "history") return (win ? win + " " : "") + "실적에서 같은 방향으로 바뀐 해 중 " + (Math.abs(+x.choice) === 1 ? "변화가 작은" : "변화가 큰") + " 쪽의 가운데 값이에요.";
    if (x.source === "single") return "한 해만 비교할 수 있어 변화폭은 아직 적용하지 않았어요.";
    return "이 답에 맞는 실적이 부족해 변화폭을 적용하지 않았어요.";
  }

  function historyLinks(): ReactNode {
    const E = g().FinoteCompanyEvidence;
    if (c.demo) return <p>설명용 가상 실적이에요.</p>;
    if (c.custom) return <p>직접 입력한 실적이에요.</p>;
    const items: { label: string; url: string }[] = c.dart
      ? [E.source(c)].filter(Boolean)
      : (c.sources || []).filter(([, u]: [string, string]) => E.official(u)).map(([label, url]: [string, string]) => ({ label, url }));
    return items.length ? (
      <p>
        {items.map((x, n) => (
          <span key={x.url}>
            {n ? " · " : ""}
            <Source href={x.url}>{x.label}</Source>
          </span>
        ))}
      </p>
    ) : null;
  }

  function proof(k: string, x: any) {
    const p = x.original || x;
    const a = d.answers;
    const rule = !Q.isLegacy(d)
      ? a.sales === "unsure"
        ? "과거 추세를 쓰기로 골랐어요."
        : ""
      : Q.combine(a) === "ask"
        ? "두 답을 함께 본 뒤 고른 전체 매출 답을 썼어요."
        : a.price === "unsure"
          ? "두 답을 모두 유보해 과거 매출 추세를 참고해요."
          : a.price === a.volume
            ? "두 답의 방향과 폭이 같아서 그대로 한 번만 반영해요."
            : a.price === "0" || a.volume === "0"
              ? "두 답 중 변화가 있는 쪽을 따랐어요."
              : "같은 방향이라 두 답 중 더 큰 쪽을 따랐어요.";
    const sample = (p.used || []).map((r: any) => r.year - 1 + "→" + r.year + "년 " + value(k, Math.round(r.rate * 100) / 100)).join(" · ");
    const desc =
      p.source === "same"
        ? "비슷하다는 답은 변화가 없는 것으로 계산해요."
        : p.source === "missing"
          ? "이 답에 맞는 과거 기록이 부족하거나 적용할 수 없어요."
          : p.source === "single" || p.source === "accepted"
            ? "참고할 수 있는 기록이 한 해뿐이라 ‘조금’과 ‘많이’를 구분하기 어려워요."
            : ["defer", "skip", "unverified"].includes(p.source)
              ? "자동으로 0%나 과거 추세를 적용하지 않았어요."
              : p.source === "trend"
                ? "선택한 과거 추세는 최근 " + p.count + "번의 연간 변화 중 중앙값이에요."
                : p.source === "base"
                  ? `이 회사 기록에서 같은 방향으로 움직인 해가 ${p.own}번뿐이라 ‘조금’과 ‘많이’를 나누기 어려워요. 그래서 나루에 있는 ${p.group === "financial" ? "금융 " : ""}상장사${p.companies ? " " + p.companies.toLocaleString("ko-KR") + "곳" : ""}의 연간 실적에서 같은 방향으로 움직인 ${p.count.toLocaleString("ko-KR")}번을 크기순으로 반씩 나눠, ‘${Math.abs(+x.choice) === 1 ? "조금’은 작은" : "많이’는 큰"} 쪽의 중앙값을 썼어요. 이 회사만의 예측이 아니라 여러 회사의 일반적인 폭이에요.`
                  : `같은 방향으로 움직인 ${p.count}번의 변화를 크기순으로 반씩 나눴어요. ${p.count % 2 ? "가운데 한 번은 뺐어요. " : ""}‘${Math.abs(+x.choice) === 1 ? "조금’은 작은" : "많이’는 큰"} 쪽의 중앙값이에요.`;
    return (
      <Details summary="근거 보기">
        <p>
          {k === "sales"
            ? rule +
              (d.segment
                ? " 고른 사업의 변화만 적용하고 나머지 매출은 유지해요."
                : d.focus === "net"
                  ? " 대출이나 보험수익을 합산해 제조업 매출처럼 쓰지 않아요."
                  : " 회사 전체 매출의 연 변화만 적용하고, 가격과 수량을 중복 반영하지 않아요.")
            : "매출에서 영업이익을 뺀 비용을 매출 100원 기준으로 환산해 연간 차이를 비교해요."}
        </p>
        <p>
          {desc}
          {x.source === "manual" ? " 직접 정한 값이 우선해요." : ""}
        </p>
        {sample && (
          <p>
            {c.demo ? "가상 실적" : c.custom ? "입력한 실적" : "공시에 나온 연간 실적"} · 계산에 쓴 기간: {sample}
          </p>
        )}
        {historyLinks()}
      </Details>
    );
  }

  function applied(k: string, x: any) {
    const possible = x.source === "single" && Q.possible(c, k, x.example);
    const mult = k === "sales" && d.horizon && x.rate !== null ? H.multiplier(x.rate, d.horizon.months) : null;
    const changing = k === "sales" && d.segment ? d.segment.name : k === "sales" && d.focus === "net" ? "당기순이익" : title(k);
    const quiet = ["defer", "skip", "unverified"].includes(x.source);
    return (
      <div className="mt-4">
        <Note>
          {quiet ? (
            "숫자 가정 없이 답을 남겼어요."
          ) : x.rate !== null ? (
            <>
              {changing}{" "}
              <b>
                {d.horizon && k === "sales" ? "연 " : ""}
                {value(k, x.rate)}
              </b>
              {mult !== null && (
                <>
                  {" "}
                  · {H.period(d.horizon)} 전체 <b>{value(k, 100 * (mult - 1))}</b>
                </>
              )}{" "}
              · {origin[x.source]}
            </>
          ) : possible ? (
            "참고할 해가 하나뿐이에요. 선택하지 않으면 폭을 비워 둬요."
          ) : (
            "자료가 부족해요. 직접 정하거나 미정으로 두고 넘어갈 수 있어요."
          )}
          <span className="mt-1 block text-sm text-muted">{basisSummary(k, x)}</span>
        </Note>
        <div className="mt-2 flex flex-wrap gap-2">
          {possible && (
            <Btn onClick={() => act("accept", k)} className="min-h-10 px-4 text-sm">
              {value(k, x.example)} 사례 적용
            </Btn>
          )}
          <Btn variant="ghost" onClick={() => setEditing(editing === k ? "" : k)} className="min-h-10 px-4 text-sm">
            직접 수정
          </Btn>
          {(x.source === "manual" || x.source === "accepted") && (
            <Btn variant="ghost" onClick={() => act("clear", k)} className="min-h-10 px-4 text-sm">
              적용 취소
            </Btn>
          )}
        </div>
        {editing === k && (
          <form onSubmit={(e) => submitEdit(k, e)} className="mt-3 flex flex-wrap items-end gap-3 rounded-2xl bg-wash p-4">
            <label className="grid gap-1.5 text-sm font-medium text-ink-soft">
              {k === "sales"
                ? d.focus === "net"
                  ? "당기순이익 변화율 (%)"
                  : m.segment
                    ? "고른 사업의 매출 변화율 (%)"
                    : "매출 변화율 (%)"
                : "100원어치 팔 때 드는 비용 변화 (원)"}
              <input
                name="amount"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                defaultValue={m[k].rate ?? ""}
                required
                className="h-12 w-44 rounded-xl border border-line bg-paper px-3 text-base text-ink"
              />
            </label>
            <Btn type="submit" variant="primary">적용</Btn>
            <p className="w-full text-sm text-muted">
              {k === "sales"
                ? "5% 감소는 -5, 5% 증가는 5로 적어요."
                : `기준 비용은 ${fmt.nf(Q.ratio(Q.baseRow(c)), 2)}원이에요. 1원 감소는 -1, 1원 증가는 1로 적어요.`}{" "}
              직접 입력한 값으로 계산하고 처음 고른 답은 남겨 둬요.
            </p>
            {editError && <p role="alert" className="w-full text-sm text-up">{editError}</p>}
          </form>
        )}
        {proof(k, x)}
      </div>
    );
  }

  function note() {
    if (!d.answers[m.at]) return null;
    if (m.legacy && m.at === "price") return <Note>{names(c).volume}까지 답하면 전체 매출에 함께 반영해요.</Note>;
    if (m.legacy && m.at === "volume" && m.salesKey === "total") return <Note>두 답만으로 판단하기 어려워요. 다음 질문에서 전체 매출을 정해요.</Note>;
    const k = m.at === "cost" ? "cost" : "sales";
    return applied(k, m[k]);
  }

  function baseLine() {
    const e = c.estimate,
      r = Q.baseRow(c, d);
    if (d.horizon)
      return (
        <p className="mt-3 text-[0.95rem] leading-relaxed text-ink-soft">
          {H.reason(d.horizon)} {d.focus === "net" ? "당기순이익" : "매출"} <b className="text-ink">{fmt.krw(d.focus === "net" ? r[3] : r[1])}</b> ·{" "}
          {H.period(d.horizon)} 이후 2027년 말의 연간 수준을 비교해요.{" "}
          {d.horizon.receipts.map((v: string, n: number) => (
            <span key={v}>
              {" "}
              <Source href={g().FinoteLatest.link(v)}>{n ? "기준 연간 공시" : "공시 원문"}</Source>
            </span>
          ))}
        </p>
      );
    if (!e) return Q.hasSales(r) ? <p className="mt-3 text-ink-soft">{r[0]}년 매출은 <b className="text-ink">{fmt.krw(r[1])}</b>이었어요.</p> : null;
    return (
      <p className="mt-3 text-ink-soft">
        {e.label} 매출 <b className="text-ink">{fmt.krw(r[1])}</b> · {e.rule}이에요.{" "}
        <Source href={g().FinoteLatest.link(e.rcept)}>
          {e.report} ({e.filed} 공시)
        </Source>
      </p>
    );
  }

  // ───── 화면 ─────
  let content: ReactNode;
  const savedItem = savedOpen ? archive().find((x) => x.id === savedOpen) : null;

  if (savedItem) {
    content = <SavedResult c={c} x={savedItem} onClose={() => setSavedOpen(null)} />;
  } else if (!Q.hasSales(Q.baseRow(c, d))) {
    content = (
      <>
        <Title focusKey="nosales">{c.name}</Title>
        <p className="mt-3 text-ink-soft">저장된 매출은 아직 없어요. 평가법을 열어 내가 정한 숫자로 계산해 볼 수 있어요.</p>
        <div className="mt-6">
          <MethodsPicker c={c} mode="general" onOpen={onCalculator} />
        </div>
      </>
    );
  } else if (m.at === "intro") {
    content = (
      <>
        <Stepper step={1} />
        <Title focusKey="intro">{c.name} 시작하기</Title>
        <EngineHtml className="mt-5" html={evalGlobal("salesOverview")(c, true) + evalGlobal("introExpenseBar")(c, d, m)} />
        <p className="mt-4 text-sm text-muted">이 자료를 보고 내 생각을 정해요. 다음 화면에서는 질문에 답해요.</p>
        <Footer>
          <span />
          <Btn variant="primary" onClick={() => act("start")}>다음</Btn>
        </Footer>
      </>
    );
  } else if (m.at !== "result") {
    const a = d.answers[m.at];
    const p = profile[c.id] || profile.generic;
    const corporate = m.at === "sales" && m.horizon ? g().FinoteCompanyEvidence.questionProfile(c, d.focus ?? "sales") : null;
    const segments: any[] = corporate && !d.focus ? Q.segmentChoices(c, m.horizon) : [];
    const question = m.segment
      ? m.year + "년 말 기준, " + m.segment.name + " 매출은 지금보다 어떻게 달라질까요?"
      : corporate
        ? d.focus === "net"
          ? m.year + "년 말 기준, 이 회사가 비용과 세금을 낸 뒤 남길 돈은 지금보다 어떻게 달라질까요?"
          : d.focus === "hold"
            ? c.name + "은 어떤 실적부터 확인할까요?"
            : g().FinoteCompanyEvidence.title(c, m.year, true)
        : m.at === "cost"
          ? "100원어치를 팔 때 드는 비용은 어떻게 달라질까요?"
          : p[0];
    const help = m.segment
      ? "다른 사업 변화는 넣지 않아요. 이 사업의 연 변화율은 근거가 없으면 직접 정하거나 보류해요."
      : (corporate?.help ?? (m.at === "cost" ? p[4] : p[1]));
    const available: string[] = d.focus === "hold" ? ["defer", "skip"] : m.segment ? Q.choices.filter((x: string) => x !== "unsure") : m.horizon ? Q.choices : Q.choices.slice(0, 6);
    const main = available.filter((v) => !["unsure", "defer", "skip"].includes(v));
    const quiet = available.filter((v) => ["unsure", "defer", "skip"].includes(v));
    content = (
      <>
        <Stepper
          step={m.horizon ? 2 : 2}
          label={m.horizon ? (d.focus === "net" ? "순이익 가정" : d.focus === "hold" ? "실적 확인" : "매출 가정") : i + 1 + "번째 질문"}
        />
        <p className="mb-1 text-sm text-muted">{corporate?.label ?? names(c)[m.at]}</p>
        <Title focusKey={"ask-" + m.at}>{question}</Title>
        {m.at === "sales" && <BusinessLine c={c} />}
        {help && <p className="mt-2 text-[0.95rem] leading-relaxed text-muted">{help}</p>}
        {m.segment && (
          <p className="mt-3 text-ink-soft">
            {m.segment.end} · {m.segment.name} {fmt.krw(m.segment.base)} · <Source href={m.segment.url}>사업별 공시</Source>
          </p>
        )}
        {segments.length > 0 && (
          <Details summary="공시에 나온 사업 하나만 전망하기" open={!!m.segment}>
            <p>전체 매출 질문을 바꿔서 하나만 답해요. 다른 사업 매출은 유지해요.</p>
            <div className="flex flex-wrap gap-2">
              <Choice selected={!m.segment} onClick={() => act("segment", "")}>회사 전체 매출</Choice>
              {segments.map((x) => (
                <Choice key={x.key} selected={m.segment?.key === x.key} onClick={() => act("segment", x.key)}>
                  {x.name}
                </Choice>
              ))}
            </div>
          </Details>
        )}
        {!m.segment && (m.at === "sales" || m.at === "price") && baseLine()}
        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-5" role="group" aria-labelledby="q-title">
          {main.map((v, n) => (
            <Choice key={v} selected={a === v} onClick={() => act("pick", v)} className={n === 2 && main.length === 5 ? "col-span-2 sm:col-span-1" : ""}>
              {labels[v]}
            </Choice>
          ))}
        </div>
        {quiet.length > 0 && (
          <div className={`mt-2 grid gap-2 grid-cols-${Math.min(quiet.length, 3)}`}>
            {quiet.map((v) => (
              <Choice key={v} tone="quiet" selected={a === v} onClick={() => act("pick", v)}>
                {labels[v]}
              </Choice>
            ))}
          </div>
        )}
        {note()}
        <Footer>
          <Btn variant="ghost" onClick={() => act("back")}>이전</Btn>
          <Btn variant="primary" disabled={!a} onClick={() => act("next")}>다음</Btn>
        </Footer>
      </>
    );
  } else {
    const h = m.horizon;
    if (h && !reset && d.section === "methods") {
      const r = Q.forecast(c, m);
      content = (
        <>
          <Stepper step={4} />
          <Title focusKey="methods">어떤 기준으로 한 주의 가치를 볼까요?</Title>
          <p className="mt-3 text-[0.95rem] leading-relaxed text-muted">
            3단계 전망을 그대로 써서 계산해요. 카드를 누르면 그 방법이 무엇을 기준으로 한 주의 가치를 구하는지, 내 답이 어디에 들어가는지 보여 줘요.
          </p>
          <div className="mt-6">
            <MethodsPicker c={c} mode="general" onOpen={onCalculator} />
          </div>
          <Details summary="공시·업종 통계 참고">
            <EngineHtml html={g().forecastReferences(c)} />
          </Details>
          <Footer>
            <Btn variant="ghost" onClick={() => act("outlook")}>이전</Btn>
            {(Number.isFinite(r.sales) || ["defer", "skip"].includes(d.answers.sales) || d.focus === "hold") && (
              <Btn variant="primary" onClick={() => act("save")}>이 분석 저장</Btn>
            )}
          </Footer>
        </>
      );
    } else {
      content = <Result />;
    }
  }

  function Result() {
    const h = m.horizon;
    const cur = Q.baseRow(c, d),
      base = cur[0],
      r = Q.forecast(c, m, reset || undefined),
      orig = Q.forecast(c, m),
      split = h ? H.split(c, h) : null;
    const costLabel = split ? "매출원가" : "영업비용";
    const actualCost = split?.cost ?? cur[1] - cur[2];
    const nextCost = r.op !== null ? (split ? (r.sales * split.cost) / cur[1] : r.sales - r.op) : null;
    const forecastYear = m.year;
    const effect = (n: number) => (Math.abs(n) < 1e-8 ? "변화 없음" : fmt.cash(n, 2, true) + " 원");
    const driver = m.focus === "net" ? "당기순이익" : m.segment ? m.segment.name + " 매출" : "전체 매출";
    const missing =
      m.focus === "net"
        ? "금융사 공시 순이익에 답변을 적용했어요. 제조업처럼 원가율로 영업이익을 추정하지 않았어요."
        : m.financial
          ? "금융사의 비용을 일반 제조사 원가처럼 가정하지 않았어요."
          : !Q.hasCost(cur)
            ? "비용 자료로 이익을 추정하기 어려워 매출만 계산했어요."
            : m.sales.rate === null
              ? "매출 변화 폭을 정하면 계산할 수 있어요."
              : "100원당 비용 변화를 정하면 이익도 계산할 수 있어요.";
    const can = (k: string) => m.focus !== "net" && m[k].rate !== null && m[k].rate !== 0;
    const rows: [string, ReactNode, ReactNode][] = [
      [
        m.focus === "net" ? "공시 영업수익 · 유지 기준" : "매출",
        <SizeCell key="a" amount={cur[1]} base={cur[1]} />,
        m.focus === "net" ? <span key="b" className="text-muted">별도 전망 없음</span> : <SizeCell key="b" amount={r.sales} base={r.sales} />,
      ],
    ];
    const moneyLine = (v: number) => (Number.isFinite(v) ? fmt.krw(v) : "산출 안 함");
    if (m.focus === "net") rows.push(["당기순이익", <b key="a">{moneyLine(cur[3])}</b>, <b key="b">{moneyLine(r.forecastNet)}</b>]);
    if (Q.hasCost(cur) && !m.financial) {
      rows.push([costLabel, <SizeCell key="a" amount={actualCost} base={cur[1]} />, <SizeCell key="b" amount={nextCost} base={r.sales} />]);
      if (split)
        rows.push([
          "판매·관리비",
          <SizeCell key="a" amount={split.sga} base={cur[1]} />,
          <SizeCell key="b" amount={r.op !== null ? (r.sales * split.sga) / cur[1] : null} base={r.sales} />,
        ]);
      rows.push(["영업이익", <SizeCell key="a" amount={cur[2]} base={cur[1]} />, <SizeCell key="b" amount={r.op} base={r.sales} />]);
    }
    const explain =
      r.op === null
        ? missing
        : [
            Math.abs(r.salesEffect) < 1e-8 ? "" : `매출 변화로 ${fmt.krw(Math.abs(r.salesEffect))}${r.salesEffect > 0 ? " 더" : " 덜"} 남아요.`,
            Math.abs(r.costEffect) < 1e-8 ? "" : `100원당 비용이 ${r.costEffect < 0 ? "늘어" : "줄어"} ${fmt.krw(Math.abs(r.costEffect))}${r.costEffect > 0 ? " 더" : " 덜"} 남아요.`,
          ]
            .filter(Boolean)
            .join(" ") || "매출과 비용을 반영한 영업이익이 기준 연도와 같아요.";
    return (
      <>
        <Stepper step={h ? 3 : 3} label={(h ? "실적 전망" : "간단 분석") + ` · ${forecastYear}년${h ? " 말 연간 수준" : " 예상"}`} />
        <Title focusKey={"result-" + reset}>{reset ? title(reset) + "이 그대로라면?" : "내 답으로 본 " + c.name}</Title>
        {h && !reset && <ForecastHeadline c={c} override={{ d, m, r }} />}
        <div className="mt-5 overflow-x-auto rounded-2xl border border-line">
          <table className="w-full min-w-[30rem] border-collapse text-[0.95rem]">
            <thead>
              <tr className="border-b border-line bg-wash text-sm text-muted">
                <th scope="col" className="px-4 py-2.5 text-left font-medium">항목</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">
                  {h ? (h.kind === "ttm" ? "최근 4분기" : base + "년 공시") : c.estimate ? base + "년 추정" : base + "년 실적"}
                </th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">{forecastYear}년{h ? " 말" : " 예상"}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([name, a, b]) => (
                <tr key={name} className="border-b border-line-soft last:border-0">
                  <th scope="row" className="px-4 py-3 text-left font-medium text-ink-soft">{name}</th>
                  <td className="px-4 py-3 text-right">{a}</td>
                  <td className="px-4 py-3 text-right">{b}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-sm text-muted">
          금액 아래 %는 각 열의 매출 100원 기준이에요.{h ? " 연간 수준 전망으로, 달력연도 합계와는 달라요." : ""}
        </p>
        {r.sales > 0 && Number.isFinite(r.op) && !m.financial && (
          <p className="mt-1 text-sm text-muted">
            {split ? "공시의 원가와 판매·관리비 비중을 유지했어요." : reset === "cost" || m.cost.rate === 0 ? "전체 영업비용 비중을 유지했어요." : "직접 정한 전체 영업비용 비중을 적용했어요."}
          </p>
        )}
        {r.op !== null && (
          <p className="mt-4 rounded-2xl bg-wash px-4 py-3 text-ink">
            영업이익 변화 <strong>{effect(r.op - cur[2])}</strong>
            <span className="mt-1 block text-sm text-muted">{explain}</span>
          </p>
        )}
        {r.op === null && <Note tone="warn">{missing}</Note>}
        {reset ? (
          <>
            <p className="mt-3 text-ink-soft">
              {r.op !== null ? `처음 예상과 비교한 영업이익 차이 ${effect(r.op - orig.op)}` : `처음 예상과 비교한 매출 차이 ${effect(r.sales - orig.sales)}`}
            </p>
            <Btn className="mt-3" onClick={() => setReset("")}>원래 예상으로 돌아가기</Btn>
          </>
        ) : (
          <div className="mt-4 flex flex-wrap gap-2">
            {can("sales") && <Btn onClick={() => setReset("sales")} className="min-h-10 px-4 text-sm">매출이 그대로라면?</Btn>}
            {r.op !== null && can("cost") && <Btn onClick={() => setReset("cost")} className="min-h-10 px-4 text-sm">비용 비중이 그대로라면?</Btn>}
          </div>
        )}
        <Details summary="매출과 비용에 사용한 가정">
          <h2 className="font-bold text-ink">내 답{reset ? " · 원래 예상" : ""}</h2>
          <div className="flex flex-wrap gap-2">
            {m.seq.map((k: string) => (
              <button
                key={k}
                type="button"
                onClick={() => act("go", k)}
                className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line bg-paper px-4 text-sm hover:border-blue/50"
              >
                <span className="text-muted">{k === "sales" ? driver : names(c)[k]}</span>
                <b className="text-ink">{short[d.answers[k]]}</b>
                <span className="sr-only">답 바꾸기</span>
              </button>
            ))}
          </div>
          <h2 className="pt-2 font-bold text-ink">적용한 값{reset ? " · 원래 예상" : ""}</h2>
          <p>
            <b className="text-ink">{driver}</b> {value("sales", m.sales.rate)} · {origin[m.sales.source]}
          </p>
          {m.seq.includes("cost") && (
            <p>
              <b className="text-ink">{title("cost")}</b> {value("cost", m.cost.rate)} · {origin[m.cost.source]}
            </p>
          )}
        </Details>
        {!h && (
          <div className="mt-6">
            <MethodsPicker c={c} mode="general" onOpen={onCalculator} />
          </div>
        )}
        <p className="mt-4 text-sm text-muted">답을 누르면 바꿀 수 있어요. 표시는 반올림한 값이에요.</p>
        <Footer>
          {h && !reset ? (
            <>
              <Btn variant="ghost" onClick={() => act("go", "sales")}>이전</Btn>
              <Btn variant="primary" onClick={() => act("methods")}>다음</Btn>
            </>
          ) : (
            <>
              <span />
              {!h && !reset && Number.isFinite(r.sales) && <Btn variant="primary" onClick={() => act("save")}>이 분석 저장</Btn>}
            </>
          )}
        </Footer>
      </>
    );
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <Btn variant="primary" onClick={fresh}>새 분석</Btn>
        <Btn onClick={() => setListOpen((v) => !v)}>저장한 분석 열기{archive().length ? ` (${archive().length})` : ""}</Btn>
      </div>
      {listOpen && (
        <Card className="mb-4">
          <h2 className="text-lg font-bold text-ink">{c.name} · 저장한 분석</h2>
          {archive().length ? (
            <ul className="mt-3 divide-y divide-line">
              {archive().map((x, n) => (
                <li key={x.id}>
                  <button
                    type="button"
                    className="flex w-full flex-wrap items-baseline justify-between gap-2 py-3 text-left hover:bg-wash/70"
                    onClick={() => {
                      setListOpen(false);
                      setSavedOpen(x.id);
                    }}
                  >
                    <b className="text-ink">
                      분석 {archive().length - n} · {Number.isFinite(x.result.sales) ? fmt.krw(x.result.sales) : "산출 안 함"}
                    </b>
                    <small className="text-muted">
                      {new Date(x.time).toLocaleString("ko-KR")}
                      {x.previous ? " · 이전 결과 보관" : ""}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-muted">저장한 분석이 없어요. 결과에서 저장할 수 있어요.</p>
          )}
        </Card>
      )}
      <Card>{content}</Card>
      {ask && <Confirm {...ask} onClose={() => setAsk(null)} />}
    </>
  );
}

// 저장한 분석 하나를 보여 준다. 기존 openSaved와 같은 값을 쓴다.
function SavedResult({ c, x, onClose }: { c: any; x: any; onClose: () => void }) {
  const Q = g().FinoteQuestions;
  const a = x.result;
  const rate = (v: number, u: string) => (Number.isFinite(v) ? fmt.signed(v, 2, u) : "미정");
  const scope = x.draft.segment?.name ? x.draft.segment.name + " 매출 변화율" : x.draft.focus === "net" ? "당기순이익 변화율" : "매출 변화율";
  const moneyLine = (v: number) => (Number.isFinite(v) ? fmt.krw(v) : "산출 안 함");
  const old = g().FinoteScenarioBook.oldBasis(Q, c, x.draft);
  return (
    <>
      <p className="text-sm font-semibold text-blue">{c.name} · 저장한 분석</p>
      <Title focusKey={"saved-" + x.id}>{new Date(x.time).toLocaleString("ko-KR")}</Title>
      <p className="mt-3 text-sm text-muted">
        {x.draft.horizon
          ? g().FinoteForecastHorizon.reason(x.draft.horizon) + " · " + a.year + "년 말 연간 수준."
          : a.base + "년 " + (a.estimated ? "추정" : "실적") + " 기준 · " + a.year + "년 예상."}{" "}
        저장한 시점의 값이에요.
      </p>
      <dl className="mt-5 grid gap-3 sm:grid-cols-2">
        {[
          ["예상 매출", moneyLine(a.sales)],
          ["예상 영업이익", moneyLine(a.op)],
          [scope, rate(a.growth, "%")],
          ["100원당 비용 변화", rate(a.cost, "원")],
          ...(a.forward ? [["예상 당기순이익", moneyLine(a.forward.ni)], ["예상 기말 지배주주 순자산", moneyLine(a.forward.book)]] : []),
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-line px-4 py-3">
            <dt className="text-sm text-muted">{k}</dt>
            <dd className="mt-1 text-xl font-bold text-ink tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      {a.forward?.assumption && <p className="mt-3 text-sm text-muted">{a.forward.assumption}</p>}
      {old && <p className="mt-3 text-sm text-muted">이전 기준으로 저장한 분석이에요.</p>}
      {a.receipt && (
        <p className="mt-3">
          <Source href={g().FinoteLatest.link(a.receipt)}>저장한 DART 원문</Source>
        </p>
      )}
      <Footer>
        <Btn variant="ghost" onClick={onClose}>작성 중인 분석으로</Btn>
      </Footer>
    </>
  );
}
