/*
 * Finote S1 간단 모드 계산 모듈 (명세: docs/s1-simple-mode.md, 규칙 버전 S1-2026-12-15)
 *
 * 화면과 분리된 순수 함수만 둔다. Node(require)와 브라우저(window.FinoteSimple)에서 같은 코드를 쓴다.
 * 금액은 억 원, 주식 수는 주, EPS·주당가치는 원, 변화율 입력은 % 숫자(2.25 = 2.25%)로 다룬다.
 * 계산 중간값은 반올림하지 않고, 마지막 주당가치만 roundWon으로 원 단위 반올림한다.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FinoteSimple = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const RULES_VERSION = 'S1-2026-12-15';
  const FORMAT = 'finote-simple';
  const FORMAT_VERSION = 1;
  const STORAGE_KEY = 'finote-preview-03-simple';
  const EOK = 100000000; // 1억 원
  const ITEMS = ['price', 'volume'];
  const PCT_MIN = -50;
  const PCT_MAX = 50;
  const STEP = 0.5;
  const MAX_CASES = 5;
  const MAX_SEGMENTS = 3;
  const MAX_IMPORT_CHARS = 1000000;
  const SCREENS = ['start', 'input', 'check', 'questions', 'multiples', 'results', 'report', 'expert', 'data'];

  const TAGS = { virtual: '가상', input: '직접 입력(미검증)', rule: '앱 규칙', mine: '내 가정', example: '예시' };
  const ITEM_LABEL = { price: '가격', volume: '판매량' };
  const DIR_LABEL = {
    price: { down: '내려갈 것 같아요', same: '비슷할 것 같아요', up: '오를 것 같아요', unsure: '잘 모르겠어요' },
    volume: { down: '줄어들 것 같아요', same: '비슷할 것 같아요', up: '늘어날 것 같아요', unsure: '잘 모르겠어요' },
  };
  const DIR_ORDER = ['down', 'same', 'up', 'unsure'];
  const ANSWER_DIRS = ['none', 'same', 'unsure', 'up', 'down'];
  const ANSWER_SRCS = [null, 'rule', 'case', 'mine'];

  // ───────────────────────── 숫자 읽기·표시 ─────────────────────────

  /** 입력 칸 글자를 숫자로 읽는다. 빈 칸은 null, 숫자가 아니면 NaN. 천 단위 쉼표·앞뒤 공백·유니코드 빼기 기호를 허용한다. */
  function parseNum(x) {
    if (x === null || x === undefined) return null;
    if (typeof x === 'number') return Number.isFinite(x) ? x : NaN;
    if (typeof x !== 'string') return NaN;
    const s = x.trim().replace(/[−–—]/g, '-');
    if (!s) return null;
    if (!/^[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)%?$/.test(s)) return NaN;
    const value = Number(s.replace(/,/g, '').replace(/%$/, ''));
    return Number.isFinite(value) ? value : NaN;
  }

  /** 과거 사례 목록("1.5, 4, −1")을 숫자 배열로 읽는다. */
  function parseList(x) {
    if (x === null || x === undefined) return { values: [], error: null };
    if (Array.isArray(x)) x = x.join(',');
    if (typeof x !== 'string') return { values: [], error: '사례를 읽을 수 없어요' };
    const parts = x.replace(/[−–—]/g, '-').split(/[,，;\s]+/).filter(Boolean);
    const values = [];
    for (const part of parts) {
      const n = parseNum(part);
      if (n === null) continue;
      if (Number.isNaN(n)) return { values, error: `‘${part}’를 숫자로 읽을 수 없어요` };
      if (n <= -100 || n > 1000) return { values, error: '사례는 −100%보다 크고 1,000% 이하로 넣어 주세요' };
      values.push(n);
    }
    if (values.length > MAX_CASES) return { values: values.slice(0, MAX_CASES), error: `사례는 최대 ${MAX_CASES}개까지 넣을 수 있어요` };
    return { values, error: null };
  }

  function group(intText) {
    return intText.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /** 표시용 숫자. 계산에는 쓰지 않는다. */
  function fmtNum(x, maxFrac, minFrac) {
    if (x === null || x === undefined || !Number.isFinite(x)) return '–';
    maxFrac = maxFrac || 0;
    minFrac = Math.min(minFrac || 0, maxFrac);
    let text = Math.abs(x).toFixed(maxFrac);
    let [intPart, frac = ''] = text.split('.');
    frac = frac.replace(/0+$/, '');
    while (frac.length < minFrac) frac += '0';
    const zero = Number(intPart) === 0 && !/[1-9]/.test(frac);
    return (x < 0 && !zero ? '−' : '') + group(intPart) + (frac ? '.' + frac : '');
  }
  const fmtEok = (x) => (x === null || x === undefined ? '–' : fmtNum(x, 3) + '억');
  const fmtEps = (x) => (x === null || x === undefined ? '–' : fmtNum(x, 2) + '원');
  const fmtWon = (x) => (x === null || x === undefined ? '–' : fmtNum(roundWon(x)) + '원');
  const fmtMult = (x) => (x === null || x === undefined ? '–' : fmtNum(x, 2) + '배');
  const fmtShares = (x) => (x === null || x === undefined ? '–' : fmtNum(x) + '주');
  /** % 숫자(2.25)를 “+2.25%”로. */
  function fmtPct(x, signed) {
    if (x === null || x === undefined || !Number.isFinite(x)) return '–';
    const body = fmtNum(x, 2, 1) + '%';
    return signed !== false && x > 0 ? '+' + body : body;
  }
  /** 비율(0.0476)을 “4.76%”로. */
  const fmtRatio = (r) => fmtNum(r * 100, 2, 2) + '%';
  /** 주당가치만 원 단위로 반올림한다. 부동소수 잡음(…9999)을 먼저 정리한다. */
  function roundWon(x) {
    if (x === null || x === undefined || !Number.isFinite(x)) return null;
    return Math.round(Number(x.toPrecision(12)));
  }
  const sum = (list) => list.reduce((a, b) => a + b, 0);
  const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

  function median(values) {
    const sorted = values.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  // ───────────────────────── 기업 ─────────────────────────

  /** 4-1 가상 A사. 모든 숫자는 ‘가상’. */
  function virtualCompany() {
    return {
      kind: 'virtual',
      name: '가상 A사(식품)',
      year: null,
      archetype: '브랜드 소비재',
      segments: [
        { id: 'food', name: '식품', sales: 600, v: 0.6, vTag: 'virtual', cases: { price: [1.5, 4.0, 2.5, -1.0, 2.0], volume: [-5.0, 1.0, -2.0, 3.0, -6.0] } },
        { id: 'beverage', name: '음료', sales: 400, v: 0.6, vTag: 'virtual', cases: { price: [1.0, 0.0, 2.0, -0.5, 1.5], volume: [3.0, -2.0, 5.0, 7.0, -4.0] } },
      ],
      fixed: 270,
      da: 70,
      nonOp: -5,
      tax: 0.2,
      attrib: 1,
      shares: 10000000,
      netDebt: 100,
      price: null,
      tags: { data: 'virtual', nonOp: 'virtual', tax: 'virtual', attrib: 'rule', cases: 'virtual' },
      exampleMultiples: { per: 15, ev: 8 },
    };
  }

  let segmentCounter = 0;
  function newSegmentId(existing) {
    const used = new Set((existing || []).map((s) => s.id));
    for (let i = 1; i <= 99; i += 1) {
      const id = 's' + i;
      if (!used.has(id)) return id;
    }
    segmentCounter += 1;
    return 'x' + segmentCounter;
  }

  function emptySegment(existing) {
    return { id: newSegmentId(existing), name: '', sales: '', v: '', casesPrice: '', casesVolume: '' };
  }

  /** 4-2 직접 입력 칸. 입력한 글자를 그대로 둔다(숫자 해석은 buildCompany에서). */
  function emptyInput() {
    return {
      name: '', year: '',
      segments: [emptySegment([])],
      cogs: '', sga: '', da: '', pretax: '', taxExpense: '', taxRate: '', controllingNI: '',
      issued: '', treasury: '', netDebt: '', price: '',
      opCheck: null,
    };
  }

  /**
   * 직접 입력 → 계산용 기업. 막는 오류는 errors(칸 이름 → 문구)에, 안내는 warnings에 담는다.
   * 오류가 하나라도 있으면 company는 null.
   */
  function buildCompany(input) {
    const errors = {};
    const warnings = [];
    const derived = {};
    const need = (key, value, label) => {
      if (value === null) errors[key] = `${label}을(를) 넣어 주세요`;
      else if (Number.isNaN(value)) errors[key] = `${label}을(를) 숫자로 넣어 주세요`;
      return value;
    };
    if (!input || typeof input !== 'object') return { company: null, errors: { form: '입력값이 없어요' }, warnings, derived };

    const name = String(input.name || '').trim();
    if (!name) errors.name = '회사 이름을 넣어 주세요';
    const yearNum = parseNum(input.year);
    if (yearNum === null) errors.year = '기준 연도를 넣어 주세요';
    else if (!Number.isInteger(yearNum) || yearNum < 1990 || yearNum > 2100) errors.year = '기준 연도는 1990~2100 사이 네 자리로 넣어 주세요';

    const rawSegs = Array.isArray(input.segments) ? input.segments : [];
    if (rawSegs.length < 1 || rawSegs.length > MAX_SEGMENTS) errors.segments = `사업은 1~${MAX_SEGMENTS}개로 넣어 주세요`;

    const cogs = need('cogs', parseNum(input.cogs), '매출원가 합계');
    const sga = need('sga', parseNum(input.sga), '판관비 합계');
    const da = need('da', parseNum(input.da), '감가상각비');
    const pretax = need('pretax', parseNum(input.pretax), '세전이익');
    const taxExpense = need('taxExpense', parseNum(input.taxExpense), '법인세비용');
    const issued = need('issued', parseNum(input.issued), '보통주 발행주식수');
    let treasury = parseNum(input.treasury);
    if (treasury === null) treasury = 0;
    if (Number.isNaN(treasury)) errors.treasury = '자기주식수를 숫자로 넣어 주세요';
    const netDebt = need('netDebt', parseNum(input.netDebt), '순차입금');
    const price = parseNum(input.price);
    if (Number.isNaN(price)) errors.price = '현재 주가를 숫자로 넣어 주세요';
    else if (price !== null && price <= 0) errors.price = '현재 주가는 0보다 크게 넣거나 비워 두세요';

    if (Number.isFinite(cogs) && cogs < 0) errors.cogs = '매출원가는 0 이상으로 넣어 주세요';
    if (Number.isFinite(sga) && sga < 0) errors.sga = '판관비는 0 이상으로 넣어 주세요';
    if (Number.isFinite(da) && da < 0) errors.da = '감가상각비는 0 이상으로 넣어 주세요';
    if (Number.isFinite(issued) && (!Number.isInteger(issued) || issued <= 0)) errors.issued = '발행주식수는 1 이상의 정수로 넣어 주세요';
    if (Number.isFinite(treasury) && (!Number.isInteger(treasury) || treasury < 0)) errors.treasury = '자기주식수는 0 이상의 정수로 넣어 주세요';
    if (Number.isFinite(issued) && Number.isFinite(treasury) && !errors.issued && !errors.treasury && treasury >= issued) errors.treasury = '자기주식수는 발행주식수보다 적어야 해요';

    const segments = [];
    rawSegs.slice(0, MAX_SEGMENTS).forEach((seg, i) => {
      const key = `seg${i}`;
      const segName = String((seg && seg.name) || '').trim();
      if (!segName) errors[`${key}.name`] = '사업 이름을 넣어 주세요';
      const sales = parseNum(seg && seg.sales);
      if (sales === null) errors[`${key}.sales`] = '외부매출을 넣어 주세요';
      else if (Number.isNaN(sales)) errors[`${key}.sales`] = '외부매출을 숫자로 넣어 주세요';
      const vPct = parseNum(seg && seg.v);
      if (Number.isNaN(vPct)) errors[`${key}.v`] = '변동비율을 숫자로 넣거나 비워 두세요';
      else if (vPct !== null && (vPct < 0 || vPct > 200)) errors[`${key}.v`] = '변동비율은 0~200% 사이로 넣어 주세요';
      const cp = parseList(seg && seg.casesPrice);
      const cv = parseList(seg && seg.casesVolume);
      if (cp.error) errors[`${key}.casesPrice`] = cp.error;
      if (cv.error) errors[`${key}.casesVolume`] = cv.error;
      segments.push({
        id: seg && typeof seg.id === 'string' ? seg.id : 's' + (i + 1),
        name: segName,
        sales,
        vPct,
        cases: { price: cp.values, volume: cv.values },
      });
    });
    const ids = new Set(segments.map((s) => s.id));
    if (ids.size !== segments.length) errors.segments = '사업 구분값이 겹쳐요. 사업을 지우고 다시 넣어 주세요';

    const totalSales = sum(segments.map((s) => (Number.isFinite(s.sales) ? s.sales : 0)));
    const salesOk = segments.length > 0 && segments.every((s) => Number.isFinite(s.sales));
    if (salesOk && !(totalSales > 0)) errors.segments = '사업 매출 합이 0보다 커야 계산할 수 있어요';

    if (salesOk && totalSales > 0 && Number.isFinite(cogs)) {
      derived.vDefault = cogs / totalSales;
      if (derived.vDefault > 2) errors.cogs = '매출원가가 매출의 2배를 넘어요. 숫자를 확인해 주세요';
    }
    if (salesOk && Number.isFinite(cogs) && Number.isFinite(sga)) {
      derived.opStatement = totalSales - cogs - sga; // 사업보고서식 영업이익(매출 − 매출원가 − 판관비)
    }
    if (Number.isFinite(pretax) && Number.isFinite(derived.opStatement)) derived.nonOp = pretax - derived.opStatement;

    // 세율: 법인세 ÷ 세전이익. 세전 ≤ 0 이거나 세율이 0 미만·50% 초과면 직접 입력을 요구한다.
    const manualRate = parseNum(input.taxRate);
    if (Number.isNaN(manualRate)) errors.taxRate = '세율을 숫자로 넣어 주세요';
    else if (manualRate !== null && (manualRate < 0 || manualRate >= 100)) errors.taxRate = '세율은 0% 이상 100% 미만으로 넣어 주세요';
    let tax = null;
    let taxTag = null;
    if (Number.isFinite(pretax) && Number.isFinite(taxExpense)) {
      if (pretax > 0) derived.taxAuto = taxExpense / pretax;
      derived.taxNeeded = !(pretax > 0) || derived.taxAuto < 0 || derived.taxAuto > 0.5;
      if (manualRate !== null && Number.isFinite(manualRate) && !errors.taxRate) {
        tax = manualRate / 100;
        taxTag = 'mine';
      } else if (!derived.taxNeeded) {
        tax = derived.taxAuto;
        taxTag = 'rule';
      } else {
        warnings.push(!(pretax > 0)
          ? '세전이익이 0 이하라 세율을 계산할 수 없어요. 세율을 직접 넣기 전에는 순이익부터 계산하지 않아요.'
          : '계산한 세율이 0 미만이거나 50%를 넘어요. 세율을 직접 넣기 전에는 순이익부터 계산하지 않아요.');
      }
    }

    // 귀속비율: 지배 순이익 ÷ (세전이익 − 법인세). 비우면 1.
    let attrib = 1;
    let attribTag = 'rule';
    const ctrl = parseNum(input.controllingNI);
    if (Number.isNaN(ctrl)) errors.controllingNI = '지배기업 소유주 순이익을 숫자로 넣거나 비워 두세요';
    else if (ctrl !== null && Number.isFinite(pretax) && Number.isFinite(taxExpense)) {
      const afterTax = pretax - taxExpense;
      if (!(afterTax > 0)) errors.controllingNI = '세후 순이익이 0 이하라 귀속비율을 계산할 수 없어요. 이 칸을 비워 주세요';
      else if (!(ctrl > 0)) errors.controllingNI = '지배 순이익이 0 이하면 귀속비율을 쓸 수 없어요. 이 칸을 비워 주세요';
      else {
        attrib = ctrl / afterTax;
        attribTag = 'rule';
        if (attrib > 1.5) warnings.push('귀속비율이 150%를 넘어요. 지배 순이익과 세전이익·법인세를 다시 확인해 주세요.');
      }
    }
    derived.attrib = attrib;
    derived.shares = Number.isFinite(issued) && Number.isFinite(treasury) ? issued - treasury : null;

    if (Object.keys(errors).length) return { company: null, errors, warnings, derived };

    const company = {
      kind: 'direct',
      name,
      year: yearNum,
      archetype: '브랜드 소비재',
      segments: segments.map((s) => ({
        id: s.id,
        name: s.name,
        sales: s.sales,
        v: s.vPct !== null ? s.vPct / 100 : derived.vDefault,
        vTag: s.vPct !== null ? 'mine' : 'rule',
        cases: s.cases,
      })),
      fixed: sga,
      da,
      nonOp: derived.nonOp,
      tax,
      attrib,
      shares: derived.shares,
      netDebt,
      price,
      tags: { data: 'input', nonOp: 'rule', tax: taxTag, attrib: attribTag, cases: 'input' },
      exampleMultiples: null,
      statement: { sales: totalSales, cogs, sga, pretax, taxExpense, controllingNI: ctrl, issued, treasury },
    };
    // 08 · 비용 분류를 바꿔도 기준 실적과 총비용은 유지한다.
    const variable = sum(company.segments.map(s => s.sales * s.v));
    company.fixed = cogs + sga - variable;
    if (company.fixed < 0 && !near(company.fixed, 0)) {
      errors.segments = '변동비 합계가 매출원가와 판관비 합계를 넘어요. 사업별 변동비율을 확인하세요.';
      return { company:null, errors, warnings, derived };
    }
    company.fixed = Math.max(0, company.fixed);
    derived.opModel = totalSales - variable - company.fixed;
    if (!near(company.fixed,sga)) {
      warnings.push(`총비용 ${fmtEok(cogs+sga)} 중 변동비를 ${fmtEok(variable)}, 고정비를 ${fmtEok(company.fixed)}으로 나눴어요. 기준 영업이익 ${fmtEok(derived.opStatement)}은 그대로예요.`);
    }
    return { company, errors, warnings, derived };
  }

  /** 매출이 큰 사업부터(같으면 입력 순서). */
  function sortedSegments(company) {
    return company.segments.map((s, i) => ({ s, i })).sort((a, b) => b.s.sales - a.s.sales || a.i - b.i).map((x) => x.s);
  }

  // ───────────────────────── 답과 방향 → 숫자(6-1) ─────────────────────────

  const DIR_WORDS = {
    price: { up: ['올랐고', '상승률', '올랐어요'], down: ['내렸고', '하락률', '내렸어요'] },
    volume: { up: ['늘었고', '증가율', '늘었어요'], down: ['줄었고', '감소율', '줄었어요'] },
  };

  /**
   * 과거 사례에서 선택한 방향의 값만 모은다(오름 = 양수, 내림 = 음수, 0 제외).
   * 3건 이상이면 중앙값(auto), 1~2건이면 고르기(pick), 0건이면 none. 반대 방향 값을 부호만 바꿔 쓰지 않는다.
   */
  function suggest(cases, dir, item) {
    const all = Array.isArray(cases) ? cases.filter((x) => Number.isFinite(x)) : [];
    if (dir !== 'up' && dir !== 'down') return { status: 'none', matched: [], total: all.length, value: null, text: '' };
    const matched = all.filter((x) => (dir === 'up' ? x > 0 : x < 0));
    const words = DIR_WORDS[item === 'volume' ? 'volume' : 'price'][dir];
    if (matched.length >= 3) {
      const value = median(matched);
      const text = dir === 'up'
        ? `지난 ${all.length}번 중 ${matched.length}번 ${words[0]} 그때 ${words[1]} 중앙값은 ${fmtPct(value, false)}였어요. 이번 계산에 이만큼 적용했어요.`
        : `지난 ${all.length}번 중 ${matched.length}번 ${words[0]} 그때 ${words[1]} 중앙값은 ${fmtPct(-value, false)}였어요. 이번 계산에 ${fmtPct(value)}를 적용했어요.`;
      return { status: 'auto', matched, total: all.length, value, text };
    }
    if (matched.length >= 1) {
      const list = matched.map((x) => fmtPct(x)).join(', ');
      return {
        status: 'pick', matched, total: all.length, value: null,
        text: `지난 ${all.length}번 중 ${matched.length}번 ${words[2]}(${list}). 사례가 적어 자동으로 넣지 않았어요. 사례 하나를 고르거나 직접 넣어 주세요.`,
      };
    }
    return { status: 'none', matched: [], total: all.length, value: null, text: '근거가 될 과거 사례가 없어요.' };
  }

  function noAnswer() {
    return { dir: 'none', pct: null, src: null };
  }

  /** 방향을 고르면 규칙에 따라 숫자를 정한다. */
  function chooseDirection(dir, cases, item) {
    if (dir === 'same') return { dir: 'same', pct: 0, src: 'rule' };
    if (dir === 'unsure') return { dir: 'unsure', pct: null, src: null };
    if (dir === 'up' || dir === 'down') {
      const s = suggest(cases, dir, item);
      return s.status === 'auto' ? { dir, pct: s.value, src: 'rule' } : { dir, pct: null, src: null };
    }
    return noAnswer();
  }

  function validPct(value) {
    return Number.isFinite(value) && value >= PCT_MIN && value <= PCT_MAX;
  }

  /** 사례 하나 고르기(1~2건일 때). 고른 값은 ‘내 가정’. */
  function pickCase(answer, value) {
    if (!answer || (answer.dir !== 'up' && answer.dir !== 'down') || !validPct(value)) return answer;
    return { dir: answer.dir, pct: value, src: 'case' };
  }

  /** 직접 넣기. 허용 범위 −50% ~ +50%. 범위를 벗어나면 null. */
  function setMine(answer, value) {
    if (!answer || (answer.dir !== 'up' && answer.dir !== 'down') || !validPct(value)) return null;
    return { dir: answer.dir, pct: value, src: 'mine' };
  }

  /** ±0.5%p 버튼. 입력값 자체를 다루므로 0.5 단위 잡음만 정리한다. */
  function nudge(answer, delta) {
    if (!answer || (answer.dir !== 'up' && answer.dir !== 'down')) return answer;
    const base = Number.isFinite(answer.pct) ? answer.pct : 0;
    const next = Math.min(PCT_MAX, Math.max(PCT_MIN, Math.round((base + delta) * 1e6) / 1e6));
    return { dir: answer.dir, pct: next, src: 'mine' };
  }

  /** none | same | unsure | pending(방향만 정함) | applied */
  function answerStatus(answer) {
    if (!answer || answer.dir === 'none' || !answer.dir) return 'none';
    if (answer.dir === 'same') return 'same';
    if (answer.dir === 'unsure') return 'unsure';
    return Number.isFinite(answer.pct) ? 'applied' : 'pending';
  }

  /** 계산에 쓰는 % 값. 미응답·유보·방향만 정함은 0. */
  function appliedPct(answer) {
    return answerStatus(answer) === 'applied' ? answer.pct : 0;
  }

  function answerTag(answer) {
    if (!answer) return 'rule';
    return answer.src === 'mine' || answer.src === 'case' ? 'mine' : 'rule';
  }

  function getAnswer(answers, segId, item) {
    return (answers && answers[segId] && answers[segId][item]) || noAnswer();
  }

  /** 리포트 ③에 넣을 ‘내 생각 / 적용 숫자 / 근거’. */
  function describeAnswer(seg, item, answer) {
    const status = answerStatus(answer);
    const cases = seg.cases ? seg.cases[item] : [];
    if (status === 'none') return { status, thought: '기준 실적 유지(미응답)', applied: '0%', basis: '답하지 않아 기준 실적을 그대로 두었어요', tag: 'rule' };
    if (status === 'unsure') return { status, thought: '판단 유보', applied: '0%', basis: '잘 모르겠다고 답해 0%로 계산했어요', tag: 'rule' };
    if (status === 'same') return { status, thought: DIR_LABEL[item].same, applied: '0%', basis: '비슷함은 0%로 계산해요', tag: 'rule' };
    const thought = DIR_LABEL[item][answer.dir];
    const s = suggest(cases, answer.dir, item);
    if (status === 'pending') return { status, thought, applied: '0%(숫자 미정)', basis: `${s.text} 숫자를 정하기 전에는 0%로 계산해요`.trim(), tag: 'rule' };
    let basis;
    if (answer.src === 'rule') basis = s.text;
    else if (answer.src === 'case') basis = `과거 사례 ${fmtPct(answer.pct)}를 골랐어요`;
    else basis = s.status === 'auto' ? `직접 정한 값(앱 규칙 제안 ${fmtPct(s.value)})` : '직접 정한 값';
    return { status, thought, applied: fmtPct(answer.pct), basis, tag: answerTag(answer) };
  }

  // ───────────────────────── 계산(6-2 ~ 6-4) ─────────────────────────

  /**
   * 사업별 → 회사 → 주당가치. override = { segId, item }이면 그 답만 0%로 되돌린다(6-5).
   * 반환값의 perValue·evValue는 반올림 전, perWon·evWon은 원 단위 반올림.
   */
  function compute(company, answers, multiples, override) {
    const m = multiples || {};
    const segs = company.segments.map((s) => {
      let p = appliedPct(getAnswer(answers, s.id, 'price')) / 100;
      let q = appliedPct(getAnswer(answers, s.id, 'volume')) / 100;
      if (override && override.segId === s.id) {
        if (override.item === 'price') p = 0;
        if (override.item === 'volume') q = 0;
      }
      const sales = s.sales * (1 + p) * (1 + q);
      const varCost = s.sales * s.v * (1 + q); // 단위당 변동비 유지
      return {
        id: s.id, name: s.name, baseSales: s.sales, v: s.v, p, q,
        sales, varCost, contrib: sales - varCost,
        baseContrib: s.sales * (1 - s.v),
      };
    });
    const r = {
      segs,
      sales: sum(segs.map((s) => s.sales)),
      contrib: null, op: null, ebitda: null, preTax: null, ni: null, eps: null,
      perValue: null, evValue: null, perWon: null, evWon: null, equity: null,
      held: { all: null, ni: null, per: null, ev: null },
      need: { per: null, ev: null },
    };
    if (!(r.sales > 0)) {
      r.held.all = r.held.ni = r.held.per = r.held.ev = '매출 합이 0 이하라 계산을 보류해요';
      return r;
    }
    r.contrib = sum(segs.map((s) => s.contrib));
    r.op = r.contrib - company.fixed; // 고정비 유지
    r.ebitda = r.op + company.da;
    if (company.tax === null || company.tax === undefined || !Number.isFinite(company.tax)) {
      r.held.ni = '세율이 정해지지 않아 순이익부터 계산하지 않아요';
      r.held.per = r.held.ni;
    } else {
      r.preTax = r.op + company.nonOp;
      r.ni = r.preTax * (1 - company.tax) * company.attrib;
      r.eps = (r.ni * EOK) / company.shares;
      if (!(r.eps > 0)) r.held.per = '이익이 0 이하라 PER로 계산하지 않아요';
      else if (!(m.per > 0)) r.need.per = '배수를 정해 주세요';
      else {
        r.perValue = r.eps * m.per;
        r.perWon = roundWon(r.perValue);
      }
    }
    if (!(r.ebitda > 0)) r.held.ev = 'EBITDA가 0 이하라 EV/EBITDA로 계산하지 않아요';
    else if (!(m.ev > 0)) r.need.ev = '배수를 정해 주세요';
    else {
      r.equity = r.ebitda * m.ev - company.netDebt;
      if (!(r.equity > 0)) r.held.ev = 'EBITDA × 배수에서 순차입금을 빼면 0 이하라 EV/EBITDA로 계산하지 않아요';
      else {
        r.evValue = (r.equity * EOK) / company.shares;
        r.evWon = roundWon(r.evValue);
      }
    }
    return r;
  }

  /** 각 답을 0%로 되돌린 PER 가치(없으면 EPS)와 현재 값의 차이(6-5). */
  function effects(company, answers, multiples) {
    const cur = compute(company, answers, multiples);
    const base = compute(company, {}, multiples);
    const metric = cur.perValue !== null && base.perValue !== null ? 'per' : cur.eps !== null && base.eps !== null ? 'eps' : 'op';
    const pick = (r) => (metric === 'per' ? r.perValue : metric === 'eps' ? r.eps : r.op);
    const rows = [];
    for (const seg of sortedSegments(company)) {
      for (const item of ITEMS) {
        const a = getAnswer(answers, seg.id, item);
        if (appliedPct(a) === 0) continue;
        const reset = compute(company, answers, multiples, { segId: seg.id, item });
        const now = pick(cur);
        const without = pick(reset);
        rows.push({ segId: seg.id, segName: seg.name, item, pct: a.pct, effect: now !== null && without !== null ? now - without : null });
      }
    }
    const total = pick(cur) !== null && pick(base) !== null ? pick(cur) - pick(base) : null;
    const known = rows.every((r) => r.effect !== null);
    const effectSum = known ? sum(rows.map((r) => r.effect)) : null;
    const mismatch = rows.length > 0 && known && total !== null && !near(effectSum, total);
    return {
      metric, rows, total, sum: effectSum, mismatch,
      message: mismatch ? '답끼리 서로 영향을 줘서 합이 전체 변화와 달라요' : '',
    };
  }

  /** 6-6 손익분기 문장. 공헌이익률 m = 1 − v가 0 이하면 생략. */
  function breakEven(company, answers) {
    const out = [];
    for (const seg of sortedSegments(company)) {
      const m = 1 - seg.v;
      if (!(m > 0)) continue;
      const p = appliedPct(getAnswer(answers, seg.id, 'price')) / 100;
      const q = appliedPct(getAnswer(answers, seg.id, 'volume')) / 100;
      if (p > 0) {
        const threshold = p / (m + p);
        out.push({ segId: seg.id, segName: seg.name, kind: 'price', threshold,
          text: `${seg.name}: 판매량이 ${fmtRatio(threshold)}보다 많이 줄면 이 사업 이익이 지금보다 줄어요.` });
      }
      if (q < 0 && q > -1) {
        const d = -q;
        const threshold = (m * d) / (1 - d);
        out.push({ segId: seg.id, segName: seg.name, kind: 'volume', threshold,
          text: `${seg.name}: 가격을 ${fmtRatio(threshold)}보다 많이 올려야 이 사업 이익이 유지돼요.` });
      }
    }
    return out;
  }

  // ───────────────────────── 상태·저장(8장) ─────────────────────────

  function newState(kind, today) {
    const virtual = kind === 'virtual';
    return {
      format: FORMAT,
      version: FORMAT_VERSION,
      rules: RULES_VERSION,
      createdAt: today,
      updatedAt: today,
      kind: virtual ? 'virtual' : 'direct',
      input: virtual ? null : emptyInput(),
      answers: {},
      multiples: virtual
        ? { per: 15, ev: 8, perSrc: 'example', evSrc: 'example' }
        : { per: null, ev: null, perSrc: null, evSrc: null },
      memo: '',
      memoSig: null,
      next: [null, null],
      ui: { screen: virtual ? 'check' : 'input', segment: null },
    };
  }

  /** 상태 → 계산용 기업. 직접 입력이 완성되지 않았으면 company는 null. */
  function companyOf(state) {
    if (!state) return { company: null, errors: { form: '상태가 없어요' }, warnings: [], derived: {} };
    if (state.kind === 'virtual') return { company: virtualCompany(), errors: {}, warnings: [], derived: {} };
    return buildCompany(state.input);
  }

  function isObj(x) {
    return x !== null && typeof x === 'object' && !Array.isArray(x);
  }
  function rawField(x, max) {
    if (x === null || x === undefined) return '';
    if (typeof x === 'number' && Number.isFinite(x)) return String(x);
    if (typeof x === 'string' && x.length <= (max || 60)) return x;
    throw new Error('입력 칸 값의 형식이 맞지 않아요');
  }
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const ID_RE = /^[A-Za-z0-9_-]{1,20}$/;

  /**
   * 불러온 객체를 검사하고 알려진 칸만 골라 새 상태를 만든다. 틀리면 { ok: false, error }.
   * ‘앱 규칙’으로 정한 숫자는 현재 규칙으로 다시 계산한다(파일 속 숫자를 믿지 않음).
   */
  function validateState(obj) {
    try {
      if (!isObj(obj)) throw new Error('Finote 간단 모드 파일이 아니에요');
      if (obj.format !== FORMAT) throw new Error('Finote 간단 모드 파일이 아니에요');
      if (obj.version !== FORMAT_VERSION) throw new Error('지원하지 않는 파일 버전이에요');
      if (obj.kind !== 'virtual' && obj.kind !== 'direct') throw new Error('기업 종류를 알 수 없어요');
      if (typeof obj.createdAt !== 'string' || !DATE_RE.test(obj.createdAt)) throw new Error('작성일 형식이 맞지 않아요');
      const state = newState(obj.kind, obj.createdAt);
      state.updatedAt = typeof obj.updatedAt === 'string' && DATE_RE.test(obj.updatedAt) ? obj.updatedAt : obj.createdAt;
      state.rules = typeof obj.rules === 'string' && obj.rules.length <= 40 ? obj.rules : RULES_VERSION;

      if (obj.kind === 'direct') {
        const inp = obj.input;
        if (!isObj(inp) || !Array.isArray(inp.segments) || inp.segments.length < 1 || inp.segments.length > MAX_SEGMENTS) throw new Error('직접 입력 기업 정보가 맞지 않아요');
        const input = emptyInput();
        for (const key of ['name', 'year', 'cogs', 'sga', 'da', 'pretax', 'taxExpense', 'taxRate', 'controllingNI', 'issued', 'treasury', 'netDebt', 'price']) {
          input[key] = rawField(inp[key]);
        }
        input.opCheck = inp.opCheck === 'yes' || inp.opCheck === 'no' ? inp.opCheck : null;
        const seen = new Set();
        input.segments = inp.segments.map((seg) => {
          if (!isObj(seg) || typeof seg.id !== 'string' || !ID_RE.test(seg.id) || seen.has(seg.id)) throw new Error('사업 정보가 맞지 않아요');
          seen.add(seg.id);
          return {
            id: seg.id,
            name: rawField(seg.name, 40),
            sales: rawField(seg.sales),
            v: rawField(seg.v),
            casesPrice: rawField(seg.casesPrice, 200),
            casesVolume: rawField(seg.casesVolume, 200),
          };
        });
        state.input = input;
      }
      const built = companyOf(state);
      const segIds = state.kind === 'virtual'
        ? virtualCompany().segments.map((s) => s.id)
        : state.input.segments.map((s) => s.id);
      const caseOf = (segId, item) => {
        const c = built.company && built.company.segments.find((s) => s.id === segId);
        return c ? c.cases[item] : [];
      };

      if (obj.answers !== undefined && !isObj(obj.answers)) throw new Error('답 형식이 맞지 않아요');
      for (const [segId, pair] of Object.entries(obj.answers || {})) {
        if (!segIds.includes(segId)) throw new Error('없는 사업의 답이 들어 있어요');
        if (!isObj(pair)) throw new Error('답 형식이 맞지 않아요');
        state.answers[segId] = {};
        for (const item of ITEMS) {
          const a = pair[item];
          if (a === undefined) continue;
          if (!isObj(a) || !ANSWER_DIRS.includes(a.dir) || !ANSWER_SRCS.includes(a.src === undefined ? null : a.src)) throw new Error('답 형식이 맞지 않아요');
          if (a.pct !== null && a.pct !== undefined && !validPct(a.pct)) throw new Error('적용 숫자가 허용 범위(−50% ~ +50%)를 벗어나요');
          let answer;
          if (a.dir === 'none') answer = noAnswer();
          else if (a.dir === 'same' || a.dir === 'unsure') answer = chooseDirection(a.dir, [], item);
          else if (a.src === 'rule' || a.pct === null || a.pct === undefined) answer = chooseDirection(a.dir, caseOf(segId, item), item);
          else answer = { dir: a.dir, pct: a.pct, src: a.src === 'case' ? 'case' : 'mine' };
          state.answers[segId][item] = answer;
        }
      }

      const mul = obj.multiples;
      if (mul !== undefined) {
        if (!isObj(mul)) throw new Error('배수 형식이 맞지 않아요');
        for (const key of ['per', 'ev']) {
          const v = mul[key];
          if (v === null || v === undefined) {
            state.multiples[key] = null;
            state.multiples[key + 'Src'] = null;
          } else if (Number.isFinite(v) && v > 0 && v <= 1000) {
            state.multiples[key] = v;
            const src = mul[key + 'Src'];
            state.multiples[key + 'Src'] = state.kind === 'virtual' && src === 'example' && v === virtualCompany().exampleMultiples[key] ? 'example' : 'mine';
          } else throw new Error('배수는 0보다 크고 1,000 이하여야 해요');
        }
      }

      if (obj.memo !== undefined) {
        if (typeof obj.memo !== 'string' || obj.memo.length > 5000) throw new Error('메모 형식이 맞지 않아요');
        state.memo = obj.memo;
      }
      if (obj.memoSig !== undefined && obj.memoSig !== null) {
        if (typeof obj.memoSig !== 'string' || obj.memoSig.length > 5000) throw new Error('메모 확인 정보가 맞지 않아요');
        state.memoSig = obj.memoSig;
      }
      if (obj.next !== undefined) {
        if (!Array.isArray(obj.next) || obj.next.length !== 2) throw new Error('다음 확인 숫자 형식이 맞지 않아요');
        state.next = obj.next.map((x) => {
          if (x === null) return null;
          if (typeof x !== 'string' || x.length > 200) throw new Error('다음 확인 숫자 형식이 맞지 않아요');
          return x;
        });
      }
      if (isObj(obj.ui)) {
        if (SCREENS.includes(obj.ui.screen)) state.ui.screen = obj.ui.screen;
        if (typeof obj.ui.segment === 'string' && segIds.includes(obj.ui.segment)) state.ui.segment = obj.ui.segment;
      }
      return { ok: true, state, error: null };
    } catch (err) {
      return { ok: false, state: null, error: err && err.message ? err.message : '파일을 읽을 수 없어요' };
    }
  }

  /** 내보내기용 JSON. 적용 숫자와 근거(applied)는 사람이 읽도록 함께 적고, 불러올 때는 다시 계산한다. */
  function serialize(state, today) {
    const built = companyOf(state);
    const applied = {};
    if (built.company) {
      for (const seg of built.company.segments) {
        applied[seg.id] = { name: seg.name };
        for (const item of ITEMS) {
          const a = getAnswer(state.answers, seg.id, item);
          const d = describeAnswer(seg, item, a);
          applied[seg.id][item] = { thought: d.thought, appliedPct: appliedPct(a), tag: TAGS[d.tag], basis: d.basis };
        }
      }
    }
    const out = {
      format: FORMAT,
      version: FORMAT_VERSION,
      rules: state.kind === 'direct' ? 'S1-cost-2026-12-16' : RULES_VERSION,
      createdAt: state.createdAt,
      updatedAt: today || state.updatedAt,
      kind: state.kind,
      input: state.kind === 'direct' ? state.input : null,
      answers: state.answers,
      applied,
      multiples: state.multiples,
      memo: state.memo,
      memoSig: state.memoSig,
      next: state.next,
      ui: state.ui,
    };
    return JSON.stringify(out, null, 2);
  }

  function parseState(text) {
    if (typeof text !== 'string' || !text.trim()) return { ok: false, state: null, error: '파일이 비어 있어요' };
    if (text.length > MAX_IMPORT_CHARS) return { ok: false, state: null, error: '파일이 너무 커요' };
    let obj;
    try {
      obj = JSON.parse(text);
    } catch (err) {
      return { ok: false, state: null, error: '파일을 읽을 수 없어요(JSON 형식이 아니에요)' };
    }
    return validateState(obj);
  }

  /** 불러오기: 형식이 맞으면 전체 교체, 손상 파일이면 기존 상태를 그대로 돌려준다. */
  function applyImport(current, text) {
    const parsed = parseState(text);
    return parsed.ok ? { ok: true, state: parsed.state, error: null } : { ok: false, state: current, error: parsed.error };
  }

  // ───────────────────────── 분석·리포트(7장) ─────────────────────────

  /** 메모를 쓴 뒤 가정이 바뀌었는지 알기 위한 서명. */
  function assumptionSig(state, company) {
    const c = company || companyOf(state).company;
    if (!c) return 'no-company';
    const applied = sortedSegments(c).map((s) => [s.id, s.sales, s.v, appliedPct(getAnswer(state.answers, s.id, 'price')), appliedPct(getAnswer(state.answers, s.id, 'volume'))]);
    return JSON.stringify([state.kind, c.fixed, c.da, c.nonOp, c.tax, c.attrib, c.shares, c.netDebt, applied, state.multiples.per, state.multiples.ev]);
  }

  function nextSuggestions(company, answers, eff) {
    const byEffect = new Map(eff.rows.map((r) => [r.segId + ':' + r.item, Math.abs(r.effect || 0)]));
    const items = [];
    sortedSegments(company).forEach((seg, rank) => {
      for (const item of ITEMS) {
        const a = getAnswer(answers, seg.id, item);
        const status = answerStatus(a);
        if (status === 'none') continue;
        const label = `${seg.name} ${item === 'price' ? '판매가격' : '판매량'} 변화율`;
        const note = status === 'applied' ? `내 가정 ${fmtPct(a.pct)}` : status === 'same' ? '내 가정 0%(비슷함)' : status === 'unsure' ? '판단 유보' : '방향만 정함';
        items.push({ text: `${label} (${note})`, weight: byEffect.get(seg.id + ':' + item) || 0, rank, item });
      }
    });
    items.sort((a, b) => b.weight - a.weight || a.rank - b.rank || (a.item === 'price' ? -1 : 1));
    return [items[0] ? items[0].text : '', items[1] ? items[1].text : ''];
  }

  const CELL_TITLES = ['한 줄 결론', '이 회사는 어떻게 돈을 버나', '내가 세운 가정', '계산 경로', '다른 방법으로 본 값', '내가 틀린다면', '다음에 확인할 숫자 2개'];
  const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥', '⑦'];

  function valueLine(label, won, held, need) {
    if (won !== null) return `${label} 기준 ${fmtNum(won)}원`;
    if (held) return `${label} 기준 보류(${held})`;
    return `${label} 기준 미정(${need || '배수를 정해 주세요'})`;
  }

  /** 화면·리포트·텍스트 복사가 함께 쓰는 분석 결과. */
  function analyze(state) {
    const built = companyOf(state);
    const company = built.company;
    if (!company) return { ok: false, built, company: null };
    const answers = state.answers || {};
    const mult = state.multiples || {};
    const cur = compute(company, answers, mult);
    const base = compute(company, {}, mult);
    const eff = effects(company, answers, mult);
    const be = breakEven(company, answers);
    const segs = sortedSegments(company);
    const total = sum(company.segments.map((s) => s.sales));
    const sig = assumptionSig(state, company);
    const memoStale = !!(state.memo && state.memo.trim() && state.memoSig !== sig);
    const multiplesSet = mult.per > 0 && mult.ev > 0;

    const assumptions = [];
    const counts = { none: 0, same: 0, unsure: 0, pending: 0, applied: 0 };
    for (const seg of segs) {
      for (const item of ITEMS) {
        const a = getAnswer(answers, seg.id, item);
        const d = describeAnswer(seg, item, a);
        counts[d.status] += 1;
        assumptions.push({ segId: seg.id, segName: seg.name, item, itemLabel: ITEM_LABEL[item], ...d });
      }
    }
    const suggestionsNext = nextSuggestions(company, answers, eff);
    const next = [0, 1].map((i) => (typeof state.next[i] === 'string' ? state.next[i] : suggestionsNext[i]));
    const nextAuto = [0, 1].map((i) => typeof state.next[i] !== 'string');

    // ① 한 줄 결론
    const c1 = [];
    if (cur.held.all) c1.push(`계산 보류: ${cur.held.all}`);
    else {
      c1.push(`${valueLine('PER', cur.perWon, cur.held.per, cur.need.per)}, ${valueLine('EV/EBITDA', cur.evWon, cur.held.ev, cur.need.ev)}.`);
      if (company.price) {
        const vs = [];
        if (cur.perWon !== null) vs.push(`PER 기준 ${fmtPct(((cur.perWon - company.price) / company.price) * 100)}`);
        if (cur.evWon !== null) vs.push(`EV/EBITDA 기준 ${fmtPct(((cur.evWon - company.price) / company.price) * 100)}`);
        if (vs.length) c1.push(`현재 주가 ${fmtNum(company.price)}원 대비 ${vs.join(', ')}.`);
      }
      c1.push('두 값을 평균하지 않아요. 투자 권유가 아닙니다.');
    }
    // ② 돈 버는 법
    const c2 = segs.map((s) => `${s.name} ${fmtNum((s.sales / total) * 100, 1)}% (${fmtEok(s.sales)})`);
    c2.push('매출 = 가격 × 판매량. 사업마다 가격과 판매량이 바뀌면 이익이 바뀌어요.');
    c2.push(`사업 원형: ${company.archetype}(이번 버전은 한 가지로 고정)`);
    // ③ 가정
    const c3 = assumptions.map((a) => `${a.segName} ${a.itemLabel}: 내 생각 ${a.thought} / 적용 ${a.applied} [${TAGS[a.tag]}] / 근거 ${a.basis}`);
    // ④ 계산 경로
    const path = [
      { label: '매출', base: fmtEok(base.sales), now: fmtEok(cur.sales) },
      { label: '공헌이익', base: fmtEok(base.contrib), now: fmtEok(cur.contrib) },
      { label: '영업이익', base: fmtEok(base.op), now: fmtEok(cur.op) },
      { label: '순이익', base: base.ni === null ? '보류' : fmtEok(base.ni), now: cur.ni === null ? '보류' : fmtEok(cur.ni) },
      { label: 'EPS', base: base.eps === null ? '보류' : fmtEps(base.eps), now: cur.eps === null ? '보류' : fmtEps(cur.eps) },
      { label: '× PER', base: fmtMult(mult.per), now: fmtMult(mult.per) },
      { label: '주당가치(PER)', base: base.perWon === null ? '보류·미정' : fmtNum(base.perWon) + '원', now: cur.perWon === null ? '보류·미정' : fmtNum(cur.perWon) + '원' },
    ];
    const c4 = path.map((p) => `${p.label}: 기준 ${p.base} → 예상 ${p.now}`);
    // ⑤ 다른 방법
    const c5 = [];
    if (cur.perWon !== null && cur.evWon !== null) {
      const diff = cur.evWon - cur.perWon;
      c5.push(`EV/EBITDA 기준 ${fmtNum(cur.evWon)}원은 PER 기준 ${fmtNum(cur.perWon)}원보다 ${fmtNum(Math.abs(diff))}원${diff === 0 ? ' 차이로 같아요' : diff > 0 ? '(' + fmtPct((diff / cur.perWon) * 100, false) + ') 높아요' : '(' + fmtPct((-diff / cur.perWon) * 100, false) + ') 낮아요'}.`);
      c5.push(`EV/EBITDA는 감가상각 전 이익(EBITDA ${fmtEok(cur.ebitda)}) × ${fmtMult(mult.ev)}에서 순차입금 ${fmtEok(company.netDebt)}을 빼서 봐요. 두 값은 평균하지 않아요.`);
    } else if (multiplesSet || cur.held.per || cur.held.ev) {
      c5.push(valueLine('EV/EBITDA', cur.evWon, cur.held.ev, cur.need.ev));
      c5.push(valueLine('PER', cur.perWon, cur.held.per, cur.need.per));
    }
    // ⑥ 내가 틀린다면
    const c6 = be.map((b) => b.text);
    if (!be.length) c6.push('가격 상승이나 판매량 감소로 답한 사업이 없어 손익분기 문장이 없어요.');
    c6.push(`모든 답이 ‘비슷함’이면: ${valueLine('PER', base.perWon, base.held.per, base.need.per)}, ${valueLine('EV/EBITDA', base.evWon, base.held.ev, base.need.ev)}.`);
    // ⑦ 다음 확인 숫자
    const c7 = next.map((t, i) => `${i + 1}. ${t || '(비어 있음)'}`);

    const answered = counts.same + counts.unsure + counts.applied + counts.pending;
    const filled = [
      !cur.held.all && multiplesSet,
      true,
      answered > 0 && counts.pending === 0,
      !cur.held.all,
      multiplesSet && !cur.held.all,
      !cur.held.all && multiplesSet,
      !!(next[0] && next[0].trim() && next[1] && next[1].trim()),
    ];
    const cells = [c1, c2, c3, c4, c5, c6, c7].map((lines, i) => ({ no: i + 1, mark: CIRCLED[i], title: CELL_TITLES[i], lines, filled: filled[i] }));
    const empty = cells.filter((c) => !c.filled).map((c) => c.mark);
    return {
      ok: true, built, company, cur, base, eff, be, segs, total, assumptions, counts, path,
      next, nextAuto, nextSuggestions: suggestionsNext, sig, memoStale, multiplesSet,
      cells, complete: empty.length === 0 && counts.applied + counts.same > 0, empty,
      status: (empty.length ? '빈 칸 ' + empty.join(' ') : counts.applied + counts.same ? '리포트 양식 완성' : '기준 실적 확인 중') +
        ' · 미응답 ' + counts.none + '건 · 판단 유보 ' + counts.unsure + '건',
      footer: {
        year: company.year === null ? '가상(연도 없음)' : String(company.year),
        source: company.kind === 'virtual' ? TAGS.virtual : TAGS.input,
        rules: state.kind === 'direct' ? 'S1-cost-2026-12-16' : RULES_VERSION,
        date: state.updatedAt || state.createdAt,
      },
    };
  }

  /** ‘텍스트로 복사’에 쓰는 글. */
  function reportText(state) {
    const a = analyze(state);
    if (!a.ok) return '';
    const lines = [`Finote 간단 모드 리포트 — ${a.company.name}`, a.status, ''];
    for (const cell of a.cells) {
      lines.push(`${cell.mark} ${cell.title}${cell.filled ? '' : ' (빈 칸)'}`);
      for (const line of cell.lines) lines.push('  ' + line);
      lines.push('');
    }
    if (a.eff.rows.length) {
      lines.push(`답별 효과(${a.eff.metric === 'per' ? 'PER 주당가치' : a.eff.metric === 'eps' ? 'EPS' : '영업이익'} 기준)`);
      for (const r of a.eff.rows) lines.push(`  ${r.segName} ${ITEM_LABEL[r.item]} ${fmtPct(r.pct)}: ${effectText(r.effect, a.eff.metric)}`);
      lines.push(`  합 ${effectText(a.eff.sum, a.eff.metric)} / 전체 변화 ${effectText(a.eff.total, a.eff.metric)}`);
      if (a.eff.message) lines.push('  ' + a.eff.message);
      lines.push('');
    }
    lines.push('메모');
    lines.push(state.memo && state.memo.trim() ? state.memo.trim() : '(비어 있음)');
    if (a.memoStale) lines.push('※ 메모를 쓴 뒤 가정이 바뀌었어요. 메모를 다시 확인하세요.');
    lines.push('');
    lines.push(`기준 연도: ${a.footer.year} · 자료 출처: ${a.footer.source} · 규칙 버전: ${a.footer.rules} · 작성일: ${a.footer.date}`);
    return lines.join('\n');
  }

  function effectText(x, metric) {
    if (x === null || x === undefined) return '보류';
    if (metric === 'op') return (x > 0 ? '+' : '') + fmtEok(x);
    if (metric === 'eps') return (x > 0 ? '+' : '') + fmtEps(x);
    const won = roundWon(x);
    return (won > 0 ? '+' : '') + fmtNum(won) + '원';
  }

  return {
    RULES_VERSION, FORMAT, FORMAT_VERSION, STORAGE_KEY, EOK, ITEMS, PCT_MIN, PCT_MAX, STEP, MAX_CASES, MAX_SEGMENTS, SCREENS,
    TAGS, ITEM_LABEL, DIR_LABEL, DIR_ORDER,
    parseNum, parseList, fmtNum, fmtEok, fmtEps, fmtWon, fmtMult, fmtShares, fmtPct, fmtRatio, roundWon, median,
    virtualCompany, emptyInput, emptySegment, buildCompany, sortedSegments, companyOf,
    suggest, noAnswer, chooseDirection, pickCase, setMine, nudge, answerStatus, appliedPct, answerTag, getAnswer, describeAnswer,
    compute, effects, breakEven, effectText,
    newState, validateState, serialize, parseState, applyImport, assumptionSig, analyze, reportText,
  };
});
