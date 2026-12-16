#!/usr/bin/env node
'use strict';
// Collects the public data sources named in the planning doc into dist/data/public-data.js.
//
//   OpenDART      listed companies' annual results          needs DART_API_KEY
//   한국은행 ECOS  기업경영분석 industry ratios, quantiles,   ECOS_API_KEY, or the public
//                 manufacturing cost mix, KOSPI PER, rates,   'sample' key for a small subset
//                 FX, CPI, GDP growth
//   KOSIS         한국거래소 index and sector PER·PBR         needs KOSIS_API_KEY
//
// Keys are read from environment variables only. They are never written to the output
// file and are masked in every log line. A source without a key keeps its previous
// data (if any) and is marked as needing a key.
//
// Run from the repository root:
//   node scripts/collect-public-data.cjs                  (behind an HTTPS proxy: NODE_USE_ENV_PROXY=1)
//   node scripts/collect-public-data.cjs --only=ecos      (refresh one source; the others keep their file values)
//   --only takes a comma list of: ecos, kosis, dart
//   --refresh                                             (pull the ECOS annual tables, and DART 기업개황·EPS, again even if the file already has them)
//   --skip-eps                                            (DART: only the cheap 100-company calls; 기본 EPS stays pending and is filled by a later run)
//   DART_CACHE_DIR=/some/dir                              (keep DART answers on disk so an interrupted run resumes)
//   DART_CORPCODE_FILE=/some/corpCode.zip                 (use a corpCode.zip you already downloaded; the download alone can take minutes)
//   ECOS_CACHE_DIR=/some/dir                              (keep ECOS answers on disk; a rerun then sends no request for them)

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const OUT = path.join(__dirname, '..', 'dist', 'data', 'public-data.js');
// --only=ecos,kosis,dart limits the run to those sources; the others keep what the file already holds.
const ONLY = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const wants = name => !ONLY.length || ONLY.includes(name);
const REFRESH = process.argv.includes('--refresh');
const SECRET = [process.env.DART_API_KEY, process.env.ECOS_API_KEY, process.env.KOSIS_API_KEY].filter(Boolean);
const mask = s => SECRET.reduce((t, k) => t.split(k).join('***'), String(s));
const log = (...a) => console.log(mask(a.join(' ')));
const today = () => new Date().toISOString().slice(0, 10);
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Optional resume cache: DART_CACHE_DIR for OpenDART, ECOS_CACHE_DIR for ECOS. Responses are stored by a hash of
// the URL (which carries the key), never the URL itself. A cache hit sends no request, so it does not count against
// ECOS's 300-calls-in-3-minutes limit. Delete the directory to force a fresh pull. Failed or empty answers are not cached.
const cacheDirFor = url => url.includes('opendart.fss.or.kr') ? process.env.DART_CACHE_DIR : url.includes('ecos.bok.or.kr') ? process.env.ECOS_CACHE_DIR : '';
const cachePath = (dir, url) => path.join(dir, require('node:crypto').createHash('sha256').update(url).digest('hex'));
const cacheable = (url, out, kind) => kind !== 'json' || (url.includes('ecos.bok.or.kr') ? !!(out.StatisticSearch || out.StatisticItemList) : out.status === '000' || out.status === '013');
async function request(url, kind = 'json', tries = kind === 'json' ? 3 : 2) {
  const dir = cacheDirFor(url);
  if (dir) {
    fs.mkdirSync(dir, { recursive: true });
    const f = cachePath(dir, url);
    if (fs.existsSync(f)) { const b = fs.readFileSync(f); return kind === 'json' ? JSON.parse(b) : b; }
    const out = await requestOnce(url, kind, tries);
    if (cacheable(url, out, kind)) fs.writeFileSync(f, kind === 'json' ? JSON.stringify(out) : out);
    return out;
  }
  return requestOnce(url, kind, tries);
}
async function requestOnce(url, kind, tries) {
  let last;
  for (let t = 0; t < tries; t++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'finote-data/1' }, signal: AbortSignal.timeout(kind === 'json' ? 120000 : 900000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return kind === 'json' ? await res.json() : Buffer.from(await res.arrayBuffer());
    } catch (e) { last = e; await sleep(800 * (t + 1)); }
  }
  throw new Error(mask(`${last?.message || last} · ${url}`));
}

async function pool(items, size, work) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < items.length) { const i = next++; out[i] = await work(items[i], i); }
  }));
  return out;
}

const median = v => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const round = (v, d = 4) => v == null ? null : Math.round(v * 10 ** d) / 10 ** d;

// ---------- KSIC → 한국은행 기업경영분석 업종 ----------

// ECOS labels list the KSIC codes they cover: 'C261,2 반도체 및 전자부품', 'C101-4 …',
// 'E37, E381,2, E39 …', 'M714,7153,716 …'. Split the code part from the name.
function splitLabel(label) {
  const words = String(label).trim().split(/\s+/), code = [];
  while (words.length > 1 && /^[A-Z]?[0-9][0-9,\-]*,?$|^[A-Z][0-9,\-]*,?$/.test(words[0])) code.push(words.shift());
  return { code: code.join(' '), name: words.join(' ') };
}

// 'C261,2' → C261 C262 · 'C101-4' → C101…C104 · 'E37-39' → E37 E38 E39 · 'M714,7153,716' → M714 M7153 M716
function coverage(codePart) {
  const out = [];
  for (const group of codePart.split(/,\s+/)) {
    const m = group.match(/^([A-Z])(.*)$/);
    if (!m) continue;
    const letter = m[1];
    let base = '';
    for (const piece of m[2].split(',')) {
      if (!piece) { out.push(letter); continue; }
      const [from, to] = piece.split('-');
      // Pieces of three or more digits are whole codes; shorter ones replace the last digits.
      const head = !base || from.length >= 3 || from.length >= base.length ? from : base.slice(0, base.length - from.length) + from;
      base = head;
      if (!to) { out.push(letter + head); continue; }
      const end = head.slice(0, head.length - to.length) + to;
      for (let n = +head; n <= +end; n++) out.push(letter + String(n).padStart(head.length, '0'));
    }
  }
  return out;
}

