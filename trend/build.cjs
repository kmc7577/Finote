#!/usr/bin/env node
// trend/src와 S1의 공용 파일(simple/src/style.css·model.js)을 합쳐 네트워크 없이 열리는 단일 HTML을 만든다.
// 실행: node trend/build.cjs  →  trend/finote-trend.html
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const src = join(__dirname, 'src');
const simple = join(__dirname, '..', 'simple', 'src');
const read = (dir, name) => readFileSync(join(dir, name), 'utf8').trim();

function inlineScript(dir, name) {
  const code = read(dir, name);
  if (/<\/script/i.test(code)) throw new Error(`${name}에 </script 문자열이 있어 합칠 수 없어요`);
  return `<script>\n${code}\n</script>`;
}
function inlineStyle(dir, name) {
  const css = read(dir, name);
  if (/<\/style|url\(|@import/i.test(css)) throw new Error(`${name}에 외부 자원이나 </style 문자열이 있어요`);
  return `<style>\n${css}\n</style>`;
}

let html = read(src, 'index.html');
const swaps = [
  ['<link rel="stylesheet" href="../../simple/src/style.css">', () => inlineStyle(simple, 'style.css')],
  ['<link rel="stylesheet" href="trend.css">', () => inlineStyle(src, 'trend.css')],
  ['<script src="../../simple/src/model.js"></script>', () => inlineScript(simple, 'model.js')],
  ['<script src="data.js"></script>', () => inlineScript(src, 'data.js')],
  ['<script src="bm.js"></script>', () => inlineScript(src, 'bm.js')],
  ['<script src="model.js"></script>', () => inlineScript(src, 'model.js')],
  ['<script src="app.js"></script>', () => inlineScript(src, 'app.js')],
];
for (const [tagText, make] of swaps) {
  if (!html.includes(tagText)) throw new Error(`index.html에서 ${tagText}를 찾지 못했어요`);
  html = html.replace(tagText, () => make());
}
// 외부 파일을 불러오는 태그가 없어야 한다. 출처 링크(https 주소 글자)는 자료 안에만 있고, 누르기 전에는 접속하지 않는다.
if (/<script[^>]+src=|<link[^>]+href=|<img[^>]+src=["']?https?:|<iframe/i.test(html)) throw new Error('외부 파일을 불러오는 태그가 남아 있어요');

const out = join(__dirname, 'finote-trend.html');
writeFileSync(out, html + '\n');
console.log(`만들었어요: ${out} (${Buffer.byteLength(html)} bytes)`);
