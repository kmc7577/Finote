#!/usr/bin/env node
/*
 * 추세 모드(S2)가 쓰는 자료를 trend/src/data.js로 만든다. 사람이 고쳐 쓰지 않는다.
 *
 *   node trend/tools/make-data.cjs [공공 자료 파일]
 *
 * - 기업 3곳의 5년 실적·EPS·출처는 기존 앱(dist/finance.js)의 값을 그대로 가져온다.
 * - 업종 지표는 공공 자료 수집 결과(dist/data/public-data.js, PR #6·claude/kosis-collect)에서
 *   이 파일이 쓰는 업종만 골라 담는다. 파일 경로를 주지 않으면 dist/data/public-data.js를 읽는다.
 * - 인증키는 읽지도 쓰지도 않는다. 자료 파일에 키처럼 보이는 문자열이 있으면 멈춘다.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..', '..');
const financePath = path.join(root, 'dist', 'finance.js');
const publicPath = path.resolve(process.argv[2] || path.join(root, 'dist', 'data', 'public-data.js'));
const outPath = path.join(root, 'trend', 'src', 'data.js');

// 회사 → 한국은행 업종(기존 앱 공공 자료 브랜치의 ecos 값과 같음) → 거래소 업종(KSIC 앞 두 자리 대응)
const LINK = {
  ss: { ecos: 'C26', ksic: '26', krx: '전기·전자', market: '코스피' },
  sk: { ecos: 'C262', ksic: '26', krx: '전기·전자', market: '코스피' },
  nv: { ecos: 'J63', ksic: '63', krx: 'IT 서비스', market: '코스피' },
};

function loadCompanies() {
  const code = fs.readFileSync(financePath, 'utf8') + '\n;this.__companies = companies;';
  const ctx = {};
  vm.runInNewContext(code, ctx, { filename: financePath });
  return ctx.__companies.map((c) => {
    if (!LINK[c.id]) throw new Error(`대응표에 없는 회사: ${c.id}`);
    return {
      id: c.id,
      name: c.name,
      code: c.code,
      industry: c.industry,
      eps: c.eps,
      rows: c.rows,
      sources: c.sources,
      caveat: c.caveat || '',
      context: c.context || '',
      question: c.question || '',
      check: c.check || '',
      ...LINK[c.id],
    };
  });
}

function loadPublic() {
  const text = fs.readFileSync(publicPath, 'utf8');
  if (/crtfc_key=|apiKey=[A-Za-z0-9]{8,}|serviceKey=/i.test(text)) throw new Error('공공 자료 파일에 키처럼 보이는 문자열이 있어 멈춰요');
  const ctx = { window: {} };
  vm.runInNewContext(text, ctx, { filename: publicPath });
  const D = ctx.FINOTE_DATA || ctx.window.FINOTE_DATA;
  if (!D || !D.ecos || !D.kosis) throw new Error('공공 자료 파일 형식이 맞지 않아요');
  return D;
}

function pickEcos(D, codes) {
  const out = {};
  for (const code of codes) {
    const ind = D.ecos.industries && D.ecos.industries[code];
    if (!ind) continue;
    const years = {};
    for (const [y, v] of Object.entries(ind.years)) years[y] = { sales: v.sales, opm: v.opm };
    out[code] = { label: ind.label, name: ind.name, years };
  }
  return {
    name: D.ecos.name,
    table: D.ecos.tables.industry,
    extracted: D.ecos.extracted,
    status: D.ecos.status,
    note: '한국은행 기업경영분석은 상장·비상장 법인을 합친 업종 집계예요. 회사의 연결 실적과 기준이 달라 참고값으로만 써요.',
    industries: out,
  };
}

function pickKosis(D, sectors) {
  const t = D.kosis.tables.kospiSector;
  const kp = D.kosis.tables.kospiPer;
  const months = [...new Set(t.rows.map((r) => r[0]))].sort();
  const val = (name, m, kind) => {
    const row = t.rows.find((r) => r[0] === m && r[1] === name && r[2] === kind);
    return row && Number.isFinite(row[4]) ? row[4] : null;
  };
  const sectorOut = {};
  for (const name of sectors) {
    sectorOut[name] = months.map((m) => [m, val(name, m, '주가이익비율'), val(name, m, '주가순자산비율'), val(name, m, '배당수익률')]);
  }
  const kospi = kp.rows.filter((r) => r[1] === 'KOSPI').map((r) => [r[0], r[4]]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return {
    name: D.kosis.name,
    extracted: D.kosis.extracted,
    sectorTable: `${t.id} ${t.name}`,
    kospiTable: `${kp.id} ${kp.name}`,
    note: '한국거래소가 상장 종목을 업종별로 묶어 계산한 시장 배수예요. 시장 가격이 반영된 값이라 회사에 그대로 적용하는 배수가 아니에요. 업종 대응은 Finote가 정했어요.',
    sectors: sectorOut,
    kospi,
  };
}

const companies = loadCompanies();
const D = loadPublic();
const data = {
  built: D.built || null,
  source: {
    companies: 'dist/finance.js (기존 Finote 앱 내장 3사)',
    public: path.relative(root, publicPath).startsWith('..') ? '공공 자료 수집 결과(dist/data/public-data.js, claude/kosis-collect)' : path.relative(root, publicPath),
  },
  companies,
  ecos: pickEcos(D, [...new Set(companies.map((c) => c.ecos))]),
  kosis: pickKosis(D, [...new Set(companies.map((c) => c.krx))]),
};

// 숫자·글자만 든 배열은 한 줄로 접어 읽기 쉽게 한다.
const body = JSON.stringify(data, null, 1).replace(/\[\s+([^\[\]{}]*?)\s+\]/g, (m, inner) => '[' + inner.replace(/\s*\n\s*/g, ' ') + ']');
if (/<\/script/i.test(body)) throw new Error('자료에 </script 문자열이 있어요');
const out = `/* 자동 생성: node trend/tools/make-data.cjs (${data.built || '날짜 없음'}). 사람이 고쳐 쓰지 않는다. */
(function (root) {
  const DATA = ${body};
  if (typeof module === 'object' && module.exports) module.exports = DATA;
  else root.FinoteTrendData = DATA;
})(typeof globalThis !== 'undefined' ? globalThis : this);
`;
fs.writeFileSync(outPath, out);
console.log(`만들었어요: ${path.relative(root, outPath)} (${Buffer.byteLength(out)} bytes, 기업 ${companies.length}곳, 한국은행 업종 ${Object.keys(data.ecos.industries).length}개, 거래소 업종 ${Object.keys(data.kosis.sectors).length}개)`);