const SECTIONS = [['A', 1, 3], ['B', 5, 8], ['C', 10, 34], ['D', 35, 35], ['E', 36, 39], ['F', 41, 42], ['G', 45, 47],
  ['H', 49, 52], ['I', 55, 56], ['J', 58, 63], ['K', 64, 66], ['L', 68, 68], ['M', 70, 73], ['N', 74, 76], ['O', 84, 84],
  ['P', 85, 85], ['Q', 86, 87], ['R', 90, 91], ['S', 94, 96], ['T', 97, 98], ['U', 99, 99]];
function section(ksic) {
  const d = +String(ksic).slice(0, 2);
  return SECTIONS.find(([, lo, hi]) => d >= lo && d <= hi)?.[0] || null;
}

// industries: [{code:'C262', label:'C261,2 반도체 및 전자부품'}]. Returns the most specific ECOS code.
function mapIndustry(ksic, industries) {
  const digits = String(ksic || '').replace(/\D/g, '');
  const letter = digits.length >= 2 && section(digits);
  if (!letter) return null;
  const cover = new Map();
  for (const it of industries) {
    const { code } = splitLabel(it.label);
    for (const k of code ? coverage(code) : []) if (!cover.has(k)) cover.set(k, it.code);
  }
  for (let n = digits.length; n >= 2; n--) {
    const hit = cover.get(letter + digits.slice(0, n));
    if (hit) return hit;
  }
  return cover.get(letter) || null;
}

// ---------- 한국은행 ECOS ----------

const ECOS = 'https://ecos.bok.or.kr/api';
// [key, table, account code, label]. The first four are what the app screens read today; the rest are
// stored for the planned features (기획서 01 P02·P12, 18 2-5).
const ECOS_ACCOUNTS = [['sales', '501Y005', '506', '매출액증가율'], ['opm', '501Y006', '611', '매출액영업이익률'],
  ['npm', '501Y006', '610', '매출액순이익률'], ['roe', '501Y006', '606', '자기자본순이익률'],
  ['assets', '501Y005', '501', '총자산증가율'], ['equity', '501Y005', '505', '자기자본증가율'],
  ['roa', '501Y006', '602', '총자산순이익률'], ['ebitda', '501Y006', '6204', 'EBITDA대매출액'],
  ['rnd', '501Y006', '615', '연구개발비대매출액'], ['labor', '501Y006', '616', '인건비대매출액'],
  ['rate', '501Y006', '623', '차입금평균이자율'], ['cover', '501Y006', '627', '이자보상비율'],
  ['payout', '501Y006', '631', '배당성향'], ['eqr', '501Y007', '701', '자기자본비율'],
  ['debt', '501Y007', '707', '부채비율'], ['borrow', '501Y007', '710', '차입금의존도']];
// 분위수 표(501Y086, 기업규모 종합): 계정 → 키. 분위 A1000·A2000(중위수)·A3000을 [1분위, 중위수, 3분위]로 저장한다.
const ECOS_QUANTILE_ACCOUNTS = [['sales', '506'], ['opm', '611'], ['npm', '610'], ['debt', '707'], ['cover', '627'], ['borrow', '710']];
const ECOS_QUANTILES = ['A1000', 'A2000', 'A3000'];
// 제조원가명세서(501Y003): 당기총제조비용 대비 재료비·노무비·경비·감가상각비. 기획서 18 2-5 '업종 평균 구성'.
const ECOS_COST = [['total', '310000'], ['material', '311000'], ['labor', '312000'], ['overhead', '313000'], ['depreciation', '313040']];
// With the public sample key (10 rows a call) only these are collected: all industries,
// manufacturing, and the industries of the built-in companies.
const SAMPLE_INDUSTRIES = ['ZZZ00', 'C', 'C26', 'C262', 'J', 'J63'];

function ecosRows(json) {
  const r = json.StatisticSearch || json.StatisticItemList;
  if (r) return r.row || [];
  const code = json.RESULT?.CODE || '';
  if (code === 'INFO-200') return [];
  throw new Error(`ECOS ${code} ${json.RESULT?.MESSAGE || ''}`.trim());
}

// ECOS blocks a key for 30 minutes after 300 calls in 3 minutes (ERROR-602). All ECOS calls go through one gate
// that spaces them out (default 750 ms, ≈ 80 a minute) and stops everything once the block shows up.
const ecosGap = () => +(process.env.ECOS_GAP_MS ?? 750);
let ecosNext = 0, ecosStop = '';
async function ecosRequest(url) {
  if (ecosStop) throw new Error(ecosStop);
  const at = Math.max(Date.now(), ecosNext);
  ecosNext = at + ecosGap();
  if (at > Date.now()) await sleep(at - Date.now());
  if (ecosStop) throw new Error(ecosStop);
  const json = await request(url);
  const code = json.RESULT?.CODE || '';
  if (/^ERROR-60[0-9]$/.test(code)) { ecosStop = `ECOS ${code} ${json.RESULT?.MESSAGE || ''}`.trim(); throw new Error(ecosStop); }
  return json;
}

async function ecosItems(key, stat) {
  const per = key === 'sample' ? 10 : 1000, rows = [];
  for (let s = 1; ; s += per) {
    const json = await ecosRequest(`${ECOS}/StatisticItemList/${key}/json/kr/${s}/${s + per - 1}/${stat}`);
    const got = ecosRows(json);
    rows.push(...got);
    if (got.length < per || rows.length >= (json.StatisticItemList?.list_total_count || 0)) break;
  }
  return rows;
}

// One request returns up to `max` rows; keep asking until list_total_count rows are in. If the server refuses a large
// range, retry in pages of 1,000. A '?' in an item position means "all" (checked for the last item; see collectEcos).
async function ecosSearch(key, stat, cycle, from, to, items, max = key === 'sample' ? 10 : 100000) {
  const rows = [];
  let total = Infinity, start = 1;
  try {
    while (rows.length < total) {
      const json = await ecosRequest(`${ECOS}/StatisticSearch/${key}/json/kr/${start}/${start + max - 1}/${stat}/${cycle}/${from}/${to}/${items.join('/')}`);
      const got = ecosRows(json);
      if (!got.length) break;
      total = json.StatisticSearch.list_total_count;
      rows.push(...got);
      start += got.length;
    }
  } catch (e) {
    if (ecosStop || max <= 1000) throw e;
    log(`ECOS ${stat} 큰 범위 요청 실패(${mask(e.message)}): 1,000건씩 다시 받음`);
    return ecosSearch(key, stat, cycle, from, to, items, 1000);
  }
  return rows;
}

