'use strict';
// Collect every balance-sheet line of the same annual filing Finote already uses (FinoteAuditStatements)
// from OpenDART fnlttSinglAcntAll, then classify interest-bearing debt and lease liabilities.
//
//   DART_API_KEY=...            OpenDART key (read from the environment, never written anywhere)
//   DART_CACHE_DIR=/some/dir     one JSON per company and filing; reruns make no network calls for cached ones
//   DART_CORPCODE_FILE=/x.zip    optional corpCode.zip already downloaded
//   node scripts/collect-debt.cjs [--concurrency=4] [--limit=N] [--write]
//
// One call per company (2,383 filings, well inside the 20,000 daily limit). Only the filing whose receipt
// number matches the one Finote already shows is used, so the debt total has the same date and scope
// as the other facts. --write updates dist/data/audit-statements.js with debt fields.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');

const ROOT = path.join(__dirname, '..');
const AUDIT = path.join(ROOT, 'dist/data/audit-statements.js');
const DART = 'https://opendart.fss.or.kr/api';
const args = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? true]));
const key = process.env.DART_API_KEY;
const cacheDir = process.env.DART_CACHE_DIR;
const sleep = ms => new Promise(r => setTimeout(r, ms));

function loadAudit() {
  const cx = vm.createContext({});
  vm.runInContext(fs.readFileSync(AUDIT, 'utf8') + ';this.A=FinoteAuditStatements;', cx);
  return cx.A;
}

// corpCode.xml arrives as a one-file zip: read the single local file entry.
function unzipFirst(buf) {
  const n = buf.readUInt16LE(26), m = buf.readUInt16LE(28), method = buf.readUInt16LE(8);
  let size = buf.readUInt32LE(18);
  const start = 30 + n + m;
  if (!size) { // sizes in the data descriptor: use the central directory instead
    const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    const cd = buf.readUInt32LE(eocd + 16);
    size = buf.readUInt32LE(cd + 20);
  }
  const data = buf.subarray(start, start + size);
  return method === 8 ? zlib.inflateRawSync(data) : data;
}

async function request(url, kind = 'json') {
  let last;
  for (let t = 0; t < 4; t++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return kind === 'buffer' ? Buffer.from(await res.arrayBuffer()) : await res.json();
    } catch (e) { last = e; await sleep(800 * (t + 1)); }
  }
  throw new Error(String(last?.message ?? last).replaceAll(key ?? '\u0000', '***'));
}

async function corpMap() {
  const zip = process.env.DART_CORPCODE_FILE ? fs.readFileSync(process.env.DART_CORPCODE_FILE) : await request(`${DART}/corpCode.xml?crtfc_key=${key}`, 'buffer');
  const xml = unzipFirst(zip).toString('utf8'), map = {};
  for (const [, b] of xml.matchAll(/<list>([\s\S]*?)<\/list>/g)) {
    const stock = (b.match(/<stock_code>(.*?)<\/stock_code>/)?.[1] ?? '').trim();
    if (/^\d{6}$/.test(stock)) map[stock] = b.match(/<corp_code>(.*?)<\/corp_code>/)[1];
  }
  return map;
}

// Balance-sheet line → 'debt' | 'lease' | 'contra' | null. Standard ifrs-full/dart tags first, then the
// Korean line name for company-specific lines ("-표준계정코드 미사용-").
const DEBT_TAG = /(Borrowings|BondsIssued|LoansReceived|CommercialPapers|ShorttermDebt|LongtermDebt|DebenturesIssued|CurrentPortionOfLongtermBorrowings)/i;
const LEASE_TAG = /LeaseLiabilities/i;
const EXCLUDE_NAME = /이자|미지급|충당|예수|보증금|매입채무|선수|파생|사채권|대여|채권|자산|합계|총계|부채계/;
const CONTRA_NAME = /할인발행차금|현재가치할인차금|전환권조정|신주인수권조정|교환권조정|상환할증금/;
// Redeemable convertible preference shares classified as liabilities are debt-like claims ahead of common equity.
const DEBT_NAME = /차입금|사채|유동성장기부채|단기부채|장기부채|기업어음|전자단기사채|차입부채|상환전환우선주|전환우선주부채/;
const LEASE_NAME = /리스부채|금융리스/;
function classify(row) {
  const id = row.account_id ?? '', name = (row.account_nm ?? '').replace(/\s/g, '');
  if (CONTRA_NAME.test(name)) return 'contra';
  if (/^ifrs-full_|^dart_/.test(id)) {
    if (LEASE_TAG.test(id)) return 'lease';
    if (DEBT_TAG.test(id) && !/Receivable|Assets|Interest|Derivative/i.test(id)) return 'debt';
  }
  if (EXCLUDE_NAME.test(name)) return null;
  if (LEASE_NAME.test(name)) return 'lease';
  if (DEBT_NAME.test(name)) return 'debt';
  return null;
}
const amount = s => { const n = Number(String(s ?? '').replace(/,/g, '')); return Number.isFinite(n) && String(s ?? '').trim() !== '' ? n : null; };

