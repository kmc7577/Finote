#!/usr/bin/env node
'use strict';
// Collects the newest periodic reports of the built-in companies from OpenDART
// into dist/data/latest-data.js. Once dist/data/public-data.js holds the DART list of listed
// companies, every KOSPI company in it is updated too (market mode, below).
//
//   - the newest report of any kind: 1분기·반기·3분기보고서 or 사업보고서
//   - the newest 사업보고서, to extend the annual rows in finance.js when a new year is filed
//   - 잠정실적 공정공시 filed after that report, so the app can say that newer figures exist
//
// The key is read from DART_API_KEY only. It is never written to the output file and is
// masked in every log line. Without a key, or when a company fails, the previous output
// is kept for that company and the run says so.
//
// Run from the repository root:
//   node scripts/collect-latest.cjs            (behind an HTTPS proxy: NODE_USE_ENV_PROXY=1)
//   node scripts/collect-latest.cjs --check    (prints what would change, writes nothing)
//   node scripts/collect-latest.cjs --out=PATH (write somewhere else, for trials)
//   FINOTE_PUBLIC_DATA=PATH                    (read the company list from another public-data.js)

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const arg = name => (process.argv.find(a => a.startsWith(`--${name}=`)) || '').slice(name.length + 3);
const OUT = arg('out') ? path.resolve(arg('out')) : path.join(__dirname, '..', 'dist', 'data', 'latest-data.js');
const PUBLIC = process.env.FINOTE_PUBLIC_DATA || path.join(__dirname, '..', 'dist', 'data', 'public-data.js');
const KEY = process.env.DART_API_KEY || '';
const mask = s => KEY ? String(s).split(KEY).join('***') : String(s);
const log = (...a) => console.log(mask(a.join(' ')));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const DART = 'https://opendart.fss.or.kr/api';

// finance.js ids → DART corp codes. Checked against company.json stock_code on every run.
const TARGETS = [
  { id: 'ss', corp: '00126380', stock: '005930' },
  { id: 'sk', corp: '00164779', stock: '000660' },
  { id: 'nv', corp: '00266961', stock: '035420' },
];

// reprt_code → quarter reached and the report's Korean name.
const REPORTS = { '11013': [1, '1분기보고서'], '11012': [2, '반기보고서'], '11014': [3, '3분기보고서'], '11011': [4, '사업보고서'] };

// Standard XBRL ids are the same for every company, unlike account names (NAVER reports 영업수익).
const IS_IDS = {
  sales: ['ifrs-full_Revenue'],
  op: ['dart_OperatingIncomeLoss'],
  net: ['ifrs-full_ProfitLoss'],
  parent: ['ifrs-full_ProfitLossAttributableToOwnersOfParent'],
};
const BS_IDS = { equityParent: ['ifrs-full_EquityAttributableToOwnersOfParent'], equity: ['ifrs-full_Equity'] };

async function request(url, tries = 3) {
  let last;
  for (let t = 0; t < tries; t++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'finote-data/1' } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (e) { last = e; await sleep(800 * (t + 1)); }
  }
  throw new Error(mask(`${last?.message || last} · ${url}`));
}

// '195,253,209,000,000' or '195253209000000' (원) → 억 원 with the filing's 백만원 precision.
function eok(v) {
  const t = String(v ?? '').replace(/,/g, '').trim();
  if (t === '' || t === '-' || !/^-?\d+(\.\d+)?$/.test(t)) return null;
  return Math.round(Number(t) / 1e6) / 100;
}
const ymd = s => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;

function find(list, sj, ids) {
  for (const s of sj) {
    const hit = list.find(r => r.sj_div === s && ids.includes(r.account_id));
    if (hit) return hit;
  }
  return null;
}

