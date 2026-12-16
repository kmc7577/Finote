// Public data: collection parsing (scripts/collect-public-data.cjs) and the app's DART company shape.
// All inputs below are virtual. Run: node tests/public-data.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const P = require('../scripts/collect-public-data.cjs');

const INDUSTRIES = [
  ['ZZZ00', '전산업'], ['C', 'C 제조업'], ['C26', 'C26 전자부품, 컴퓨터, 영상, 음향 및 통신장비'],
  ['C262', 'C261,2 반도체 및 전자부품'], ['C264', 'C264 통신 및 방송 장비'], ['C104', 'C101-4 육류, 수산물, 과실 가공 및 유지, 낙농제품'],
  ['E', 'E37-39 하수 · 폐기물 처리, 원료재생업 '], ['E382', 'E37, E381,2, E39 하수 · 폐수 · 분뇨처리'],
  ['M714', 'M714,7153,716 기타 전문 서비스업'], ['J', 'J 정보통신업'], ['J63', 'J63 정보서비스업'],
].map(([code, label]) => ({ code, label }));

test('ECOS 업종 이름에서 코드 부분을 떼어 낸다', () => {
  assert.equal(P.splitLabel('C261,2 반도체 및 전자부품').name, '반도체 및 전자부품');
  assert.equal(P.splitLabel('C261,2 반도체 및 전자부품').code, 'C261,2');
  assert.equal(P.splitLabel('E37, E381,2, E39 하수 · 폐수').code, 'E37, E381,2, E39');
  assert.equal(P.splitLabel('전산업').name, '전산업');
  assert.equal(P.splitLabel('B 광업').name, '광업');
});

test('업종 코드 범위를 펼친다', () => {
  assert.equal(P.coverage('C261,2').join(' '), 'C261 C262');
  assert.equal(P.coverage('C101-4').join(' '), 'C101 C102 C103 C104');
  assert.equal(P.coverage('E37-39').join(' '), 'E37 E38 E39');
  assert.equal(P.coverage('E37, E381,2, E39').join(' '), 'E37 E381 E382 E39');
  assert.equal(P.coverage('M714,7153,716').join(' '), 'M714 M7153 M716');
});

test('DART 업종코드를 가장 구체적인 한국은행 업종에 대응한다', () => {
  assert.equal(P.mapIndustry('261', INDUSTRIES), 'C262');      // 반도체 제조업
  assert.equal(P.mapIndustry('26110', INDUSTRIES), 'C262');
  assert.equal(P.mapIndustry('264', INDUSTRIES), 'C264');
  assert.equal(P.mapIndustry('263', INDUSTRIES), 'C26');       // 3자리 업종이 없으면 2자리
  assert.equal(P.mapIndustry('102', INDUSTRIES), 'C104');      // C101-4 범위
  assert.equal(P.mapIndustry('29', INDUSTRIES), 'C');          // 2자리도 없으면 대분류
  assert.equal(P.mapIndustry('63120', INDUSTRIES), 'J63');
  assert.equal(P.mapIndustry('7153', INDUSTRIES), 'M714');
  assert.equal(P.mapIndustry('382', INDUSTRIES), 'E382');
  assert.equal(P.mapIndustry('383', INDUSTRIES), 'E');         // E383은 목록에 없음
  assert.equal(P.mapIndustry('641', INDUSTRIES), null);        // 금융업은 기업경영분석에 없음
  assert.equal(P.mapIndustry('', INDUSTRIES), null);
});

// fnlttMultiAcnt 형식의 가상 응답 (원 단위)
const acc = (fs, nm, th, fr, bf) => ({ fs_div: fs, sj_div: 'IS', account_nm: nm, rcept_no: '20990301000001', currency: 'KRW', thstrm_amount: th, frmtrm_amount: fr, bfefrmtrm_amount: bf });

