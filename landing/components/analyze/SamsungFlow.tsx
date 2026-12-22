"use client";
// 삼성전자 간단분석(회사 소개 → 매출 가정 → 실적 전망 → 평가법 → 리포트).
// 기존 simple/samsung-view.js의 samsungFlow와 같은 상태(state.samsung)와 같은 계산(SamsungSimple)을 쓴다.
import { useState, type FormEvent } from "react";
import { evalGlobal, fmt, g, notify, save, state } from "@/lib/engine";
import { BusinessLine, CompareTable, ForecastHeadline } from "./Forecast";
import { MethodsPicker } from "./Methods";
import { Btn, Card, Choice, Details, Footer, Note, Source, Stepper, Title } from "./ui";
import { Confirm, ReportView, type ReportBlock } from "./Report";

/* eslint-disable @typescript-eslint/no-explicit-any */

const LABELS = ["많이 줄어들 것 같아요", "조금 줄어들 것 같아요", "비슷할 것 같아요", "조금 늘어날 것 같아요", "많이 늘어날 것 같아요"];
// 저장 버튼을 누른 시각.
const stamp = () => Date.now();
const growthLabel = "2027년 말 기준 연간 매출 수준";
const period = "2025-10-01~2026-09-30 연결 실적";

function engine() {
  const S = g().SamsungSimple;
  const companies = evalGlobal("companies");
  const company = companies.find((c: any) => c.id === "ss");
  const f = S.baseline(company, evalGlobal("FinoteLatestData").companies.ss);
  return { S, company, f, V: S.horizonVersion, filing: S.filing };
}