const groupBy = (rows, field) => rows.reduce((m, r) => ((m[r[field]] ||= []).push(r), m), {});

// All industries in as few calls as possible: item 1 = '?' returns every industry at once. If that returns nothing
// (the wildcard is refused), fall back to one call per industry. → { 업종코드: [rows] }
async function ecosByIndustry(key, stat, cycle, from, to, tail, codes) {
  let rows = [];
  try { rows = await ecosSearch(key, stat, cycle, from, to, ['?', ...tail]); }
  catch (e) { if (ecosStop) throw e; log(`ECOS ${stat} 업종 일괄 요청 실패(${mask(e.message)})`); }
  if (rows.length) return groupBy(rows, 'ITEM_CODE1');
  log(`ECOS ${stat} 일괄 요청 결과 없음: 업종별 ${codes.length}번 요청으로 전환`);
  const out = {};
  for (const code of codes) out[code] = await ecosSearch(key, stat, cycle, from, to, [code, ...tail]);
  return out;
}

const ecosNumber = r => { const v = Number(r.DATA_VALUE); return r.DATA_VALUE != null && String(r.DATA_VALUE).trim() !== '' && Number.isFinite(v) ? v : null; };

// ECOS rows for one industry → { '2025': { opm: 14.03, … } }. Missing or non-numeric values are left out, never 0.
function accountYears(rows, accounts) {
  const years = {};
  for (const r of rows) {
    const hit = accounts.find(([, , code]) => code === r.ITEM_CODE3);
    const v = hit && ecosNumber(r);
    if (v != null) (years[r.TIME] ||= {})[hit[0]] = v;
  }
  return years;
}

// 501Y086 rows → { '2025': { opm: [q1, median, q3] } }. A year or account missing any of the three quantiles is dropped.
function quantileYears(rows) {
  const raw = {};
  for (const r of rows) {
    const acc = ECOS_QUANTILE_ACCOUNTS.find(([, code]) => code === r.ITEM_CODE3), qi = ECOS_QUANTILES.indexOf(r.ITEM_CODE4);
    const v = ecosNumber(r);
    if (acc && qi >= 0 && v != null) (((raw[r.TIME] ||= {})[acc[0]] ||= [null, null, null])[qi] = v);
  }
  const years = {};
  for (const [y, byKey] of Object.entries(raw)) for (const [k, q] of Object.entries(byKey)) if (q.every(v => v != null)) (years[y] ||= {})[k] = q;
  return years;
}

// 501Y003 rows → { '2025': { material, labor, overhead, depreciation } } as % of 당기총제조비용 (백만원 amounts).
function costShares(rows) {
  const raw = {};
  for (const r of rows) {
    const hit = ECOS_COST.find(([, code]) => code === r.ITEM_CODE3), v = ecosNumber(r);
    if (hit && v != null) (raw[r.TIME] ||= {})[hit[0]] = v;
  }
  const years = {};
  for (const [y, v] of Object.entries(raw)) {
    if (!(v.total > 0) || [v.material, v.labor, v.overhead].some(x => x == null)) continue;
    years[y] = { material: round(v.material / v.total * 100, 2), labor: round(v.labor / v.total * 100, 2), overhead: round(v.overhead / v.total * 100, 2),
      depreciation: v.depreciation == null ? null : round(v.depreciation / v.total * 100, 2) };
  }
  return years;
}

// Price index series [[period, index]] → year-over-year % [[period, %]]. lag 12 for monthly, 1 for annual.
function yoy(series, lag) {
  const out = [];
  for (let i = lag; i < series.length; i++) if (series[i][1] != null && series[i - lag][1] > 0) out.push([series[i][0], round((series[i][1] / series[i - lag][1] - 1) * 100, 2)]);
  return out;
}

const pairs = rows => rows.map(r => [r.TIME, ecosNumber(r)]).filter(r => r[1] != null).sort((a, b) => a[0].localeCompare(b[0]));
const mean = v => v.reduce((a, b) => a + b, 0) / v.length;
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');
const ymOf = d => d.getUTCFullYear() * 100 + d.getUTCMonth() + 1;
const iso = t => /^\d{8}$/.test(t) ? `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6)}` : t;