test('주요계정에서 연결을 우선하고 억 원으로 바꾼다', () => {
  const list = [
    acc('OFS', '매출액', '50,000,000,000', '40,000,000,000', '30,000,000,000'),
    acc('OFS', '영업이익', '5,000,000,000', '4,000,000,000', '3,000,000,000'),
    acc('OFS', '당기순이익', '4,000,000,000', '3,000,000,000', '2,000,000,000'),
    acc('CFS', '매출액', '100,000,000,000', '80,000,000,000', '60,000,000,000'),
    acc('CFS', '영업이익', '-2,000,000,000', '6,000,000,000', '-'),
    acc('CFS', '당기순이익(손실)', '-3,000,000,000', '5,000,000,000', '1,000,000,000'),
  ];
  const got = P.pickAccounts(list, 2099);
  assert.equal(got.fs, 'CFS');
  assert.equal(JSON.stringify(got.years), JSON.stringify({ 2099: [1000, -20, -30], 2098: [800, 60, 50] })); // 2097은 '-'라 제외
});

test('연결에 필수 계정이 없으면 별도를 쓴다', () => {
  const list = [
    acc('CFS', '매출액', '100', '90', '80'),
    acc('OFS', '매출액', '500,000,000', '400,000,000', '300,000,000'),
    acc('OFS', '영업이익', '50,000,000', '40,000,000', '30,000,000'),
    acc('OFS', '당기순이익', '0', '0', '0'),
  ];
  const got = P.pickAccounts(list, 2099);
  assert.equal(got.fs, 'OFS');
  assert.equal(got.years[2099].join(), '5,0.5,0');
  assert.equal(P.pickAccounts([acc('CFS', '이자수익', '1', '1', '1')], 2099), null);
});

test('연속 연도만 남기고 매출이 0 이하인 해에서 멈춘다', () => {
  assert.equal(JSON.stringify(P.toRows({ 2095: [10, 1, 1], 2097: [12, 1, 1], 2098: [13, 1, 1], 2099: [14, 2, 1] })), '[[2097,12,1,1],[2098,13,1,1],[2099,14,2,1]]');
  assert.equal(JSON.stringify(P.toRows({ 2098: [0, -1, -1], 2099: [5, 1, 1] })), '[[2099,5,1,1]]');
});

test('기본 EPS는 보통주 기본주당이익을 고른다', () => {
  const rows = [
    { sj_div: 'IS', account_id: '-표준계정코드 미사용-', account_nm: '우선주 기본주당이익', thstrm_amount: '1,250' },
    { sj_div: 'IS', account_id: '-표준계정코드 미사용-', account_nm: '보통주 기본주당이익', thstrm_amount: '1,200' },
  ];
  assert.equal(P.pickEps(rows), 1200);
  assert.equal(P.pickEps([{ sj_div: 'CIS', account_id: 'ifrs-full_BasicEarningsLossPerShare', account_nm: '기본주당손실', thstrm_amount: '-350' }]), -350);
  assert.equal(P.pickEps([]), null);
});

test('고유번호 zip을 풀고 상장 종목만 읽는다', () => {
  const xml = Buffer.from('<result><list><corp_code>00000001</corp_code><corp_name>가상 B사</corp_name><stock_code>999990</stock_code></list><list><corp_code>00000002</corp_code><corp_name>가상 비상장</corp_name><stock_code> </stock_code></list></result>');
  const data = zlib.deflateRawSync(xml), name = Buffer.from('CORPCODE.xml');
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(xml.length, 22); local.writeUInt16LE(name.length, 26);
  const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(8, 10); cd.writeUInt32LE(data.length, 20); cd.writeUInt32LE(xml.length, 24); cd.writeUInt16LE(name.length, 28); cd.writeUInt32LE(0, 42);
  const cdStart = 30 + name.length + data.length;
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(46 + name.length, 12); end.writeUInt32LE(cdStart, 16);
  const zip = Buffer.concat([local, name, data, cd, name, end]);
  const corps = P.parseCorpCodes(P.unzipFirst(zip).toString('utf8'));
  assert.equal(corps.length, 2);
  assert.equal(corps.filter(c => /^\d{6}$/.test(c.stock)).map(c => c.name).join(), '가상 B사');
});