// One fnlttSinglAcntAll response → the figures the app uses.
function extract(list, year, code) {
  const [quarter, report] = REPORTS[code];
  const pick = field => {
    const out = {};
    for (const [k, ids] of Object.entries(IS_IDS)) {
      const r = find(list, ['IS', 'CIS'], ids);
      out[k] = r ? eok(r[field]) : null;
    }
    return out;
  };
  const annual = quarter === 4;
  // Quarterly reports: thstrm = the last three months, thstrm_add = from January.
  // A 1분기보고서 may leave the cumulative column empty because it equals the quarter.
  const cum = pick(annual ? 'thstrm_amount' : 'thstrm_add_amount');
  const last = annual ? null : pick('thstrm_amount');
  if (!annual && cum.sales == null && quarter === 1) Object.assign(cum, last);
  const prevCum = pick(annual ? 'frmtrm_amount' : 'frmtrm_add_amount');
  const prevLast = annual ? null : pick('frmtrm_q_amount');
  if (!annual && prevCum.sales == null && quarter === 1) Object.assign(prevCum, prevLast);
  const equity = {};
  for (const [k, ids] of Object.entries(BS_IDS)) {
    const r = find(list, ['BS'], ids);
    equity[k] = r ? eok(r.thstrm_amount) : null;
  }
  const rcept = list[0]?.rcept_no || '';
  if (cum.sales == null || cum.op == null || cum.net == null) throw new Error(`${year} ${report}: 매출·영업이익·순이익 중 빈 값`);
  return {
    year, quarter, report, rcept, filed: ymd(rcept), end: `${year}-${['03-31', '06-30', '09-30', '12-31'][quarter - 1]}`,
    cum, last, prevCum, prevLast, equity,
  };
}

// order: which statements to try. Market mode passes only the basis of the company's annual rows.
async function statement(corp, year, code, order = ['CFS', 'OFS'], gap = 150) {
  for (const fsDiv of order) {
    const j = await request(`${DART}/fnlttSinglAcntAll.json?crtfc_key=${KEY}&corp_code=${corp}&bsns_year=${year}&reprt_code=${code}&fs_div=${fsDiv}`);
    await sleep(gap);
    if (j.status === '000' && Array.isArray(j.list) && j.list.length) return { fs: fsDiv, list: j.list };
    if (j.status !== '013') throw new Error(`DART ${j.status} ${j.message || ''}`.trim());
  }
  return null;
}

// Newest first: this year's 3분기·반기·1분기, last year's 사업보고서, then last year's quarters.
function candidates(now) {
  const y = now.getUTCFullYear(), out = [];
  for (const year of [y, y - 1, y - 2]) for (const code of ['11011', '11014', '11012', '11013']) out.push([year, code]);
  return out;
}

// A 잠정실적 is news only when it is filed after the next quarter has ended. Earlier filings with the same
// title are monthly figures (현대차·기아의 월별 판매실적 등), not the next quarter's results.
function nextQuarterEnd(end) {
  const [y, m] = String(end).split('-').map(Number);
  return new Date(Date.UTC(y, m + 3, 0)).toISOString().slice(0, 10);
}
const isNews = (p, latest) => p.rcept > latest.rcept && p.filed > nextQuarterEnd(latest.end);

async function collectOne(t, now) {
  const info = await request(`${DART}/company.json?crtfc_key=${KEY}&corp_code=${t.corp}`);
  if (info.status !== '000' || info.stock_code !== t.stock) throw new Error(`corp_code ${t.corp}가 종목코드 ${t.stock}와 맞지 않아요.`);
  let latest = null, annual = null;
  for (const [year, code] of candidates(now)) {
    if (latest && annual) break;
    if (latest && code !== '11011') continue;
    // A report for a period that has not ended cannot exist yet.
    const q = REPORTS[code][0];
    if (Date.UTC(year, q * 3, 1) > now.getTime()) continue;
    const s = await statement(t.corp, year, code);
    if (!s) continue;
    const x = { ...extract(s.list, year, code), fs: s.fs };
    latest ??= x;
    if (code === '11011') annual = x;
  }
  if (!latest) throw new Error('정기보고서를 찾지 못했어요.');
  const from = latest.rcept.slice(0, 8), to = now.toISOString().slice(0, 10).replace(/-/g, '');
  const listed = await request(`${DART}/list.json?crtfc_key=${KEY}&corp_code=${t.corp}&bgn_de=${from}&end_de=${to}&pblntf_ty=I&page_count=100`);
  if (!['000', '013'].includes(listed.status)) throw new Error(`DART list ${listed.status} ${listed.message || ''}`.trim());
  const prelim = (listed.list || [])
    .filter(r => /잠정\)?실적/.test(r.report_nm))
    .map(r => ({ filed: ymd(r.rcept_dt), title: r.report_nm.replace(/\s+/g, ' ').trim(), rcept: r.rcept_no }))
    .filter(p => isNews(p, latest))
    .sort((a, b) => a.rcept < b.rcept ? 1 : -1);
  return { id: t.id, name: info.stock_name || info.corp_name, corp: t.corp, latest, annual, prelim };
}