// prev: the ECOS block already in the file. Annual tables change once a year, so if prev already holds the latest year
// (and the same accounts) it is reused and only the monthly and daily series are pulled again. refresh forces a full pull.
async function collectEcos(key, prev = null, refresh = false) {
  const sample = key === 'sample';
  const items = await ecosItems(key, '501Y006');
  const all = items.filter(x => x.GRP_NAME === '업종코드').map(x => ({ code: x.ITEM_CODE, label: x.ITEM_NAME.trim(), end: +x.END_TIME }));
  const last = Math.max(...all.map(x => x.end)), first = last - 4;
  const wanted = sample ? all.filter(x => SAMPLE_INDUSTRIES.includes(x.code)) : all;
  const codes = wanted.map(x => x.code);
  const sameAccounts = prev?.accounts && Object.keys(prev.accounts).join() === ECOS_ACCOUNTS.map(a => a[0]).join();
  const reuse = !sample && !refresh && prev?.status === 'ok' && sameAccounts && prev.years?.[1] === last && prev.quantiles && prev.costs
    && Object.keys(prev.industries || {}).length === all.length;
  let industries = {}, quantiles = {}, costs = {};

  if (reuse) {
    ({ industries, quantiles, costs } = prev);
    log(`ECOS 업종 자료는 ${last}년까지 이미 있어 다시 받지 않음(--refresh로 강제)`);
  } else if (sample) {
    // The sample key returns 10 rows a call, so ask for one industry and one account at a time (the four the screens use).
    await pool(wanted, 1, async it => {
      const years = {};
      for (const [k, stat, account] of ECOS_ACCOUNTS.slice(0, 4)) {
        for (const [y, v] of Object.entries(accountYears(await ecosSearch(key, stat, 'A', first, last, [it.code, 'A', account]), [[k, stat, account]]))) Object.assign(years[y] ||= {}, v);
      }
      industries[it.code] = { label: it.label, name: splitLabel(it.label).name, years };
    });
  } else {
    // One call a table returns every industry and every account (about 40,000 rows); keep the whitelisted accounts.
    const years = Object.fromEntries(codes.map(c => [c, {}]));
    for (const stat of [...new Set(ECOS_ACCOUNTS.map(a => a[1]))]) {
      const by = await ecosByIndustry(key, stat, 'A', first, last, ['A'], codes);
      for (const c of codes) for (const [y, v] of Object.entries(accountYears(by[c] || [], ECOS_ACCOUNTS.filter(a => a[1] === stat)))) Object.assign(years[c][y] ||= {}, v);
    }
    for (const it of wanted) industries[it.code] = { label: it.label, name: splitLabel(it.label).name, years: years[it.code] };

    // 분위수 (501Y086) — 65 industries, 기업규모 종합. 기획서 P12: 중앙값과 중간 50% 구간.
    const qCodes = (await ecosItems(key, '501Y086')).filter(x => x.GRP_NAME === '업종코드').map(x => x.ITEM_CODE);
    const qBy = await ecosByIndustry(key, '501Y086', 'A', first, last, ['A'], qCodes);
    for (const c of qCodes) { const y = quantileYears(qBy[c] || []); if (Object.keys(y).length) quantiles[c] = y; }

    // 제조원가 구성 (501Y003) — manufacturing industries only; the others come back empty.
    const cBy = await ecosByIndustry(key, '501Y003', 'A', first, last, ['A'], codes.filter(c => c.startsWith('C')));
    for (const c of codes) { const y = costShares(cBy[c] || []); if (Object.keys(y).length) costs[c] = y; }
  }

  // KOSPI PER (주가이익비율) — monthly for two years and annual for ten, one call each.
  const now = new Date(), ym = d => d.getUTCFullYear() * 100 + d.getUTCMonth() + 1;
  const monthly = (await ecosSearch(key, '901Y014', 'M', ym(new Date(Date.UTC(now.getUTCFullYear() - 2, now.getUTCMonth(), 1))), ym(now), ['1110000']))
    .map(r => [r.TIME, Number(r.DATA_VALUE)]);
  const annual = (await ecosSearch(key, '901Y014', 'A', now.getUTCFullYear() - 10, now.getUTCFullYear(), ['1110000']))
    .map(r => [r.TIME, Number(r.DATA_VALUE)]);

  const macro = sample ? null : await collectMacro(key);

  return {
    name: '한국은행 ECOS', status: sample ? 'partial' : 'ok', extracted: today(),
    note: sample ? `체험용 공개 키로 ${wanted.length}개 업종만 받았어요. 개인 인증키를 넣으면 ${all.length}개 업종을 모두 받아요.` : `${all.length}개 업종`,
    tables: { industry: '501Y005 성장성 지표 · 501Y006 손익 지표 · 501Y007 자산/자본 지표 (제11차 한국표준산업분류, 기업규모 종합)', market: '901Y014 주식시장(월,년) · KOSPI 주가이익비율',
      quantiles: '501Y086 분위수 (1분위·중위수·3분위)', costs: '501Y003 제조원가명세서 (당기총제조비용 대비 %)',
      macro: '722Y001 기준금리 · 721Y001·817Y002 시장금리 · 731Y004·731Y001 원/달러 · 901Y009 소비자물가지수 · 902Y015 경제성장률' },
    accounts: Object.fromEntries(ECOS_ACCOUNTS.map(([k, stat, code, label]) => [k, { table: stat, code, label, unit: '%' }])),
    industryList: all.map(({ code, label }) => [code, label]),
    years: [first, last], industries, quantiles, costs,
    market: { kospiPer: { monthly: monthly.filter(r => Number.isFinite(r[1])), annual: annual.filter(r => Number.isFinite(r[1])) } },
    ...(macro ? { macro } : {}),
  };
}

