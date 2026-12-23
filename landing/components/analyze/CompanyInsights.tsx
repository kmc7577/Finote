"use client";

import { useEffect, useState } from "react";
import { ENGINE_BASE, fmt } from "@/lib/engine";
import styles from "./CompanyInsights.module.css";

type Year = [year: number, revenue: number, operating: number, net: number]; // 억 원
type History = {
  code: string;
  name: string;
  scope: "CFS" | "OFS";
  date: string;
  revenue: string;
  rows: Year[];
  breakdown: {period:string; scope:string; url:string; kind:string; total:number; rows:{name:string;amount:number;ratio:number}[]} | null;
  sector: { name: string; opm: number; date: string } | null;
};

function change(now: number, before: number) {
  if (now === before) return "변화 없음";
  if (now > 0 && before < 0) return "흑자 전환";
  if (now < 0 && before > 0) return "적자 전환";
  if (before < 0 && now < 0) return now > before ? "적자 축소" : "적자 확대";
  if (before === 0 || now === 0) return fmt.cash(now - before, 2, true) + " 원";
  const pct = 100 * (now - before) / before;
  if (Math.abs(pct) < 0.05) return "0.1% 미만 " + (pct > 0 ? "증가" : "감소");
  return fmt.signed(pct);
}

function perHundred(rate: number) {
  const amount = Math.abs(rate);
  return amount > 0 && amount < 0.05 ? "0.1원 미만" : fmt.nf(amount, 1) + "원";
}

function Composition({data}:{data:History}){
  const mix=data.breakdown;
  if(!mix || data.code==="005930") return null;
  const swatches=["#2459e7","#638ff9","#8a77d3","#239d95","#bc8113","#8797b4"];
  const rows=mix.rows.slice(0,5);
  if (mix.rows.length>5) rows.push({name:"나머지 "+(mix.rows.length-5)+"개 항목",amount:mix.rows.slice(5).reduce((n,x)=>n+x.amount,0),ratio:mix.rows.slice(5).reduce((n,x)=>n+x.ratio,0)});
  return <section className="mb-8 rounded-3xl bg-wash p-5 sm:p-6">
    <h2 className="text-xl font-bold">{mix.kind==="reported-geography"?"지역별 ":""}{data.revenue} 구성</h2>
    <p className="mt-1 text-sm text-muted">{mix.period} · {mix.scope} 합계 {fmt.krw(mix.total)}</p>
    <div className="flex h-5 my-4 overflow-hidden rounded-full" aria-hidden="true">
      {rows.map((row,i)=><span key={i} style={{width:row.ratio+"%",backgroundColor:swatches[i]}}/>)}
    </div>
    {rows.map((row,i)=><div className="flex flex-wrap gap-x-3 gap-y-1 items-baseline py-1.5" key={i}>
      <span className="flex-1 min-w-[6em]"><i className="inline-block size-2.5 rounded-full mr-2" style={{backgroundColor:swatches[i]}}/>{row.name}</span>
      <span className="text-sm text-ink-soft">{fmt.krw(row.amount)}</span>
      <b className="min-w-[4em] text-right">{row.ratio>0 && row.ratio<0.05?"0.1% 미만":fmt.nf(row.ratio,1)+"%"}</b>
    </div>)}
    {mix.rows.length>5 && <details><summary className="py-3 cursor-pointer text-blue">나머지 항목 펼치기</summary>
      {mix.rows.slice(5).map(x=><p key={x.name}>{x.name} · {fmt.krw(x.amount)}</p>)}</details>}
    <a href={mix.url} rel="noopener noreferrer" target="_blank" className="inline-block mt-3 text-sm underline underline-offset-4 text-ink-soft">공시 출처 보기 ↗</a>
  </section>
}