// ---------- 코스피 전체 (시장 모드) ----------
// 대상: public-data.js의 다트 상장사 가운데 시장이 KOSPI인 회사(기본 3사 제외).
// 회사마다 보고서를 찾아다니지 않는다. 시장 전체 공시 목록(list.json, corp_cls=Y)에서 새로 나온
// 정기보고서와 잠정실적을 고르고, 새 정기보고서가 있는 회사의 재무제표만 받는다.
// 다트는 회사를 지정하지 않은 목록 검색을 3개월(여기서는 89일)씩만 허용한다.
const DAY = 864e5;
const WINDOW_DAYS = 89;
const MARKET_GAP = 120;   // ms between calls: well under DART's per-minute limit
const compact = d => d.toISOString().slice(0, 10).replace(/-/g, '');

// 보고서 이름 → 기간. 12월 결산 회사의 표준 기간만 reprt_code가 붙는다.
const PERIODIC = { 분기보고서: { 3: '11013', 9: '11014' }, 반기보고서: { 6: '11012' }, 사업보고서: { 12: '11011' } };
function periodOf(name) {
  const m = /(분기보고서|반기보고서|사업보고서)\s*\((\d{4})\.(\d{2})\)/.exec(String(name || ''));
  if (!m) return null;
  const year = +m[2], month = +m[3];
  return { year, month, key: year * 100 + month, code: PERIODIC[m[1]][month] || null };
}

function kospiUniverse(file = PUBLIC) {
  let D;
  try { D = vm.runInNewContext(fs.readFileSync(file, 'utf8') + '\n;FINOTE_DATA', {}); } catch { return []; }
  // Spread into this realm's array: the file is evaluated in its own context.
  const rows = D?.dart?.status === 'ok' && Array.isArray(D.dart.companies) ? [...D.dart.companies] : [];
  const own = new Set(TARGETS.map(t => t.stock));
  return rows.filter(r => r[2] === 'KOSPI' && /^\d{6}$/.test(r[0]) && !own.has(r[0]) && ['CFS', 'OFS'].includes(r[6]))
    .map(r => ({ id: 'd' + r[0], stock: r[0], name: r[1], fs: r[6] }));
}

// [from, to] split into windows DART accepts, as yyyymmdd pairs.
function windows(from, to) {
  const out = [];
  for (let a = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate())); a <= to;) {
    const b = new Date(Math.min(a.getTime() + WINDOW_DAYS * DAY, to.getTime()));
    out.push([compact(a), compact(b)]);
    a = new Date(b.getTime() + DAY);
  }
  return out;
}

async function marketList(type, from, to, gap) {
  const rows = [];
  for (let page = 1; ; page++) {
    const j = await request(`${DART}/list.json?crtfc_key=${KEY}&corp_cls=Y&pblntf_ty=${type}&bgn_de=${from}&end_de=${to}&page_no=${page}&page_count=100`);
    await sleep(gap);
    if (j.status === '013') break;
    if (j.status !== '000') throw new Error(`DART ${j.status} ${j.message || ''}`.trim());
    rows.push(...(j.list || []));
    if (page >= (j.total_page || 1)) break;
  }
  return rows;
}