// Rates, FX, prices and growth for discount-rate, inflation and currency defaults (기획서 01 P12, 18 2-2·2-3·R6).
// Every series is [[period, value]]; periods are 'YYYYMM', 'YYYY' or 'YYYYMMDD'. About a dozen calls: tables with several
// series are pulled once with '?' for the series position and split here.
async function collectMacro(key) {
  const now = new Date(), year = now.getUTCFullYear();
  const monthFrom = (year - 3) * 100 + 1, monthTo = ymOf(now);
  const one = (stat, cycle, from, to, items) => ecosSearch(key, stat, cycle, from, to, items).then(pairs);
  const many = async (stat, cycle, from, to, codes) => {
    const by = groupBy(await ecosSearch(key, stat, cycle, from, to, ['?']), 'ITEM_CODE1');
    return Object.fromEntries(codes.map(c => [c, pairs(by[c] || [])]));
  };
  const out = {};

  out.policyRate = { name: '한국은행 기준금리', unit: '연%', table: '722Y001',
    monthly: await one('722Y001', 'M', monthFrom, monthTo, ['0101000']), annual: await one('722Y001', 'A', year - 10, year, ['0101000']) };

  const bonds = [['gov1', '5030000', '국고채(1년)'], ['gov3', '5020000', '국고채(3년)'], ['gov5', '5040000', '국고채(5년)'], ['gov10', '5050000', '국고채(10년)'],
    ['cd91', '2010000', 'CD(91일)'], ['corpAA', '7020000', '회사채(3년, AA-)'], ['corpBBB', '7030000', '회사채(3년, BBB-)']];
  const codes721 = bonds.map(b => b[1]);
  const m721 = await many('721Y001', 'M', monthFrom, monthTo, codes721), a721 = await many('721Y001', 'A', year - 10, year, codes721);
  out.marketRates = { unit: '연%', table: '721Y001', series: Object.fromEntries(bonds.map(([k, code, name]) => [k, { name, monthly: m721[code], annual: a721[code] }])) };

  // Latest daily close (817Y002) for the discount-rate picker.
  const daily = [['gov3', '010200000'], ['gov10', '010210000'], ['corpAA', '010300000'], ['corpBBB', '010320000']];
  const d817 = await many('817Y002', 'D', ymd(new Date(now.getTime() - 14 * 864e5)), ymd(now), daily.map(d => d[1]));
  out.latestRates = { unit: '연%', table: '817Y002', series: {} };
  for (const [k, code] of daily) if (d817[code].length) { const [date, value] = d817[code].at(-1); out.latestRates.series[k] = { date: iso(date), value }; }

  // 원/달러 환율: 월평균·연평균과 최근 영업일 값. '지금 값(최근 한 달 평균)'은 최근 30일 일별 값의 단순평균.
  out.usdKrw = { name: '원/미국달러(매매기준율)', unit: '원', table: '731Y004 · 731Y001',
    monthly: await one('731Y004', 'M', monthFrom, monthTo, ['0000001', '0000100']), annual: await one('731Y004', 'A', year - 10, year, ['0000001', '0000100']) };
  const fxDaily = await one('731Y001', 'D', ymd(new Date(now.getTime() - 35 * 864e5)), ymd(now), ['0000001']);
  if (fxDaily.length) {
    const cut = ymd(new Date(now.getTime() - 30 * 864e5)), win = fxDaily.filter(r => r[0] > cut);
    out.usdKrw.latest = { date: iso(fxDaily.at(-1)[0]), value: fxDaily.at(-1)[1] };
    out.usdKrw.avg30 = { from: iso(win[0][0]), to: iso(win.at(-1)[0]), days: win.length, value: round(mean(win.map(r => r[1])), 2) };
  }

  // 소비자물가: ECOS publishes the index (2020=100). Year-over-year is computed here, not published by ECOS.
  const cpiM = await one('901Y009', 'M', (year - 4) * 100 + 1, monthTo, ['0']), cpiA = await one('901Y009', 'A', year - 12, year, ['0']);
  out.cpi = { name: '소비자물가지수(총지수)', unit: '2020=100', table: '901Y009', basis: '전년 동기 대비 상승률은 ECOS 지수에서 계산한 값',
    indexMonthly: cpiM.slice(-37), indexAnnual: cpiA, yoyMonthly: yoy(cpiM, 12).slice(-36), yoyAnnual: yoy(cpiA, 1) };

  // 경제성장률(한국, 902Y015): 연간과 최근 분기.
  out.gdpGrowth = { name: '한국 경제성장률', unit: '%', table: '902Y015',
    basis: '분기 값은 크기로 보아 전기 대비로 보이나 통계표 주석으로 확인하지 않았어요. 연간 값과 같은 기준으로 비교하지 마세요.', annual: await one('902Y015', 'A', year - 15, year, ['KOR']),
    quarterly: await one('902Y015', 'Q', `${year - 3}Q1`, `${year}Q4`, ['KOR']) };
  return { extracted: today(), series: out };
}

// ---------- KOSIS (한국거래소 통계) ----------

const KOSIS_TABLES = [
  ['kospiPer', 'DT_343_2010_S0033', '코스피 주가이익비율(PER)'],
  ['kospiPbr', 'DT_343_2010_S0034', '코스피 주가순자산비율(PBR)'],
  ['kosdaqPer', 'DT_343_2010_S0073', '코스닥 주가이익비율(PER)'],
  ['kosdaqPbr', 'DT_343_2010_S0074', '코스닥 주가순자산비율(PBR)'],
  ['kospiSector', 'DT_343_2010_S0052', '코스피 산업별 투자지표'],
  ['kosdaqSector', 'DT_343_2010_S0188', '코스닥 산업별 투자지표'],
];

// statisticsParameterData rows → [기간, 분류1, 분류2, 항목, 값, 단위]. 산업별 표는 PER·PBR·배당수익률 구분이 분류2에 있다.
// 빈 값·'-' 같은 숫자가 아닌 값은 0으로 바꾸지 않고 뺀다.
function kosisRows(list) {
  return list.map(r => [String(r.PRD_DE ?? ''), (r.C1_NM || '').trim(), (r.C2_NM || '').trim(), (r.ITM_NM || '').trim(), r.DT == null || String(r.DT).trim() === '' ? NaN : Number(r.DT), (r.UNIT_NM || '').trim()])
    .filter(r => r[0] && Number.isFinite(r[4]));
}

async function kosisTable(key, tblId) {
  const base = `https://kosis.kr/openapi/Param/statisticsParameterData.do?method=getList&apiKey=${key}&orgId=343&tblId=${tblId}&itmId=ALL&format=json&jsonVD=Y`;
  let lastErr = '';
  for (const prd of ['M', 'Y']) {
    for (const objs of ['&objL1=ALL', '&objL1=ALL&objL2=ALL']) {
      const json = await request(`${base}&prdSe=${prd}&newEstPrdCnt=${prd === 'M' ? 13 : 5}${objs}`);
      if (Array.isArray(json)) return kosisRows(json);
      lastErr = `${json.err || ''} ${json.errMsg || ''}`.trim();
      await sleep(150);
    }
  }
  throw new Error(`KOSIS ${tblId} ${lastErr}`);
}

async function collectKosis(key) {
  const tables = {}, errors = [];
  for (const [k, id, name] of KOSIS_TABLES) {
    try { tables[k] = { id, name, rows: await kosisTable(key, id) }; } catch (e) { errors.push(mask(e.message)); }
  }
  return { name: 'KOSIS · 한국거래소', status: errors.length ? (Object.keys(tables).length ? 'partial' : 'error') : 'ok', extracted: today(), tables, errors };
}

// ---------- OpenDART ----------

const DART = 'https://opendart.fss.or.kr/api';

// corpCode.xml comes as a one-file zip. Read it through the central directory.
function unzipFirst(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('zip: no end record');
  const cd = buf.readUInt32LE(eocd + 16);
  if (buf.readUInt32LE(cd) !== 0x02014b50) throw new Error('zip: bad central directory');
  const method = buf.readUInt16LE(cd + 10), size = buf.readUInt32LE(cd + 20), local = buf.readUInt32LE(cd + 42);
  const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
  const data = buf.subarray(start, start + size);
  return method === 0 ? data : zlib.inflateRawSync(data);
}