test('상장사 영업이익률 중앙값은 매출 0 이하를 빼고 센다', () => {
  const co = (code, rows) => [code, '', 'KOSPI', '261', 'C262', null, 'CFS', '', rows];
  const stats = P.peerStats([co('1', [[2099, 100, 10, 5]]), co('2', [[2099, 100, 30, 5]]), co('3', [[2099, 100, -20, 5]]), co('4', [[2099, 0, 1, 1]])]);
  assert.equal(stats.C262[2099].n, 3);
  assert.equal(stats.C262[2099].excluded, 1);
  assert.equal(stats.C262[2099].median, 10); // -20%, 10%, 30% — 영업손실은 제외 사유가 아님
});

test('ECOS 오류 응답은 자료 없음과 실제 오류를 구분한다', () => {
  assert.equal(P.ecosRows({ RESULT: { CODE: 'INFO-200', MESSAGE: '해당하는 데이터가 없습니다.' } }).length, 0);
  assert.throws(() => P.ecosRows({ RESULT: { CODE: 'ERROR-301', MESSAGE: 'sample은 최대 10건' } }), /ERROR-301/);
});

test('앱은 DART 회사를 기본 기업과 같은 형태로 읽는다', () => {
  const ctx = vm.createContext({});
  vm.runInContext(readFileSync(join(__dirname, '..', 'dist', 'finance.js'), 'utf8'), ctx);
  ctx.FINOTE_DATA = {
    ecos: { industries: { C262: { name: '반도체 및 전자부품', label: 'C261,2 반도체 및 전자부품', years: {} } }, industryList: [['C262', 'C261,2 반도체 및 전자부품']] },
    dart: { status: 'ok', year: 2099, extracted: '2099-04-01', companies: [
      ['999990', '가상 B사', 'KOSDAQ', '261', 'C262', 1200, 'CFS', '20990301000001', [[2098, 800, 60, 50], [2099, 1000, -20, -30]]],
      ['999991', '가상 C사', 'KOSPI', '', '', null, 'OFS', '20990301000002', [[2099, 1000, 1, 1]]],
    ] },
  };
  vm.runInContext(readFileSync(join(__dirname, '..', 'dist', 'public.js'), 'utf8'), ctx);
  const list = vm.runInContext('pubCompanies()', ctx);
  assert.equal(list.length, 1); // 1개 연도만 있는 C사는 제외
  const b = list[0];
  assert.equal(b.id, 'd999990');
  assert.equal(b.industry, '반도체 및 전자부품');
  assert.equal(b.dart.fs, 'CFS');
  assert.equal(b.eps, 1200);
  assert.equal(vm.runInContext('industryOf(pubCompanies()[0]).by', ctx), 'dart');
});

test('KOSIS 행은 빈 값과 "-"를 0으로 만들지 않고 뺀다', () => {
  const rows = P.kosisRows([
    { PRD_DE: '209910', C1_NM: '가상지수', ITM_NM: '주가이익비율', DT: '12.345678', UNIT_NM: '배 ' },
    { PRD_DE: '209910', C1_NM: '가상업종', C2_NM: '주가순자산비율', ITM_NM: '배당수익률 및 주가이익비율', DT: '0.5', UNIT_NM: '배' },
    { PRD_DE: '209910', C1_NM: '가상업종', C2_NM: '주가이익비율', ITM_NM: '배당수익률 및 주가이익비율', DT: '-', UNIT_NM: '배' },
    { PRD_DE: '209910', C1_NM: '가상업종', C2_NM: '배당수익률', ITM_NM: '배당수익률 및 주가이익비율', DT: '', UNIT_NM: '%' },
    { PRD_DE: '209910', C1_NM: '가상업종2', C2_NM: '주가이익비율', ITM_NM: '배당수익률 및 주가이익비율', DT: '-3.2', UNIT_NM: '배' },
  ]);
  assert.deepEqual(rows, [
    ['209910', '가상지수', '', '주가이익비율', 12.345678, '배'],
    ['209910', '가상업종', '주가순자산비율', '배당수익률 및 주가이익비율', 0.5, '배'],
    ['209910', '가상업종2', '주가이익비율', '배당수익률 및 주가이익비율', -3.2, '배'],
  ]);
});

