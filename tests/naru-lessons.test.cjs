const test = require("node:test");
const assert = require("node:assert/strict");
const { lessons, showFirstLesson } = require("../landing/lib/method-lessons.ts");
const { methodGuide } = require("../landing/lib/value-bridge.ts");

test("Q5.84 · 16개 평가법의 48개 예시를 독립 검산한다", () => {
  const firm = value => [100000,300000,500000].map(debt=>(value+100000-debt)/100);
  // 매년 받는 현금은 500회 개별 할인해 무성장 단축식과 대조한다.
  const pv = amount => Array.from({length:500},(_,i)=>amount/1.1**(i+1)).reduce((a,b)=>a+b,0);
  const cases = {
    per: [5,10,20].map(k=>100000*k/100),
    pbr: [.8,1.5,2].map(k=>(900000+150000-50000)*k/100),
    "per-normal": [5,10,15].map(k=>10000*.1*k),
    psr: [1,2,3].map(k=>1000000*k/100),
    peg: [3,1.5,.75],
    "ev-sales": firm(1000000*2), "ev-ebit":firm(100000*10),
    "ev-ebitda": firm((100000+20000)*10),
    dcf:[90000,110000,130000].map(x=>(pv(x)-200000)/100),
    fcfe:[90000,110000,130000].map(x=>pv(x)/100),
    ddm:[80,110,140].map(pv),
    rim:[80,100,155].map(x=>1000+pv(x-100)),
    "reverse-dcf":[0,2,5],
    nav:[12000,10000,8000],
    sotp:[.25,.5,1].map(x=>(1000000+x*600000-300000)/100),
    pffo:[8,10,12].map(k=>(900+200-100)*k),
  };
  assert.deepEqual(Object.keys(lessons).sort(), Object.keys(cases).sort());
  assert.equal(new Set(Object.values(lessons).map(x => x.topic)).size, 16);
  for (const [id, expected] of Object.entries(cases)) {
    const lesson = lessons[id];
    assert.notEqual(methodGuide(id), methodGuide("missing"));
    assert.equal(lesson.cases.length,3);
    assert.ok(lesson.why && lesson.steps.length && lesson.link && lesson.note);
    assert.equal(lesson.unit, id==="peg"?"PEG":id==="reverse-dcf"?"성장률":undefined);
    lesson.cases.forEach(({label,equation,value},i)=>{
      assert.ok(label && equation && Math.abs(value-expected[i])<1e-7,id);
      if (id==="reverse-dcf") assert.ok(Math.abs(80000/(.1-value/100)/100-[8000,10000,16000][i])<1e-7);
    });
    assert.doesNotMatch(JSON.stringify(lesson), /목표주가|현재가|매수|매도|추천|수익 보장/);
  }
  assert.match(lessons.peg.note, /0이면/);
  assert.match(lessons.fcfe.note, /또 빼지/);
});

function browser(t) {
  const data = new Map();
  const math = {};
  global.window = Object.assign(new EventTarget(), { localStorage: {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  } });
  global.document = { visibilityState: "visible" };
  let intersect;
  global.IntersectionObserver = class {
    constructor(callback) { intersect = callback; }
    observe(target) { assert.equal(target, math); }
    disconnect() { intersect = undefined; }
  };
  t.after(() => {
    delete global.window;
    delete global.document;
    delete global.IntersectionObserver;
  });
  return {
    data,
    show(ratio) { intersect([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]); },
    visit(id) {
      const panel = Object.assign(new EventTarget(), { open: false });
      const leave = showFirstLesson(id, panel, math);
      return { panel, leave };
    },
  };
}

test("Q5.40 · 가려진 예시는 다음 방문에도 펼치고, 계산을 보고 이동해야 평가법별로 기억한다", t => {
  const { data, visit, show } = browser(t);
  const first = visit("per");
  assert.equal(first.panel.open, true);
  show(0);
  show(0.49);
  document.visibilityState = "hidden";
  show(1);
  first.leave();
  assert.equal(data.size, 0);
  document.visibilityState = "visible";
  const second = visit("per");
  assert.equal(second.panel.open, true);
  show(0.5);
  assert.equal(data.size, 0);
  second.leave();
  assert.deepEqual([...data], [["naru-method-lesson-v2:per", "1"]]);
  assert.equal(visit("per").panel.open, false);
  assert.equal(visit("per-normal").panel.open, true);
});

test("Q5.40 · 직접 접으면 즉시 기억하고, 저장소나 화면 관찰 기능이 없어도 예시를 열 수 있다", t => {
  const { data, visit } = browser(t);
  delete global.IntersectionObserver;
  const first = visit("pbr");
  first.panel.open = false;
  first.panel.dispatchEvent(new Event("toggle"));
  assert.equal(data.get("naru-method-lesson-v2:pbr"), "1");
  first.leave();
  assert.equal(visit("pbr").panel.open, false);
  Object.defineProperty(window, "localStorage", { get() { throw Error("blocked"); } });
  const second = visit("nav");
  assert.equal(second.panel.open, true);
  second.panel.open = false;
  second.panel.dispatchEvent(new Event("toggle"));
  second.leave();
  assert.equal(data.size, 1);
});

test("Q5.40 · 새로고침도 화면에 보인 예시만 기억한다", t => {
  const { visit, show, data } = browser(t);
  const lesson = visit("dcf");
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(data.size, 0);
  show(1);
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(data.get("naru-method-lesson-v2:dcf"), "1");
  lesson.leave();
});