function parseCorpCodes(xml) {
  const tag = (s, t) => (s.match(new RegExp(`<${t}>([^<]*)</${t}>`)) || [])[1]?.trim() || '';
  return [...xml.matchAll(/<list>([\s\S]*?)<\/list>/g)].map(m => ({ corp: tag(m[1], 'corp_code'), name: tag(m[1], 'corp_name'), stock: tag(m[1], 'stock_code') }));
}

const amount = v => { const t = String(v ?? '').replace(/,/g, '').trim(); return t === '' || t === '-' ? null : Number.isFinite(+t) ? +t : null; };
const KEYS = [['sales', /^(매출액|수익\(매출액\)|영업수익)$/], ['op', /^영업이익(\(손실\))?$/], ['net', /^당기순이익(\(손실\))?$/]];

// fnlttMultiAcnt rows for one company and one report → {fs, rcept, years:{2025:[sales,op,net]}} in 억 원.
function pickAccounts(list, year) {
  for (const fs of ['CFS', 'OFS']) {
    const rows = list.filter(r => r.fs_div === fs && (r.sj_div === 'IS' || r.sj_div === 'CIS'));
    const found = KEYS.map(([, re]) => rows.find(r => re.test(String(r.account_nm).replace(/\s/g, ''))));
    if (found.some(r => !r)) continue;
    const years = {};
    [['thstrm', 0], ['frmtrm', 1], ['bfefrmtrm', 2]].forEach(([p, back]) => {
      const vals = found.map(r => amount(r[p + '_amount']));
      if (vals.every(v => v != null)) years[year - back] = vals.map(v => v / 1e8);
    });
    if (Object.keys(years).length) return { fs, rcept: found[0].rcept_no, currency: found[0].currency || 'KRW', years };
  }
  return null;
}

// fnlttSinglAcntAll rows → basic EPS in won for the current year, or null.
function pickEps(list) {
  const rows = list.filter(r => r.sj_div === 'IS' || r.sj_div === 'CIS');
  const hit = rows.find(r => r.account_id === 'ifrs-full_BasicEarningsLossPerShare')
    || rows.find(r => /기본주당/.test(r.account_nm) && !/우선주/.test(r.account_nm));
  return hit ? amount(hit.thstrm_amount) : null;
}

// Keep the longest run of consecutive years that ends at the latest year (validateRows needs it).
function toRows(years) {
  const ys = Object.keys(years).map(Number).sort((a, b) => a - b), out = [];
  for (let i = ys.length - 1; i >= 0; i--) {
    const y = ys[i], v = years[y];
    if (out.length && out[0][0] !== y + 1) break;
    if (!(v[0] > 0)) break;
    out.unshift([y, round(v[0]), round(v[1]), round(v[2])]);
  }
  return out.slice(-5);
}

const MARKET = { Y: 'KOSPI', K: 'KOSDAQ', N: 'KONEX' };
const CLS_OF = Object.fromEntries(Object.entries(MARKET).map(([k, v]) => [v, k]));
const DART_FIELDS = ['code', 'name', 'market', 'ksic', 'ecos', 'eps', 'fs', 'rcept', 'rows'];
// --skip-eps (or DART_EPS=0): do the cheap 100-company calls only; EPS stays pending (dart.epsTodo) for a later run.
const SKIP_EPS = process.argv.includes('--skip-eps') || process.env.DART_EPS === '0';
// DART_CORPCODE_FILE=/path/corpCode.zip: use a zip you already have instead of downloading the 3.6 MB list again.
const corpCodeZip = key => process.env.DART_CORPCODE_FILE ? fs.readFileSync(process.env.DART_CORPCODE_FILE) : request(`${DART}/corpCode.xml?crtfc_key=${key}`, 'buffer');