test('시장 PER 설명은 KOSIS 최신 월을 읽기 쉬운 기간으로 보여 준다', () => {
  const ctx = vm.createContext({});
  vm.runInContext(readFileSync(join(__dirname, '..', 'dist', 'finance.js'), 'utf8'), ctx);
  ctx.FINOTE_DATA = { kosis: { status: 'ok', extracted: '2099-12-01', tables: {
    a: { id: 'T1', name: '가상 PER', rows: [['209909', '가상지수', '', '주가이익비율', 11, '배'], ['209910', '가상지수', '', '주가이익비율', 9.5, '배'], ['209910', '가상지수 50', '', '주가이익비율', 8.25, '배']] },
    s: { id: 'T2', name: '가상 산업별 투자지표', rows: [['209910', '가상업종', '주가이익비율', '배당수익률 및 주가이익비율', 7, '배']] },
  } } };
  // 화면 도우미(esc, nf)는 app.js에서 그대로 가져온다.
  const app = readFileSync(join(__dirname, '..', 'dist', 'app.js'), 'utf8');
  vm.runInContext(['esc', 'nf'].map(n => app.match(new RegExp(`^const ${n}=.*$`, 'm'))[0]).join('\n'), ctx);
  vm.runInContext(readFileSync(join(__dirname, '..', 'dist', 'public.js'), 'utf8'), ctx);
  const html = vm.runInContext('kosisBlock()', ctx);
  assert.match(html, /2099년 10월 · 가상지수 9\.50배 · 가상지수 50 8\.25배/);
  assert.doesNotMatch(html, /209909|11\.00배|주가이익비율 9/); // 이전 달·중복 항목명 없음
  assert.doesNotMatch(html, /가상업종/); // 산업별 표는 팝업에 넣지 않음
  assert.equal(vm.runInContext('prdText("2099")', ctx), '2099년');
});