function Margin({ data }: { data: History }) {
  const [year, sales, op] = data.rows[data.rows.length - 1];
  const { sector, revenue } = data;
  if (sales <= 0) return <p>영업이익률을 보려면 {revenue}이 0원보다 커야 해요.</p>;
  const rate = 100 * op / sales;
  // 삼성전자의 최근 네 분기 기준 100원 그림은 회사 소개에 따로 있다.
  const annualOnly = data.code === "005930";
  const percent = (n: number) => n !== 0 && Math.abs(n) < 0.05
    ? (n < 0 ? "음수" : "양수") + " (0.1% 미만)" : fmt.nf(n, 1) + "%";
  return (
    <div className="mt-4 rounded-2xl bg-wash px-4 py-3 text-base leading-relaxed text-ink-soft sm:px-5 sm:py-4">
      <h3 className="font-bold text-ink">
        {year}년 {annualOnly ? "연간 영업이익률" : revenue + " 100원당 영업이익"}
      </h3>
      <p className="mt-1">
        {annualOnly ? <>연간 매출에서 영업이익이 차지한 비율은 <b>{percent(rate)}</b>예요.</>
          : <>{op === 0 ? "영업이익과 영업손실 모두 없었어요." :
            <>평균 <b className="text-blue-deep">{perHundred(rate)}{op < 0 ? " 손실" : " 이익"}</b>을 냈어요.</>}{" "}
            영업이익률은 {percent(rate)}예요.</>}
      </p>
      {sector && <div className="my-4 space-y-2" aria-label="회사와 업종의 영업이익률 비교">
        {[rate,sector.opm].map((v,i)=>{
          const low=Math.min(0,rate,sector.opm);
          const span=Math.max(0,rate,sector.opm)-low || 1;
          return <div className="grid items-center gap-x-3 text-sm" key={i} style={{gridTemplateColumns:"auto 1fr auto"}}>
            <span>{i?"업종":"회사"}</span>
            <div className="relative h-3 rounded-sm bg-line">
              <span className={"absolute h-full rounded-sm "+(i?"bg-[#8b9fc3]":"bg-blue")} style={{left:100*(Math.min(0,v)-low)/span+"%",width:100*Math.abs(v)/span+"%"}}/>
              {low<0&&<i className="absolute -inset-y-1 w-px bg-ink" style={{left:-100*low/span+"%"}}/>}
            </div>
            <span className="min-w-14 text-right font-semibold">{percent(v)}</span>
          </div>;
        })}
      </div>}
      {sector ? <>
        <p>같은 해 ‘{sector.name}’ 업종의 영업이익률은 <b>{percent(sector.opm)}</b>예요.</p>
        <p className={styles.source}>한국은행 ECOS 기업경영분석 · {sector.date} 수집<br/>
          업종은 비상장사도 포함해요. 회사마다 사업 구성이 달라 참고용으로만 봐 주세요.</p>
      </> : <p className={styles.source}>같은 해의 업종 영업이익률은 확인하지 못했어요.</p>}
    </div>
  );
}