// Cheapest order: (1) 100-company 주요계정 calls tell who has a usable report, (2) 기업개황 only for those companies and
// only if the previous file does not already have them, (3) 기본 EPS — one call per company, the dear part — only for
// companies whose 접수번호 changed or that never got one. Run again later and a company with the same 접수번호 costs nothing.
// OpenDART answers HTTP 200 with a status code: 000 ok · 013 no data · 020 daily limit (20,000).
async function collectDart(key, industries, prev = null, opts = {}) {
  const year = opts.year || +(process.env.DART_YEAR || new Date().getUTCFullYear() - 1);
  const skipEps = opts.skipEps ?? SKIP_EPS;
  const before = (opts.reuse ?? !REFRESH) && prev?.status === 'ok' && prev.year === year && prev.fields?.join() === DART_FIELDS.join() ? prev : null;
  const old = new Map((before?.companies || []).map(c => [c[0], c]));
  const owed = new Set(before?.epsTodo || []);
  const stats = { corpCodes: 0, financeCalls: 0, companyCalls: 0, companyReused: 0, epsCalls: 0, epsReused: 0 };

  const corps = parseCorpCodes(unzipFirst(await corpCodeZip(key)).toString('utf8')).filter(c => /^\d{6}$/.test(c.stock));
  stats.corpCodes = corps.length;
  log(`DART 종목코드가 있는 고유번호 ${corps.length}개`);

  // 1) 주요계정: 100 companies per call; a 사업보고서 carries three years, so year and year-2 give five.
  const reports = {};
  const jobs = [];
  for (const y of [year, year - 2]) for (let i = 0; i < corps.length; i += 100) jobs.push([y, corps.slice(i, i + 100)]);
  stats.financeCalls = jobs.length;
  let fetched = 0;
  await pool(jobs, 3, async ([y, batch]) => {
    const j = await request(`${DART}/fnlttMultiAcnt.json?crtfc_key=${key}&corp_code=${batch.map(c => c.corp).join(',')}&bsns_year=${y}&reprt_code=11011`);
    if (j.status !== '000' && j.status !== '013') throw new Error(`DART ${j.status} ${j.message}`);
    for (const r of j.list || []) ((reports[r.stock_code] ||= {})[y] ||= []).push(r);
    log(`DART 주요계정 묶음 ${++fetched}/${jobs.length}`);
    await sleep(200);
  });

  const excluded = { noData: 0, missingAccount: 0, foreignCurrency: 0, shortHistory: 0, notListed: 0 };
  const picked = [];
  for (const c of corps) {
    const byYear = reports[c.stock];
    if (!byYear?.[year]) { excluded.noData++; continue; }
    const latest = pickAccounts(byYear[year], year);
    if (!latest) { excluded.missingAccount++; continue; }
    if (latest.currency !== 'KRW') { excluded.foreignCurrency++; continue; }
    const older = byYear[year - 2] && pickAccounts(byYear[year - 2].filter(r => r.fs_div === latest.fs), year - 2);
    const rows = toRows({ ...(older?.years || {}), ...latest.years });
    if (rows.length < 2) { excluded.shortHistory++; continue; }
    picked.push({ c, latest, rows, prev: old.get(c.stock) });
  }
  log(`DART 실적이 있는 회사 ${picked.length}개 (제외: 자료 없음 ${excluded.noData}, 필수 계정 없음 ${excluded.missingAccount}, 외화 ${excluded.foreignCurrency}, 연도 부족 ${excluded.shortHistory})`);

  // 2) 기업개황 (시장·업종코드): only for those companies, and not again if the previous file has them.
  const askInfo = [];
  for (const p of picked) {
    const o = p.prev;
    if (o && CLS_OF[o[2]] && o[3] != null) { p.info = { cls: CLS_OF[o[2]], ksic: o[3], name: o[1] }; stats.companyReused++; } else askInfo.push(p);
  }
  await pool(askInfo, 4, async p => {
    const j = await request(`${DART}/company.json?crtfc_key=${key}&corp_code=${p.c.corp}`);
    stats.companyCalls++;
    if (j.status === '020') throw new Error('DART 하루 호출 한도(20,000건)에 도달했어요. 다음 날 같은 명령을 다시 실행하면 받은 곳부터 이어서 받아요.');
    if (j.status === '000') p.info = { cls: j.corp_cls, ksic: j.induty_code, name: j.stock_name || j.corp_name };
    await sleep(60);
  });
  const listed = picked.filter(p => { const ok = ['Y', 'K', 'N'].includes(p.info?.cls); if (!ok) excluded.notListed++; return ok; });
  log(`DART 상장 회사 ${listed.length}개 (기업개황 새로 ${stats.companyCalls}건 · 이전 자료 재사용 ${stats.companyReused}건)`);

  // 3) 기본 EPS: reuse when the 접수번호 and 연결/별도 are unchanged and the earlier try finished.
  const needEps = [];
  for (const p of listed) {
    const o = p.prev;
    p.eps = null; p.pending = true;
    if (o && o[7] === p.latest.rcept && o[6] === p.latest.fs && !owed.has(p.c.stock)) { p.eps = o[5] ?? null; p.pending = false; stats.epsReused++; } else needEps.push(p);
  }
  if (!skipEps) {
    let stopped = false, done = 0;
    await pool(needEps, 4, async p => {
      if (stopped) return;
      try {
        const j = await request(`${DART}/fnlttSinglAcntAll.json?crtfc_key=${key}&corp_code=${p.c.corp}&bsns_year=${year}&reprt_code=11011&fs_div=${p.latest.fs}`);
        stats.epsCalls++;
        if (j.status === '020') { stopped = true; log('DART 하루 호출 한도에 도달해 EPS 수집을 멈춰요. 남은 회사는 다음 실행에서 이어 받아요.'); return; }
        if (j.status === '000') { p.eps = pickEps(j.list || []); p.pending = false; }
        else if (j.status === '013') p.pending = false; // 재무제표 자체가 없다 → EPS 없음으로 확정
      } catch { /* 네트워크 오류: 보류로 남겨 다음 실행에서 다시 받는다 */ }
      await sleep(60);
      if (++done % 200 === 0) log(`DART EPS 진행 ${done}/${needEps.length}`);
    });
  }

  const companies = listed.map(p => [p.c.stock, p.info.name || p.c.name, MARKET[p.info.cls], p.info.ksic || '', mapIndustry(p.info.ksic, industries) || '', p.eps, p.latest.fs, p.latest.rcept, p.rows])
    .sort((a, b) => a[0].localeCompare(b[0]));
  const epsTodo = listed.filter(p => p.pending).map(p => p.c.stock).sort();
  return { name: 'OpenDART', status: 'ok', extracted: today(), year, report: '사업보고서', excluded, stats, epsTodo,
    ...(epsTodo.length ? { note: `기본 EPS ${epsTodo.length}개사는 아직 받지 않았어요(다시 실행하면 이어서 받아요).` } : {}),
    fields: DART_FIELDS, companies };
}

// Peer medians of operating margin by 한국은행 업종 code, from the DART sample (plan: 자체 계산).
function peerStats(companies) {
  const groups = {};
  for (const c of companies) {
    if (!c[4]) continue;
    for (const r of c[8]) (((groups[c[4]] ||= {})[r[0]]) ||= []).push([c[0], r[1] > 0 ? r[2] / r[1] * 100 : null]);
  }
  const out = {};
  for (const [code, years] of Object.entries(groups)) {
    out[code] = {};
    for (const [y, list] of Object.entries(years)) {
      const vals = list.map(x => x[1]).filter(v => v != null);
      if (vals.length) out[code][y] = { median: round(median(vals), 2), mean: round(vals.reduce((a, b) => a + b, 0) / vals.length, 2), n: vals.length, excluded: list.length - vals.length };
    }
  }
  return out;
}

// ---------- 기획서 기재값 ----------

