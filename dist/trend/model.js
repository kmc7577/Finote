/*
 * Finote S2 추세 모드 계산 모듈 (명세: docs/s2-trend-mode.md, 규칙 버전 S2-2026-12-15)
 *
 * 기본값은 ‘최근 4년 흐름이 내년에도 이어진다’(최근 4년 중간값)이고, 사용자는 달라질 항목만 골라 바꾼다.
 * 숫자 읽기·표시와 가상 A사의 사업별 계산은 S1 모듈(simple/src/model.js)을 그대로 쓴다.
 * 금액은 억 원, EPS·주당가치는 원, 변화율·이익률은 % 숫자(9.5 = 9.5%). 마지막 주당가치만 원 단위로 반올림한다.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(
    node ? require('../simple/model.js') : root.FinoteSimple,
    node ? require('./data.js') : root.FinoteTrendData,
    node ? require('./bm.js') : root.FinoteTrendBM,
  );
  if (node) module.exports = api;
  else root.FinoteTrend = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (S, DATA, BM) {
  'use strict';

  const RULES_VERSION = 'S2-2026-12-15';
  const FORMAT = 'finote-trend';
  const FORMAT_VERSION = 1;
  const STORAGE_KEY = 'finote-preview-03-trend';
  const WINDOW = 4; // 최근 4년
  const MAX_SEGMENTS = 5;
  const MAX_IMPORT_CHARS = 1000000;
  const SCREENS = ['start', 'company', 'trend', 'multiples', 'results', 'report', 'data'];
  const WORK = ['company', 'trend', 'multiples', 'results', 'report'];
  const RANGE = { growth: [-90, 200], margin: [-50, 80], price: [-50, 50], volume: [-50, 50] };
  const STEP = { growth: 1, margin: 1, price: 0.5, volume: 0.5 };
  const SRCS = ['case', 'industry', 'mine'];
  const TAGS = Object.assign({}, S.TAGS, { filed: '회사 발표 자료', stats: '공공 통계', note: '앱 설명' });
  const AGO = ['5년 전', '4년 전', '3년 전', '2년 전', '작년'];

  const { fmtNum, fmtPct, fmtEps, fmtMult, roundWon, median, parseNum } = S;
  const sum = (list) => list.reduce((a, b) => a + b, 0);
  const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
  /** 억 원. 1만 억 이상은 정수, 그 아래는 소수 셋째 자리까지(S1과 같은 표시). */
  const fmtEok = (x) => (x === null || x === undefined || !Number.isFinite(x) ? '–' : fmtNum(x, Math.abs(x) >= 10000 ? 0 : 3) + '억');
  /** 이익률 차이는 %p. */
  const fmtPp = (x) => (x === null || x === undefined || !Number.isFinite(x) ? '–' : (x > 0 ? '+' : '') + fmtNum(x, 2, 1) + '%p');
  const fmtRate = (x) => fmtPct(x, false);

  // ───────────────────────── 기업 ─────────────────────────

  function companyList() {
    const a = S.virtualCompany();
    return [{ id: 'a', name: a.name, industry: '식품·음료(가상)', virtual: true }].concat(
      DATA.companies.map((c) => ({ id: c.id, name: c.name, industry: c.industry, virtual: false })),
    );
  }
  function realCompany(id) {
    return DATA.companies.find((c) => c.id === id) || null;
  }
  const COMPANY_IDS = ['a'].concat(DATA.companies.map((c) => c.id));

  /** 문서 06 5장 이익 성격(임시 기준). 5년 영업이익률의 최고−최저와 적자 연도로만 본다. */
  function character(rows) {
    if (!rows || rows.length < 3) return null;
    const opm = rows.map((r) => (r[2] / r[1]) * 100);
    const range = Math.max(...opm) - Math.min(...opm);
    const losses = rows.filter((r) => r[2] < 0).map((r) => r[0]);
    const first = rows[0][0];
    const last = rows[rows.length - 1][0];
    let kind;
    let label;
    let text;
    if (losses.length || range >= 10) {
      kind = 'cyclical';
      label = '경기순환';
      text = `${first}~${last}년 영업이익률이 최저 ${fmtRate(Math.min(...opm))}에서 최고 ${fmtRate(Math.max(...opm))}까지 ${fmtNum(range, 1, 1)}%p 움직였어요${losses.length ? `(${losses.join('·')}년 영업적자)` : ''}. 이 회사 이익은 경기를 많이 타는 편이에요.`;
    } else if (range >= 5) {
      kind = 'watch';
      label = '안정 성장(출렁임 주의)';
      text = `${first}~${last}년 영업이익률 최고−최저가 ${fmtNum(range, 1, 1)}%p예요. 안정 성장으로 보되 출렁임을 조심하세요.`;
    } else {
      kind = 'stable';
      label = '안정 성장';
      text = `${first}~${last}년 영업적자가 없고 영업이익률 최고−최저가 ${fmtNum(range, 1, 1)}%p로 좁아요. 이익이 꾸준한 편이에요.`;
    }
    return { kind, label, text, range, losses, rule: '문서 06 5장 임시 기준: 5년 중 적자 1년 이상 또는 영업이익률 최고−최저 10%p 이상이면 경기순환, 5%p 미만이면 안정 성장, 그 사이는 출렁임 주의' };
  }

  /** 한국은행 업종 지표(같은 연도만). */
  function ecosFor(c) {
    const ind = c && c.ecos && DATA.ecos.industries[c.ecos];
    if (!ind) return null;
    const rows = c.rows.map((r, i) => {
      const y = ind.years[String(r[0])] || null;
      return {
        year: r[0],
        coGrowth: i ? (r[1] / c.rows[i - 1][1] - 1) * 100 : null,
        indGrowth: y && Number.isFinite(y.sales) ? y.sales : null,
        coOpm: (r[2] / r[1]) * 100,
        indOpm: y && Number.isFinite(y.opm) ? y.opm : null,
      };
    });
    const win = rows.slice(-WINDOW);
    const g = win.map((r) => r.indGrowth).filter(Number.isFinite);
    const m = win.map((r) => r.indOpm).filter(Number.isFinite);
    return {
      code: c.ecos,
      label: ind.label,
      name: ind.name,
      rows,
      growthMedian: g.length === WINDOW ? median(g) : null,
      opmMedian: m.length === WINDOW ? median(m) : null,
      years: `${win[0].year}~${win[win.length - 1].year}`,
      by: 'Finote가 고른 업종(DART 업종코드 확인 전)',
    };
  }

  /** 한국거래소 업종 시장 배수(KOSIS). PER 0·빈 값은 ‘산출 안 됨’. */
  function krxFor(c) {
    const rows = c && c.krx && DATA.kosis.sectors[c.krx];
    if (!rows || !rows.length) return null;
    const months = rows.map((r) => ({ month: r[0], per: r[1] > 0 ? r[1] : null, pbr: r[2], dy: r[3] }));
    const latest = months[months.length - 1];
    const last12 = months.slice(-12).map((m) => m.per).filter((v) => v !== null);
    const kospi = DATA.kosis.kospi.length ? DATA.kosis.kospi[DATA.kosis.kospi.length - 1] : null;
    return {
      sector: c.krx,
      market: c.market || '코스피',
      months,
      latest,
      range: last12.length > 1 ? [Math.min(...last12), Math.max(...last12)] : null,
      count: last12.length,
      kospi: kospi ? { month: kospi[0], per: kospi[1] } : null,
    };
  }
  const monthText = (m) => (m && m.length === 6 ? `${m.slice(0, 4)}년 ${Number(m.slice(4))}월` : m || '');
  const round2 = (x) => Math.round(x * 100) / 100;

  // ───────────────────────── 사업 나누기(실제 기업, 선택) ─────────────────────────

  const ID_RE = /^[A-Za-z0-9_-]{1,20}$/;
  function newSegmentId(list) {
    const used = new Set((list || []).map((s) => s.id));
    for (let i = 1; i <= 99; i += 1) if (!used.has('s' + i)) return 's' + i;
    return 's' + Date.now();
  }
  /** 입력 칸 글자 → 계산용 사업. 오류가 하나라도 있으면 사업별 계산을 쓰지 않는다(ok: false). */
  function buildSegments(c, raw) {
    const list = Array.isArray(raw) ? raw : [];
    const base = c.rows[c.rows.length - 1][1];
    const errors = {};
    const segs = list.map((s) => {
      const name = String(s.name || '').trim();
      const sales = parseNum(s.sales);
      if (!name) errors[`${s.id}.name`] = '사업 이름을 넣어 주세요';
      else if (name.length > 40) errors[`${s.id}.name`] = '사업 이름은 40자까지 넣어 주세요';
      if (sales === null) errors[`${s.id}.sales`] = '매출을 넣어 주세요';
      else if (Number.isNaN(sales)) errors[`${s.id}.sales`] = '매출을 숫자로 넣어 주세요';
      else if (!(sales > 0)) errors[`${s.id}.sales`] = '매출은 0보다 크게 넣어 주세요';
      return { id: s.id, name, sales };
    });
    const total = sum(segs.map((s) => (Number.isFinite(s.sales) && s.sales > 0 ? s.sales : 0)));
    if (!Object.keys(errors).length && total > base * (1 + 1e-9)) {
      errors.total = `사업 매출 합(${fmtEok(total)})이 회사 전체 매출(${fmtEok(base)})보다 커요. 내부거래가 빠진 연결 기준 금액인지 확인해 주세요`;
    }
    const ok = list.length > 0 && !Object.keys(errors).length;
    return {
      ok,
      used: ok ? segs.slice().sort((x, y) => y.sales - x.sales || list.indexOf(x) - list.indexOf(y)) : [],
      errors,
      total,
      remainder: ok ? Math.max(0, base - total) : base,
      count: list.length,
    };
  }

  // ───────────────────────── 항목과 기본 추세 ─────────────────────────

  /**
   * 기업과 상태에서 바꿀 수 있는 항목 목록을 만든다. 항목마다 기본 추세 값(앱 규칙), 과거 사례(고르기), 업종 참고를 담는다.
   */
  function context(state) {
    const id = state && COMPANY_IDS.includes(state.company) ? state.company : null;
    if (!id) return null;
    const bm = BM.COMPANY_BM[id];
    if (id === 'a') {
      const company = S.virtualCompany();
      const items = [];
      for (const seg of S.sortedSegments(company)) {
        for (const kind of ['price', 'volume']) {
          const all = seg.cases[kind];
          const win = all.slice(-WINDOW);
          const offset = AGO.length - all.length;
          items.push({
            key: `${seg.id}.${kind}`, kind, segId: seg.id,
            label: `${seg.name} ${kind === 'price' ? '판매가격' : '판매량'} 변화율`,
            short: `${seg.name} ${kind === 'price' ? '가격' : '판매량'}`,
            base: median(win),
            baseText: `최근 4번(${win.map((x) => fmtPct(x)).join(', ')})의 중간값`,
            cases: win.map((v, i) => ({ ref: AGO[offset + all.length - win.length + i], label: AGO[offset + all.length - win.length + i], value: v })),
            history: all.map((v, i) => ({ label: AGO[offset + i], value: v })),
            industry: null,
          });
        }
      }
      return { id, virtual: true, company, bm, items, segInfo: null, baseYear: null, nextYear: null, ecos: null, krx: null, character: null };
    }
    const c = realCompany(id);
    const rows = c.rows;
    const last = rows[rows.length - 1];
    const yoy = rows.slice(1).map((r, i) => ({ year: r[0], value: (r[1] / rows[i][1] - 1) * 100 }));
    const opm = rows.map((r) => ({ year: r[0], value: (r[2] / r[1]) * 100 }));
    const gWin = yoy.slice(-WINDOW);
    const mWin = opm.slice(-WINDOW);
    const gBase = median(gWin.map((x) => x.value));
    const mBase = median(mWin.map((x) => x.value));
    const yrs = `${gWin[0].year}~${gWin[gWin.length - 1].year}`;
    const ecos = ecosFor(c);
    const segInfo = buildSegments(c, state.segments);
    const items = [];
    for (const s of segInfo.used) {
      items.push({
        key: `seg:${s.id}`, kind: 'growth', segId: s.id,
        label: `${s.name} 매출 증가율`, short: `${s.name} 매출`,
        base: gBase, baseText: `회사 전체 최근 4년(${yrs}) 매출 증가율 중간값`,
        cases: [], history: [], industry: null,
      });
    }
    if (!segInfo.ok || segInfo.remainder > 0) {
      items.push({
        key: 'growth', kind: 'growth', segId: null,
        label: segInfo.ok ? '나머지 매출 증가율(넣은 사업 밖)' : '매출 증가율',
        short: segInfo.ok ? '나머지 매출' : '매출',
        base: gBase, baseText: `최근 4년(${yrs}) 매출 증가율 중간값`,
        cases: gWin.map((x) => ({ ref: String(x.year), label: `${x.year}년`, value: x.value })),
        history: yoy.map((x) => ({ label: `${x.year}년`, value: x.value })),
        industry: ecos && ecos.growthMedian !== null ? { value: ecos.growthMedian, text: `한국은행 ${ecos.name} 업종 ${ecos.years} 매출액증가율 중간값` } : null,
      });
    }
    items.push({
      key: 'margin', kind: 'margin', segId: null,
      label: '영업이익률', short: '영업이익률',
      base: mBase, baseText: `최근 4년(${mWin[0].year}~${mWin[mWin.length - 1].year}) 영업이익률 중간값`,
      cases: mWin.map((x) => ({ ref: String(x.year), label: `${x.year}년`, value: x.value })),
      history: opm.map((x) => ({ label: `${x.year}년`, value: x.value })),
      industry: ecos && ecos.opmMedian !== null ? { value: ecos.opmMedian, text: `한국은행 ${ecos.name} 업종 ${ecos.years} 매출액영업이익률 중간값` } : null,
    });
    return {
      id, virtual: false, company: c, bm, items, segInfo,
      baseYear: last[0], nextYear: last[0] + 1,
      base: { sales: last[1], op: last[2], ni: last[3], eps: c.eps },
      ecos, krx: krxFor(c), character: character(rows),
    };
  }

  function itemOf(ctx, key) {
    return ctx.items.find((it) => it.key === key) || null;
  }
  function validValue(kind, v) {
    const r = RANGE[kind];
    return Number.isFinite(v) && v >= r[0] && v <= r[1];
  }
  /** 계산에 쓰는 값: 바꾼 항목은 내 값, 나머지는 기본 추세. */
  function valuesOf(ctx, changes, resetKey) {
    const out = {};
    for (const it of ctx.items) {
      const ch = changes && changes[it.key];
      out[it.key] = it.key !== resetKey && ch && Number.isFinite(ch.value) ? ch.value : it.base;
    }
    return out;
  }
  function baseValues(ctx) {
    return valuesOf(ctx, {});
  }

  /** 바꾼 항목의 근거. 과거 사례·업종 값을 고르면 그 사실이 근거, 직접 넣은 값은 이유 글이 있어야 근거가 있다. */
  function describe(ctx, it, ch) {
    const fmt = it.kind === 'margin' ? fmtRate : fmtPct;
    if (!ch) {
      return { changed: false, applied: it.base, appliedText: fmt(it.base), basis: it.baseText, tag: 'rule', hasBasis: true, thought: '기본 추세 유지' };
    }
    let basis = '';
    if (ch.src === 'case') {
      const cs = it.cases.find((x) => x.ref === ch.ref);
      basis = `${cs ? cs.label : ch.ref} 실제 값(${fmt(ch.value)})과 비슷하다고 봤어요`;
    } else if (ch.src === 'industry' && it.industry) {
      basis = `${it.industry.text}(${fmt(it.industry.value)})을 골랐어요`;
    }
    const reason = (ch.reason || '').trim();
    if (reason) basis = basis ? `${basis} · ${reason}` : reason;
    const diff = it.kind === 'margin' ? fmtPp(ch.value - it.base) : fmtPp(ch.value - it.base);
    return {
      changed: true,
      applied: ch.value,
      appliedText: fmt(ch.value),
      basis: basis || '이유를 적어 주세요',
      tag: 'mine',
      hasBasis: !!basis,
      thought: `기본 추세(${fmt(it.base)})에서 ${diff} 벗어남`,
    };
  }

  // ───────────────────────── 계산 ─────────────────────────

  /** 실제 기업: 매출′ = Σ 사업 매출 × (1 + 증가율), 영업이익′ = 매출′ × 영업이익률, EPS′ = EPS × 영업이익′ ÷ 영업이익. */
  function computeReal(ctx, values, mult) {
    const b = ctx.base;
    const parts = [];
    for (const s of ctx.segInfo.used) {
      const g = values[`seg:${s.id}`];
      parts.push({ key: `seg:${s.id}`, name: s.name, base: s.sales, g, sales: s.sales * (1 + g / 100) });
    }
    const rest = ctx.segInfo.ok ? ctx.segInfo.remainder : b.sales;
    if (rest > 0) parts.push({ key: 'growth', name: ctx.segInfo.ok ? '나머지' : '회사 전체', base: rest, g: values.growth, sales: rest * (1 + values.growth / 100) });
    const r = {
      parts,
      sales: sum(parts.map((p) => p.sales)),
      growth: null, margin: values.margin, op: null, niRatio: null, ni: null, eps: null,
      perValue: null, perWon: null, evValue: null, evWon: null, ebitda: null, equity: null,
      held: { all: null, ni: null, per: null, ev: '이 파일에는 감가상각비·순차입금·주식 수 자료가 없어 EV/EBITDA로 계산하지 않아요' },
      need: { per: null, ev: null },
    };
    r.growth = (r.sales / b.sales - 1) * 100;
    if (!(r.sales > 0)) {
      r.held.all = r.held.ni = r.held.per = '예상 매출이 0 이하라 계산을 보류해요';
      return r;
    }
    r.op = (r.sales * r.margin) / 100;
    if (!(b.op > 0 && b.ni > 0 && b.eps > 0)) {
      r.held.ni = r.held.per = `${ctx.baseYear}년 영업이익·순이익·EPS 중 0 이하가 있어 순이익 비율을 쓸 수 없어요`;
      return r;
    }
    r.niRatio = b.ni / b.op;
    r.ni = r.op * r.niRatio;
    r.eps = b.eps * (r.op / b.op);
    const per = mult && mult.per;
    if (!(r.eps > 0)) r.held.per = '이익이 0 이하라 PER로 계산하지 않아요';
    else if (!(per > 0)) r.need.per = '배수를 정해 주세요';
    else {
      r.perValue = r.eps * per;
      r.perWon = roundWon(r.perValue);
    }
    return r;
  }

  /** 가상 A사: 사업별 가격·판매량 → S1 계산(공헌이익·고정비·세율·주식 수)을 그대로 쓴다. */
  function computeVirtual(ctx, values, mult) {
    const answers = {};
    for (const it of ctx.items) {
      const v = values[it.key];
      answers[it.segId] = answers[it.segId] || {};
      answers[it.segId][it.kind] = { dir: v < 0 ? 'down' : 'up', pct: v, src: 'rule' };
    }
    const r = S.compute(ctx.company, answers, mult || {});
    const baseSales = sum(ctx.company.segments.map((s) => s.sales));
    r.answers = answers;
    r.growth = (r.sales / baseSales - 1) * 100;
    r.margin = r.op === null ? null : (r.op / r.sales) * 100;
    r.parts = r.segs.map((s) => ({ key: s.id, name: s.name, base: s.baseSales, g: (s.sales / s.baseSales - 1) * 100, sales: s.sales, p: s.p * 100, q: s.q * 100, contrib: s.contrib, baseContrib: s.baseContrib }));
    return r;
  }

  function compute(ctx, values, mult) {
    return ctx.virtual ? computeVirtual(ctx, values, mult) : computeReal(ctx, values, mult);
  }

  /** 바꾼 항목마다 그 항목만 기본 추세로 되돌렸을 때와의 차이. PER 주당가치 → EPS → 영업이익 순으로 비교 기준을 고른다. */
  function effects(ctx, changes, mult) {
    const cur = compute(ctx, valuesOf(ctx, changes), mult);
    const base = compute(ctx, baseValues(ctx), mult);
    const metric = cur.perWon !== null && base.perWon !== null ? 'per' : cur.eps !== null && base.eps !== null ? 'eps' : 'op';
    // 주당가치는 화면에 보이는 반올림 값끼리 뺀다(결과 카드의 차이와 같게).
    const pick = (r) => (metric === 'per' ? r.perWon : metric === 'eps' ? r.eps : r.op);
    const rows = [];
    for (const it of ctx.items) {
      const ch = changes[it.key];
      if (!ch) continue;
      const without = compute(ctx, valuesOf(ctx, changes, it.key), mult);
      const now = pick(cur);
      const w = pick(without);
      rows.push({ key: it.key, label: it.short, kind: it.kind, base: it.base, value: ch.value, effect: now !== null && w !== null ? now - w : null });
    }
    const total = pick(cur) !== null && pick(base) !== null ? pick(cur) - pick(base) : null;
    const known = rows.every((r) => r.effect !== null);
    const effectSum = known ? sum(rows.map((r) => r.effect)) : null;
    const mismatch = rows.length > 1 && known && total !== null && !near(effectSum, total);
    return { metric, rows, total, sum: effectSum, mismatch, message: mismatch ? '바꾼 항목끼리 서로 곱해져서 효과의 합이 전체 변화와 달라요' : '' };
  }

  // ───────────────────────── 상태·저장 ─────────────────────────

  function newState(companyId, today) {
    const virtual = companyId === 'a';
    return {
      format: FORMAT,
      version: FORMAT_VERSION,
      rules: RULES_VERSION,
      createdAt: today,
      updatedAt: today,
      company: companyId,
      changes: {},
      segments: [],
      multiples: virtual ? { per: 15, perSrc: 'example', ev: 8, evSrc: 'example' } : { per: null, perSrc: null, ev: null, evSrc: null },
      memo: '',
      memoSig: null,
      next: [null, null],
      ui: { screen: 'company' },
    };
  }

  /** 바꾼 값 하나를 만든다. 범위를 벗어나면 null. */
  function makeChange(ctx, key, src, value, ref, reason) {
    const it = itemOf(ctx, key);
    if (!it) return null;
    let v = value;
    if (src === 'case') {
      const cs = it.cases.find((x) => x.ref === ref);
      if (!cs) return null;
      v = cs.value;
    } else if (src === 'industry') {
      if (!it.industry) return null;
      v = it.industry.value;
      ref = null;
    } else {
      src = 'mine';
      ref = null;
    }
    if (!validValue(it.kind, v)) return null;
    return { value: v, src, ref: ref || null, reason: typeof reason === 'string' ? reason.slice(0, 300) : '' };
  }

  /** ±버튼. 입력값을 다루므로 소수 잡음만 정리한다. */
  function nudge(ctx, key, current, delta) {
    const it = itemOf(ctx, key);
    if (!it) return null;
    const r = RANGE[it.kind];
    const start = Number.isFinite(current) ? current : it.base;
    const next = Math.min(r[1], Math.max(r[0], Math.round((start + delta) * 1e6) / 1e6));
    return next;
  }

  function isObj(x) {
    return x !== null && typeof x === 'object' && !Array.isArray(x);
  }
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  function rawText(x, max) {
    if (x === null || x === undefined) return '';
    if (typeof x === 'number' && Number.isFinite(x)) return String(x);
    if (typeof x === 'string' && x.length <= max) return x;
    throw new Error('입력 칸 값의 형식이 맞지 않아요');
  }

  /** 불러온 객체를 검사해 알려진 칸만 골라 새 상태를 만든다. 고른 사례·업종 값은 파일 숫자 대신 내장 자료로 다시 정한다. */
  function validateState(obj) {
    try {
      if (!isObj(obj) || obj.format !== FORMAT) throw new Error('Finote 추세 모드 파일이 아니에요');
      if (obj.version !== FORMAT_VERSION) throw new Error('지원하지 않는 파일 버전이에요');
      if (!COMPANY_IDS.includes(obj.company)) throw new Error('알 수 없는 기업이에요');
      if (typeof obj.createdAt !== 'string' || !DATE_RE.test(obj.createdAt)) throw new Error('작성일 형식이 맞지 않아요');
      const state = newState(obj.company, obj.createdAt);
      state.updatedAt = typeof obj.updatedAt === 'string' && DATE_RE.test(obj.updatedAt) ? obj.updatedAt : obj.createdAt;
      state.rules = typeof obj.rules === 'string' && obj.rules.length <= 40 ? obj.rules : RULES_VERSION;

      if (obj.segments !== undefined) {
        if (!Array.isArray(obj.segments) || obj.segments.length > MAX_SEGMENTS) throw new Error('사업 나누기 형식이 맞지 않아요');
        if (obj.company === 'a' && obj.segments.length) throw new Error('가상 A사는 사업을 나눌 수 없어요');
        const seen = new Set();
        state.segments = obj.segments.map((s) => {
          if (!isObj(s) || typeof s.id !== 'string' || !ID_RE.test(s.id) || seen.has(s.id)) throw new Error('사업 정보가 맞지 않아요');
          seen.add(s.id);
          return { id: s.id, name: rawText(s.name, 40), sales: rawText(s.sales, 30) };
        });
      }
      const ctx = context(state);
      if (obj.changes !== undefined && !isObj(obj.changes)) throw new Error('바꾼 항목 형식이 맞지 않아요');
      for (const [key, ch] of Object.entries(obj.changes || {})) {
        if (!isObj(ch) || !SRCS.includes(ch.src)) throw new Error('바꾼 항목 형식이 맞지 않아요');
        if (ch.reason !== undefined && ch.reason !== null && (typeof ch.reason !== 'string' || ch.reason.length > 300)) throw new Error('이유 글 형식이 맞지 않아요');
        const it = itemOf(ctx, key);
        if (!it) {
          // 사업 나누기가 미완성이라 지금 없는 항목은 그대로 보관한다(사업을 고치면 다시 쓰임).
          if (/^seg:[A-Za-z0-9_-]{1,20}$/.test(key) && state.segments.some((s) => 'seg:' + s.id === key) && ch.src === 'mine' && Number.isFinite(ch.value) && validValue('growth', ch.value)) {
            state.changes[key] = { value: ch.value, src: 'mine', ref: null, reason: ch.reason || '' };
            continue;
          }
          throw new Error('이 기업에 없는 항목이 들어 있어요');
        }
        if (ch.src === 'mine' && !validValue(it.kind, ch.value)) throw new Error('바꾼 값이 허용 범위를 벗어나요');
        const made = makeChange(ctx, key, ch.src, ch.value, typeof ch.ref === 'string' ? ch.ref : null, ch.reason || '');
        if (!made) throw new Error('고른 사례를 찾을 수 없어요');
        state.changes[key] = made;
      }

      const mul = obj.multiples;
      if (mul !== undefined) {
        if (!isObj(mul)) throw new Error('배수 형식이 맞지 않아요');
        const krx = ctx.krx;
        for (const key of ['per', 'ev']) {
          const v = mul[key];
          if (v === null || v === undefined) {
            state.multiples[key] = null;
            state.multiples[key + 'Src'] = null;
            continue;
          }
          if (!(Number.isFinite(v) && v > 0 && v <= 1000)) throw new Error('배수는 0보다 크고 1,000 이하여야 해요');
          if (key === 'ev' && !ctx.virtual) throw new Error('실제 기업에는 EV/EBITDA 배수를 쓰지 않아요');
          const src = mul[key + 'Src'];
          let keep = 'mine';
          if (ctx.virtual && src === 'example' && v === S.virtualCompany().exampleMultiples[key]) keep = 'example';
          if (!ctx.virtual && key === 'per' && src === 'sector' && krx && krx.latest.per !== null && v === round2(krx.latest.per)) keep = 'sector';
          state.multiples[key] = v;
          state.multiples[key + 'Src'] = keep;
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
      if (isObj(obj.ui) && WORK.includes(obj.ui.screen)) state.ui.screen = obj.ui.screen;
      return { ok: true, state, error: null };
    } catch (err) {
      return { ok: false, state: null, error: err && err.message ? err.message : '파일을 읽을 수 없어요' };
    }
  }

  function serialize(state, today) {
    const ctx = context(state);
    const applied = {};
    if (ctx) {
      for (const it of ctx.items) {
        const d = describe(ctx, it, state.changes[it.key]);
        applied[it.key] = { label: it.label, base: it.base, applied: d.applied, tag: TAGS[d.tag], basis: d.basis };
      }
    }
    return JSON.stringify({
      format: FORMAT,
      version: FORMAT_VERSION,
      rules: state.rules || RULES_VERSION,
      createdAt: state.createdAt,
      updatedAt: today || state.updatedAt,
      company: state.company,
      changes: state.changes,
      segments: state.segments,
      applied,
      multiples: state.multiples,
      memo: state.memo,
      memoSig: state.memoSig,
      next: state.next,
      ui: state.ui,
    }, null, 2);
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
  function applyImport(current, text) {
    const parsed = parseState(text);
    return parsed.ok ? { ok: true, state: parsed.state, error: null } : { ok: false, state: current, error: parsed.error };
  }

  // ───────────────────────── 분석·리포트 ─────────────────────────

  function assumptionSig(state, ctx) {
    ctx = ctx || context(state);
    if (!ctx) return 'no-company';
    const vals = valuesOf(ctx, state.changes);
    return JSON.stringify([state.company, ctx.items.map((it) => [it.key, vals[it.key]]), ctx.segInfo ? ctx.segInfo.used.map((s) => [s.id, s.sales]) : null, state.multiples.per, state.multiples.ev]);
  }

  const CELL_TITLES = ['한 줄 결론', '이 회사는 어떻게 돈을 버나', '내가 세운 가정', '계산 경로', '다른 방법으로 본 값', '내가 틀린다면', '다음에 확인할 숫자 2개'];
  const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥', '⑦'];

  function valueLine(label, won, held, need) {
    if (won !== null) return `${label} 기준 ${fmtNum(won)}원`;
    if (held) return `${label} 기준 보류(${held})`;
    return `${label} 기준 미정(${need || '배수를 정해 주세요'})`;
  }
  function vsBase(cur, base) {
    if (cur === null || base === null) return '';
    const d = cur - base;
    if (d === 0) return ' (기본 추세와 같아요)';
    return ` (기본 추세 ${fmtNum(base)}원 대비 ${d > 0 ? '+' : '−'}${fmtNum(Math.abs(d))}원, ${fmtPct((d / base) * 100)})`;
  }

  function analyze(state) {
    const ctx = context(state);
    if (!ctx) return { ok: false };
    const changes = state.changes || {};
    const mult = state.multiples || {};
    const curValues = valuesOf(ctx, changes);
    const cur = compute(ctx, curValues, mult);
    const base = compute(ctx, baseValues(ctx), mult);
    const eff = effects(ctx, changes, mult);
    const assumptions = ctx.items.map((it) => Object.assign({ key: it.key, label: it.label, kind: it.kind, base: it.base, baseText: it.baseText }, describe(ctx, it, changes[it.key])));
    const changedCount = assumptions.filter((x) => x.changed).length;
    const missingBasis = assumptions.filter((x) => !x.hasBasis);
    const multiplesSet = ctx.virtual ? mult.per > 0 && mult.ev > 0 : mult.per > 0;
    const sig = assumptionSig(state, ctx);
    const memoStale = !!(state.memo && state.memo.trim() && state.memoSig !== sig);
    const auto = ctx.bm.check;
    const next = [0, 1].map((i) => (typeof state.next[i] === 'string' ? state.next[i] : auto[i] || ''));
    const nextAuto = [0, 1].map((i) => typeof state.next[i] !== 'string');
    const name = ctx.virtual ? ctx.company.name : ctx.company.name;

    // ① 한 줄 결론
    const c1 = [];
    if (cur.held.all) c1.push(`계산 보류: ${cur.held.all}`);
    else if (ctx.virtual) {
      c1.push(`${valueLine('PER', cur.perWon, cur.held.per, cur.need.per)}${vsBase(cur.perWon, base.perWon)}, ${valueLine('EV/EBITDA', cur.evWon, cur.held.ev, cur.need.ev)}${vsBase(cur.evWon, base.evWon)}.`);
      c1.push('두 값을 평균하지 않아요.');
    } else {
      c1.push(`${ctx.nextYear}년 예상 ${valueLine('PER', cur.perWon, cur.held.per, cur.need.per)}${vsBase(cur.perWon, base.perWon)}.`);
    }
    c1.push(changedCount ? `기본 추세에서 ${changedCount}개 항목을 바꿨어요. 투자 권유가 아닙니다.` : '바꾼 항목 없이 기본 추세로만 계산했어요. 투자 권유가 아닙니다.');

    // ② 돈 버는 법
    const c2 = [ctx.bm.oneLine];
    for (const a of ctx.bm.archetypes) {
      const t = BM.ARCHETYPES[a.code];
      c2.push(`${a.part}: ${a.code} ${t.name} · 매출 = ${t.formula}`);
    }
    if (ctx.character) c2.push(`이익 성격: ${ctx.character.label} (${ctx.character.text})`);
    if (ctx.virtual) {
      const total = sum(ctx.company.segments.map((s) => s.sales));
      c2.push('사업 비중: ' + S.sortedSegments(ctx.company).map((s) => `${s.name} ${fmtNum((s.sales / total) * 100, 1)}%`).join(', '));
    } else if (ctx.segInfo.ok) {
      const parts = ctx.segInfo.used.map((s) => `${s.name} ${fmtNum((s.sales / ctx.base.sales) * 100, 1)}%`);
      if (ctx.segInfo.remainder > 0) parts.push(`나머지 ${fmtNum((ctx.segInfo.remainder / ctx.base.sales) * 100, 1)}%`);
      c2.push(`사업 비중(내가 넣은 ${ctx.baseYear}년 매출): ${parts.join(', ')}`);
    }

    // ③ 가정
    const c3 = assumptions.map((x) => `${x.label}: 기본 추세 ${x.kind === 'margin' ? fmtRate(x.base) : fmtPct(x.base)} [앱 규칙] → 적용 ${x.appliedText} [${TAGS[x.tag]}] / 근거 ${x.basis}`);

    // ④ 계산 경로
    const held = (x, f) => (x === null ? '보류' : f(x));
    let path;
    if (ctx.virtual) {
      path = [
        { label: '매출', base: fmtEok(base.sales), now: fmtEok(cur.sales) },
        { label: '공헌이익', base: fmtEok(base.contrib), now: fmtEok(cur.contrib) },
        { label: '영업이익', base: fmtEok(base.op), now: fmtEok(cur.op) },
        { label: '순이익', base: held(base.ni, fmtEok), now: held(cur.ni, fmtEok) },
        { label: 'EPS', base: held(base.eps, fmtEps), now: held(cur.eps, fmtEps) },
        { label: '× PER', base: fmtMult(mult.per), now: fmtMult(mult.per) },
        { label: '주당가치(PER)', base: base.perWon === null ? '보류·미정' : fmtNum(base.perWon) + '원', now: cur.perWon === null ? '보류·미정' : fmtNum(cur.perWon) + '원' },
      ];
    } else {
      const b0 = ctx.base;
      path = [
        { label: '매출', actual: fmtEok(b0.sales), base: fmtEok(base.sales), now: fmtEok(cur.sales) },
        { label: '매출 증가율', actual: '', base: fmtPct(base.growth), now: fmtPct(cur.growth) },
        { label: '영업이익률', actual: fmtRate((b0.op / b0.sales) * 100), base: fmtRate(base.margin), now: fmtRate(cur.margin) },
        { label: '영업이익', actual: fmtEok(b0.op), base: held(base.op, fmtEok), now: held(cur.op, fmtEok) },
        { label: '순이익', actual: fmtEok(b0.ni), base: held(base.ni, fmtEok), now: held(cur.ni, fmtEok) },
        { label: 'EPS', actual: fmtEps(b0.eps), base: held(base.eps, fmtEps), now: held(cur.eps, fmtEps) },
        { label: '× PER', actual: '', base: fmtMult(mult.per), now: fmtMult(mult.per) },
        { label: '주당가치(PER)', actual: '', base: base.perWon === null ? '보류·미정' : fmtNum(base.perWon) + '원', now: cur.perWon === null ? '보류·미정' : fmtNum(cur.perWon) + '원' },
      ];
    }
    const c4 = path.map((p) => `${p.label}: ${p.actual ? `${ctx.baseYear}년 ${p.actual} → ` : ''}기본 추세 ${p.base} → 내 시나리오 ${p.now}`);

    // ⑤ 다른 방법으로 본 값
    const c5 = [];
    const cross = { lo: null, hi: null, kospi: null };
    if (ctx.virtual) {
      if (cur.perWon !== null && cur.evWon !== null) {
        const diff = cur.evWon - cur.perWon;
        c5.push(`EV/EBITDA 기준 ${fmtNum(cur.evWon)}원은 PER 기준 ${fmtNum(cur.perWon)}원보다 ${fmtNum(Math.abs(diff))}원${diff === 0 ? ' 차이로 같아요' : diff > 0 ? '(' + fmtPct((diff / cur.perWon) * 100, false) + ') 높아요' : '(' + fmtPct((-diff / cur.perWon) * 100, false) + ') 낮아요'}.`);
        c5.push('두 값은 평균하지 않아요.');
      } else {
        c5.push(valueLine('EV/EBITDA', cur.evWon, cur.held.ev, cur.need.ev));
      }
    } else if (cur.eps === null || !(cur.eps > 0)) {
      c5.push(`업종 배수로 본 값: 보류(${cur.held.per || '이익이 0 이하'})`);
    } else if (ctx.krx && ctx.krx.range) {
      cross.lo = roundWon(cur.eps * ctx.krx.range[0]);
      cross.hi = roundWon(cur.eps * ctx.krx.range[1]);
      c5.push(`거래소 ${ctx.krx.market} ${ctx.krx.sector} 업종 PER 최근 ${ctx.krx.count}개월 범위 ${fmtMult(ctx.krx.range[0])}~${fmtMult(ctx.krx.range[1])}를 내 예상 EPS ${fmtEps(cur.eps)}에 곱하면 ${fmtNum(cross.lo)}~${fmtNum(cross.hi)}원이에요.`);
      if (ctx.krx.kospi) {
        cross.kospi = roundWon(cur.eps * ctx.krx.kospi.per);
        c5.push(`코스피 전체 PER ${fmtMult(ctx.krx.kospi.per)}(${monthText(ctx.krx.kospi.month)})를 곱하면 ${fmtNum(cross.kospi)}원이에요.`);
      }
      c5.push('시장 배수는 참고값이에요. 적용 PER과 평균하지 않아요. EV/EBITDA는 자료가 없어 계산하지 않아요.');
    } else {
      c5.push('이 기업에 대응하는 거래소 업종 배수가 없어요.');
    }

    // ⑥ 내가 틀린다면
    const c6 = [];
    if (ctx.virtual) {
      for (const b of S.breakEven(ctx.company, cur.answers)) c6.push(b.text);
      c6.push(`모든 항목이 기본 추세면: ${valueLine('PER', base.perWon, base.held.per, base.need.per)}, ${valueLine('EV/EBITDA', base.evWon, base.held.ev, base.need.ev)}.`);
    } else {
      c6.push(`모든 항목이 기본 추세면: ${valueLine('PER', base.perWon, base.held.per, base.need.per)}.`);
      if (cur.op !== null) {
        const lower = Object.assign({}, curValues, { margin: curValues.margin - 1 });
        const r = computeReal(ctx, lower, mult);
        if (r.perWon !== null && cur.perWon !== null) c6.push(`영업이익률이 ${fmtRate(curValues.margin - 1)}로 1%p 낮으면 PER 기준 ${fmtNum(r.perWon)}원(${r.perWon - cur.perWon < 0 ? '−' : '+'}${fmtNum(Math.abs(r.perWon - cur.perWon))}원)이에요.`);
        else if (r.eps !== null && cur.eps !== null) c6.push(`영업이익률이 ${fmtRate(curValues.margin - 1)}로 1%p 낮으면 예상 EPS는 ${fmtEps(r.eps)}이에요.`);
        if (cur.sales > 0) {
          const need = (ctx.base.op / cur.sales) * 100;
          c6.push(`${ctx.baseYear}년 영업이익 ${fmtEok(ctx.base.op)}을 지키려면 내 예상 매출 ${fmtEok(cur.sales)}에서 영업이익률이 ${fmtRate(need)} 이상이어야 해요(지금 적용 ${fmtRate(curValues.margin)}).`);
        }
      }
      if (ctx.character && ctx.character.kind === 'cyclical') c6.push('이익이 경기를 많이 타는 회사예요. 호황 이익에 높은 PER을 곱하지 않았는지 확인하세요(문서 06: 정상화 이익·PBR을 주로 권함).');
    }

    // ⑦ 다음 확인 숫자
    const c7 = next.map((t, i) => `${i + 1}. ${t || '(비어 있음)'}`);

    const filled = [
      !cur.held.all && multiplesSet,
      true,
      missingBasis.length === 0,
      !cur.held.all,
      !cur.held.all && multiplesSet,
      !cur.held.all && multiplesSet,
      !!(next[0] && next[0].trim() && next[1] && next[1].trim()),
    ];
    const cells = [c1, c2, c3, c4, c5, c6, c7].map((lines, i) => ({ no: i + 1, mark: CIRCLED[i], title: CELL_TITLES[i], lines, filled: filled[i] }));
    const empty = cells.filter((c) => !c.filled).map((c) => c.mark);
    const sources = ctx.virtual ? TAGS.virtual : `${name} 공시·IR 자료(기존 Finote 내장), ${DATA.ecos.name}, ${DATA.kosis.name}`;
    return {
      ok: true, ctx, cur, base, eff, assumptions, changedCount, missingBasis, multiplesSet, path, cross,
      next, nextAuto, sig, memoStale, cells, complete: empty.length === 0, empty,
      footer: {
        year: ctx.virtual ? '가상(연도 없음)' : `${ctx.baseYear}년 실적 → ${ctx.nextYear}년 예상`,
        source: sources,
        rules: state.rules || RULES_VERSION,
        date: state.updatedAt || state.createdAt,
        data: ctx.virtual ? '' : `업종 자료 추출 ${DATA.ecos.extracted}(한국은행) · ${DATA.kosis.extracted}(거래소)`,
      },
    };
  }

  function effectText(x, metric) {
    if (x === null || x === undefined) return '보류';
    if (metric === 'op') return (x > 0 ? '+' : '') + fmtEok(x);
    if (metric === 'eps') return (x > 0 ? '+' : '') + fmtEps(x);
    const won = roundWon(x);
    return (won > 0 ? '+' : '') + fmtNum(won) + '원';
  }

  function reportText(state) {
    const a = analyze(state);
    if (!a.ok) return '';
    const title = a.ctx.virtual ? a.ctx.company.name : `${a.ctx.company.name}(${a.ctx.company.code})`;
    const lines = [`Finote 추세 모드 리포트 — ${title}`, a.complete ? (a.changedCount ? '상태: 리포트 양식 완성' : '상태: 앱 기본 추세 · 바꾼 항목 없음') : `상태: 빈 칸 ${a.empty.join(' ')}`, ''];
    for (const cell of a.cells) {
      lines.push(`${cell.mark} ${cell.title}${cell.filled ? '' : ' (빈 칸)'}`);
      for (const line of cell.lines) lines.push('  ' + line);
      lines.push('');
    }
    if (a.eff.rows.length) {
      lines.push(`바꾼 항목별 효과(${a.eff.metric === 'per' ? 'PER 주당가치' : a.eff.metric === 'eps' ? 'EPS' : '영업이익'} 기준, 그 항목만 기본 추세로 되돌렸을 때와 비교)`);
      for (const r of a.eff.rows) lines.push(`  ${r.label} ${r.kind === 'margin' ? fmtRate(r.value) : fmtPct(r.value)}: ${effectText(r.effect, a.eff.metric)}`);
      lines.push(`  합 ${effectText(a.eff.sum, a.eff.metric)} / 전체 변화 ${effectText(a.eff.total, a.eff.metric)}`);
      if (a.eff.message) lines.push('  ' + a.eff.message);
      lines.push('');
    }
    lines.push('메모');
    lines.push(state.memo && state.memo.trim() ? state.memo.trim() : '(비어 있음)');
    if (a.memoStale) lines.push('※ 메모를 쓴 뒤 가정이 바뀌었어요. 메모를 다시 확인하세요.');
    lines.push('');
    lines.push(`기준: ${a.footer.year} · 자료 출처: ${a.footer.source}${a.footer.data ? ' · ' + a.footer.data : ''} · 규칙 버전: ${a.footer.rules} · 작성일: ${a.footer.date}`);
    return lines.join('\n');
  }

  return {
    RULES_VERSION, FORMAT, FORMAT_VERSION, STORAGE_KEY, WINDOW, MAX_SEGMENTS, SCREENS, WORK, RANGE, STEP, TAGS, DATA, BM,
    fmtEok, fmtPp, fmtRate, monthText, round2,
    companyList, realCompany, character, ecosFor, krxFor, buildSegments, newSegmentId,
    context, itemOf, validValue, valuesOf, baseValues, describe, compute, computeReal, computeVirtual, effects,
    newState, makeChange, nudge, validateState, serialize, parseState, applyImport, assumptionSig, analyze, reportText, effectText,
  };
});