// before: the previous output. Returns the new `market` block, or before.market when there is no list yet.
async function collectMarket(before, now, { universe = kospiUniverse(), gap = MARKET_GAP } = {}) {
  if (!universe.length) return before?.market;
  const prev = before?.market?.companies || {};
  const last = before?.market?.checked ? new Date(before.market.checked + 'T00:00:00Z') : null;
  const fresh = !last || (now - last) / DAY > 170;
  // Periodic reports: 180 days on the first run, otherwise from a week before the last check.
  const start = fresh ? new Date(now.getTime() - 179 * DAY) : new Date(last.getTime() - 7 * DAY);
  const periodic = [];
  for (const [a, b] of windows(start, now)) periodic.push(...await marketList('A', a, b, gap));
  // Newest period per company; within a period the newest filing (corrections included).
  const best = {};
  for (const r of periodic) {
    const p = periodOf(r.report_nm);
    if (!p || !/^\d{6}$/.test(r.stock_code || '')) continue;
    const cur = best[r.stock_code];
    if (!cur || p.key > cur.p.key || (p.key === cur.p.key && r.rcept_no > cur.rcept)) best[r.stock_code] = { p, rcept: r.rcept_no, corp: r.corp_code };
  }
  const out = {}, errors = [];
  const stats = { universe: universe.length, fetched: 0, kept: 0, notFiled: 0, fiscalYear: 0, basis: 0, failed: 0 };
  let stopped = false;
  for (const u of universe) {
    const old = prev[u.id], b = best[u.stock], seen = old?.seen;
    if (!b || (seen && (b.p.key < seen.key || (b.p.key === seen.key && b.rcept <= seen.rcept)))) {
      if (old) { out[u.id] = old; stats.kept++; } else stats.notFiled++;
      continue;
    }
    const mark = { key: b.p.key, rcept: b.rcept };
    if (!b.p.code) { stats.fiscalYear++; out[u.id] = { id: u.id, name: u.name, stock: u.stock, skip: '결산월이 12월이 아님', seen: mark }; continue; }
    if (stopped) { if (old) out[u.id] = { ...old, stale: true }; continue; }
    try {
      // Only the basis of the company's annual rows, so the estimate never mixes 연결 and 별도.
      const s = await statement(b.corp, b.p.year, b.p.code, [u.fs], gap);
      if (!s) { stats.basis++; out[u.id] = { ...(old || { id: u.id, name: u.name, stock: u.stock }), skip: `${u.fs === 'CFS' ? '연결' : '별도'} 재무제표 없음`, seen: mark }; continue; }
      const x = { ...extract(s.list, b.p.year, b.p.code), fs: s.fs };
      out[u.id] = { id: u.id, name: u.name, corp: b.corp, stock: u.stock, latest: x, annual: x.quarter === 4 ? x : null, prelim: [], seen: mark };
      stats.fetched++;
    } catch (e) {
      stats.failed++;
      if (/DART 020/.test(e.message)) stopped = true;
      if (errors.length < 20) errors.push(`${u.id}: ${mask(e.message)}`);
      if (old) out[u.id] = { ...old, stale: true };
    }
  }
  if (stopped) errors.push('DART 하루 호출 한도에 닿아 나머지 회사는 다음 실행에서 받아요.');
  // 잠정실적 after each company's newest periodic report.
  const pStart = fresh ? new Date(now.getTime() - WINDOW_DAYS * DAY) : new Date(last.getTime() - 3 * DAY);
  const ids = Object.fromEntries(universe.map(u => [u.stock, u.id]));
  const found = {};
  try {
    for (const [a, b] of windows(pStart, now)) {
      for (const r of await marketList('I', a, b, gap)) {
        if (!/잠정\)?실적/.test(r.report_nm) || !ids[r.stock_code]) continue;
        (found[ids[r.stock_code]] ||= []).push({ filed: ymd(r.rcept_dt), title: r.report_nm.replace(/\s+/g, ' ').trim(), rcept: r.rcept_no });
      }
    }
  } catch (e) { errors.push('잠정실적 목록: ' + mask(e.message)); }
  for (const c of Object.values(out)) {
    if (!c.latest) continue;
    const seenP = new Set(), all = [...(c.prelim || []), ...(found[c.id] || [])].filter(p => isNews(p, c.latest) && !seenP.has(p.rcept) && seenP.add(p.rcept));
    c.prelim = all.sort((a, b) => a.rcept < b.rcept ? 1 : -1);
  }
  return { checked: now.toISOString().slice(0, 10), stats, errors, companies: out };
}