// Numbers written in the planning documents (Google Docs 01, 18) that the app will need as defaults. They are
// not fetched: Bank of Korea outlooks are published as releases, not ECOS series. Update `outlook` when the
// next 경제전망 comes out (Feb, May, Aug, Nov) and re-run. `verified: false` = not yet checked against the primary release.
const PLAN = {
  version: 1,
  note: '기획서에 적힌 값이에요. 한국은행 발표 원문과 아직 대조하지 않았어요. 화면에 쓸 때는 출처와 발표일을 함께 표시하세요.',
  inflationOutlook: { source: '한국은행 경제전망', announced: '2026-11-26', unit: '%', verified: false, doc: '기획서 18 2-3',
    cpi: { 2026: 2.7, 2027: 2.4, 2028: 2.1 }, previous: { announced: '2026-08', cpi: { 2027: 2.3 } },
    target: { value: 2, label: '물가안정목표', use: '평가법 V1 장기 성장의 ‘물가만큼’' } },
  wageDefault: { doc: '기획서 18 2-6', verified: false, unit: '%', year: 2027, value: 3.0,
    formula: '내년 물가 전망 + 최근 3년 실질임금 상승분(전국 임금 상승률 − 물가의 가운데 값)',
    inputs: { cpi: 2.4, realWage: 0.6, wageGrowth: { 2023: 2.8, 2024: 2.9, 2025: 2.9 }, cpiActual: { 2023: 3.6, 2024: 2.3, 2025: 2.1 } },
    source: '고용노동부 사업체노동력조사(한국경영자총협회 분석)' },
  defaults: { doc: '기획서 18 2-2·2-4', verified: false,
    level: 0, ratio: '최근 3년 가운데 값', costFollowsInflation: '내년 물가 전망만큼', fx: '지금 값(최근 한 달 평균)', oneOff: 0,
    newProduct: { 'little': 1, 'quite': 3, 'very': 5, unit: '% of 올해 매출' } },
  thresholds: { doc: '기획서 18 1-1', verified: false, note: '시험값이에요. 화장품 3사 시험 뒤 조정해요.', epsChange: 2, itemShare: 20, tenPercentShock: 10 },
  benchmark: { doc: '기획서 01 P12, 02 P1-10', verified: false, minFull: 5, individualOnly: [3, 4], hold: 2, note: '5개사 이상은 중앙값과 중간 50% 구간, 3~4개사는 개별 값만, 2개사 이하는 비교 보류' },
  theoreticalPer: { doc: '기획서 01', verified: false, formula: '(1 − g ÷ ROE) ÷ (r − g)', example: { roe: 10, r: 9, g: 3, per: 11.67 }, guard: 'r ≤ g 또는 ROE ≤ g이면 적용하지 않음' },
};

// ---------- output ----------

function readPrevious() {
  try {
    const text = fs.readFileSync(OUT, 'utf8');
    return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  } catch { return null; }
}

const needsKey = (name, env, how) => ({ name, status: 'needs-key', env, note: how });

async function main() {
  const prev = readPrevious() || {};
  const data = { version: 1, built: today() };

  const ecosKey = process.env.ECOS_API_KEY || 'sample';
  // Without a personal key, do not replace an earlier ECOS block with a new sample pull.
  if (!wants('ecos')) { data.ecos = prev.ecos; log('ECOS 건너뜀(--only): 이전 자료 유지'); }
  else if (!process.env.ECOS_API_KEY && prev.ecos?.industryList?.length) { data.ecos = prev.ecos; log('ECOS 개인 키 없음: 이전 자료 유지'); }
  else try { data.ecos = await collectEcos(ecosKey, prev.ecos, REFRESH); log(`ECOS 업종 ${Object.keys(data.ecos.industries).length}개 · 분위수 ${Object.keys(data.ecos.quantiles || {}).length}개 · 제조원가 ${Object.keys(data.ecos.costs || {}).length}개 · 거시 ${Object.keys(data.ecos.macro?.series || {}).length}종`); }
  catch (e) { log('ECOS 실패:', e.message); data.ecos = prev.ecos; }

  if (!wants('kosis')) { data.kosis = prev.kosis; log('KOSIS 건너뜀(--only): 이전 자료 유지'); }
  else if (process.env.KOSIS_API_KEY) {
    try { data.kosis = await collectKosis(process.env.KOSIS_API_KEY); log(`KOSIS 표 ${Object.keys(data.kosis.tables).length}개`); }
    catch (e) { log('KOSIS 실패:', e.message); data.kosis = prev.kosis; }
  } else data.kosis = prev.kosis?.status === 'ok' ? prev.kosis : needsKey('KOSIS · 한국거래소', 'KOSIS_API_KEY', 'kosis.kr 공유서비스에서 인증키를 발급받아 환경 변수에 넣으면 코스피·코스닥 PER·PBR과 산업별 투자지표를 받아요.');

  if (!wants('dart')) { data.dart = prev.dart; data.peers = prev.peers; log('DART 건너뜀(--only): 이전 자료 유지'); }
  else if (process.env.DART_API_KEY) {
    try {
      data.dart = await collectDart(process.env.DART_API_KEY, data.ecos?.industryList?.map(([code, label]) => ({ code, label })) || [], prev.dart);
      data.peers = peerStats(data.dart.companies);
      log(`DART 회사 ${data.dart.companies.length}개 · 요청 ${JSON.stringify(data.dart.stats)}${data.dart.epsTodo.length ? ` · EPS 보류 ${data.dart.epsTodo.length}개` : ''}`);
    } catch (e) { log('DART 실패:', e.message); data.dart = prev.dart; data.peers = prev.peers; }
  } else {
    data.dart = prev.dart?.status === 'ok' ? prev.dart : needsKey('OpenDART', 'DART_API_KEY', 'opendart.fss.or.kr에서 인증키를 발급받아 환경 변수에 넣으면 상장사 실적을 받아요.');
    data.peers = prev.peers;
  }

  data.plan = PLAN;

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const body = JSON.stringify(data);
  for (const k of SECRET) if (body.includes(k)) throw new Error('key found in output; not writing');
  fs.writeFileSync(OUT, `// Generated by scripts/collect-public-data.cjs on ${data.built}. Do not edit by hand.\nvar FINOTE_DATA=${body};\n`);
  log(`저장: ${path.relative(process.cwd(), OUT)} (${(body.length / 1024).toFixed(0)} KB)`);
}

module.exports = { collectDart, collectEcos, groupBy, ecosByIndustry, ecosSearch, request, PLAN, accountYears, quantileYears, costShares, yoy, splitLabel, coverage, section, mapIndustry, unzipFirst, parseCorpCodes, amount, pickAccounts, pickEps, toRows, peerStats, ecosRows, kosisRows };
if (require.main === module) main().catch(e => { console.error(mask(e.stack || e)); process.exit(1); });