export default function SamsungFlow({ onCalculator }: { onCalculator: () => void }) {
  const { S, company, f, V, filing } = engine();
  // 리포트 미리보기에 찍는 작성 시각. 화면을 다시 그려도 바뀌지 않게 처음 한 번만 정한다.
  const [now] = useState(() => Date.now());
  const [ask, setAsk] = useState<null | { title: string; body: string; ok: () => void }>(null);
  const [formError, setFormError] = useState("");

  const saved = (): any[] => state().samsung?.saved ?? [];
  const open = () => saved()[state().samsung?.open];
  const current = () => state().samsung?.draft;
  const modern = () => (open() ? open().version === V : !!current()?.horizon || !current());
  const fresh = () => ({
    ...S.initial(),
    methods: [],
    horizon: { version: V, receipt: f.receipt, costRate: null, commonRatio: null, shares: null },
  });
  const getDraft = () => (current()?.horizon ? current() : fresh());

  function update(d: any, index: number | null = null, newSaved = saved(), message?: string, move = true) {
    const previous = state().samsung;
    state().samsung = { draft: d, saved: newSaved, open: index };
    if (!save(message)) {
      state().samsung = previous;
      return;
    }
    notify();
    if (move) window.scrollTo(0, 0);
  }
  const answer = (kind: string, value: number | null, source: string) => ({ kind, value, source });

  const money = (x: number | null | undefined) => (x == null ? "자료 부족" : fmt.krw(x));
  const pct = (n: number) => (Number.isFinite(n) ? fmt.nf(n, 5) + "%" : "자료 부족");
  const basisText = () =>
    `실적 기준일 ${f.end ?? "미확인"} · 공시일 ${f.filed ?? "미확인"} · 앱 자료 반영일 ${evalGlobal("FinoteLatestData").built ?? "미확인"}`;
  const sourceLinks = (
    <>
      <Source href={filing.quarter}>2026년 3분기 연결 공시</Source> · <Source href={filing.annual}>2025년 연결 연간 공시</Source>
    </>
  );

  function go(value: string) {
    const d = structuredClone(getDraft());
    if (value === "sales" && d.horizon.receipt !== f.receipt)
      return setAsk({
        title: "공시 기준 변경",
        body: "새 공시 기준으로 연 성장률을 다시 정해 주세요.",
        ok: () => update({ ...fresh(), at: "sales" }),
      });
    if (value === "sales" && ["forecast", "result"].includes(d.at)) return update({ ...d, at: value, edit: d.at });
    delete d.edit;
    update({ ...d, at: value });
  }

  function pick(i: number) {
    const d = structuredClone(getDraft());
    const sizes = S.magnitudes(f.history ?? []);
    if (i !== 2 && !sizes) return;
    delete d.horizon.deferSales;
    d.answers.sales =
      i === 2
        ? answer("same", 0, "사용자 선택 · 비슷함")
        : answer("proposal", [-sizes.large, -sizes.small, 0, sizes.small, sizes.large][i], `앱 제안 선택 · 확정 연간 매출 변화 ${sizes.count}건`);
    update(d, null, saved(), undefined, false);
  }

  function uncertain(value: "unsure" | "skip") {
    const d = structuredClone(getDraft());
    d.horizon.deferSales = true;
    d.answers.sales = answer(value, null, (value === "skip" ? "건너뜀" : "잘 모르겠어요") + " · 변화율 미정");
    update(d, null, saved(), undefined, false);
  }

  function submit(kind: "sales" | "cost", e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const d = structuredClone(getDraft());
    const read = (k: string) => {
      const field = form.elements.namedItem(k) as HTMLInputElement;
      return !field.validity.valid ? NaN : field.value === "" ? null : Number(field.value);
    };
    const error = () => setFormError("입력 값과 범위를 확인해 주세요.");
    if (kind === "sales") {
      const n = read("sales");
      if (!S.inputOK("sales", n)) return error();
      delete d.horizon.deferSales;
      d.answers.sales = answer("manual", n, "사용자 직접 입력");
    } else {
      const n = read("costRate");
      if (n !== null && (!Number.isFinite(n) || n < 0 || n > 100)) return error();
      d.horizon.costRate = n;
    }
    setFormError("");
    update(d);
  }

  function sections(d: any, x: any, time: number): ReportBlock[] {
    const project = g().currentProjection(company, { d, r: x })?.model;
    const nf = fmt.nf;
    return [
      ["기업과 작성 기준", `삼성전자 (005930) · ${new Date(time).toLocaleDateString("ko-KR")}`, basisText()],
      ["핵심 전망", x.hold || `${growthLabel} ${money(x.sales)} · 영업이익 ${money(x.op)}`],
      ...(project
        ? [
            [
              "같은 전망의 순이익과 순자산",
              ...(Number.isFinite(project.ni) ? ["예상 당기순이익 " + money(project.ni) + ". " + project.netRule] : []),
              ...(project.book ? ["예상 지배주주 순자산 " + money(project.book.parent) + ". " + project.bookRule + " " + project.payoutRule] : []),
            ] as ReportBlock,
          ]
        : []),
      ["공시 실적", `${period} · 매출 ${money(f.sales)} · 매출원가 ${money(f.cost)} · 판관비 ${money(f.selling)} · 영업이익 ${money(f.op)}`],
      [
        "매출과 비용 가정",
        ...(x.hold
          ? []
          : [
              `${d.answers.sales?.source ?? "앱 기본값"} · 연 성장률 ${pct(x.annual)} → ${f.months}개월 적용 배율 ${nf(x.multiplier, 9)} → ${growthLabel} ${money(x.sales)}`,
              `${d.horizon.costRate === null ? "앱 기본값 · 공시 원가율" : "사용자 선택 · 원가율"} ${pct(x.costRate)} → 매출원가 ${money(x.cost)}`,
              `앱 기본값 · 판관비 전체에 연 물가 ${pct(S.inflation)}를 한 번 적용 → ${money(x.selling)}. 매출에서 원가와 판관비를 빼면 영업이익 ${money(x.op)}.`,
            ]),
      ],
      [
        "평가에 쓸 수 있는 한 주의 이익",
        ...(Number.isFinite(project?.eps)
          ? [
              "이 전망에서 계산한 보통주 기본 EPS " + nf(project.eps, 2) + "원/주. " + project.sharesRule,
              ...evalGlobal("projectionNetLines")(project)
                .map((r: any) => r[3])
                .filter(Boolean),
            ]
          : ["같은 기간의 보통주 지분과 주식 수를 맞춘 수치가 있을 때만 EPS를 표시해요."]),
        "이 저장본은 실적 전망이에요. 평가법을 열어 계산한 값은 그 기법의 리포트를 따로 저장할 수 있어요.",
      ],
      ["다음에 확인할 사항", "가격과 제품 구성이 달라지면 실제 원가율도 달라질 수 있어요. 2026년 4분기 정기공시와 2027년 실제 비용을 확인하세요."],
      [
        "출처와 작성 원칙",
        filing.quarter,
        filing.annual,
        "2026년 4분기는 공란으로 두었어요. 2027년 말 수준은 2027년 달력 연도 합계와 구분합니다. 투자 권유가 아닙니다.",
        d.memo,
      ],
    ];
  }

  function saveReport() {
    const d = structuredClone(getDraft());
    const result = S.calculateHorizon(f, d);
    const time = stamp();
    const blocks = sections(d, result, time);
    const model = g().currentProjection(company, { d, r: result })?.model;
    const record = {
      version: V,
      time,
      renderAs: "text",
      draft: d,
      result: { ...result, eps: model?.eps ?? null, forward: evalGlobal("freezeProjection")(model), valuation: [], industryPer: null },
      inputs: f,
      sources: filing,
      sections: blocks,
      text: blocks.flat().join("\n"),
    };
    update(d, 0, [record, ...saved()], "리포트를 저장했어요.");
  }

  function startNew() {
    const prior = current();
    const inProgress =
      prior && prior.at !== "start" && Object.keys(prior.answers).length && !saved().some((x) => JSON.stringify(x.draft) === JSON.stringify(prior));
    const start = () => update({ ...fresh(), at: "start" });
    if (inProgress)
      return setAsk({ title: "새 분석을 시작할까요?", body: "저장하지 않은 초안은 초기화돼요. 저장한 리포트는 그대로 남아요.", ok: start });
    start();
  }

  function revise(snap: any) {
    const copy = () => update({ ...structuredClone(snap.draft), at: "result" });
    if (current()?.at === "report") return copy();
    setAsk({ title: "저장한 가정으로 분석", body: "작성 중인 초안을 불러온 가정으로 교체해요.", ok: copy });
  }

  const [listOpen, setListOpen] = useState(false);

  const d = getDraft();
  const snap = open();

  const shelf = (
    <div className="mb-4 flex flex-wrap gap-2">
      <Btn variant="primary" onClick={startNew}>새 분석</Btn>
      <Btn onClick={() => setListOpen((v) => !v)}>
        저장한 분석 열기{saved().length ? ` (${saved().length})` : ""}
      </Btn>
      {snap && <Btn onClick={() => update(getDraft(), null)}>작성 중인 분석 이어하기</Btn>}
    </div>
  );

  const savedList = listOpen && (
    <Card className="mb-4">
      <h2 className="text-lg font-bold text-ink">삼성전자 · 저장한 분석</h2>
      {saved().length ? (
        <ul className="mt-3 divide-y divide-line">
          {saved().map((x, i) => (
            <li key={x.time ?? i}>
              <button
                type="button"
                className="flex w-full flex-wrap items-baseline justify-between gap-2 py-3 text-left hover:bg-wash/70"
                onClick={() => {
                  setListOpen(false);
                  if (x.version !== V) return;
                  update(getDraft(), i);
                }}
              >
                <b className="text-ink">
                  분석 {saved().length - i} · {Number.isFinite(x.result?.sales) ? money(x.result.sales) : "추정 보류"}
                </b>
                <small className="text-muted">
                  {new Date(x.time).toLocaleString("ko-KR")}
                  {x.version !== V ? " · 이전 버전 기록이라 여기서는 열 수 없어요" : ""}
                </small>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-muted">저장한 분석이 없어요. 4단계에서 리포트를 저장할 수 있어요.</p>
      )}
    </Card>
  );

  let body: React.ReactNode;
  if (!modern()) {
    body = (
      <>
        <Title focusKey="legacy">이전 방식으로 만든 분석이에요</Title>
        <p className="mt-3 text-ink-soft">
          예전 질문 방식으로 작성한 초안이라 새 화면에서는 이어서 고칠 수 없어요. 저장한 기록은 그대로 남아 있어요. 새 분석을 시작해 주세요.
        </p>
        <Footer>
          <span />
          <Btn variant="primary" onClick={startNew}>새 분석 시작</Btn>
        </Footer>
      </>
    );
  } else if (snap) {
    const blocks: ReportBlock[] = snap.sections;
    body = (
      <ReportView
        title="삼성전자 리포트"
        blocks={blocks}
        table={tableRows(snap.inputs, snap.result)}
        actions={
          snap.inputs?.receipt === f.receipt ? (
            <Btn variant="primary" onClick={() => revise(snap)}>가정 바꾸기</Btn>
          ) : null
        }
        text={snap.text}
      />
    );
  } else if (d.at === "start") {
    body = (
      <>
        <Stepper step={1} />
        <Title focusKey="start">삼성전자는 어떻게 돈을 버나요?</Title>
        <Composition f={f} filing={filing} />
        <Footer>
          <span />
          <Btn variant="primary" onClick={() => go("sales")}>다음</Btn>
        </Footer>
        <Details summary="공시 기준과 출처">
          <p>{basisText()}</p>
          <p>원형은 내부거래를 빼기 전 네 부문의 합계를 기준으로 그렸어요. 부문 합계와 연결 매출은 달라요. 매출 100원 막대는 최근 네 분기 연결 실적이에요.</p>
          <p>{sourceLinks}</p>
        </Details>
      </>
    );
  } else if (d.at === "sales") {
    const steps = S.magnitudes(f.history ?? []);
    const a = d.answers.sales;
    const proposed = (i: number) =>
      i === 2 ? a?.kind === "same" : a?.kind === "proposal" && a.value === [-steps?.large, -steps?.small, 0, steps?.small, steps?.large][i];
    const x = a ? S.calculateHorizon(f, d) : null;
    const why = !a
      ? ""
      : a.kind === "manual"
        ? "직접 정한 연간 변화율이에요."
        : a.kind === "same"
          ? "비슷하다는 답은 변화가 없는 것으로 계산해요."
          : a.kind === "skip" || a.kind === "unsure"
            ? "숫자가 정해지지 않아 매출이 그대로라고 놓았어요. 과거에 0%였다는 뜻은 아니에요."
            : "2021~2025년 공시 매출의 해마다 달라진 폭을 작은 쪽과 큰 쪽으로 나눠, 선택한 쪽의 가운데 폭을 참고했어요.";
    const sample = (f.history || []).map((n: number, i: number) => 2022 + i + "년 " + fmt.signed(n, 2)).join(" · ");
    body = (
      <>
        <Stepper step={2} />
        <Title focusKey="sales">{g().FinoteCompanyEvidence.title(company, Number(f.target.slice(0, 4)), true)}</Title>
        <BusinessLine c={company} />
        <p className="mt-2 text-[0.95rem] leading-relaxed text-muted">
          {g().FinoteCompanyEvidence.definition} {f.end ?? "기준일 미확인"}부터 {f.target}까지{f.months ? ` ${f.months}개월` : ""}이에요.
        </p>
        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-5" role="group" aria-labelledby="q-title">
          {LABELS.map((k, i) =>
            steps || i === 2 ? (
              <Choice key={k} selected={proposed(i)} onClick={() => pick(i)} className={i === 2 ? "col-span-2 sm:col-span-1" : ""}>
                {k}
              </Choice>
            ) : null,
          )}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Choice tone="quiet" selected={a?.kind === "unsure"} onClick={() => uncertain("unsure")}>잘 모르겠어요</Choice>
          <Choice tone="quiet" selected={a?.kind === "skip"} onClick={() => uncertain("skip")}>건너뛰기</Choice>
        </div>
        {x &&
          (x.hold ? (
            <Note tone="warn">{x.hold}</Note>
          ) : (
            <Note>
              1년에 <b>{fmt.signed(x.annual, 4)}</b> · {f.months}개월 전체 <b>{fmt.signed((x.multiplier - 1) * 100, 4)}</b>
              <span className="mt-1 block text-sm text-muted">{why}</span>
            </Note>
          ))}
        {x && !x.hold && (
          <Details summary="적용한 값과 출처">
            <p>{f.months}개월 변화 = (1 + 연 변화율) ^ ({f.months} ÷ 12) − 1이에요.</p>
            {a.kind === "proposal" && sample && <p>공시 매출의 연간 변화: {sample}. 변화폭의 절댓값을 쓰며 제안 범위는 최대 30%로 제한해요.</p>}
            <p>
              {sourceLinks}
              {company.sources.slice(0, 2).map(([t, u]: [string, string]) => (
                <span key={u}> · <Source href={u}>{t}</Source></span>
              ))}
            </p>
          </Details>
        )}
        <Details summary="직접 정할래요">
          <form onSubmit={(e) => submit("sales", e)} className="flex flex-wrap items-end gap-3">
            <label className="grid gap-1.5 text-sm font-medium text-ink-soft">
              1년에 몇 %씩 달라질까요?
              <input
                name="sales"
                type="number"
                step="any"
                defaultValue={a?.kind === "manual" ? a.value : ""}
                className="h-12 w-44 rounded-xl border border-line bg-paper px-3 text-base text-ink"
              />
            </label>
            <Btn type="submit">적용</Btn>
            {formError && <p role="alert" className="w-full text-sm text-up">{formError}</p>}
          </form>
        </Details>
        <Footer>
          <Btn variant="ghost" onClick={() => go("start")}>이전</Btn>
          {a && <Btn variant="primary" onClick={() => go(d.edit || "forecast")}>다음</Btn>}
        </Footer>
      </>
    );
  } else {
    const x = S.calculateHorizon(f, d);
    if (d.at === "report") {
      const blocks = sections(d, x, now);
      body = (
        <ReportView
          title="삼성전자 리포트"
          blocks={blocks}
          table={tableRows(f, x)}
          memo={{
            value: d.memo ?? "",
            onChange: (v) => {
              const n = structuredClone(getDraft());
              n.memo = v;
              state().samsung = { ...state().samsung, draft: n };
              evalGlobal("quietSave")();
            },
          }}
          actions={
            <>
              <Btn variant="ghost" onClick={() => go("result")}>이전</Btn>
              <Btn variant="primary" onClick={saveReport}>리포트 저장</Btn>
            </>
          }
          text={blocks.flat().filter(Boolean).join("\n")}
        />
      );
    } else if (d.at === "result") {
      body = (
        <>
          <Stepper step={4} />
          <Title focusKey="result">어떤 기준으로 한 주의 가치를 볼까요?</Title>
          <p className="mt-3 text-[0.95rem] leading-relaxed text-muted">
            3단계 전망을 그대로 써서 계산해요. 카드를 누르면 그 방법이 무엇을 기준으로 한 주의 가치를 구하는지, 내 답이 어디에 들어가는지 보여 줘요.
          </p>
          <div className="mt-6">
            <MethodsPicker c={company} mode="samsung" onOpen={onCalculator} />
          </div>
          {typeof g().forecastReferences === "function" && (
            <Details summary="업종과 공시 자료">
              <div className="engine engine-inline" dangerouslySetInnerHTML={{ __html: g().forecastReferences(company) }} />
            </Details>
          )}
          <Footer>
            <Btn variant="ghost" onClick={() => go("forecast")}>이전</Btn>
            <span className="flex flex-wrap gap-2">
              <Btn onClick={() => go("report")}>리포트 보기</Btn>
              <Btn variant="primary" onClick={saveReport}>이 분석 저장</Btn>
            </span>
          </Footer>
        </>
      );
    } else {
      body = (
        <>
          <Stepper step={3} />
          <Title focusKey="forecast">실적 전망</Title>
          <ForecastHeadline c={company} override={{ d, r: x }} />
          {x.hold ? (
            <>
              <Note tone="warn">{x.hold}</Note>
              <p className="mt-3 text-ink-soft">확인된 누적 매출 {money(f.quarterSales)}</p>
            </>
          ) : (
            <>
              <CompareTable caption="매출 100원 기준 · 금액과 비율" heads={["최근 4분기 실적", "2027년 말 전망"]} rows={tableRows(f, x)} />
              <p className="mt-3 text-sm leading-relaxed text-muted">
                {d.horizon.costRate === null ? "원가율은 최근 4분기와 같다고 봤어요." : "직접 정한 원가율을 적용했어요."} 2027년 말의 연간 수준으로, 1~12월 합계와는 달라요.
              </p>
              <Details summary="원가율을 바꿔 보기">
                <p>
                  {period} 원가율 {pct((100 * f.cost) / f.sales)} · 적용 {pct(x.costRate)}. 가격이나 제품 구성이 바뀌면 실제 원가율도 달라져요.
                </p>
                <form onSubmit={(e) => submit("cost", e)} className="flex flex-wrap items-end gap-3">
                  <label className="grid gap-1.5 text-sm font-medium text-ink-soft">
                    매출원가율 (%)
                    <input
                      name="costRate"
                      type="number"
                      step="any"
                      defaultValue={d.horizon.costRate ?? ""}
                      className="h-12 w-44 rounded-xl border border-line bg-paper px-3 text-base text-ink"
                    />
                  </label>
                  <Btn type="submit">적용</Btn>
                  {formError && <p role="alert" className="w-full text-sm text-up">{formError}</p>}
                </form>
                <p className="text-sm text-muted">빈칸이면 공시 원가율을 사용해요.</p>
              </Details>
            </>
          )}
          <Footer>
            <Btn variant="ghost" onClick={() => go("sales")}>이전</Btn>
            <Btn variant="primary" onClick={() => go("result")}>다음</Btn>
          </Footer>
        </>
      );
    }
  }

  return (
    <>
      {shelf}
      {savedList}
      <Card>{body}</Card>
      {ask && <Confirm {...ask} onClose={() => setAsk(null)} />}
    </>
  );
}

function tableRows(base: any, x: any) {
  if (!base || !x || x.hold) return [];
  return [
    ["매출", "sales"],
    ["매출원가", "cost"],
    ["판매·관리비", "selling"],
    ["영업이익", "op"],
  ].map(([name, k]) => ({ name, a: [base[k], base.sales] as [number, number], b: [x[k], x.sales] as [number, number] }));
}

// 1단계 그림: 사업부별 매출 원형과 매출 100원 막대.
function Composition({ f, filing }: { f: any; filing: any }) {
  const money = (x: number) => fmt.krw(x);
  const nf = fmt.nf;
  const hundred = f.sales > 0 && (
    <section className="rounded-2xl bg-wash p-4 sm:p-5">
      <h2 className="text-base font-bold text-ink">매출 100원 중</h2>
      <p className="text-sm text-muted">2025년 10월~2026년 9월 · 최근 4개 분기 연결</p>
      <div className="mt-4 flex h-4 overflow-hidden rounded-full" aria-hidden="true">
        {[f.cost, f.selling, f.op].map((v: number, i: number) => (
          <i key={i} className={["bg-blue", "bg-blue/35", "bg-[#0bb49b]"][i]} style={{ width: `${(100 * v) / f.sales}%` }} />
        ))}
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
        {[
          ["매출원가", f.cost, "bg-blue"],
          ["판관비", f.selling, "bg-blue/35"],
          ["영업이익", f.op, "bg-[#0bb49b]"],
        ].map(([name, v, color]) => (
          <div key={name as string}>
            <dt className="flex items-center gap-1.5 text-muted">
              <i className={`size-2.5 rounded-full ${color}`} aria-hidden="true" />
              {name}
            </dt>
            <dd className="mt-0.5 text-lg font-bold text-ink tabular-nums">{nf((100 * (v as number)) / f.sales, 1)}원</dd>
          </div>
        ))}
      </dl>
    </section>
  );
  if (f.receipt !== filing.current) return <div className="mt-5">{hundred || <p>확인된 누적 매출 {money(f.quarterSales)}</p>}</div>;
  const labels = ["모바일·가전 DX", "반도체 DS", "디스플레이 SDC", "하만"];
  const amounts: number[] = filing.segments.slice(0, 4);
  const total = amounts.reduce((a, b) => a + b, 0);
  const adjustment = filing.segments[4];
  const ok = total > 0 && amounts.every((n) => Number.isFinite(n) && n >= 0) && Number.isFinite(adjustment);
  const colors = ["#8fb0fb", "#2459e7", "#9b7bea", "#f59e0b"];
  const parts = amounts
    .map((value, i) => ({ label: labels[i], value, share: (100 * value) / total, index: i }))
    .sort((a, b) => b.value - a.value);
  const offsets = parts.map((_, i) => parts.slice(0, i).reduce((a, p) => a + p.share, 0));
  return (
    <div className="mt-5 grid items-start gap-4 lg:grid-cols-2">
      {ok && (
        <section className="rounded-2xl bg-wash p-4 sm:p-5">
          <h2 className="text-base font-bold text-ink">사업부별 매출 구성</h2>
          <p className="text-sm text-muted">2026년 1~3분기 · 내부거래 조정 전</p>
          <div className="mt-4 flex flex-wrap items-center gap-5">
            <div className="relative size-36 shrink-0">
              <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden="true">
                {parts.map(({ share, index }, n) => (
                    <circle
                      key={index}
                      cx="60"
                      cy="60"
                      r="49"
                      pathLength={100}
                      fill="none"
                      stroke={colors[index]}
                      strokeWidth="21"
                      strokeDasharray={`${share} ${100 - share}`}
                      strokeDashoffset={-offsets[n]}
                    />
                ))}
              </svg>
              <span className="absolute inset-0 grid place-content-center text-center text-xs text-muted">
                부문 합계
                <b className="text-sm text-ink">{money(total)}</b>
              </span>
            </div>
            <ul className="min-w-40 flex-1 space-y-1.5 text-sm">
              {parts.map(({ label, share, index }) => (
                <li key={label} className="flex items-center gap-2 text-ink-soft">
                  <i className="size-2.5 rounded-full" style={{ background: colors[index] }} aria-hidden="true" />
                  {label}
                  <b className="ml-auto tabular-nums text-ink">{nf(share, 1)}%</b>
                </li>
              ))}
            </ul>
          </div>
          <p className="mt-4 flex flex-wrap justify-between gap-2 border-t border-line pt-3 text-sm">
            <span className="text-muted">내부거래 조정 등 {money(adjustment)}</span>
            <b className="text-ink">연결 매출 {money(total + adjustment)}</b>
          </p>
        </section>
      )}
      {hundred}
    </div>
  );
}

// 제품별 분석의 회사 소개. 계산 코드 대신 빌드할 때 저장한 값(engine/overview)을 받는다.
export function SamsungOverview({ f, filing }: { f: any; filing: any }) {
  return <Composition f={f} filing={filing} />;
}