test('회사 업종을 한국거래소 산업별 배수에 대응하고 0배 PER은 산출 안 됨으로 보인다', () => {
  const ctx = vm.createContext({});
  vm.runInContext(readFileSync(join(__dirname, '..', 'dist', 'finance.js'), 'utf8'), ctx);
  const app = readFileSync(join(__dirname, '..', 'dist', 'app.js'), 'utf8');
  vm.runInContext(['esc', 'nf'].map(n => app.match(new RegExp(`^const ${n}=.*$`, 'm'))[0]).join('\n') + '\nfunction icon(){return ""}', ctx);
  const row = (m, s, k, v) => [m, s, k, '배당수익률 및 주가이익비율', v, k === '배당수익률' ? '%' : '배'];
  ctx.FINOTE_DATA = {
    ecos: { industries: { C262: { name: '가상 전자', label: 'C262 가상 전자', years: {} }, J63: { name: '가상 정보', label: 'J63 가상 정보', years: {} } } },
    kosis: { status: 'ok', extracted: '2099-12-01', tables: {
      kospiSector: { id: 'K1', name: '가상 코스피 산업별 투자지표', rows: [
        row('209909', '전기·전자', '주가이익비율', 20), row('209910', '전기·전자', '주가이익비율', 10),
        row('209910', '전기·전자', '주가순자산비율', 1.5), row('209910', '전기·전자', '배당수익률', 2),
        row('209910', '종이·목재', '주가이익비율', 0), row('209910', '종이·목재', '주가순자산비율', 0.3)] },
      kosdaqSector: { id: 'K2', name: '가상 코스닥 산업별 투자지표', rows: [row('209910', 'IT 서비스', '주가이익비율', 30)] },
    } },
  };
  vm.runInContext(readFileSync(join(__dirname, '..', 'dist', 'public.js'), 'utf8'), ctx);
  ctx.state = { ind: {} };
  const line = c => vm.runInContext(`sectorLine(${JSON.stringify(c)})`, ctx);
  const a = line({ id: 'a', ecos: 'C262' });
  assert.match(a, /코스피 전기·전자 2099년 10월 PER <b>10\.00배<\/b> · PBR 1\.50배 · 배당수익률 2\.00% · 최근 2개월 PER 10\.00~20\.00배/);
  assert.match(line({ id: 'b', market: 'KOSDAQ', ksic: '58221', ecos: 'J' }), /코스닥 IT 서비스 2099년 10월 PER <b>30\.00배/); // 582가 58보다 우선
  assert.match(line({ id: 'c', ksic: '171' }), /종이·목재 2099년 10월 PER <b>산출 안 됨<\/b> · PBR 0\.30배/); // 0배를 보이지 않음
  assert.equal(line({ id: 'd', ksic: '641' }), ''); // 대응 없는 업종(금융)
  assert.equal(line({ id: 'e', market: 'KOSDAQ', ecos: 'C262' }), ''); // 코스닥 표에 해당 업종 없음
  assert.equal(line({ id: 'f', ecos: 'C262', quick: true }), '');
  ctx.state.ind = { g: 'J63' }; // 내가 고른 업종이 DART 업종코드보다 우선
  assert.match(line({ id: 'g', market: 'KOSDAQ', ksic: '264', ecos: 'C264' }), /IT 서비스/);
});

// ---- ECOS 확장 수집 (기업경영분석 전체 지표, 분위수, 제조원가 구성, 거시 지표, 기획서 기재값) ----

test('ECOS 업종 행에서 필요한 계정만 연도별로 모으고 빈 값은 0으로 바꾸지 않는다', () => {
  const rows = [
    { ITEM_CODE3: '611', TIME: '2025', DATA_VALUE: '14.03' },
    { ITEM_CODE3: '611', TIME: '2024', DATA_VALUE: '-0.6' }, // 음수 유지
    { ITEM_CODE3: '610', TIME: '2025', DATA_VALUE: '0' }, // 0 유지
    { ITEM_CODE3: '606', TIME: '2025', DATA_VALUE: '' }, // 빈 값은 뺀다
    { ITEM_CODE3: '606', TIME: '2024', DATA_VALUE: '-' }, // 숫자가 아닌 값도 뺀다
    { ITEM_CODE3: '999', TIME: '2025', DATA_VALUE: '5' }, // 목록에 없는 계정
  ];
  const years = P.accountYears(rows, [['opm', '501Y006', '611'], ['npm', '501Y006', '610'], ['roe', '501Y006', '606']]);
  assert.deepEqual(years, { 2025: { opm: 14.03, npm: 0 }, 2024: { opm: -0.6 } });
});

test('분위수는 1분위·중위수·3분위가 모두 있을 때만 [q1, 중위수, q3]로 저장한다', () => {
  const q = (acc, code, t, v) => ({ ITEM_CODE3: acc, ITEM_CODE4: code, TIME: t, DATA_VALUE: String(v) });
  const years = P.quantileYears([
    q('611', 'A0000', '2025', 9), // 평균값은 쓰지 않는다
    q('611', 'A1000', '2025', 1.5), q('611', 'A2000', '2025', 4.2), q('611', 'A3000', '2025', 8.8),
    q('506', 'A1000', '2025', -3), q('506', 'A2000', '2025', 2), // 3분위 없음 → 제외
    q('707', 'A3000', '2024', 210), q('707', 'A1000', '2024', 40), q('707', 'A2000', '2024', 95), // 순서가 달라도 같은 자리
  ]);
  assert.deepEqual(years, { 2025: { opm: [1.5, 4.2, 8.8] }, 2024: { debt: [40, 95, 210] } });
});

