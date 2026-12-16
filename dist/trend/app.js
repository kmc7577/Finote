/* Finote S2 추세 모드 화면. 계산은 model.js(window.FinoteTrend)에만 있다. */
(function () {
  'use strict';
  // Only previous records and the import screen still use the old flow.
  if (!['#archive', '#report'].includes(location.hash) && /^https?:$/.test(location.protocol) && window.initialPart===undefined) {
    const company = ['#ss','#sk','#nv'].includes(location.hash) ? '/'+location.hash.slice(1) : '';
    location.replace('../#simple'+company);
    return;
  }
  const T = window.FinoteTrend;
  const S = window.FinoteSimple;
  const KEY = T.STORAGE_KEY;
  const WORK = T.WORK;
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
    valErr: {},
    multErr: {},
    storage: 'unknown',
    storageNote: '',
    copyFallback: '',
    charts: {},
    segShow: false,
  };

  // ───────── 도움 함수 ─────────
  const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tag = (key, text) => (key ? `<span class="tag tag-${key}">${esc(text || T.TAGS[key] || key)}</span>` : '');
  const idOf = (key) => String(key).replace(/[^A-Za-z0-9_-]/g, '-');
  const fmtOf = (kind) => (kind === 'margin' ? T.fmtRate : S.fmtPct);
  function today() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  function signed(x, fmt) {
    if (x === null || x === undefined || !Number.isFinite(x)) return '–';
    const cls = x > 1e-12 ? 'pos' : x < -1e-12 ? 'neg' : 'zero';
    return `<span class="${cls}">${x > 1e-12 ? '+' : ''}${fmt(x)}</span>`;
  }
  const wonDelta = (x) => signed(x === null ? null : S.roundWon(x), (v) => S.fmtNum(v) + '원');
  const eokDelta = (x) => signed(x, T.fmtEok);
  const jo = (eok) => S.fmtNum(eok / 10000, 1) + '조';

  // ───────── 저장 ─────────
  function persist() {
    if (!state) return;
    state.updatedAt = today();
    try {
      window.localStorage.setItem(KEY, T.serialize(state, state.updatedAt));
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
    const res = T.parseState(raw);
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
    return view.storage === 'fail' ? '<p class="notice">이 브라우저에 저장하지 못하고 있어요(개인 정보 보호 모드 등). 떠나기 전에 꼭 JSON으로 내보내 두세요.</p>' : '';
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
    return WORK.includes(state.ui.screen) ? state.ui.screen : 'company';
  }
  function hasWork() {
    if (!state) return false;
    return !!(Object.keys(state.changes).length || state.segments.length || (state.memo && state.memo.trim()) || (state.company !== 'a' && state.multiples.per));
  }

  // ───────── 머리·단계·실시간 값 ─────────
  function renderTop() {
    const parts = [];
    if (view.screen !== 'data') parts.push('<button class="btn" id="top-data" data-act="open-data">저장·불러오기</button>');
    if (view.screen !== 'start') parts.push('<button class="btn soft" id="top-home" data-act="home">처음 화면</button>');
    topActions.innerHTML = parts.join('');
  }
  function renderSteps() {
    if (!state || !WORK.includes(view.screen)) {
      stepsNav.innerHTML = '';
      return;
    }
    const steps = [['company', '기업'], ['trend', '바꿀 곳'], ['multiples', '배수'], ['results', '결과'], ['report', '리포트']];
    stepsNav.innerHTML = '<ol class="steps">' + steps.map(([key, label], i) => {
      const cur = key === view.screen ? ' aria-current="step"' : '';
      return `<li><button id="step-${key}" data-act="step" data-screen="${key}"${cur}><span class="sr">${i + 1}단계 </span>${label}</button></li>`;
    }).join('') + '</ol>';
  }
  function liveValue(label, won, baseWon, held, need) {
    if (won !== null) return `<span class="lv"><span>${label}</span> <b>${S.fmtNum(won)}원</b>${baseWon !== null ? ` <small>${wonDelta(won - baseWon)}</small>` : ''}</span>`;
    return `<span class="lv"><span>${label}</span> <b>${held ? '보류' : '미정'}</b> <small>${esc(held || need)}</small></span>`;
  }
  function renderLive(a) {
    const show = a && a.ok && ['trend', 'multiples', 'results'].includes(view.screen);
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
    if (!a.multiplesSet) {
      live.innerHTML = `<span class="lv"><span>예상 EPS</span> <b>${c.eps === null ? '보류' : S.fmtEps(c.eps)}</b>${c.eps !== null && b.eps !== null ? ` <small>${signed(c.eps - b.eps, S.fmtEps)}</small>` : ''}</span><span class="need">배수를 정해 주세요</span>`;
      return;
    }
    if (a.ctx.virtual) {
      live.innerHTML = liveValue('PER 기준', c.perWon, b.perWon, c.held.per, c.need.per) + liveValue('EV/EBITDA 기준', c.evWon, b.evWon, c.held.ev, c.need.ev) + '<span class="note">두 값은 평균하지 않아요 · 옆 숫자는 기본 추세 대비</span>';
      return;
    }
    live.innerHTML = liveValue('내 시나리오(PER)', c.perWon, b.perWon, c.held.per, c.need.per) + `<span class="lv"><span>기본 추세</span> <b class="soft">${b.perWon === null ? '보류' : S.fmtNum(b.perWon) + '원'}</b></span><span class="note">옆 숫자는 기본 추세 대비</span>`;
  }

  // ───────── 그리기 ─────────
  function render(opts) {
    opts = opts || {};
    const active = document.activeElement;
    const activeId = active && active.id ? active.id : null;
    let sel = null;
    if (activeId && typeof active.selectionStart === 'number') {
      try { sel = [active.selectionStart, active.selectionEnd]; } catch (err) { sel = null; }
    }
    const a = state ? T.analyze(state) : null;
    view.charts = {};
    renderTop();
    renderSteps();
    renderLive(a);
    const msg = view.msg;
    view.msg = null;
    const flash = msg ? `<p class="notice ${msg.kind}" role="${msg.kind === 'bad' ? 'alert' : 'status'}">${esc(msg.text)}</p>` : '';
    main.innerHTML = flash + screenHtml(a);
    drawCharts();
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
  let lastWidth = window.innerWidth;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (window.innerWidth !== lastWidth) {
        lastWidth = window.innerWidth;
        drawCharts();
      }
      labelScrollers();
    }, 150);
  });
  function screenHtml(a) {
    if (WORK.includes(view.screen) && !(a && a.ok)) return screenStart();
    switch (view.screen) {
      case 'company': return screenCompany(a);
      case 'trend': return screenTrend(a);
      case 'multiples': return screenMultiples(a);
      case 'results': return screenResults(a);
      case 'report': return screenReport(a);
      case 'data': return screenData();
      default: return screenStart();
    }
  }

  // ───────── 차트(한 차트에 한 축. 실적 표가 표 보기 역할) ─────────
  function niceStep(span) {
    const raw = span / 4;
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    const n = raw / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
  }
  function axis(values, withZero) {
    let lo = Math.min(...values);
    let hi = Math.max(...values);
    if (withZero) {
      lo = Math.min(lo, 0);
      hi = Math.max(hi, 0);
    }
    if (hi === lo) hi = lo + 1;
    const step = niceStep(hi - lo);
    lo = Math.floor(lo / step) * step;
    hi = Math.ceil(hi / step) * step;
    if (hi === lo) hi = lo + step;
    const ticks = [];
    for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
    return { lo, hi, ticks };
  }
  /** 막대 끝만 둥글게(4px), 기준선 쪽은 각지게. */
  function barPath(x, w, y0, y1) {
    const h = Math.abs(y1 - y0);
    const r = Math.min(4, h / 2, w / 2);
    if (y1 <= y0) return `M${x},${y0}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 + r}V${y0}Z`;
    return `M${x},${y0}V${y1 - r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 - r}V${y0}Z`;
  }
  function chartBox(id, spec, caption) {
    view.charts[id] = spec;
    return `<figure class="chart-fig"><figcaption class="small muted">${caption}</figcaption><div class="chart" id="${id}" data-chart="${id}"></div></figure>`;
  }
  function drawCharts() {
    for (const el of main.querySelectorAll('[data-chart]')) {
      const spec = view.charts[el.dataset.chart];
      if (!spec || el.clientWidth < 60) continue;
      el.innerHTML = spec.type === 'bars' ? drawBars(el, spec) : drawLines(el, spec);
    }
  }
  const shortYear = (label, narrow) => (narrow && /^\d{4}$/.test(String(label)) ? `’${String(label).slice(2)}` : String(label));
  function drawBars(el, spec) {
    const w = el.clientWidth;
    const h = el.clientHeight || 220;
    const left = 46;
    const right = 10;
    const top = 22;
    const bottom = h - (spec.twoLine ? 40 : 28);
    const vals = spec.bars.map((b) => b.value / 10000);
    const ax = axis(vals, true);
    const y = (v) => bottom - ((v - ax.lo) / (ax.hi - ax.lo)) * (bottom - top);
    const col = (w - left - right) / spec.bars.length;
    const bw = Math.min(46, col * 0.56);
    // 좁은 화면(막대 칸 40px 미만): 연도는 ’21처럼 줄이고 막대 위 값은 정수로(정확한 값은 툴팁·표)
    const narrow = col < 40;
    const pid = `hatch-${el.id}`;
    let svg = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true" focusable="false"><defs><pattern id="${pid}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#e6eeff"/><rect width="2.4" height="6" fill="#306aff"/></pattern></defs>`;
    for (const t of ax.ticks) {
      const yy = y(t);
      svg += `<path d="M${left} ${yy}H${w - right}" stroke="${t === 0 ? '#c8d2e3' : '#e6ebf4'}"${t === 0 ? '' : ' stroke-dasharray="4 4"'}/><text x="${left - 8}" y="${yy + 4}" text-anchor="end">${S.fmtNum(t, 1)}</text>`;
    }
    const hits = [];
    spec.bars.forEach((b, i) => {
      const cx = left + (i + 0.5) * col;
      const x = cx - bw / 2;
      const v = b.value / 10000;
      const y0 = y(0);
      const y1 = y(v);
      const d = barPath(x + 1, bw - 2, y0, y1); // 막대 사이 2px 틈
      if (b.kind === 'actual') svg += `<path d="${d}" fill="#306aff"/>`;
      else if (b.kind === 'mine') svg += `<path d="${d}" fill="url(#${pid})" stroke="#306aff" stroke-width="1.5"/>`;
      else svg += `<path d="${d}" fill="#fff" stroke="#306aff" stroke-width="2" stroke-dasharray="5 3"/>`;
      const label = shortYear(b.label, narrow);
      if (b.label2) svg += `<text x="${cx}" y="${h - 22}" text-anchor="middle">${esc(label)}</text><text x="${cx}" y="${h - 6}" text-anchor="middle" class="sub">${esc(b.label2)}</text>`;
      else svg += `<text x="${cx}" y="${h - 8}" text-anchor="middle">${esc(label)}</text>`;
      if (b.direct) svg += `<text x="${cx}" y="${Math.min(y1, y0) - 6}" text-anchor="middle" class="val">${esc(S.fmtNum(v, narrow ? 0 : 1))}</text>`;
      hits.push(`<button type="button" class="hit" style="left:${(cx - col / 2).toFixed(1)}px;width:${col.toFixed(1)}px" data-tip="${esc(b.tip)}" aria-label="${esc(b.tip)}"></button>`);
    });
    svg += '</svg>';
    return svg + hits.join('') + '<div class="tooltip" hidden></div>';
  }
  function drawLines(el, spec) {
    const w = el.clientWidth;
    const h = el.clientHeight || 220;
    const left = 46;
    const right = 64; // 선 끝 이름표 자리
    const top = 16;
    const bottom = h - 28;
    const all = [];
    for (const s of spec.series) for (const v of s.values) if (Number.isFinite(v)) all.push(v);
    const ax = axis(all, all.some((v) => v < 0));
    const y = (v) => bottom - ((v - ax.lo) / (ax.hi - ax.lo)) * (bottom - top);
    const n = spec.labels.length;
    const col = (w - left - right) / n;
    const x = (i) => left + (i + 0.5) * col;
    let svg = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true" focusable="false">`;
    for (const t of ax.ticks) {
      const yy = y(t);
      svg += `<path d="M${left} ${yy}H${w - right + 6}" stroke="${t === 0 ? '#c8d2e3' : '#e6ebf4'}"${t === 0 ? '' : ' stroke-dasharray="4 4"'}/><text x="${left - 8}" y="${yy + 4}" text-anchor="end">${S.fmtNum(t, 1)}</text>`;
    }
    spec.labels.forEach((l, i) => { svg += `<text x="${x(i)}" y="${h - 8}" text-anchor="middle">${esc(shortYear(l, col < 40))}</text>`; });
    const ends = [];
    for (const s of spec.series) {
      const pts = s.values.map((v, i) => (Number.isFinite(v) ? [x(i), y(v)] : null)).filter(Boolean);
      if (!pts.length) continue;
      svg += `<polyline points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"${s.dash ? ` stroke-dasharray="${s.dash}"` : ''}/>`;
      svg += pts.map((p) => (s.square ? `<rect x="${p[0] - 4}" y="${p[1] - 4}" width="8" height="8" rx="1.5" fill="#fff" stroke="${s.color}" stroke-width="2"/>` : `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="#fff" stroke="${s.color}" stroke-width="2"/>`)).join('');
      ends.push({ name: s.short || s.name, x: pts[pts.length - 1][0], y: pts[pts.length - 1][1] });
    }
    ends.sort((p, q) => p.y - q.y);
    for (let i = 1; i < ends.length; i += 1) if (ends[i].y - ends[i - 1].y < 15) ends[i].y = ends[i - 1].y + 15;
    for (const e of ends) svg += `<text x="${e.x + 10}" y="${e.y + 4}" class="end">${esc(e.name)}</text>`;
    svg += '</svg>';
    const hits = spec.labels.map((l, i) => {
      const tip = `${l}: ` + spec.series.map((s) => `${s.name} ${Number.isFinite(s.values[i]) ? T.fmtRate(s.values[i]) : '자료 없음'}`).join(', ');
      return `<button type="button" class="hit" style="left:${(x(i) - col / 2).toFixed(1)}px;width:${col.toFixed(1)}px" data-tip="${esc(tip)}" aria-label="${esc(tip)}"></button>`;
    }).join('');
    return svg + hits + '<div class="tooltip" hidden></div>';
  }
  function showTip(btn) {
    const chart = btn.closest('.chart');
    const tip = chart && chart.querySelector('.tooltip');
    if (!tip) return;
    tip.textContent = btn.dataset.tip;
    tip.hidden = false;
    const w = chart.clientWidth;
    const center = btn.offsetLeft + btn.offsetWidth / 2;
    tip.style.left = Math.max(0, Math.min(w - tip.offsetWidth, center - tip.offsetWidth / 2)) + 'px';
  }
  function hideTip(btn) {
    const tip = btn.closest('.chart') && btn.closest('.chart').querySelector('.tooltip');
    if (tip) tip.hidden = true;
  }
  main.addEventListener('mouseover', (e) => { const b = e.target.closest('.hit'); if (b) showTip(b); });
  main.addEventListener('mouseout', (e) => { const b = e.target.closest('.hit'); if (b) hideTip(b); });
  main.addEventListener('focusin', (e) => { const b = e.target.closest('.hit'); if (b) showTip(b); });
  main.addEventListener('focusout', (e) => { const b = e.target.closest('.hit'); if (b) hideTip(b); });

  function revenueBars(ctx, extra) {
    const rows = ctx.company.rows;
    const bars = rows.map((r, i) => ({
      label: String(r[0]), value: r[1], kind: 'actual', direct: !extra && i === rows.length - 1,
      tip: `${r[0]}년 매출 ${T.fmtEok(r[1])} 원(${jo(r[1])} 원)${i ? `, 전년 대비 ${S.fmtPct((r[1] / rows[i - 1][1] - 1) * 100)}` : ''}`,
    }));
    if (extra) {
      bars[bars.length - 1].direct = true;
      bars.push({ label: String(ctx.nextYear), label2: '기본', value: extra.base, kind: 'base', direct: true, tip: `${ctx.nextYear}년 기본 추세 매출 ${T.fmtEok(extra.base)} 원(${jo(extra.base)} 원)` });
      bars.push({ label: String(ctx.nextYear), label2: '내 값', value: extra.mine, kind: 'mine', direct: true, tip: `${ctx.nextYear}년 내 시나리오 매출 ${T.fmtEok(extra.mine)} 원(${jo(extra.mine)} 원)` });
    }
    return { type: 'bars', bars, twoLine: !!extra };
  }

  // ───────── 1. 시작 ─────────
  function screenStart() {
    let resume = '';
    if (state) {
      const a = T.analyze(state);
      if (a.ok) resume = `<div class="card resume"><h2>이어서 하기</h2><p>${esc(a.ctx.company.name)} · 바꾼 항목 ${a.changedCount}개 · 마지막 저장 ${esc(state.updatedAt)}</p><button class="btn primary" id="act-resume" data-act="resume">이어서 하기</button></div>`;
    }
    const note = view.storageNote ? `<p class="notice">${esc(view.storageNote)}</p>` : '';
    const cards = T.companyList().map((c) => {
      const bm = T.BM.COMPANY_BM[c.id];
      const arch = bm.archetypes.map((x) => T.BM.ARCHETYPES[x.code].name).join(' + ');
      const real = T.realCompany(c.id);
      return `<button class="choice${c.virtual ? '' : ' main'}" id="pick-${c.id}" data-act="pick" data-id="${c.id}">
        <b>${esc(c.name)}</b>
        <span class="meta">${real ? `${esc(real.code)} · ${esc(real.market)} · ` : ''}${esc(c.industry)} · ${esc(arch)}</span>
        <span>${esc(bm.oneLine)}</span>
      </button>`;
    }).join('');
    return `
      <h1 tabindex="-1">흐름은 앱이 이어 가고, 달라질 곳만 내가 정해요</h1>
      <p class="lede">기업을 고르면 먼저 어떻게 돈을 버는지 보여 줘요. 그다음 최근 4년 흐름(중간값)이 내년에도 이어진다고 보고 계산해요. 흐름에서 벗어날 것 같은 항목만 골라 바꾸면 주당가치와 한 장 리포트가 바뀌어요.</p>
      ${note}${storageLine()}${resume}
      <section aria-labelledby="h-pick"><h2 id="h-pick">기업 고르기</h2>
        <div class="big-choices">${cards}
          <button class="choice" id="act-load" data-act="open-data"><b>불러오기</b><span>내보낸 JSON 파일이나 글을 다시 불러와요</span></button>
        </div>
      </section>
      <p class="small muted">숫자 꼬리표: ${tag('filed')} 회사 실적 자료 ${tag('stats')} 한국은행·한국거래소 ${tag('rule')} 앱이 정한 기본값 ${tag('mine')} 내가 바꾼 값 ${tag('note')} 앱이 쓴 설명 ${tag('virtual')} 가상. 투자 권유가 아닙니다. 내용은 이 브라우저에만 자동 저장돼요. iPad Safari는 저장 내용을 지울 수 있으니 ‘저장·불러오기’에서 JSON으로 내보내 두세요.</p>`;
  }

  // ───────── 2. 기업 ─────────
  function archHtml(ctx) {
    return ctx.bm.archetypes.map((x) => {
      const t = T.BM.ARCHETYPES[x.code];
      return `<div class="arch">
        <div class="row"><span class="code">${x.code}</span><b>${esc(t.name)}</b><span class="muted small">${esc(t.group)} · ${esc(x.part)}</span></div>
        <dl class="defs">
          <div><dt>매출</dt><dd>${esc(t.formula)}</dd></div>
          <div><dt>핵심 질문</dt><dd>${esc(t.question)}</dd></div>
          <div><dt>주 평가법</dt><dd>${esc(t.main)} · 교차 확인 ${esc(t.cross)}</dd></div>
          <div><dt>조심할 점</dt><dd>${esc(t.watch)}</dd></div>
        </dl>
      </div>`;
    }).join('');
  }
  function mixBar(parts) {
    const total = parts.reduce((s, p) => s + p.sales, 0);
    const label = parts.map((p) => `${p.name} ${S.fmtNum((p.sales / total) * 100, 1)}%`).join(', ');
    return `<div class="mix" role="img" aria-label="사업 비중: ${esc(label)}">${parts.map((p, i) => `<div class="c${i % 3}" style="width:${((p.sales / total) * 100).toFixed(4)}%">${p.sales / total >= 0.14 ? esc(p.name) : ''}</div>`).join('')}</div>
      <ul class="legend">${parts.map((p, i) => `<li class="c${i % 3}"><i aria-hidden="true"></i>${esc(p.name)} ${S.fmtNum((p.sales / total) * 100, 1)}% · ${T.fmtEok(p.sales)}</li>`).join('')}</ul>`;
  }
  function characterCard(ctx) {
    const ch = ctx.character;
    if (!ch) return '';
    return `<section class="card" aria-labelledby="h-char"><h2 id="h-char">이익 성격 <span class="status ${ch.kind === 'stable' ? 'done' : 'todo'}">${esc(ch.label)}</span> ${tag('rule')}</h2>
      <p>${esc(ch.text)}</p>
      <p class="small muted">${esc(ch.rule)}.</p>
    </section>`;
  }
  function screenCompany(a) {
    const ctx = a.ctx;
    const bm = ctx.bm;
    const how = `<ul class="plain">${bm.how.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;
    if (ctx.virtual) {
      const c = ctx.company;
      const caseRows = ctx.items.map((it) => `<tr><th scope="row">${esc(it.short)}</th>${it.history.map((hh, i) => `<td class="r${i === 0 ? ' out' : ''}">${S.fmtPct(hh.value)}</td>`).join('')}<td class="r"><b>${S.fmtPct(it.base)}</b></td></tr>`).join('');
      return `
        <h1 tabindex="-1">${esc(c.name)}는 어떻게 돈을 버나</h1>
        <p class="lede">${esc(bm.oneLine)} 숫자는 모두 ${tag('virtual')}이에요.</p>
        <section class="card" aria-labelledby="h-bm"><h2 id="h-bm">사업 구조 ${tag('note')}</h2>
          ${mixBar(S.sortedSegments(c).map((s) => ({ name: s.name, sales: s.sales })))}
          ${how}${archHtml(ctx)}
        </section>
        <section class="card" aria-labelledby="h-cases"><h2 id="h-cases">과거 전년 대비 변화 ${tag('virtual')}</h2>
          <div class="table-wrap"><table><thead><tr><th scope="col">항목</th>${ctx.items[0].history.map((hh) => `<th scope="col" class="r">${esc(hh.label)}</th>`).join('')}<th scope="col" class="r">기본 추세</th></tr></thead><tbody>${caseRows}</tbody></table></div>
          <p class="small muted">기본 추세는 최근 4번(4년 전~작년)의 중간값이에요 ${tag('rule')}. 5년 전 값은 회색 칸(기울인 글씨)으로 표시했고 기본값 계산에는 쓰지 않아요.</p>
        </section>
        <div class="row end"><button class="btn primary" id="to-trend" data-act="step" data-screen="trend">기본 추세 보기 →</button></div>`;
    }
    const c = ctx.company;
    const rows = c.rows;
    const ecos = ctx.ecos;
    const tableRows = rows.map((r, i) => `<tr><th scope="row">${r[0]}</th><td class="r">${T.fmtEok(r[1])}</td><td class="r">${i ? S.fmtPct((r[1] / rows[i - 1][1] - 1) * 100) : '–'}</td><td class="r">${T.fmtEok(r[2])}</td><td class="r">${T.fmtRate((r[2] / r[1]) * 100)}</td><td class="r">${T.fmtEok(r[3])}</td></tr>`).join('');
    const marginSeries = [{ name: c.name, short: c.name.length > 5 ? '회사' : c.name, color: '#306aff', values: rows.map((r) => (r[2] / r[1]) * 100) }];
    if (ecos) marginSeries.push({ name: `업종(${ecos.name})`, short: '업종', color: '#e0661f', dash: '6 4', square: true, values: ecos.rows.map((r) => r.indOpm) });
    const legend = `<ul class="legend lines"><li><i class="ln" style="--c:#306aff" aria-hidden="true"></i>${esc(c.name)}</li>${ecos ? `<li><i class="ln dash" style="--c:#e0661f" aria-hidden="true"></i>업종(한국은행 ${esc(ecos.name)})</li>` : ''}</ul>`;
    const ecosRows = ecos ? ecos.rows.map((r) => `<tr><th scope="row">${r.year}</th><td class="r">${r.coGrowth === null ? '–' : S.fmtPct(r.coGrowth)}</td><td class="r">${r.indGrowth === null ? '–' : S.fmtPct(r.indGrowth)}</td><td class="r">${T.fmtRate(r.coOpm)}</td><td class="r">${r.indOpm === null ? '–' : T.fmtRate(r.indOpm)}</td></tr>`).join('') : '';
    const krx = ctx.krx;
    const sources = c.sources.map(([label, url]) => `<li><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a></li>`).join('');
    return `
      <h1 tabindex="-1">${esc(c.name)}는 어떻게 돈을 버나</h1>
      <p class="lede">${esc(bm.oneLine)} <span class="muted">${esc(c.code)} · ${esc(c.market)} · ${esc(c.industry)}</span></p>
      <section class="card" aria-labelledby="h-bm"><h2 id="h-bm">사업 구조 ${tag('note')}</h2>
        ${how}
        <h3 style="margin-top:14px">문서 06 원형</h3>
        ${archHtml(ctx)}
        ${bm.archetypes.length > 1 ? '<p class="small muted" style="margin-top:8px">사업마다 원형이 달라요. 한 사업이 매출의 절반을 넘지 않으면 사업별로 나눠 보는 것이 원칙이에요(문서 06 7장). ‘바꿀 곳’에서 사업별 매출을 넣을 수 있어요.</p>' : ''}
      </section>
      ${c.context ? `<section class="card flat" aria-labelledby="h-ctx"><h2 id="h-ctx">최근 회사 설명 ${tag('filed')}</h2><p>${esc(c.context)}</p>${c.question ? `<p><b>생각해 볼 질문</b> ${esc(c.question)}</p>` : ''}</section>` : ''}
      ${characterCard(ctx)}
      <section class="card" aria-labelledby="h-perf"><h2 id="h-perf">실적 추이 ${rows[0][0]}~${rows[rows.length - 1][0]} ${tag('filed')}</h2>
        <div class="grid2 charts">
          ${chartBox('chart-sales', revenueBars(ctx), '매출(조 원)')}
          <div>${legend}${chartBox('chart-opm', { type: 'lines', labels: rows.map((r) => String(r[0])), series: marginSeries }, '영업이익률(%)')}</div>
        </div>
        <h3 style="margin-top:16px">연간 실적(억 원)</h3>
        <div class="table-wrap"><table><thead><tr><th scope="col">연도</th><th scope="col" class="r">매출</th><th scope="col" class="r">증가율</th><th scope="col" class="r">영업이익</th><th scope="col" class="r">영업이익률</th><th scope="col" class="r">순이익</th></tr></thead><tbody>${tableRows}</tbody></table></div>
        <p class="small muted">EPS(${ctx.baseYear}년) ${S.fmtEps(c.eps)}. ${c.caveat ? esc(c.caveat) + ' ' : ''}기존 Finote 앱에 내장된 값이에요.</p>
        <details class="why"><summary>출처 보기</summary><ul class="plain small">${sources}</ul></details>
      </section>
      ${ecos ? `<section class="card" aria-labelledby="h-ind"><h2 id="h-ind">업종과 비교 ${tag('stats')}</h2>
        <p class="small">한국은행 기업경영분석 ${esc(ecos.label)} · ${esc(ecos.by)}</p>
        <div class="table-wrap"><table><thead><tr><th scope="col">연도</th><th scope="col" class="r">회사 매출 증가율</th><th scope="col" class="r">업종 매출 증가율</th><th scope="col" class="r">회사 영업이익률</th><th scope="col" class="r">업종 영업이익률</th></tr></thead><tbody>${ecosRows}</tbody></table></div>
        <p class="small muted">업종 최근 4년(${esc(ecos.years)}) 중간값: 매출 증가율 ${S.fmtPct(ecos.growthMedian)}, 영업이익률 ${T.fmtRate(ecos.opmMedian)}. ${esc(T.DATA.ecos.note)} 추출 ${esc(T.DATA.ecos.extracted)}.</p>
        ${krx ? `<p class="small" style="margin-top:10px">거래소 ${esc(krx.market)} ${esc(krx.sector)} 업종 ${esc(T.monthText(krx.latest.month))}: PER ${krx.latest.per === null ? '산출 안 됨' : S.fmtMult(krx.latest.per)} · PBR ${S.fmtMult(krx.latest.pbr)} · 배당수익률 ${S.fmtNum(krx.latest.dy, 2)}% ${tag('stats')}</p>` : ''}
      </section>` : ''}
      <div class="row end"><button class="btn primary" id="to-trend" data-act="step" data-screen="trend">기본 추세 보기 →</button></div>`;
  }

  // ───────── 3. 바꿀 곳 ─────────
  function kpi(label, baseText, nowText, changed) {
    return `<div class="kpi"><span>${label}</span><b>${nowText}</b><small class="${changed ? 'chg' : 'muted'}">${changed ? `기본 추세 ${baseText}` : '기본 추세 그대로'}</small></div>`;
  }
  function itemHtml(a, it) {
    const ctx = a.ctx;
    const ch = state.changes[it.key];
    const d = T.describe(ctx, it, ch);
    const k = idOf(it.key);
    const fmt = fmtOf(it.kind);
    const open = !!view.open[it.key];
    const step = T.STEP[it.kind];
    const range = T.RANGE[it.kind];
    const err = view.valErr[it.key];
    const cases = it.cases.length
      ? `<div class="chips" role="group" aria-label="${esc(it.label)} 과거 값 고르기">${it.cases.map((cs) => {
        const on = ch && ch.src === 'case' && ch.ref === cs.ref;
        return `<button type="button" class="chip" id="case-${k}-${idOf(cs.ref)}" data-act="choose-case" data-key="${esc(it.key)}" data-ref="${esc(cs.ref)}" aria-pressed="${on}">${esc(cs.label)} ${fmt(cs.value)}</button>`;
      }).join('')}</div>`
      : '<p class="small muted">이 항목은 과거 값이 없어요. 사업보고서의 부문 정보를 보고 직접 넣어 주세요.</p>';
    const ind = it.industry
      ? `<div class="row" style="margin-top:8px"><button type="button" class="chip" id="ind-${k}" data-act="choose-industry" data-key="${esc(it.key)}" aria-pressed="${!!(ch && ch.src === 'industry')}">업종 중간값 ${fmt(it.industry.value)}</button><span class="small muted">${esc(it.industry.text)} ${tag('stats')}</span></div>`
      : '';
    const panel = open ? `<div class="panel" id="panel-${k}">
        <p class="label">과거 값에서 고르기</p>${cases}${ind}
        <p class="label" style="margin-top:12px">직접 정하기</p>
        <div class="stepper">
          <button type="button" class="btn small" id="dn-${k}" data-act="nudge" data-key="${esc(it.key)}" data-delta="${-step}" aria-label="${esc(it.label)} ${step}%p 내리기">−${step}%p</button>
          <div class="input-row"><input type="text" id="val-${k}" inputmode="decimal" autocomplete="off" value="${ch ? esc(String(Math.round(ch.value * 1e4) / 1e4)) : ''}" placeholder="${esc(String(Math.round(it.base * 100) / 100))}" data-val="${esc(it.key)}" aria-label="${esc(it.label)} 직접 입력(%)"${err ? ` aria-invalid="true" aria-describedby="val-err-${k}"` : ''}><span class="unit">%</span>
          <button type="button" class="btn small" data-act="flip" data-target="val-${k}" aria-label="${esc(it.label)} 부호 바꾸기">±</button></div>
          <button type="button" class="btn small" id="up-${k}" data-act="nudge" data-key="${esc(it.key)}" data-delta="${step}" aria-label="${esc(it.label)} ${step}%p 올리기">+${step}%p</button>
          <button type="button" class="btn small primary" id="set-${k}" data-act="set-val" data-key="${esc(it.key)}">적용</button>
        </div>
        ${err ? `<p class="err small" id="val-err-${k}" role="alert">${esc(err)}</p>` : ''}
        <p class="small muted">허용 범위 ${S.fmtNum(range[0])}% ~ +${S.fmtNum(range[1])}%. 바꾼 값은 ${tag('mine')}예요.</p>
        ${ch ? `<div class="field" style="margin-top:10px"><label for="reason-${k}">이렇게 본 이유${ch.src === 'mine' ? ' (직접 넣은 값은 이유가 근거가 돼요)' : ' (선택)'}</label><textarea id="reason-${k}" class="short" rows="2" maxlength="300" data-reason="${esc(it.key)}">${esc(ch.reason || '')}</textarea></div>` : ''}
        ${ch ? `<div class="row" style="margin-top:8px"><button type="button" class="btn small ghost" id="reset-${k}" data-act="reset-item" data-key="${esc(it.key)}">기본 추세로 되돌리기</button></div>` : ''}
      </div>` : '';
    return `<div class="item${ch ? ' changed' : ''}" id="item-${k}">
      <div class="item-head">
        <div class="item-title"><h3>${esc(it.label)}</h3>
          <p class="item-val">${ch ? `<span class="now">${fmt(ch.value)}</span> ${tag('mine')} <span class="was">기본 ${fmt(it.base)}</span>` : `<span class="now">${fmt(it.base)}</span> ${tag('rule')} <span class="was">기본 추세 유지</span>`}</p>
        </div>
        <button type="button" class="btn small${ch ? '' : ' soft'}" id="toggle-${k}" data-act="toggle" data-key="${esc(it.key)}" aria-expanded="${open}" aria-controls="panel-${k}">${open ? '닫기' : ch ? '고치기' : '바꾸기'}</button>
      </div>
      <p class="small muted">${esc(it.baseText)}${it.cases.length ? `: ${it.cases.map((cs) => `${esc(cs.label)} ${fmt(cs.value)}`).join(', ')}` : ''}</p>
      <p class="notice small" id="basis-${k}"${ch && !d.hasBasis ? '' : ' hidden'}>이유를 적어 주세요. 근거가 없으면 리포트 ③칸이 빈 칸으로 남아요.</p>
      ${panel}
    </div>`;
  }
  function segmentsHtml(a) {
    const ctx = a.ctx;
    const info = ctx.segInfo;
    const show = view.segShow || state.segments.length > 0;
    const rows = state.segments.map((s, i) => `<div class="seg-row">
        <div class="field"><label for="seg-${s.id}-name">사업 ${i + 1} 이름</label><input type="text" id="seg-${s.id}-name" data-seg-field="${s.id}:name" autocomplete="off" maxlength="40" value="${esc(s.name)}"${info.errors[`${s.id}.name`] ? ` aria-invalid="true" aria-describedby="seg-${s.id}-name-err"` : ''}><span class="err" id="seg-${s.id}-name-err">${esc(info.errors[`${s.id}.name`] || '')}</span></div>
        <div class="field"><label for="seg-${s.id}-sales">${ctx.baseYear}년 매출</label><div class="input-row"><input type="text" id="seg-${s.id}-sales" data-seg-field="${s.id}:sales" inputmode="decimal" autocomplete="off" value="${esc(s.sales)}"${info.errors[`${s.id}.sales`] ? ` aria-invalid="true" aria-describedby="seg-${s.id}-sales-err"` : ''}><span class="unit">억 원</span></div><span class="err" id="seg-${s.id}-sales-err">${esc(info.errors[`${s.id}.sales`] || '')}</span></div>
        <button type="button" class="btn small ghost danger" id="seg-del-${s.id}" data-act="seg-remove" data-seg="${s.id}" aria-label="사업 ${i + 1} 지우기">지우기</button>
      </div>`).join('');
    const status = !state.segments.length ? '' : info.ok
      ? `<p class="notice ok" id="seg-status">사업별로 계산하고 있어요. 넣은 사업 합 ${T.fmtEok(info.total)} · 나머지 ${T.fmtEok(info.remainder)}(회사 전체 ${T.fmtEok(ctx.base.sales)}). 사업 매출은 ${tag('input')}예요.</p>`
      : `<p class="notice" id="seg-status">${esc(info.errors.total || '빈칸이나 숫자가 아닌 칸이 있어 아직 회사 전체로 계산해요.')}</p>`;
    return `<section class="card" aria-labelledby="h-segs"><h2 id="h-segs">사업별로 나눠 보기(선택) ${tag('input')}</h2>
      <p class="small">${esc(ctx.bm.segHint)} 사업마다 매출 증가율을 따로 바꿀 수 있고, 넣지 않은 나머지 매출은 회사 전체 흐름을 따라요. 영업이익률은 회사 전체 하나로 둬요.</p>
      ${show ? rows : ''}
      ${status}
      <div class="row" style="margin-top:10px">${state.segments.length < T.MAX_SEGMENTS ? `<button type="button" class="btn" id="seg-add" data-act="seg-add">${state.segments.length ? '사업 추가' : '사업 매출 넣기'}</button>` : ''}</div>
    </section>`;
  }
  function screenTrend(a) {
    const ctx = a.ctx;
    const cur = a.cur;
    const base = a.base;
    const cyc = ctx.character && ctx.character.kind === 'cyclical';
    let kpis;
    if (ctx.virtual) {
      kpis = [
        kpi('예상 매출', T.fmtEok(base.sales), T.fmtEok(cur.sales), Math.abs(cur.sales - base.sales) > 1e-9),
        kpi('예상 영업이익', T.fmtEok(base.op), T.fmtEok(cur.op), Math.abs(cur.op - base.op) > 1e-9),
        kpi('예상 EPS', base.eps === null ? '보류' : S.fmtEps(base.eps), cur.eps === null ? '보류' : S.fmtEps(cur.eps), cur.eps !== base.eps),
        kpi('예상 EBITDA', T.fmtEok(base.ebitda), T.fmtEok(cur.ebitda), Math.abs(cur.ebitda - base.ebitda) > 1e-9),
      ].join('');
    } else {
      const chg = a.changedCount > 0;
      kpis = [
        kpi(`${ctx.nextYear}년 매출`, T.fmtEok(base.sales), T.fmtEok(cur.sales), chg && Math.abs(cur.sales - base.sales) > 1e-6),
        kpi('매출 증가율', S.fmtPct(base.growth), S.fmtPct(cur.growth), chg && Math.abs(cur.growth - base.growth) > 1e-9),
        kpi('영업이익률', T.fmtRate(base.margin), T.fmtRate(cur.margin), chg && Math.abs(cur.margin - base.margin) > 1e-9),
        kpi('예상 EPS', base.eps === null ? '보류' : S.fmtEps(base.eps), cur.eps === null ? '보류' : S.fmtEps(cur.eps), chg && cur.eps !== base.eps),
      ].join('');
    }
    const opNote = !ctx.virtual && base.op !== null
      ? `<p class="small" style="margin-top:12px">${ctx.baseYear}년 영업이익 ${T.fmtEok(ctx.base.op)} → 기본 추세 ${T.fmtEok(base.op)}(${signed(((base.op / ctx.base.op) - 1) * 100, (v) => S.fmtNum(v, 1, 1) + '%')})${a.changedCount ? ` → 내 시나리오 ${T.fmtEok(cur.op)}` : ''}</p>`
      : '';
    return `
      <h1 tabindex="-1">기본 추세와 바꿀 곳</h1><p class="caption">기본 추세는 앱이 계산한 비교 기준이에요. 직접 선택한 가정은 따로 표시해요.</p>
      <p class="lede">아무것도 바꾸지 않으면 최근 4년 흐름(중간값)이 ${ctx.virtual ? '내년' : ctx.nextYear + '년'}에도 이어진다고 보고 계산해요. 흐름에서 벗어날 것 같은 항목만 ‘바꾸기’를 눌러 정하세요.</p>
      ${cyc ? `<p class="notice"><b>경기를 많이 타는 회사예요.</b> 최근 4년 중간값은 호황과 불황을 섞은 값이라, 지금이 사이클의 어디쯤인지에 따라 크게 틀릴 수 있어요. 판매단가와 영업이익률이 기본값과 다를지 먼저 생각해 보세요.</p>` : ''}
      <section class="card" aria-labelledby="h-sum"><h2 id="h-sum">${ctx.virtual ? '예상 실적' : `${ctx.nextYear}년 예상 실적`} <span class="muted small">${a.changedCount ? `바꾼 항목 ${a.changedCount}개` : '모두 기본 추세'}</span></h2>
        <div class="kpis">${kpis}</div>${opNote}
      </section>
      <section class="card" aria-labelledby="h-items"><h2 id="h-items">항목별 기본값 ${tag('rule')}</h2>
        <div class="items">${ctx.items.map((it) => itemHtml(a, it)).join('')}</div>
        ${ctx.virtual ? '<p class="small muted" style="margin-top:12px">고정비·감가상각비·영업외손익·세율·주식 수는 그대로 둬요(가상). 매출′ = 매출 × (1 + 가격) × (1 + 판매량).</p>' : `<p class="small muted" style="margin-top:12px">순이익과 EPS는 ${ctx.baseYear}년의 ‘순이익 ÷ 영업이익’ 비율과 주식 수가 그대로라고 보고 영업이익에 비례해 움직여요(단순화 가정).</p>`}
      </section>
      ${ctx.virtual ? '' : segmentsHtml(a)}
      <div class="row between"><button class="btn" id="back-company" data-act="step" data-screen="company">← 기업</button><button class="btn primary" id="to-multiples" data-act="step" data-screen="multiples">배수 정하기 →</button></div>`;
  }

  // ───────── 4. 배수 ─────────
  function multCard(key, title, formula, valueLine, extra) {
    const m = state.multiples;
    const v = m[key];
    const src = m[key + 'Src'];
    const err = view.multErr[key];
    const srcTag = src === 'example' ? tag('example', '예시 · 가상') : src === 'mine' || src === 'sector' ? tag('mine') : '';
    return `<section class="card" aria-labelledby="h-m-${key}">
      <h2 id="h-m-${key}">${title}</h2>
      <p class="small muted">${formula}</p>
      <div class="row between"><span class="bignum">${v ? S.fmtMult(v) : '미정'}</span>${srcTag}</div>
      ${src === 'sector' ? '<p class="small muted">거래소 업종 PER을 그대로 골랐어요.</p>' : ''}
      <div class="stepper">
        <button type="button" class="btn small" id="mult-dn-${key}" data-act="mult-nudge" data-key="${key}" data-delta="-0.5" aria-label="${title} 0.5배 내리기">−0.5배</button>
        <div class="input-row"><input type="text" id="mult-${key}" inputmode="decimal" autocomplete="off" value="${v ? esc(String(v)) : ''}" data-mult="${key}" aria-label="${title} 배수 직접 입력"${err ? ` aria-invalid="true" aria-describedby="mult-err-${key}"` : ''}><span class="unit">배</span></div>
        <button type="button" class="btn small" id="mult-up-${key}" data-act="mult-nudge" data-key="${key}" data-delta="0.5" aria-label="${title} 0.5배 올리기">+0.5배</button>
        <button type="button" class="btn small primary" id="mult-set-${key}" data-act="mult-set" data-key="${key}">적용</button>
      </div>
      ${err ? `<p class="err small" id="mult-err-${key}" role="alert">${esc(err)}</p>` : ''}
      ${extra || ''}
      <p style="margin-top:10px">${valueLine}</p>
    </section>`;
  }
  function screenMultiples(a) {
    const ctx = a.ctx;
    const cur = a.cur;
    const base = a.base;
    const m = state.multiples;
    if (ctx.virtual) {
      const c = ctx.company;
      const perLine = cur.perWon !== null ? `예상 EPS ${S.fmtEps(cur.eps)} × ${S.fmtMult(m.per)} = <b>${S.fmtNum(cur.perWon)}원</b>` : esc(cur.held.per || cur.need.per || '');
      const evLine = cur.evWon !== null ? `(예상 EBITDA ${T.fmtEok(cur.ebitda)} × ${S.fmtMult(m.ev)} − 순차입금 ${T.fmtEok(c.netDebt)}) ÷ ${S.fmtShares(c.shares)} = <b>${S.fmtNum(cur.evWon)}원</b>` : esc(cur.held.ev || cur.need.ev || '');
      const changed = m.per !== c.exampleMultiples.per || m.ev !== c.exampleMultiples.ev;
      return `
        <h1 tabindex="-1">배수 정하기</h1>
        <p class="lede">PER 15배, EV/EBITDA 8배는 계산 연습용 ${tag('example', '예시 · 가상')}예요. 바꾼 값은 ${tag('mine')}예요.</p>
        <div class="grid2">
          ${multCard('per', 'PER', 'PER 가치 = 예상 EPS × PER', perLine)}
          ${multCard('ev', 'EV/EBITDA', 'EV/EBITDA 가치 = (예상 EBITDA × 배수 − 순차입금) ÷ 주식 수', evLine)}
        </div>
        <div class="row between">${changed ? '<button class="btn ghost" id="mult-reset" data-act="mult-reset">예시 배수로 되돌리기</button>' : '<span></span>'}<button class="btn primary" id="to-results" data-act="step" data-screen="results">결과 보기 →</button></div>`;
    }
    const krx = ctx.krx;
    let ref = '';
    if (krx) {
      const latest = krx.latest;
      const rowsHtml = krx.months.slice().reverse().map((mm) => `<tr><th scope="row">${esc(T.monthText(mm.month))}</th><td class="r">${mm.per === null ? '산출 안 됨' : S.fmtMult(mm.per)}</td><td class="r">${S.fmtMult(mm.pbr)}</td><td class="r">${S.fmtNum(mm.dy, 2)}%</td></tr>`).join('');
      ref = `<div class="ref">
        <p class="small"><b>참고</b> 거래소 ${esc(krx.market)} ${esc(krx.sector)} 업종 ${esc(T.monthText(latest.month))} PER ${latest.per === null ? '산출 안 됨' : S.fmtMult(latest.per)}${krx.range ? ` · 최근 ${krx.count}개월 ${S.fmtMult(krx.range[0])}~${S.fmtMult(krx.range[1])}` : ''}${krx.kospi ? ` · 코스피 전체 ${S.fmtMult(krx.kospi.per)}` : ''} ${tag('stats')}</p>
        ${latest.per !== null ? `<button type="button" class="btn small soft" id="sector-per" data-act="sector-per">업종 PER ${S.fmtMult(T.round2(latest.per))} 적용</button>` : ''}
        <details class="why"><summary>최근 13개월 업종 배수 보기</summary><div class="table-wrap"><table><thead><tr><th scope="col">월</th><th scope="col" class="r">PER</th><th scope="col" class="r">PBR</th><th scope="col" class="r">배당수익률</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>
        <p class="small muted">${esc(T.DATA.kosis.note)} ${esc(T.DATA.kosis.sectorTable)} · 추출 ${esc(T.DATA.kosis.extracted)}</p></details>
      </div>`;
    }
    const perLine = cur.perWon !== null
      ? `내 시나리오: 예상 EPS ${S.fmtEps(cur.eps)} × ${S.fmtMult(m.per)} = <b>${S.fmtNum(cur.perWon)}원</b><br><span class="small muted">기본 추세: ${base.eps === null ? '보류' : S.fmtEps(base.eps)} × ${S.fmtMult(m.per)} = ${base.perWon === null ? '보류' : S.fmtNum(base.perWon) + '원'}</span>`
      : esc(cur.held.per || cur.need.per || '');
    const cyc = ctx.character && ctx.character.kind === 'cyclical';
    return `
      <h1 tabindex="-1">배수 정하기</h1>
      <p class="lede">실제 기업에는 배수 기본값이 없어요. 거래소 업종 배수는 참고로만 보여 주고, 정한 PER은 ${tag('mine')}예요. 정하기 전에는 예상 EPS까지만 보여 줘요.</p>
      ${cyc ? '<p class="notice">이익이 경기를 많이 타는 회사는 호황 이익에 높은 PER을 곱하면 크게 틀려요. 문서 06은 이런 회사에 정상화 이익이나 PBR을 주로 권해요. 이번 파일은 PER만 계산해요.</p>' : ''}
      ${multCard('per', 'PER', `PER 가치 = ${ctx.nextYear}년 예상 EPS × PER`, perLine, ref)}
      <section class="card flat" aria-labelledby="h-ev"><h2 id="h-ev">EV/EBITDA</h2><p class="small">${esc(cur.held.ev)}. 가상 A사에서 연습할 수 있어요.</p></section>
      <div class="row end"><button class="btn primary" id="to-results" data-act="step" data-screen="results">결과 보기 →</button></div>`;
  }

  // ───────── 5. 결과 ─────────
  function vcard(label, won, baseWon, held, need) {
    if (won === null) return `<div class="vcard held"><span>${label}</span><b class="value">${held ? '보류' : '미정'}</b><span class="delta">${esc(held || need)}</span></div>`;
    let delta = '';
    if (baseWon !== null) {
      const d = won - baseWon;
      delta = `${wonDelta(d)} ${signed((d / baseWon) * 100, (v) => S.fmtNum(v, 1, 1) + '%')} <span class="cap">기본 추세 ${S.fmtNum(baseWon)}원 대비</span>`;
    }
    return `<div class="vcard"><span>${label}</span><b class="value">${S.fmtNum(won)}원</b><span class="delta">${delta}</span></div>`;
  }
  function effHtml(x, metric) {
    if (x === null || x === undefined) return '보류';
    const text = T.effectText(x, metric);
    const cls = text.startsWith('+') ? 'pos' : text.startsWith('−') ? 'neg' : '';
    return `<span class="${cls}">${esc(text)}</span>`;
  }
  function screenResults(a) {
    const ctx = a.ctx;
    const cur = a.cur;
    const base = a.base;
    const m = state.multiples;
    const eff = a.eff;
    const metricLabel = eff.metric === 'per' ? 'PER 주당가치' : eff.metric === 'eps' ? 'EPS' : '영업이익';
    const effTable = eff.rows.length
      ? `<div class="table-wrap"><table><thead><tr><th scope="col">바꾼 항목(그 항목만 기본 추세로 되돌렸을 때와 비교)</th><th scope="col" class="r">효과(${metricLabel})</th></tr></thead><tbody>${eff.rows.map((r) => `<tr><th scope="row">${esc(r.label)} ${fmtOf(r.kind)(r.base)} → ${fmtOf(r.kind)(r.value)}</th><td class="r">${effHtml(r.effect, eff.metric)}</td></tr>`).join('')}
          <tr class="total"><th scope="row">효과의 합</th><td class="r">${effHtml(eff.sum, eff.metric)}</td></tr>
          <tr><th scope="row">전체 변화(기본 추세 대비)</th><td class="r">${effHtml(eff.total, eff.metric)}</td></tr></tbody></table></div>
          ${eff.message ? `<p class="notice info">${esc(eff.message)}</p>` : ''}`
      : '<p class="muted">아직 바꾼 항목이 없어요. 모두 기본 추세로 계산했어요.</p>';
    const wrong = `<ul class="plain">${a.cells[5].lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;
    if (ctx.virtual) {
      const c = ctx.company;
      const held = (x, f) => (x === null ? '보류' : f(x));
      const row = (label, b, n, d, t) => `<tr><th scope="row">${label} ${t || ''}</th><td class="r">${b}</td><td class="r">${n}</td><td class="r">${d || ''}</td></tr>`;
      const pathRows = [
        row('매출', T.fmtEok(base.sales), T.fmtEok(cur.sales), eokDelta(cur.sales - base.sales)),
        row('공헌이익', T.fmtEok(base.contrib), T.fmtEok(cur.contrib), eokDelta(cur.contrib - base.contrib)),
        row('고정비', T.fmtEok(c.fixed), T.fmtEok(c.fixed), '', tag('virtual')),
        row('<b>영업이익</b>', T.fmtEok(base.op), `<b>${T.fmtEok(cur.op)}</b>`, eokDelta(cur.op - base.op)),
        row('<b>순이익</b>', held(base.ni, T.fmtEok), `<b>${held(cur.ni, T.fmtEok)}</b>`, cur.ni !== null && base.ni !== null ? eokDelta(cur.ni - base.ni) : ''),
        row('<b>EPS</b>', held(base.eps, S.fmtEps), `<b>${held(cur.eps, S.fmtEps)}</b>`, cur.eps !== null && base.eps !== null ? signed(cur.eps - base.eps, S.fmtEps) : ''),
        row('× PER', S.fmtMult(m.per), S.fmtMult(m.per), ''),
        row('<b>PER 주당가치</b>', base.perWon === null ? '–' : S.fmtNum(base.perWon) + '원', `<b>${cur.perWon === null ? esc(cur.held.per || cur.need.per) : S.fmtNum(cur.perWon) + '원'}</b>`, cur.perWon !== null && base.perWon !== null ? wonDelta(cur.perWon - base.perWon) : ''),
        row('EBITDA', T.fmtEok(base.ebitda), T.fmtEok(cur.ebitda), eokDelta(cur.ebitda - base.ebitda)),
        row('<b>EV/EBITDA 주당가치</b>', base.evWon === null ? '–' : S.fmtNum(base.evWon) + '원', `<b>${cur.evWon === null ? esc(cur.held.ev || cur.need.ev) : S.fmtNum(cur.evWon) + '원'}</b>`, cur.evWon !== null && base.evWon !== null ? wonDelta(cur.evWon - base.evWon) : ''),
      ].join('');
      const segRows = cur.parts.map((p) => `<tr role="row"><th scope="row" role="rowheader">${esc(p.name)}</th><td role="cell" class="r" data-label="가격">${S.fmtPct(p.p)}</td><td role="cell" class="r" data-label="판매량">${S.fmtPct(p.q)}</td><td role="cell" class="r" data-label="매출">${T.fmtEok(p.base)} → ${T.fmtEok(p.sales)}</td><td role="cell" class="r" data-label="공헌이익">${T.fmtEok(p.baseContrib)} → ${T.fmtEok(p.contrib)}</td></tr>`).join('');
      return `
        <h1 tabindex="-1">결과</h1>
        <div class="values">${vcard('PER 기준 주당가치', cur.perWon, base.perWon, cur.held.per, cur.need.per)}${vcard('EV/EBITDA 기준 주당가치', cur.evWon, base.evWon, cur.held.ev, cur.need.ev)}</div>
        <p class="small muted">두 방법의 값을 평균하지 않아요. 계산 중간값은 반올림하지 않고 마지막 주당가치만 원 단위로 반올림해요. 투자 권유가 아닙니다.</p>
        <section class="card" aria-labelledby="h-path"><h2 id="h-path">계산 경로</h2>
          <div class="table-wrap"><table><thead><tr><th scope="col">항목</th><th scope="col" class="r">기본 추세</th><th scope="col" class="r">내 시나리오</th><th scope="col" class="r">차이</th></tr></thead><tbody>${pathRows}</tbody></table></div>
        </section>
        <section class="card" aria-labelledby="h-parts"><h2 id="h-parts">사업별 변화(기준 연도 대비)</h2>
          <div class="table-wrap"><table class="stack" role="table"><thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">사업</th><th scope="col" class="r" role="columnheader">가격</th><th scope="col" class="r" role="columnheader">판매량</th><th scope="col" class="r" role="columnheader">매출</th><th scope="col" class="r" role="columnheader">공헌이익</th></tr></thead><tbody role="rowgroup">${segRows}</tbody></table></div>
        </section>
        <div class="grid2">
          <section class="card" aria-labelledby="h-eff"><h2 id="h-eff">바꾼 항목별 효과</h2>${effTable}</section>
          <section class="card" aria-labelledby="h-wrong"><h2 id="h-wrong">내가 틀린다면</h2>${wrong}</section>
        </div>
        <div class="row end"><button class="btn primary" id="to-report" data-act="step" data-screen="report">한 장 리포트 →</button></div>`;
    }
    const b0 = ctx.base;
    const pathRows = a.path.map((p) => `<tr><th scope="row">${esc(p.label)}</th><td class="r">${esc(p.actual || '')}</td><td class="r">${esc(p.base)}</td><td class="r"><b>${esc(p.now)}</b></td></tr>`).join('');
    const parts = cur.parts.length > 1 || ctx.segInfo.ok
      ? `<section class="card" aria-labelledby="h-parts"><h2 id="h-parts">사업별 매출</h2>
          <div class="table-wrap"><table class="stack" role="table"><thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">사업</th><th scope="col" class="r" role="columnheader">${ctx.baseYear}년</th><th scope="col" class="r" role="columnheader">증가율</th><th scope="col" class="r" role="columnheader">${ctx.nextYear}년 예상</th></tr></thead><tbody role="rowgroup">${cur.parts.map((p) => `<tr role="row"><th scope="row" role="rowheader">${esc(p.name)}</th><td role="cell" class="r" data-label="${ctx.baseYear}년">${T.fmtEok(p.base)}</td><td role="cell" class="r" data-label="증가율">${S.fmtPct(p.g)}</td><td role="cell" class="r" data-label="${ctx.nextYear}년 예상">${T.fmtEok(p.sales)}</td></tr>`).join('')}</tbody></table></div>
        </section>`
      : '';
    return `
      <h1 tabindex="-1">결과: ${esc(ctx.company.name)} ${ctx.nextYear}년</h1>
      <div class="values">${vcard('내 시나리오 PER 주당가치', cur.perWon, base.perWon, cur.held.per, cur.need.per)}${vcard('기본 추세 PER 주당가치', base.perWon, null, base.held.per, base.need.per)}</div>
      <p class="small muted">PER ${state.multiples.per ? S.fmtMult(state.multiples.per) : '미정'}. 마지막 주당가치만 원 단위로 반올림해요. 투자 권유가 아닙니다.</p>
      <section class="card" aria-labelledby="h-path"><h2 id="h-path">계산 경로</h2>
        <div class="grid2 charts">${chartBox('chart-sales-next', revenueBars(ctx, { base: base.sales, mine: cur.sales }), `매출(조 원) · 점선 = 기본 추세, 빗금 = 내 시나리오`)}
          <div class="table-wrap"><table><thead><tr><th scope="col">항목</th><th scope="col" class="r">${ctx.baseYear}년</th><th scope="col" class="r">기본 추세</th><th scope="col" class="r">내 시나리오</th></tr></thead><tbody>${pathRows}</tbody></table></div>
        </div>
        <p class="small muted">순이익 = 영업이익 × ${ctx.baseYear}년 순이익/영업이익 비율 ${S.fmtNum(b0.ni / b0.op, 4)}. EPS = ${S.fmtEps(b0.eps)} × 예상 영업이익 ÷ ${ctx.baseYear}년 영업이익.</p>
      </section>
      ${parts}
      <div class="grid2">
        <section class="card" aria-labelledby="h-eff"><h2 id="h-eff">바꾼 항목별 효과</h2>${effTable}</section>
        <section class="card" aria-labelledby="h-wrong"><h2 id="h-wrong">내가 틀린다면</h2>${wrong}</section>
      </div>
      <div class="row end"><button class="btn primary" id="to-report" data-act="step" data-screen="report">한 장 리포트 →</button></div>`;
  }

  // ───────── 6. 리포트 ─────────
  const EMPTY_HINT = {
    1: '배수를 정하면 채워져요.',
    3: '직접 넣은 값에 이유를 적어 주세요.',
    4: '계산을 보류해서 비어 있어요.',
    5: '배수를 정하면 채워져요.',
    6: '배수를 정하면 채워져요.',
    7: '두 칸을 모두 채워 주세요.',
  };
  function cellBody(a, cell) {
    if (cell.no === 3) {
      return `<div class="table-wrap"><table class="stack" role="table"><thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">항목</th><th scope="col" class="r" role="columnheader">기본 추세</th><th scope="col" class="r" role="columnheader">적용</th><th scope="col" role="columnheader">근거</th></tr></thead><tbody role="rowgroup">${a.assumptions.map((x) => `<tr role="row"><th scope="row" role="rowheader">${esc(x.label)}</th><td role="cell" class="r" data-label="기본 추세">${fmtOf(x.kind)(x.base)} ${tag('rule')}</td><td role="cell" class="r" data-label="적용">${esc(x.appliedText)} ${tag(x.tag)}</td><td role="cell" class="small${x.hasBasis ? '' : ' missing'}" data-label="근거">${esc(x.basis)}</td></tr>`).join('')}</tbody></table></div>`;
    }
    if (cell.no === 4) {
      const real = !a.ctx.virtual;
      return `<div class="table-wrap"><table><thead><tr><th scope="col">단계</th>${real ? `<th scope="col" class="r">${a.ctx.baseYear}년</th>` : ''}<th scope="col" class="r">기본 추세</th><th scope="col" class="r">내 시나리오</th></tr></thead><tbody>${a.path.map((p) => `<tr><th scope="row">${esc(p.label)}</th>${real ? `<td class="r">${esc(p.actual || '')}</td>` : ''}<td class="r">${esc(p.base)}</td><td class="r">${esc(p.now)}</td></tr>`).join('')}</tbody></table></div>`;
    }
    if (cell.no === 2 || cell.no === 6 || cell.no === 5) return `<ul class="plain">${cell.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;
    if (cell.no === 7) {
      return [0, 1].map((i) => `<div class="field" style="margin-bottom:10px">
        <label for="next-${i}">${i + 1}번 숫자</label>
        <textarea id="next-${i}" class="short" rows="2" maxlength="200" data-next="${i}" aria-describedby="next-${i}-hint">${esc(a.next[i])}</textarea>
        <span class="hint" id="next-${i}-hint">${a.nextAuto[i] ? `${tag('auto', '자동 채움')} 이 회사 원형의 핵심 드라이버예요. 고쳐 써도 돼요.` : `직접 고친 내용이에요. <button type="button" class="btn small ghost" id="next-auto-${i}" data-act="next-auto" data-i="${i}">자동으로 다시 채우기</button>`}</span>
      </div>`).join('');
    }
    return cell.lines.map((l) => `<p>${esc(l)}</p>`).join('');
  }
  function reportStatus(a) {
    if(a.complete && !a.changedCount)return '<span class="status todo">앱 기본 추세 · 바꾼 항목 없음</span>';
    return a.complete ? '<span class="status done">리포트 양식 완성 · 근거를 한 번 더 확인하세요</span>' : `<span class="status todo">빈 칸 ${a.empty.length}개: ${a.empty.join(' ')}</span>`;
  }
  function screenReport(a) {
    const cells = a.cells.map((cell) => `<section class="cell${cell.filled ? '' : ' empty'}${cell.no === 3 || cell.no === 4 ? ' span2' : ''}" id="cell-${cell.no}" aria-labelledby="h-cell-${cell.no}">
        <h2 id="h-cell-${cell.no}"><span class="mk" aria-hidden="true">${cell.mark}</span><span class="sr">${cell.no}번 칸</span>${esc(cell.title)}</h2>
        ${cell.filled ? '' : `<p class="empty-label" id="empty-${cell.no}">빈 칸 · ${esc(EMPTY_HINT[cell.no] || '')}</p>`}
        ${cellBody(a, cell)}
      </section>`).join('');
    const f = a.footer;
    const name = a.ctx.virtual ? a.ctx.company.name : `${a.ctx.company.name}(${a.ctx.company.code})`;
    return `
      <h1 tabindex="-1">한 장 리포트: ${esc(name)}</h1>
      <p id="report-status" role="status">${reportStatus(a)}</p>
      <div class="cells">${cells}</div>
      <section class="card" aria-labelledby="h-memo"><h2 id="h-memo">메모(판단 이유)</h2>
        <label class="sr" for="memo">메모</label>
        <textarea id="memo" placeholder="왜 이 항목들이 흐름에서 벗어난다고 봤는지, 무엇이 틀릴 수 있는지 적어 두세요.">${esc(state.memo)}</textarea>
        <div id="memo-stale">${a.memoStale ? '<p class="notice" role="status">메모를 쓴 뒤 가정이 바뀌었어요. 메모를 다시 확인하세요. <button type="button" class="btn small" id="memo-ok" data-act="memo-ok">확인했어요</button></p>' : ''}</div>
      </section>
      <div class="row no-print">
        <button class="btn primary" id="copy-text" data-act="copy-text">텍스트로 복사</button>
        <button class="btn" id="report-export" data-act="open-data">JSON 내보내기</button>
      </div>
      ${view.copyFallback ? `<div class="field" style="margin-top:10px"><label for="copy-fallback">복사할 글</label><textarea id="copy-fallback" readonly>${esc(view.copyFallback)}</textarea></div>` : ''}
      <p class="foot">기준: ${esc(f.year)} · 자료 출처: ${esc(f.source)}${f.data ? ' · ' + esc(f.data) : ''} · 규칙 버전: ${esc(f.rules)} · 작성일: ${esc(f.date)} · 투자 권유가 아닙니다.</p>`;
  }
  function refreshReport() {
    const a = T.analyze(state);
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

  // ───────── 저장·불러오기 ─────────
  function screenData() {
    const text = state ? T.serialize(state, today()) : '';
    const status = view.storage === 'ok' ? '<p class="notice ok">이 브라우저에 자동 저장하고 있어요(이 화면 전용 저장 공간, 간단 모드와 따로).</p>' : storageLine();
    return `
      <h1 tabindex="-1">저장·불러오기</h1>
      <p class="lede">iPad Safari는 브라우저 저장 내용을 지울 수 있어요. 중요한 내용은 JSON으로 내보내 ‘파일’ 앱 등에 보관하세요. 불러오면 형식을 확인한 뒤 지금 내용을 모두 바꿔요. 손상된 파일은 거부하고 지금 상태를 그대로 둬요.</p>
      ${status}
      <section class="card" aria-labelledby="h-ex"><h2 id="h-ex">내보내기</h2>
        ${state ? `<p class="small">고른 기업, 바꾼 항목(값·고른 방법·이유), 사업 매출, 배수, 메모, 다음 확인 숫자, 규칙 버전, 작성일이 들어가요.</p>
        <div class="row"><button class="btn primary" id="download" data-act="download">JSON 파일로 저장</button><button class="btn" id="copy-json" data-act="copy-json">JSON 글 복사</button></div>
        <details class="why"><summary>내보낼 내용 보기</summary><label class="sr" for="export-text">내보낼 JSON</label><textarea id="export-text" readonly style="min-height:200px">${esc(text)}</textarea></details>` : '<p class="muted">아직 내보낼 내용이 없어요.</p>'}
      </section>
      <section class="card" aria-labelledby="h-im"><h2 id="h-im">불러오기</h2>
        <div class="field"><label for="import-file">JSON 파일 고르기</label><input type="file" id="import-file" accept=".json,application/json,text/plain"></div>
        <div class="field" style="margin-top:12px"><label for="import-text">또는 JSON 글 붙여 넣기</label><textarea id="import-text" placeholder='{"format":"finote-trend", …}'></textarea></div>
        <div class="row" style="margin-top:10px"><button class="btn" id="import-go" data-act="import-text">붙여 넣은 글 불러오기</button></div>
      </section>
      ${view.copyFallback ? `<div class="field"><label for="copy-fallback">복사할 글</label><textarea id="copy-fallback" readonly>${esc(view.copyFallback)}</textarea></div>` : ''}
      <div class="row"><button class="btn" id="data-back" data-act="data-back">돌아가기</button></div>`;
  }
  function resetView() {
    view.open = {};
    view.valErr = {};
    view.multErr = {};
    view.copyFallback = '';
    view.segShow = false;
  }
  function doImport(text) {
    if (state && hasWork() && !window.confirm('불러오면 지금 내용이 모두 바뀌어요. 계속할까요?')) return;
    const res = T.applyImport(state, text);
    if (!res.ok) {
      view.msg = { kind: 'bad', text: `불러오지 못했어요: ${res.error}. 지금 상태는 그대로예요.` };
      render({ focus: 'import-go' });
      return;
    }
    state = res.state;
    resetView();
    persist();
    view.msg = { kind: 'ok', text: '불러왔어요. 저장된 화면에서 이어서 볼 수 있어요.' };
    go(workScreen());
  }
  function download() {
    const text = T.serialize(state, today());
    const name = `Finote-trend-${today()}.json`;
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
  function ctxNow() {
    return T.context(state);
  }
  function setChange(key, change) {
    if (change) state.changes[key] = change;
    else delete state.changes[key];
    delete view.valErr[key];
    persist();
  }
  function confirmReplace() {
    return !state || !hasWork() || window.confirm('지금 내용 대신 새로 시작할까요? 내보내지 않은 지금 내용은 사라져요.');
  }
  function setMultiple(key, value, src) {
    if (!Number.isFinite(value) || value <= 0 || value > 1000) {
      view.multErr[key] = '배수는 0보다 크고 1,000 이하로 넣어 주세요.';
      return false;
    }
    delete view.multErr[key];
    const ctx = ctxNow();
    const example = ctx.virtual ? ctx.company.exampleMultiples[key] : null;
    state.multiples[key] = value;
    state.multiples[key + 'Src'] = src || (example !== null && value === example ? 'example' : 'mine');
    persist();
    return true;
  }
  function applyVal(key) {
    const ctx = ctxNow();
    const it = T.itemOf(ctx, key);
    const k = idOf(key);
    const input = document.getElementById(`val-${k}`);
    const value = input ? S.parseNum(input.value) : null;
    const prev = state.changes[key];
    const next = Number.isFinite(value) ? T.makeChange(ctx, key, 'mine', value, null, prev ? prev.reason : '') : null;
    if (!next) {
      const r = T.RANGE[it.kind];
      view.valErr[key] = `${S.fmtNum(r[0])}% ~ +${S.fmtNum(r[1])}% 사이의 숫자로 넣어 주세요.`;
      render({ focus: `val-${k}` });
      return;
    }
    setChange(key, next);
    view.open[key] = true;
    render({ focus: `set-${k}` });
  }
  function applyMultiple(key) {
    const input = document.getElementById(`mult-${key}`);
    const value = input ? S.parseNum(input.value) : null;
    setMultiple(key, value === null ? NaN : value);
    render({ focus: view.multErr[key] ? `mult-${key}` : `mult-set-${key}` });
  }

  const actions = {
    pick(el) {
      const id = el.dataset.id;
      if (state && state.company === id) return go(workScreen());
      if (!confirmReplace()) return;
      state = T.newState(id, today());
      resetView();
      go('company');
    },
    resume() { go(workScreen()); },
    home() { go('start'); },
    'open-data'() {
      if (view.screen !== 'data') view.back = view.screen;
      view.copyFallback = '';
      go('data');
    },
    'data-back'() { go(view.back && view.back !== 'data' ? view.back : state ? workScreen() : 'start'); },
    step(el) { go(el.dataset.screen); },
    toggle(el) {
      const key = el.dataset.key;
      view.open[key] = !view.open[key];
      render({ focus: view.open[key] ? (state.changes[key] ? `toggle-${idOf(key)}` : `val-${idOf(key)}`) : `toggle-${idOf(key)}` });
    },
    'choose-case'(el) {
      const key = el.dataset.key;
      const prev = state.changes[key];
      setChange(key, T.makeChange(ctxNow(), key, 'case', null, el.dataset.ref, prev ? prev.reason : ''));
      render({ focus: el.id });
    },
    'choose-industry'(el) {
      const key = el.dataset.key;
      const prev = state.changes[key];
      setChange(key, T.makeChange(ctxNow(), key, 'industry', null, null, prev ? prev.reason : ''));
      render({ focus: el.id });
    },
    nudge(el) {
      const key = el.dataset.key;
      const ctx = ctxNow();
      const it = T.itemOf(ctx, key);
      const input = document.getElementById(`val-${idOf(key)}`);
      const typed = input ? S.parseNum(input.value) : null;
      const prev = state.changes[key];
      const start = Number.isFinite(typed) && T.validValue(it.kind, typed) ? typed : prev ? prev.value : it.base;
      const v = T.nudge(ctx, key, start, Number(el.dataset.delta));
      setChange(key, T.makeChange(ctx, key, 'mine', v, null, prev ? prev.reason : ''));
      render({ focus: el.id });
    },
    'set-val'(el) { applyVal(el.dataset.key); },
    'reset-item'(el) {
      const key = el.dataset.key;
      setChange(key, null);
      render({ focus: `toggle-${idOf(key)}` });
    },
    flip(el) {
      const input = document.getElementById(el.dataset.target);
      if (!input) return;
      const v = input.value.trim() || input.placeholder || '';
      input.value = /^[-−]/.test(v) ? v.replace(/^[-−]\s*/, '') : '-' + v;
      input.focus();
    },
    'seg-add'() {
      const seg = { id: T.newSegmentId(state.segments), name: '', sales: '' };
      state.segments.push(seg);
      view.segShow = true;
      persist();
      render({ focus: `seg-${seg.id}-name` });
    },
    'seg-remove'(el) {
      const id = el.dataset.seg;
      const seg = state.segments.find((s) => s.id === id);
      if (seg && (seg.name || seg.sales) && !window.confirm(`‘${seg.name || '이름 없는 사업'}’을(를) 지울까요? 이 사업에서 바꾼 값도 함께 지워져요.`)) return;
      state.segments = state.segments.filter((s) => s.id !== id);
      delete state.changes['seg:' + id];
      persist();
      render({ focus: 'seg-add' });
    },
    'mult-nudge'(el) {
      const key = el.dataset.key;
      const input = document.getElementById(`mult-${key}`);
      const typed = input ? S.parseNum(input.value) : null;
      const base = Number.isFinite(typed) && typed > 0 ? typed : state.multiples[key] || 0;
      setMultiple(key, Math.max(0.5, Math.round((base + Number(el.dataset.delta)) * 1e6) / 1e6));
      render({ focus: el.id });
    },
    'mult-set'(el) { applyMultiple(el.dataset.key); },
    'mult-reset'() {
      const c = ctxNow().company;
      state.multiples = { per: c.exampleMultiples.per, ev: c.exampleMultiples.ev, perSrc: 'example', evSrc: 'example' };
      view.multErr = {};
      persist();
      render({ focus: 'to-results' });
    },
    'sector-per'() {
      const krx = ctxNow().krx;
      if (!krx || krx.latest.per === null) return;
      setMultiple('per', T.round2(krx.latest.per), 'sector');
      render({ focus: 'sector-per' });
    },
    'memo-ok'() {
      state.memoSig = T.assumptionSig(state);
      persist();
      render({ focus: 'memo' });
    },
    'next-auto'(el) {
      state.next[Number(el.dataset.i)] = null;
      persist();
      render({ focus: `next-${el.dataset.i}` });
    },
    'copy-text'() { copyText(T.reportText(state), '리포트 글', 'copy-text'); },
    'copy-json'() { copyText(T.serialize(state, today()), 'JSON 글', 'copy-json'); },
    download() { download(); },
    'import-text'() {
      const ta = document.getElementById('import-text');
      doImport(ta ? ta.value : '');
    },
  };

  // ───────── 이벤트 ─────────
  document.addEventListener('click', (event) => {
    const el = event.target.closest('[data-act]');
    if (el && !el.disabled) {
      const fn = actions[el.dataset.act];
      if (fn) {
        event.preventDefault();
        fn(el);
      }
      return;
    }
    const hit = event.target.closest('.hit');
    if (hit) showTip(hit);
  });
  main.addEventListener('change', (event) => {
    const el = event.target;
    if (el.dataset.segField !== undefined) {
      render(); // 사업이 완성되면 항목 목록이 바뀐다. 입력 중(한글 조합)에는 다시 그리지 않는다.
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
    if (!state) return;
    if (el.dataset.segField !== undefined) {
      const [sid, prop] = el.dataset.segField.split(':');
      const seg = state.segments.find((s) => s.id === sid);
      if (seg) seg[prop] = el.value;
      persist();
      return;
    }
    if (el.dataset.reason !== undefined) {
      const ch = state.changes[el.dataset.reason];
      if (ch) {
        ch.reason = el.value.slice(0, 300);
        persist();
        // 다시 그리지 않고(한글 조합 보호) 근거 안내만 고친다.
        const it = T.itemOf(ctxNow(), el.dataset.reason);
        const note = document.getElementById(`basis-${idOf(el.dataset.reason)}`);
        if (it && note) note.hidden = T.describe(ctxNow(), it, ch).hasBasis;
      }
      return;
    }
    if (el.dataset.next !== undefined) {
      state.next[Number(el.dataset.next)] = el.value;
      persist();
      refreshReport();
      return;
    }
    if (el.id === 'memo') {
      state.memo = el.value;
      state.memoSig = T.assumptionSig(state);
      persist();
      refreshReport();
    }
  });
  main.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing) return;
    const el = event.target;
    if (el.dataset && el.dataset.val) {
      event.preventDefault();
      applyVal(el.dataset.val);
    } else if (el.dataset && el.dataset.mult) {
      event.preventDefault();
      applyMultiple(el.dataset.mult);
    } else if (el.dataset && el.dataset.segField !== undefined) {
      event.preventDefault();
      render({ focus: el.id });
    }
  });

  // ───────── 시작 ─────────
  state = loadSaved();
  view.screen = state ? workScreen() : 'start';
  const requested=location.hash.slice(1);
  if(requested==='report' && state)view.screen='report';
  if(!view.storageNote && T.companyList().some(c=>c.id===requested)){
    if(state?.company===requested)view.screen='company';
    else actions.pick({dataset:{id:requested}});
  }
  if(requested)history.replaceState(null,'',location.pathname+'#archive');
  render();
})();