function Trend({ data }: { data: History }) {
  const { rows, revenue } = data;
  const [metric, setMetric] = useState<1 | 2 | 3>(1);
  const [period, setPeriod] = useState(Math.min(rows.length, 5));
  const years = rows.slice(-period);
  const labels = ["", revenue, "영업이익", "순이익"];
  const values = years.map(row => row[metric]);
  const lower = Math.min(0, ...values);
  const range = Math.max(0, ...values) - lower || 1;
  const zero = -100 * lower / range;
  const meaning = metric === 1
    ? revenue === "영업수익" ? "회사가 본업으로 벌어들인 돈이에요." : "제품이나 서비스를 팔아 받은 돈이에요."
    : metric === 2 ? "본업으로 번 돈에서 사업에 든 비용을 뺀 금액이에요."
    : "본업 외의 수입과 비용, 세금까지 반영한 최종 이익이에요.";
  return (
    <section className={styles.trend} aria-label={data.name + " 연간 실적"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-ink">연간 실적 추이</h2>
        {rows.length > 3 && (
          <div className={styles.period} role="group" aria-label="표시 기간">
            {[3, Math.min(rows.length, 5)].map(n =>
              <button type="button" key={n} aria-pressed={period === n} onClick={() => setPeriod(n)}>{n}년</button>
            )}
          </div>
        )}
      </div>
      <div className={styles.metrics} role="group" aria-label="실적 항목">
        {([1, 2, 3] as const).map(key =>
          <button key={key} type="button" aria-pressed={metric === key} onClick={() => setMetric(key)}>
            {labels[key]}
          </button>
        )}
      </div>
      <div aria-live="polite">
        <p className="mt-3 text-base leading-relaxed text-ink-soft">{meaning}</p>
        <figure className="mt-4" aria-label={labels[metric] + " 연도별 금액과 전년 대비 변화"}>
          <figcaption className="mb-2 flex flex-wrap justify-between gap-x-2 text-[0.875rem] text-muted">
            <span>{labels[metric]} · {data.scope === "CFS" ? "연결" : "별도"} 기준</span>
            <span>전년 대비</span>
          </figcaption>
          <ol className={styles.series}>
            {years.map(([year], i) => {
              const value = values[i];
              const previous = years[i - 1]?.[metric];
              const delta = previous == null ? null : value - previous;
              const width = 100 * Math.abs(value) / range;
              return (
                <li key={year} className={styles.row}>
                  <span className="text-ink-soft">{year}년</span>
                  <span className={styles.track} aria-hidden="true">
                    <span className={styles.bar} style={{
                      width: width + "%", left: (value < 0 ? zero - width : zero) + "%",
                    }} />
                    {lower < 0 && <span className={styles.zero} style={{left: zero + "%"}} />}
                  </span>
                  <b className="text-right font-semibold">{fmt.krw(value)}</b>
                  <span className={"text-right " + (!delta ? "text-muted" : delta > 0 ? "text-up" : "text-down")}>
                    {previous == null ? "기준 연도" : change(value, previous)}
                  </span>
                </li>
              );
            })}
          </ol>
        </figure>
        {lower < 0 && <p className="mt-3 text-base text-ink-soft">세로선 왼쪽의 막대는 손실이에요.</p>}
        {metric === 3 && data.code === "035420" && years[0][0] === 2021 &&
          <p className="mt-3 text-base text-ink-soft">2021년에는 중단한 사업에서 나온 이익 약 15조 원이 포함됐어요.</p>}
      </div>
      <p className={styles.source}>금융감독원 OpenDART 사업보고서 · {years[0][0]}~{years[years.length-1][0]}년 · {data.date} 수집</p>
      <Margin data={data}/>
    </section>
  );
}

function LoadHistory({ code,compact }: { code: string;compact?:boolean }) {
  const [data, setData] = useState<History | null>();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      const response = await fetch(ENGINE_BASE + "insights/" + code + ".json", { signal });
      if (!response.ok) throw Error();
      const result: History = await response.json();
      if (result.code !== code || !Array.isArray(result.rows) || !result.rows.length ||
          result.rows.some(row => !Array.isArray(row) || row.length !== 4 || !row.every(Number.isFinite))) throw Error();
      if (!signal.aborted) setData(result);
    }
    load().catch(() => { if (!signal.aborted) setData(null); });
    return () => controller.abort();
  }, [code]);
  if (!data) return <p role="status" className="text-base text-muted">
    {data === null ? "연간 실적을 불러오지 못했어요. 분석은 계속할 수 있어요." : "연간 실적을 불러오고 있어요."}
  </p>;
  return <>
    {!compact && <Composition data={data}/>}
    {compact && <p className="mb-4 leading-relaxed text-ink-soft">회사 전체의 기록이에요. 이 제품의 판매량이나 가격은 다른 방향으로 움직일 수도 있어요.</p>}
    <Trend data={data}/>
  </>;
}

export default function CompanyInsights({ code, compact }: { code: string; compact?: boolean }) {
  const [opened, setOpened] = useState(false);
  if (!/^[0-9A-Z]{6}$/.test(code)) return null;
  const history = <LoadHistory key={code} code={code} compact={compact}/>;
  if (!compact) return <div className="mt-8 border-t border-line pt-5">{history}</div>;
  return <details className="mt-3" onToggle={event => setOpened(event.currentTarget.open)}>
    <summary className="min-h-11 cursor-pointer py-2.5 text-base font-semibold text-blue-deep">지난 실적 살펴보기</summary>
    {opened && history}
  </details>;
}