test('제조원가 구성은 당기총제조비용 대비 %이고 재료비·노무비·경비 합이 100이다', () => {
  const r = (code, v) => ({ ITEM_CODE3: code, TIME: '2025', DATA_VALUE: String(v) });
  const shares = P.costShares([r('310000', 1000), r('311000', 440), r('312000', 100), r('313000', 460), r('313040', 80)]);
  assert.deepEqual(shares, { 2025: { material: 44, labor: 10, overhead: 46, depreciation: 8 } });
  const { material, labor, overhead } = shares[2025];
  assert.equal(material + labor + overhead, 100);
  assert.deepEqual(P.costShares([r('310000', 0), r('311000', 1), r('312000', 1), r('313000', 1)]), {}); // 총액 0
  assert.deepEqual(P.costShares([r('310000', 100), r('311000', 60)]), {}); // 노무비·경비 누락
});

test('물가지수에서 전년 동기 대비를 계산한다 (월별은 12개월, 연간은 1년 전)', () => {
  assert.deepEqual(P.yoy([['2024', 114.18], ['2025', 116.61]], 1), [['2025', 2.13]]); // 한국은행 2025년 연간 2.1%
  const periods = ['202501', '202502', '202503', '202504', '202505', '202506', '202507', '202508', '202509', '202510', '202511', '202512', '202601', '202602'];
  const monthly = periods.map((t, i) => [t, i < 12 ? 100 : i === 12 ? 110 : 121]);
  assert.deepEqual(P.yoy(monthly, 12), [['202601', 10], ['202602', 21]]);
  assert.deepEqual(P.yoy([['2024', 100]], 1), []); // 비교 기간이 없으면 만들지 않는다
  assert.deepEqual(P.yoy([['2024', 0], ['2025', 5]], 1), []); // 기준이 0이면 계산하지 않는다
});

test('기획서 기재값: 물가 전망, 급여 기본값, 이론 PER 예시가 서로 맞는다', () => {
  const { inflationOutlook: o, wageDefault: w, theoreticalPer: t } = P.PLAN;
  assert.deepEqual(o.cpi, { 2026: 2.7, 2027: 2.4, 2028: 2.1 });
  assert.equal(o.target.value, 2);
  // 급여 기본값 = 내년 물가 + 최근 3년 실질임금 상승분의 가운데 값. 2027년 2.4 + 0.6 = 3.0
  const real = [2023, 2024, 2025].map(y => +(w.inputs.wageGrowth[y] - w.inputs.cpiActual[y]).toFixed(1)).sort((a, b) => a - b);
  assert.deepEqual(real, [-0.8, 0.6, 0.8]);
  assert.equal(+(o.cpi[2027] + real[1]).toFixed(1), w.value);
  assert.equal(w.inputs.cpi, o.cpi[2027]);
  // 이론 선행 PER (1 − g/ROE) ÷ (r − g): ROE 10%, r 9%, g 3% → 약 11.67배
  const { roe, r, g, per } = t.example;
  assert.ok(Math.abs((1 - g / roe) / ((r - g) / 100) / 100 * 100 - per) < 0.01);
  assert.ok(Object.values(P.PLAN).filter(v => v && typeof v === 'object' && 'verified' in v).every(v => v.verified === false)); // 원문 대조 전
});

