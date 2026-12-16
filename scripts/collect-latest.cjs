#!/usr/bin/env node
'use strict';
// Collects the newest periodic reports of the built-in companies from OpenDART
// into dist/data/latest-data.js.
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

const fs = require('node:fs');
const path = require('node:path');

const OUT = path.join(__dirname, '..', 'dist', 'data', 'latest-data.js');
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

async function statement(corp, year, code) {
  for (const fsDiv of ['CFS', 'OFS']) {
    const j = await request(`${DART}/fnlttSinglAcntAll.json?crtfc_key=${KEY}&corp_code=${corp}&bsns_year=${year}&reprt_code=${code}&fs_div=${fsDiv}`);
    await sleep(150);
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
    .filter(r => /잠정\)?실적/.test(r.report_nm) && r.rcept_no > latest.rcept)
    .map(r => ({ filed: ymd(r.rcept_dt), title: r.report_nm.replace(/\s+/g, ' ').trim(), rcept: r.rcept_no }))
    .sort((a, b) => a.rcept < b.rcept ? 1 : -1);
  return { id: t.id, name: info.stock_name || info.corp_name, corp: t.corp, latest, annual, prelim };
}

function previous() {
  try {
    const text = fs.readFileSync(OUT, 'utf8');
    const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
    return JSON.parse(json);
  } catch { return null; }
}

function render(data) {
  return `/* 자동 생성: node scripts/collect-latest.cjs (${data.built}). 사람이 고쳐 쓰지 않는다.
   출처: OpenDART 정기보고서(연결 우선)와 거래소 공시 목록. 금액은 억 원, 공시 백만원 단위까지 보존. */
const FinoteLatestData=${JSON.stringify(data, null, 1)};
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
  // The date alone must not create a change: compare without it.
  const same = before && JSON.stringify({ ...before, built: '' }) === JSON.stringify({ ...data, built: '' });
  if (same) { log('바뀐 공시가 없어요.'); return; }
  if (check) { log('바뀐 내용이 있어요 (--check: 쓰지 않음).'); return; }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, render(data));
  log('저장:', path.relative(process.cwd(), OUT));
  if (errors.length && Object.keys(companies).length === 0) process.exitCode = 1;
}

if (require.main === module) main().catch(e => { console.error(mask(e.stack || e)); process.exit(1); });
module.exports = { extract, eok, candidates, REPORTS };
