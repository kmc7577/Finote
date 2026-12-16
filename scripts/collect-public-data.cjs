#!/usr/bin/env node
'use strict';
// Collects the public data sources named in the planning doc into dist/data/public-data.js.
//
//   OpenDART      listed companies' annual results          needs DART_API_KEY
//   한국은행 ECOS  기업경영분석 industry ratios, KOSPI PER     ECOS_API_KEY, or the public
//                                                            'sample' key for a small subset
//   KOSIS         한국거래소 index and sector PER·PBR         needs KOSIS_API_KEY
//
// Keys are read from environment variables only. They are never written to the output
// file and are masked in every log line. A source without a key keeps its previous
// data (if any) and is marked as needing a key.
//
// Run from the repository root:
//   node scripts/collect-public-data.cjs            (behind an HTTPS proxy: NODE_USE_ENV_PROXY=1)

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const OUT = path.join(__dirname, '..', 'dist', 'data', 'public-data.js');
const SECRET = [process.env.DART_API_KEY, process.env.ECOS_API_KEY, process.env.KOSIS_API_KEY].filter(Boolean);
const mask = s => SECRET.reduce((t, k) => t.split(k).join('***'), String(s));
const log = (...a) => console.log(mask(a.join(' ')));
const today = () => new Date().toISOString().slice(0, 10);
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Optional resume cache (DART_CACHE_DIR): responses are stored by a hash of the URL, never the URL itself.
const CACHE = process.env.DART_CACHE_DIR;
const cachePath = url => path.join(CACHE, require('node:crypto').createHash('sha256').update(url).digest('hex'));
async function request(url, kind = 'json', tries = kind === 'json' ? 3 : 2) {
  if (CACHE && url.includes('opendart.fss.or.kr')) {
    fs.mkdirSync(CACHE, { recursive: true });
    const f = cachePath(url);
    if (fs.existsSync(f)) { const b = fs.readFileSync(f); return kind === 'json' ? JSON.parse(b) : b; }
    const out = await requestOnce(url, kind, tries);
    const ok = kind !== 'json' || out.status === '000' || out.status === '013';
    if (ok) fs.writeFileSync(f, kind === 'json' ? JSON.stringify(out) : out);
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
const ECOS_ACCOUNTS = [['sales', '501Y005', '506', '매출액증가율'], ['opm', '501Y006', '611', '매출액영업이익률'],
  ['npm', '501Y006', '610', '매출액순이익률'], ['roe', '501Y006', '606', '자기자본순이익률']];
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

async function ecosItems(key, stat) {
  const per = key === 'sample' ? 10 : 1000, rows = [];
  for (let s = 1; ; s += per) {
    const json = await request(`${ECOS}/StatisticItemList/${key}/json/kr/${s}/${s + per - 1}/${stat}`);
    const got = ecosRows(json);
    rows.push(...got);
    if (got.length < per || rows.length >= (json.StatisticItemList?.list_total_count || 0)) break;
  }
  return rows;
}

async function ecosSearch(key, stat, cycle, from, to, items) {
  return ecosRows(await request(`${ECOS}/StatisticSearch/${key}/json/kr/1/${key === 'sample' ? 10 : 1000}/${stat}/${cycle}/${from}/${to}/${items.join('/')}`));
}

async function collectEcos(key) {
  const sample = key === 'sample';
  const items = await ecosItems(key, '501Y006');
  const all = items.filter(x => x.GRP_NAME === '업종코드').map(x => ({ code: x.ITEM_CODE, label: x.ITEM_NAME.trim(), end: +x.END_TIME }));
  const last = Math.max(...all.map(x => x.end)), first = last - 4;
  const wanted = sample ? all.filter(x => SAMPLE_INDUSTRIES.includes(x.code)) : all;
  const industries = {};
  await pool(wanted, sample ? 1 : 3, async it => {
    const years = {};
    for (const [k, stat, account] of ECOS_ACCOUNTS) {
      for (const r of await ecosSearch(key, stat, 'A', first, last, [it.code, 'A', account])) {
        const v = Number(r.DATA_VALUE);
        if (r.DATA_VALUE != null && r.DATA_VALUE !== '' && Number.isFinite(v)) (years[r.TIME] ||= {})[k] = v;
      }
      await sleep(120);
    }
    industries[it.code] = { label: it.label, name: splitLabel(it.label).name, years };
  });

  // KOSPI PER (주가이익비율) — monthly for two years and annual for ten.
  const now = new Date(), ym = d => d.getUTCFullYear() * 100 + d.getUTCMonth() + 1;
  const end = ym(now), start = ym(new Date(Date.UTC(now.getUTCFullYear() - 2, now.getUTCMonth(), 1)));
  const monthly = [];
  for (let s = start; s <= end;) {
    const y = Math.floor(s / 100), m = s % 100, e = Math.min(end, ym(new Date(Date.UTC(y, m - 1 + 9, 1))));
    for (const r of await ecosSearch(key, '901Y014', 'M', s, e, ['1110000'])) monthly.push([r.TIME, Number(r.DATA_VALUE)]);
    s = ym(new Date(Date.UTC(y, m - 1 + 10, 1)));
    await sleep(120);
  }
  const annual = (await ecosSearch(key, '901Y014', 'A', now.getUTCFullYear() - 10, now.getUTCFullYear(), ['1110000']))
    .map(r => [r.TIME, Number(r.DATA_VALUE)]);

  return {
    name: '한국은행 ECOS', status: sample ? 'partial' : 'ok', extracted: today(),
    note: sample ? `체험용 공개 키로 ${wanted.length}개 업종만 받았어요. 개인 인증키를 넣으면 ${all.length}개 업종을 모두 받아요.` : `${all.length}개 업종`,
    tables: { industry: '501Y005 성장성 지표 · 501Y006 손익 지표 (제11차 한국표준산업분류, 기업규모 종합)', market: '901Y014 주식시장(월,년) · KOSPI 주가이익비율' },
    industryList: all.map(({ code, label }) => [code, label]),
    years: [first, last], industries,
    market: { kospiPer: { monthly: monthly.filter(r => Number.isFinite(r[1])), annual: annual.filter(r => Number.isFinite(r[1])) } },
  };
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

async function collectDart(key, industries) {
  const year = +(process.env.DART_YEAR || new Date().getUTCFullYear() - 1);
  const corps = parseCorpCodes(unzipFirst(await request(`${DART}/corpCode.xml?crtfc_key=${key}`, 'buffer')).toString('utf8'))
    .filter(c => /^\d{6}$/.test(c.stock));
  log(`DART 상장 고유번호 ${corps.length}개`);

  const info = {};
  await pool(corps, 4, async c => {
    const j = await request(`${DART}/company.json?crtfc_key=${key}&corp_code=${c.corp}`);
    if (j.status === '000') info[c.corp] = { cls: j.corp_cls, ksic: j.induty_code, name: j.stock_name || j.corp_name };
    await sleep(60);
  });
  const listed = corps.filter(c => ['Y', 'K', 'N'].includes(info[c.corp]?.cls));
  log(`상장 회사 ${listed.length}개`);

  const reports = {};
  const jobs = [];
  for (const y of [year, year - 2]) for (let i = 0; i < listed.length; i += 100) jobs.push([y, listed.slice(i, i + 100)]);
  let fetched = 0;
  await pool(jobs, 3, async ([y, batch]) => {
    const j = await request(`${DART}/fnlttMultiAcnt.json?crtfc_key=${key}&corp_code=${batch.map(c => c.corp).join(',')}&bsns_year=${y}&reprt_code=11011`);
    if (j.status !== '000' && j.status !== '013') throw new Error(`DART ${j.status} ${j.message}`);
    for (const r of j.list || []) ((reports[r.stock_code] ||= {})[y] ||= []).push(r);
    log(`DART 주요계정 묶음 ${++fetched}/${jobs.length}`);
    await sleep(200);
  });

  let done = 0;
  const companies = [], excluded = { noData: 0, missingAccount: 0, foreignCurrency: 0, shortHistory: 0 };
  await pool(listed, 4, async c => {
    const byYear = reports[c.stock];
    if (!byYear) { excluded.noData++; return; }
    const latest = byYear[year] && pickAccounts(byYear[year], year);
    if (!latest) { excluded.missingAccount++; return; }
    if (latest.currency !== 'KRW') { excluded.foreignCurrency++; return; }
    const older = byYear[year - 2] && pickAccounts(byYear[year - 2].filter(r => r.fs_div === latest.fs), year - 2);
    const rows = toRows({ ...(older?.years || {}), ...latest.years });
    if (rows.length < 2) { excluded.shortHistory++; return; }
    let eps = null;
    const j = await request(`${DART}/fnlttSinglAcntAll.json?crtfc_key=${key}&corp_code=${c.corp}&bsns_year=${year}&reprt_code=11011&fs_div=${latest.fs}`);
    if (j.status === '000') eps = pickEps(j.list || []);
    await sleep(60);
    if (++done % 200 === 0) log(`DART EPS 진행 ${done}/${listed.length}`);
    const it = info[c.corp];
    companies.push([c.stock, it.name || c.name, MARKET[it.cls], it.ksic || '', mapIndustry(it.ksic, industries) || '', eps, latest.fs, latest.rcept, rows]);
  });
  companies.sort((a, b) => a[0].localeCompare(b[0]));
  return { name: 'OpenDART', status: 'ok', extracted: today(), year, report: '사업보고서', excluded,
    fields: ['code', 'name', 'market', 'ksic', 'ecos', 'eps', 'fs', 'rcept', 'rows'], companies };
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
  if (!process.env.ECOS_API_KEY && prev.ecos?.industryList?.length) { data.ecos = prev.ecos; log('ECOS 개인 키 없음: 이전 자료 유지'); }
  else try { data.ecos = await collectEcos(ecosKey); log(`ECOS 업종 ${Object.keys(data.ecos.industries).length}개`); }
  catch (e) { log('ECOS 실패:', e.message); data.ecos = prev.ecos; }

  if (process.env.KOSIS_API_KEY) {
    try { data.kosis = await collectKosis(process.env.KOSIS_API_KEY); log(`KOSIS 표 ${Object.keys(data.kosis.tables).length}개`); }
    catch (e) { log('KOSIS 실패:', e.message); data.kosis = prev.kosis; }
  } else data.kosis = prev.kosis?.status === 'ok' ? prev.kosis : needsKey('KOSIS · 한국거래소', 'KOSIS_API_KEY', 'kosis.kr 공유서비스에서 인증키를 발급받아 환경 변수에 넣으면 코스피·코스닥 PER·PBR과 산업별 투자지표를 받아요.');

  if (process.env.DART_API_KEY) {
    try {
      data.dart = await collectDart(process.env.DART_API_KEY, data.ecos?.industryList?.map(([code, label]) => ({ code, label })) || []);
      data.peers = peerStats(data.dart.companies);
      log(`DART 회사 ${data.dart.companies.length}개`);
    } catch (e) { log('DART 실패:', e.message); data.dart = prev.dart; data.peers = prev.peers; }
  } else {
    data.dart = prev.dart?.status === 'ok' ? prev.dart : needsKey('OpenDART', 'DART_API_KEY', 'opendart.fss.or.kr에서 인증키를 발급받아 환경 변수에 넣으면 상장사 실적을 받아요.');
    data.peers = prev.peers;
  }

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const body = JSON.stringify(data);
  for (const k of SECRET) if (body.includes(k)) throw new Error('key found in output; not writing');
  fs.writeFileSync(OUT, `// Generated by scripts/collect-public-data.cjs on ${data.built}. Do not edit by hand.\nvar FINOTE_DATA=${body};\n`);
  log(`저장: ${path.relative(process.cwd(), OUT)} (${(body.length / 1024).toFixed(0)} KB)`);
}

module.exports = { splitLabel, coverage, section, mapIndustry, unzipFirst, parseCorpCodes, amount, pickAccounts, pickEps, toRows, peerStats, ecosRows, kosisRows };
if (require.main === module) main().catch(e => { console.error(mask(e.stack || e)); process.exit(1); });