test('저장된 공공 자료 파일의 ECOS 블록이 약속한 모양이다', () => {
  const text = readFileSync(join(__dirname, '..', 'dist', 'data', 'public-data.js'), 'utf8');
  const data = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  for (const k of ['ECOS_API_KEY', 'DART_API_KEY', 'KOSIS_API_KEY']) assert.ok(!text.includes(process.env[k] || '\u0000no-key'), `${k} 값이 파일에 없어야 한다`);
  assert.equal(data.plan.inflationOutlook.cpi[2027], 2.4);
  const ecos = data.ecos;
  assert.ok(ecos.industryList.length > 0);
  for (const [code, ind] of Object.entries(ecos.industries)) for (const [y, v] of Object.entries(ind.years)) {
    assert.ok(+y >= ecos.years[0] && +y <= ecos.years[1], `${code} ${y}`);
    for (const x of Object.values(v)) assert.ok(Number.isFinite(x), `${code} ${y} 숫자가 아님`);
  }
  if (ecos.status !== 'ok') return; // 체험 키로 받은 파일은 여기까지만 확인한다
  assert.equal(Object.keys(ecos.industries).length, ecos.industryList.length); // 129개 업종 전부
  for (const [code, byYear] of Object.entries(ecos.quantiles)) for (const [y, v] of Object.entries(byYear)) for (const [k, q] of Object.entries(v)) {
    assert.ok(q.length === 3 && q[0] <= q[1] && q[1] <= q[2], `${code} ${y} ${k} 분위 순서 ${q}`);
  }
  for (const [code, byYear] of Object.entries(ecos.costs)) for (const [y, c] of Object.entries(byYear)) {
    assert.ok(Math.abs(c.material + c.labor + c.overhead - 100) < 0.05, `${code} ${y} 제조원가 구성 합`);
  }
  const m = ecos.macro.series;
  for (const k of ['policyRate', 'marketRates', 'latestRates', 'usdKrw', 'cpi', 'gdpGrowth']) assert.ok(m[k], k);
  assert.ok(m.usdKrw.avg30.value > 0 && m.usdKrw.avg30.days >= 10);
  assert.ok(m.cpi.yoyAnnual.length >= 8);
});

// ---- 효율적인 ECOS 수집: 일괄 요청, 쪽 나누기, 업종별 대체, 캐시, 차단 시 중단 (가짜 서버, 실제 요청 없음) ----
// 마지막 시험이 ECOS 차단 상태(모듈 전체에 남음)를 만들므로 이 묶음은 파일 맨 끝에 둔다.

const os = require('node:os');
const fs = require('node:fs');
process.env.ECOS_GAP_MS = '0';
const search = rows => ({ StatisticSearch: { list_total_count: rows.length, row: rows } });
function fakeServer(handler) {
  const calls = [];
  global.fetch = async url => { calls.push(String(url)); return { ok: true, json: async () => handler(String(url), calls.length) }; };
  return calls;
}
const row = (code, acc, t, v) => ({ ITEM_CODE1: code, ITEM_CODE2: 'A', ITEM_CODE3: acc, TIME: t, DATA_VALUE: String(v) });

test('전 업종을 한 번 요청해서 업종별로 나눈다', async () => {
  const calls = fakeServer(() => search([row('C26', '611', '2025', 14.03), row('J63', '611', '2025', 8.1), row('C26', '610', '2025', 11)]));
  const by = await P.ecosByIndustry('k', '501Y006', 'A', 2021, 2025, ['A'], ['C26', 'J63']);
  assert.equal(calls.length, 1);
  assert.match(calls[0], /501Y006\/A\/2021\/2025\/\?\/A$/);
  assert.deepEqual(Object.keys(by).sort(), ['C26', 'J63']);
  assert.equal(by.C26.length, 2);
});

