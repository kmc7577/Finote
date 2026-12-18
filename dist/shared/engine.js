'use strict';
// One implementation for the static site and Expo. Data is injected by each client.
function createEngine(referenceData = []) {
  const margin = (r) => (r[2] / r[1]) * 100;
  const netMargin = (r) => (r[3] / r[1]) * 100;
  const growth = (a, b) => (a / b - 1) * 100;
  function effects(a, b) {
    const sales = (b[1] - a[1]) * (a[2] / a[1]),
      delta = b[2] - a[2];
    const clean = (v) => (Math.abs(v) < 1e-8 ? 0 : v);
    const x = clean(sales),
      y = clean(delta - sales),
      total = Math.abs(x) + Math.abs(y);
    return {
      x,
      y,
      d: clean(delta),
      sx: total ? Math.abs(x) / total : 0,
      sy: total ? Math.abs(y) / total : 0,
      opposed: x * y < 0,
    };
  }
  // P01 · one judgment for values that can be zero or negative. Judge raw values; round only for display.
  // pct is null whenever a percentage would mislead (loss or zero in the base year, or missing data).
  function judge(a, b) {
    if (a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b))
      return { state: 'missing', label: '전년 자료 없음', delta: null, pct: null };
    const z = (v) => Math.abs(v) < 1e-9,
      d = z(b - a) ? 0 : b - a,
      r = (state, label, pct = null) => ({ state, label, delta: d, pct });
    if (z(a))
      return z(b)
        ? r('flat', '변동 없음')
        : b > 0
          ? r('gain', '이익 발생')
          : r('loss', '손실 발생');
    if (a < 0) {
      if (z(b)) return r('even', '손익분기(적자 해소)');
      if (b > 0) return r('turn', '흑자 전환');
      return d > 0
        ? r('narrow', '적자 축소')
        : d < 0
          ? r('widen', '적자 확대')
          : r('still', '적자 지속');
    }
    if (z(b)) return r('even', '손익분기(100% 감소)', -100);
    if (b < 0) return r('flip', '적자 전환');
    return r(d > 0 ? 'up' : d < 0 ? 'down' : 'flat', '', (b / a - 1) * 100);
  }
  function price(eps, g, pe) {
    return eps > 0 && g > -100 && pe > 0 ? Math.round(eps * (1 + g / 100) * pe) : null;
  }
  function validateRows(rows) {
    return (
      Array.isArray(rows) &&
      rows.length >= 2 &&
      rows.length <= 5 &&
      rows.every(
        (r, i) =>
          Array.isArray(r) &&
          r.length === 4 &&
          Number.isInteger(r[0]) &&
          r[0] >= 1900 &&
          r[0] <= 2100 &&
          (!i || r[0] === rows[i - 1][0] + 1) &&
          r.slice(1).every((v) => Number.isFinite(v) && Math.abs(v) < 1e11) &&
          r[1] >= 0.0001,
      )
    );
  }

  const sectorFor = (c) =>
    ({ ss: 'semi', sk: 'semi', nv: 'web' })[c.id] ||
    referenceData.find((x) => c.industry && x.name.slice(3) === c.industry)?.key ||
    '';
  const getRef = (s) =>
    s.sector === 'own' ? s.own : referenceData.find((r) => r.key === s.sector);
  const roundTo = (n, d = 2) => Math.round((n + Number.EPSILON * Math.abs(n)) * 10 ** d) / 10 ** d;
  function newEstimate(c) {
    const r = c.rows.at(-1);
    return {
      sector: sectorFor(c),
      own: null,
      mode: 'growth',
      eps: c.eps ?? '',
      g: 0,
      sales: 0,
      margin: c.quick ? 0 : roundTo(netMargin(r), 4),
      direct: c.eps > 0 ? c.eps : '',
      pe: 15,
      quote: '',
      example: true,
    };
  }
  const allowed = (v, from, to) =>
    typeof v === 'number' && Number.isFinite(v) && v >= from && v <= to;
  function projection(c, s) {
    const r = c.rows.at(-1),
      ref = getRef(s),
      base = netMargin(r);
    let projected, rev, net;
    if (s.mode === 'direct') {
      if (!allowed(s.direct, 0.01, 1e9))
        return {
          error:
            '예상 EPS를 0원보다 큰 숫자로 입력해 주세요. 적자 기업에는 PER을 적용할 수 없어요.',
        };
      projected = s.direct;
    } else {
      if (!allowed(s.eps, 0.01, 1e9))
        return {
          error: '기준 EPS가 양수여야 해요. 흑자 전환을 가정하면 ‘예상 EPS’에서 직접 입력하세요.',
        };
      if (s.mode === 'growth') {
        if (!allowed(s.g, -99, 5000))
          return { error: 'EPS 성장률은 −99%에서 5,000% 사이로 입력해 주세요.' };
        projected = s.eps * (1 + s.g / 100);
      } else {
        if (c.quick)
          return {
            error: '간편 계산에서는 매출을 추정할 수 없어요. 기업 추가에서 재무제표로 등록하세요.',
          };
        if (base <= 0)
          return {
            error:
              '기준 연도에 순손실이 있으면 이 방식으로 EPS를 추정하기 어려워요. 예상 EPS를 직접 입력하세요.',
          };
        if (!allowed(s.sales, -99, 5000))
          return { error: '매출 성장률을 −99%에서 5,000% 사이로 입력해 주세요.' };
        if (!allowed(s.margin, 0.0001, 100))
          return {
            error:
              '순이익률이 0% 이하이면 PER을 적용할 수 없어요. 양수인 순이익률을 100% 이내로 입력하세요.',
          };
        rev = r[1] * (1 + s.sales / 100);
        net = (rev * s.margin) / 100;
        projected = s.eps * (net / r[3]);
      }
    }
    if (!allowed(s.pe, 0.01, 500))
      return { error: '적용 PER을 0.01~500배 범위에서 입력해 주세요.' };
    if (s.quote !== '' && !allowed(s.quote, 0.01, 1e10))
      return { error: '비교 주가를 양수로 입력하거나 비워 두세요.' };
    if (projected > 1e11)
      return { error: '산출된 EPS가 너무 커요. 순이익률과 입력 단위를 확인해 주세요.' };
    const p = price(projected, 0, s.pe);
    if (p < 1) return { error: '계산 결과가 1원 미만이에요. EPS와 PER 단위를 확인해 주세요.' };
    const refPrice = ref ? price(projected, 0, ref.pe) : null;
    return {
      p,
      refPrice,
      projected,
      rev,
      net,
      delta: s.quote !== '' ? growth(p, s.quote) : null,
      req: s.quote !== '' ? s.quote / s.pe : null,
    };
  }
  // Review P1-3 · peer PER defaults to the median. Loss-making (≤0) and >500배 values are excluded and counted.
  function makeReference(name, values, date, basis) {
    const xs = String(values ?? '')
      .replaceAll('−', '-')
      .split(/[\s,;，]+/)
      .filter(Boolean);
    if (!xs.length || xs.length > 50 || xs.some((x) => !/^[+-]?\d+(?:\.\d{1,4})?$/.test(x)))
      throw new Error(
        'PER을 숫자로 최대 50개까지 넣어 주세요. 적자 기업은 음수로 넣으면 제외해요. 소수점은 4자리까지 지원해요.',
      );
    if (!name.trim()) throw new Error('업종이나 비교군 이름을 입력해 주세요.');
    const nums = xs.map(Number),
      used = nums.filter((v) => allowed(v, 0.01, 500)),
      sorted = [...used].sort((a, b) => a - b),
      m = sorted.length >> 1;
    if (!used.length)
      throw new Error(
        '0.01~500배 사이의 양수 PER이 하나 이상 필요해요. 음수와 500배 초과 값은 제외돼요.',
      );
    const median = sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2;
    return {
      key: 'own',
      name: name.trim(),
      count: used.length,
      excluded: nums.length - used.length,
      values: used,
      raw: xs.join(', '),
      pe: roundTo(median),
      mean: roundTo(used.reduce((a, b) => a + b, 0) / used.length),
      harmonic: roundTo(used.length / used.reduce((a, b) => a + 1 / b, 0)),
      date: date || '기준일 미입력',
      net: null,
      basis: basis === 'trailing' ? 'trailing' : 'forward',
    };
  }
  // Theoretical (justified) forward PER and PBR from ROE, required return r and growth g, all in %.
  function justified(roe, r, g) {
    if (![roe, r, g].every(Number.isFinite))
      return { error: 'ROE, 요구수익률, 성장률을 모두 숫자로 넣어 주세요.' };
    if (r <= 0 || r > 50) return { error: '요구수익률은 0%보다 크고 50% 이하로 넣어 주세요.' };
    if (g <= -50) return { error: '성장률은 −50%보다 크게 넣어 주세요.' };
    if (g >= r) return { error: '성장률이 요구수익률 이상이면 이 식으로 계산할 수 없어요.' };
    if (roe <= 0 || roe > 200) return { error: 'ROE가 0% 이하이면 이 방식으로 계산하지 않아요.' };
    if (g >= roe)
      return { error: '성장률이 ROE 이상이면 배당성향이 0 이하가 되어 계산하지 않아요.' };
    const payout = 1 - g / roe,
      at = (x) => (x < r && x < roe ? roundTo((1 - x / roe) / ((r - x) / 100), 2) : null);
    return {
      payout: roundTo(payout * 100, 2),
      pe: at(g),
      pbr: roundTo((roe - g) / (r - g), 2),
      narrow: r - g < 2,
      low: at(g - 0.5),
      high: at(g + 0.5),
    };
  }
  // Review P1-5 · cyclical companies also get earnings averaged over the available years (constant share count).
  function normalizedEps(c, base) {
    const rows = c.rows || [],
      r = rows.at(-1),
      eps = base > 0 ? base : c.eps;
    if (!(eps > 0) || rows.length < 3 || rows.some((x) => x.length < 4) || !(r[3] > 0)) return null;
    const avg = rows.reduce((a, x) => a + x[3], 0) / rows.length;
    return avg > 0
      ? { eps: (eps * avg) / r[3], avg, from: rows[0][0], to: r[0], n: rows.length }
      : null;
  }
  // R4 P03 · judge in the order financial → cyclical → loss → other. Suitability is not a price forecast.
  function traits(c) {
    const rows = c.rows || [],
      full = rows.length >= 2 && rows.every((r) => r.length === 4),
      last = rows.at(-1),
      ind = c.industry || '';
    const fin = /은행|보험|증권|금융|카드|캐피탈/.test(ind),
      loss = full ? last[3] <= 0 : !(c.eps > 0);
    const margins = full ? rows.map((r) => (r[2] / r[1]) * 100) : [],
      swing = margins.length >= 3 ? Math.max(...margins) - Math.min(...margins) : 0;
    const pastLoss = full && rows.slice(0, -1).some((r) => r[3] <= 0 || r[2] <= 0);
    const cyc =
      !fin &&
      full &&
      (/반도체|메모리|자동차|화학|철강|조선|해운|정유|건설|항공/.test(ind) ||
        swing >= 15 ||
        (pastLoss && !loss));
    return { fin, cyc, loss, known: full, swing, pastLoss, steady: full && !fin && !cyc && !loss };
  }
  function recommend(c, s) {
    const t = traits(c),
      M = (name, why, need = '') => ({ name, why, need });
    const per = M('PER', '예상 EPS에 적용 PER을 곱해요. 이익이 꾸준할 때 가장 읽기 쉬워요.');
    const norm = M(
      '정상화 이익 PER',
      '호황·불황을 평균한 이익에 PER을 곱해요. 한 해의 고점이나 저점에 기대지 않아요.',
    );
    const peg = M(
      'PEG',
      'PER을 EPS 성장률(%)로 나눠 성장에 비해 비싼지 봐요.',
      s.mode === 'growth' && s.g > 0 ? '' : 'EPS 성장률 방식에서 0%보다 큰 성장률',
    );
    const dcf = M('DCF', '앞으로 남길 현금을 할인해 더해요.', '영업현금흐름, 설비투자, 할인율');
    const ev = M(
      'EV/EBITDA',
      '빚까지 포함한 회사 값을 감가상각 전 이익과 비교해요.',
      '감가상각비, 순차입금, 시가총액',
    );
    const sales = M(
      'EV/Sales · PSR',
      '매출의 몇 배인지 봐요. 흑자전환 경로와 함께 봐야 해요.',
      '시가총액, 순차입금',
    );
    const book = M(
      'PBR · RIM',
      '장부가치와 ROE로 평가해요. 금융업의 기본 방법이에요.',
      '자본총계, ROE, 자본비용',
    );
    const ddm = M('DDM', '앞으로 받을 배당을 현재가치로 바꿔 더해요.', '주당배당금, 배당 성장률');
    let first,
      cross,
      hard,
      note = '';
    if (!t.known) {
      first = c.eps > 0 ? [per] : [];
      cross = [];
      hard = c.eps > 0 ? [ev, dcf] : [{ ...per, need: '흑자전환을 가정한 예상 EPS' }, ev];
      note =
        '실적 자료가 없어 기업 특성을 판정하지 못했어요. 재무제표로 등록하면 더 자세히 추천해요.';
    } else if (t.fin) {
      first = [book];
      cross = [ddm, per];
      hard = [{ ...ev, why: '은행·보험은 부채가 영업 재료라 EV 배수가 맞지 않아요.' }];
    } else if (t.cyc) {
      first = t.loss ? [norm, sales] : [norm];
      cross = t.loss ? [dcf] : [per, dcf];
      hard = t.loss ? [{ ...per, skip: '올해 적자라 실적 PER은 제외해요' }, ev] : [ev];
    } else if (t.loss) {
      first = [sales];
      cross = [
        dcf,
        {
          ...per,
          name: '흑자전환 가정 PER',
          why: '흑자전환을 가정한 예상 EPS에 선행 PER을 곱해요. 실적과 구분해 표시해요.',
        },
      ];
      hard = [{ ...per, skip: '올해 적자라 실적 PER은 제외해요' }, ev];
    } else {
      first = [per];
      cross = [peg, dcf];
      hard = [ev];
    }
    return { traits: t, first, cross, hard, note };
  }
  // This deliberately narrow parser ignores no stray numbers. It never sends text to a model.
  // readSentence returns what it read so the screen can ask for confirmation before applying (review P0-1).
  const unitOf = { 천원: 1000, 만원: 10000, 원: 1 };
  function readAssumptions(text, source) {
    return readSentence(text, source).s;
  }
  function readSentence(text, source) {
    const s = { ...source },
      original = text.trim();
    if (/\d,\d/.test(original.replace(/\d{1,3}(?:,\d{3})+(?!\d)/g, '')))
      throw new Error('금액은 숫자만 쓰거나 천 단위로 구분해 주세요.');
    if (!original) throw new Error('가정을 입력하거나 아래 예시를 선택해 주세요.');
    let line = original
      .toLowerCase()
      .replaceAll('−', '-')
      .replaceAll('△', '-')
      .replaceAll('％', '%')
      .replaceAll('퍼센트', '%')
      .replace(/(\d),(?=\d{3}(?:[,\s원]|$))/g, '$1')
      .replace(/[\s,·?？!]/g, '');
    const touched = new Set(),
      seq = [],
      raw = {};
    function put(k, v, m = '') {
      if (touched.has(k)) throw new Error('한 번에 같은 항목의 값을 두 개 넣을 수 없어요.');
      touched.add(k);
      s[k] = v;
      seq.push(k);
      raw[k] = m;
    }
    function take(re, fn, checkPrefix = false) {
      line = line.replace(re, (m, num, dir, offset) => {
        if (checkPrefix && offset > 0 && /[가-힣]/.test(line[offset - 1])) return m;
        fn(Number(num), dir, m);
        return ' ';
      });
    }
    const money = (v, u) => roundTo(v * (unitOf[u] || 1), 4);
    if (/영업이익(?!률)/.test(line))
      throw new Error(
        '영업이익 증가율은 EPS 성장률로 쓸 수 없어요. EPS 성장률이나 매출 성장률·순이익률로 입력해 주세요.',
      );
    const down = [
      '하락',
      '감소',
      '하향',
      '줄면',
      '줄어',
      '내리면',
      '줄고',
      '떨어',
      '줄었',
      '축소',
      '둔화',
      '후퇴',
    ];
    const signedBy = (n, dir) => (down.includes(dir) ? -Math.abs(n) : n);
    const ref = getRef(s);
    if (/(?:업종|산업|비교군|피어)(?:별)?(?:평균|기준)/.test(line)) {
      if (!ref) throw new Error('먼저 비교할 업종이나 비교군을 정해 주세요.');
      let m = line.match(
        /(?:업종|산업|비교군|피어)(?:별)?(?:평균|기준)(?:per|퍼)?(?:보다|대비|에서|에|의)?(?:([+-]?\d+(?:\.\d+)?)%(할인|할증|프리미엄|상향|하향|낮게|높게)?)?/,
      );
      const rate = ['할인', '하향', '낮게'].includes(m[2])
        ? -Math.abs(Number(m[1]))
        : Number(m[1] || 0);
      // '평균' means the arithmetic mean the user named; '기준' keeps the default median. The basis is shown.
      const useMean = /평균/.test(m[0]) && Number.isFinite(ref.mean);
      const basisPe = useMean ? ref.mean : ref.pe;
      put(
        'pe',
        roundTo(basisPe * (1 + rate / 100), 4),
        m[0] + ' (' + (useMean ? '산술평균 ' : /평균/.test(m[0]) ? '평균 자료가 없어 기준값 ' : '중앙값 ') + basisPe + '배 기준)',
      );
      line = line.replace(m[0], ' ');
    }
    take(
      /(?:순이익률|순익률|순이익율|순마진)(?:을|은|이|가|=|:)?([+-]?\d+(?:\.\d+)?)%/,
      (v, _, m) => put('margin', v, m),
    );
    take(
      /(?:매출액|매출)(?:성장률|증가율|성장|이|을|은|=|:)?([+-]?\d+(?:\.\d+)?)%(성장|증가|하락|감소|상승|줄면|늘면|늘고|늘어|확대|줄어|내리면|줄고|떨어|하향|줄었|축소|둔화|후퇴)?/,
      (v, dir, m) => put('sales', signedBy(v, dir), m),
    );
    take(
      /(?:eps|주당순이익|이익|순이익)(?:성장률|증가율|성장|가|이|을|은|는|=|:)?([+-]?\d+(?:\.\d+)?)%(성장|증가|하락|감소|상승|줄면|늘면|늘고|늘어|확대|줄어|내리면|줄고|떨어|하향|줄었|축소|둔화|후퇴)?/,
      (v, dir, m) => put('g', signedBy(v, dir), m),
      true,
    );
    take(
      /(?:예상|목표|내년)?(?:eps|주당순이익)(?:를|가|은|는|=|:)?([+-]?\d+(?:\.\d+)?)(천원|만원|원)?/,
      (v, u, m) => put('direct', money(v, u), m),
    );
    take(
      /(?:현재가|현재주가|비교주가|기준주가|현주가)(?:를|가|은|는|=|:)?([+-]?\d+(?:\.\d+)?)(천원|만원|원)?/,
      (v, u, m) => put('quote', money(v, u), m),
    );
    take(
      /(?:per|주가수익비율|피이알|멀티플|피어배수)(?:를|이|은|는|=|:)?([+-]?\d+(?:\.\d+)?)배?/,
      (v, _, m) => put('pe', v, m),
    );
    take(/([+-]?\d+(?:\.\d+)?)배(?:per)?/, (v, _, m) => put('pe', v, m));
    if (
      !seq.length ||
      /[\d%]|할인|할증|영업이익|영업률|pbr|ebitda|배당|배수|순이익률|현금흐름|roe|천원|만원|억원|가중|마이너스|[+-]/.test(
        line,
      ) ||
      /[가-힣a-z]/.test(
        line.replace(
          /그리고|이라면|라면|이면|한다면|하면|나면|들면|나고|들고|일때|적용|가정|하고|및|와|과|으로|면|로/g,
          '',
        ),
      )
    )
      throw new Error(
        '입력을 모두 해석하지 못했어요. 예시처럼 성장률에는 %, PER에는 배, 금액에는 원을 붙여 주세요.',
      );
    if (
      Number(touched.has('g')) +
        Number(touched.has('direct')) +
        Number(touched.has('margin') || touched.has('sales')) >
      1
    )
      throw new Error('EPS 성장률, 예상 EPS, 매출 방식 중 한 가지를 선택해 주세요.');
    if (touched.has('direct')) s.mode = 'direct';
    if (touched.has('g')) s.mode = 'growth';
    if (touched.has('sales') || touched.has('margin')) s.mode = 'sales';
    if (touched.has('pe')) s.example = false;
    return { s, items: seq.map((k) => ({ k, v: s[k], raw: raw[k] })) };
  }

  return {
    margin,
    netMargin,
    growth,
    effects,
    judge,
    price,
    validateRows,
    sectorFor,
    getRef,
    roundTo,
    newEstimate,
    allowed,
    projection,
    makeReference,
    justified,
    normalizedEps,
    traits,
    recommend,
    readAssumptions,
    readSentence,
  };
}
if (typeof module !== 'undefined') module.exports = createEngine;
