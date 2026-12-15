const engine = require('../dist/shared/engine.js')();
const firms = [
  {
    name: '온빛반도체',
    industry: '반도체',
    rows: [
      [2021, 670, 54, 28],
      [2022, 780, 70, 56],
      [2023, 880, 96, 75],
      [2024, 1040, 125, 91],
      [2025, 1280, 192, 120],
    ],
    eps: 1200,
    pe: 14,
  },
  {
    name: '모래물류',
    industry: '물류',
    rows: [
      [2021, 930, 72, 54],
      [2022, 970, 41, 32],
      [2023, 1040, 12, 5],
      [2024, 1100, -20, -28],
      [2025, 1200, 10, 8],
    ],
    eps: 320,
    pe: 10,
  },
  {
    name: '가상 A사',
    industry: '가상 기업',
    rows: [
      [2023, 850, 68, 70],
      [2024, 920, 85, 84],
      [2025, 1000, 120, 100],
    ],
    eps: 1000,
    pe: 15,
  },
];
function summary(firm) {
  const [a, b] = firm.rows.slice(-2);
  const { x, y, d } = engine.effects(a, b);
  const j = engine.judge(a[2], b[2]);
  return {
    change: d,
    sales: x,
    margin: y,
    rate: engine.margin(b),
    label: j.label || (d > 0 ? '영업이익 증가' : '영업이익 감소'),
  };
}
function defaults(f) {
  return {
    mode: 'direct',
    eps: String(f.eps),
    pe: String(f.pe),
    g: '0',
    sales: '10',
    margin: '10',
    quote: '',
    peers: '',
    note: '',
    question: '',
    counter: '',
    todo: '',
    stamp: '',
  };
}
function parse(v) {
  if (v === '') return '';
  if (!/^[+-]?\d+(?:\.\d{1,4})?$/.test(v)) return NaN;
  return Number(v);
}
function scenario(f, d) {
  const s = {
    ...engine.newEstimate(f),
    mode: d.mode,
    direct: parse(d.eps),
    pe: parse(d.pe),
    quote: parse(d.quote),
    g: parse(d.g),
    sales: parse(d.sales),
    margin: parse(d.margin),
  };
  if (d.peers.trim()) {
    s.own = engine.makeReference('가상 비교군', d.peers, '');
    s.sector = 'own';
  }
  return s;
}
function value(eps, pe) {
  return (
    engine.projection(firms[0], scenario(firms[0], { ...defaults(firms[0]), eps, pe })).p ?? null
  );
}
function preview(f, d, text) {
  const { s, items } = engine.readSentence(text, scenario(f, d));
  const result = engine.projection(f, s);
  if (result.error) throw Error(result.error);
  const patch = { mode: s.mode };
  for (const { k, v } of items) patch[k === 'direct' ? 'eps' : k] = String(v);
  return { patch, items, price: result.p };
}
function readDraft(f, x) {
  const base = defaults(f);
  if (
    !x ||
    typeof x !== 'object' ||
    !['eps', 'pe', 'note'].every((k) => typeof x[k] === 'string') ||
    !Object.keys(x).every((k) => Object.hasOwn(base, k) && typeof x[k] === 'string') ||
    !['growth', 'direct', 'sales'].includes(x.mode ?? 'direct')
  )
    throw Error('기록 형식을 확인하세요.');
  return { ...base, ...x };
}
function encode(f, d) {
  return JSON.stringify({ format: 'finote-mobile', version: 1, firm: f.name, draft: d });
}
function decode(f, text) {
  const x = JSON.parse(text);
  if (x?.format !== 'finote-mobile' || x.version !== 1 || x.firm !== f.name)
    throw Error('같은 기업의 모바일 백업을 선택하세요.');
  return readDraft(f, x.draft);
}
function stamp(d) {
  return JSON.stringify([
    d.mode,
    d.pe,
    ...(d.mode === 'sales' ? [d.sales, d.margin] : [d.mode === 'direct' ? d.eps : d.g]),
  ]);
}
module.exports = {
  engine,
  firms,
  summary,
  scenario,
  value,
  preview,
  defaults,
  readDraft,
  encode,
  decode,
  stamp,
};
