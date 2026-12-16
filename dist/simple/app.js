/* Finote S1 간단 모드 화면. 계산은 model.js(window.FinoteSimple)에만 있다. */
(function () {
  'use strict';
  // Only previous records and the import screen still use the old flow.
  if (!['#archive', '#report'].includes(location.hash) && /^https?:$/.test(location.protocol) && window.initialPart===undefined) {
    const company = ['#ss','#sk','#nv'].includes(location.hash) ? '/'+location.hash.slice(1) : '';
    location.replace('../#simple'+company);
    return;
  }
  const S = window.FinoteSimple;
  const KEY = S.STORAGE_KEY;
  const WORK = ['input', 'check', 'questions', 'multiples', 'results', 'report'];
  const main = document.getElementById('main');
  const live = document.getElementById('live');
  const liveWrap = document.getElementById('live-wrap');
  const stepsNav = document.getElementById('steps-nav');
  const topActions = document.getElementById('top-actions');

  let state = null;
  const view = {
    screen: 'start',
    back: 'start',
    msg: null,
    open: {},
    pctErr: {},
    multErr: {},
    showErrors: false,
    storage: 'unknown',
    storageNote: '',
    copyFallback: '',
  };

  // ───────── 도움 함수 ─────────
  const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tag = (key, text) => (key ? `<span class="tag tag-${key}">${esc(text || S.TAGS[key] || key)}</span>` : '');
  const dataTag = (c) => (c.kind === 'virtual' ? 'virtual' : 'input');
  function today() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  function signed(x, fmt) {
    if (x === null || x === undefined || !Number.isFinite(x)) return '–';
    const cls = x > 1e-12 ? 'pos' : x < -1e-12 ? 'neg' : 'zero';
    const text = fmt(x);
    return `<span class="${cls}">${x > 1e-12 ? '+' : ''}${text}</span>`;
  }
  const wonDelta = (x) => signed(x === null ? null : S.roundWon(x), (v) => S.fmtNum(v) + '원');
  const eokDelta = (x) => signed(x, S.fmtEok);

  // ───────── 저장 ─────────
  function persist() {
    if (!state) return;
    state.updatedAt = today();
    try {
      window.localStorage.setItem(KEY, S.serialize(state, state.updatedAt));
      view.storage = 'ok';
    } catch (err) {
      view.storage = 'fail';
    }
  }
  function loadSaved() {
    let raw = null;
    try {
      raw = window.localStorage.getItem(KEY);
    } catch (err) {
      view.storage = 'fail';
      return null;
    }
    if (!raw) return null;
    const res = S.parseState(raw);
    if (res.ok) {
      view.storage = 'ok';
      return res.state;
    }
    try {
      window.localStorage.setItem(KEY + '-broken', raw);
    } catch (err) { /* 보관 실패는 무시 */ }
    view.storageNote = `이 브라우저에 저장된 내용을 읽지 못했어요(${res.error}). 원본은 따로 보관했어요.`;
    return null;
  }
  function storageLine() {
    if (view.storage === 'fail') return '<p class="notice">이 브라우저에 저장하지 못하고 있어요(개인 정보 보호 모드 등). 떠나기 전에 꼭 JSON으로 내보내 두세요.</p>';
    return '';
  }

  // ───────── 이동 ─────────
  function go(screen, opts) {
    if (WORK.includes(screen) && !state) screen = 'start';
    view.screen = screen;
    if (state && WORK.includes(screen)) {
      state.ui.screen = screen;
      persist();
    }
    render(Object.assign({ focusTitle: true }, opts || {}));
  }
  function workScreen() {
    if (!state) return 'start';
    const a = S.analyze(state);
    if (!a.ok) return 'input';
    return WORK.includes(state.ui.screen) ? state.ui.screen : 'check';
  }
  function hasWork() {
    if (!state) return false;
    if (Object.keys(state.answers || {}).length || state.memo) return true;
    if (state.kind === 'direct') return !!(state.input && (state.input.name || state.input.segments.some((s) => s.sales)));
    return true;
  }

  // ───────── 머리·단계·실시간 값 ─────────
  function renderTop() {
    if (view.screen === 'expert') {
      topActions.innerHTML = '';
      return;
    }
    const parts = [];
    if (view.screen !== 'data') parts.push('<button class="btn" id="top-data" data-act="open-data">저장·불러오기</button>');
    if (view.screen !== 'start') parts.push('<button class="btn soft" id="top-home" data-act="home">처음 화면</button>');
    topActions.innerHTML = parts.join('');
  }
  function renderSteps(a) {
    if (!state || !WORK.includes(view.screen)) {
      stepsNav.innerHTML = '';
      return;
    }
    const valid = a && a.ok;
    const companyScreen = state.kind === 'direct' && (!valid || view.screen === 'input') ? 'input' : 'check';
    const steps = [['company', companyScreen, '기업'], ['questions', 'questions', '질문'], ['multiples', 'multiples', '배수'], ['results', 'results', '결과'], ['report', 'report', '리포트']];
    const current = view.screen === 'input' || view.screen === 'check' ? 'company' : view.screen;
    stepsNav.innerHTML = '<ol class="steps">' + steps.map(([key, screen, label], i) => {
      const cur = key === current ? ' aria-current="step"' : '';
      const dis = !valid && key !== 'company' ? ' disabled' : '';
      return `<li><button id="step-${key}" data-act="step" data-screen="${screen}"${cur}${dis}><span class="sr">${i + 1}단계 </span>${label}</button></li>`;
    }).join('') + '</ol>';
  }
  function liveValue(label, won, baseWon, held, need) {
    if (won !== null) return `<span class="lv"><span>${label} 기준</span> <b>${S.fmtNum(won)}원</b>${baseWon !== null ? ` <small>${wonDelta(won - baseWon)}</small>` : ''}</span>`;
    return `<span class="lv"><span>${label} 기준</span> <b>${held ? '보류' : '미정'}</b> <small>${esc(held || need)}</small></span>`;
  }
  function renderLive(a) {
    const show = a && a.ok && ['questions', 'multiples', 'results'].includes(view.screen);
    liveWrap.hidden = !show;
    if (!show) {
      live.innerHTML = '';
      return;
    }
    const c = a.cur;
    const b = a.base;
    if (c.held.all) {
      live.innerHTML = `<span class="lv"><b>계산 보류</b> <small>${esc(c.held.all)}</small></span>`;
      return;
    }
    if (!a.multiplesSet && (c.need.per || c.need.ev)) {
      live.innerHTML = `<span class="lv"><span>예상 EPS</span> <b>${c.eps === null ? '보류' : S.fmtEps(c.eps)}</b></span><span class="lv"><span>예상 EBITDA</span> <b>${S.fmtEok(c.ebitda)}</b></span><span class="need">배수를 정해 주세요</span>`;
      return;
    }
    live.innerHTML = liveValue('PER', c.perWon, b.perWon, c.held.per, c.need.per) + liveValue('EV/EBITDA', c.evWon, b.evWon, c.held.ev, c.need.ev) + '<span class="note">두 값은 평균하지 않아요 · 옆 숫자는 답이 없을 때 대비</span>';
  }

  // ───────── 그리기 ─────────
  function render(opts) {
    opts = opts || {};
    const active = document.activeElement;
    const activeId = active && active.id ? active.id : null;
    let sel = null;
    if (activeId && typeof active.selectionStart === 'number') {
      try {
        sel = [active.selectionStart, active.selectionEnd];
      } catch (err) { sel = null; }
    }
    const a = state ? S.analyze(state) : null;
    renderTop();
    renderSteps(a);
    renderLive(a);
    const msg = view.msg;
    view.msg = null;
    const flash = msg ? `<p class="notice ${msg.kind}" role="${msg.kind === 'bad' ? 'alert' : 'status'}">${esc(msg.text)}</p>` : '';
    main.innerHTML = flash + screenHtml(a);
    labelScrollers();
    if (opts.focus && document.getElementById(opts.focus)) {
      document.getElementById(opts.focus).focus();
    } else if (opts.focusTitle) {
      const h = main.querySelector('h1');
      if (h) h.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    } else if (activeId) {
      const el = document.getElementById(activeId);
      if (el && el !== document.activeElement) {
        el.focus({ preventScroll: true });
        if (sel && el.setSelectionRange) {
          try { el.setSelectionRange(sel[0], sel[1]); } catch (err) { /* 선택 복원 실패는 무시 */ }
        }
      }
    }
  }
  /** 좁은 화면에서 옆으로 넘치는 표는 키보드로도 밀 수 있게 이름 붙은 영역으로 만든다. */
  function labelScrollers() {
    for (const wrap of main.querySelectorAll('.table-wrap')) {
      const scrolls = wrap.scrollWidth > wrap.clientWidth + 1;
      if (scrolls) {
        let heading = wrap.previousElementSibling;
        while (heading && !/^H[23]$/.test(heading.tagName)) heading = heading.previousElementSibling;
        if (!heading) heading = wrap.closest('section') && wrap.closest('section').querySelector('h2');
        wrap.setAttribute('tabindex', '0');
        wrap.setAttribute('role', 'region');
        wrap.setAttribute('aria-label', `${heading ? heading.textContent.trim() : '표'} (옆으로 밀어 보기)`);
      } else {
        wrap.removeAttribute('tabindex');
        wrap.removeAttribute('role');
        wrap.removeAttribute('aria-label');
      }
    }
  }
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(labelScrollers, 150);
  });
  function screenHtml(a) {
    switch (view.screen) {
      case 'input': return screenInput();
      case 'check': return a && a.ok ? screenCheck(a) : screenInput();
      case 'questions': return a && a.ok ? screenQuestions(a) : screenInput();
      case 'multiples': return a && a.ok ? screenMultiples(a) : screenInput();
      case 'results': return a && a.ok ? screenResults(a) : screenInput();
      case 'report': return a && a.ok ? screenReport(a) : screenInput();
      case 'expert': return screenExpert();
      case 'data': return screenData();
      default: return screenStart();
    }
  }

  // ───────── 1. 시작 ─────────
  function screenStart() {
    let resume = '';
    if (state) {
      const a = S.analyze(state);
      const name = a.ok ? a.company.name : (state.input && state.input.name) || '직접 입력 중인 회사';
      resume = `<div class="card resume"><h2>이어서 하기</h2><p>${esc(name)} · 마지막 저장 ${esc(state.updatedAt)}</p><button class="btn primary" id="act-resume" data-act="resume">이어서 하기</button></div>`;
    }
    const note = view.storageNote ? `<p class="notice">${esc(view.storageNote)}</p>` : '';
    return `
      <h1 tabindex="-1">가격과 판매량, 두 질문으로 회사 가치를 계산해 봐요</h1>
      <p class="lede">사업마다 가격과 판매량이 어떻게 될지 답하면 예상 영업이익 → 순이익 → EPS → 주당가치를 계산하고 한 장 리포트로 정리해요. 모든 숫자에는 출처 꼬리표 ${tag('virtual')} ${tag('input')} ${tag('rule')} ${tag('mine')}가 붙어요.</p>
      ${note}${storageLine()}${resume}
      <div class="big-choices">
        <button class="choice main" id="act-virtual" data-act="start-virtual"><b>가상 A사로 해 보기</b><span>식품·음료 예시예요. 학습 카드의 A사와 실적이 달라요</span></button>
        <button class="choice" id="act-direct" data-act="start-direct"><b>내 회사 직접 입력</b><span>사업보고서 숫자를 넣어요. 앱이 검증하지 않아요</span></button>
        <button class="choice" id="act-load" data-act="open-data"><b>불러오기</b><span>내보낸 JSON 파일이나 글을 다시 불러와요</span></button>
        <button class="choice" id="act-expert" data-act="open-expert"><b>전문가 모드</b><span>EPS와 PER로 직접 계산</span></button>
      </div>
      <p class="small muted">투자 권유가 아닙니다. 내용은 이 브라우저에만 자동 저장돼요. iPad Safari는 저장 내용을 지울 수 있으니 ‘저장·불러오기’에서 JSON으로 내보내 두세요.</p>`;
  }

  // ───────── 2-1. 직접 입력 ─────────
  const PL_FIELDS = [
    { key: 'cogs', label: '매출원가 합계', unit: '억 원' },
    { key: 'sga', label: '판관비 합계', unit: '억 원', hint: '기본은 고정비예요. 사업별 변동비율을 바꾸면 고정비도 조정해요.' },
    { key: 'da', label: '감가상각비', unit: '억 원', hint: '유형·무형자산 상각비 합' },
    { key: 'pretax', label: '법인세비용차감전순이익', unit: '억 원', neg: true },
    { key: 'taxExpense', label: '법인세비용', unit: '억 원', neg: true },
    { key: 'taxRate', label: '세율 직접 입력', unit: '%', hint: '비우면 법인세 ÷ 세전이익으로 계산해요' },
    { key: 'controllingNI', label: '지배기업 소유주 순이익(선택)', unit: '억 원', neg: true, hint: '넣으면 귀속비율 = 지배 순이익 ÷ (세전이익 − 법인세)' },
  ];
  const SHARE_FIELDS = [
    { key: 'issued', label: '보통주 발행주식수', unit: '주', mode: 'numeric' },
    { key: 'treasury', label: '자기주식수', unit: '주', mode: 'numeric', hint: '없으면 비워 두세요(0)' },
    { key: 'netDebt', label: '순차입금', unit: '억 원', neg: true, hint: '차입금 − 현금성자산. 순현금이면 음수(± 버튼)' },
    { key: 'price', label: '현재 주가(선택)', unit: '원', mode: 'numeric' },
  ];
  const SEG_FIELDS = [
    { prop: 'name', label: '사업 이름', text: true },
    { prop: 'sales', label: '외부매출', unit: '억 원' },
    { prop: 'v', label: '변동비율(선택)', unit: '%', hint: '비우면 매출원가 ÷ 매출(모든 사업 공통, 단순화)' },
    { prop: 'casesPrice', label: '과거 가격 변화(선택)', unit: '%', text: true, hint: '전년 대비 %, 최대 5개, 쉼표로 구분. 예: 1.5, 4, -1' },
    { prop: 'casesVolume', label: '과거 판매량 변화(선택)', unit: '%', text: true, hint: '전년 대비 %, 최대 5개. 예: -5, 1, -2' },
  ];
  function errKeyFor(field) {
    if (!field.startsWith('seg:')) return field;
    const [, sid, prop] = field.split(':');
    const idx = state.input.segments.findIndex((s) => s.id === sid);
    return `seg${idx}.${prop}`;
  }
  function inputField(id, field, label, value, opts, err) {
    opts = opts || {};
    const describe = [opts.hint ? id + '-hint' : '', id + '-err'].filter(Boolean).join(' ');
    const mode = opts.text ? 'text' : opts.mode || 'decimal';
    return `<div class="field${opts.wide ? ' wide' : ''}">
      <label for="${id}">${esc(label)}</label>
      <div class="input-row">
        <input type="text" id="${id}" data-field="${esc(field)}" inputmode="${mode}" autocomplete="off" value="${esc(value)}"${err ? ' aria-invalid="true"' : ''} aria-describedby="${describe}">
        ${opts.unit ? `<span class="unit">${esc(opts.unit)}</span>` : ''}
        ${opts.neg ? `<button type="button" class="btn small" data-act="flip" data-target="${id}" aria-label="${esc(label)} 부호 바꾸기">±</button>` : ''}
      </div>
      ${opts.hint ? `<span class="hint" id="${id}-hint">${esc(opts.hint)}</span>` : ''}
      <span class="err" id="${id}-err">${err ? esc(err) : ''}</span>
    </div>`;
  }
  function screenInput() {
    if (!state || state.kind !== 'direct') return screenStart();
    const inp = state.input;
    const built = S.buildCompany(inp);
    const errs = view.showErrors ? built.errors : {};
    const segs = inp.segments.map((seg, i) => {
      const fields = SEG_FIELDS.map((f) => inputField(`f-seg-${seg.id}-${f.prop}`, `seg:${seg.id}:${f.prop}`, f.label, seg[f.prop], { unit: f.unit, hint: f.hint, text: f.text, wide: f.prop.startsWith('cases') }, errs[`seg${i}.${f.prop}`])).join('');
      const remove = inp.segments.length > 1 ? `<button type="button" class="btn small ghost danger" id="seg-remove-${seg.id}" data-act="seg-remove" data-seg="${seg.id}">이 사업 지우기</button>` : '';
      return `<div class="seg-box"><div class="row between"><h3>사업 ${i + 1}</h3>${remove}</div><div class="fields">${fields}</div></div>`;
    }).join('');
    const errCount = Object.keys(errs).length;
    return `
      <h1 tabindex="-1">내 회사 직접 입력</h1>
      <p class="lede">사업보고서의 연간 숫자를 억 원 단위로 넣어 주세요. 넣은 숫자는 앱이 검증하지 않아 ${tag('input')}로 표시돼요. 계산으로 정한 값은 ${tag('rule')}, 직접 정한 값은 ${tag('mine')}예요.</p>
      ${errCount ? `<p class="notice bad" role="alert">고칠 칸이 ${errCount}개 있어요. 빨간 안내를 확인해 주세요.${errs.segments ? ' ' + esc(errs.segments) : ''}</p>` : ''}
      <section class="card" aria-labelledby="h-co"><h2 id="h-co">회사</h2><div class="fields">
        ${inputField('f-name', 'name', '회사 이름', inp.name, { text: true }, errs.name)}
        ${inputField('f-year', 'year', '기준 연도', inp.year, { mode: 'numeric', unit: '년', hint: '예: 2025' }, errs.year)}
      </div></section>
      <section class="card" aria-labelledby="h-seg"><h2 id="h-seg">사업(1~${S.MAX_SEGMENTS}개)</h2>
        <p class="small muted">사업별 외부매출 합을 회사 매출로 봐요. 연결조정이 있으면 ‘기타’ 사업으로 넣어 주세요.</p>
        ${segs}
        ${inp.segments.length < S.MAX_SEGMENTS ? '<button type="button" class="btn" id="seg-add" data-act="seg-add">사업 추가</button>' : ''}
      </section>
      <section class="card" aria-labelledby="h-pl"><h2 id="h-pl">손익</h2><div class="fields">
        ${PL_FIELDS.map((f) => inputField('f-' + f.key, f.key, f.label + (f.key === 'taxRate' && built.derived.taxNeeded ? ' (필요)' : ''), inp[f.key], f, errs[f.key])).join('')}
      </div></section>
      <section class="card" aria-labelledby="h-sh"><h2 id="h-sh">주식·부채·주가</h2><div class="fields">
        ${SHARE_FIELDS.map((f) => inputField('f-' + f.key, f.key, f.label, inp[f.key], f, errs[f.key])).join('')}
      </div></section>
      <section class="card flat" aria-labelledby="h-dv"><h2 id="h-dv">앱이 계산한 값</h2><div id="derived">${derivedHtml(built)}</div></section>
      <div class="row end"><button class="btn primary" id="to-check" data-act="to-check">기업 확인으로</button></div>`;
  }
  function derivedHtml(built) {
    const d = built.derived || {};
    const rows = [];
    const add = (label, value, t) => rows.push(`<div><span>${esc(label)}</span><span class="num">${value} ${t || ''}</span></div>`);
    add('변동비율 기본값(매출원가 ÷ 매출, 단순화)', Number.isFinite(d.vDefault) ? S.fmtNum(d.vDefault * 100, 2) + '%' : '–', tag('rule'));
    add('영업이익(매출 − 매출원가 − 판관비)', Number.isFinite(d.opStatement) ? S.fmtEok(d.opStatement) : '–', tag('rule'));
    add('영업외손익(세전이익 − 영업이익)', Number.isFinite(d.nonOp) ? S.fmtEok(d.nonOp) : '–', tag('rule'));
    let tax = '–';
    if (built.company && built.company.tax !== null) tax = S.fmtNum(built.company.tax * 100, 2) + '% ' + tag(built.company.tags.tax);
    else if (d.taxNeeded) tax = '<b>세율 직접 입력 필요</b>';
    else if (Number.isFinite(d.taxAuto)) tax = S.fmtNum(d.taxAuto * 100, 2) + '% ' + tag('rule');
    add('법인세율', tax);
    add('귀속비율', Number.isFinite(d.attrib) ? S.fmtNum(d.attrib * 100, 2) + '%' : '–', tag('rule'));
    add('계산에 쓰는 주식 수(발행 − 자기주식)', Number.isFinite(d.shares) ? S.fmtShares(d.shares) : '–');
    const warns = (built.warnings || []).map((w) => `<p class="notice">${esc(w)}</p>`).join('');
    return `<div class="derived">${rows.join('')}</div>${warns}`;
  }
  function refreshInput() {
    const built = S.buildCompany(state.input);
    const box = document.getElementById('derived');
    if (box) box.innerHTML = derivedHtml(built);
    if (!view.showErrors) return;
    for (const el of main.querySelectorAll('input[data-field]')) {
      const err = built.errors[errKeyFor(el.dataset.field)];
      const errEl = document.getElementById(el.id + '-err');
      if (errEl) errEl.textContent = err || '';
      if (err) el.setAttribute('aria-invalid', 'true');
      else el.removeAttribute('aria-invalid');
    }
  }

  // ───────── 2-2. 기업 확인 ─────────
  function mixBar(a) {
    const parts = a.segs.map((s, i) => {
      const share = (s.sales / a.total) * 100;
      return { s, i, share };
    });
    const label = parts.map((p) => `${p.s.name} ${S.fmtNum(p.share, 1)}%`).join(', ');
    return `<div class="mix" role="img" aria-label="사업 비중: ${esc(label)}">${parts.map((p) => `<div class="c${p.i}" style="width:${p.share.toFixed(4)}%">${p.share >= 14 ? esc(p.s.name) : ''}</div>`).join('')}</div>
      <ul class="legend">${parts.map((p) => `<li class="c${p.i}"><i aria-hidden="true"></i>${esc(p.s.name)} ${S.fmtNum(p.share, 1)}% · ${S.fmtEok(p.s.sales)}</li>`).join('')}</ul>`;
  }
  function screenCheck(a) {
    const c = a.company;
    const b = a.base;
    const dt = tag(dataTag(c));
    const segRows = a.segs.map((s) => `<tr><td>${esc(s.name)}</td><td class="r">${S.fmtEok(s.sales)} ${dt}</td><td class="r">${S.fmtNum(s.v * 100, 2)}% ${tag(s.vTag)}</td><td class="r">${S.fmtEok(s.sales * (1 - s.v))}</td></tr>`).join('');
    const caseRows = a.segs.map((s) => `<tr><td>${esc(s.name)}</td><td>${s.cases.price.length ? s.cases.price.map((x) => S.fmtPct(x)).join(', ') : '없음'}</td><td>${s.cases.volume.length ? s.cases.volume.map((x) => S.fmtPct(x)).join(', ') : '없음'}</td></tr>`).join('');
    const taxText = c.tax === null ? '미정(직접 입력 필요)' : `${S.fmtNum(c.tax * 100, 2)}% ${tag(c.kind === 'virtual' ? 'virtual' : c.tags.tax)}`;
    const rows = [
      ['고정비(감가상각 포함)', `${S.fmtEok(c.fixed)} ${c.kind==='direct'?tag('rule'):dt}`],
      ['감가상각비', `${S.fmtEok(c.da)} ${dt}`],
      ['영업외손익', `${S.fmtEok(c.nonOp)} ${tag(c.kind === 'virtual' ? 'virtual' : 'rule')}`],
      ['법인세율', taxText],
      ['보통주 귀속비율', `${S.fmtNum(c.attrib * 100, 2)}% ${tag('rule')}`],
      ['주식 수', `${S.fmtShares(c.shares)} ${dt}`],
      ['순차입금', `${S.fmtEok(c.netDebt)} ${dt}`],
    ];
    if (c.kind === 'direct') rows.push(['현재 주가', c.price ? `${S.fmtNum(c.price)}원 ${dt}` : '넣지 않음']);
    let opCheck = '';
    if (c.kind === 'direct') {
      const v = state.input.opCheck;
      opCheck = `<section class="card" aria-labelledby="h-op"><h2 id="h-op">사업보고서의 영업이익과 같나요?</h2>
        <p>계산한 기준 영업이익은 <b>${S.fmtEok(b.op)}</b>이에요.</p>
        <div class="row" role="group" aria-labelledby="h-op">
          <button class="btn" id="op-yes" data-act="opcheck" data-value="yes" aria-pressed="${v === 'yes'}">네, 같아요</button>
          <button class="btn" id="op-no" data-act="opcheck" data-value="no" aria-pressed="${v === 'no'}">아니요, 달라요</button>
        </div>
        ${v === 'no' ? '<p class="notice">사업 매출 합과 매출원가·판관비 합계가 같은 기준(연결/별도, 같은 연도)인지, 연결조정을 ‘기타’ 사업으로 넣었는지 확인해 주세요. 총비용은 매출원가와 판관비의 합계예요.</p>' : ''}
        ${a.built.warnings.map((w) => `<p class="notice">${esc(w)}</p>`).join('')}
      </section>`;
    }
    return `
      <h1 tabindex="-1">기업 확인: ${esc(c.name)}</h1>
      <p class="lede">${c.kind === 'virtual' ? '연습용 가상 회사예요. 원형은 브랜드 소비재로 고정했어요.' : '넣은 숫자로 계산한 기준 실적이에요. 원형은 이번 버전에서 브랜드 소비재로 고정했어요.'} 아래 값이 질문에 답하기 전의 기준이에요.</p>
      <section class="card" aria-labelledby="h-mix"><h2 id="h-mix">사업 비중</h2>${mixBar(a)}
        <div class="kpis">
          <div class="kpi"><span>기준 영업이익</span><b>${S.fmtEok(b.op)}</b></div>
          <div class="kpi"><span>기준 순이익</span><b>${b.ni === null ? '보류' : S.fmtEok(b.ni)}</b></div>
          <div class="kpi"><span>기준 EPS</span><b>${b.eps === null ? '보류' : S.fmtEps(b.eps)}</b></div>
          <div class="kpi"><span>기준 EBITDA</span><b>${S.fmtEok(b.ebitda)}</b></div>
        </div>
        ${b.held.ni ? `<p class="notice">${esc(b.held.ni)}</p>` : ''}
      </section>
      ${opCheck}
      <section class="card" aria-labelledby="h-in"><h2 id="h-in">계산에 쓰는 숫자</h2>
        <div class="table-wrap"><table><thead><tr><th scope="col">사업</th><th scope="col" class="r">외부매출</th><th scope="col" class="r">변동비율</th><th scope="col" class="r">공헌이익</th></tr></thead><tbody>${segRows}</tbody></table></div>
        <div class="table-wrap" style="margin-top:12px"><table><tbody>${rows.map(([k, v]) => `<tr><th scope="row">${k}</th><td class="r">${v}</td></tr>`).join('')}</tbody></table></div>
        <h3 style="margin-top:14px">과거 전년 대비 변화 사례 ${tag(c.kind === 'virtual' ? 'virtual' : 'input')}</h3>
        <div class="table-wrap"><table><thead><tr><th scope="col">사업</th><th scope="col">가격</th><th scope="col">판매량</th></tr></thead><tbody>${caseRows}</tbody></table></div>
      </section>
      <div class="row end">
        ${c.kind === 'direct' ? '<button class="btn" id="edit-input" data-act="step" data-screen="input">입력 고치기</button>' : ''}
        <button class="btn primary" id="to-questions" data-act="step" data-screen="questions">질문 시작</button>
      </div>`;
  }

  // ───────── 3. 질문 ─────────
  function currentSegment(a) {
    return a.segs.find((s) => s.id === state.ui.segment) || a.segs[0];
  }
  function answered(seg) {
    return S.ITEMS.filter((item) => S.answerStatus(S.getAnswer(state.answers, seg.id, item)) !== 'none').length;
  }
  function screenQuestions(a) {
    const seg = currentSegment(a);
    const idx = a.segs.indexOf(seg);
    const tabs = a.segs.map((s) => `<li><button id="segtab-${s.id}" data-act="seg" data-seg="${s.id}" aria-current="${s.id === seg.id}">${esc(s.name)}<small>${answered(s)}/2</small></button></li>`).join('');
    const price = S.getAnswer(state.answers, seg.id, 'price');
    const q2 = price.dir === 'up' ? '가격이 올라도 지금만큼 팔릴까요?' : '판매량은 어떻게 될까요?';
    const prev = idx > 0 ? `<button class="btn" id="seg-prev" data-act="seg" data-seg="${a.segs[idx - 1].id}">← ${esc(a.segs[idx - 1].name)}</button>` : '';
    const next = idx < a.segs.length - 1
      ? `<button class="btn primary" id="seg-next" data-act="seg" data-seg="${a.segs[idx + 1].id}" data-focus="title">다음 사업: ${esc(a.segs[idx + 1].name)} →</button>`
      : '<button class="btn primary" id="to-multiples" data-act="step" data-screen="multiples">배수 정하기 →</button>';
    return `
      <h1 tabindex="-1">질문: 사업별 가격과 판매량</h1>
      <p class="lede">매출 = 가격 × 판매량. 매출이 큰 사업부터 물어요. 다른 사업으로 바로 건너뛰어도 돼요. 답하지 않은 질문은 기준 실적을 유지(0%)해요.</p>
      <nav aria-label="사업 고르기"><ul class="seg-tabs">${tabs}</ul></nav>
      <section class="card" aria-labelledby="h-seg-q">
        <h2 id="h-seg-q" tabindex="-1">${esc(seg.name)} <span class="muted small">매출 ${S.fmtEok(seg.sales)} · ${S.fmtNum((seg.sales / a.total) * 100, 1)}% · 변동비율 ${S.fmtNum(seg.v * 100, 2)}%</span></h2>
        ${question(seg, 'price', 'Q1', '같은 제품을 팔 때 회사가 실제로 받는 가격이 어떻게 될까요?')}
        ${question(seg, 'volume', 'Q2', q2)}
      </section>
      <div class="row between">${prev || '<span></span>'}${next}</div>`;
  }
  function question(seg, item, qn, text) {
    const answer = S.getAnswer(state.answers, seg.id, item);
    const name = `q-${seg.id}-${item}`;
    const opts = S.DIR_ORDER.map((dir) => {
      const id = `${name}-${dir}`;
      return `<label class="opt" for="${id}"><input type="radio" id="${id}" name="${name}" value="${dir}" data-seg="${seg.id}" data-item="${item}"${answer.dir === dir ? ' checked' : ''}>${esc(S.DIR_LABEL[item][dir])}</label>`;
    }).join('');
    return `<fieldset class="q"><legend><span class="qn">${qn}</span>${esc(text)}</legend><div class="opts">${opts}</div>${answerPanel(seg, item, answer)}</fieldset>`;
  }
  function stepperHtml(seg, item, answer) {
    const key = `${seg.id}-${item}`;
    const label = `${seg.name} ${S.ITEM_LABEL[item]} 변화율`;
    const err = view.pctErr[key];
    return `<div class="stepper">
        <button type="button" class="btn small" id="nudge-dn-${key}" data-act="nudge" data-seg="${seg.id}" data-item="${item}" data-delta="-0.5" aria-label="${esc(label)} 0.5%p 내리기">−0.5%p</button>
        <div class="input-row"><input type="text" id="pct-${key}" inputmode="decimal" autocomplete="off" value="${Number.isFinite(answer.pct) ? esc(String(answer.pct)) : ''}" data-pct="${key}" data-seg="${seg.id}" data-item="${item}" aria-label="${esc(label)} 직접 입력(%)"${err ? ` aria-invalid="true" aria-describedby="pct-err-${key}"` : ''}><span class="unit">%</span>
        <button type="button" class="btn small" data-act="flip" data-target="pct-${key}" aria-label="${esc(label)} 부호 바꾸기">±</button></div>
        <button type="button" class="btn small" id="nudge-up-${key}" data-act="nudge" data-seg="${seg.id}" data-item="${item}" data-delta="0.5" aria-label="${esc(label)} 0.5%p 올리기">+0.5%p</button>
        <button type="button" class="btn small primary" id="set-${key}" data-act="set-pct" data-seg="${seg.id}" data-item="${item}">적용</button>
      </div>
      ${err ? `<p class="err small" id="pct-err-${key}" role="alert">${esc(err)}</p>` : ''}
      <p class="small muted">허용 범위 −50% ~ +50%(임시). 직접 정한 값은 ${tag('mine')}예요.</p>`;
  }
  function casesList(cases, matched) {
    if (!cases.length) return '<p class="small muted">입력된 과거 사례가 없어요.</p>';
    const hit = new Set(matched);
    return `<ul class="case-list">${cases.map((x) => `<li class="${hit.has(x) ? 'hit' : ''}">${S.fmtPct(x)}${hit.has(x) ? '<span class="sr">(이번 방향에 해당)</span>' : ''}</li>`).join('')}</ul>`;
  }
  function answerPanel(seg, item, answer) {
    const status = S.answerStatus(answer);
    const key = `${seg.id}-${item}`;
    const cases = seg.cases[item];
    const clear = `<button type="button" class="btn small ghost" id="clear-${key}" data-act="clear" data-seg="${seg.id}" data-item="${item}">답 지우기</button>`;
    if (status === 'none') return '<p class="small muted" style="margin-top:10px">아직 답하지 않았어요. 이대로 두면 기준 실적을 유지(0%)하고 리포트에 ‘기준 실적 유지(미응답)’로 표시해요.</p>';
    if (status === 'same') return `<div class="applied" aria-live="polite"><div class="row between"><span class="value">0%</span>${tag('rule')}</div><p class="small">비슷함은 0%로 계산해요.</p>${clear}</div>`;
    if (status === 'unsure') return `<div class="applied" aria-live="polite"><p><b>판단 유보</b> ${tag('rule')}</p><p class="small">계산에는 0%로 두고, 리포트에 ‘판단 유보’로 따로 표시해요.</p>${clear}</div>`;
    const sug = S.suggest(cases, answer.dir, item);
    if (status === 'pending') {
      const picks = sug.status === 'pick'
        ? `<div class="row" style="margin-top:8px">${sug.matched.map((x, i) => `<button type="button" class="btn small" id="pick-${key}-${i}" data-act="pick" data-seg="${seg.id}" data-item="${item}" data-value="${x}">${S.fmtPct(x)} 고르기</button>`).join('')}</div>`
        : '';
      return `<div class="applied" aria-live="polite">
        <p><b>숫자를 정해 주세요.</b> 정하기 전에는 계산에 반영하지 않아요(0%).</p>
        <p class="small">${esc(sug.text)}</p>${picks}
        ${stepperHtml(seg, item, answer)}
        <div class="row">${sug.status === 'none' ? `<button type="button" class="btn small" id="unsure-${key}" data-act="unsure" data-seg="${seg.id}" data-item="${item}">판단 유보로 두기</button>` : ''}${clear}</div>
      </div>`;
    }
    const dirSign = answer.dir === 'up' ? 1 : -1;
    const wrongSign = answer.pct * dirSign < 0;
    let basis;
    if (answer.src === 'rule') basis = sug.text;
    else if (answer.src === 'case') basis = `과거 사례 ${S.fmtPct(answer.pct)}를 골랐어요.`;
    else basis = sug.status === 'auto' ? `직접 정한 값이에요. 앱 규칙 제안은 ${S.fmtPct(sug.value)}였어요.` : '직접 정한 값이에요.';
    const open = !!view.open[key];
    return `<div class="applied" aria-live="polite">
      <div class="row between"><span>계산에 적용 <span class="value ${answer.pct > 0 ? 'up' : answer.pct < 0 ? 'down' : ''}">${S.fmtPct(answer.pct)}</span></span>${tag(S.answerTag(answer))}</div>
      <p class="small">${esc(basis)}</p>
      ${wrongSign ? '<p class="notice">고른 방향과 부호가 반대예요. 의도한 값인지 확인해 주세요.</p>' : ''}
      <div class="row">
        <details class="why"><summary>근거 보기</summary>${casesList(cases, sug.matched)}<p class="small muted">${sug.status === 'auto' ? '같은 방향 사례 3건 이상 → 중앙값을 적용해요. 반대 방향 값은 쓰지 않아요.' : '같은 방향 사례가 3건 미만이면 자동으로 넣지 않아요.'}</p></details>
        <button type="button" class="btn small" id="change-${key}" data-act="toggle" data-key="${key}" aria-expanded="${open}">바꾸기</button>
        ${answer.src !== 'rule' && sug.status === 'auto' ? `<button type="button" class="btn small ghost" id="rule-${key}" data-act="rule" data-seg="${seg.id}" data-item="${item}">앱 규칙 값으로 되돌리기</button>` : ''}
        ${clear}
      </div>
      ${open ? stepperHtml(seg, item, answer) : ''}
    </div>`;
  }

  // ───────── 4. 배수 ─────────
  function screenMultiples(a) {
    const c = a.company;
    const m = state.multiples;
    const virtual = c.kind === 'virtual';
    const card = (key, title, formula, valueLine) => {
      const v = m[key];
      const src = m[key + 'Src'];
      const err = view.multErr[key];
      return `<section class="card" aria-labelledby="h-m-${key}">
        <h2 id="h-m-${key}">${title}</h2>
        <p class="small muted">${formula}</p>
        <div class="row between"><span class="value" style="font-size:1.75rem;font-weight:800">${v ? S.fmtMult(v) : '미정'}</span>${src === 'example' ? tag('example', '예시 · 가상') : src === 'mine' ? tag('mine') : ''}</div>
        <div class="stepper">
          <button type="button" class="btn small" id="mult-dn-${key}" data-act="mult-nudge" data-key="${key}" data-delta="-0.5" aria-label="${title} 0.5배 내리기">−0.5배</button>
          <div class="input-row"><input type="text" id="mult-${key}" inputmode="decimal" autocomplete="off" value="${v ? esc(String(v)) : ''}" data-mult="${key}" aria-label="${title} 배수 직접 입력"${err ? ` aria-invalid="true" aria-describedby="mult-err-${key}"` : ''}><span class="unit">배</span></div>
          <button type="button" class="btn small" id="mult-up-${key}" data-act="mult-nudge" data-key="${key}" data-delta="0.5" aria-label="${title} 0.5배 올리기">+0.5배</button>
          <button type="button" class="btn small primary" id="mult-set-${key}" data-act="mult-set" data-key="${key}">적용</button>
        </div>
        ${err ? `<p class="err small" id="mult-err-${key}" role="alert">${esc(err)}</p>` : ''}
        <p style="margin-top:10px">${valueLine}</p>
      </section>`;
    };
    const cur = a.cur;
    const perLine = cur.perWon !== null ? `예상 EPS ${S.fmtEps(cur.eps)} × ${S.fmtMult(m.per)} = <b>${S.fmtNum(cur.perWon)}원</b>` : esc(cur.held.per || cur.need.per || '');
    const evLine = cur.evWon !== null ? `(예상 EBITDA ${S.fmtEok(cur.ebitda)} × ${S.fmtMult(m.ev)} − 순차입금 ${S.fmtEok(c.netDebt)}) ÷ ${S.fmtShares(c.shares)} = <b>${S.fmtNum(cur.evWon)}원</b>` : esc(cur.held.ev || cur.need.ev || '');
    const changed = virtual && (m.per !== c.exampleMultiples.per || m.ev !== c.exampleMultiples.ev);
    return `
      <h1 tabindex="-1">배수 정하기</h1>
      <p class="lede">${virtual
        ? `PER 15배, EV/EBITDA 8배는 계산 연습용 ${tag('example', '예시 · 가상')}예요. ±0.5배 버튼이나 직접 입력으로 바꿀 수 있고, 바꾼 값은 ${tag('mine')}예요.`
        : `직접 입력한 회사에는 배수 기본값이 없어요. 업종 평균이라며 제시하는 숫자도 넣지 않았어요. 정한 배수는 ${tag('mine')}예요. 정하기 전에는 예상 EPS·EBITDA까지만 보여 줘요.`}</p>
      <div class="grid2">
        ${card('per', 'PER', 'PER 가치 = 예상 EPS × PER', perLine)}
        ${card('ev', 'EV/EBITDA', 'EV/EBITDA 가치 = (예상 EBITDA × 배수 − 순차입금) ÷ 주식 수', evLine)}
      </div>
      <div class="row between">
        ${changed ? '<button class="btn ghost" id="mult-reset" data-act="mult-reset">예시 배수로 되돌리기</button>' : '<span></span>'}
        <button class="btn primary" id="to-results" data-act="step" data-screen="results">결과 보기 →</button>
      </div>`;
  }

  // ───────── 5. 결과 ─────────
  function vcard(label, won, baseWon, held, need) {
    if (won === null) return `<div class="vcard held"><span>${label} 기준</span><b class="value">${held ? '보류' : '미정'}</b><span class="delta">${esc(held || need)}</span></div>`;
    let delta = '';
    if (baseWon !== null) {
      const d = won - baseWon;
      delta = `${wonDelta(d)} ${signed((d / baseWon) * 100, (v) => S.fmtNum(v, 1, 1) + '%')} <span class="cap">답이 없을 때 ${S.fmtNum(baseWon)}원 대비</span>`;
    }
    return `<div class="vcard"><span>${label} 기준 주당가치</span><b class="value">${S.fmtNum(won)}원</b><span class="delta">${delta}</span></div>`;
  }
  function screenResults(a) {
    const c = a.company;
    const cur = a.cur;
    const base = a.base;
    const m = state.multiples;
    const dt = tag(dataTag(c));
    const row = (label, b, n, d, t) => `<tr><th scope="row">${label} ${t || ''}</th><td class="r">${b}</td><td class="r">${n}</td><td class="r">${d || ''}</td></tr>`;
    const varCost = (r) => r.segs.reduce((s, x) => s + x.varCost, 0);
    const held = (x, f) => (x === null ? '보류' : f(x));
    const pathRows = [
      row('매출', S.fmtEok(base.sales), S.fmtEok(cur.sales), eokDelta(cur.sales - base.sales)),
      row('변동비', S.fmtEok(varCost(base)), S.fmtEok(varCost(cur)), eokDelta(varCost(cur) - varCost(base))),
      row('공헌이익', S.fmtEok(base.contrib), S.fmtEok(cur.contrib), eokDelta(cur.contrib - base.contrib)),
      row('고정비', S.fmtEok(c.fixed), S.fmtEok(c.fixed), '', c.kind==='direct'?tag('rule'):dt),
      row('<b>영업이익</b>', S.fmtEok(base.op), `<b>${S.fmtEok(cur.op)}</b>`, eokDelta(cur.op - base.op)),
      row('영업외손익', S.fmtEok(c.nonOp), S.fmtEok(c.nonOp), '', tag(c.kind === 'virtual' ? 'virtual' : 'rule')),
      row('법인세율', c.tax === null ? '미정' : S.fmtNum(c.tax * 100, 2) + '%', c.tax === null ? '미정' : S.fmtNum(c.tax * 100, 2) + '%', '', tag(c.kind === 'virtual' ? 'virtual' : c.tags.tax || 'rule')),
      row('귀속비율', S.fmtNum(c.attrib * 100, 2) + '%', S.fmtNum(c.attrib * 100, 2) + '%', '', tag('rule')),
      row('<b>순이익</b>', held(base.ni, S.fmtEok), `<b>${held(cur.ni, S.fmtEok)}</b>`, cur.ni !== null && base.ni !== null ? eokDelta(cur.ni - base.ni) : ''),
      row('주식 수', S.fmtShares(c.shares), S.fmtShares(c.shares), '', dt),
      row('<b>EPS</b>', held(base.eps, S.fmtEps), `<b>${held(cur.eps, S.fmtEps)}</b>`, cur.eps !== null && base.eps !== null ? signed(cur.eps - base.eps, S.fmtEps) : ''),
      row('× PER', S.fmtMult(m.per), S.fmtMult(m.per), '', m.per ? tag(m.perSrc === 'example' ? 'example' : 'mine', m.perSrc === 'example' ? '예시 · 가상' : '') : ''),
      row('<b>PER 주당가치</b>', base.perWon === null ? '–' : S.fmtNum(base.perWon) + '원', `<b>${cur.perWon === null ? esc(cur.held.per || cur.need.per) : S.fmtNum(cur.perWon) + '원'}</b>`, cur.perWon !== null && base.perWon !== null ? wonDelta(cur.perWon - base.perWon) : ''),
    ].join('');
    const evRows = [
      row('감가상각비', S.fmtEok(c.da), S.fmtEok(c.da), '', dt),
      row('<b>EBITDA</b>', S.fmtEok(base.ebitda), `<b>${S.fmtEok(cur.ebitda)}</b>`, eokDelta(cur.ebitda - base.ebitda)),
      row('× EV/EBITDA', S.fmtMult(m.ev), S.fmtMult(m.ev), '', m.ev ? tag(m.evSrc === 'example' ? 'example' : 'mine', m.evSrc === 'example' ? '예시 · 가상' : '') : ''),
      row('− 순차입금', S.fmtEok(c.netDebt), S.fmtEok(c.netDebt), '', dt),
      row('주주 몫', base.equity === null ? '–' : S.fmtEok(base.equity), cur.equity === null ? '–' : S.fmtEok(cur.equity), cur.equity !== null && base.equity !== null ? eokDelta(cur.equity - base.equity) : ''),
      row('<b>EV/EBITDA 주당가치</b>', base.evWon === null ? '–' : S.fmtNum(base.evWon) + '원', `<b>${cur.evWon === null ? esc(cur.held.ev || cur.need.ev) : S.fmtNum(cur.evWon) + '원'}</b>`, cur.evWon !== null && base.evWon !== null ? wonDelta(cur.evWon - base.evWon) : ''),
    ].join('');
    const segRows = cur.segs.map((s) => `<tr role="row"><th scope="row" role="rowheader">${esc(s.name)}</th><td role="cell" class="r" data-label="가격">${S.fmtPct(s.p * 100)}</td><td role="cell" class="r" data-label="판매량">${S.fmtPct(s.q * 100)}</td><td role="cell" class="r" data-label="매출">${S.fmtEok(s.baseSales)} → ${S.fmtEok(s.sales)}</td><td role="cell" class="r" data-label="공헌이익">${S.fmtEok(s.baseContrib)} → ${S.fmtEok(s.contrib)}</td></tr>`).join('');
    const eff = a.eff;
    const metricLabel = eff.metric === 'per' ? 'PER 주당가치' : eff.metric === 'eps' ? 'EPS' : '영업이익';
    const effRows = eff.rows.map((r) => `<tr><th scope="row">${esc(r.segName)} ${S.ITEM_LABEL[r.item]} ${S.fmtPct(r.pct)}</th><td class="r">${effHtml(r.effect, eff.metric)}</td></tr>`).join('');
    const effTable = eff.rows.length
      ? `<div class="table-wrap"><table><thead><tr><th scope="col">답(그 답만 0%로 되돌렸을 때와 비교)</th><th scope="col" class="r">효과(${metricLabel})</th></tr></thead><tbody>${effRows}
          <tr class="total"><th scope="row">효과의 합</th><td class="r">${effHtml(eff.sum, eff.metric)}</td></tr>
          <tr><th scope="row">전체 변화(답이 없을 때 대비)</th><td class="r">${effHtml(eff.total, eff.metric)}</td></tr></tbody></table></div>
          ${eff.message ? `<p class="notice info">${esc(eff.message)}</p>` : ''}`
      : '<p class="muted">0%가 아닌 숫자를 적용한 답이 아직 없어요.</p>';
    const be = a.be.length ? `<ul class="plain">${a.be.map((b) => `<li>${esc(b.text)}</li>`).join('')}</ul>` : '<p class="muted">가격 상승이나 판매량 감소로 답한 사업이 없어 손익분기 문장이 없어요.</p>';
    return `
      <h1 tabindex="-1">결과</h1>
      <div class="values">${vcard('PER', cur.perWon, base.perWon, cur.held.per, cur.need.per)}${vcard('EV/EBITDA', cur.evWon, base.evWon, cur.held.ev, cur.need.ev)}</div>
      <p class="small muted">두 방법의 값을 평균하지 않아요. 계산 중간값은 반올림하지 않고 마지막 주당가치만 원 단위로 반올림해요. 투자 권유가 아닙니다.</p>
      <section class="card" aria-labelledby="h-path"><h2 id="h-path">계산 경로</h2>
        <div class="table-wrap"><table><thead><tr><th scope="col">항목</th><th scope="col" class="r">기준</th><th scope="col" class="r">예상</th><th scope="col" class="r">변화</th></tr></thead><tbody>${pathRows}</tbody></table></div>
        <h3 style="margin-top:16px">EV/EBITDA 경로</h3>
        <div class="table-wrap"><table><thead><tr><th scope="col">항목</th><th scope="col" class="r">기준</th><th scope="col" class="r">예상</th><th scope="col" class="r">변화</th></tr></thead><tbody>${evRows}</tbody></table></div>
      </section>
      <section class="card" aria-labelledby="h-segs"><h2 id="h-segs">사업별 변화</h2>
        <div class="table-wrap"><table class="stack" role="table"><thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">사업</th><th scope="col" class="r" role="columnheader">가격</th><th scope="col" class="r" role="columnheader">판매량</th><th scope="col" class="r" role="columnheader">매출</th><th scope="col" class="r" role="columnheader">공헌이익</th></tr></thead><tbody role="rowgroup">${segRows}</tbody></table></div>
        <p class="small muted">매출′ = 매출 × (1 + 가격 변화) × (1 + 판매량 변화), 변동비′ = 매출 × 변동비율 × (1 + 판매량 변화). 고정비는 그대로 둬요.</p>
      </section>
      <div class="grid2">
        <section class="card" aria-labelledby="h-eff"><h2 id="h-eff">답별 효과</h2>${effTable}</section>
        <section class="card" aria-labelledby="h-be"><h2 id="h-be">손익분기 문장</h2>${be}</section>
      </div>
      <div class="row end"><button class="btn primary" id="to-report" data-act="step" data-screen="report">한 장 리포트 →</button></div>`;
  }
  function effHtml(x, metric) {
    if (x === null || x === undefined) return '보류';
    const text = S.effectText(x, metric);
    const cls = text.startsWith('+') ? 'pos' : text.startsWith('−') ? 'neg' : '';
    return `<span class="${cls}">${esc(text)}</span>`;
  }

  // ───────── 6. 리포트 ─────────
  const EMPTY_HINT = {
    1: '배수를 정하면 채워져요.',
    3: '질문에 답해 주세요. 방향만 고른 답은 숫자를 정해야 채워져요.',
    4: '계산을 보류해서 비어 있어요.',
    5: '두 배수를 모두 정하면 채워져요.',
    6: '두 배수를 모두 정하면 채워져요.',
    7: '두 칸을 모두 채워 주세요.',
  };
  function cellBody(a, cell) {
    if (cell.no === 2) return `${mixBar(a)}<p style="margin-top:8px">${esc(cell.lines[cell.lines.length - 2])}</p><p class="small muted">${esc(cell.lines[cell.lines.length - 1])}</p>`;
    if (cell.no === 3) {
      return `<div class="table-wrap"><table class="stack" role="table"><thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">답</th><th scope="col" role="columnheader">내 생각</th><th scope="col" class="r" role="columnheader">적용 숫자</th><th scope="col" role="columnheader">근거</th></tr></thead><tbody role="rowgroup">${a.assumptions.map((x) => `<tr role="row"><th scope="row" role="rowheader">${esc(x.segName)} ${x.itemLabel}</th><td role="cell" data-label="내 생각">${esc(x.thought)}</td><td role="cell" class="r" data-label="적용 숫자">${esc(x.applied)} ${tag(x.tag)}</td><td role="cell" class="small" data-label="근거">${esc(x.basis)}</td></tr>`).join('')}</tbody></table></div>`;
    }
    if (cell.no === 4) {
      return `<div class="table-wrap"><table><thead><tr><th scope="col">단계</th><th scope="col" class="r">기준</th><th scope="col" class="r">예상</th></tr></thead><tbody>${a.path.map((p) => `<tr><th scope="row">${esc(p.label)}</th><td class="r">${esc(p.base)}</td><td class="r">${esc(p.now)}</td></tr>`).join('')}</tbody></table></div>`;
    }
    if (cell.no === 6) return `<ul class="plain">${cell.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;
    if (cell.no === 7) {
      return [0, 1].map((i) => `<div class="field" style="margin-bottom:10px">
        <label for="next-${i}">${i + 1}번 숫자</label>
        <textarea id="next-${i}" class="short" rows="2" maxlength="200" data-next="${i}" aria-describedby="next-${i}-hint">${esc(a.next[i])}</textarea>
        <span class="hint" id="next-${i}-hint">${a.nextAuto[i] ? `${tag('auto', '자동 채움')} 답한 항목에서 가져왔어요. 고쳐 써도 돼요.` : `직접 고친 내용이에요. <button type="button" class="btn small ghost" id="next-auto-${i}" data-act="next-auto" data-i="${i}">자동으로 다시 채우기</button>`}</span>
      </div>`).join('');
    }
    return cell.lines.map((l) => `<p>${esc(l)}</p>`).join('');
  }
  function reportStatus(a) {
    return '<span class="status ' + (a.complete ? 'done' : 'todo') + '">' + esc(a.status) + '</span>';
  }
  function screenReport(a) {
    const cells = a.cells.map((cell) => `<section class="cell${cell.filled ? '' : ' empty'}${cell.no === 3 || cell.no === 4 ? ' span2' : ''}" id="cell-${cell.no}" aria-labelledby="h-cell-${cell.no}">
        <h2 id="h-cell-${cell.no}"><span class="mk" aria-hidden="true">${cell.mark}</span><span class="sr">${cell.no}번 칸</span>${esc(cell.title)}</h2>
        ${cell.filled ? '' : `<p class="empty-label" id="empty-${cell.no}">빈 칸 · ${esc(EMPTY_HINT[cell.no] || '')}</p>`}
        ${cellBody(a, cell)}
      </section>`).join('');
    const f = a.footer;
    return `
      <h1 tabindex="-1">한 장 리포트: ${esc(a.company.name)}</h1>
      <p id="report-status" role="status">${reportStatus(a)}</p>
      <div class="cells">${cells}</div>
      <section class="card" aria-labelledby="h-memo"><h2 id="h-memo">메모(판단 이유)</h2>
        <label class="sr" for="memo">메모</label>
        <textarea id="memo" placeholder="왜 이렇게 답했는지, 무엇이 틀릴 수 있는지 적어 두세요.">${esc(state.memo)}</textarea>
        <div id="memo-stale">${a.memoStale ? '<p class="notice" role="status">메모를 쓴 뒤 가정이 바뀌었어요. 메모를 다시 확인하세요. <button type="button" class="btn small" id="memo-ok" data-act="memo-ok">확인했어요</button></p>' : ''}</div>
      </section>
      <div class="row no-print">
        <button class="btn primary" id="copy-text" data-act="copy-text">텍스트로 복사</button>
        ${view.storage==='ok' && a.cur.eps>=0.01 && a.cur.eps<=1e9 && state.multiples.per>=0.01 && state.multiples.per<=500 ? '<a class="btn" href="../#from-simple">전문가 모드로 EPS·PER 가져가기</a>' : ''}
        <button class="btn" id="report-export"  data-act="open-data">JSON 내보내기</button>
      </div>
      ${view.copyFallback ? `<div class="field" style="margin-top:10px"><label for="copy-fallback">복사할 글</label><textarea id="copy-fallback" readonly>${esc(view.copyFallback)}</textarea></div>` : ''}
      <p class="foot">기준 연도: ${esc(f.year)} · 자료 출처: ${esc(f.source)} · 규칙 버전: ${esc(f.rules)} · 작성일: ${esc(f.date)} · 투자 권유가 아닙니다.</p>`;
  }
  function refreshReport() {
    const a = S.analyze(state);
    if (!a.ok) return;
    const st = document.getElementById('report-status');
    if (st) st.innerHTML = reportStatus(a);
    const cell = document.getElementById('cell-7');
    if (cell) {
      const filled = a.cells[6].filled;
      cell.classList.toggle('empty', !filled);
      const label = document.getElementById('empty-7');
      if (filled && label) label.remove();
      if (!filled && !label) cell.querySelector('h2').insertAdjacentHTML('afterend', `<p class="empty-label" id="empty-7">빈 칸 · ${EMPTY_HINT[7]}</p>`);
    }
    const stale = document.getElementById('memo-stale');
    if (stale && !a.memoStale) stale.innerHTML = '';
  }

  // ───────── 7. 전문가 모드 ─────────
  function screenExpert() {
    return `
      <h1 tabindex="-1">전문가 모드</h1>
      <div class="card"><p>등록 기업의 실적과 가정을 살펴보세요. 간단 모드의 예상 EPS와 PER은 리포트에서 가져갈 수 있어요.</p><a class="btn primary" href="../#valuation">전문가 모드 열기</a><p></p>
      <button class="btn primary" id="expert-back" data-act="expert-back">간단 모드로 돌아가기</button></div>`;
  }

  // ───────── 저장·불러오기 ─────────
  function screenData() {
    const text = state ? S.serialize(state, today()) : '';
    const status = view.storage === 'ok' ? '<p class="notice ok">이 브라우저에 자동 저장하고 있어요(이 화면 전용 저장 공간).</p>' : storageLine();
    return `
      <h1 tabindex="-1">저장·불러오기</h1>
      <p class="lede">iPad Safari는 브라우저 저장 내용을 지울 수 있어요. 중요한 내용은 JSON으로 내보내 ‘파일’ 앱 등에 보관하세요. 불러오면 형식을 확인한 뒤 지금 내용을 모두 바꿔요. 손상된 파일은 거부하고 지금 상태를 그대로 둬요.</p>
      ${status}
      <section class="card" aria-labelledby="h-ex"><h2 id="h-ex">내보내기</h2>
        ${state ? `<p class="small">기업 입력값, 답, 적용 숫자와 근거, 배수, 메모, 다음 확인 숫자, 규칙 버전, 작성일이 들어가요.</p>
        <div class="row"><button class="btn primary" id="download" data-act="download">JSON 파일로 저장</button><button class="btn" id="copy-json" data-act="copy-json">JSON 글 복사</button></div>
        <details class="why"><summary>내보낼 내용 보기</summary><label class="sr" for="export-text">내보낼 JSON</label><textarea id="export-text" readonly style="min-height:200px">${esc(text)}</textarea></details>` : '<p class="muted">아직 내보낼 내용이 없어요.</p>'}
      </section>
      <section class="card" aria-labelledby="h-im"><h2 id="h-im">불러오기</h2>
        <div class="field"><label for="import-file">JSON 파일 고르기</label><input type="file" id="import-file" accept=".json,application/json,text/plain"></div>
        <div class="field" style="margin-top:12px"><label for="import-text">또는 JSON 글 붙여 넣기</label><textarea id="import-text" placeholder='{"format":"finote-simple", …}'></textarea></div>
        <div class="row" style="margin-top:10px"><button class="btn" id="import-go" data-act="import-text">붙여 넣은 글 불러오기</button></div>
      </section>
      ${view.copyFallback ? `<div class="field"><label for="copy-fallback">복사할 글</label><textarea id="copy-fallback" readonly>${esc(view.copyFallback)}</textarea></div>` : ''}
      <div class="row"><button class="btn" id="data-back" data-act="data-back">돌아가기</button></div>`;
  }
  function doImport(text) {
    if (state && hasWork() && !window.confirm('불러오면 지금 내용이 모두 바뀌어요. 계속할까요?')) return;
    const res = S.applyImport(state, text);
    if (!res.ok) {
      view.msg = { kind: 'bad', text: `불러오지 못했어요: ${res.error}. 지금 상태는 그대로예요.` };
      render({ focus: 'import-go' });
      return;
    }
    state = res.state;
    view.open = {};
    view.pctErr = {};
    view.multErr = {};
    view.showErrors = false;
    view.copyFallback = '';
    persist();
    view.msg = { kind: 'ok', text: '불러왔어요. 저장된 화면에서 이어서 볼 수 있어요.' };
    go(workScreen());
  }
  function download() {
    const text = S.serialize(state, today());
    const name = `Finote-simple-${today()}.json`;
    try {
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      view.msg = { kind: 'ok', text: `${name} 파일을 저장했어요. iPad에서는 ‘파일’ 앱의 다운로드 폴더를 확인하세요. 저장이 안 되면 ‘JSON 글 복사’를 쓰세요.` };
    } catch (err) {
      view.msg = { kind: 'bad', text: '파일로 저장하지 못했어요. ‘JSON 글 복사’를 써 주세요.' };
    }
    render({ focus: 'download' });
  }
  function copyText(text, label, focusId) {
    const done = (ok) => {
      view.copyFallback = ok ? '' : text;
      view.msg = ok ? { kind: 'ok', text: `${label}을(를) 복사했어요.` } : { kind: 'bad', text: '자동으로 복사하지 못했어요. 아래 글을 길게 눌러 직접 복사해 주세요.' };
      render({ focus: ok ? focusId : 'copy-fallback' });
    };
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '0';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { ta.setSelectionRange(0, text.length); } catch (err) { /* 무시 */ }
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
      ta.remove();
      done(ok);
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(() => done(true), fallback);
    else fallback();
  }

  // ───────── 상태 바꾸기 ─────────
  function setAnswer(segId, item, answer) {
    state.answers[segId] = state.answers[segId] || {};
    state.answers[segId][item] = answer;
    delete view.pctErr[`${segId}-${item}`];
    persist();
  }
  function segById(segId) {
    const a = S.analyze(state);
    return a.ok ? a.company.segments.find((s) => s.id === segId) : null;
  }
  function confirmReplace() {
    return !state || !hasWork() || window.confirm('지금 내용 대신 새로 시작할까요? 내보내지 않은 지금 내용은 사라져요.');
  }
  function setMultiple(key, value) {
    if (!Number.isFinite(value) || value <= 0 || value > 1000) {
      view.multErr[key] = '배수는 0보다 크고 1,000 이하로 넣어 주세요.';
      return false;
    }
    delete view.multErr[key];
    const c = S.analyze(state).company;
    const example = c && c.exampleMultiples ? c.exampleMultiples[key] : null;
    state.multiples[key] = value;
    state.multiples[key + 'Src'] = example !== null && value === example ? 'example' : 'mine';
    persist();
    return true;
  }

  const actions = {
    'start-virtual'() {
      if (!confirmReplace()) return;
      state = S.newState('virtual', today());
      view.open = {};
      go('check');
    },
    'start-direct'() {
      if (!confirmReplace()) return;
      state = S.newState('direct', today());
      view.showErrors = false;
      go('input');
    },
    resume() { go(workScreen()); },
    home() { go('start'); },
    'open-data'() {
      if (view.screen !== 'data') view.back = view.screen;
      view.copyFallback = '';
      go('data');
    },
    'data-back'() { go(view.back && view.back !== 'data' ? view.back : state ? workScreen() : 'start'); },
    'open-expert'() {
      view.back = view.screen;
      go('expert');
    },
    'expert-back'() { go(view.back && view.back !== 'expert' ? view.back : state ? workScreen() : 'start'); },
    step(el) {
      const screen = el.dataset.screen;
      if (screen !== 'input' && state.kind === 'direct' && !S.analyze(state).ok) return actions['to-check']();
      if (screen === 'questions' && !state.ui.segment) state.ui.segment = S.analyze(state).segs[0].id;
      go(screen);
    },
    'to-check'() {
      const built = S.buildCompany(state.input);
      if (Object.keys(built.errors).length) {
        view.showErrors = true;
        view.screen = 'input';
        render();
        const first = main.querySelector('input[aria-invalid="true"]');
        if (first) first.focus();
        else main.querySelector('.notice.bad').scrollIntoView();
        return;
      }
      view.showErrors = false;
      go('check');
    },
    flip(el) {
      const input = document.getElementById(el.dataset.target);
      if (!input) return;
      const v = input.value.trim();
      input.value = /^[-−]/.test(v) ? v.replace(/^[-−]\s*/, '') : '-' + v;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
    },
    'seg-add'() {
      const seg = S.emptySegment(state.input.segments);
      state.input.segments.push(seg);
      persist();
      render({ focus: `f-seg-${seg.id}-name` });
    },
    'seg-remove'(el) {
      const id = el.dataset.seg;
      const seg = state.input.segments.find((s) => s.id === id);
      if (seg && (seg.name || seg.sales) && !window.confirm(`‘${seg.name || '이름 없는 사업'}’을(를) 지울까요? 이 사업의 답도 함께 지워져요.`)) return;
      state.input.segments = state.input.segments.filter((s) => s.id !== id);
      delete state.answers[id];
      if (state.ui.segment === id) state.ui.segment = null;
      persist();
      render({ focus: 'seg-add' });
    },
    opcheck(el) {
      state.input.opCheck = el.dataset.value;
      persist();
      render();
    },
    seg(el) {
      state.ui.segment = el.dataset.seg;
      persist();
      render({ focus: el.dataset.focus === 'title' ? 'h-seg-q' : `segtab-${el.dataset.seg}` });
      if (el.dataset.focus === 'title') window.scrollTo(0, 0);
    },
    nudge(el) {
      const { seg, item } = el.dataset;
      const key = `${seg}-${item}`;
      const input = document.getElementById(`pct-${key}`);
      let answer = S.getAnswer(state.answers, seg, item);
      const typed = input ? S.parseNum(input.value) : null;
      if (typed !== null && Number.isFinite(typed) && typed !== answer.pct && S.setMine(answer, typed)) answer = S.setMine(answer, typed);
      view.open[key] = true;
      setAnswer(seg, item, S.nudge(answer, Number(el.dataset.delta)));
      render();
    },
    'set-pct'(el) { applyPct(el.dataset.seg, el.dataset.item); },
    pick(el) {
      const { seg, item } = el.dataset;
      setAnswer(seg, item, S.pickCase(S.getAnswer(state.answers, seg, item), Number(el.dataset.value)));
      render({ focus: `change-${seg}-${item}` });
    },
    toggle(el) {
      view.open[el.dataset.key] = !view.open[el.dataset.key];
      render();
    },
    rule(el) {
      const { seg, item } = el.dataset;
      const s = segById(seg);
      const a = S.getAnswer(state.answers, seg, item);
      setAnswer(seg, item, S.chooseDirection(a.dir, s ? s.cases[item] : [], item));
      view.open[`${seg}-${item}`] = false;
      render({ focus: `change-${seg}-${item}` });
    },
    unsure(el) {
      const { seg, item } = el.dataset;
      setAnswer(seg, item, S.chooseDirection('unsure', [], item));
      render({ focus: `q-${seg}-${item}-unsure` });
    },
    clear(el) {
      const { seg, item } = el.dataset;
      setAnswer(seg, item, S.noAnswer());
      view.open[`${seg}-${item}`] = false;
      render({ focus: `q-${seg}-${item}-down` });
    },
    'mult-nudge'(el) {
      const key = el.dataset.key;
      const input = document.getElementById(`mult-${key}`);
      const typed = input ? S.parseNum(input.value) : null;
      const base = Number.isFinite(typed) && typed > 0 ? typed : state.multiples[key] || 0;
      const next = Math.max(0.5, Math.round((base + Number(el.dataset.delta)) * 1e6) / 1e6);
      setMultiple(key, next);
      render();
    },
    'mult-set'(el) { applyMultiple(el.dataset.key); },
    'mult-reset'() {
      const c = S.analyze(state).company;
      state.multiples = { per: c.exampleMultiples.per, ev: c.exampleMultiples.ev, perSrc: 'example', evSrc: 'example' };
      view.multErr = {};
      persist();
      render({ focus: 'to-results' });
    },
    'memo-ok'() {
      state.memoSig = S.assumptionSig(state);
      persist();
      render({ focus: 'memo' });
    },
    'next-auto'(el) {
      state.next[Number(el.dataset.i)] = null;
      persist();
      render({ focus: `next-${el.dataset.i}` });
    },
    'copy-text'() { copyText(S.reportText(state), '리포트 글', 'copy-text'); },
    'copy-json'() { copyText(S.serialize(state, today()), 'JSON 글', 'copy-json'); },
    download() { download(); },
    'import-text'() {
      const ta = document.getElementById('import-text');
      doImport(ta ? ta.value : '');
    },
  };

  function applyPct(seg, item) {
    const key = `${seg}-${item}`;
    const input = document.getElementById(`pct-${key}`);
    const value = input ? S.parseNum(input.value) : null;
    const next = Number.isFinite(value) ? S.setMine(S.getAnswer(state.answers, seg, item), value) : null;
    if (!next) {
      view.pctErr[key] = '−50 ~ 50 사이의 숫자로 넣어 주세요.';
      render({ focus: `pct-${key}` });
      return;
    }
    setAnswer(seg, item, next);
    view.open[key] = true;
    render({ focus: `set-${key}` });
  }
  function applyMultiple(key) {
    const input = document.getElementById(`mult-${key}`);
    const value = input ? S.parseNum(input.value) : null;
    setMultiple(key, value === null ? NaN : value);
    render({ focus: view.multErr[key] ? `mult-${key}` : `mult-set-${key}` });
  }

  // ───────── 이벤트 ─────────
  document.addEventListener('click', (event) => {
    const el = event.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const fn = actions[el.dataset.act];
    if (fn) {
      event.preventDefault();
      fn(el);
    }
  });
  main.addEventListener('change', (event) => {
    const el = event.target;
    if (el.type === 'radio' && el.name.startsWith('q-')) {
      const { seg, item } = el.dataset;
      const s = segById(seg);
      setAnswer(seg, item, S.chooseDirection(el.value, s ? s.cases[item] : [], item));
      view.open[`${seg}-${item}`] = false;
      render();
      return;
    }
    if (el.id === 'import-file' && el.files && el.files[0]) {
      const file = el.files[0];
      if (file.size > 1000000) {
        view.msg = { kind: 'bad', text: '불러오지 못했어요: 파일이 너무 커요. 지금 상태는 그대로예요.' };
        render({ focus: 'import-file' });
        return;
      }
      const reader = new FileReader();
      reader.onload = () => doImport(String(reader.result || ''));
      reader.onerror = () => {
        view.msg = { kind: 'bad', text: '파일을 읽지 못했어요. 지금 상태는 그대로예요.' };
        render({ focus: 'import-file' });
      };
      reader.readAsText(file);
    }
  });
  main.addEventListener('input', (event) => {
    const el = event.target;
    if (el.dataset.field && state && state.input) {
      const f = el.dataset.field;
      if (f.startsWith('seg:')) {
        const [, sid, prop] = f.split(':');
        const seg = state.input.segments.find((s) => s.id === sid);
        if (seg) seg[prop] = el.value;
      } else {
        state.input[f] = el.value;
      }
      persist();
      refreshInput();
      return;
    }
    if (el.dataset.next !== undefined && state) {
      state.next[Number(el.dataset.next)] = el.value;
      persist();
      refreshReport();
      return;
    }
    if (el.id === 'memo' && state) {
      state.memo = el.value;
      state.memoSig = S.assumptionSig(state);
      persist();
      refreshReport();
    }
  });
  main.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing) return;
    const el = event.target;
    if (el.dataset && el.dataset.pct) {
      event.preventDefault();
      applyPct(el.dataset.seg, el.dataset.item);
    } else if (el.dataset && el.dataset.mult) {
      event.preventDefault();
      applyMultiple(el.dataset.mult);
    } else if (el.dataset && el.dataset.field) {
      event.preventDefault();
      actions['to-check']();
    }
  });

  // ───────── 시작 ─────────
  state = loadSaved();
  view.screen = state ? workScreen() : 'start';
  if(location.hash==='#report' && state && S.analyze(state).ok) view.screen='report';
  if(location.hash==='#start') view.screen='start';
  if(location.hash==='#virtual' && !state && !view.storageNote) actions['start-virtual']();
  if(location.hash==='#company' && !view.storageNote){
    try{
      const seed=JSON.parse(sessionStorage.getItem('finote-03-input'));
      sessionStorage.removeItem('finote-03-input');
      if(seed && typeof seed.name==='string' && Number.isInteger(seed.year) && Number.isFinite(seed.sales) && confirmReplace()){
        state=S.newState('direct',today());
        Object.assign(state.input,{name:seed.name,year:String(seed.year)});
        Object.assign(state.input.segments[0],{name:'전체 사업',sales:String(seed.sales)});
        view.screen='input';
        view.msg={text:'기업명·기준 연도·매출을 가져왔어요. 사업을 나눌 때는 전체 매출과 중복되지 않게 입력하세요. 비용과 주식 수 등은 직접 확인해 주세요.'};
        persist();
      }
    }catch{view.msg={kind:'bad',text:'기업 정보를 불러오지 못했어요.'}}
  }
  if(location.hash)history.replaceState(null,'',location.pathname+'#archive');
  render();
})();
