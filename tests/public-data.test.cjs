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
  for(const file of ['shared/engine.js','finance.js','estimate.js']) vm.runInContext(readFileSync(join(__dirname, '..', 'dist', file), 'utf8'), ctx);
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
  for(const file of ['shared/engine.js','finance.js','estimate.js']) vm.runInContext(readFileSync(join(__dirname, '..', 'dist', file), 'utf8'), ctx);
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
  for(const file of ['shared/engine.js','finance.js','estimate.js']) vm.runInContext(readFileSync(join(__dirname, '..', 'dist', file), 'utf8'), ctx);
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