function previous(file = OUT) {
  try {
    const text = fs.readFileSync(file, 'utf8');
    const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
    return JSON.parse(json);
  } catch { return null; }
}

function render(data) {
  const { market, ...rest } = data;
  let body = JSON.stringify(rest, null, 1);
  // Market companies one per line, so a day's changes read as a few changed lines.
  if (market) {
    const { companies, ...meta } = market;
    const lines = Object.keys(companies).sort().map(k => ` ${JSON.stringify(k)}:${JSON.stringify(companies[k])}`).join(',\n');
    body = body.replace(/\n}$/, `,\n "market":${JSON.stringify(meta).replace(/}$/, '')},"companies":{\n${lines}\n}}\n}`);
  }
  return `/* 자동 생성: node scripts/collect-latest.cjs (${data.built}). 사람이 고쳐 쓰지 않는다.
   출처: OpenDART 정기보고서(연결 우선)와 거래소 공시 목록. 금액은 억 원, 공시 백만원 단위까지 보존. */
const FinoteLatestData=${body};
if(typeof module!=='undefined')module.exports=FinoteLatestData;
`;
}

async function main() {
  const check = process.argv.includes('--check');
  const before = previous();
  if (!KEY) {
    log('DART_API_KEY가 없어 이전 자료를 그대로 둡니다.');
    return;
  }
  const now = new Date();
  const companies = {}, errors = [];
  for (const t of TARGETS) {
    try {
      companies[t.id] = await collectOne(t, now);
      const l = companies[t.id].latest;
      log(`${t.id} ${l.year} ${l.report} 접수 ${l.rcept} · 매출 ${l.cum.sales}억 · 잠정실적 ${companies[t.id].prelim.length}건`);
    } catch (e) {
      errors.push(`${t.id}: ${mask(e.message)}`);
      if (before?.companies?.[t.id]) companies[t.id] = { ...before.companies[t.id], stale: true };
      log(`${t.id} 실패 · 이전 자료 유지: ${mask(e.message)}`);
    }
  }
  const data = { built: now.toISOString().slice(0, 10), source: 'OpenDART', errors, companies };
  try {
    const market = await collectMarket(before, now);
    if (market) {
      data.market = market;
      const st = market.stats || {};
      log(`코스피 ${st.universe ?? '?'}개사 · 새로 받음 ${st.fetched ?? 0} · 그대로 ${st.kept ?? 0} · 기간 안 공시 없음 ${st.notFiled ?? 0} · 결산월 다름 ${st.fiscalYear ?? 0} · 기준 다름 ${st.basis ?? 0} · 실패 ${st.failed ?? 0}`);
    } else log('다트 상장사 목록(public-data.js)이 아직 없어 코스피 전체 갱신은 건너뜁니다.');
  } catch (e) {
    errors.push(`market: ${mask(e.message)}`);
    if (before?.market) data.market = { ...before.market, stale: true };
    log(`코스피 전체 갱신 실패 · 이전 자료 유지: ${mask(e.message)}`);
  }
  // The dates alone must not create a change: compare without them.
  const strip = d => d && { ...d, built: '', ...(d.market ? { market: { ...d.market, checked: '' } } : {}) };
  const same = before && JSON.stringify(strip(before)) === JSON.stringify(strip(data));
  if (same) { log('바뀐 공시가 없어요.'); return; }
  if (check) { log('바뀐 내용이 있어요 (--check: 쓰지 않음).'); return; }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, render(data));
  log('저장:', path.relative(process.cwd(), OUT));
  if (errors.length && Object.keys(companies).length === 0) process.exitCode = 1;
}

if (require.main === module) main().catch(e => { console.error(mask(e.stack || e)); process.exit(1); });
module.exports = { extract, eok, candidates, REPORTS, nextQuarterEnd, isNews, periodOf, windows, kospiUniverse, collectMarket, render, previous };