// A subtotal row ("차입금" covering "단기차입금"+"장기차입금" listed after it) would double count.
// Rows are kept in statement order; a row whose amount equals the sum of the classified rows that follow it
// in the same section (until the next unclassified row) is treated as a subtotal and dropped.
function summarize(list) {
  const bs = list.filter(r => r.sj_div === 'BS').sort((a, b) => Number(a.ord) - Number(b.ord));
  const rows = bs.map(r => ({ id: r.account_id, name: r.account_nm, kind: classify(r), value: amount(r.thstrm_amount) }));
  const kept = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r.kind || r.value === null) continue;
    let sum = 0, j = i + 1, n = 0;
    while (j < rows.length && rows[j].kind && rows[j].value !== null) { sum += rows[j].kind === 'contra' ? -Math.abs(rows[j].value) : rows[j].value; j++; n++; }
    if (r.kind !== 'contra' && n >= 2 && Math.abs(sum - r.value) <= Math.max(1, Math.abs(r.value) * 1e-6)) { r.subtotal = true; continue; }
    // A discount line counts only directly under a debt line (it may also belong to deposits or payables).
    if (r.kind === 'contra' && rows[i - 1]?.kind !== 'debt') continue;
    kept.push(r);
  }
  let debt = 0, lease = 0;
  for (const r of kept) {
    if (r.kind === 'debt') debt += r.value;
    else if (r.kind === 'lease') lease += r.value;
    else if (r.kind === 'contra') debt -= Math.abs(r.value);
  }
  // Borrowings can sit inside an aggregate "금융부채" line on the face of the statement; then the total is unknown.
  const hidden = rows.filter(r => !r.kind && r.value && (/^ifrs-full_(Current|Noncurrent)?FinancialLiabilities$/.test(r.id ?? '') ||
    /^(유동|비유동|단기|장기)?금융부채$/.test(String(r.name).replace(/\s/g, '')))).map(r => r.name);
  // With no borrowing line at all, a non-zero "기타금융부채" may be where the borrowings were put.
  if (!kept.some(r => r.kind === 'debt' && r.value)) hidden.push(...rows.filter(r => !r.kind && r.value && /OtherCurrentFinancialLiabilities|OtherNoncurrentFinancialLiabilities/.test(r.id ?? '') || !r.kind && r.value && /^기타(유동|비유동)?금융부채$/.test(String(r.name).replace(/\s/g, ''))).map(r => r.name));
  return { debt, lease, hidden, lines: kept.map(r => [r.kind, r.id, r.name, r.value]), liabilities: amount(bs.find(r => r.account_id === 'ifrs-full_Liabilities')?.thstrm_amount) };
}

async function fetchFiling(corp, year, scope) {
  const file = cacheDir && path.join(cacheDir, `${corp}-${year}-${scope}.json`);
  if (file && fs.existsSync(file)) return { j: JSON.parse(fs.readFileSync(file, 'utf8')), fresh: false };
  const j = await request(`${DART}/fnlttSinglAcntAll.json?crtfc_key=${key}&corp_code=${corp}&bsns_year=${year}&reprt_code=11011&fs_div=${scope}`);
  if (j.status === '020') throw new Error('OpenDART daily limit reached');
  if (file && (j.status === '000' || j.status === '013')) fs.writeFileSync(file, JSON.stringify(j));
  return { j, fresh: true };
}

async function main() {
  if (!key && !cacheDir) throw new Error('DART_API_KEY 또는 DART_CACHE_DIR가 필요해요.');
  if (cacheDir) fs.mkdirSync(cacheDir, { recursive: true });
  const A = loadAudit(), map = await corpMap();
  const todo = Object.entries(A.companies).slice(0, args.limit ? Number(args.limit) : undefined);
  const out = {}, stats = { companies: todo.length, calls: 0, matched: 0, receiptMismatch: 0, noData: 0, noCorp: 0, errors: 0 };
  let next = 0;
  async function worker() {
    while (next < todo.length) {
      const [code, a] = todo[next++];
      const corp = map[code];
      if (!corp) { stats.noCorp++; continue; }
      try {
        const year = Number(a.periodEnd.slice(0, 4));
        const { j, fresh } = await fetchFiling(corp, year, a.scope);
        if (fresh) { stats.calls++; await sleep(120); }
        if (j.status !== '000' || !j.list?.length) { stats.noData++; continue; }
        if (j.list[0].rcept_no !== a.receipt) { stats.receiptMismatch++; continue; }
        out[code] = summarize(j.list);
        stats.matched++;
      } catch (e) {
        if (/daily limit/.test(e.message)) throw e;
        stats.errors++;
      }
    }
  }
  await Promise.all(Array.from({ length: Number(args.concurrency ?? 4) }, worker));
  if (args.out) fs.writeFileSync(args.out, JSON.stringify({ stats, companies: out }));
  if (args.write) {
    // Only complete runs are written: a company missing from this run keeps no debt total.
    for (const [code, a] of Object.entries(A.companies)) {
      delete a.debtTotal; delete a.leaseTotal;
      const r = out[code];
      // Written only when nothing can hide borrowings and the total is not clearly below the borrowings
      // Finote already confirmed from the same filing (10% tolerance for gross/carrying differences).
      const short = Number.isFinite(a.debtFloor) && a.debtFloor > 0 && r && r.debt < a.debtFloor * 0.9;
      if (r && !r.hidden.length && !short && (r.liabilities === null || r.debt + r.lease <= r.liabilities + 1)) { a.debtTotal = r.debt; a.leaseTotal = r.lease; }
    }
    A.coverage.debtCollected = Object.values(A.companies).filter(a => Number.isFinite(a.debtTotal)).length;
    const src = fs.readFileSync(AUDIT, 'utf8'), head = src.split('\n').filter(l => l.startsWith('//'));
    if (!head.some(l => l.includes('collect-debt.cjs'))) head.push('// Interest-bearing debt and lease liabilities: scripts/collect-debt.cjs (same filing, fnlttSinglAcntAll balance sheet).');
    fs.writeFileSync(AUDIT, head.join('\n') + '\nconst FinoteAuditStatements=' + JSON.stringify(A) + ';\n');
  }
  console.log(JSON.stringify(stats));
}
if (require.main === module) main().catch(e => { console.error(String(e.message).replaceAll(key ?? '\u0000', '***')); process.exit(1); });
module.exports = { classify, summarize };