test('서버가 한 번에 주는 건수가 적으면 이어서 요청해 모두 모은다', async () => {
  const all = Array.from({ length: 5 }, (_, i) => row('C' + i, '611', '2025', i));
  const calls = fakeServer(url => {
    const [, s, e] = url.match(/\/kr\/(\d+)\/(\d+)\//).map(Number);
    return { StatisticSearch: { list_total_count: all.length, row: all.slice(s - 1, Math.min(e, s - 1 + 2)) } }; // 서버는 2건만 준다
  });
  const rows = await P.ecosSearch('k', '501Y006', 'A', 2025, 2025, ['?', 'A', '611']);
  assert.equal(rows.length, 5);
  assert.equal(calls.length, 3);
  assert.deepEqual(rows.map(r => r.DATA_VALUE), ['0', '1', '2', '3', '4']);
});

test('일괄 요청에 자료가 없으면 업종별 요청으로 바꾼다', async () => {
  const calls = fakeServer(url => url.includes('/?/') ? { RESULT: { CODE: 'INFO-200', MESSAGE: '해당하는 데이터가 없습니다.' } } : search([row(url.split('/').at(-2), '611', '2025', 1)]));
  const by = await P.ecosByIndustry('k', '501Y006', 'A', 2025, 2025, ['A'], ['C26', 'J63']);
  assert.equal(calls.length, 3); // 일괄 1번 + 업종 2번
  assert.deepEqual(Object.keys(by), ['C26', 'J63']);
  assert.equal(by.J63[0].ITEM_CODE1, 'J63');
});

test('큰 범위를 거부하면 1,000건씩 다시 요청한다', async () => {
  const calls = fakeServer(url => /\/kr\/1\/100000\//.test(url) ? { RESULT: { CODE: 'ERROR-100', MESSAGE: '요청 건수 오류' } } : search([row('C26', '611', '2025', 1)]));
  const rows = await P.ecosSearch('k', '501Y006', 'A', 2025, 2025, ['C26', 'A', '611']);
  assert.equal(rows.length, 1);
  assert.match(calls[1], /\/kr\/1\/1000\//);
});

test('캐시: 같은 요청은 다시 보내지 않고, 실패·빈 응답은 저장하지 않는다', async () => {
  const dir = fs.mkdtempSync(join(os.tmpdir(), 'ecos-cache-'));
  process.env.ECOS_CACHE_DIR = dir;
  try {
    const calls = fakeServer(url => url.includes('/EMPTY/') ? { RESULT: { CODE: 'INFO-200', MESSAGE: '없음' } } : search([row('C26', '611', '2025', 14.03)]));
    await P.request('https://ecos.bok.or.kr/api/StatisticSearch/k/json/kr/1/5/501Y006/A/2025/2025/C26/A/611/');
    const again = await P.request('https://ecos.bok.or.kr/api/StatisticSearch/k/json/kr/1/5/501Y006/A/2025/2025/C26/A/611/');
    assert.equal(calls.length, 1);
    assert.equal(again.StatisticSearch.row[0].DATA_VALUE, '14.03');
    await P.request('https://ecos.bok.or.kr/api/StatisticSearch/k/json/kr/1/5/EMPTY/A/2025/2025/');
    await P.request('https://ecos.bok.or.kr/api/StatisticSearch/k/json/kr/1/5/EMPTY/A/2025/2025/');
    assert.equal(calls.length, 3); // 빈 응답은 저장되지 않아 다시 요청한다
    assert.equal(fs.readdirSync(dir).length, 1);
    for (const f of fs.readdirSync(dir)) assert.ok(!fs.readFileSync(join(dir, f), 'utf8').includes('/k/json')); // 주소(키 포함)를 저장하지 않는다
  } finally { delete process.env.ECOS_CACHE_DIR; fs.rmSync(dir, { recursive: true, force: true }); }
});

test('과다 호출(ERROR-602)이 오면 이후 요청을 보내지 않고 바로 멈춘다', async () => {
  const calls = fakeServer(() => ({ RESULT: { CODE: 'ERROR-602', MESSAGE: '과도한 OpenAPI호출 (3분간 300회 이상)로 이용이 제한되었습니다. 30분 후 이용해주시기 바랍니다.' } }));
  await assert.rejects(P.ecosSearch('k', '501Y006', 'A', 2025, 2025, ['?', 'A']), /ERROR-602/);
  const n = calls.length;
  await assert.rejects(P.ecosSearch('k', '501Y005', 'A', 2025, 2025, ['?', 'A']), /ERROR-602/);
  assert.equal(calls.length, n); // 두 번째는 요청 없이 실패
});
